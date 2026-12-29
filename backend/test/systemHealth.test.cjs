const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {probe,createMetrics,backupSummary}=require('../src/utils/systemHealth');

test('monitor counts completed requests and limits errors to five sanitized events',()=>{
    const m=createMetrics();
    for(const statusCode of [200,404,500,501,502,503,504,505]){
        const res=Object.assign(new EventEmitter(),{statusCode});
        m.observe({method:'GET',path:'/private'},res,()=>res.emit('finish'));
    }
    m.observe({method:'GET',path:'/admin/health'},new EventEmitter(),()=>{});
    const data=m.snapshot();
    assert.equal(data.requests,8);
    assert.equal(data.failures,6);
    assert.deepEqual(data.recent.map(x=>x.status),[505,504,503,502,501]);
    assert.deepEqual(Object.keys(data.recent[0]),['at','status']);
});

test('database health handles failed or hanging queries without disclosing errors',async()=>{
    assert.equal((await probe({$queryRaw:async()=>[1]})).ok,true);
    assert.deepEqual(await probe({$queryRaw:async()=>{throw Error('private')}}),{ok:false});
    assert.deepEqual(await probe({$queryRaw:()=>new Promise(()=>{})},10),{ok:false});
});

test('backup health contains status without archive names or database details',()=>{
    const data=backupSummary([{size:100,name:'private',modified:'today'},{size:10}],
        {enabled:true,last:{state:'failed',name:'private'}},
        {mode:'verify',state:'done',database:'private'},{fault:true});
    assert.equal(data.bytes,110);
    assert.equal(data.modified,'today');
    assert.equal(data.automatic,'failed');
    assert.equal(data.fault,true);
    assert.ok(!JSON.stringify(data).includes('private'));
    assert.equal(backupSummary([],{},null,{}).modified,null);
});
