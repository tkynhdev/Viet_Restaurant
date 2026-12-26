const recordActivity = require('../utils/recordActivity');
const router = require('express').Router();
const Joi = require('joi');
const { verifyAdmin } = require('../middleware/authMiddleware');
const { choicesFor } = require('../utils/qrChoices');
const { OrderError } = require('../utils/orderValidation');
const db = require('../db');
router.use(verifyAdmin);

const integer = Joi.number().integer().min(0).max(1000000000).required();
const positive = integer.min(1);
const cost = Joi.number().min(0).max(10000000).precision(4).strict().required();
const endpoint = fn => async (req,res) => {
    try {
        res.set('Cache-Control','no-store').json(await fn(req));
    } catch (err) {
        if (err.isJoi) return res.status(400).json({ message:'Kiểm tra lại dữ liệu kho.' });
        if (err instanceof OrderError) return res.status(err.status).json({ message:err.message });
        if (err.code === 'P2002') return res.status(409).json({ message:'Tên nguyên liệu đã tồn tại.' });
        if (['P2003','P2025','P2034'].includes(err.code)) return res.status(409).json({ message:'Dữ liệu đã thay đổi. Hãy tải lại.' });
        console.error('Inventory', err.code);
        res.status(500).json({ message:'Không xử lý được dữ liệu kho.' });
    }
};

router.get('/', endpoint(async req => {
    const movesPage=await Joi.number().integer().min(1).max(100000).default(1).validateAsync(req.query.movesPage);
    const [ingredients, menus, moves, totals, waste, batches,movesTotal] = await db.$transaction([
        db.ingredient.findMany({ orderBy:{ name:'asc' } }),
        db.menu.findMany({ select:{ id:true, name:true, price:true, recipe:true }, orderBy:{ name:'asc' } }),
        db.stockMove.findMany({ orderBy:{ id:'desc' }, take:60,skip:(movesPage-1)*60 }),
        db.dishCost.groupBy({ by:['menuId'], where:{ order:{
            paymentStatus:'PAID', orderStatus:{ not:'FAILED' }, payments:{ none:{ status:'REFUND_REQUIRED' } }
        } }, _sum:{ quantity:true, revenue:true, cost:true } }),
        db.stockMove.groupBy({ by:['ingredientId','kind'], where:{ kind:{ in:['IN','WASTE'] } }, _sum:{ delta:true } }),
        db.prepBatch.findMany({orderBy:{createdAt:"desc"},take:30}),
        db.stockMove.count()
    ]);
    return { batches, ingredients,movesPage,movesTotal,movesPageSize:60, menus: menus.map(row => ({ ...row, options:choicesFor(row) })), moves, totals, waste };
}));

const fields = { name:Joi.string().trim().max(100).required(), minimum:integer, unitCost:cost };
router.post('/ingredients', endpoint(async req => {
    const data = await Joi.object({ ...fields, unit:Joi.string().valid('g','ml','cái').required(), stock:integer }).required().validateAsync(req.body);
    return db.$transaction(async tx=>{
        const row=await tx.ingredient.create({ data:{ ...data, moves:data.stock ? { create:{
            delta:data.stock, kind:'IN', actorId:req.user.id, unitCost:data.unitCost
        } } : undefined } });
        await recordActivity(tx,req.user,'STOCK_CREATE',row.id,{name:row.name,delta:row.stock,cost:data.unitCost});
        return row;
    });
}));
router.put('/ingredients/:id', endpoint(async req => {
    const id = await positive.validateAsync(req.params.id);
    const data = await Joi.object(fields).required().validateAsync(req.body);
    return db.$transaction(async tx=>{
        const [old]=await tx.$queryRaw`SELECT unitCost FROM Ingredient WHERE id=${id} FOR UPDATE`;
        const row=await tx.ingredient.update({where:{id},data});
        await recordActivity(tx,req.user,'STOCK_EDIT',id,{name:row.name,oldCost:Number(old.unitCost),cost:Number(row.unitCost)});
        return row;
    });
}));

router.post('/moves', endpoint(async req => {
    const { ingredientId, amount, kind, note, requestId } = await Joi.object({
        requestId:Joi.string().guid({version:"uuidv4"}).required(),
        ingredientId:positive, amount:positive, kind:Joi.string().valid('IN','WASTE','OUT').required(),
        note:Joi.string().trim().max(160).allow('')
    }).required().validateAsync(req.body);
    const delta = kind === 'IN' ? amount : -amount;
    return db.$transaction(async tx => {
        // Serialize the ingredient before checking the request id. A replay of
        // the same logical receipt never changes stock or writes another log.
        await tx.$queryRaw`SELECT id FROM Ingredient WHERE id=${ingredientId} FOR UPDATE`;
        const existing=await tx.stockMove.findUnique({where:{requestId}});
        if(existing){
            if(existing.actorId!==req.user.id||existing.ingredientId!==ingredientId||existing.delta!==delta||existing.kind!==kind||(existing.note??'')!==(note??''))
                throw new OrderError(409,'Mã phiếu đã được sử dụng cho dữ liệu khác.');
            return existing;
        }
        const changed = await tx.ingredient.updateMany({ where:{ id:ingredientId,
            stock: delta > 0 ? { lte:1000000000-delta } : { gte:amount } }, data:{ stock:{ increment:delta } } });
        if (!changed.count) throw new OrderError(409,'Số lượng ngoài giới hạn tồn kho.');
        const { unitCost } = await tx.ingredient.findUniqueOrThrow({ where:{id:ingredientId} });
        await recordActivity(tx,req.user,'STOCK_'+kind,ingredientId,{delta});
        return tx.stockMove.create({ data:{ requestId, ingredientId, kind, delta, unitCost, note, actorId:req.user.id } });
    });
}));

router.put('/recipes/:id', endpoint(async req => {
    const menuId = await positive.validateAsync(req.params.id);
    const lines = await Joi.array().max(100).items(Joi.object({
        ingredientId:positive, amount:positive.max(1000000),
        variant:Joi.string().valid('base','large','egg','pearls').required()
    })).unique((a,b) => a.ingredientId === b.ingredientId && a.variant === b.variant).required().validateAsync(req.body);
    return db.$transaction(async tx => {
        const [menu] = await tx.$queryRaw`SELECT name FROM Menu WHERE id=${menuId} FOR UPDATE`;
        if (!menu) throw new OrderError(404,'Không tìm thấy món ăn.');
        const options = choicesFor(menu);
        const variants = ['base', ...options.toppings.map(row => row.code)];
        if (options.large) variants.push('large');
        if (lines.length && (!lines.some(line => line.variant === 'base') ||
            lines.some(line => !variants.includes(line.variant)))) throw new OrderError(400,'Kiểm tra lại công thức.');
        await tx.recipeLine.deleteMany({ where:{ menuId } });
        if (lines.length) await tx.recipeLine.createMany({ data:lines.map(line => ({ menuId, ...line })) });
        await recordActivity(tx,req.user,'RECIPE',menuId,{name:menu.name,lines:lines.length});
        return { menuId };
    });
}));

router.post('/batches', endpoint(async req=>{
    const data = await Joi.object({
        id:Joi.string().guid({version:'uuidv4'}).required(),
        outputId:positive, expected:positive, actual:positive,
        inputs:Joi.array().min(1).max(50).unique('ingredientId')
            .items(Joi.object({ingredientId:positive,amount:positive})).required()
    }).required().validateAsync(req.body);
    return db.$transaction(async tx=>{
        const batch=await require('../utils/prepare')(tx,data,req.user.id);
        await recordActivity(tx,req.user,'PREP',data.outputId,{actual:data.actual,expected:data.expected,batch:data.id});
        return batch;
    },{timeout:15000});
}));
module.exports = router;
