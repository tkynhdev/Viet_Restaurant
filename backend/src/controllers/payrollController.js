const Joi = require('joi');
const db = require('../db');
const record = require('../utils/recordActivity');
const {staffRoles} = require('../middleware/authMiddleware');
const {OrderError} = require('../utils/orderValidation');
const day = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'});
const clock = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const at = (date,time='00:00') => new Date(date+'T'+time+':00+07:00');
const id = Joi.number().integer().positive().max(2147483647).required();
const time = Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required();
const date = Joi.string().pattern(/^20\d\d-\d\d-\d\d$/).required();
const rate = id.max(10000000);
const version = Joi.number().integer().min(0).required();
const assignment = Joi.object({userId:id,workDate:date,start:time,end:time,hourly:rate,overtimeRate:rate,version}).required();
const key = (userId,workDate)=>({userId_workDate:{userId,workDate}});
const conflict = ()=>new OrderError(409,'Ca đã thay đổi. Hãy tải lại bảng công.');
const handle = fn => async (req,res)=>{
    res.set('Cache-Control','no-store');
    try { await fn(req,res); }
    catch(e){
        if(e.isJoi) return res.status(400).json({message:'Kiểm tra ngày, giờ và đơn giá.'});
        if(e instanceof OrderError) return res.status(e.status).json({message:e.message});
        if(['P2002','P2025','P2034'].includes(e.code)) return res.status(409).json({message:conflict().message});
        res.status(500).json({message:'Không xử lý được bảng lương.'});
    }
};

function calculate(shift,log){
    const result={regular:0,extra:0,basePay:0,extraPay:0,total:0};
    if(!shift) return {...result,state:'unscheduled'};
    if(!log) return {...result,state:'absent'};
    if(!log.checkOutTime) return {...result,state:'missing'};
    const {checkIn:a,checkOutTime:b}=log;
    if(b<=a || day.format(a)!==shift.workDate || day.format(b)!==shift.workDate)
        return {...result,state:'invalid'};
    const end=at(shift.workDate,shift.end);
    const minutes=ms=>Math.max(0,Math.floor(ms/60000));
    const regular=minutes(Math.min(end,b)-Math.max(at(shift.workDate,shift.start),a));
    const extra=minutes(b-Math.max(end,a));
    const basePay=Math.round(regular*shift.hourly/60);
    const extraPay=Math.round(Math.min(extra,shift.approved)*shift.overtimeRate/60);
    return {regular,extra,basePay,extraPay,total:basePay+extraPay,state:extra>shift.approved?'pending':'ready'};
}

exports.save=handle(async(req,res)=>{
    const {version:v,...s}=await assignment.validateAsync(req.body);
    if(!Number.isFinite(+at(s.workDate))||day.format(at(s.workDate))!==s.workDate||s.start>=s.end)
        throw new OrderError(400,'Ca phải bắt đầu và kết thúc trong cùng ngày.');
    const result=await db.$transaction(async tx=>{
        const [user]=await tx.$queryRaw`SELECT role,isActive FROM User WHERE id=${s.userId} FOR UPDATE`;
        if(!user?.isActive||!staffRoles.includes(user.role)) throw new OrderError(400,'Nhân viên không hoạt động.');
        const where=key(s.userId,s.workDate);
        const old=await tx.workShift.findUnique({where});
        if((old?.version??0)!==v)throw conflict();
        if(old?.approved)throw new OrderError(409,'Đưa số phút duyệt về 0 trước khi sửa ca.');
        const shift=old?await tx.workShift.update({where:{id:old.id,version:v},data:{...s,version:{increment:1}}})
            :await tx.workShift.create({data:s});
        const start=at(s.workDate);
        const logs=await tx.timekeeping.findMany({where:{userId:s.userId,OR:[{workDate:s.workDate},
            {workDate:null,checkIn:{gte:start,lt:new Date(+start+86400000)}}]}});
        for(const log of logs)await tx.timekeeping.update({where:{id:log.id},data:{status:clock.format(log.checkIn)>s.start?'LATE':'ON_TIME'}});
        await record(tx,req.user,'SHIFT_PLAN',shift.id,{userId:s.userId,date:s.workDate,start:s.start,end:s.end,version:shift.version});
        return shift;
    });
    res.json(result);
});

exports.change=handle(async(req,res)=>{
    const shiftId=await id.validateAsync(req.params.id);
    const remove=req.method==='DELETE';
    const input=await Joi.object({version:id,...(!remove&&{approved:Joi.number().integer().min(0).max(1440).required()})}).required().validateAsync(req.body);
    await db.$transaction(async tx=>{
        const shift=await tx.workShift.findUniqueOrThrow({where:{id:shiftId}});
        if(shift.version!==input.version)throw conflict();
        const start=at(shift.workDate);
        const log=await tx.timekeeping.findUnique({where:key(shift.userId,shift.workDate)})||
            await tx.timekeeping.findFirst({where:{userId:shift.userId,workDate:null,checkIn:{gte:start,lt:new Date(+start+86400000)}},orderBy:[{checkIn:'asc'},{id:'asc'}]});
        const where={id:shiftId,version:input.version};
        if(remove){
            if(log)throw new OrderError(409,'Không xóa ca đã chấm công.');
            await tx.workShift.delete({where});
        }else{
            if(input.approved>calculate(shift,log).extra)throw new OrderError(400,'Vượt số phút tăng ca thực tế.');
            await tx.workShift.update({where,data:{approved:input.approved,version:{increment:1}}});
        }
        await record(tx,req.user,remove?'SHIFT_REMOVE':'SHIFT_OT',shiftId,{userId:shift.userId,date:shift.workDate,approved:input.approved??0});
    },{isolationLevel:'Serializable'});
    res.json({ok:true});
});

async function report(month){
    await Joi.string().pattern(/^20\d\d-(0[1-9]|1[0-2])$/).required().validateAsync(month);
    const first=month+'-01', start=at(first);
    const next=day.format(new Date(+start+32*86400000)).slice(0,7)+'-01';
    const fields={username:true,id:true,role:true};
    const [staff,shifts,logs]=await db.$transaction([
        db.user.findMany({where:{role:{in:staffRoles},isActive:true},select:fields,orderBy:{username:'asc'}}),
        db.workShift.findMany({where:{workDate:{gte:first,lt:next}},include:{user:{select:fields}}}),
        db.timekeeping.findMany({where:{checkIn:{gte:start,lt:at(next)}},select:{userId:true,user:{select:fields},workDate:true,checkIn:true,checkOutTime:true},orderBy:[{checkIn:'asc'},{id:'asc'}]})
    ]);
    const map=new Map(shifts.map(s=>[s.userId+':'+s.workDate,{shift:s}]));
    for(const log of logs){
        const k=log.userId+':'+(log.workDate||day.format(log.checkIn));
        const row=map.get(k)||{};
        if(!row.log||(!row.log.workDate&&log.workDate))row.log=log;
        map.set(k,row);
    }
    const totals=new Map();
    const rows=Array.from(map.values(),({shift,log})=>{
        const {username,id:userId}=(shift||log).user;
        const workDate=shift?.workDate||day.format(log.checkIn);
        const pay=calculate(shift,log);
        const sum=totals.get(userId)||{username,userId,regular:0,approved:0,basePay:0,extraPay:0,total:0};
        for(const k of ['regular','basePay','extraPay','total'])sum[k]+=pay[k];
        sum.approved+=Math.min(shift?.approved||0,pay.extra);
        totals.set(userId,sum);
        return {username,userId,workDate,shift,checkIn:log&&clock.format(log.checkIn),
            checkOut:log?.checkOutTime&&clock.format(log.checkOutTime),...pay};
    }).sort((a,b)=>a.workDate.localeCompare(b.workDate)||a.username.localeCompare(b.username));
    return {staff,rows,totals:[...totals.values()]};
}
exports.read=handle(async(req,res)=>res.json(await report(req.query.month)));
exports.download=handle(async(req,res)=>{
    const {rows,totals}=await report(req.query.month);
    const Excel=require('exceljs');
    const book=new Excel.Workbook();
    function sheet(name,headers,values){
        const ws=book.addWorksheet(name,{views:[{state:'frozen',ySplit:1}]});
        ws.columns=headers.map(header=>({header,width:22}));
        ws.addRows(values);
        ws.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};
        ws.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF14352A'}};
        headers.forEach((h,i)=>{if(h.includes('₫'))ws.getColumn(i+1).numFmt='#,##0';});
        ws.autoFilter={from:{row:1,column:1},to:{row:1,column:headers.length}};
    }
    sheet('Tạm tính '+req.query.month,['Nhân viên','Phút trong ca','Phút duyệt','Lương ca ₫','Tăng ca ₫','Tổng ₫'],
        totals.map(x=>[x.username,x.regular,x.approved,x.basePay,x.extraPay,x.total]));
    const states={absent:'Chưa chấm',invalid:'Kiểm tra giờ',missing:'Thiếu giờ ra',unscheduled:'Chưa xếp ca',pending:'Còn phút chưa duyệt',ready:'Đã tính'};
    sheet('Chi tiết',['Ngày','Nhân viên','Ca','Vào','Ra','₫/giờ','₫/giờ tăng ca','Phút trong ca','Phút sau ca','Phút duyệt','Tổng ₫','Trạng thái'],
        rows.map(r=>[r.workDate,r.username,r.shift?r.shift.start+'–'+r.shift.end:'',r.checkIn,r.checkOut,
            r.shift?.hourly,r.shift?.overtimeRate,r.regular,r.extra,r.shift?.approved,r.total,states[r.state]]));
    const buffer=await book.xlsx.writeBuffer();
    res.attachment('luong-'+req.query.month+'.xlsx').send(buffer);
});
