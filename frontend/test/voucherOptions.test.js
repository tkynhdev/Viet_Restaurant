import test from 'node:test';
import assert from 'node:assert/strict';
import { publicVoucherPreview, voucherNotice } from '../culinary/voucher-options.js';

const base = { code: 'TEST', availableNow: true, discountType: 'PERCENT', discountValue: 10, minOrderValue: 10000 };
const items = [{ id: 1, quantity: 2, price: 50000 }, { id: 2, quantity: 2, price: 20000 }];
test('public offers preview respects minimum and happy hours', () => {
    assert.deepEqual(publicVoucherPreview(base, 140000, items), { eligible: true, discount: 14000 });
    assert.equal(publicVoucherPreview({ ...base, minOrderValue: 200000 }, 140000, items).reason, 'minimum');
    assert.equal(publicVoucherPreview({ ...base, availableNow: false }, 140000, items).reason, 'hours');
    assert.equal(publicVoucherPreview(base, 0, []).reason, 'empty');
});
test('fixed offers cannot exceed selected total and combo covers only complete sets', () => {
    assert.equal(publicVoucherPreview({ ...base, discountType: 'FIXED', discountValue: 200000 }, 140000, items).discount, 140000);
    const combo = { ...base, combo: [{ id: 1, quantity: 1 }, { id: 2, quantity: 1 }] };
    assert.equal(publicVoucherPreview(combo, 200000, [...items, { id: 3, quantity: 1, price: 60000 }]).discount, 14000);
    assert.equal(publicVoucherPreview(combo, 100000, [items[0]]).reason, 'combo');
    assert.equal(publicVoucherPreview(combo, 140000, [{ id: '1', quantity: 1, price: 50000 },
        { id: '1', quantity: 1, price: 50000 }, items[1]]).discount, 14000);
    assert.match(voucherNotice({ eligible: true, discount: 14000 }, 'en'), /Estimated savings/);
});
