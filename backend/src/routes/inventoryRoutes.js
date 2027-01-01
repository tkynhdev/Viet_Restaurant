const { eligiblePayment } = require('../utils/receipts');
const supply=require('../utils/supply');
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
        if (err.code === 'P2002') return res.status(409).json({ message:'Tên, mã lô hoặc mã phiếu đã tồn tại.' });
        if (['P2003','P2025','P2034'].includes(err.code)) return res.status(409).json({ message:'Dữ liệu đã thay đổi. Hãy tải lại.' });
        console.error('Inventory', err.code);
        res.status(500).json({ message:'Không xử lý được dữ liệu kho.' });
    }
};

router.get('/lots',endpoint(async req=>{
    const {page,supplierId,urgent}=await Joi.object({
        page:Joi.number().integer().min(1).max(100000).default(1),
        supplierId:positive.optional(), urgent:Joi.boolean().default(false)
    }).validateAsync(req.query);
    const where={supplierId,...(urgent?{remaining:{gt:0},expires:{lte:supply.day(7)}}:{})};
    const size=25;
    const [rows,total,[summary]]=await db.$transaction([
        db.supplyLot.findMany({where,orderBy:[{expires:'asc'},{id:'asc'}],take:size,skip:(page-1)*size}),
        db.supplyLot.count({where}),
        db.$queryRaw`SELECT SUM(quantity*unitCost) AS purchases FROM SupplyLot
            WHERE (${supplierId??null} IS NULL OR supplierId=${supplierId??null})`
    ]);
    return {rows,total,size,purchases:Number(summary.purchases??0)};
}));

// Use one consistent snapshot for totals and the current page.
async function inventoryPage(req){
    const {tab,page,q,low,keep}=await Joi.object({
        tab:Joi.number().integer().min(0).max(5).required(),
        page:Joi.number().integer().min(1).max(100000).default(1),
        keep:Joi.string().max(4000).pattern(/^[1-9]\d{0,9}(,[1-9]\d{0,9})*$/),
        q:Joi.string().trim().max(160).allow('').default(''),low:Joi.boolean().default(false)
    }).validateAsync(req.query);
    const today=supply.day(),warnUntil=supply.day(7);
    const size=tab===3?60:25;
    const result={today,warnUntil,size,menus:[],ingredients:[],moves:[],totals:[],waste:[]};
    return db.$transaction(async tx=>{
        const {Prisma}=require('@prisma/client');
        const stock=Prisma.sql`SELECT i.*, i.stock-COALESCE(s.expired,0) AS available,
            i.stock-COALESCE(s.qty,0) AS legacy,
            (i.stock-COALESCE(s.qty,0))*i.unitCost+COALESCE(s.cost,0) AS stockValue,
            COALESCE(s.alerts,0) AS alerts
            FROM Ingredient i LEFT JOIN (
                SELECT ingredientId,SUM(remaining) qty,SUM(remaining*unitCost) cost,
                    SUM(IF(expires<${today},remaining,0)) expired,SUM(expires<=${warnUntil}) alerts
                FROM SupplyLot WHERE remaining>0 GROUP BY ingredientId
            ) s ON s.ingredientId=i.id`;
        const filter=Prisma.sql`LOCATE(${q},name)>0 AND (${low?1:0}=0 OR available<=minimum)`;
        const [stats]=await tx.$queryRaw`SELECT COUNT(*) AS items,SUM(available<=minimum) AS lowCount,
            SUM(stockValue) AS totalValue,SUM(alerts) AS alerts,SUM(${filter}) AS matched FROM (${stock}) inventory`;
        for(const [k,v] of Object.entries(stats))result[k]=Number(v);
        function offset(total){
            result.total=total;
            result.page=Math.min(page,Math.max(1,Math.ceil(total/size)));
            return (result.page-1)*size;
        }
        if(tab===0){
            const start=offset(result.matched);
            result.ingredients=await tx.$queryRaw`SELECT * FROM (${stock}) inventory WHERE ${filter}
                ORDER BY name,id LIMIT ${size} OFFSET ${start}`;
            result.waste=await tx.stockMove.groupBy({by:['ingredientId','kind'],where:{
                ingredientId:{in:result.ingredients.map(i=>i.id)},kind:{in:['IN','WASTE']}},_sum:{delta:true}});
        }else if(tab===1||tab===5){
            // Keep selected ingredients available while the user searches another page.
            let ids;
            if(tab===1){
                const where={name:{contains:q.replace(/[\\%_]/g,'\\$&')}};
                const skip=offset(await tx.menu.count({where}));
                const menus=await tx.menu.findMany({where,skip,take:size,orderBy:[{name:'asc'},{id:'asc'}],
                    select:{id:true,name:true,price:true,recipe:true}});
                result.menus=menus.map(m=>({...m,options:choicesFor(m)}));
                ids=[...new Set(menus.flatMap(m=>m.recipe.map(r=>r.ingredientId)))];
            }else{
                const selected=keep?keep.split(',').map(Number):[];
                if(selected.some(id=>id>2147483647))throw new OrderError(400,'Mã nguyên liệu không hợp lệ.');
                const where={name:{contains:q.replace(/[\\%_]/g,'\\$&')}};
                const skip=offset(await tx.ingredient.count({where}));
                const matches=await tx.ingredient.findMany({where,skip,take:size,orderBy:{name:'asc'},select:{id:true}});
                result.matches=matches.map(r=>r.id);
                ids=[...new Set([...selected,...result.matches])];
            }
            result.ingredients=await tx.$queryRaw`SELECT * FROM (${stock}) inventory
                ${ids?Prisma.sql`WHERE id IN (${Prisma.join(ids.length?ids:[-1])})`:Prisma.empty} ORDER BY name,id`;
            result.lots=await tx.supplyLot.findMany({where:{remaining:{gt:0},expires:{gte:today},ingredientId:ids?{in:ids}:undefined},
                orderBy:[{expires:'asc'},{id:'asc'}],select:{ingredientId:true,unitCost:true,remaining:true,expires:true}});
        }else if(tab===2){
            result.totals=await tx.dishCost.groupBy({by:['menuId'],where:{order:{paymentStatus:'PAID',
                orderStatus:{not:'FAILED'},...eligiblePayment}},_sum:{quantity:true,revenue:true,cost:true}});
            result.menus=await tx.menu.findMany({where:{id:{in:result.totals.map(m=>m.menuId)}},select:{id:true,name:true}});
        }else if(tab===3){
            const skip=offset(await tx.stockMove.count());
            result.moves=await tx.stockMove.findMany({orderBy:{id:'desc'},take:size,skip});
            result.batches=await tx.prepBatch.findMany({orderBy:{createdAt:'desc'},take:30});
            const ids=result.moves.flatMap(m=>m.lotUsage?.lines?.map(l=>l.id)??[]).filter(Boolean);
            result.pastLots=await tx.supplyLot.findMany({where:{id:{in:ids}},select:{id:true,code:true}});
            const inputs=result.batches.flatMap(b=>[b.outputId,...b.inputs.map(i=>i.ingredientId)]);
            result.ingredients=await tx.ingredient.findMany({where:{id:{in:[...inputs,...result.moves.map(m=>m.ingredientId)]}},
                select:{id:true,name:true,unit:true}});
        }else{
            result.ingredients=await tx.ingredient.findMany({orderBy:{name:'asc'},select:{id:true,name:true,unit:true,unitCost:true}});
            result.suppliers=await tx.supplier.findMany({orderBy:{name:'asc'}});
            result.losses=await tx.$queryRaw`SELECT ingredientId,SUM(-delta*unitCost) AS loss FROM StockMove WHERE kind='WASTE' GROUP BY ingredientId`;
        }
        for(const i of result.ingredients){
            if(i.available!=null){i.available=Number(i.available);i.legacy=Number(i.legacy);i.alerts=Number(i.alerts);}
        }
        return result;
    });
}

router.get('/', endpoint(async req => {
    if(req.query.tab!==undefined)return inventoryPage(req);
    const movesPage=await Joi.number().integer().min(1).max(100000).default(1).validateAsync(req.query.movesPage);
    const [ingredients, menus, moves, totals, waste, batches,movesTotal,suppliers,lots,losses] = await db.$transaction([
        db.ingredient.findMany({ orderBy:{ name:'asc' } }),
        db.menu.findMany({ select:{ id:true, name:true, price:true, recipe:true }, orderBy:{ name:'asc' } }),
        db.stockMove.findMany({ orderBy:{ id:'desc' }, take:60,skip:(movesPage-1)*60 }),
        db.dishCost.groupBy({ by:['menuId'], where:{ order:{
            paymentStatus:'PAID', orderStatus:{ not:'FAILED' }, ...eligiblePayment
        } }, _sum:{ quantity:true, revenue:true, cost:true } }),
        db.stockMove.groupBy({ by:['ingredientId','kind'], where:{ kind:{ in:['IN','WASTE'] } }, _sum:{ delta:true } }),
        db.prepBatch.findMany({orderBy:{createdAt:"desc"},take:30}),
        db.stockMove.count(),
        db.supplier.findMany({orderBy:{name:'asc'}}),
        db.supplyLot.findMany({where:{remaining:{gt:0}},orderBy:[{expires:'asc'},{id:'asc'}]}),
        db.$queryRaw`SELECT ingredientId, SUM(-delta*unitCost) AS loss FROM StockMove WHERE kind='WASTE' GROUP BY ingredientId`
    ]);
    const active=new Set(lots.map(l=>l.id));
    const ids=[...new Set(moves.flatMap(m=>m.lotUsage?.lines?.map(l=>l.id)??[]))].filter(id=>id&&!active.has(id));
    const pastLots=ids.length?await db.supplyLot.findMany({where:{id:{in:ids}},select:{id:true,code:true}}):[];
    const today=supply.day();
    const index=new Map(ingredients.map(i=>[i.id,i]));
    for(const i of ingredients){i.available=i.stock;i.legacy=i.stock;i.stockValue=Number(i.unitCost)*i.stock;}
    for(const lot of lots){
        const i=index.get(lot.ingredientId);
        i.legacy-=lot.remaining;
        i.stockValue+=lot.remaining*(Number(lot.unitCost)-Number(i.unitCost));
        if(lot.expires<today)i.available-=lot.remaining;
    }
    return { today,pastLots, warnUntil:supply.day(7),suppliers,lots,losses,batches, ingredients,movesPage,movesTotal,movesPageSize:60, menus: menus.map(row => ({ ...row, options:choicesFor(row) })), moves, totals, waste };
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
    const { ingredientId, amount, kind, note, requestId,lotId } = await Joi.object({
        requestId:Joi.string().guid({version:"uuidv4"}).required(),
        lotId:Joi.when('kind',{is:'WASTE',then:positive.optional(),otherwise:Joi.forbidden()}),
        ingredientId:positive, amount:positive, kind:Joi.string().valid('IN','WASTE','OUT').required(),
        note:Joi.string().trim().max(160).allow('')
    }).required().validateAsync(req.body);
    if(lotId && !note) throw new OrderError(400,'Cần ghi lý do hủy lô.');
    const delta = kind === 'IN' ? amount : -amount;
    return db.$transaction(async tx => {
        // Serialize the ingredient before checking the request id. A replay of
        // the same logical receipt never changes stock or writes another log.
        await tx.$queryRaw`SELECT id FROM Ingredient WHERE id=${ingredientId} FOR UPDATE`;
        const existing=await tx.stockMove.findUnique({where:{requestId}});
        if(existing){
            if((existing.kind==='IN' && existing.lotUsage) || (existing.lotUsage?.target??undefined)!==lotId || existing.actorId!==req.user.id||existing.ingredientId!==ingredientId||existing.delta!==delta||existing.kind!==kind||(existing.note??'')!==(note??''))
                throw new OrderError(409,'Mã phiếu đã được sử dụng cho dữ liệu khác.');
            return existing;
        }
        const row=await tx.ingredient.findUniqueOrThrow({where:{id:ingredientId}});
        const allocation=delta<0?await supply.plan(tx,ingredientId,row,amount,lotId):null;
        if(allocation) await supply.apply(tx,allocation.usage);
        const changed = await tx.ingredient.updateMany({ where:{ id:ingredientId,
            stock: delta > 0 ? { lte:1000000000-delta } : { gte:amount } }, data:{ stock:{ increment:delta } } });
        if (!changed.count) throw new OrderError(409,'Số lượng ngoài giới hạn tồn kho.');
        const unitCost=allocation?.unitCost??row.unitCost;
        const lotUsage=allocation ? {target:lotId??null,lines:allocation.usage}:undefined;
        await recordActivity(tx,req.user,'STOCK_'+kind,ingredientId,lotId?{delta,lotId}:{delta});
        return tx.stockMove.create({ data:{ requestId, ingredientId, kind, delta, unitCost, lotUsage, note, actorId:req.user.id } });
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
const supplierFields = {
    name:Joi.string().trim().max(100).required(),
    phone:Joi.string().trim().pattern(/^\+?[0-9]{8,15}$/).required()
};
for (const updating of [false,true]) {
    router[updating?'put':'post'](updating?'/suppliers/:id':'/suppliers',endpoint(async req=>{
        const id=updating?await positive.validateAsync(req.params.id):null;
        const data=await Joi.object({...supplierFields,active:Joi.boolean().strict().required()}).required().validateAsync(req.body);
        return db.$transaction(async tx=>{
            const row=updating?await tx.supplier.update({where:{id},data}):await tx.supplier.create({data});
            await recordActivity(tx,req.user,'SUPPLIER',row.id,{name:row.name,active:row.active});
            return row;
        });
    }));
}
const calendar=Joi.string().pattern(/^\d{4}-\d\d-\d\d$/).custom((v,h)=>{
    const value=new Date(v+'T00:00:00Z');
    return Number.isFinite(value.getTime()) && value.toISOString().startsWith(v)?v:h.error('any.invalid');
}).required();
router.post('/lots',endpoint(async req=>{
    const data=await Joi.object({
        requestId:Joi.string().guid({version:'uuidv4'}).required(), ingredientId:positive,supplierId:positive,
        quantity:positive,unitCost:cost,code:Joi.string().trim().max(48).required(),manufactured:calendar,expires:calendar
    }).required().validateAsync(req.body);
    const {ingredientId,supplierId,quantity,unitCost,requestId,code}=data;
    return db.$transaction(async tx=>{
        await tx.$queryRaw`SELECT id FROM Ingredient WHERE id=${ingredientId} FOR UPDATE`;
        const old=await tx.supplyLot.findUnique({where:{requestId}});
        if(old){
            if(old.actorId!==req.user.id || Object.keys(data).some(k=>k==='unitCost'?!old.unitCost.eq(unitCost):old[k]!==data[k]))
                throw new OrderError(409,'Mã phiếu đã dùng.');
            return old;
        }
        const today=supply.day();
        if(data.manufactured>today||data.expires<today||data.expires<data.manufactured)
            throw new OrderError(400,'Kiểm tra ngày sản xuất và hạn sử dụng.');
        const [vendor]=await tx.$queryRaw`SELECT active FROM Supplier WHERE id=${supplierId} FOR UPDATE`;
        if(!vendor?.active) throw new OrderError(409,'Nhà cung cấp không hoạt động.');
        const updated=await tx.ingredient.updateMany({where:{id:ingredientId,stock:{lte:1000000000-quantity}},data:{stock:{increment:quantity}}});
        if(!updated.count) throw new OrderError(409,'Kiểm tra nguyên liệu và giới hạn tồn kho.');
        const lot=await tx.supplyLot.create({data:{...data,remaining:quantity,actorId:req.user.id}});
        await tx.stockMove.create({data:{ingredientId,requestId,actorId:req.user.id,kind:'IN',delta:quantity,
            unitCost,note:'Lô '+code,lotUsage:{lines:[{id:lot.id,qty:quantity}]}}});
        await recordActivity(tx,req.user,'STOCK_LOT',lot.id,{ingredientId,supplierId,quantity,unitCost,code});
        return lot;
    });
}));
module.exports = router;
