const router = require('express').Router();
const Joi = require('joi');
const { verifyOperations } = require('../middleware/authMiddleware');
const { OrderError } = require('../utils/orderValidation');
const { lockShift } = require('../utils/cashShift');
const db = require('../db');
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
router.get('/status',run(async req => ({
    active:!!await db.cashShift.findUnique({where:{activeCashier:req.user.id},select:{id:true}})
})));
const day=Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).custom((v,h)=>{
    const date=new Date(v+'T00:00:00Z');
    return Number.isFinite(+date)&&date.toISOString().startsWith(v)?v:h.error('any.invalid');
});
async function filters(req){
    const {from,to,method,staff,page}=await Joi.object({
        from:day,to:day,method:Joi.string().valid('CASH','BANK','MOMO'),
        staff:Joi.number().integer().positive().max(2147483647),
        page:Joi.number().integer().min(1).max(100000).default(1)
    }).validateAsync(req.query);
    if(from&&to&&from>to)throw new OrderError(400,'Khoảng ngày không hợp lệ.');
    const cashierId=req.user.role==='ADMIN'?staff:req.user.id;
    const start=v=>new Date(v+'T00:00:00+07:00');
    return {page,where:{shiftId:null,status:{in:['DIRECT_RECEIPT','TABLE_RECEIPT']},
        cashierId,bankCode:method,createdAt:{gte:from?start(from):undefined,
            lt:to?new Date(+start(to)+86400000):undefined}}};
}
router.get('/outside.xlsx',async(req,res)=>{
    try{
        const {where}=await filters(req);
        const rows=await db.payment.findMany({where,orderBy:{id:'desc'},select:{...receipt,cashierId:true},take:10001});
        if(rows.length>10000)return res.status(422).json({message:'Hãy thu hẹp khoảng ngày.'});
        const book=new (require('exceljs').Workbook)();
        const sheet=book.addWorksheet('Thu ngoài ca');
        sheet.addRow(['Mã thu','Thời gian (VN)','Đơn','Mã nhân viên','Hình thức','Số tiền (VND)']);
        for(const r of rows)sheet.addRow([r.id,r.createdAt.toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}),
            r.orderId,r.cashierId,r.bankCode,r.amount]);
        sheet.addRow(['Tổng',null,null,null,null,rows.reduce((s,r)=>s+r.amount,0)]);
        sheet.columns.forEach(c=>{c.width=c.number===2?25:18;});
        sheet.getColumn(6).numFmt='#,##0';
        sheet.getRow(1).font={bold:true};
        res.set('Cache-Control','no-store').attachment('thu-ngoai-ca.xlsx').send(Buffer.from(await book.xlsx.writeBuffer()));
    }catch(err){res.status(err.isJoi||err.status===400?400:500).json({message:'Không xuất được báo cáo.'});}
});
router.get('/',run(async req => {
    const cashierId=req.user.id;
    const {where,page}=await filters(req);
    const [active,history,amounts,rows] = await db.$transaction([
        db.cashShift.findUnique({where:{activeCashier:cashierId},include}),
        db.cashShift.findMany({where:req.user.role==='ADMIN'?{}:{cashierId},
            orderBy:{id:'desc'},take:30,include}),
        db.payment.aggregate({where,_sum:{amount:true},_count:true}),
        db.payment.findMany({where,select:{...receipt,cashierId:true},orderBy:{id:'desc'},skip:(page-1)*30,take:30})
    ]);
    return { outside:{page,total:amounts._sum.amount??0,count:amounts._count,rows}, active:active && summary(active,true), history:history.map(row=>summary(row)) };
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
