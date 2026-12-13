const Joi = require('joi');
const { PrismaClient } = require('@prisma/client');
const { staffRoles } = require('../middleware/authMiddleware');
const prisma = new PrismaClient();
const select = { id: true, username: true, email: true, role: true, isActive: true };
const input = Joi.object({ role: Joi.string().valid(...staffRoles), isActive: Joi.boolean().strict() }).min(1);

exports.list = async (req, res) => {
    try {
        res.json(await prisma.user.findMany({ where: { role: { in: staffRoles } }, select, orderBy: { username: 'asc' } }));
    } catch {
        res.status(500).json({ message: 'Không tải được danh sách nhân sự.' });
    }
};

async function update(req, res, data) {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) return res.status(400).json({ message: 'Mã nhân viên không hợp lệ.' });
    if (id === req.user.id) return res.status(409).json({ message: 'Không thể tự đổi vai trò hoặc khóa tài khoản.' });
    try {
        const result = await prisma.$transaction(async tx => {
            const admins = await tx.$queryRawUnsafe("SELECT id FROM `User` WHERE role = 'ADMIN' AND isActive = 1 ORDER BY id FOR UPDATE");
            if (!admins.some(admin => admin.id === req.user.id)) return { status: 403 };
            const staff = await tx.user.findUnique({ where: { id }, select });
            if (!staff || !staffRoles.includes(staff.role)) return { status: 404 };
            if (staff.role === (data.role ?? staff.role) && staff.isActive === (data.isActive ?? staff.isActive)) return { staff };
            return {
                staff: await tx.user.update({ where: { id }, data: { ...data, sessionVersion: { increment: 1 } }, select }),
                changed: true
            };
        });
        if (result.status) return res.status(result.status).json({ message: 'Không tìm thấy nhân viên hoặc phiên quản trị đã hết hiệu lực.' });
        if (result.changed) req.app.get('socketio').in('user_' + id).disconnectSockets(true);
        res.json(result.staff);
    } catch {
        res.status(500).json({ message: 'Không cập nhật được nhân viên.' });
    }
}

exports.update = (req, res) => {
    const { error, value } = input.validate(req.body);
    if (error) return res.status(400).json({ message: 'Vai trò hoặc trạng thái không hợp lệ.' });
    return update(req, res, value);
};

// Khóa tài khoản để giữ lịch sử đơn và chấm công.
exports.disable = (req, res) => update(req, res, { isActive: false });
