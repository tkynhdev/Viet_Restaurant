const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const { receiptEvents, eligiblePayment, eligiblePaymentSql, forecastEvents } = require('../src/utils/receipts');

test('receipt range, demo opt-in and duplicate VNPAY refund eligibility', async () => {
    const url = process.env.TEST_DATABASE_URL;
    assert.match(new URL(url).pathname, /^\/(restaurant_ci|phase4_test_[a-f0-9]{32})$/);
    const db = new PrismaClient({ datasources: { db: { url } } });
    const rollback = new Error('rollback fixtures');
    try {
        await db.$transaction(async tx => {
            const gte = new Date('2011-05-01T00:00:00Z');
            const range = { gte, lt: new Date(+gte + 86400000) };
            const data = { orderStatus: 'COMPLETED', paymentStatus: 'PAID', totalPrice: 100000, createdAt: gte };
            const first = await tx.order.create({ data });
            const hold = await tx.order.create({ data });
            const demo = await tx.order.create({ data: { ...data, posRequestId: 'DEMO56-' + randomUUID() } });
            const payment = { amount: data.totalPrice, createdAt: gte, status: 'REFUND_REQUIRED' };
            await tx.payment.createMany({ data: [
                { ...payment, orderId: first.id, status: '1' },
                { ...payment, orderId: first.id },
                { ...payment, orderId: hold.id }
            ] });
            const plan = await tx.$queryRaw`EXPLAIN SELECT * FROM (${receiptEvents(range)}) events`;
            console.log('Receipt EXPLAIN', plan.map(row => [row.table, row.type, row.key, String(row.rows)]));
            for (const include of [false, true]) {
                const rows = await tx.$queryRaw(forecastEvents(range, include));
                const selected = rows.filter(r => [first.id, hold.id, demo.id].includes(r.orderId));
                assert.equal(selected.length, include ? 2 : 1);
                assert.equal(selected.find(r => r.orderId === first.id).amount, 100000);
                assert.equal(selected.some(r => r.orderId === demo.id), include);
            }
            for (const status of ['REFUND_REQUIRED', 'REFUNDED']) {
                if (status === 'REFUNDED') await tx.payment.updateMany({
                    where: { orderId: first.id, status: 'REFUND_REQUIRED' }, data: { status }
                });
                const orders = await tx.order.findMany({
                    where: { id: { in: [first.id, hold.id] }, ...eligiblePayment }, select: { id: true }
                });
                const raw = await tx.$queryRaw`SELECT o.id FROM \`Order\` o
                    WHERE o.id IN (${first.id},${hold.id}) AND ${eligiblePaymentSql}`;
                assert.deepEqual(orders, [{ id: first.id }]);
                assert.deepEqual(raw, orders);
            }
            throw rollback;
        });
    } catch (err) {
        if (err !== rollback) throw err;
    } finally {
        await db.$disconnect();
    }
});
