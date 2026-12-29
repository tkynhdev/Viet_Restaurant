// Windows-only local rehearsal. Never migrate, seed or drop the source database.
const fs=require('node:fs');
const path=require('node:path');
const net=require('node:net');
const {spawn,spawnSync}=require('node:child_process');
const {randomBytes}=require('node:crypto');
const {PrismaClient}=require('@prisma/client');
const {prepare66}=require('../prisma/demo66.cjs');
const root=path.resolve(__dirname,'..');
const front=path.resolve(root,'../frontend');
const folder=path.join(process.env.USERPROFILE,'AppData','Local','VietRestaurant','Demo66');
const stateFile=path.join(folder,'session.json');
const access=path.join(folder,'Tai-khoan-66.txt');
const url=new URL(require('dotenv').parse(fs.readFileSync(path.join(root,'.env'))).DATABASE_URL);
if(process.platform!=='win32'||url.protocol!=='mysql:'||url.host!=='127.0.0.1:3306'||url.pathname!=='/restaurant_db'||url.searchParams.has('schema'))
    throw Error('Requires the local XAMPP configuration');
const client=()=>new PrismaClient({datasources:{db:{url:url.href}}});
const key=()=>randomBytes(32).toString('hex');
function checkPort(port,host){
    return new Promise((resolve,reject)=>{
        const s=net.createServer();
        s.once('error',reject);
        s.listen(port,host,()=>s.close(resolve));
    });
}
async function main(){
    const action=process.argv[2];
    if(action && !['--new','--time'].includes(action))throw Error('Invalid option');
    const create=action==='--new'||!fs.existsSync(stateFile);
    if(action==='--time' && create)throw Error('Start the demo first');
    if(action!=='--time'){
        await checkPort(5066,'127.0.0.1');
        await checkPort(5166,'localhost');
    }
    fs.mkdirSync(folder,{recursive:true});
    const state=create?{name:'restaurant_demo66_'+randomBytes(6).toString('hex'),secret:key()}:JSON.parse(fs.readFileSync(stateFile,'utf8'));
    if(!/^restaurant_demo66_[a-f0-9]{12}$/.test(state.name))throw Error('Invalid demo database');
    if(create){
        const source=client();
        try{await source.$executeRawUnsafe('CREATE DATABASE '+state.name+' CHARACTER SET utf8mb4');}
        finally{await source.$disconnect();}
    }
    url.pathname='/'+state.name;
    const env={...process.env,DATABASE_URL:url.href,PORT:'5066',NODE_ENV:'development',DEMO_66:'1',
        JWT_SECRET:key(),TABLE_QR_SECRET:state.secret,FRONTEND_URL:'http://localhost:5166',
        GEMINI_API_KEY:'',GEMINI_CHAT_API_KEY:'',GEMINI_FORECAST_API_KEY:'',VNP_TMN_CODE:'',VNP_HASH_SECRET:'',VNP_URL:''};
    const result=spawnSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{cwd:root,env,windowsHide:true});
        if(result.status!==0)throw Error('Migration failed');
    if(create){
        const db=client();
        try{
            const data=await db.$transaction(tx=>prepare66(tx),{timeout:20000});
            state.bookingId=data.booking.id;
            process.env.TABLE_QR_SECRET=state.secret;
            const code=require('../src/utils/tableVisits').tableCode(data.table.id);
            const lines=['Chỉ dùng tại http://localhost:5166/login','Mỗi vai trò dùng một hồ sơ trình duyệt riêng. Không đưa tệp này vào báo cáo.','',
                ...Object.entries(data.accounts).map(([role,a])=>[role,a.username,a.password].join('   ')),
                '','Liên kết Bàn 66 dành cho khách đã đăng nhập trên cùng máy:',
                'http://localhost:5166/table-order/'+data.table.id+'/'+code];
            fs.writeFileSync(access,lines.join('\r\n'),{mode:0o600});
            fs.writeFileSync(stateFile,JSON.stringify(state),{mode:0o600});
        }finally{await db.$disconnect();}
    }
    if(action==='--time'){
        const db=client();
        try{
            const r=await db.reservation.updateMany({where:{id:state.bookingId,status:'PENDING',seatedVisitId:null},
                data:{date:new Date(Date.now()+25*60000)}});
            console.log(r.count?'Updated to now + 25 minutes':'Already processed, unchanged');
        }finally{await db.$disconnect();}
        return;
    }
    console.log('http://localhost:5166/login',access);
    const server=spawn(process.execPath,['src/app.js'],{cwd:root,env,stdio:['ignore','ignore','inherit'],windowsHide:true});
    const web=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','localhost','--port','5166','--strictPort','--force'],{
        cwd:front,env:{...process.env,VITE_API_PROXY_TARGET:'http://127.0.0.1:5066',VITE_QR_AUTO_LAN:'false',
            VITE_QR_PUBLIC_ORIGIN:'http://localhost:5166',DEMO_66:'1'},stdio:'inherit',windowsHide:true});
    const stop=()=>{for(const p of [server,web])if(p.exitCode===null&&!p.killed)p.kill();};
    for(const p of [server,web])p.on('exit',code=>{if(code)process.exitCode=code;stop();});
    process.on('SIGINT',stop);
    process.on('SIGTERM',stop);
}
main().catch(e=>{console.error('Demo 66 failed:',e.code||e.name);process.exitCode=1;});
