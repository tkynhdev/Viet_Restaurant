import test from 'node:test';
import {EventEmitter} from 'node:events';
import assert from 'node:assert/strict';
import {subscribeUpdates} from '../src/utils/liveUpdates.js';

test('coalesces matching changes, resumes after hidden/offline and cleans up',()=>{
    const env=Object.assign(new EventTarget(),{navigator:{onLine:true},document:new EventTarget()});
    const socket=Object.assign(new EventEmitter(),{connect(){},disconnect(){}});
    let pending, count=0;
    env.setTimeout=fn=>{assert.ok(!pending); pending=fn;return 1;};
    env.clearTimeout=()=>{pending=null;};
    env.setInterval=()=>1;
    env.clearInterval=()=>{};
    const run=()=>{const fn=pending;pending=null;fn();};
    const dispose=subscribeUpdates(socket,'inventory',()=>count++,env);
    socket.emit('reports_changed',['members']);
    assert.ok(!pending);
    const signal=()=>socket.emit('reports_changed',['inventory']);
    signal();signal();run();
    assert.equal(count,1);
    env.document.hidden=true;signal();assert.ok(!pending);
    env.document.hidden=false;env.document.dispatchEvent(new Event('visibilitychange'));run();
    env.navigator.onLine=false;socket.emit('disconnect');signal();assert.ok(!pending);
    env.navigator.onLine=true;env.dispatchEvent(new Event('online'));socket.emit('connect');run();
    assert.equal(count,3);
    signal();dispose();signal();env.dispatchEvent(new Event('online'));
    assert.ok(!pending);
});
