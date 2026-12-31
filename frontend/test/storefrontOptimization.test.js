
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { compileCulinary } from '../culinary/plugin.js';

const root = new URL('../.culinary-local/', import.meta.url);
test('Vietnamese storefront uses smaller WOFF2 fonts and responsive dining room image', () => {
  const css = readFileSync(new URL('css/styles.css',root),'utf8');
  const {html} = compileCulinary('index.html','https://api.example.test');
  for (const font of ['CormorantGaramond','PlusJakartaSans']) {
    const compressed = new URL('fonts/'+font+'.woff2',root);
    assert.equal(readFileSync(compressed).subarray(0,4).toString(),'wOF2');
    assert.ok(statSync(compressed).size<statSync(new URL('fonts/'+font+'.ttf',root)).size/2);
    assert.ok(css.includes(font+'.woff2'));
    assert.ok(html.includes(font+'.woff2'));
  }
  assert.ok(html.includes('dining-room-840.webp'));
  assert.match(html, /srcset="[^"]+840w[^"]+1536w"/);
  assert.match(html, /data-viet-hero-tagline/);
});
test('dynamic storefront routes reserve loading layout and hide example coupons', () => {
  for (const [page,id] of [['thuc-don.html','catalog-loading'],['mang-ve.html','catalog-loading'],['gio-hang.html','cart-loading'],['uu-dai.html','offers-loading']]) {
    const {html,js}=compileCulinary(page,'https://api.example.test');
    assert.ok(html.includes('data-viet-loading'));
    assert.ok(html.includes('id="'+id+'"'));
    assert.ok(html.includes('data-viet-demo-note'));
    assert.ok(js.includes("removeAttribute('data-viet-loading')"));
    if(page==='uu-dai.html'){
      assert.match(html,/class="offer-card offer-hour" hidden/);
      assert.match(html,/class="offer-card offer-voucher" hidden/);
    }
  }
});
test('example location and contact pages prominently identify themselves as demo', () => {
  for(const page of ['chi-nhanh.html','lien-he.html','khong-gian.html','the-qua-tang.html']){
    assert.match(compileCulinary(page,'https://api.example.test').html,/data-viet-example-notice/);
  }
});
