const router = require('express').Router();
const Joi = require('joi');
const { PrismaClient } = require('@prisma/client');
const { verifyOperations } = require('../middleware/authMiddleware');
const { OrderError } = require('../utils/orderValidation');
const { lockShift } = require('../utils/cashShift');
const db = new PrismaClient();
router.use(verifyOperations, (req,res,next) => ['ADMIN','CASHIER'].includes(req.user.role)
    ? next() : res.status(403).json({message:'Không có quyền quản lý ca.'}));

const receipt = { id:true, orderId:true, bankCode:true, amount:true, createdAt:true };
const include = { cashier:{select:{username:true}}, payments:{select:receipt, orderBy:{id:'desc'}} };
function summary(shift, details=false) {
    const { payments, ...row } = shift;
    const totals = { CASH:0, BANK:0, MOMO:0, OTHER:0 };
    for (const p of payments) {
        const key = ['CASH','BANK','MOMO'].includes(p.bankCode) ? p.bankCode : 'OTHER';
        totals[key] += p.amount;
    }
    const expected = shift.closedAt ? Number(shift.expectedCash) : shift.openingCash + totals.CASH;
    return { ...row, totals, expectedCash:expected, receiptCount:payments.length,
        difference:shift.closedAt ? Number(shift.countedCash)-expected : null,
        payments:details ? payments : undefined };
}
const run = fn => async (req,res) => {
    try {
        res.set('Cache-Control','no-store').json(await fn(req));
    } catch (err) {
        if (err.isJoi) return res.status(400).json({message:'Kiểm tra số tiền và ghi chú.'});
        if (err instanceof OrderError) return res.status(err.status).json({message:err.message});
        console.error('Cash shift',err.code);
        res.status(500).json({message:'Không xử lý được ca thu ngân.'});
    }
};
router.get('/',run(async req => {
    const cashierId = req.user.id;
    const [active,history] = await db.$transaction([
        db.cashShift.findUnique({where:{activeCashier:cashierId},include}),
        db.cashShift.findMany({where:req.user.role==='ADMIN'?{}:{cashierId},
            orderBy:{id:'desc'},take:30,include})
    ]);
    return { active:active && summary(active,true), history:history.map(row=>summary(row)) };
}));
const integer = Joi.number().strict().integer().min(0).max(Number.MAX_SAFE_INTEGER).required();
router.post('/open',run(async req => {
    const { openingCash } = await Joi.object({openingCash:integer.max(2147483647)}).required().validateAsync(req.body);
    const cashierId = req.user.id;
    return db.$transaction(async tx => {
        if (await lockShift(tx,cashierId)) throw new OrderError(409,'Bạn đã mở ca.');
        return tx.cashShift.create({data:{cashierId,activeCashier:cashierId,openingCash}});
    });
}));
router.post('/close',run(async req => {
    const { id, countedCash, receiptCount, note } = await Joi.object({
        id:integer.min(1),countedCash:integer,receiptCount:integer,note:Joi.string().trim().max(240).allow('')
    }).required().validateAsync(req.body);
    return db.$transaction(async tx => {
        const active = await lockShift(tx,req.user.id);
        if (id !== active) throw new OrderError(409,'Ca đã thay đổi. Hãy tải lại.');
        const shift = summary(await tx.cashShift.findUniqueOrThrow({where:{id},include}));
        if (receiptCount !== shift.receiptCount) throw new OrderError(409,'Có khoản thu mới. Hãy tải lại và kiểm đếm.');
        if (countedCash !== shift.expectedCash && !note) throw new OrderError(400,'Hãy ghi lý do chênh lệch.');
        const closed = await tx.cashShift.update({where:{id}, data:{
            activeCashier:null, closedAt:new Date(), expectedCash:shift.expectedCash, countedCash, note
        },include});
        return summary(closed);
    });
}));
module.exports = router;
