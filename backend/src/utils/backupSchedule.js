const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const Joi=require('joi');

const fields={
    enabled:Joi.boolean().strict().required(),
    frequency:Joi.string().valid('daily','weekly').required(),
    weekday:Joi.number().strict().integer().min(0).max(6).required(),
    time:Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required(),
    revision:Joi.number().strict().integer().min(0).max(2147483646).required()
};
const input=Joi.object(fields).required();
const saved=Joi.object({
    ...fields,
    actor:Joi.object({id:Joi.number().integer().positive().required(),username:Joi.string().required(),
        role:Joi.string().valid('ADMIN').required()}).required(),
    next:Joi.when('enabled',{is:true,then:Joi.string().isoDate().required(),otherwise:Joi.valid(null).required()}),
    last:Joi.object({started:Joi.string().isoDate().required(),state:Joi.string().valid('running','done','failed','interrupted').required(),
        name:Joi.string().optional()}).allow(null).required()
});
const day=86400000;
function nextRun(config,now){
    if(!config.enabled)return null;
    // Vietnam uses a fixed UTC+7 offset, independent of the host's timezone.
    const local=new Date(now+7*3600000);
    let date=Date.parse(local.toISOString().slice(0,10)+'T'+config.time+':00+07:00');
    const weekly=config.frequency==='weekly';
    if(weekly)date+=((config.weekday-local.getUTCDay()+7)%7)*day;
    if(date<=now)date+=weekly?7*day:day;
    return new Date(date).toISOString();
}

function createSchedule(file){
    let state={enabled:false,frequency:'daily',time:'02:00',weekday:1,revision:0,next:null,last:null};
    let fault=false;
    function save(next){
        const tmp=file+'.'+randomUUID()+'.tmp';
        try{
            fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
            fs.writeFileSync(tmp,JSON.stringify(next),{flag:'wx',mode:0o600,flush:true});
            fs.renameSync(tmp,file);
            state=next;
            fault=false;
        }catch(err){
            fault=true;
            try{fs.unlinkSync(tmp);}catch{ /* No temporary file to clean up */ }
            throw err;
        }
    }
    try{
        const loaded=saved.validate(JSON.parse(fs.readFileSync(file,'utf8')),{convert:false});
        if(loaded.error)throw loaded.error;
        state=loaded.value;
        if(state.last?.state==='running')save({...state,last:{...state.last,state:'interrupted'}});
    }catch(err){if(err.code!=='ENOENT')fault=true;}

    return {
        read(){
            const {enabled,frequency,time,weekday,revision,next,last}=state;
            return {enabled,frequency,time,weekday,revision,next,last,fault};
        },
        configure(body,actor,now=Date.now()){
            const {error,value}=input.validate(body,{convert:false});
            if(error)return 400;
            if(value.revision!==state.revision)return 409;
            save({...value,revision:state.revision+1,actor:{id:actor.id,username:actor.username,role:actor.role},
                next:nextRun(value,now),last:state.last});
            return 200;
        },
        claim(now=Date.now()){
            if(fault||!state.enabled||state.last?.state==='running'||Date.parse(state.next)>now)return null;
            // Advance before forking. Missed periods are collapsed into one backup.
            save({...state,next:nextRun(state,now),last:{started:new Date(now).toISOString(),state:'running'}});
            return state.actor;
        },
        finish(job){
            const last={started:state.last.started,state:job.state,...(job.name&&{name:job.name})};
            save({...state,last});
        }
    };
}
module.exports={createSchedule,nextRun};
