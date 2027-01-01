// Local browser acceptance. Requires Chrome, playwright-core and XAMPP.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {randomUUID}=require('node:crypto');
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const root=path.resolve(__dirname,".."),front=path.resolve(root,'../frontend');
process.chdir(root);
const {prepare66}=require(path.join(root,'prisma/demo66.cjs'));
const url=new URL(process.env.TEST_DATABASE_URL || require('dotenv').parse(fs.readFileSync('.env')).DATABASE_URL);
const local = process.env.TEST_DATABASE_URL
    ? url.hostname==='127.0.0.1' && url.pathname==='/restaurant_ci'
    : url.host==='127.0.0.1:3306' && url.pathname==='/restaurant_db';
if(!local || url.protocol!=='mysql:' || url.search || url.hash) throw Error('Local test database only');
const client=()=>new PrismaClient({datasources:{db:{url:url.href}}});
const source=client(),name='phase4_test_'+randomUUID().replaceAll('-','');
const base='http://localhost:5167';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const pages={},errors=[];
async function start(dir,args,env,ready){
    const child=cp.spawn(process.execPath,args,{cwd:dir,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
    child.stderr.on('data',()=>{});
    await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>{child.kill();reject(Error('Service startup timeout'));},15000);
        child.once('exit',()=>{clearTimeout(timeout);reject(Error('Service stopped'));});
        child.stdout.on('data',d=>{if(d.toString().includes(ready)){clearTimeout(timeout);resolve();}});
    });
    return child;
}
async function main(){
    let db,server,web,browser;
    await source.$executeRawUnsafe('CREATE DATABASE '+name+' CHARACTER SET utf8mb4');
    try{
        url.pathname='/'+name;
        const env={...process.env,NODE_ENV:'test',PAYOS_CLIENT_ID:'local',PAYOS_API_KEY:'local',PAYOS_CHECKSUM_KEY:'local',PORT:'5067',DEMO_66:'1',FRONTEND_URL:base,DATABASE_URL:url.href,
            JWT_SECRET:randomUUID(),TABLE_QR_SECRET:randomUUID(),GEMINI_API_KEY:'',GEMINI_FORECAST_API_KEY:'',GEMINI_CHAT_API_KEY:'',VNP_TMN_CODE:'',VNP_HASH_SECRET:''};
        if(cp.spawnSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{env,windowsHide:true}).status)throw Error('Migration');
        db=client();
        const {accounts}=await db.$transaction(tx=>prepare66(tx),{timeout:20000});
        server=await start(root,['--require','./test/fixtures/payos.cjs','src/app.js'],env,'Socket.IO');
        web=await start(front,['node_modules/vite/bin/vite.js','--host','localhost','--port','5167','--strictPort'],
            {...process.env,DEMO_67:'1',VITE_API_PROXY_TARGET:'http://127.0.0.1:5067',VITE_QR_AUTO_LAN:'false',VITE_QR_PUBLIC_ORIGIN:base},'5167');
        browser=await chromium.launch({channel:'chrome',headless:true});
        await Promise.all(Object.entries(accounts).map(async([role,account])=>{
            const p=pages[role]=await (await browser.newContext({viewport:{width:role==='CUSTOMER'?390:1366,height:850}})).newPage();
            p.setDefaultTimeout(11000);
            p.setDefaultNavigationTimeout(45000);
            p.on('pageerror',e=>errors.push(role+' '+e.name+': '+e.message.slice(0,80)));
            p.on('response',r=>{if(r.status()>=500)errors.push(role+' '+r.status()+' '+new URL(r.url()).pathname.split('/').slice(0,3).join('/'))});
            await p.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
            await go(p,'/login');
            await p.locator('.custom-input').first().fill(account.username);
            await p.locator('.custom-input[type=password]').fill(account.password);
            await p.locator('form button[type=submit]').last().click();
            await p.waitForURL(u=>u.pathname!='/login');
            await p.locator(role==='CUSTOMER'?'h1':role==='CHEF'?'.kitchen-layout':'.admin-top15').first().waitFor({state:'attached'});
        }));
        console.log('5 UI logins OK');
        if (process.argv.includes('--opening-only')) {
            await require('./opening76.cjs')({browser,pages,base,db,go,btn,see});
        } else if (process.argv.includes('--sync-only')) {
            await require('./sync75.cjs')({pages,base,go,db,accounts});
        } else {
            await workflow(browser,accounts.ADMIN,db);
            if(process.argv.includes('--opening')){
                await require('./opening76.cjs')({browser,pages,base,db,go,btn,see});
            }
            if (process.argv.includes('--sync')) await require('./sync75.cjs')({pages,base,go,db,accounts});
        }
        assert.deepEqual(errors,[]);
        console.log('UI PASS');
    }catch(err){
        console.log(errors);
        const p=pages[current];
        if(p&&!p.isClosed())console.log('Screen:',current,(await p.locator('body').innerText({timeout:1500}).catch(()=>'' )).slice(-650));
        throw err;
    }finally{
        if(browser)await browser.close();
        for(const child of [web,server])if(child&&child.exitCode===null){child.kill();await sleep(180);}
        if(db)await db.$disconnect();
        await source.$executeRawUnsafe('DROP DATABASE '+name);
        await source.$disconnect();
        console.log('Temporary DB cleaned');
    }
}
const go=(p,route)=>p.goto(base+route,{waitUntil:'domcontentloaded'});
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const click=(p,name)=>btn(p,name).click();
const see=(p,text)=>p.getByText(text,{exact:typeof text==='string'}).first().waitFor();
const modal=p=>p.locator('.modal.show');
let current;
function step(p){current=Object.keys(pages).find(k=>pages[k]===p);}
async function workflow(browser,account,db){
    const {ADMIN:a,STAFF:s,CUSTOMER:u,CHEF:k,CASHIER:c}=pages;
    step(a);
    await go(a,'/admin/inventory');
    const stock=a.locator('tr').filter({hasText:'Thịt bò'}).locator('td').nth(1);
    await see(stock,/1[., ]000/);
    await click(a,'Công thức');
    const pho=a.locator('tr').filter({hasText:'Phở bò'});
    await see(pho,/30[., ]000/);
    await click(pho,'Công thức');
    const search=modal(a).getByRole('searchbox');
    const looked=a.waitForResponse(r=>r.url().includes('tab=5')&&r.url().includes('q=xyz'));
    await search.fill('xyz');
    await looked;
    await see(modal(a),/Không tìm thấy/);
    await see(modal(a),/30[., ]000/);
    await modal(a).locator('.btn-close').click();
    await click(a,'Nguyên liệu');
    await see(stock,/1[., ]000/);
    await go(c,'/admin/orders');
    await see(c,/Chưa mở ca. Khoản thu/);
    step(c);
    await go(c,'/shifts');
    async function shift(action,amount){
        await click(c,action);
        await modal(c).locator('input[type=number]').fill(amount);
        await click(modal(c),'Xác nhận');
        await modal(c).waitFor({state:'hidden'});
    }
    await shift('Mở ca','100000');
    await see(c,/Ca đang mở #/);
    await go(c,'/tables');
    step(s);
    await go(s,'/admin/orders?tab=reservations');
    await see(s,'Khách demo 66');
    step(u);
    await go(u,'/dat-ban.html');
    await u.locator('#booking-name').fill('Mai Anh');
    await u.locator('#booking-phone').fill('0900000067');
    const time=u.locator('#booking-time');
    await u.locator('#booking-time option').first().waitFor({state:'attached'});
    if(await time.isVisible())await time.selectOption({index:0});
    else{
        await u.locator('#booking-time-trigger').click();
        await u.locator('#booking-time-options [role=option]').first().click();
    }
    const when=Date.parse(await u.locator('#booking-date').inputValue()+'T'+await time.inputValue()+':00+07:00');
    const immediate=when>Date.now()+45000&&when-Date.now()<=1800000;
    await u.locator('#booking-form button[type=submit]').click();
    await see(u.locator('#booking-result'),/chờ nhà hàng duyệt/);
    await u.locator('#booking-lookup button[type=submit]').click();
    await see(u.locator('#lookup-result'),/Chờ duyệt/);
    step(s);
    await see(s,'Mai Anh');
    const target=s.locator('tr').filter({hasText:immediate?'Mai Anh':'Khách demo 66'});
    await click(target,'Duyệt');
    await btn(target,'Chọn bàn').waitFor();
    await see(target,/Sắp đến giờ|Quá giờ hẹn/);
    if(!immediate) await click(s.locator('tr').filter({hasText:'Mai Anh'}),'Duyệt');
    await see(u.locator('#lookup-result'),/Đã xác nhận/);
    console.log('75 booking approval to customer without manual lookup OK');
    console.log('Booking created via Culinary, live booking used:',immediate);
    await click(target,'Chọn bàn');
    await s.locator('#slot-table option').nth(1).waitFor({state:'attached'});
    await s.locator('#slot-table').selectOption({index:1});
    await click(s,'Lưu lịch');
    await click(target,'Lịch bàn / Đón khách');
    await click(s,'Khách đã đến');
    console.log('Opening stock, shift, booking approval and arrival OK');
    step(c);
    const openVisit=()=>click(c,'Xem lượt phục vụ');
    await openVisit();
    await see(modal(c),/Khách · [1-4]\/4/);
    await click(modal(c),'Thêm khách');
    await see(modal(c),/Khách · 3\/4/);
    await click(modal(c),'Bớt khách');
    await see(modal(c),/Khách · 2\/4/);
    await click(c,'Xem mã QR');
    const link=c.getByRole('link',{name:'Mở thực đơn tại bàn'});
    await link.waitFor();
    const qr=await link.getAttribute('href');
    assert.equal(new URL(qr).origin,base);
    await modal(c).filter({has:link}).locator('.btn-close').click();
    await modal(c).filter({has:btn(c,'Xem mã QR')}).locator('.btn-close').click();
    await modal(c).waitFor({state:'hidden'});
    step(u);
    await u.goto(qr,{waitUntil:'domcontentloaded'});
    async function order(){
        await click(u,'Thêm Phở bò');
        await see(u.locator('.qr-total'),/75[., ]000/);
        await click(u,'Gửi món');
    }
    if(process.argv.includes('--sync')){
        const meat=await db.ingredient.findFirstOrThrow({where:{name:'Thịt bò'}});
        await db.ingredient.update({where:{id:meat.id},data:{stock:0}});
        await u.evaluate(()=>window.dispatchEvent(new Event('online')));
        await btn(u,'Thêm Phở bò').waitFor({state:'hidden'});
        await db.ingredient.update({where:{id:meat.id},data:{stock:1000}});
        await u.evaluate(()=>window.dispatchEvent(new Event('online')));
        await btn(u,'Thêm Phở bò').waitFor();
        console.log('75 QR sold out and restock OK');
    }
    await order();
    await see(u,'Chờ duyệt');
    await u.locator('#qr-tab-orders').click();
    await see(u.locator('.qr-waiting-order'),/Phở bò/);
    await see(u.locator('.qr-waiting-order'),/75[., ]000/);
    await u.reload({waitUntil:'domcontentloaded'});
    await u.locator('#qr-tab-orders').click();
    await see(u.locator('.qr-waiting-order'),/Phở bò/);
    assert.equal(await u.locator('#qr-panel-orders').getByText('Bàn chưa gọi món.').count(),0);
    await u.locator('#qr-tab-menu').click();
    assert.ok(await btn(u,'Chờ duyệt').isDisabled());
    step(c);
    await btn(c,'Duyệt và gửi bếp').waitFor();
    step(a);
    await go(a,'/admin/orders');
    await click(a,'Duyệt và gửi bếp');
    await a.getByRole('link', { name:'Thanh toán bàn' }).first().click();
    await see(modal(a),/75[., ]000/);
    await see(modal(a),/chưa hoàn tất/);
    await go(a,'/admin/inventory');
    console.log('Admin QR approval and checkout link OK');
    step(k);
    await btn(k,'Bắt đầu nấu').first().waitFor();
    console.log('QR first approval to kitchen OK');
    const companion=await browser.newPage({viewport:{width:360,height:800}});
    await companion.goto(qr,{waitUntil:'domcontentloaded'});
    assert.equal((await companion.locator('.qr-brand').innerText()).trim().toLowerCase(),'culinary delights');
    await companion.getByRole('button',{name:'Switch to English'}).click();
    await companion.reload({waitUntil:'domcontentloaded'});
    await companion.getByRole('button',{name:'Request to join table'}).waitFor();
    await companion.getByRole('button',{name:'Chuyển sang tiếng Việt'}).click();
    await click(companion,'Yêu cầu tham gia bàn');
    await see(companion,/Đối chiếu mã yêu cầu #/);
    assert.equal(await companion.locator('#qr-panel-orders details').count(),0);
    await click(c,'Duyệt tham gia');
    await see(companion.locator('#qr-panel-orders'),/75[., ]000/);
    await companion.locator('#qr-panel-orders details summary').click();
    await companion.locator('#qr-panel-orders details select').last().selectOption('3');
    await u.context().setOffline(true);
    await click(companion,'Chia sẻ với bàn');
    await see(companion.locator('details summary'),/3 người/);
    await u.context().setOffline(false);
    await u.locator('#qr-tab-orders').click();
    await see(u.locator('#qr-panel-orders details'),/25[., ]000/);
    // Repeat the reconnect from the other seat before reloading the persisted split.
    await companion.context().setOffline(true);
    await companion.locator('#qr-tab-menu').click();
    await companion.context().setOffline(false);
    await companion.locator('#qr-tab-orders').click();
    await see(companion.locator('#qr-panel-orders details'),/25[., ]000/);
    await companion.reload();
    await companion.locator('#qr-tab-orders').click();
    await see(companion.locator('#qr-panel-orders details'),/25[., ]000/);
    await u.locator('#qr-tab-menu').click();
    console.log('Second device, join approval, shared split and reload OK');

    step(c);
    await openVisit();
    await see(modal(c),/75[., ]000/);
    assert.ok(await btn(c,/Thu .*trả bàn/).isDisabled());
    await c.locator('#settlementMethod').selectOption('BANK');
    await c.locator('#amountReceived').fill('30000');
    step(u);
    await btn(u,'Gửi món').waitFor();
    await order();
    step(k);
    await k.locator('.kitchen-ticket').nth(1).waitFor();
    await companion.locator('#qr-panel-orders details[open]').waitFor({state:'hidden'});
    await companion.close();
    assert.equal(await k.locator('.kitchen-ticket').filter({hasText:'Phở bò'}).count(),2);
    const liveProfile=await u.context().newPage();
    await liveProfile.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    await go(liveProfile,'/profile');
    liveProfile.setDefaultTimeout(11000);
    await liveProfile.locator('tbody tr').filter({hasText:'Phở bò'}).nth(1).waitFor();
    for(let i=0;i<2;i++){
        await btn(k,'Bắt đầu nấu').first().click();
        await click(k,'Hoàn tất');
        await btn(k,'Hoàn tất').waitFor({state:'hidden'});
    }
    await see(k,'Chưa có đơn cần nấu');
    await liveProfile.locator('tbody tr').filter({hasText:'Hoàn tất'}).nth(1).waitFor();
    console.log('75 kitchen to live customer profile OK');
    step(u);
    await u.locator('#qr-tab-orders').click();
    await see(u.locator('#qr-panel-orders dd'),/150[., ]000/);
    step(c);
    await see(modal(c),/150[., ]000/);
    assert.equal(await c.locator('#amountReceived').inputValue(),'30000');
    assert.equal(await c.locator('#settlementMethod').inputValue(),'BANK');
    await c.locator('#amountReceived').fill('');
    await click(c,/Tạo QR payOS/);
    await modal(c).locator('img[alt="QR payOS"]').waitFor();
    assert.ok(await btn(c,/Thu .*trả bàn/).isDisabled());
    await click(c,'Kiểm tra giao dịch');
    await see(modal(c),'Chưa nhận được tiền.');
    await click(c,'Hủy mã payOS');
    await c.locator('#settlementMethod').waitFor();
    console.log('payOS simulated QR, pending check, manual lock and cancellation OK');
    await btn(c,/Thu .*trả bàn/).click({trial:true});
    await modal(c).locator('.btn-close').click();
    console.log('Live bill updated without reopening OK');
    step(u);
    await click(u,'Gọi nhân viên');
    step(c);
    await click(c,'Đã xử lý');
    step(u);
    await btn(u,'Gọi nhân viên').waitFor();
    await click(u,'Yêu cầu thanh toán');
    step(c);
    await see(c,/Bàn 66 · Yêu cầu thanh toán/);
    await click(c,'Đã xử lý');
    console.log('Service and payment requests OK');
    console.log('Additional order, cooking and completion OK');
    step(c);
    await openVisit();
    await see(modal(c),/150[., ]000/);
    await c.locator('#amountReceived').fill('30000');
    await c.locator('#payerNumber').selectOption('2');
    await c.locator('#amountReceived').fill('30000');
    await click(c,'Ghi nhận thu một phần');
    await click(c,'Xác nhận thu tiền');
    await see(modal(c),'Người 2');
    await see(liveProfile.locator('tbody'),'Đã thu một phần');
    await see(u.locator('#qr-panel-orders'),'Người 2');
    await see(modal(c),/120[., ]000/);
    step(u);
    await see(u.locator('#qr-panel-orders dd'),/120[., ]000/);
    step(c);
    await c.locator('#settlementMethod').selectOption('BANK');
    await c.locator('#amountReceived').fill('120000');
    await click(c,/Thu .*trả bàn/);
    await click(c,'Xác nhận thu tiền');
    await btn(c,'In hóa đơn').waitFor();
    await see(modal(c),'Hóa đơn đã chốt');
    await liveProfile.getByText('Hoàn tất · Đã thanh toán',{exact:true}).nth(1).waitFor();
    await liveProfile.close();
    console.log('75 cashier to live customer profile OK');
    assert.match(await modal(c).innerText(),/Còn phải thu\s*0/);
    await modal(c).locator('.btn-close').click();
    await btn(c,'Xem bàn').waitFor();
    await go(c,'/shifts');
    await see(c,/130[., ]000/);
    await see(c,/120[., ]000/);
    await shift('Chốt ca','130000');
    await see(c,'Bạn chưa mở ca');
    const history=c.locator('tbody tr').filter({hasText:'thungan66'}).first();
    await see(history.locator('td').nth(6),/^0/);
    console.log('Cash 30000, bank 120000, shift 130000, difference 0 OK');
    step(u);
    await see(u,/Lượt phục vụ đã kết thúc/);
    assert.equal(await btn(u,'Gửi món').count(),0);
    await go(u,'/profile');
    await see(u.locator('#membership'),/^15 điểm$/);
    await u.getByText('Hoàn tất · Đã thanh toán',{exact:true}).nth(1).waitFor();
    await see(u.getByRole('tab').filter({hasText:'Đơn hàng'}),/^2$/);
    step(a);
    await a.reload({waitUntil:'domcontentloaded'});
    await see(stock,/700/);
    await see(stock,/Tồn thấp/);
    await click(a,/Thông báo ·/);
    await see(a.locator('.offcanvas'),/Thịt bò/);
    const synced=a.waitForResponse(r=>r.url().endsWith('/notifications/read')&&r.status()===204);
    await click(a,'Đánh dấu đã đọc tất cả');
    await synced;
    const other=await browser.newPage();
    other.setDefaultTimeout(11000);
    await other.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    await go(other,'/login');
    await other.locator('.custom-input').first().fill(account.username);
    await other.locator('.custom-input[type=password]').fill(account.password);
    await other.locator('form button[type=submit]').last().click();
    await other.waitForURL(u=>u.pathname!='/login');
    await click(other,/Thông báo ·/);
    await see(other.locator('.offcanvas'),/Thịt bò/);
    await see(other.locator('.offcanvas'),'0 chưa đọc');
    await other.close();
    console.log('68: read state across two isolated admin sessions OK');
    await go(a,'/dashboard');
    await see(a.locator('.stat-value'),/150[., ]000/);
    console.log('15 points, 2 orders, 700 g, revenue 150000 OK');
}
main().catch(e=>{console.error(e.stack.replace(/[a-f0-9]{40,}/g,'***').slice(0,520));process.exitCode=1});
