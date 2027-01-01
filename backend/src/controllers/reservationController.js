const { returnStock } = require('../utils/inventory');
const { releaseVoucher } = require('../utils/voucher');
const Joi = require('joi');

const prisma = require('../db');

const { bookingSchema, OrderError, canTransitionOrder, bookingIssue, normalizePhone, bookingNote } = require('../utils/orderValidation');

const requestSchema = bookingSchema.keys({ requestId: Joi.string().guid().lowercase().optional() });

// 1. Khách tạo đơn đặt bàn
exports.createReservation = async (req, res) => {
    try {
        const { error, value } = requestSchema.validate(req.body);
        if (error) return res.status(400).json({ message: 'Kiểm tra lại thông tin đặt bàn.' });

        const { requestId, name, phone, date, people } = value;
        const note = bookingNote(value);
        if (note?.length > 191) return res.status(400).json({ message: 'Ghi chú đặt bàn quá dài.' });
        const userId = req.user?.id ?? null;
        const where = requestId ? { bookingRequestId: requestId } : null;

        const replay = booking => {
            if (booking.userId !== userId || booking.name !== name || (booking.phone !== phone && booking.phone !== normalizePhone(phone)) ||
                booking.date.getTime() !== date.getTime() || booking.people !== people ||
                (booking.note ?? '') !== (note ?? '')) {
                return res.status(409).json({ message: 'Mã yêu cầu đã được dùng cho thông tin khác.' });
            }
            return res.json({ message: 'Đã tiếp nhận yêu cầu.', data: { id: booking.id, status: booking.status } });
        };

        const previous = where && await prisma.reservation.findUnique({ where });
        if (previous) return replay(previous);
        const issue = bookingIssue(value);
        if (issue) return res.status(400).json({ message: issue });

        let newBooking;
        try {
            newBooking = await prisma.reservation.create({
                data: { name, phone: normalizePhone(phone), date, people, note, userId, bookingRequestId: requestId, status: 'PENDING' }
            });
        } catch (err) {
            if (err.code !== 'P2002' || !where) throw err;
            const existing = await prisma.reservation.findUnique({ where });
            if (!existing) throw err;
            return replay(existing);
        }

        // --- GỬI THÔNG BÁO SOCKET.IO ---
        const io = req.app.get('socketio');
        io.to('operations').emit('new_reservation', { id: newBooking.id }); // Gửi sự kiện 'new_reservation'

        if (userId) io.to('user_' + userId).emit('reservation_status_updated', { id: newBooking.id });
        res.status(201).json({ message: 'Đặt bàn thành công!', data: newBooking });
    } catch (err) {
        console.log(err);
        res.status(500).json({ message: 'Lỗi server' });
    }
};

// 2. Admin lấy danh sách đặt bàn
exports.getAllReservations = async (req, res) => {
    try {
        const { day, q, filter, page } = req.query;
        const pageNumber = Number(page || 1);
        if (!Number.isSafeInteger(pageNumber) || pageNumber < 1 || pageNumber > 1000000) return res.sendStatus(400);
        const date = day || new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
        const start = new Date(date + 'T00:00:00+07:00');
        if (!Number.isFinite(start.getTime())) return res.sendStatus(400);
        const conditions = [];
        if (day || filter === 'today') conditions.push({ date: { gte: start, lt: new Date(start.getTime() + 86400000) } });
        else if (filter === 'upcoming') conditions.push({ OR: [{ status: 'PENDING' }, { status: 'CONFIRMED', date: { gte: start } }] });
        else if (filter === 'arrivals') conditions.push({status:'CONFIRMED',seatedVisitId:null,
            date:{gte:new Date(Date.now()-90*60000),lte:new Date(Date.now()+30*60000)}});
        else if (filter === 'overdue') conditions.push({ status:'PENDING', date:{lte:new Date()} });
        else if (filter === 'PENDING') conditions.push({ status: 'PENDING' });
        if (q) {
            const search = String(q).trim().replace(/^#/, '');
            const matches = [{ name: { contains: search } }, { phone: { contains: search } }];
            if (/^\d{1,9}$/.test(search)) matches.push({ id: Number(search) });
            conditions.push({ OR: matches });
        }
        const where = { AND: conditions };
        const list = await prisma.reservation.findMany({
            where, ...(page && { skip: (pageNumber - 1) * 20, take: 20 }),
            orderBy: page ? [{ date: 'asc' }, { id: 'asc' }] : { createdAt: 'desc' },
            include: {
                seatedVisit: { select: { closedAt: true } },
                scheduledTable: { select: { name: true } },
                user: { select: { username: true } },
                orders: {
                    include: {
                        items: {
                            include: {
                                menu: true // <-- Đã giữ nguyên dòng bạn thêm
                            }
                        }
                    }
                }
            }
        });
        if (!page) return res.json(list);
        const [total, pending] = await Promise.all([prisma.reservation.count({ where }), prisma.reservation.count({ where: { status: 'PENDING' } })]);
        res.json({ list, total, pending });
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server' });
    }
};

// 3. Khách xem lịch sử đặt bàn của mình
exports.getMyReservations = async (req, res) => {
    try {
        const userId = req.user.id;
        const list = await prisma.reservation.findMany({
            where: { userId: userId },
            orderBy: { createdAt: 'desc' }
        });
        res.json(list);
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server' });
    }
};

const reservationTransitions = {
    PENDING: ['CONFIRMED', 'REJECTED'],
    CONFIRMED: ['COMPLETED', 'REJECTED', 'NO_SHOW']
};

exports.updateStatus = async (req, res) => {
    const id = Number(req.params.id);
    const { status } = req.body;
    if (!Number.isInteger(id) || id < 1 || id > 2147483647 ||
        !['CONFIRMED', 'REJECTED', 'COMPLETED', 'NO_SHOW'].includes(status)) {
        return res.status(400).json({ message: 'Mã hoặc trạng thái đặt bàn không hợp lệ.' });
    }

    try {
        const { reservation, canceledOrders } = await prisma.$transaction(async tx => {
            await tx.$queryRaw`SELECT id FROM \`Reservation\` WHERE id = ${id} FOR UPDATE`;
            const current = await tx.reservation.findUnique({ where: { id }, include: {
                orders: { select: { id: true, totalPrice:true, voucherCode: true, userId: true, tableVisitId: true, orderStatus: true, paymentStatus: true, paymentMethod: true } }
            } });
            if (!current) throw new OrderError(404, 'Không tìm thấy lượt đặt bàn.');
            const { orders, ...reservation } = current;
            if (reservation.status === status) return { reservation, canceledOrders: [] };
            if (!reservationTransitions[reservation.status]?.includes(status)) {
                throw new OrderError(409, 'Không thể chuyển lượt đặt bàn sang trạng thái này.');
            }

            if (status === 'CONFIRMED' && reservation.date <= new Date()) {
                throw new OrderError(409, 'Đã quá giờ hẹn. Hãy liên hệ khách trước khi xử lý.');
            }
            const activeOrders = orders.filter(order => !['COMPLETED', 'FAILED'].includes(order.orderStatus));
            if (status === 'COMPLETED' && reservation.seatedVisitId &&
                await tx.tableVisit.findFirst({where:{id:reservation.seatedVisitId,closedAt:null},select:{id:true}})) {
                throw new OrderError(409,'Hãy chốt bàn tại màn hình thu ngân trước khi hoàn tất đặt bàn.');
            }
            if (status === 'COMPLETED' && activeOrders.length) {
                throw new OrderError(409, 'Hãy xử lý xong các đơn liên kết trước khi hoàn tất đặt bàn.');
            }

            if (status === 'NO_SHOW' && Date.now() < reservation.date.getTime() + 15 * 60000) {
                throw new OrderError(409, 'Chờ tối thiểu 15 phút sau giờ hẹn.');
            }
            const canceled = status === 'REJECTED' || status === 'NO_SHOW';
            if (canceled) {
                if (reservation.seatedVisitId) throw new OrderError(409, 'Khách đã nhận bàn.');
                if (orders.some(order => (order.paymentStatus === 'PAID' && order.totalPrice > 0) || order.orderStatus === 'COMPLETED') ||
                    activeOrders.some(order => (order.paymentMethod === 'VNPAY' && order.totalPrice > 0) || !canTransitionOrder(order, 'FAILED', 'FAILED'))) {
                    throw new OrderError(409, 'Có đơn đã thu tiền, đang đối soát hoặc đang chế biến. Hãy xử lý đơn liên kết trước.');
                }
                for (const order of activeOrders) {
                    await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${order.id} FOR UPDATE`;
                    if (await tx.payment.count({ where: { orderId: order.id, status: 'TABLE_RECEIPT' } })) {
                        throw new OrderError(409, 'Đơn đã thu tiền tại bàn.');
                    }
                    const changed = await tx.order.updateMany({
                        where: { id: order.id, orderStatus: order.orderStatus, paymentStatus: order.paymentStatus },
                        data: { orderStatus: 'FAILED', paymentStatus: 'FAILED' }
                    });
                    if (changed.count) {
                        await returnStock(tx, order.id);
                        await releaseVoucher(tx, order);
                    }
                    if (!changed.count) throw new OrderError(409, 'Đơn liên kết vừa thay đổi. Hãy tải lại và thử lại.');
                }
            }

            const updated = await tx.reservation.update({ where: { id }, data: { status } });
            return { reservation: updated, canceledOrders: canceled ? activeOrders : [] };
        });

        const io = req.app.get('socketio');
        let audience = io.to('operations');
        if (reservation.userId) audience = audience.to('user_' + reservation.userId);
        audience.emit('reservation_status_updated', { id });
        for (const order of canceledOrders) {
            io.to('staff').emit('order_updated', { id: order.id });
            notifyVisit(io, order.tableVisitId);
            if (order.userId) io.to('user_' + order.userId).emit('order_status_updated', { id: order.id });
        }
        return res.json({ message: 'Đã cập nhật đặt bàn.', data: reservation });
    } catch (err) {
        if (err instanceof OrderError) return res.status(err.status).json({ message: err.message });
        console.error(err);
        return res.status(500).json({ message: 'Không thể cập nhật đặt bàn.' });
    }
};
const { lockTable, openVisit, notifyTable, notifyVisit } = require('../utils/tableVisits');

exports.schedule = async (req, res) => {
    const id = Number(req.params.id);
    const tableId = req.body.tableId;
    const minutes = req.body.minutes;
    const arriving = req.path.endsWith('/arrival');
    if (!Number.isSafeInteger(id) || !Number.isSafeInteger(tableId) ||
        ![60, 90, 120, 180].includes(minutes)) return res.status(400).json({ message: 'Bàn hoặc thời lượng không hợp lệ.' });
    try {
        const result = await prisma.$transaction(async tx => {
            await tx.$queryRaw`SELECT id FROM Reservation WHERE id = ${id} FOR UPDATE`;
            const table = await lockTable(tx, tableId);
            const booking = await tx.reservation.findUnique({ where: { id }, include: { orders: true } });
            if (!booking) throw new OrderError(404, 'Không tìm thấy lượt đặt.');
            if (booking.seatedVisitId && arriving && booking.scheduledTableId === tableId) return { booking };
            if (booking.status !== 'CONFIRMED' || booking.seatedVisitId) throw new OrderError(409, 'Chỉ xếp bàn cho lượt đã duyệt và chưa đón khách.');
            if (booking.people > table.capacity) throw new OrderError(409, 'Bàn không đủ ghế.');
            const endAt = new Date(booking.date.getTime() + minutes * 60000);
            if (endAt <= new Date()) throw new OrderError(409, 'Khung giờ đã kết thúc.');
            const start = arriving ? new Date(Math.min(Date.now(), booking.date.getTime())) : booking.date;
            const overlap = await tx.reservation.findFirst({ where: { id: { not: id }, scheduledTableId: tableId,
                status: 'CONFIRMED', OR: [{ seatedVisitId: null }, { seatedVisit: { closedAt: null } }], date: { lt: endAt }, endAt: { gt: start } } });
            if (overlap) throw new OrderError(409, 'Bàn đã có lượt đặt trong khung giờ này.');
            let visit;
            if (arriving) {
                if (booking.orders.some(order => order.orderStatus !== 'FAILED' &&
                    order.paymentMethod === 'VNPAY' && order.paymentStatus !== 'PAID')) {
                    throw new OrderError(409, 'Đơn đang chờ đối soát VNPAY.');
                }
                if (table.status !== 'EMPTY' || booking.orders.some(order => order.tableVisitId))
                    throw new OrderError(409, 'Bàn đang phục vụ hoặc đơn đã được xếp bàn.');
                if (booking.date.getTime() > Date.now() + 30 * 60000) {
                    throw new OrderError(409, 'Chỉ có thể nhận bàn sớm tối đa 30 phút.');
                }
                visit = await openVisit(tx, tableId, id, booking.people);
                await tx.order.updateMany({ where: { reservationId: id, orderStatus: { not: 'FAILED' } },
                    data: { tableId, tableVisitId: visit.id } });
            }
            const updated = await tx.reservation.update({ where: { id }, data: { scheduledTableId: tableId, endAt, seatedVisitId: visit?.id } });
            return { booking: updated, table: visit && { ...table, status: 'OCCUPIED' } };
        });
        const io = req.app.get('socketio');
        if (result.table) notifyTable(io, result.table);
        io.to('operations').emit('reservation_status_updated', { id });
        if (result.booking.userId) io.to('user_' + result.booking.userId).emit('reservation_status_updated', { id });
        res.json(result.booking);
    } catch (error) {
        res.status(error.status || 500).json({ message: error.status ? error.message : 'Không thể cập nhật lịch bàn.' });
    }
};

exports.availableTables = async (req, res, next) => {
    try {
        const id=Number(req.params.id);
        if(!Number.isInteger(id)||id<1||id>2147483647)return res.status(400).json({message:'Mã đặt bàn không hợp lệ.'});
        const minutes = Number(req.query.minutes);
        if (![60, 90, 120, 180].includes(minutes)) return res.sendStatus(400);
        const booking = await prisma.reservation.findUnique({ where: { id } });
        if (!booking) return res.sendStatus(404);
        const end = new Date(booking.date.getTime() + minutes * 60000);
        const tables = await prisma.table.findMany({ where: { capacity: { gte: booking.people },
            bookings: { none: { id: { not: booking.id }, status: 'CONFIRMED', OR: [{ seatedVisitId: null }, { seatedVisit: { closedAt: null } }], date: { lt: end }, endAt: { gt: booking.date } } }
        }, orderBy: [{ capacity: 'asc' }, { name: 'asc' }] });
        res.json(tables);
    } catch (err) { next(err); }
};
