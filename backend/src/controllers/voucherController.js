const recordActivity = require('../utils/recordActivity');
const Joi = require('joi');
const { PrismaClient } = require('@prisma/client');
const { money, codeSchema, voucherCode, quoteVoucher } = require('../utils/voucher');
const { quoteCart, OrderError } = require('../utils/orderValidation');
const prisma = new PrismaClient();

const schema = Joi.object({
    code: codeSchema,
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

function validate(req) {
    const { value, error } = schema.validate(req.body);
    if (error) throw new OrderError(400, 'Kiểm tra mã, mức giảm, hạn dùng và giới hạn lượt.');
    return value;
}

function idFrom(req) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new OrderError(400, 'Mã bản ghi không hợp lệ.');
    return id;
}

exports.preview = handle(async (req, res) => {
    const code = voucherCode(req.body.code);
    const { totalPrice } = await quoteCart(prisma, req.body.cartItems);
    res.json(await quoteVoucher(prisma, code, totalPrice));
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
        select: { code: true, discountType: true, discountValue: true, minOrderValue: true, expiryDate: true },
        orderBy: [{ expiryDate: 'asc' }, { id: 'desc' }],
        take: 12
    });
    res.json(offers);
});

exports.list = handle(async (req, res) => {
    res.json(await prisma.voucher.findMany({ orderBy: { id: 'desc' } }));
});

exports.create = handle(async (req, res) => {
    const data=validate(req);
    const created=await prisma.$transaction(async tx=>{
        const row=await tx.voucher.create({data});
        await recordActivity(tx,req.user,'VOUCHER_CREATE',row.id,{code:row.code,type:row.discountType,value:row.discountValue});
        return row;
    });
    res.status(201).json(created);
});

exports.update = handle(async (req, res) => {
    const data = validate(req);
    const id = idFrom(req);
    const updated=await prisma.$transaction(async tx=>{
        const [old]=await tx.$queryRaw`SELECT discountType,discountValue FROM Voucher WHERE id=${id} FOR UPDATE`;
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
