// Process-local counters. Do not retain URLs, identifiers or request bodies.
function createMetrics(){
    let requests=0, failures=0;
    const recent=[];
    function observe(req,res,next){
        if(req.method!=='OPTIONS' && req.path!=='/admin/health' && req.path!=='/admin/notifications'){
            res.once('finish',()=>{
                requests++;
                if(res.statusCode>=500){
                    failures++;
                    recent.unshift({at:new Date(),status:res.statusCode});
                    if(recent.length>5)recent.pop();
                }
            });
        }
        next();
    }
    return {observe,snapshot:()=>({requests,failures,recent:[...recent]})};
}

async function probe(db,timeout=3000){
    let timer;
    const start=performance.now();
    try{
        await Promise.race([
            db.$queryRaw`SELECT 1`,
            new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timeout')),timeout);})
        ]);
        return {ok:true,ms:Math.round(performance.now()-start)};
    }catch{return {ok:false};}
    finally{clearTimeout(timer);}
}

function backupSummary(files,schedule,job,retention){
    const latest=files[0];
    return {
        count:files.length,bytes:files.reduce((sum,item)=>sum+item.size,0),
        modified:latest?.modified??null,
        scheduled:schedule.enabled,next:schedule.next,
        automatic:schedule.last?.state??null,automaticStarted:schedule.last?.started??null,
        task:job?{started:job.started,mode:job.mode,state:job.state}:null,
        fault:Boolean(schedule.fault||retention.fault||job?.cleanup?.warning||job?.auditFailed)
    };
}
// Collapse concurrent public checks and bound their database cost.
function readiness(db, now = Date.now) {
    let pending, cached, expires = 0;
    return async (_req, res) => {
        if (now() >= expires) {
            pending ??= probe(db, 1500).then(result => {
                cached = result.ok;
                expires = now() + 1000;
                pending = null;
            });
            await pending;
        }
        res.set('Cache-Control', 'no-store').status(cached ? 200 : 503).json({ready: cached});
    };
}

module.exports={createMetrics,probe,backupSummary,readiness};
