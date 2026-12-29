const prisma = require('../db');
const { OrderError } = require('../utils/orderValidation');
const { lockTable, activeVisit, openVisit, closeVisit, notifyTable } = require('../utils/tableVisits');

// 1. Lấy danh sách bàn
exports.getTables = async (req, res) => {
    try {
        const tables = await prisma.table.findMany({ orderBy: { name: 'asc' } });
        res.json(tables);
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server khi lấy danh sách bàn' });
    }
};

// 2. Thêm bàn mới (Đã có validate)
exports.createTable = async (req, res) => {
    try {
        const { name, capacity } = req.body;

        if (!name || !name.trim()) {
            return res.status(400).json({ message: 'Tên bàn không được để trống.' });
        }

        const existingTable = await prisma.table.findUnique({
            where: { name: name.trim() }
        });
        if (existingTable) {
            return res.status(400).json({ message: 'Tên bàn này đã tồn tại!' });
        }

        const newTable = await prisma.table.create({
            data: {
                name: name.trim(),
                capacity: parseInt(capacity) || 4,
                status: 'EMPTY'
            }
        });

        const io = req.app.get('socketio');
        io.to('operations').emit('table_status_updated', newTable);
        res.status(201).json(newTable);
    } catch (err) {
        console.error("Lỗi tạo bàn:", err);
        res.status(500).json({ message: 'Lỗi server không xác định khi tạo bàn.' });
    }
};

// 3. Cập nhật trạng thái bàn
exports.updateTableStatus = async (req, res) => {
    try {
        const id = Number(req.params.id);
        const { status } = req.body;
        if (!['EMPTY', 'OCCUPIED'].includes(status)) throw new OrderError(400, 'Trạng thái bàn không hợp lệ.');
        const table = await prisma.$transaction(async tx => {
            const current = await lockTable(tx, id);
            const visit = await activeVisit(tx, id);
            if (status === 'OCCUPIED') {
                if (!visit) await openVisit(tx, id, null, req.body.guestCount);
                return tx.table.findUnique({ where: { id } });
            }
            if (visit) throw new OrderError(409, 'Hãy kết thúc lượt từ màn hình thanh toán.');
            return current.status === 'EMPTY' ? current : closeVisit(tx, id, null);
        });
        notifyTable(req.app.get('socketio'), table);
        res.json({ data: table });
    } catch (err) {
        res.status(err.status || 500).json({ message: err.status ? err.message : 'Lỗi cập nhật bàn.' });
    }
};

// 4. Xóa bàn
exports.deleteTable = async (req, res) => {
    try {
        const tableId = parseInt(req.params.id);

        // Kiểm tra xem bàn có đang được sử dụng không
        const ordersOnTable = await prisma.order.count({ where: { tableId: tableId } });
        if (ordersOnTable > 0) {
            return res.status(400).json({ message: 'Không thể xóa bàn đang có đơn hàng.' });
        }

        await prisma.table.delete({ where: { id: tableId } });

        const io = req.app.get('socketio');
        io.to('operations').emit('table_deleted', { id: tableId });

        res.json({ message: 'Đã xóa bàn' });
    } catch (err) {
        console.error("Lỗi xóa bàn:", err);
        res.status(500).json({ message: 'Không thể xóa (bàn có thể đang liên kết với các đơn hàng cũ)' });
    }
}

exports.floor = async (_req, res, next) => {
    try {
        const tables = await prisma.table.findMany({
            orderBy: { name: 'asc' },
            select: { id: true, name: true, status: true, capacity: true, zone:true, position:true,
                visits: { where: { closedAt: null }, orderBy: { openedAt: 'desc' }, take: 1,
                    select: { id:true, openedAt: true, orders: {
                        where: { orderStatus: { not: 'FAILED' }, paymentStatus: { not: 'PAID' } },
                        select: { totalPrice: true, payments: {
                            where: { status: 'TABLE_RECEIPT' }, select: { amount: true }
                        } }
                    } }
                }
            }
        });
        res.set('Cache-Control', 'no-store').json(tables.map(({ visits, ...table }) => ({
            ...table, visitId:visits[0]?.id??null, openedAt: visits[0]?.openedAt ?? null,
            due: (visits[0]?.orders ?? []).reduce((sum, order) => sum + Math.max(0,
                order.totalPrice - order.payments.reduce((paid, row) => paid + row.amount, 0)), 0)
        })));
    } catch (error) { next(error); }
};
