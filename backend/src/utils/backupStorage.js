const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const Joi=require('joi');
const {validArchive}=require('../../scripts/local-backup.cjs');
const MiB=1024*1024;
const settings=Joi.object({
    enabled:Joi.boolean().strict().required(),
    keep:Joi.number().integer().strict().min(1).max(365).required(),
    revision:Joi.string().guid().allow('initial').required()
}).required();
const update=settings.keys({confirm:Joi.boolean().strict().required()});

function diskInfo(dir,stat=fs.statfsSync){
    try{
        const {bsize,blocks,bavail}=stat(dir);
        const total=bsize*blocks, free=bsize*bavail;
        if(!(total>0 && free>=0 && free<=total))throw Error('Disk metrics unavailable');
        const level=free<512*MiB?'critical':free<2048*MiB||free/total<0.1?'low':'ok';
        return {total,free,level};
    }catch{return {level:'unknown'};}
}

function storage(folder){
    const base=path.dirname(folder);
    const file=path.join(base,'retention.json');
    function read(){
        const defaults={enabled:false,keep:10,revision:'initial'};
        try{
            const data=JSON.parse(fs.readFileSync(file,'utf8'));
            const {error,value}=settings.validate(data,{convert:false});
            if(error)throw error;
            return value;
        }catch(err){return {...defaults,fault:err.code!=='ENOENT'};}
    }
    function configure(body){
        const {error,value}=update.validate(body,{convert:false});
        if(error||(value.enabled&&!value.confirm))return 400;
        if(read().revision!==value.revision)return 409;
        const policy={enabled:value.enabled,keep:value.keep,revision:randomUUID()};
        const tmp=file+'.'+policy.revision+'.tmp';
        fs.mkdirSync(base,{recursive:true,mode:0o700});
        fs.writeFileSync(tmp,JSON.stringify(policy),{flag:'wx',flush:true,mode:0o600});
        try{fs.renameSync(tmp,file);}
        catch(err){fs.unlinkSync(tmp);throw err;}
        return 200;
    }
    function disk(){
        return diskInfo(fs.existsSync(folder)?folder:fs.existsSync(base)?base:path.dirname(base));
    }
    // Invoked only after a verified creation, never for verify, restore or a settings change.
    function prune(newName,revision){
        const policy=read();
        const outcome={removed:0,freed:0};
        if(policy.fault)return {...outcome,warning:true};
        if(!policy.enabled||policy.revision!==revision)return outcome;
        try{
            if(!validArchive(newName)||!fs.lstatSync(base).isDirectory()||!fs.lstatSync(folder).isDirectory())
                throw Error('Unsafe target');
            const names=fs.readdirSync(folder).filter(validArchive).filter(name=>{
                const st=fs.lstatSync(path.join(folder,name));
                return st.isFile()&&st.size>36&&st.size<=128*MiB;
            }).sort().reverse();
            if(names[0]!==newName)throw Error('Newest backup is not the verified one');
            for(const name of names.slice(policy.keep)){
                const target=path.join(folder,name);
                const st=fs.lstatSync(target);
                if(!st.isFile()||name===newName||path.dirname(target)!==folder||
                    !fs.lstatSync(path.join(folder,newName)).isFile())throw Error('Changed target');
                fs.unlinkSync(target);
                outcome.removed++;
                outcome.freed+=st.size;
            }
        }catch{outcome.warning=true;}
        return outcome;
    }
    return {read,configure,disk,prune};
}
module.exports={storage,diskInfo};
