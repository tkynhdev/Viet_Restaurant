const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { topicsFor, liveReports } = require('../src/utils/liveReports');

test('no invalidations for ordinary reads, price previews or QR sessions', () => {
    for (const p of ['/vouchers/best','/vouchers/apply','/orders/payment-status','/tables/1/qr/test/join'])
        assert.deepEqual(topicsFor('POST',p),[]);
    assert.deepEqual(topicsFor('GET','/orders'),[]);
    assert.ok(topicsFor('GET','/payment/vnpay_ipn').includes('members'));
    assert.ok(topicsFor('POST','/tables/1/qr/test').includes('inventory'));
    assert.ok(topicsFor('PUT','/inventory/1').includes('inventory'));
});
test('checkout invalidates only after success and sends no receipt data', () => {
    const sent = [];
    const io = {to(room){return {except(){return this;},emit(event,data){sent.push([room,event,data]);}};}};
    for(const statusCode of [409,200]){
        const res=Object.assign(new EventEmitter(),{statusCode});
        liveReports({method:'POST',path:'/tables/1/visit/checkout',app:{get:()=>io}},res,()=>{});
        assert.equal(sent.length,0);
        res.emit('finish');
    }
    assert.deepEqual(sent[1],['operations','reports_changed',['shifts']]);
    assert.equal(sent[0][0],'admins');
    assert.ok(sent[0][2].includes('members'));
    assert.equal(sent.length,2);
});
