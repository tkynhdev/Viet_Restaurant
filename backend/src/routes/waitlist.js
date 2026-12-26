const router = require('express').Router();
const Joi = require('joi');
const { PrismaClient } = require('@prisma/client');
const { verifyOperations } = require('../middleware/authMiddleware');
const { OrderError } = require('../utils/orderValidation');
const { lockTable, activeVisit, openVisit, notifyTable } = require('../utils/tableVisits');
const record = require('../utils/recordActivity');
const db = new PrismaClient();
const id = Joi.number().integer().positive().max(2147483647).required();
router.use(verifyOperations,(req,res,next)=>{
    res.set('Cache-Control','no-store');
    if (!['CASHIER','ADMIN'].includes(req.user.role)) return res.status(403).json({message:'Cần quyền thu ngân.'});
    next();
});
const run = fn=>async(req,res)=>{
    try {await fn(req,res);}
    catch(e){
        if(e.isJoi) return res.status(400).json({message:'Kiểm tra thông tin nhập.'});
        if(e instanceof OrderError) return res.status(e.status).json({message:e.message});
        if(['P2034','P2002','P2025'].includes(e.code)) return res.status(409).json({message:'Dữ liệu đã thay đổi. Hãy tải lại.'});
        console.error('Waitlist',e.code);
        res.status(500).json({message:'Không thể xử lý hàng chờ.'});
    }
};
const changed=req=>req.app.get('socketio').to('operations').emit('waitlist_updated');
router.get('/',run(async(req,res)=>{
    const now=new Date();
    const [queue,available]=await db.$transaction([
        db.waitEntry.findMany({where:{status:'WAITING'},orderBy:[{createdAt:'asc'},{id:'asc'}],
            select:{id:true,alias:true,people:true,createdAt:true}}),
        db.table.findMany({where:{status:'EMPTY',visits:{none:{closedAt:null}},
            bookings:{none:{status:'CONFIRMED',seatedVisitId:null,date:{lt:new Date(+now+5400000)},endAt:{gt:now}}}},
            select:{id:true,name:true,capacity:true,zone:true},orderBy:[{capacity:'asc'},{id:'asc'}]})
    ]);
    // Allocate suggestions in arrival order, smallest sufficient table first. No reservation until confirmed.
    const free=[...available];
    const rows=queue.map(row=>{
        const index=free.findIndex(table=>table.capacity>=row.people);
        return {...row,suggestion:index<0?null:free.splice(index,1)[0].id};
    });
    res.json({rows,available});
}));
router.post('/',run(async(req,res)=>{
    const data=await Joi.object({alias:Joi.string().trim().min(1).max(60).required(),
        people:Joi.number().integer().min(1).max(100).required(),
        requestId:Joi.string().guid({version:'uuidv4'}).required()}).required().validateAsync(req.body);
    const entry=await db.$transaction(async tx=>{
        const previous=await tx.waitEntry.findUnique({where:{requestId:data.requestId}});
        if(previous){
            if(previous.alias!==data.alias||previous.people!==data.people)throw new OrderError(409,'Mã yêu cầu đã dùng.');
            return previous;
        }
        const row=await tx.waitEntry.create({data});
        await record(tx,req.user,'WAIT_ADD',row.id,{people:row.people});
        return row;
    });
    changed(req);
    res.json({id:entry.id});
}));
router.put('/layout/:id',run(async(req,res)=>{
    if(req.user.role!=='ADMIN') throw new OrderError(403,'Chỉ quản trị viên được sửa sơ đồ.');
    const tableId=await id.validateAsync(req.params.id);
    const data=await Joi.object({zone:Joi.string().trim().max(50).required(),
        position:Joi.number().integer().min(0).max(999).required()}).required().validateAsync(req.body);
    await db.$transaction(async tx=>{
        await tx.table.update({where:{id:tableId},data});
        await record(tx,req.user,'TABLE_LAYOUT',tableId,data);
    });
    req.app.get('socketio').to('operations').emit('force_refetch_orders');
    changed(req);
    res.json(data);
}));
router.patch('/:id',run(async(req,res)=>{
    const entryId=await id.validateAsync(req.params.id);
    const {status,tableId}=await Joi.object({status:Joi.string().valid('CANCELLED','SEATED').required(),
        tableId:Joi.when('status',{is:'SEATED',then:id,otherwise:Joi.forbidden()})}).required().validateAsync(req.body);
    const table=await db.$transaction(async tx=>{
        const claimed=await tx.waitEntry.updateMany({where:{id:entryId,status:'WAITING'},data:{status,tableId,resolvedAt:new Date()}});
        if(!claimed.count) throw new OrderError(409,'Lượt chờ đã được xử lý.');
        const {people}=await tx.waitEntry.findUnique({where:{id:entryId}});
        await record(tx,req.user,tableId?'WAIT_SEAT':'WAIT_CANCEL',entryId,{people,tableId:tableId??null});
        if(!tableId)return null;
        const current=await lockTable(tx,tableId);
        if(current.capacity<people||current.status!=='EMPTY'||await activeVisit(tx,tableId))
            throw new OrderError(409,'Bàn không đủ chỗ hoặc đang có khách.');
        await openVisit(tx,tableId);
        return {...current,status:'OCCUPIED'};
    },{isolationLevel:'ReadCommitted'});
    if(table)notifyTable(req.app.get('socketio'),table);
    changed(req);
    res.json({id:entryId,status});
}));
module.exports=router;
