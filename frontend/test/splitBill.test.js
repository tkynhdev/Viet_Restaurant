import { test } from 'node:test';
import assert from 'node:assert/strict';
import { payableLines, splitByItems, splitEvenly } from '../src/utils/splitBill.js';

test('divides uneven amounts in whole dong', () => {
    assert.deepEqual(splitEvenly(100000, 3), [33334, 33333, 33333]);
    assert.deepEqual(splitEvenly(1, 3), [1, 0, 0]);
});

test('allocates order discounts and excludes paid and canceled orders', () => {
    const order = { id: 1, totalPrice: 100001, paymentStatus: 'UNPAID', orderStatus: 'CONFIRMED', items: [
        { id: 1, price: 40000, quantity: 2 },
        { id: 2, price: 50000, quantity: 1 }
    ] };
    const lines = payableLines([order, { ...order, id: 2, paymentStatus: 'PAID' },
        { ...order, id: 3, orderStatus: 'FAILED' }]);
    assert.equal(lines.length, 2);
    assert.equal(lines[0].amount + lines[1].amount, order.totalPrice);

    const partial = splitByItems(lines, { 'item-1': [1, 0] }, 2);
    assert.equal(partial.unassignedQuantity, 2);
    assert.equal(partial.totals[0] + partial.unassignedAmount, order.totalPrice);

    const complete = splitByItems(lines, { 'item-1': [1, 1], 'item-2': [0, 1] }, 2);
    assert.equal(complete.unassignedQuantity, 0);
    assert.equal(complete.unassignedAmount, 0);
    assert.equal(complete.totals[0] + complete.totals[1], order.totalPrice);
});

test('keeps unpaid legacy orders with no item rows in the bill', () => {
    const lines = payableLines([{ id: 8, items: [], totalPrice: 123, paymentStatus: 'UNPAID' }]);
    assert.deepEqual(splitByItems(lines, { 'order-8': [0, 1] }, 2), {
        totals: [0, 123], unassignedAmount: 0, unassignedQuantity: 0
    });
});

test('splits only the balance after a partial receipt', () => {
    const lines = payableLines([{ id: 5, totalPrice: 87001, paidAmount: 20000, paymentStatus: 'UNPAID',
        items: [{ id: 3, quantity: 2, price: 50000 }] }]);
    assert.equal(lines[0].amount, 67001);
    assert.deepEqual(splitByItems(lines, { 'item-3': [1, 1] }, 2).totals, [33500, 33501]);
});
