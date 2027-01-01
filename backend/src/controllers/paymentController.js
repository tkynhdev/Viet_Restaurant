const { notifyVisit } = require('../utils/tableVisits');
const { equalHex, guestPaymentToken, signedQuery, sign, readCallback } = require('../utils/vnpay');
const prisma = require('../db');

const vnTime = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});
const timestamp = date => vnTime.format(date).replace(/\D/g, '');

function readId(value) {
    const id = /^[1-9]\d{0,9}$/.test(String(value)) ? Number(value) : 0;
    return id <= 2147483647 ? id : 0;
}

function ownsCheckout(order, user, token) {
    return order && (order.userId !== null
        ? user?.id === order.userId
        : equalHex(token, guestPaymentToken(order.id)));
}

exports.checkoutStatus = async (req, res) => {
    const { orderId, paymentToken } = req.body || {};
    const id = readId(orderId);
    if (!id) return res.status(400).json({ message: 'Mã đơn không hợp lệ.' });
    try {
        const order = await prisma.order.findUnique({
            where: { id },
            select: { id: true, userId: true, paymentStatus: true, orderStatus: true,
                paymentMethod: true, totalPrice: true, tableVisitId: true,
                payments: { where:{ status:"TABLE_RECEIPT", amount:{gt:0} }, select:{id:true}, take:1 } }
        });
        if (!ownsCheckout(order, req.user, paymentToken)) {
            return res.status(404).json({ message: 'Không tìm thấy đơn hàng.' });
        }
        const { userId: _owner, payments, ...status } = order;
        if(status.paymentStatus==='UNPAID' && payments.length) status.partiallyPaid=true;
        return res.set('Cache-Control', 'no-store').json(status);
    } catch {
        return res.status(500).json({ message: 'Chưa kiểm tra được thanh toán.' });
    }
};

exports.createPaymentUrl = async (req, res) => {
    const { orderId, paymentToken, bankCode, language } = req.body;
    const id = readId(orderId);
    if (!id || (bankCode && !/^[A-Z0-9]{1,20}$/.test(bankCode))) {
        return res.status(400).json({ message: 'Thông tin thanh toán không hợp lệ.' });
    }
    if (!process.env.VNP_URL || !process.env.VNP_RETURN_URL || !process.env.VNP_TMN_CODE || !process.env.VNP_HASH_SECRET) {
        return res.status(503).json({ message: 'VNPAY chưa được cấu hình đầy đủ.' });
    }
    try {
        const order = await prisma.order.findUnique({ where: { id } });
        const owner = ownsCheckout(order, req.user, paymentToken);
        if (!owner) return res.status(404).json({ message: 'Không tìm thấy đơn hàng.' });
        if (order.paymentMethod !== 'VNPAY' || order.paymentStatus === 'PAID' ||
            order.orderStatus === 'FAILED' || order.totalPrice <= 0) {
            return res.status(409).json({ message: 'Đơn không còn ở trạng thái thanh toán VNPAY.' });
        }
        const now = new Date();
        const query = signedQuery({
            vnp_Version: '2.1.0',
            vnp_Command: 'pay',
            vnp_TmnCode: process.env.VNP_TMN_CODE,
            vnp_Locale: language === 'en' ? 'en' : 'vn',
            vnp_CurrCode: 'VND',
            vnp_TxnRef: id,
            vnp_OrderInfo: 'Thanh toan don hang ' + id,
            vnp_OrderType: 'other',
            vnp_Amount: order.totalPrice * 100,
            vnp_ReturnUrl: process.env.VNP_RETURN_URL,
            vnp_IpAddr: req.ip?.replace(/^::ffff:/, '') || '127.0.0.1',
            vnp_CreateDate: timestamp(now),
            vnp_ExpireDate: timestamp(new Date(now.getTime() + 15 * 60 * 1000)),
            ...(bankCode && { vnp_BankCode: bankCode })
        });
        res.json({ paymentUrl: process.env.VNP_URL + '?' + query + '&vnp_SecureHash=' + sign(query) });
    } catch {
        res.status(500).json({ message: 'Không thể tạo liên kết thanh toán.' });
    }
};

function compareOrder(order, params) {
    if (!order || order.paymentMethod !== 'VNPAY') return '01';
    if (order.totalPrice <= 0 || params.vnp_Amount !== String(order.totalPrice * 100)) return '04';
    return null;
}

const successful = params => params.vnp_ResponseCode === '00' && params.vnp_TransactionStatus === '00';
const reference = params => params.vnp_TmnCode + ':' + params.vnp_TransactionNo;

function recordPayment(order, params, status) {
    return {
        orderId: order.id, amount: order.totalPrice, status,
        bankCode: params.vnp_BankCode?.slice(0, 191),
        transactionNo: params.vnp_TransactionNo,
        vnpayReference: reference(params),
        orderInfo: params.vnp_OrderInfo?.slice(0, 191)
    };
}

exports.vnpayReturn = async (req, res) => {
    try {
        const params = readCallback(req.query);
        if (!params) return res.status(400).json({ status: 'error' });
        const id = readId(params.vnp_TxnRef);
        const order = id && await prisma.order.findUnique({ where: { id } });
        if (compareOrder(order, params)) return res.status(400).json({ status: 'error' });
        const matching = successful(params) && params.vnp_TransactionNo
            ? await prisma.payment.findUnique({ where: { vnpayReference: reference(params) } })
            : null;
        if (matching?.orderId === id && matching.status === 'REFUNDED') return res.json({status:'refunded'});
        if (matching?.orderId === id && matching.status === 'REFUND_REQUIRED') {
            return res.json({ status: 'refund_required' });
        }
        if (order.orderStatus === 'FAILED') {
            return res.json({ status: successful(params) && order.paymentStatus === 'PAID' ? 'refund_required' :
                successful(params) ? 'pending' : 'failed' });
        }
        return res.json({ status: order.paymentStatus === 'PAID' ? 'success' : successful(params) ? 'pending' : 'failed' });
    } catch {
        return res.status(500).json({ status: 'error' });
    }
};

const messages = {
    '00': 'Confirm Success', '01': 'Order not found', '02': 'Order already confirmed',
    '04': 'Invalid amount', '97': 'Invalid signature', '99': 'Unknown error'
};
const ipnReply = (res, code) => res.json({ RspCode: code, Message: messages[code] });

exports.vnpayIpn = async (req, res) => {
    if (!process.env.VNP_TMN_CODE || !process.env.VNP_HASH_SECRET) return ipnReply(res, '99');
    try {
        const params = readCallback(req.query);
        if (!params) return ipnReply(res, '97');
        const id = readId(params.vnp_TxnRef);
        if (!id) return ipnReply(res, '01');
        const success = successful(params);
        const number = params.vnp_TransactionNo;
        if (success && (!/^\d{1,22}$/.test(number || '') || /^0+$/.test(number))) return ipnReply(res, '99');

        // Acquire locks in the same order as reservation and order updates.
        const linked = await prisma.order.findUnique({ where: { id }, select: { reservationId: true } });
        const result = await prisma.$transaction(async tx => {
            if (linked?.reservationId) {
                await tx.$queryRaw`SELECT id FROM Reservation WHERE id = ${linked.reservationId} FOR UPDATE`;
            }
            await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${id} FOR UPDATE`;
            const order = await tx.order.findUnique({ where: { id } });
            const mismatch = compareOrder(order, params);
            if (mismatch) return { code: mismatch };
            if (success) {
                const previous = await tx.payment.findUnique({ where: { vnpayReference: reference(params) } });
                if (previous) return { code: previous.orderId === id ? '02' : '99' };
                if (order.orderStatus === 'FAILED' || order.paymentStatus === 'PAID') {
                    await tx.payment.create({ data: recordPayment(order, params, 'REFUND_REQUIRED') });
                    return { code: '00', order };
                }
            }
            if (order.paymentStatus === 'PAID' || (!success && order.paymentStatus === 'FAILED')) return { code: '02' };

            const update = await tx.order.updateMany({
                where: { id, paymentMethod: 'VNPAY', totalPrice: order.totalPrice,
                    paymentStatus: order.paymentStatus, orderStatus: order.orderStatus },
                data: {
                    paymentStatus: success ? 'PAID' : 'FAILED',
                    ...(success && order.orderStatus === 'PENDING' && { orderStatus: 'CONFIRMED' })
                }
            });
            if (!update.count) {
                // VNPAY retries 99. A concurrent payment or staff state change must be reread.
                return { code: '99' };
            }
            if (success) await tx.payment.create({ data: recordPayment(order, params, '1') });
            const confirmed = success && order.reservationId && await tx.reservation.updateMany({
                where: { id: order.reservationId, status: 'PENDING' }, data: { status: 'CONFIRMED' }
            });
            return { code: '00', order, reservationChanged: Boolean(confirmed?.count) };
        });

        if (result.order) {
            const io = req.app.get('socketio');
            io.to('staff').emit('order_updated', { id });
            notifyVisit(io, result.order.tableVisitId);
            if (result.order.userId) io.to('user_' + result.order.userId).emit('order_status_updated', { id });
            if (result.reservationChanged) {
                let audience = io.to('operations');
                if (result.order.userId) audience = audience.to('user_' + result.order.userId);
                audience.emit('reservation_status_updated', { id: result.order.reservationId });
            }
        }
        return ipnReply(res, result.code);
    } catch (err) {
        if (err.code === 'P2002') {
            const params = readCallback(req.query);
            const existing = params && await prisma.payment.findUnique({ where: { vnpayReference: reference(params) } }).catch(() => null);
            if (existing && existing.orderId === readId(params.vnp_TxnRef)) return ipnReply(res, '02');
        }
        return ipnReply(res, '99');
    }
};
