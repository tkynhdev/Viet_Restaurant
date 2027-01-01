import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeBookingStatus, summarizeOrderStatus } from '../src/utils/profileStatus.js';

test('merges completed and paid orders into a single concise badge', () => {
    const badges = summarizeOrderStatus({ orderStatus: 'COMPLETED', paymentStatus: 'PAID', payments: [] });
    assert.deepEqual(badges, [{ label: 'Hoàn tất · Đã thanh toán', tone: 'success', icon: 'check' }]);
});

test('avoids duplicate failure badges on canceled unpaid or failed orders', () => {
    assert.deepEqual(
        summarizeOrderStatus({ orderStatus: 'FAILED', paymentStatus: 'FAILED', payments: [] }),
        [{ label: 'Đã hủy', tone: 'danger', icon: null }]
    );
    assert.deepEqual(
        summarizeOrderStatus({ orderStatus: 'FAILED', paymentStatus: 'UNPAID', payments: [] }),
        [{ label: 'Đã hủy', tone: 'danger', icon: null }]
    );
});

test('surfaces late VNPAY refund alert alongside canceled status', () => {
    const badges = summarizeOrderStatus({
        orderStatus: 'FAILED',
        paymentStatus: 'FAILED',
        payments: [{ status: 'REFUND_REQUIRED', amount: 120000 }]
    });
    assert.deepEqual(badges, [
        { label: 'Đã hủy', tone: 'danger', icon: null },
        { label: 'VNPAY cần đối soát hoàn tiền', tone: 'warning', icon: null }
    ]);
});

test('shows kitchen and payment status together for active orders', () => {
    const badges = summarizeOrderStatus({ orderStatus: 'COOKING', paymentStatus: 'PAID', payments: [] });
    assert.deepEqual(badges, [
        { label: 'Đang nấu', tone: 'primary', icon: 'flame' },
        { label: 'Đã thanh toán', tone: 'success', icon: 'check' }
    ]);
});

test('maps booking statuses cleanly with fallback', () => {
    assert.deepEqual(summarizeBookingStatus('NO_SHOW'), { label: 'Không đến', tone: 'danger' });
    assert.deepEqual(summarizeBookingStatus('UNKNOWN'), { label: 'UNKNOWN', tone: 'dark' });
});

test('a partial table receipt does not look unpaid or settled', () => {
    const status = summarizeOrderStatus({orderStatus:'CONFIRMED',paymentStatus:'UNPAID',
        payments:[{status:'TABLE_RECEIPT',amount:30000}]});
    assert.deepEqual(status.map(b=>b.label),['Đã xác nhận','Đã thu một phần']);
});
