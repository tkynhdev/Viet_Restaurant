const bank = {
        BANK_ID: 'BIDV',
        ACCOUNT_NO: '1110558996',
        ACCOUNT_NAME: 'NGUYEN DUC THINH',
        TEMPLATE: 'compact2'
    };

export function canShowBankTransfer(order) {
    return order?.paymentMethod === 'BANK' && order.paymentStatus === 'UNPAID' &&
        order.orderStatus !== 'FAILED' && !order.tableVisitId &&
        !order.payments?.some(row => row.status === 'TABLE_RECEIPT') &&
        Number.isSafeInteger(order.id) && order.id > 0 &&
        Number.isSafeInteger(order.totalPrice) && order.totalPrice > 0;
}

export function transferDetails(order) {
    if (!canShowBankTransfer(order)) return null;
    const memo = 'ORDER ' + order.id;
    const url = `https://img.vietqr.io/image/${bank.BANK_ID}-${bank.ACCOUNT_NO}-${bank.TEMPLATE}.png?amount=${order.totalPrice}&addInfo=${encodeURIComponent(memo)}`;
    return { bank, memo, url };
}
