import {test} from 'node:test';
import assert from 'node:assert/strict';
import {getCurrentUser,restoreTableCart} from '../src/utils/savedState.js';

test('invalid or signed-out browser sessions cannot drive route redirects',()=>{
    const user={id:1,role:'CHEF',username:'QA'};
    const session=(value,token='token')=>getCurrentUser({getItem:k=>k==='token'?token:value});
    assert.equal(session('{'),null);
    assert.equal(session(JSON.stringify(user),null),null);
    assert.equal(session('{"role":"CHEF"}'),null);
    assert.deepEqual(session(JSON.stringify(user)),user);
});
test('QR cart isolates corrupt entries and never replays an uncertain submission',()=>{
    const line={id:1,quantity:2};
    const saved=JSON.stringify([null,line,{...line,note:44},{...line,choices:{allergy:42}}]);
    assert.deepEqual(restoreTableCart(null,saved,'a').items,[line]);
    assert.deepEqual(restoreTableCart(null,'{','a').items,[]);
    assert.equal(restoreTableCart('{',saved,'a').uncertain,true);
    const draft={visitId:'a',requestId:'original',cartItems:[line]};
    assert.deepEqual(restoreTableCart(JSON.stringify(draft),'[','a').previous,draft);
    assert.deepEqual(restoreTableCart(JSON.stringify(draft),saved,'b').items,[]);
});
