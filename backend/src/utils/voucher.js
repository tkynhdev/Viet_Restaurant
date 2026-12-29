const Joi = require('joi');
const { OrderError } = require('./orderValidation');

const maxMoney = 2147483647;
const money = Joi.number().integer().min(0).max(maxMoney);
const codeSchema = Joi.string().trim().uppercase().pattern(/^[A-Z0-9_-]{1,40}$/).required();

function voucherCode(input) {
    const { value, error } = codeSchema.validate(input);
    if (error) throw new OrderError(400, 'Mã giảm giá không hợp lệ.');
    return value;
}

async function quoteVoucher(db, code, subtotal, consume = false, lines = [], weights) {
    // Lock the current rule before pricing, including any edits since the cart preview.
    let voucher;
    if(consume){
        [voucher]=await db.$queryRaw`SELECT * FROM Voucher WHERE code=${code} FOR UPDATE`;
        if(typeof voucher?.deal==='string')voucher.deal=JSON.parse(voucher.deal);
    }else voucher=await db.voucher.findUnique({where:{code}});
    const now = new Date();
    if (!voucher?.isActive || voucher.expiryDate <= now ||
        (voucher.usageLimit !== null && voucher.usedCount >= voucher.usageLimit)) {
        throw new OrderError(409, 'Mã đã hết hạn, hết lượt hoặc đang tắt.');
    }
    const price=require('./deals').priceFor(voucher,subtotal,lines,now,weights);
    if (consume) {
        const updated = await db.voucher.updateMany({
            where: {
                id: voucher.id, code, isActive: true,
                expiryDate: { equals: voucher.expiryDate, gt: now },
                discountType: voucher.discountType, discountValue: voucher.discountValue,
                minOrderValue: voucher.minOrderValue, usageLimit: voucher.usageLimit,
                ...(voucher.usageLimit !== null && { usedCount: { lt: voucher.usageLimit } })
            },
            data: { usedCount: { increment: 1 } }
        });
        if (!updated.count) throw new OrderError(409, 'Mã vừa thay đổi hoặc đã hết lượt. Vui lòng kiểm tra lại.');
    }
    return price;
}

async function releaseVoucher(tx, order) {
    if (!order.voucherCode || order.orderStatus === 'FAILED' || (order.paymentStatus === 'PAID' && order.totalPrice !== 0)) return;
    await tx.voucher.updateMany({
        where: { code: order.voucherCode, usedCount: { gt: 0 } },
        data: { usedCount: { decrement: 1 } }
    });
}

module.exports = { releaseVoucher, money, codeSchema, voucherCode, quoteVoucher };
