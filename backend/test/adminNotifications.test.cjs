const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildAlerts}=require('../src/utils/adminNotifications');
const now=Date.now();
const input={now,local:null,recent:[],ingredients:[],expired:[],orders:[]};

test('notifications subtract expired lots and include minimum',()=>{
    const row={stock:12,minimum:5,name:'A',unit:'g',id:1};
    const alerts=buildAlerts({...input,ingredients:[row,{...row,id:2},{...row,id:3}],
        expired:[{ingredientId:1,_sum:{remaining:7}},{ingredientId:2,_sum:{remaining:12}}]});
    assert.deepEqual(alerts.map(a=>a.stock),[0,5]);
    assert.equal(alerts[0].urgent,true);
});
test('waiting starts at the later of booking and order creation',()=>{
    const createdAt=new Date(now-1800000);
    const orders=[{id:1,createdAt},{id:2,createdAt,reservation:{date:new Date(now-900000)}},
        {id:3,createdAt,reservation:{date:new Date(now+1000)}}];
    assert.deepEqual(buildAlerts({...input,orders}).map(a=>a.minutes),[30,15]);
});
test('local failures and recent errors clear once resolved',()=>{
    const local={disk:{level:'critical'},backup:{automatic:'failed',automaticStarted:new Date(now)}};
    const recent=[{at:new Date(now-2000),status:502}];
    assert.deepEqual(buildAlerts({...input,local,recent}).map(a=>a.kind),['disk','backup','server']);
    assert.deepEqual(buildAlerts({...input,recent,now:now+900000}),[]);
});
