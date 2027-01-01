const ORDER_STAGE = {
    PENDING: { label: 'Chờ xác nhận', tone: 'warning', icon: null },
    CONFIRMED: { label: 'Đã xác nhận', tone: 'success', icon: null },
    COOKING: { label: 'Đang nấu', tone: 'primary', icon: 'flame' },
    COMPLETED: { label: 'Hoàn tất', tone: 'dark', icon: 'check-double' }
};

const PAYMENT_STAGE = {
    PAID: { label: 'Đã thanh toán', tone: 'success', icon: 'check' },
    FAILED: { label: 'Thanh toán thất bại', tone: 'danger', icon: null },
    UNPAID: { label: 'Chờ thanh toán', tone: 'warning', icon: null }
};

const BOOKING_STATUS = {
    PENDING: { label: 'Chờ duyệt', tone: 'warning' },
    CONFIRMED: { label: 'Đã xác nhận', tone: 'success' },
    NO_SHOW: { label: 'Không đến', tone: 'danger' },
    REJECTED: { label: 'Đã hủy', tone: 'danger' },
    COMPLETED: { label: 'Đã hoàn tất', tone: 'dark' }
};

/**
 * Rút gọn các nhãn trạng thái đơn hàng thành danh sách badge tối giản, tránh trùng lặp.
 */
export function summarizeOrderStatus(order) {
    const orderStatus = order?.orderStatus;
    const paymentStatus = order?.paymentStatus;
    const hasRefundRequired = Boolean(order?.payments?.some(payment => payment.status === 'REFUND_REQUIRED'));
    const badges = [];

    if (orderStatus === 'FAILED') {
        badges.push({ label: 'Đã hủy', tone: 'danger', icon: null });
        if (hasRefundRequired) {
            badges.push({ label: 'VNPAY cần đối soát hoàn tiền', tone: 'warning', icon: null });
        } else if (paymentStatus === 'PAID') {
            badges.push(PAYMENT_STAGE.PAID);
        }
        return badges;
    }

    if (orderStatus === 'COMPLETED' && paymentStatus === 'PAID') {
        badges.push({ label: 'Hoàn tất · Đã thanh toán', tone: 'success', icon: 'check' });
        if (hasRefundRequired) {
            badges.push({ label: 'VNPAY cần đối soát hoàn tiền', tone: 'warning', icon: null });
        }
        return badges;
    }

    badges.push(ORDER_STAGE[orderStatus] || { label: orderStatus || 'Đang xử lý', tone: 'dark', icon: null });
    const partial = paymentStatus === 'UNPAID' && order.payments?.some(p => p.status === 'TABLE_RECEIPT' && p.amount > 0);
    badges.push(partial ? {label:'Đã thu một phần', tone:'warning', icon:null} : PAYMENT_STAGE[paymentStatus] || PAYMENT_STAGE.UNPAID);

    if (hasRefundRequired) {
        badges.push({ label: 'VNPAY cần đối soát hoàn tiền', tone: 'warning', icon: null });
    }

    return badges;
}

/**
 * Ánh xạ trạng thái lịch đặt bàn sang nhãn tiếng Việt và tông màu badge.
 */
export function summarizeBookingStatus(status) {
    return BOOKING_STATUS[status] || { label: status || 'Chưa rõ', tone: 'dark' };
}
