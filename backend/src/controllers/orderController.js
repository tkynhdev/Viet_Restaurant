const recordActivity = require('../utils/recordActivity');
const { requireShift } = require('../utils/cashShift');
const { kitchenWait, kitchenWhere, sortQueue } = require('../utils/kitchenWait');
const { createStockOrder, returnStock } = require('../utils/inventory');
const prisma = require('../db');
const { releaseVoucher, voucherCode, quoteVoucher } = require('../utils/voucher');
const { guestPaymentToken } = require('../utils/vnpay');
const { createHash } = require('node:crypto');
const { cartSchema, bookingSchema, quoteCart, OrderError, canTransitionOrder, bookingIssue, normalizePhone, bookingNote } = require('../utils/orderValidation');
const { activeVisit, lockTable, openVisit, closeVisit, notifyTable, notifyVisit } = require('../utils/tableVisits');

// 1. Tạo đơn hàng (Khách đặt - Có hỗ trợ VNPAY/Tiền mặt/Đặt bàn)
exports.createOrder = async (req, res) => {
    try {
        const { cartItems, bookingInfo, paymentMethod, voucherCode: suppliedCode, expectedTotal, requestId } = req.body;
        const method = paymentMethod ?? 'CASH';
        const userId = req.user?.id ?? null;
        if (!['CASH', 'BANK', 'MOMO', 'VNPAY'].includes(method)) {
            return res.status(400).json({ message: 'Phương thức thanh toán không hợp lệ.' });
        }
        if (requestId !== undefined && (typeof requestId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId))) {
            return res.status(400).json({ message: 'Mã yêu cầu đặt món không hợp lệ.' });
        }
        const checkoutRequestId = requestId?.toLowerCase();
        const { error: cartError, value: cart } = cartSchema.validate(cartItems);
        if (cartError) throw new OrderError(400, 'Giỏ hàng hoặc số lượng món không hợp lệ.');

        let booking, branchId;
        if (bookingInfo != null) {
            const { error, value } = bookingSchema.validate(bookingInfo);
            if (error) return res.status(400).json({ message: 'Thông tin đặt bàn không hợp lệ.' });
            const { name, phone, date, people } = value;
            branchId = value.branchId;
            const note = bookingNote(value);
            if (note?.length > 191) throw new OrderError(400, 'Ghi chú đặt bàn quá dài.');
            booking = { name, phone, date, people, note };
        }
        const code = suppliedCode != null && suppliedCode !== '' ? voucherCode(suppliedCode) : null;
        const requestHash = checkoutRequestId && createHash('sha256').update(JSON.stringify({
            items: cart.map(({ id, quantity, note }) => ({ id, quantity, ...(note && { note }) })).sort((a, b) => a.id - b.id),
            booking, method, code, expectedTotal
        })).digest('hex');
        const include = {
            reservation: true,
            user: { select: { username: true } },
            table: true,
            items: { include: { menu: true } }
        };
        const findPrevious = () => prisma.order.findUnique({ where: { checkoutRequestId }, include });
        const reply = (order, status) => {
            if (checkoutRequestId && (order.userId !== userId || order.requestHash !== requestHash)) {
                return res.status(409).json({ message: 'Mã yêu cầu đã dùng cho một đơn khác.' });
            }
            const { checkoutRequestId: _request, requestHash: _hash, ...data } = order;
            const paymentToken = userId === null ? guestPaymentToken(order.id) : undefined;
            return res.status(status).json({ ...data, paymentToken });
        };
        const previous = checkoutRequestId && await findPrevious();
        if (previous) return reply(previous, 200);
        if (booking) {
            const issue = bookingIssue({ ...booking, branchId });
            if (issue) throw new OrderError(400, issue);
            booking.phone = normalizePhone(booking.phone);
        }
        const userConnect = userId === null ? undefined : { connect: { id: userId } };
        let newOrder;
        try {
            newOrder = await prisma.$transaction(async tx => {
                const { totalPrice: subtotal, orderItems } = await quoteCart(tx, cart);
                const weights=new Map();
                const price = code
                    ? await quoteVoucher(tx, code, subtotal, true, orderItems, weights)
                    : { subtotal, discount: 0, totalPrice: subtotal };
                if (expectedTotal !== undefined && expectedTotal !== price.totalPrice) {
                    throw new OrderError(409, 'Giá đã thay đổi. Vui lòng kiểm tra lại giỏ hàng.');
                }
                return createStockOrder(tx, {
                    data: {
                        ...price,
                        paymentStatus: price.totalPrice === 0 ? 'PAID' : 'UNPAID',
                        orderStatus: 'PENDING',
                        paymentMethod: method,
                        checkoutRequestId,
                        requestHash,
                        user: userConnect,
                        items: { create: orderItems },
                        reservation: booking && { create: { ...booking, user: userConnect } }
                    },
                    include
                },undefined,weights);
            });
        } catch (err) {
            // A concurrent request may have consumed the last voucher before this attempt reached the unique index.
            const existing = checkoutRequestId && await findPrevious();
            if (existing) return reply(existing, 200);
            throw err;
        }

        // --- Gửi thông báo Real-time ---
        const io = req.app.get('socketio');

        // 1. Báo cho Admin quản lý đơn
        io.to('staff').emit('new_order', { id: newOrder.id });
        if (userId) io.to('user_' + userId).emit('order_status_updated', { id: newOrder.id });

        // 2. Báo cho Admin quản lý đặt bàn (nếu có)
        if (newOrder.reservation) {
            io.to('operations').emit('new_reservation', { id: newOrder.reservation.id });
            if (userId) io.to('user_' + userId).emit('reservation_status_updated', { id: newOrder.reservation.id });
        }

        return reply(newOrder, 201);

    } catch (err) {
        if (err instanceof OrderError) return res.status(err.status).json({ message: err.message });
        console.error('Lỗi tạo đơn:', err);
        res.status(500).json({ message: 'Lỗi tạo đơn.' });
    }
};

// 2. [KHÁCH] Xem lịch sử đơn hàng của tôi
exports.getMyOrders = async (req, res) => {
    try {
        const userId = req.user.id;
        const orders = await prisma.order.findMany({
            where: { userId: userId },
            orderBy: { createdAt: 'desc' },
            include: {
                items: { include: { menu: true } },
                payments: { select: { status: true, amount: true } },
                reservation: true
            }
        });
        res.json(orders);
    } catch (err) {
        res.status(500).json({ message: 'Lỗi lấy danh sách đơn' });
    }
};

exports.kitchenGuide = async (req,res)=>{
    if (!['ADMIN','CHEF'].includes(req.user.role)) return res.status(403).json({message:"Không có quyền xem công thức."});
    if (!/^[1-9]\d{0,8}$/.test(req.params.id)) return res.status(400).json({message:"Mã món không hợp lệ."});
    try {
        const dish = await prisma.menu.findUnique({where:{id:Number(req.params.id)},select:{
            name:true, recipe:{select:{amount:true,variant:true,ingredient:{select:{name:true,unit:true}}}}
        }});
        if (!dish) return res.status(404).json({message:"Không tìm thấy món."});
        res.json(dish);
    } catch { res.status(500).json({message:"Không tải được công thức."}); }
};

exports.getKitchenOrders = async (req, res) => {
    if (!['ADMIN', 'CHEF'].includes(req.user.role)) {
        return res.status(403).json({ message: 'Bạn không có quyền xem đơn bếp.' });
    }
    try {
        const rows = await prisma.order.findMany({
            where: kitchenWhere(),
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            select: {
                id: true, createdAt: true, cookingStartedAt:true, orderStatus: true, paymentStatus: true,
                table: { select: { name: true } },
                tableVisit: { select: { openedAt:true, orders: {
                    where: { orderStatus: { not: 'FAILED' } }, orderBy: { id: 'asc' }, take: 1, select: { id: true }
                } } },
                reservation: { select: { note: true, date:true } },
                items: { orderBy: { id: 'asc' }, select: { id: true, note: true, quantity: true, menu: { select: { id:true, name: true } } } }
            }
        });
        const orders = sortQueue(rows);
        const wait = await kitchenWait(prisma, orders);
        res.json(orders.map(({ tableVisit, ...order }) => ({
            waitMinutes: wait.remaining.get(order.id),
            ...order, isAdditional: Boolean(tableVisit && tableVisit.orders[0]?.id < order.id)
        })));
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Không tải được danh sách đơn bếp.' });
    }
};

// 3. [ADMIN/STAFF] Lấy tất cả đơn hàng (Đây là hàm bạn đang thiếu)
exports.getAllOrders = async (req, res) => {
    try {
        const { page, filter, q, day } = req.query;
        const pageNumber = Number(page || 1);
        if (!Number.isSafeInteger(pageNumber) || pageNumber < 1 || pageNumber > 1000000) return res.sendStatus(400);
        const active = { OR: [{ orderStatus: { notIn: ['COMPLETED', 'FAILED'] } },
            { orderStatus: 'COMPLETED', paymentStatus: { not: 'PAID' } }, { payments: { some: { status: 'REFUND_REQUIRED' } } }] };
        const conditions = [];
        if (filter === 'active') conditions.push(active);
        else if (filter && filter !== 'all') conditions.push({ orderStatus: filter });
        if (day) {
            const start = new Date(day + 'T00:00:00+07:00');
            if (!Number.isFinite(start.getTime())) return res.sendStatus(400);
            conditions.push({ createdAt: { gte: start, lt: new Date(start.getTime() + 86400000) } });
        }
        if (q) {
            const search = String(q).trim().replace(/^#/, '');
            const contains = { contains: search };
            const alternatives = [{ user: { username: contains } }, { reservation: { name: contains } },
                { reservation: { phone: contains } }, { table: { name: contains } }];
            if (/^\d{1,9}$/.test(search)) alternatives.push({ id: Number(search) });
            conditions.push(/^#\d{1,9}$/.test(String(q).trim()) ? {id:Number(search)} : { OR: alternatives });
        }
        const where = { AND: conditions };
        const orders = await prisma.order.findMany({
            where, ...(page && { skip: (pageNumber - 1) * 20, take: 20 }),
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            include: {
                user: { select: { username: true } },
                items: { include: { menu: true } },
                reservation: true,
                payments: true,
                table: true
            }
        });
        if (!page) return res.json(orders);
        const [total, activeCount] = await Promise.all([prisma.order.count({ where }), prisma.order.count({ where: active })]);
        res.json({ orders, total, activeCount });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Lỗi server khi lấy danh sách đơn' });
    }
};

// 4. [ADMIN/STAFF] Cập nhật trạng thái đơn & Đồng bộ Reservation
// Record an external refund only. The original receipt and order stay unchanged.
exports.recordRefund = async (req,res,next)=>{
    const orderId=Number(req.params.id), id=Number(req.params.paymentId);
    const reference=typeof req.body?.reference==='string'?req.body.reference.trim():'';
    if(![orderId,id].every(n=>Number.isInteger(n)&&n>0&&n<=2147483647) ||
       !/^[a-zA-Z0-9._/-]{4,80}$/.test(reference)){
        return res.status(400).json({message:'Kiểm tra mã chứng từ hoàn tiền.'});
    }
    try {
        const changed=await prisma.$transaction(async tx=>{
            const result=await tx.payment.updateMany({
                where:{id,orderId,status:'REFUND_REQUIRED'},data:{status:'REFUNDED'}
            });
            if(!result.count)return false;
            await recordActivity(tx,req.user,'PAYMENT_REFUND',orderId,{paymentId:id,reference});
            return true;
        });
        if(!changed)return res.status(409).json({message:'Giao dịch không còn chờ hoàn tiền.'});
        res.json({status:'REFUNDED'});
    } catch(err){next(err);}
};

exports.updateOrderStatus = async (req, res) => {
    try {
        const { id } = req.params;
        let { paymentStatus, orderStatus } = req.body;
        if ((paymentStatus !== undefined && !['UNPAID', 'PAID', 'FAILED'].includes(paymentStatus)) ||
            (orderStatus !== undefined && !['PENDING', 'CONFIRMED', 'COOKING', 'COMPLETED', 'FAILED'].includes(orderStatus))) {
            return res.status(400).json({ message: 'Trạng thái không hợp lệ.' });
        }
        if (req.user.role === 'CHEF' &&
            (paymentStatus !== undefined || !['COOKING', 'COMPLETED'].includes(orderStatus))) {
            return res.status(403).json({ message: 'Bếp chỉ được cập nhật tiến độ chế biến.' });
        }

        // Chỉ cập nhật những trường được gửi lên
        let dataToUpdate = {};
        if (paymentStatus) dataToUpdate.paymentStatus = paymentStatus;
        if (orderStatus) dataToUpdate.orderStatus = orderStatus;

        if (Object.keys(dataToUpdate).length === 0) {
            return res.status(400).json({ message: 'Không có trạng thái nào được gửi lên.' });
        }

        const key = Number(id);
        if (!Number.isSafeInteger(key) || key < 1 || key > 2147483647) return res.status(400).json({ message: 'Mã đơn không hợp lệ.' });
        const linked = await prisma.order.findUnique({ where: { id: key }, select: { reservationId: true } });
        if (!linked) throw new OrderError(404, 'Không tìm thấy đơn.');
        const { updatedOrder, reservationChanged, ready } = await prisma.$transaction(async tx => {
            if (linked.reservationId) {
                await tx.$queryRaw`SELECT id FROM \`Reservation\` WHERE id = ${linked.reservationId} FOR UPDATE`;
            }
            await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${key} FOR UPDATE`;
            const current = await tx.order.findUnique({ where: { id: key } });
            if (current?.tableVisitId && (paymentStatus || orderStatus === 'FAILED') &&
                await tx.payment.count({ where: { orderId: key, status: 'TABLE_RECEIPT' } })) {
                throw new OrderError(409, 'Đơn đã thu tại bàn. Xem chi tiết tại màn hình thu ngân.');
            }
            if (!current) throw new OrderError(404, 'Không tìm thấy đơn.');
            if (orderStatus === 'FAILED' && current.totalPrice === 0 && paymentStatus !== 'PAID') {
                paymentStatus = dataToUpdate.paymentStatus = 'FAILED';
            }
            if (paymentStatus === 'PAID' && current.paymentStatus !== 'PAID') {
                if (!['ADMIN','CASHIER'].includes(req.user.role)) throw new OrderError(403, 'Không có quyền thu tiền.');
                if (current.tableVisitId) throw new OrderError(409, 'Hãy thu tiền tại Bàn và Thu ngân.');
            }
            if (paymentStatus === 'PAID' && current.paymentStatus !== 'PAID' &&
                !current.tableVisitId && ['BANK', 'MOMO'].includes(current.paymentMethod)) {
                const { receivedAmount, transferMemo } = req.body;
                if (!Number.isSafeInteger(receivedAmount) || receivedAmount !== current.totalPrice ||
                    typeof transferMemo !== 'string' || transferMemo.trim().toUpperCase().replace(/\s+/g, ' ') !== 'ORDER ' + key) {
                    throw new OrderError(400, 'Số tiền hoặc nội dung chuyển khoản không khớp.');
                }
            }
            if (current.paymentMethod === 'VNPAY' && current.paymentStatus !== 'PAID' &&
                (paymentStatus === 'PAID' || ['CONFIRMED', 'COOKING', 'COMPLETED'].includes(orderStatus))) {
                throw new OrderError(409, 'Đơn đang chờ đối soát VNPAY.');
            }
            if (!canTransitionOrder(current, orderStatus, paymentStatus)) {
                throw new OrderError(409, 'Không thể chuyển sang trạng thái này.');
            }
            const ready = orderStatus === 'COMPLETED' && current.orderStatus !== 'COMPLETED';
            if (orderStatus === 'COOKING' && !current.cookingStartedAt) dataToUpdate.cookingStartedAt = new Date();
            if (ready) dataToUpdate.cookingFinishedAt = new Date();
            const result = await tx.order.updateMany({
                where: { id: key, orderStatus: current.orderStatus, paymentStatus: current.paymentStatus },
                data: dataToUpdate
            });
            if (!result.count) throw new OrderError(409, 'Đơn vừa được cập nhật. Hãy thử lại.');
            if (paymentStatus === 'PAID' && current.paymentStatus !== 'PAID') {
                await tx.payment.create({ data: {
                    orderId: key, amount: current.totalPrice, bankCode: current.paymentMethod,
                    status: 'DIRECT_RECEIPT', cashierId:req.user.id, shiftId:await requireShift(tx,req.user.id)
                } });
            }
            if (orderStatus === 'FAILED') {
                await returnStock(tx, key);
                await releaseVoucher(tx, current);
            }
            const nextStatus = orderStatus || current.orderStatus;
            const nextPayment = paymentStatus || current.paymentStatus;
            let reservationChanged = false;
            if (current.reservationId) {
                let status;
                if (nextPayment === 'PAID' || ['CONFIRMED', 'COOKING', 'COMPLETED'].includes(nextStatus)) {
                    status = 'CONFIRMED';
                } else if (nextStatus === 'FAILED') {
                    const otherOrder = await tx.order.findFirst({
                        where: { reservationId: current.reservationId, id: { not: key }, orderStatus: { not: 'FAILED' } },
                        select: { id: true }
                    });
                    if (!otherOrder) status = 'REJECTED';
                }
                if (status) {
                    const result = await tx.reservation.updateMany({
                        where: { id: current.reservationId, status: 'PENDING' }, data: { status }
                    });
                    reservationChanged = result.count > 0;
                }
            }
            const updatedOrder = await tx.order.findUnique({
                where: { id: key },
                include: { user: { select: { username: true } }, reservation: true, table: true, items: { include: { menu: true } } }
            });
            if (current.orderStatus!==updatedOrder.orderStatus || current.paymentStatus!==updatedOrder.paymentStatus) {
                await recordActivity(tx,req.user,updatedOrder.orderStatus==='FAILED'?'ORDER_CANCEL':'ORDER_STATUS',key,{
                    previousStatus:current.orderStatus,status:updatedOrder.orderStatus,
                    previousPayment:current.paymentStatus,payment:updatedOrder.paymentStatus
                });
            }
            return { updatedOrder, reservationChanged, ready };
        });

        const io = req.app.get('socketio');

        // Gửi thông báo cho Admin/Bếp để cập nhật giao diện
        io.to('staff').emit('order_updated', { id: updatedOrder.id });
        if (ready) io.to('operations').emit('order_ready', {
            id: updatedOrder.id, table: updatedOrder.table?.name
        });
        notifyVisit(io, updatedOrder.tableVisitId);

        // Gửi thông báo riêng cho Khách hàng (nếu đơn có chủ)
        if (updatedOrder.userId) {
            io.to(`user_${updatedOrder.userId}`).emit('order_status_updated', { id: updatedOrder.id });
        }

        if (reservationChanged) {
            const { reservation } = updatedOrder;
            let audience = io.to('operations');
            if (reservation.userId) audience = audience.to('user_' + reservation.userId);
            audience.emit('reservation_status_updated', { id: reservation.id });
        }

        const data = req.user.role === 'CHEF'
            ? { id: updatedOrder.id, orderStatus: updatedOrder.orderStatus }
            : updatedOrder;
        res.json({ message: 'Cập nhật thành công', data });
    } catch (err) {
        if (err instanceof OrderError) return res.status(err.status).json({ message: err.message });
        console.error(err);
        res.status(500).json({ message: 'Lỗi cập nhật đơn hàng' });
    }
};

// 5. [ADMIN/STAFF] Xếp bàn cho đơn hàng
exports.assignTableToOrder = async (req, res) => {
    try {
        const tableId = Number(req.body.tableId);
        const id = Number(req.params.id);
        const { table, oldTable, previousVisitId, order } = await prisma.$transaction(async tx => {
            const previous = await tx.order.findUnique({ where: { id } });
            if (!previous) throw new OrderError(404, 'Không tìm thấy đơn.');
            if (previous.paymentMethod === 'VNPAY' && previous.paymentStatus !== 'PAID') {
                throw new OrderError(409, 'Đơn đang chờ đối soát VNPAY.');
            }
            let guestCount=req.body.guestCount;
            if (previous.reservationId) {
                const booking = await tx.reservation.findUnique({ where: { id: previous.reservationId } });
                if (booking) guestCount=booking.people;
                if (booking?.scheduledTableId) throw new OrderError(409, 'Dùng chức năng Khách đã đến trong lịch đặt bàn.');
                if (booking && (await lockTable(tx, tableId)).capacity < booking.people) throw new OrderError(409, 'Bàn không đủ ghế.');
            }
            if (previous.tableVisitId) {
                const visit = await tx.tableVisit.findUnique({ where: { id: previous.tableVisitId } });
                if (visit?.closedAt) throw new OrderError(409, 'Đơn thuộc lượt đã đóng.');
                if(visit)guestCount=visit.guestCount;
            }
            if (previous.tableId === tableId) {
                const table = await lockTable(tx, tableId);
                return { table, order: previous };
            }
            const tables = new Map();
            for (const key of [previous.tableId, tableId].filter(key => key != null).sort((a, b) => a - b)) {
                tables.set(key, await lockTable(tx, key));
            }
            await require('../utils/tableVisits').noPendingPayos(tx, previous.tableVisitId);
            const target = tables.get(tableId);
            if (target.status !== 'EMPTY') throw new OrderError(409, 'Bàn đã có khách.');
            if (previous.requestId) throw new OrderError(409, 'Đơn QR thuộc lượt phục vụ tại bàn gốc.');
            const visit = await openVisit(tx, tableId, null, guestCount);
            const result = await tx.order.updateMany({
                where: { id, tableId: previous.tableId, tableVisitId: previous.tableVisitId },
                data: { tableId, tableVisitId: visit.id }
            });
            if (!result.count) throw new OrderError(409, 'Đơn vừa được gán bàn.');
            let oldTable;
            if (previous.tableVisitId && tables.get(previous.tableId)?.status === "OCCUPIED") {
                const oldVisit = await tx.tableVisit.findFirst({ where: { id: previous.tableVisitId, closedAt: null } });
                if (oldVisit && !await tx.order.count({ where: { tableVisitId: oldVisit.id } })) {
                    oldTable = await closeVisit(tx, previous.tableId, oldVisit);
                }
            }
            await recordActivity(tx,req.user,'ORDER_TABLE',id,{fromTable:previous.tableId,toTable:tableId});
            return { table: await tx.table.findUnique({ where: { id: tableId } }), oldTable, previousVisitId: previous.tableVisitId, order: await tx.order.findUnique({ where: { id } }) };
        }, { isolationLevel: 'ReadCommitted' });
        const io = req.app.get("socketio");
        notifyTable(io, table);
        if (oldTable) {
            notifyTable(io, oldTable);
            io.to('operations').emit('table_service_requests_updated');
        }
        notifyVisit(io, previousVisitId);
        notifyVisit(io, order.tableVisitId);
        if (order.userId) io.to('user_' + order.userId).emit('order_status_updated', { id });
        io.to('staff').emit('order_updated', { id });
        res.json({ message: "Xếp bàn thành công!", data: order });
    } catch (err) {
        res.status(err.status || 500).json({ message: err.status ? err.message : "Lỗi server khi xếp bàn." });
    }
};

exports.createPosOrder = async (req, res) => {
    if (!['ADMIN', 'CASHIER'].includes(req.user.role)) {
        return res.status(403).json({ message: 'Chỉ thu ngân và quản trị viên được tạo đơn POS.' });
    }
    const { items, tableId = null, paymentMethod, isPaid, requestId } = req.body;
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId || '') ||
        (tableId !== null && (!Number.isSafeInteger(tableId) || tableId <= 0)) ||
        typeof isPaid !== 'boolean' || (!isPaid && tableId === null) ||
        !['CASH', 'BANK'].includes(paymentMethod)) {
        return res.status(400).json({ message: 'Thông tin đơn POS không hợp lệ.' });
    }
    const { error, value } = cartSchema.validate(items);
    if (error) return res.status(400).json({ message: 'Kiểm tra lại món và số lượng.' });
    const cart = value.map(({ id, quantity, note }) => ({ id, quantity, ...(note && { note }) })).sort((a, b) => a.id - b.id);
    const requestHash = createHash('sha256').update(JSON.stringify([req.user.id, tableId, isPaid, paymentMethod, cart,...(req.body.expectedVisitId?[req.body.expectedVisitId]:[]),...(req.body.guestCount===undefined?[]:[req.body.guestCount])])).digest('hex');
    const reply = (order, status) => {
        if (order.requestHash !== requestHash) return res.status(409).json({ message: 'Mã xác nhận đã dùng cho đơn khác.' });
        return res.status(status).json({ id: order.id, totalPrice: order.totalPrice });
    };
    try {
        const prior = await prisma.order.findUnique({ where: { posRequestId: requestId } });
        if (prior) return reply(prior, 200);
        const result = await prisma.$transaction(async tx => {
            let visit, table;
            if (tableId !== null) {
                const current = await lockTable(tx, tableId);
                visit = await activeVisit(tx, tableId);
                if ((visit?.id??null)!==req.body.expectedVisitId) {
                    const existing=await tx.order.findUnique({where:{posRequestId:requestId}});
                    if(existing)return {order:existing,replayed:true};
                    throw new OrderError(409,'Lượt phục vụ đã thay đổi. Đóng POS và kiểm tra lại bàn.');
                }
                if (!visit) {
                    visit = await openVisit(tx, tableId, null, req.body.guestCount);
                    table = { ...current, status: 'OCCUPIED' };
                }
            }
            const { totalPrice, orderItems } = await quoteCart(tx, cart);
            const order = await createStockOrder(tx, { data: {
                orderStatus: 'CONFIRMED', totalPrice, tableId, tableVisitId: visit?.id, paymentMethod,
                payments: isPaid ? { create: { amount: totalPrice, bankCode: paymentMethod, status: 'DIRECT_RECEIPT', cashierId:req.user.id, shiftId:await requireShift(tx,req.user.id) } } : undefined,
                paymentStatus: isPaid ? 'PAID' : 'UNPAID', posRequestId: requestId,
                requestHash, items: { create: orderItems }
            } });
            await recordActivity(tx,req.user,'ORDER_POS',order.id,{tableId:tableId??null,amount:totalPrice,method:paymentMethod,paid:isPaid});
            return { order, table };
        });
        const io = req.app.get('socketio');
        if(result.replayed)return reply(result.order,200);
        if (result.table) notifyTable(io, result.table);
        io.to('staff').emit('new_order', { id: result.order.id });
        notifyVisit(io, result.order.tableVisitId);
        return reply(result.order, 201);
    } catch (err) {
        if (err.code === 'P2002') {
            const prior = await prisma.order.findUnique({ where: { posRequestId: requestId } }).catch(() => null);
            if (prior) return reply(prior, 200);
        }
        return res.status(err.status || 500).json({ message: err.status ? err.message : 'Không thể tạo đơn POS.' });
    }
};

exports.getInvoiceOrder = async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isSafeInteger(id) || id <= 0) return res.sendStatus(400);
        const order = await prisma.order.findUnique({ where: { id }, include: {
            table: true, reservation: true, user: { select: { username: true } },
            items: { include: { menu: { select: { name: true } } } }, payments: true
        } });
        if (!order) return res.status(404).json({ message: 'Không tìm thấy hóa đơn.' });
        res.json(order);
    } catch (error) { next(error); }
};
