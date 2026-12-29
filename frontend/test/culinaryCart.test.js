import test from 'node:test';
import assert from 'node:assert/strict';
import { validBookingPhone,savedBookingCode,normalizeCart,fromTemplate,toTemplate,adjustQuantity,orderNote,reconcileMenu,uuidV4 } from '../culinary/cart-state.js';
import { compileCulinary } from '../culinary/plugin.js';
const menu=[{id:1,name:'A',price:10,isAvailable:true},{id:2,name:'B',price:20,isAvailable:false}];
test('notes and selections persist through both carts',()=>{
 const raw=normalizeCart([{id:1,quantity:3,checked:false,lineParts:[{key:'line-a',qty:1,note:'No onion'},{key:'line-b',qty:2,note:'Less spicy'}]},{id:2,quantity:1,checked:true}]);
 const template=toTemplate(raw,menu);
 const result=fromTemplate(raw,template,menu);
 assert.equal(result[0].checked,false);assert.equal(orderNote(result[0]),'1 × No onion, 2 × Less spicy');
 assert.equal(result[1].isAvailable,false);assert.equal(result[1].checked,false);
 assert.equal(orderNote(adjustQuantity(result[0],-1)),'1 × No onion, 1 × Less spicy');
});
test('long quantities are split without truncation',()=>{
 const rows=normalizeCart([{id:1,quantity:42,note:'same'}]);
 const view=toTemplate(rows,menu);
 assert.deepEqual(view.map(r=>r.qty),[20,20,2]);
 assert.equal(fromTemplate(rows,view,menu)[0].quantity,42);
});
test('catalog pricing and sold-out selections reconcile',()=>{
 const rows=normalizeCart([{id:1,quantity:1,price:8,checked:true,note:'no onion'},{id:2,quantity:2,checked:true}]);
 const next=reconcileMenu(rows,menu);
 assert.equal(next[0].price,10);assert.equal(next[0].note,'no onion');
 assert.equal(next[1].checked,false);
});
test('UUID works without subtle crypto or randomUUID',()=>{
 const cryptoApi={getRandomValues:b=>b.fill(7)};
 assert.match(uuidV4(cryptoApi),/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
test('production HTML compiles the adapted storefront and API origin',()=>{
 const c=compileCulinary('gio-hang.html','https://qa.example.invalid');
 assert.match(c.html,/culinary-runtime/);assert.match(c.js,/https:\/\/qa\.example\.invalid/);
 assert.doesNotThrow(()=>new Function(c.js));
});

test('Culinary menu bootstrap does not depend on the voucher service', async () => {
 const {js}=compileCulinary('thuc-don.html','https://qa.example.invalid');
 const marker='window.vietData=';
 const end=js.indexOf(';\n',js.indexOf(marker));
 assert.ok(js.includes(marker) && end>0);
 const bootstrap=new Function('window','fetch','return '+js.slice(0,end+1)+'})()');
 const calls=[], target={};
 await bootstrap(target,async url=>{
   calls.push(url);
   return {ok:true,json:async()=>menu};
 });
 assert.deepEqual(calls,['https://qa.example.invalid/api/menu']);
 assert.deepEqual(target.vietData.menu,menu);
 const failed={};
 await bootstrap(failed,async()=>{throw new TypeError('offline')});
 assert.equal(failed.vietData.menu,null);
});

test('merging cart lines keeps notes and ignores invalid quantities',()=>{
 const rows=normalizeCart([{id:1,quantity:1,note:'No onion'},{id:1,quantity:2,note:'Less spicy'},
   null,{id:2,quantity:0},{id:3,quantity:1.5}]);
 assert.equal(rows.length,1);
 assert.equal(rows[0].quantity,3);
 assert.equal(orderNote(rows[0]),'1 × No onion, 2 × Less spicy');
 const result=fromTemplate(rows,toTemplate(rows,menu),menu);
 assert.equal(orderNote(result[0]),orderNote(rows[0]));
 assert.equal(result[0].quantity,3);
});

test('booking forms accept Vietnamese phone numbers and reject invalid values',()=>{
 for (const value of ['0900000000','+84 900 000 000','028 1234 5678']) assert.ok(validBookingPhone(value));
 for (const value of ['','abc','+840900000000','0900','090000000a']) assert.equal(validBookingPhone(value),false);
});
test('booking reference expires and ignores corrupt storage',()=>{
 assert.equal(savedBookingCode({id:123,expiresAt:100},99),'123');
 for(const value of [null,{id:123,expiresAt:100},{id:-1,expiresAt:200},{id:'abc',expiresAt:200}])
   assert.equal(savedBookingCode(value,100),'');
});
