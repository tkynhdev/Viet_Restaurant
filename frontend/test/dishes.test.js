import test from 'node:test';
import assert from 'node:assert/strict';
import { dishName, dishFilter } from '../src/dishes.js';
import dishes from '../src/dishes.json' with { type: 'json' };

test('menu translations preserve Vietnamese originals and support both search languages', () => {
    for (const [vi, en] of Object.entries(dishes)) {
        assert.equal(dishName(vi, 'vi'), vi);
        assert.equal(dishName(vi.toUpperCase().normalize('NFD'), 'en'), en);
        assert.ok(dishFilter(en.toLowerCase())(vi));
        assert.ok(dishFilter(vi)(vi));
    }
    assert.ok(dishFilter(' dau hu ')('Đậu Hũ Sốt Cà Chua'));
    assert.equal(dishName('Phở Bò Đặc Biệt', 'en'), 'Special Beef Pho');
    assert.equal(dishFilter('coffee')('Bia Sài Gòn'), false);
});

test('unknown and removed dishes keep their original fallback', () => {
    assert.equal(dishName('Món mới', 'en'), 'Món mới');
    assert.equal(dishName(undefined, 'en'), undefined);
});
