const {Prisma}=require('@prisma/client');
const {schema:dealSchema,inWindow,priceFor}=require('../utils/deals');
const recordActivity = require('../utils/recordActivity');
const Joi = require('joi');
const { money, codeSchema, voucherCode, quoteVoucher } = require('../utils/voucher');
const { quoteCart, OrderError } = require('../utils/orderValidation');
const prisma = require('../db');

const schema = Joi.object({
    code: codeSchema,
    deal:dealSchema,
    discountType: Joi.string().valid('FIXED', 'PERCENT').required(),
    discountValue: Joi.when('discountType', { is: 'PERCENT', then: Joi.number().integer().min(1).max(100), otherwise: money.min(1) }).required(),
    minOrderValue: money.required(),
    expiryDate: Joi.date().iso().required(),
    usageLimit: Joi.number().integer().min(1).max(2147483647).allow(null).required(),
    isActive: Joi.boolean().strict().required(),
    isPublic: Joi.boolean().strict().optional()
});

function handle(fn) {
    return async (req, res) => {
        try { await fn(req, res); }
        catch (err) {
            if (err.code === 'P2002') return res.status(409).json({ message: 'Mã giảm giá đã tồn tại.' });
            if (err.code === 'P2025') return res.status(404).json({ message: 'Không tìm thấy mã giảm giá.' });
            res.status(err.status || 500).json({ message: err.status ? err.message : 'Không xử lý được mã giảm giá.' });
        }
    };
}

async function validate(req) {
    const { value, error } = schema.required().validate(req.body);
    if (error) throw new OrderError(400, 'Kiểm tra mã, mức giảm, hạn dùng và giới hạn lượt.');
    if(value.deal?.items){
        const ids=value.deal.items.map(i=>i.id);
        const count=await prisma.menu.count({where:{id:{in:ids},recipe:{some:{variant:'base'}}}});
        if(count!==ids.length)throw new OrderError(400,'Chọn món có công thức nguyên liệu.');
    }
    if(value.deal===null)value.deal=Prisma.DbNull;
    return value;
}

function idFrom(req) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new OrderError(400, 'Mã bản ghi không hợp lệ.');
    return id;
}

exports.preview = handle(async (req, res) => {
    const code = voucherCode(req.body.code);
    const { totalPrice,orderItems } = await quoteCart(prisma, req.body.cartItems);
    res.json(await quoteVoucher(prisma, code, totalPrice,false,orderItems));
});

exports.best=handle(async(req,res)=>{
    const {totalPrice,orderItems}=await quoteCart(prisma,req.body.cartItems);
    const now=new Date();
    const offers=await prisma.voucher.findMany({
        where:{isActive:true,isPublic:true,expiryDate:{gt:now},deal:{not:Prisma.DbNull}},
        orderBy:[{expiryDate:'asc'},{id:'asc'}]
    });
    let best=null;
    for(const offer of offers){
        if(!offer.deal||(offer.usageLimit!==null&&offer.usedCount>=offer.usageLimit))continue;
        try{
            const price=priceFor(offer,totalPrice,orderItems,now);
            if(!best||price.discount>best.discount)best=price;
        }catch(e){if(!(e instanceof OrderError))throw e;}
    }
    res.set('Cache-Control','no-store').json({best});
});

exports.listPublic = handle(async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    const offers = await prisma.voucher.findMany({
        where: {
            isPublic: true,
            isActive: true,
            expiryDate: { gt: new Date() },
            OR: [{ usageLimit: null }, { usedCount: { lt: prisma.voucher.fields.usageLimit } }]
        },
        select: { deal:true, code: true, discountType: true, discountValue: true, minOrderValue: true, expiryDate: true },
        orderBy: [{ expiryDate: 'asc' }, { id: 'desc' }]
    });
    const now=new Date();
    const ids=offers.flatMap(o=>o.deal?.items?.map(i=>i.id)||[]);
    const names=new Map((await prisma.menu.findMany({where:{id:{in:ids}},select:{id:true,name:true}})).map(i=>[i.id,i.name]));
    res.json(offers.map(o=>({...o,availableNow:inWindow(o.deal?.hours,now),
        combo:o.deal?.items?.map(i=>({...i,name:names.get(i.id)||'#'+i.id}))})));
});

exports.list = handle(async (req, res) => {
    res.json(await prisma.voucher.findMany({ orderBy: { id: 'desc' } }));
});

exports.create = handle(async (req, res) => {
    const data=await validate(req);
    const created=await prisma.$transaction(async tx=>{
        const row=await tx.voucher.create({data});
        await recordActivity(tx,req.user,'VOUCHER_CREATE',row.id,{code:row.code,type:row.discountType,value:row.discountValue});
        return row;
    });
    res.status(201).json(created);
});

exports.update = handle(async (req, res) => {
    const data = await validate(req);
    const id = idFrom(req);
    const updated=await prisma.$transaction(async tx=>{
        const [old]=await tx.$queryRaw`SELECT code,usedCount,discountType,discountValue FROM Voucher WHERE id=${id} FOR UPDATE`;
        if (old?.usedCount > 0 && old.code !== data.code) throw new OrderError(409, 'Không thể đổi mã voucher đang có lượt sử dụng.');
        const result = await tx.voucher.updateMany({
            where: { id, ...(data.usageLimit !== null && { usedCount: { lte: data.usageLimit } }) },
            data
        });
        if (!result.count) throw new OrderError(409, 'Mã không tồn tại hoặc giới hạn nhỏ hơn số lượt đã dùng.');
        await recordActivity(tx,req.user,'VOUCHER_EDIT',id,{code:data.code,oldType:old.discountType,oldValue:old.discountValue,type:data.discountType,value:data.discountValue,active:data.isActive});
        return tx.voucher.findUnique({where:{id}});
    });
    res.json(updated);
});

exports.remove = handle(async (req, res) => {
    await prisma.$transaction(async tx=>{
        const row=await tx.voucher.update({where:{id:idFrom(req)},data:{isActive:false}});
        await recordActivity(tx,req.user,'VOUCHER_DISABLE',row.id,{code:row.code});
    });
    res.status(204).end();
});
