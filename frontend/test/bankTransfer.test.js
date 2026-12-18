import test from 'node:test';
import assert from 'node:assert/strict';
import { transferDetails } from '../src/utils/bankTransfer.js';

const order = { id: 73, paymentMethod: 'BANK', paymentStatus: 'UNPAID', totalPrice: 120000 };
test('QR matches the displayed account, amount and order number', () => {
    const { url, bank, memo } = transferDetails(order);
    const qr = new URL(url);
    assert.equal(qr.origin, 'https://img.vietqr.io');
    assert.equal(qr.pathname, '/image/' + bank.BANK_ID + '-' + bank.ACCOUNT_NO + '-compact2.png');
    assert.equal(qr.searchParams.get('amount'), '120000');
    assert.equal(qr.searchParams.get('addInfo'), 'ORDER 73');
    assert.equal(memo, 'ORDER 73');
});
test('hide QR for settled, cancelled, invalid or in-person payments', () => {
    for (const change of [{ paymentStatus: 'PAID' }, { orderStatus: 'FAILED' }, { paymentMethod: 'MOMO' },
        { totalPrice: 0 }, { totalPrice: 1.2 }, { id: -1 }, { tableVisitId: 2 },
        { payments: [{ status: 'TABLE_RECEIPT' }] }]) {
        assert.equal(transferDetails({ ...order, ...change }), null);
    }
});
