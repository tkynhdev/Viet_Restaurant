const Joi = require('joi');
const {descriptor,coordinates,distance,distanceToShop,hasFace}=require('../utils/attendanceProof');
const prisma = require('../db');
const timeZone = 'Asia/Ho_Chi_Minh';
const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('sv-SE', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const userFields = { username: true, role: true };
const pageSize=50;
const validPage=page=>Number.isInteger(page)&&page>=1&&page<=100000;
const input = Joi.object({
    action: Joi.string().valid('IN', 'OUT').required(),
    workDate: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
    faceData:descriptor, coordinates
});

function midnight(day) {
    return new Date(day + 'T00:00:00+07:00');
}

function addDays(date, days) {
    return new Date(date.getTime() + days * 86400000);
}

async function todayRecord(userId, workDate) {
    const record = await prisma.timekeeping.findUnique({ where: { userId_workDate: { userId, workDate } } });
    if (record) return record;
    // Preserve older logs and treat the earliest existing entry as the day's check-in.
    const start = midnight(workDate);
    return prisma.timekeeping.findFirst({
        where: { userId, workDate: null, checkIn: { gte: start, lt: addDays(start, 1) } },
        orderBy: [{ checkIn: 'asc' }, { id: 'asc' }]
    });
}

const shiftFor=(db,userId,workDate)=>db.workShift.findUnique({
    where:{userId_workDate:{userId,workDate}},select:{start:true,end:true}
});

exports.today = async (req, res) => {
    try {
        const workDate = dateFormat.format(new Date());
        res.json({ workDate, shift:await shiftFor(prisma,req.user.id,workDate), record: await todayRecord(req.user.id, workDate) });
    } catch {
        res.status(500).json({ message: 'Không tải được ngày công hiện tại.' });
    }
};

exports.checkIn = async (req, res) => {
    const { error, value } = input.validate(req.body);
    if (error) return res.status(400).json({ message: 'Yêu cầu chấm công không hợp lệ.' });

    const now = new Date();
    const workDate = dateFormat.format(now);
    if (value.workDate !== workDate) return res.status(409).json({ message: 'Đã sang ngày công mới. Hãy kiểm tra lại thao tác.' });
    const userId = req.user.id;
    try {
        const user=await prisma.user.findUnique({where:{id:userId},select:{faceData:true}});
        if(!hasFace(user?.faceData)) return res.status(403).json({message:'Vui lòng đăng ký khuôn mặt trước.'});
        if(distance(value.faceData,user.faceData)>=0.5) return res.status(403).json({message:'Khuôn mặt không khớp.'});
        const meters=distanceToShop(value.coordinates);
        if(value.coordinates.accuracy>500||meters>7000) return res.status(403).json({message:'Vị trí không hợp lệ hoặc độ chính xác GPS quá thấp.'});
        let record = await todayRecord(userId, workDate);
        let changed = false;
        if (value.action === 'IN' && !record) {
            try {
                record = await prisma.$transaction(async tx=>{
                    await tx.$queryRaw`SELECT id FROM User WHERE id=${userId} FOR UPDATE`;
                    const shift=await shiftFor(tx,userId,workDate);
                    return tx.timekeeping.create({ data: {
                        userId, workDate, checkIn: now, location: 'Cách quán '+Math.round(meters)+'m (GPS thiết bị)',
                        status: timeFormat.format(now) > (shift?.start??'08:30') ? 'LATE' : 'ON_TIME'
                    } });
                });
                changed = true;
            } catch (err) {
                if (err.code !== 'P2002') throw err;
                record = await todayRecord(userId, workDate);
                if (!record) throw err;
            }
        }
        if (value.action === 'OUT') {
            if (!record) return res.status(409).json({ message: 'Bạn cần chấm vào trước khi chấm ra.' });
            const result = await prisma.timekeeping.updateMany({
                where: { id: record.id, checkOutTime: null, checkIn: { lte: now } },
                data: { checkOutTime: now }
            });
            changed = result.count > 0;
            record = await prisma.timekeeping.findUnique({ where: { id: record.id } });
            if (!record?.checkOutTime) return res.status(409).json({ message: 'Ngày công vừa thay đổi. Vui lòng thử lại.' });
        }
        if (changed) req.app.get('socketio').to('admins').emit('new_checkin', { user: { username: req.user.username }, action: value.action });
        res.status(changed && value.action === 'IN' ? 201 : 200).json({ workDate, record, shift:await shiftFor(prisma,userId,workDate) });
    } catch {
        res.status(500).json({ message: 'Không lưu được chấm công.' });
    }
};

exports.getAllTimelogs = async (req, res) => {
    const page=Number(req.query.page??1);
    if(!validPage(page))return res.status(400).json({message:'Trang không hợp lệ.'});
    try {
        const [logs,total]=await prisma.$transaction([prisma.timekeeping.findMany({
            orderBy: [{checkIn:'desc'},{id:'desc'}], include:{user:{select:userFields}},
            take:pageSize,skip:(page-1)*pageSize
        }),prisma.timekeeping.count()]);
        res.set('X-Total-Count',String(total)).set('Cache-Control','no-store').json(logs);
    } catch {
        res.status(500).json({ message: 'Không tải được lịch sử chấm công.' });
    }
};

exports.summary = async (req, res) => {
    const month = Number(req.query.month);
    const year = Number(req.query.year);
    const page=Number(req.query.page??1);
    const userId=req.query.userId===undefined?undefined:Number(req.query.userId);
    const missing=req.query.missing??'false';
    if(!validPage(page)||(userId!==undefined&&(!Number.isInteger(userId)||userId<1||userId>2147483647))||!['true','false'].includes(missing))
        return res.status(400).json({message:'Bộ lọc không hợp lệ.'});
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2000 || year > 2099) {
        return res.status(400).json({ message: 'Tháng hoặc năm không hợp lệ.' });
    }
    const start = midnight(year + '-' + String(month).padStart(2, '0') + '-01');
    const end = midnight((month === 12 ? year + 1 : year) + '-' + String(month % 12 + 1).padStart(2, '0') + '-01');
    try {
        const period={checkIn:{gte:start,lt:end}};
        const filter={...period,...(userId?{userId}:{}),...(missing==='true'?{checkOutTime:null}:{})};
        // The database ranks duplicate legacy check-ins rather than loading the whole month into Node.
        const [rows,logs,total,monthTotal,late,missingTotal]=await prisma.$transaction([
            prisma.$queryRaw`
                WITH ranked AS (
                    SELECT userId,status,checkOutTime,ROW_NUMBER() OVER(
                        PARTITION BY userId,COALESCE(workDate,DATE_FORMAT(DATE_ADD(checkIn,INTERVAL 7 HOUR),'%Y-%m-%d'))
                        ORDER BY (workDate IS NULL),checkIn,id
                    ) AS rn FROM Timekeeping WHERE checkIn>=${start} AND checkIn<${end}
                )
                SELECT r.userId,u.username,u.role,COUNT(*) AS daysPresent,
                    SUM(r.status='ON_TIME') AS onTime,SUM(r.status='LATE') AS late,
                    SUM(r.checkOutTime IS NULL) AS missingCheckOut
                FROM ranked r JOIN \`User\` u ON u.id=r.userId WHERE rn=1 GROUP BY r.userId,u.username,u.role
                ORDER BY u.username`,
            prisma.timekeeping.findMany({where:filter,orderBy:[{checkIn:'desc'},{id:'desc'}],
                include:{user:{select:userFields}},skip:(page-1)*pageSize,take:pageSize}),
            prisma.timekeeping.count({where:filter}),prisma.timekeeping.count({where:period}),
            prisma.timekeeping.count({where:{...period,status:'LATE'}}),prisma.timekeeping.count({where:{...period,checkOutTime:null}})
        ]);
        const summary=rows.map(r=>({userId:r.userId,username:r.username,role:r.role,daysPresent:Number(r.daysPresent),
            onTime:Number(r.onTime),late:Number(r.late),missingCheckOut:Number(r.missingCheckOut)}));
        res.set('Cache-Control','no-store').json({logs,summary,page,pageSize,total,stats:{total:monthTotal,late,missing:missingTotal}});
    } catch {
        res.status(500).json({ message: 'Không tải được bảng công tháng.' });
    }
};
