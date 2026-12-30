import test from 'node:test';
import assert from 'node:assert/strict';

test('language selection survives reload and preserves untranslated text', async () => {
    const values = new Map();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: key => values.get(key),
        setItem: (key, value) => values.set(key, value)
    }});
    globalThis.document = { documentElement: {} };
    const { t, switchLocale } = await import('../src/locale.js');
    assert.equal(t('Thực đơn'), 'Thực đơn');
    switchLocale();
    assert.equal(document.documentElement.lang, 'en');
    assert.equal(t('Thực đơn'), 'Menu');
    assert.equal(t(' Thêm '), ' Add ');
    assert.equal(t('Phở bò tái'), 'Phở bò tái');
    const reloaded = await import('../src/locale.js?reload');
    assert.equal(reloaded.t('Giỏ hàng'), 'Cart');
    assert.equal(reloaded.t('Tên của bạn (tùy chọn)'), 'Your name (optional)');
    assert.equal(reloaded.t('Yêu cầu tham gia bàn'), 'Request to join table');
    reloaded.switchLocale();
    assert.equal(reloaded.t('Giỏ hàng'), 'Giỏ hàng');
});
