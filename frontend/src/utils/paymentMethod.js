export const methodName = code => ({
    CASH: 'Tiền mặt', BANK: 'Chuyển khoản', MOMO: 'MoMo',
    MIXED: 'Nhiều phương thức', VNPAY: 'VNPAY'
}[code] || code || 'Chưa chọn');
