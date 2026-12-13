const { PrismaClient } = require('@prisma/client');
const Joi = require('joi');
const prisma = new PrismaClient();
const timeZone = 'Asia/Ho_Chi_Minh';
const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('sv-SE', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const userFields = { username: true, role: true };
const input = Joi.object({
    action: Joi.string().valid('IN', 'OUT').required(),
    workDate: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
    location: Joi.string().trim().max(191).allow('').optional()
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

exports.today = async (req, res) => {
    try {
        const workDate = dateFormat.format(new Date());
        res.json({ workDate, record: await todayRecord(req.user.id, workDate) });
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
        let record = await todayRecord(userId, workDate);
        let changed = false;
        if (value.action === 'IN' && !record) {
            try {
                record = await prisma.timekeeping.create({ data: {
                    userId, workDate, checkIn: now, location: value.location,
                    status: timeFormat.format(now) > '08:30' ? 'LATE' : 'ON_TIME'
                } });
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
        res.status(changed && value.action === 'IN' ? 201 : 200).json({ workDate, record });
    } catch {
        res.status(500).json({ message: 'Không lưu được chấm công.' });
    }
};

exports.getAllTimelogs = async (req, res) => {
    try {
        res.json(await prisma.timekeeping.findMany({
            orderBy: { checkIn: 'desc' }, include: { user: { select: userFields } }
        }));
    } catch {
        res.status(500).json({ message: 'Không tải được lịch sử chấm công.' });
    }
};

exports.summary = async (req, res) => {
    const month = Number(req.query.month);
    const year = Number(req.query.year);
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2000 || year > 2099) {
        return res.status(400).json({ message: 'Tháng hoặc năm không hợp lệ.' });
    }
    const start = midnight(year + '-' + String(month).padStart(2, '0') + '-01');
    const end = midnight((month === 12 ? year + 1 : year) + '-' + String(month % 12 + 1).padStart(2, '0') + '-01');
    try {
        const logs = await prisma.timekeeping.findMany({
            where: { checkIn: { gte: start, lt: end } }, orderBy: [{ checkIn: 'asc' }, { id: 'asc' }],
            include: { user: { select: userFields } }
        });
        const days = new Map();
        for (const log of logs) {
            const key = log.userId + ':' + (log.workDate ?? dateFormat.format(log.checkIn));
            const existing = days.get(key);
            if (!existing || (!existing.workDate && log.workDate)) days.set(key, log);
        }
        const summary = new Map();
        for (const log of days.values()) {
            const row = summary.get(log.userId) ?? {
                userId: log.userId, ...log.user, daysPresent: 0, onTime: 0, late: 0, missingCheckOut: 0
            };
            row.daysPresent++;
            if (log.status === 'LATE') row.late++;
            else if (log.status === 'ON_TIME') row.onTime++;
            if (!log.checkOutTime) row.missingCheckOut++;
            summary.set(log.userId, row);
        }
        res.json({ logs: logs.reverse(), summary: [...summary.values()] });
    } catch {
        res.status(500).json({ message: 'Không tải được bảng công tháng.' });
    }
};
