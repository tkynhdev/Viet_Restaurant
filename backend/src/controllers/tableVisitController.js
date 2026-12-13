const { PrismaClient } = require('@prisma/client');
const { createHash } = require('node:crypto');
const { cartSchema, quoteCart, OrderError } = require('../utils/orderValidation');
const { tableCode, validTableCode, lockTable, activeVisit, closeVisit, notifyTable } = require('../utils/tableVisits');
const prisma = new PrismaClient();
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function handle(handler) {
    return async (req, res) => {
        try {
            await handler(req, res, Number(req.params.id));
        } catch (err) {
            if (!(err instanceof OrderError)) console.error('Table visit:', err);
            res.status(err.status || 500).json({ message: err.status ? err.message : 'Không thể xử lý lượt phục vụ.' });
        }
    };
}

exports.qr = handle(async (req, res, id) => {
    const table = await prisma.table.findUnique({ where: { id } });
    if (!table) throw new OrderError(404, 'Không tìm thấy bàn.');
    res.json({ code: tableCode(id) });
});

exports.menu = handle(async (req, res, id) => {
    if (!validTableCode(id, req.params.code)) throw new OrderError(404, 'Mã QR không hợp lệ.');
    const table = await prisma.table.findUnique({ where: { id }, select: { name: true } });
    if (!table) throw new OrderError(404, 'Không tìm thấy bàn.');
    const visit = await activeVisit(prisma, id);
    const menu = await prisma.menu.findMany({ where: { isAvailable: true }, orderBy: [{ category: 'asc' }, { name: 'asc' }] });
    res.set('Cache-Control', 'no-store').json({ table, visitId: visit?.id ?? null, menu });
});

exports.send = handle(async (req, res, id) => {
    if (!validTableCode(id, req.params.code)) throw new OrderError(404, 'Mã QR không hợp lệ.');
    const { visitId, requestId, cartItems } = req.body;
    if (typeof visitId !== 'string' || typeof requestId !== 'string' || !uuid.test(visitId) || !uuid.test(requestId)) {
        throw new OrderError(400, 'Lượt phục vụ hoặc mã gửi đơn không hợp lệ.');
    }
    const { error, value } = cartSchema.validate(cartItems);
    if (error) throw new OrderError(400, 'Giỏ hàng hoặc số lượng không hợp lệ.');
    const normalized = value.map(({ id, quantity }) => ({ id, quantity })).sort((a, b) => a.id - b.id);
    const requestHash = createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
    const { order, created } = await prisma.$transaction(async tx => {
        const table = await lockTable(tx, id);
        const visit = await tx.tableVisit.findUnique({ where: { id: visitId } });
        if (visit?.tableId !== id) throw new OrderError(409, 'Lượt phục vụ không còn hiệu lực.');
        const existing = await tx.order.findUnique({ where: { tableVisitId_requestId: { tableVisitId: visitId, requestId } } });
        if (existing) {
            if (existing.requestHash !== requestHash) throw new OrderError(409, 'Mã gửi đã được dùng cho giỏ khác.');
            return { order: existing, created: false };
        }
        if (visit.closedAt || table.status !== 'OCCUPIED') throw new OrderError(409, 'Lượt phục vụ đã đóng.');
        const { totalPrice, orderItems } = await quoteCart(tx, normalized);
        const order = await tx.order.create({
            data: { tableId: id, tableVisitId: visitId, requestId, requestHash, totalPrice, items: { create: orderItems } }
        });
        return { order, created: true };
    });
    if (created) req.app.get('socketio').to('staff').emit('new_order', { id: order.id });
    res.status(created ? 201 : 200).json({ id: order.id, totalPrice: order.totalPrice });
});

function visitOrders(tx, tableVisitId) {
    return tx.order.findMany({ where: { tableVisitId }, orderBy: { id: 'asc' }, select: {
        id: true, totalPrice: true, discount: true, voucherCode: true, orderStatus: true, paymentStatus: true, paymentMethod: true,
        items: { select: { id: true, quantity: true, price: true, menu: { select: { name: true } } } }
    } });
}

exports.summary = handle(async (req, res, id) => {
    const visit = await activeVisit(prisma, id);
    const orders = visit ? await visitOrders(prisma, visit.id) : [];
    res.set('Cache-Control', 'no-store').json({ visitId: visit?.id ?? null, orders });
});

exports.checkout = handle(async (req, res, id) => {
    const { visitId, orderIds, expectedDue, paymentMethod } = req.body;
    if (typeof visitId !== 'string' || !uuid.test(visitId) || !Array.isArray(orderIds) || !Number.isSafeInteger(expectedDue) || !['CASH', 'BANK'].includes(paymentMethod)) {
        throw new OrderError(400, 'Thông tin thanh toán lượt phục vụ không hợp lệ.');
    }
    const result = await prisma.$transaction(async tx => {
        const table = await lockTable(tx, id);
        const visit = await activeVisit(tx, id);
        if (visit?.id !== visitId) throw new OrderError(409, 'Lượt phục vụ đã thay đổi.');
        await tx.$queryRaw`SELECT id FROM \`Order\` WHERE tableVisitId = ${visit.id} FOR UPDATE`;
        const orders = await visitOrders(tx, visit.id);
        const due = orders.filter(order => order.orderStatus !== 'FAILED' && order.paymentStatus !== 'PAID')
            .reduce((sum, order) => sum + order.totalPrice, 0);
        if (due !== expectedDue) throw new OrderError(409, 'Số tiền đã thay đổi. Vui lòng kiểm tra lại hóa đơn.');
        if (JSON.stringify(orders.map(order => order.id)) !== JSON.stringify(orderIds)) {
            throw new OrderError(409, 'Có đơn mới. Vui lòng kiểm tra lại hóa đơn.');
        }
        if (orders.some(order => order.paymentMethod === 'VNPAY' && order.paymentStatus !== 'PAID' && order.orderStatus !== 'FAILED')) {
            throw new OrderError(409, 'Bàn còn đơn chờ đối soát VNPAY.');
        }
        await tx.order.updateMany({
            where: { tableVisitId: visit.id, paymentMethod: { not: 'VNPAY' }, paymentStatus: { not: 'PAID' }, orderStatus: { not: 'FAILED' } },
            data: { paymentStatus: 'PAID', paymentMethod }
        });
        const closedTable = await closeVisit(tx, id, visit);
        return { table: closedTable, orders: await visitOrders(tx, visit.id), name: table.name };
    }, { isolationLevel: 'ReadCommitted' });
    notifyTable(req.app.get('socketio'), result.table);
    res.json(result);
});

exports.history = handle(async (req, res, id) => {
    const visits = await prisma.tableVisit.findMany({ where: { tableId: id, closedAt: { not: null } },
        select: { id: true, closedAt: true }, orderBy: { closedAt: 'desc' }, take: 20 });
    res.json(visits);
});

exports.receipt = handle(async (req, res, id) => {
    const visit = await prisma.tableVisit.findFirst({ where: { id: req.params.visitId, tableId: id, closedAt: { not: null } } });
    if (!visit) throw new OrderError(404, 'Không tìm thấy hóa đơn lượt phục vụ.');
    res.json({ visitId: visit.id, closed: true, closedAt: visit.closedAt, orders: await visitOrders(prisma, visit.id) });
});
