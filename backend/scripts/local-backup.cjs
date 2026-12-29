// Local XAMPP utility. No cloud endpoints, production writes or in-place restores.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { gzipSync, gunzipSync } = require('node:zlib');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const base = path.join(process.env.LOCALAPPDATA || require('node:os').homedir(), 'VietRestaurant');
const archives = path.join(base, 'Backups');
const keyFile = path.join(base, 'Keys', 'recovery-v1.key');
const source = 'restaurant_db';
const maxBytes = 128 * 1024 * 1024;
const validArchive = name => typeof name==='string' && /^restaurant-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z\.vrb$/.test(name);
function listArchives(){
    if(!fs.existsSync(archives))return [];
    return fs.readdirSync(archives).filter(validArchive).sort().reverse().flatMap(name=>{
        const stat=fs.lstatSync(path.join(archives,name));
        return stat.isFile() && stat.size<=maxBytes ? [{name,size:stat.size,modified:stat.mtime}] : [];
    });
}
const magic = Buffer.from('VRBACK01');
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const check = (condition, message) => { if (!condition) throw Error(message); };

function seal(payload, key) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(magic);
    const raw = Buffer.from(JSON.stringify(payload));
    check(raw.length <= maxBytes, 'Archive too large for the local tool.');
    const body = Buffer.concat([cipher.update(gzipSync(raw)), cipher.final()]);
    return Buffer.concat([magic, iv, cipher.getAuthTag(), body]);
}

function open(bytes, key) {
    check(bytes.length > 36 && bytes.subarray(0,8).equals(magic), 'Invalid archive header.');
    const decoder = crypto.createDecipheriv('aes-256-gcm', key, bytes.subarray(8,20));
    decoder.setAAD(magic);
    decoder.setAuthTag(bytes.subarray(20,36));
    const data = Buffer.concat([decoder.update(bytes.subarray(36)), decoder.final()]);
    const payload = JSON.parse(gunzipSync(data, { maxOutputLength:maxBytes }));
    check(payload.source === source && payload.version === 1, 'Unexpected backup format.');
    return payload;
}

function readKey(create) {
    if (create && !fs.existsSync(keyFile)) {
        check(!fs.readdirSync(archives).some(name=>name.endsWith('.vrb')), 'Restore the missing original key first.');
        fs.mkdirSync(path.dirname(keyFile),{recursive:true,mode:0o700});
        fs.writeFileSync(keyFile,crypto.randomBytes(32),{flag:'wx',mode:0o600});
    }
    const key=fs.readFileSync(keyFile);
    check(key.length===32,'Invalid recovery key.');
    return key;
}

function localClient() {
    const cfg = require('dotenv').parse(fs.readFileSync(path.join(root,'.env')));
    const url = new URL(cfg.DATABASE_URL);
    check(![cfg.NODE_ENV,process.env.NODE_ENV].includes('production') &&
        url.protocol==='mysql:' && url.hostname==='127.0.0.1' && url.port==='3306' &&
        url.pathname==='/'+source, 'Only local restaurant_db on 127.0.0.1:3306 is supported.');
    const settings=['--no-defaults','--protocol=tcp','--host=127.0.0.1','--port=3306',
        '--default-character-set=utf8mb4','--user='+decodeURIComponent(url.username)];
    function run(program,args,input) {
        const result=spawnSync('C:/xampp/mysql/bin/'+program+'.exe',[...settings,...args],{
            env:{...process.env,MYSQL_PWD:decodeURIComponent(url.password)},windowsHide:true,
            input,maxBuffer:maxBytes,timeout:120000
        });
        // SQL errors may include private fields. Never echo a failed statement.
        const code=result.stderr?.toString().match(/ERROR \d+/)?.[0] || result.error?.code || result.status;
        check(result.status===0 && !result.error,program+' failed ('+code+').');
        return result.stdout;
    }
    const sql=(db,input)=>run('mysql',['--batch','--skip-column-names','--raw','--binary-mode','--local-infile=0',db],input).toString().trim();
    const dump=db=>run('mysqldump',['--single-transaction','--quick','--skip-comments','--order-by-primary',
        '--hex-blob','--skip-add-drop-table','--skip-add-locks','--skip-disable-keys','--skip-triggers',db]);
    function summary(db) {
        const tables=sql(db,'SELECT TABLE_NAME, ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME;').split(/\r?\n/).map(row=>{
            const [name,engine]=row.split('\t');
            check(/^\w+$/.test(name)&&engine==='InnoDB','Unsupported table or view.');
            return name;
        });
        check(tables.includes('_prisma_migrations') && tables.includes('order'),'Unexpected schema.');
        const query=tables.map(name=>"SELECT '"+name+"',COUNT(*) FROM `"+name+"`").join(' UNION ALL ');
        const counts=Object.fromEntries(sql(db,query+';').split(/\r?\n/).map(row=>{
            const [name,n]=row.split('\t'); return [name,Number(n)];
        }));
        const receipts=sql(db,"SELECT COALESCE(SUM(amount),0) FROM Payment WHERE status IN ('1','DIRECT_RECEIPT','TABLE_RECEIPT');");
        return {counts,receipts};
    }
    return {sql,dump,summary};
}

function validateName(name) {
    check(typeof name==='string' && name.split('/').every(p=>p && !p.endsWith('.') && !p.endsWith(' ') &&
        !/[<>:"\\|?*\x00-\x1f]/.test(p) && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p)),
        'Invalid file name in uploads.');
}
function filesIn(folder) {
    const rows=[];
    let size=0;
    function walk(dir) {
        check(fs.lstatSync(dir).isDirectory(),'Expected a directory, not a link.');
        for(const entry of fs.readdirSync(dir).sort()){
            const file=path.join(dir,entry), stat=fs.lstatSync(file);
            if(stat.isDirectory()){walk(file);continue;}
            check(stat.isFile(),'Unsupported link or device in uploads.');
            const name=path.relative(folder,file).split(path.sep).join('/');
            validateName(name);
            size+=stat.size;
            check(size<=maxBytes,'Uploads exceed local backup limit.');
            const data=fs.readFileSync(file);
            rows.push({name,sha256:hash(data),data:data.toString('base64')});
        }
    }
    walk(folder);
    return rows;
}
const manifest=rows=>rows.map(({name,sha256})=>({name,sha256}));
function snapshot(client){
    const {sql,dump,summary}=client;
    check(sql(source,`SELECT (SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE())+
        (SELECT COUNT(*) FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE())+
        (SELECT COUNT(*) FROM information_schema.EVENTS WHERE EVENT_SCHEMA=DATABASE());`)==='0',
        'Triggers, stored routines or events need a separate export.');
    const charset=sql(source,'SELECT @@character_set_database,@@collation_database;').split('\t');
    const data=dump(source);
    const uploads=filesIn(path.join(root,'uploads'));
    const stats=summary(source);
    const sha256=hash(data);
    check(hash(dump(source))===sha256,'Database changed during backup. Retry during a quiet period.');
    assert.deepEqual(manifest(filesIn(path.join(root,'uploads'))),manifest(uploads));
    return {source,version:1,createdAt:new Date().toISOString(),charset,sha256,stats,uploads,sql:data.toString('base64')};
}

function restore(client,payload,keep){
    const {sql,dump,summary}=client;
    const db='restaurant_restore_'+crypto.randomBytes(12).toString('hex');
    const folder=path.join(base,'Restores',db);
    const [charset,collation]=payload.charset;
    check(/^\w+$/.test(charset)&&/^\w+$/.test(collation),'Unexpected character set.');
    const data=Buffer.from(payload.sql,'base64');
    check(hash(data)===payload.sha256,'SQL checksum mismatch.');
    check(!/^(USE\s|(?:CREATE|DROP|ALTER)\s+DATABASE\b)/im.test(data.toString()),'Database switching not supported.');
    fs.mkdirSync(path.dirname(folder),{recursive:true,mode:0o700});
    fs.mkdirSync(folder,{mode:0o700});
    let created=false,verified=false;
    try{
        sql('information_schema','CREATE DATABASE '+db+' CHARACTER SET '+charset+' COLLATE '+collation+';');
        created=true;
        sql(db,data);
        assert.deepEqual(summary(db),payload.stats);
        check(hash(dump(db))===payload.sha256,'Restored SQL differs from backup.');
        const uploads=path.join(folder,'uploads');
        fs.mkdirSync(uploads);
        for(const item of payload.uploads){
            validateName(item.name);
            const file=path.join(uploads,item.name);
            fs.mkdirSync(path.dirname(file),{recursive:true});
            fs.writeFileSync(file,Buffer.from(item.data,'base64'),{flag:'wx'});
        }
        assert.deepEqual(manifest(filesIn(uploads)),manifest(payload.uploads));
        const exportPath=path.join(folder,'restaurant.sql');
        fs.writeFileSync(exportPath,data,{flag:'wx',mode:0o600});
        check(hash(fs.readFileSync(exportPath))===payload.sha256,'SQL export mismatch.');
        if(keep){
            console.log('Restored copy:',db,folder);
        }
        verified=true;
        const result={tables:Object.keys(payload.stats.counts).length,files:payload.uploads.length,
            createdAt:payload.createdAt,...(keep?{database:db}:{})};
        console.log('Verified SQL, row counts, receipt sum and uploads:',
            Object.keys(payload.stats.counts).length,'tables,',payload.uploads.length,'files.');
        return result;
    }finally{
        if(!keep || !verified){
            check(/^restaurant_restore_[a-f0-9]{24}$/.test(db)&&path.dirname(folder)===path.join(base,'Restores'),'Unexpected cleanup path.');
            try{if(created)sql('information_schema','DROP DATABASE '+db+';');}
            finally{fs.rmSync(folder,{recursive:true});}
        }
    }
}

function main([mode,file]=process.argv.slice(2)){
    check(['backup','verify','restore'].includes(mode),'Choose backup, verify or restore.');
    fs.mkdirSync(archives,{recursive:true,mode:0o700});
    const client=localClient();
    const key=readKey(mode==='backup');
    if(mode==='backup'){
        const payload=snapshot(client);
        const name='restaurant-'+payload.createdAt.replace(/[:.]/g,'-')+'.vrb';
        const target=path.join(archives,name);
        const tmp=target+'.partial';
        fs.writeFileSync(tmp,seal(payload,key),{flag:'wx',mode:0o600,flush:true});
        try{
            const result=restore(client,open(fs.readFileSync(tmp),key),false);
            fs.renameSync(tmp,target);
            console.log('Backup:',target,'\nRecovery key file:',keyFile);
            return {...result,name};
        }catch(err){fs.unlinkSync(tmp);throw err;}
    }else{
        const name=file||fs.readdirSync(archives).filter(n=>n.endsWith('.vrb')).sort().at(-1);
        check(validArchive(name),'Select a backup filename in Backups.');
        const target=path.join(archives,name);
        check(fs.lstatSync(target).isFile() && fs.statSync(target).size<=maxBytes,'Invalid archive file.');
        const payload=open(fs.readFileSync(target),key);
        console.log('Snapshot:',payload.createdAt);
        return {...restore(client,payload,mode==='restore'),name};
    }
}
if(require.main===module){
    try{
        const result=main();
        if(process.send)process.send(result);
    }catch(err){
        console.error(err.code==='ERR_ASSERTION'?'Restored data mismatch.':err.message);
        process.exitCode=1;
    }
}
module.exports={open,seal,validateName,validArchive,listArchives,archives};
