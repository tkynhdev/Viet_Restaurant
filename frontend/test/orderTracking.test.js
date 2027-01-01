import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { setImmediate } from 'node:timers';

const source = readFileSync(new URL('../culinary/bridge.js', import.meta.url), 'utf8');
const track = source.slice(source.indexOf('  function track(form) {'), source.indexOf('  async function offers()'));
function fixture({guest=true}={}) {
    let callback, timer, request, state='PENDING', error;
    let calls=0;
    const status={hidden:true,dataset:{},textContent:'',setAttribute(){}};
    const message={textContent:''};
    const docListeners={}, windowListeners={};
    const document={hidden:false,querySelector:()=>null,addEventListener:(name,fn)=>docListeners[name]=fn};
    const form={elements:{reference:{addEventListener(){}}},requestSubmit(){}};
    const context={
        liveUpdates(){},document,URL,location:{href:'https://demo.example/theo-doi-don.html'},
        get:id=>id==='tracking-status'?status:message,
        user:guest?null:{id:1},sessionStorage:{getItem:key=>key==='viet-receipt-123'?'guest-proof':null},
        t:(_vi,en)=>en,window:{Culinary:{money:v=>String(v)},addEventListener:(name,fn)=>windowListeners[name]=fn},
        onSubmit:(_form,_message,fn)=>callback=fn,
        clearTimeout:()=>{timer=null;},setTimeout:fn=>{timer=fn;return 1;},
        api:async(path,body)=>{calls++;request={path,body};if(error)throw error;return {id:body.orderId,orderStatus:state,paymentStatus:'UNPAID',totalPrice:85000};},
        form
    };
    vm.runInNewContext(track+'\ntrack(form);',context);
    const tick=async()=>{assert.ok(timer);const next=timer;timer=null;next();await new Promise(resolve=>setImmediate(resolve));};
    return {status,message,document,docListeners,windowListeners,submit:id=>callback({get:()=>String(id)}),tick,
        setState:s=>state=s,setError:e=>error=e,calls:()=>calls,request:()=>request,timer:()=>timer};
}
test('guest tracking updates approved and cooking states without reload and retains ownership proof',async()=>{
    const f=fixture(); await f.submit(123);
    assert.match(f.status.textContent,/Pending/);
    f.setState('CONFIRMED');await f.tick();assert.match(f.status.textContent,/Confirmed/);
    f.setState('COOKING');await f.tick();assert.match(f.status.textContent,/Cooking/);
    assert.equal(f.request().body.paymentToken,'guest-proof');
});
test('tracking recovers after offline failure and pauses when hidden',async()=>{
    const f=fixture();await f.submit(123);
    f.setError(new Error('offline'));await f.tick();assert.match(f.message.textContent,/Retrying/);
    f.document.hidden=true;const calls=f.calls();await f.tick();assert.equal(f.calls(),calls);
    f.document.hidden=false;f.setError(null);f.setState('COMPLETED');
    f.docListeners.visibilitychange();await new Promise(resolve=>setImmediate(resolve));
    assert.match(f.status.textContent,/Completed/);assert.equal(f.message.textContent,'');
});
test('tracking stops after forbidden lookup or guest lacks proof',async()=>{
    const f=fixture();await assert.rejects(f.submit(456),/original payment session/);assert.equal(f.calls(),0);
    await f.submit(123);f.setError(Object.assign(new Error('Not found'),{status:404}));
    await f.tick();assert.equal(f.status.hidden,true);assert.equal(f.timer(),null);
});
