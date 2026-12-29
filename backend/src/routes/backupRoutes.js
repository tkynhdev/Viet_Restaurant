const router=require('express').Router();
const {fork}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs');
const {verifyAdmin}=require('../middleware/authMiddleware');
const db=require('../db');
const record=require('../utils/recordActivity');
const worker=require.resolve('../../scripts/local-backup.cjs');
const {archives,listArchives,validArchive}=require(worker);
const storage=require('../utils/backupStorage').storage(archives);
const local=new Set(['localhost','127.0.0.1','[::1]']);
const actions={backup:'BACKUP_CREATE',verify:'BACKUP_VERIFY',restore:'BACKUP_RESTORE'};
let job=null;
const {createSchedule}=require('../utils/backupSchedule');
let schedule;
function plans(){
    return schedule??=createSchedule(path.join(path.dirname(archives),'schedule.json'));
}

function onLocalMachine(req){
    if(process.env.NODE_ENV==='production' || process.platform!=='win32')return false;
    if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))return false;
    if(!local.has(req.hostname) || req.headers.forwarded || req.headers['x-forwarded-for'])return false;
    for(const url of [req.headers.origin,req.headers.referer]){
        if(url && !local.has(new URL(url).hostname))return false;
    }
    return localDatabase();
}
function localDatabase(){
    if(process.env.NODE_ENV==='production'||process.platform!=='win32')return false;
    const env=require('dotenv').parse(fs.readFileSync(path.join(__dirname,'../../.env')));
    const url=new URL(env.DATABASE_URL);
    return env.NODE_ENV!=='production' && env.DATABASE_URL===process.env.DATABASE_URL &&
        url.protocol==='mysql:' && url.hostname==='127.0.0.1' && url.port==='3306' && url.pathname==='/restaurant_db';
}

router.use(verifyAdmin,(req,res,next)=>{
    res.set('Cache-Control','no-store');
    try{ if(onLocalMachine(req))return next(); }catch{ /* invalid local configuration */ }
    return res.status(403).json({code:'LOCAL_ONLY'});
});
router.get('/',(_req,res)=>{
    try{res.json({archives:listArchives(),job,schedule:plans().read(),disk:storage.disk(),retention:storage.read()});}
    catch{res.status(503).json({code:'LIST_FAILED'});}
});
router.get('/download/:name',(req,res)=>{
    const {name}=req.params;
    if(!validArchive(name))return res.sendStatus(400);
    try{
        if(!listArchives().some(row=>row.name===name))return res.sendStatus(404);
        res.download(path.join(archives,name),name,err=>{
            if(err&&!res.headersSent)res.sendStatus(500);
        });
    }catch{res.sendStatus(503);}
});
function run(mode,name){
    return new Promise((resolve,reject)=>{
        const child=fork(worker,name?[mode,name]:[mode],{
            stdio:['ignore','ignore','ignore','ipc'],windowsHide:true,execArgv:[]
        });
        let result;
        child.once('message',data=>{result=data;});
        child.once('error',reject);
        child.once('close',code=>{
            if(code===0 && validArchive(result?.name))resolve(result);
            else reject(Error('Backup worker failed'));
        });
    });
}

router.post('/',(req,res)=>{
    const {mode,name,confirm}=req.body||{};
    if(typeof mode!=='string'||!Object.hasOwn(actions,mode)||
       (mode==='backup'?name!==undefined:!validArchive(name))||
       (mode==='restore' && confirm!==true))return res.sendStatus(400);
    if(job?.state==='running')return res.sendStatus(409);
    try{
        if(name&&!listArchives().some(row=>row.name===name))return res.sendStatus(404);
    }catch{return res.sendStatus(503);}
    res.status(202).json(start(mode,name,req.user,false));
});

router.put('/retention',async(req,res)=>{
    if(job?.state==='running')return res.sendStatus(409);
    let status;
    try{status=storage.configure(req.body);}
    catch{return res.sendStatus(503);}
    if(status!==200)return res.sendStatus(status);
    const retention=storage.read();
    let auditFailed=false;
    try{
        await record(db,req.user,'BACKUP_RETENTION',req.user.id,{active:retention.enabled,keep:retention.keep});
    }catch{auditFailed=true;}
    res.json({retention,auditFailed});
});

router.put('/schedule',async(req,res)=>{
    if(job?.state==='running')return res.sendStatus(409);
    let status;
    try{status=plans().configure(req.body,req.user);}
    catch{return res.sendStatus(503);}
    if(status!==200)return res.sendStatus(status);
    const settings=plans().read();
    let auditFailed=false;
    try{
        await record(db,req.user,'BACKUP_SCHEDULE',req.user.id,{
            active:settings.enabled,frequency:settings.frequency,time:settings.time,weekday:settings.weekday
        });
    }catch{auditFailed=true;}
    res.json({schedule:settings,auditFailed});
});

function start(mode,name,actor,automatic){
    const current={mode,name,automatic,state:'running',started:new Date()};
    job=current;
    const policy=storage.read();
    const blocked=storage.disk().level==='critical';
    const task=blocked?Promise.reject(Error('Low disk space')):run(mode,name);
    task.then(result=>{
        if(mode==='backup')current.cleanup=storage.prune(result.name,policy.revision);
        Object.assign(current,result,{state:'done'});
    },()=>{current.state='failed';if(blocked)current.lowSpace=true;}).finally(async()=>{
        current.finished=new Date();
        if(automatic){
            try{plans().finish(current);}
            catch{console.error('Cannot save automatic backup result.');}
        }
        try{
            await record(db,actor,automatic?'BACKUP_AUTO':actions[mode],actor.id,{
                ...(current.cleanup||{}),...(blocked&&{lowSpace:true}),
                status:current.state,archive:current.name||'',...(current.database&&{database:current.database})
            });
        }catch{current.auditFailed=true;}
    });
    return current;
}

router.healthSnapshot=req=>{
    try{
        if(!onLocalMachine(req))return null;
        const disk=storage.disk();
        try{
            const backup=require('../utils/systemHealth').backupSummary(listArchives(),plans().read(),job,storage.read());
            return {disk,backup};
        }catch{return {disk,backup:null};}
    }catch{return null;}
};

router.startSchedule=server=>{
    if(process.platform!=='win32'||process.env.NODE_ENV==='production')return;
    function tick(){
        if(job?.state==='running')return;
        try{
            if(!localDatabase())return;
            const actor=plans().claim();
            if(actor)start('backup',undefined,actor,true);
        }catch{console.error('Local backup schedule unavailable.');}
    }
    const timer=setInterval(tick,15000);
    timer.unref();
    server.once('close',()=>clearInterval(timer));
    tick();
};
module.exports=router;
