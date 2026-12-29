const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {open,seal,validateName}=require('../scripts/local-backup.cjs');

const key=randomBytes(32);
const payload={version:1,source:'restaurant_db',sql:'Một hóa đơn',uploads:[{name:'seed/test.png'}]};

test('local backup round trip preserves Unicode and requires the original key',()=>{
    const bytes=seal(payload,key);
    assert.deepEqual(open(bytes,key),payload);
    assert.throws(()=>open(bytes,randomBytes(32)));
});
test('corrupted or truncated archives fail before restoration',()=>{
    const bytes=seal(payload,key);
    assert.throws(()=>open(bytes.subarray(0,bytes.length-1),key));
    for(const i of [0,10,22,bytes.length-1]){
        const copy=Buffer.from(bytes);
        copy[i]^=1;
        assert.throws(()=>open(copy,key));
    }
    assert.throws(()=>open(seal({...payload,source:'other'},key),key));
});
test('restore accepts relative upload names and rejects paths outside uploads',()=>{
    validateName('menu-demo/ảnh món.webp');
    for(const name of ['../outside','C:/bad','/bad','folder/../x','x\\y','NUL.jpg','a:stream','x/']){
        assert.throws(()=>validateName(name));
    }
});

test('admin backup selection accepts only generated .vrb filenames',()=>{
    const {validArchive}=require('../scripts/local-backup.cjs');
    const name='restaurant-2026-12-28T17-40-55-547Z.vrb';
    assert.equal(validArchive(name),true);
    for(const bad of [null,42,[name],'../'+name,'Keys/recovery-v1.key',name+'.partial','restaurant-.vrb']){
        assert.equal(validArchive(bad),false);
    }
});

const {nextRun,createSchedule}=require('../src/utils/backupSchedule');
const fs=require('node:fs');
const path=require('node:path');
const admin={username:'QA',id:1,role:'ADMIN'};
const daily={enabled:true,time:'02:00',frequency:'daily',weekday:1,revision:0};
const start=Date.parse('2027-01-03T18:59:00Z'); // Monday 01:59 in Vietnam
function temporaryPlan(t){
    const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'restaurant-plan-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    return path.join(dir,'schedule.json');
}

test('61: daily and weekly rollover use Vietnam time',()=>{
    assert.equal(nextRun(daily,start),'2027-01-03T19:00:00.000Z');
    assert.equal(nextRun(daily,start+60000),'2027-01-04T19:00:00.000Z');
    assert.equal(nextRun({...daily,frequency:'weekly'},start+60000),'2027-01-10T19:00:00.000Z');
    assert.equal(nextRun({...daily,frequency:'weekly',weekday:0},start),'2027-01-09T19:00:00.000Z');
    assert.equal(nextRun({...daily,enabled:false},start),null);
});
test('61: persist, catch up once, skip repeats, and survive interruption',t=>{
    const file=temporaryPlan(t);
    const initial=createSchedule(file);
    assert.equal(initial.read().enabled,false);
    assert.equal(initial.configure(daily,admin,start),200);
    const plan=createSchedule(file);
    assert.equal(plan.claim(start),null);
    const later=start+4*86400000+60000;
    assert.deepEqual(plan.claim(later),admin);
    assert.equal(plan.claim(later),null);
    const reboot=createSchedule(file);
    assert.equal(reboot.read().last.state,'interrupted');
    assert.equal(reboot.claim(later),null);
    assert.deepEqual(reboot.claim(later+86400000),admin);
    reboot.finish({state:'failed'});
    assert.equal(createSchedule(file).read().last.state,'failed');
    assert.equal(reboot.claim(later+86400000),null);
    assert.equal(reboot.configure({...daily,enabled:false,revision:1},admin,later),200);
    assert.equal(createSchedule(file).claim(later+8*86400000),null);
});
test('61: reject malformed schedules, stale saves and corrupt config',t=>{
    const file=temporaryPlan(t);
    fs.writeFileSync(file,'not valid JSON');
    const plan=createSchedule(file);
    assert.equal(plan.read().fault,true);
    assert.equal(plan.claim(start),null);
    for(const patch of [{enabled:'true'},{time:'24:00'},{time:'12:60'},{weekday:7},{frequency:'hourly'},{next:'2026-01-01'}]){
        assert.equal(plan.configure({...daily,...patch},admin,start),400);
    }
    assert.equal(plan.configure(daily,admin,start),200);
    assert.equal(plan.read().fault,false);
    assert.equal(plan.configure(daily,admin,start),409);
});

const {diskInfo,storage}=require('../src/utils/backupStorage');

test('disk thresholds cover absolute free bytes, percentage and unavailable metrics',()=>{
    const level=(bavail,blocks=100000)=>diskInfo('.',()=>({blocks,bavail,bsize:1048576})).level;
    assert.equal(level(30000),'ok');
    assert.equal(level(9000),'low');
    assert.equal(level(1800,8000),'low');
    assert.equal(level(512),'low');
    assert.equal(level(511),'critical');
    assert.equal(level(0),'critical');
    assert.equal(level(-1),'unknown');
    assert.equal(diskInfo('.',()=>{throw Error()}).level,'unknown');
});

test('retention requires explicit consent and current settings',t=>{
    const policy=storage(require('node:path').join(require('node:path').dirname(temporaryPlan(t)),'Backups'));
    assert.equal(policy.read().enabled,false);
    const body={enabled:true,keep:2,revision:'initial',confirm:true};
    for(const keep of [0,366,2.5,'2'])assert.equal(policy.configure({...body,keep}),400);
    assert.equal(policy.configure({...body,confirm:false}),400);
    assert.equal(policy.configure(body),200);
    assert.equal(policy.configure(body),409);
});

test('cleanup only follows newest verified backup and preserves unrelated files',t=>{
    const fs=require('node:fs'), path=require('node:path');
    const base=path.dirname(temporaryPlan(t)), folder=path.join(base,'Backups');
    fs.mkdirSync(folder);
    const policy=storage(folder);
    const names=[1,2,3,4].map(d=>'restaurant-2026-12-0'+d+'T17-40-55-547Z.vrb');
    const other=['key','test.vrb',names[0]+'.tmp'];
    for(const name of [...names,...other])fs.writeFileSync(path.join(folder,name),Buffer.alloc(50));
    assert.equal(policy.prune(names[3],'initial').removed,0);
    assert.equal(policy.configure({enabled:true,keep:2,revision:'initial',confirm:true}),200);
    const {revision}=policy.read();
    assert.equal(policy.prune(names[3],'initial').removed,0);
    assert.equal(policy.prune(names[2],revision).warning,true);
    assert.equal(fs.readdirSync(folder).length,7);
    assert.deepEqual(policy.prune(names[3],revision),{removed:2,freed:100});
    assert.deepEqual(fs.readdirSync(folder).sort(),[...names.slice(2),...other].sort());
    fs.writeFileSync(path.join(base,'retention.json'),'{');
    assert.equal(policy.read().enabled,false);
    assert.equal(policy.prune(names[3],revision).warning,true);
    assert.equal(fs.readdirSync(folder).length,5);
});
