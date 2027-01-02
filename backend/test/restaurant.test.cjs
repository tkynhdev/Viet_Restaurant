const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID, randomBytes } = require('node:crypto');
const { once } = require('node:events');
const path = require('node:path');
const { test } = require('node:test');
const { PrismaClient } = require('@prisma/client');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { sign, signedQuery } = require('../src/utils/vnpay');

const database = new URL(process.env.TEST_DATABASE_URL ?? 'mysql://localhost/missing').pathname.slice(1);
assert.match(database, /^(restaurant_ci|phase4_test_[a-f0-9]{32})$/, 'Set TEST_DATABASE_URL to a disposable test database.');
process.env.VNP_TMN_CODE = 'LOCALCI';
process.env.VNP_HASH_SECRET = randomBytes(32).toString('hex');

async function startApi(t, payos=false) {
    const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
    const secret = randomBytes(32).toString('hex');
    const marker = randomUUID().slice(0, 8);
    const password = 'LocalSmokeOnly123';
    const port = process.env.TEST_PORT || '5564';
    let child;
    async function boot(interrupt=false){
        child = spawn(process.execPath, ['--require', './test/fixtures/gemini.cjs', ...(payos?['--require','./test/fixtures/payos.cjs']:[]), ...(interrupt?['--require','./test/fixtures/interruptCheckout.cjs']:[]), 'src/app.js'], {
            cwd: path.join(__dirname, '..'),
            env: {
                ...process.env, JWT_SECRET: secret, PORT: port, DATABASE_URL: process.env.TEST_DATABASE_URL, NODE_ENV: 'test',
                RELEASE_SHA: 'abcd'.repeat(10),
                PAYOS_CLIENT_ID:payos?'local':'',PAYOS_API_KEY:payos?'local':'',PAYOS_CHECKSUM_KEY:payos?'local':'', GEMINI_CHAT_API_KEY: 'local-mock-key', GEMINI_FORECAST_API_KEY: '', GEMINI_API_KEY: '', PUBLIC_API_URL:'https://qa.example.invalid',
                VNP_URL: 'https://example.invalid/pay', VNP_RETURN_URL: 'http://localhost:5173/payment-result'
            },
            stdio: ['ignore', 'pipe', 'inherit']
        });

        await new Promise((resolve, reject) => {
            child.on('error', reject);
            child.once('exit', code => reject(new Error('Backend exited with ' + code)));
            child.stdout.on('data', bytes => { if (bytes.toString().includes('Socket.IO')) resolve(); });
        });
    }
    async function stop(){
        if(child && child.exitCode===null && child.signalCode===null){
            const stopped=once(child,'exit');
            child.kill('SIGKILL');
            await stopped;
        }
    }
    t.after(async()=>{await stop();await db.$disconnect();});
    await boot();
    async function restart(interrupt=false){await stop();await boot(interrupt);return child;}

    async function api(route, status, { method = 'GET', body, auth, visitToken } = {}) {
        const response = await fetch('http://127.0.0.1:' + port + '/api/' + route, {
            method, signal: AbortSignal.timeout(6000),
            headers: { 'content-type': 'application/json', ...(visitToken && { 'x-table-visit-token': visitToken }), ...(auth && { authorization: 'Bearer ' + auth }) },
            body: body && JSON.stringify(body)
        });
        const data = response.status === 204 ? null : await response.json();
        assert.equal(response.status, status, route + ': ' + JSON.stringify(data));
        return data;
    }

    return { api, db, port, marker, password, restart };
}

test('restaurant workflow with five roles and a walk-in guest', { timeout: 90000 }, async t => {
    const { api, db, port, marker, password } = await startApi(t);
    await t.test('77: expose only the baked revision without caching',async()=>{
        const response=await fetch('http://127.0.0.1:'+port+'/version.txt');
        assert.equal(response.headers.get('cache-control'),'no-store');
        assert.equal(await response.text(),'abcd'.repeat(10));
    });
    await t.test('74: public readiness is minimal and cannot be cached',async()=>{
        const response=await fetch('http://127.0.0.1:'+port+'/readyz');
        assert.equal(response.status,200);
        assert.equal(response.headers.get('cache-control'),'no-store');
        assert.deepEqual(await response.json(),{ready:true});
    });
    const passwordHash = await bcrypt.hash(password, 4);
    const roles = ['ADMIN', 'STAFF', 'CHEF', 'CASHIER', 'CUSTOMER'];
    const users = await Promise.all(roles.map(role => db.user.create({
        data: { role, username: marker + '-' + role, password: passwordHash }
    })));
    const auth = {};
    for (const account of users) {
        const session = await api('auth/login', 200, { method: 'POST', body: { username: account.username, password } });
        assert.equal(session.user.role, account.role);
        auth[account.role] = session.token;
    }

    const openCash = auth => api('shifts/open',200,{auth,method:'POST',body:{openingCash:0}});
    async function closeCash(){
        const {active}=await api('shifts',200,{auth:auth.CASHIER});
        await api('shifts/close',200,{auth:auth.CASHIER,method:'POST',body:{id:active.id,receiptCount:active.receiptCount,countedCash:active.expectedCash}});
    }
    await openCash(auth.ADMIN);
    await openCash(auth.CASHIER);
    await t.test('role boundaries, private API headers and request validation', async () => {
        for (const route of ['auth/staff','inventory','activity','backups','reports/forecast','reports/revenue']) {
            await api(route, 401);
            for (const role of roles.filter(r => r !== 'ADMIN')) await api(route,403,{auth:auth[role]});
        }
        for (const role of roles) {
            await api('orders', ['ADMIN','STAFF','CASHIER'].includes(role) ? 200 : 403, { auth:auth[role] });
        }
        const base='http://127.0.0.1:'+port+'/api/';
        const me=await fetch(base+'auth/me',{headers:{authorization:'Bearer '+auth.ADMIN}});
        assert.equal(me.status,200);
        assert.equal(me.headers.get('cache-control'),'no-store');
        assert.equal(me.headers.get('x-content-type-options'),'nosniff');
        assert.equal(me.headers.get('x-powered-by'),null);
        const malformed=await fetch(base+'orders',{method:'POST',headers:{authorization:'invalid'}});
        assert.equal(malformed.status,401);
        const bad=await fetch(base+'ai/chat',{method:'POST',headers:{'content-type':'application/json'},body:'{'});
        assert.equal(bad.status,400);
        assert.deepEqual(Object.keys(await bad.json()),['message']);
    });
    await t.test('overdue requests remain visible but cannot be confirmed',async()=>{
        const old=await db.reservation.create({data:{name:marker,phone:'0900000000',people:2,date:new Date(Date.now()-60000),status:'PENDING'}});
        const response=await api('reservations?filter=overdue&page=1',200,{auth:auth.STAFF});
        assert.ok(response.list.some(row=>row.id===old.id));
        await api('reservations/'+old.id,409,{method:'PUT',auth:auth.ADMIN,body:{status:'CONFIRMED'}});
        assert.equal((await db.reservation.findUniqueOrThrow({where:{id:old.id}})).status,'PENDING');
        await api('reservations/'+old.id,200,{method:'PUT',auth:auth.ADMIN,body:{status:'REJECTED'}});
    });

    await t.test('Culinary chat hours and booking boundaries', async () => {
        const {parseChatBooking}=require('../src/utils/chatBooking');
        const reply=await api('ai/chat',200,{method:'POST',body:{sessionId:randomUUID(),message:'Nhà hàng mở cửa mấy giờ?'}});
        assert.match(reply.reply,/11:30–14:00 và 17:00–22:30/);
        for (const time of ['11:29','11:30','13:59','14:00','16:59','17:00','22:29','22:30']) {
            const booking={name:'Khách thử',phone:'0900000000',people:2,date:'2099-01-01T'+time+':00+07:00'};
            assert.equal(Boolean(parseChatBooking(JSON.stringify({action:'BOOK_TABLE',booking})).booking),
                ['11:30','13:59','17:00','22:29'].includes(time),time);
        }
    });

    await t.test('authentication validation and session revocation',async()=>{
        const user=marker+'-new';
        await api('auth/register',400,{method:'POST',body:{username:user,password:'1'}});
        assert.equal(await db.user.count({where:{username:user}}),0);
        await api('auth/register',201,{method:'POST',body:{username:user,password}});
        const login=await api('auth/login',200,{method:'POST',body:{username:user,password}});
        await api('auth/change-password',400,{method:'POST',auth:login.token,body:{oldPassword:password,newPassword:'1'}});
        await api('auth/me',200,{auth:login.token});
        const nextPassword='NewLocalSmokeOnly456!';
        await api('auth/change-password',200,{method:'POST',auth:login.token,body:{oldPassword:password,newPassword:nextPassword}});
        await api('auth/me',403,{auth:login.token});
        await api('auth/login',400,{method:'POST',body:{username:user,password}});
        const next=await api('auth/login',200,{method:'POST',body:{username:user,password:nextPassword}});
        await api('auth/me',200,{auth:next.token});
    });

    const menu = await db.menu.create({ data: { name: 'Phở bò CI ' + marker, price: 35005, category: 'DoAn' } });
    const cartItems = [{ id: menu.id, quantity: 1 }];
    await db.menu.update({where:{id:menu.id},data:{image:'/uploads/qa-image.jpg'}});
    assert.equal((await api('menu',200)).find(row=>row.id===menu.id).imageUrl,'https://qa.example.invalid/uploads/qa-image.jpg');
    const table = await api('tables', 201, { method: 'POST', auth: auth.ADMIN, body: { name: 'Bàn ' + marker, capacity: 4 } });

    await t.test('draft comes from AI, explicit confirmation is idempotent', async () => {
        const sessionId = randomUUID();
        const incomplete = await api('ai/chat', 200, { method:'POST', body: { sessionId, message: 'Thiếu số điện thoại' } });
        assert.equal(incomplete.booking, undefined);
        const draft = await api('ai/chat', 200, { method:'POST', body: { sessionId, message: 'Xem đề xuất đặt bàn' } });
        assert.ok(draft.booking);
        assert.equal(await db.reservation.count({ where: { phone: draft.booking.phone, date: new Date(draft.booking.date) } }), 0);
        const body = { ...draft.booking, requestId: randomUUID() };
        const created = await api('reservations', 201, { method:'POST', body, auth:auth.CUSTOMER });
        const replay = await api('reservations', 200, { method:'POST', body, auth:auth.CUSTOMER });
        assert.equal(replay.data.id, created.data.id);
        assert.equal(replay.data.status, 'PENDING');
        await api('reservations', 409, { method:'POST', body:{ ...body, people: 5 }, auth:auth.CUSTOMER });
        await api('reservations', 400, { method:'POST', body:{ ...body, requestId: randomUUID(), date: '2001-01-01T18:00:00+07:00' } });
        const own = await api('reservations/mine', 200, { auth:auth.CUSTOMER });
        assert.ok(own.some(row => row.id === created.data.id));
        const bookings = await api('reservations', 200, { auth:auth.STAFF });
        assert.ok(bookings.some(row => row.id === created.data.id));
        await api('reservations', 403, { auth:auth.CHEF });
    });

    await t.test('reservation changes preserve linked orders and payments', async () => {
        const bookingInfo = { name: 'Khách ' + marker, phone: '0900000000', date: '2099-01-01T12:00:00Z', people: 2 };
        const create = () => api('orders', 201, {
            method: 'POST', body: { cartItems, bookingInfo }, auth: auth.CUSTOMER
        });
        const updateBooking = (order, status, expected) => api('reservations/' + order.reservationId, expected, {
            method: 'PUT', body: { status }, auth: auth.ADMIN
        });
        const updateOrder = (order, body) => api('orders/' + order.id, 200, { method: 'PUT', body, auth: auth.ADMIN });
        const linkedOrder = await create();
        await updateBooking(linkedOrder, 'UNKNOWN', 400);
        await updateBooking(linkedOrder, 'CONFIRMED', 200);
        assert.equal((await db.order.findUniqueOrThrow({ where: { id: linkedOrder.id } })).orderStatus, 'PENDING');
        await updateBooking(linkedOrder, 'COMPLETED', 409);
        await api('orders/'+linkedOrder.id,403,{method:'PUT',auth:auth.STAFF,body:{paymentStatus:'PAID'}});
        await updateOrder(linkedOrder, { orderStatus: 'CONFIRMED' });
        const approved = await db.order.findUniqueOrThrow({where:{id:linkedOrder.id}});
        assert.equal(approved.orderStatus, 'CONFIRMED');
        assert.equal(approved.paymentStatus, 'UNPAID');
        assert.equal(approved.cookingStartedAt, null);
        await updateOrder(linkedOrder, { orderStatus: 'COOKING', paymentStatus: 'PAID' });
        await updateBooking(linkedOrder, 'REJECTED', 409);
        assert.equal((await db.order.findUniqueOrThrow({ where: { id: linkedOrder.id } })).paymentStatus, 'PAID');
        assert.equal((await db.reservation.findUniqueOrThrow({ where: { id: linkedOrder.reservationId } })).status, 'CONFIRMED');
        await updateOrder(linkedOrder, { orderStatus: 'COMPLETED' });
        await updateBooking(linkedOrder, 'COMPLETED', 200);
        await updateOrder(linkedOrder, { orderStatus: 'COMPLETED' });
        assert.equal((await db.reservation.findUniqueOrThrow({ where: { id: linkedOrder.reservationId } })).status, 'COMPLETED');

        const unpaidOrder = await create();
        await updateBooking(unpaidOrder, 'REJECTED', 200);
        const canceled = await db.order.findUniqueOrThrow({ where: { id: unpaidOrder.id } });
        assert.equal(canceled.orderStatus, 'FAILED');
        assert.equal(canceled.paymentStatus, 'FAILED');
    });

    await t.test('76: two opening requests, rejection, capacity, expiry and simultaneous approvals',async()=>{
        const target=await db.table.create({data:{name:'Open76-'+marker,capacity:4}});
        const path='tables/'+target.id;
        const {code}=await api(path+'/qr-code',200,{auth:auth.STAFF});
        const url=path+'/qr/'+code+'/opening';
        const body={cartItems,expectedTotal:menu.price,guestCount:2};
        const send=(visitToken,status=202,overrides={})=>api(url,status,{method:'POST',visitToken,body:{...body,...overrides}});
        const decide=(id,approve,actor=auth.STAFF,status=200)=>api(path+'/visit/qr-approvals/'+id,status,{auth:actor,method:'PATCH',body:{approve}});
        await send(randomUUID(),400,{guestCount:5});
        await send(randomUUID(),409,{expectedTotal:1});
        const rejected=randomUUID(),r=await send(rejected);
        await decide(r.id,true,auth.CUSTOMER,403);
        await decide(r.id,false);
        assert.equal((await api(url,200,{visitToken:rejected})).status,'REJECTED');
        const expired=await send(randomUUID());
        await db.tableGuestApproval.update({where:{id:expired.id},data:{openingUntil:new Date(0)}});
        await decide(expired.id,true,auth.ADMIN,409);
        const a=randomUUID(),b=randomUUID();
        const [one,two]=await Promise.all([send(a),send(b)]);
        assert.equal((await send(a)).id,one.id);
        assert.equal(await db.tableVisit.count({where:{tableId:target.id}}),0);
        assert.equal(await db.order.count({where:{tableId:target.id}}),0);
        const queue=await api('tables/qr-approvals',200,{auth:auth.STAFF});
        assert.equal(queue.filter(x=>x.visit.table.id===target.id && x.opening).length,2);
        await api(url,404,{visitToken:randomUUID()});
        await db.menu.update({where:{id:menu.id},data:{price:menu.price+1}});
        await decide(one.id,true,auth.STAFF,409);
        assert.equal(await db.tableVisit.count({where:{tableId:target.id}}),0);
        await db.menu.update({where:{id:menu.id},data:{price:menu.price}});
        await Promise.all([decide(one.id,true),decide(two.id,true,auth.CASHIER),decide(one.id,true,auth.ADMIN)]);
        const [x,y]=await Promise.all([a,b].map(visitToken=>api(url,200,{visitToken})));
        assert.equal(x.status,'APPROVED');
        assert.equal(x.visitId,y.visitId);
        assert.notEqual(x.token,y.token);
        assert.equal(await db.tableVisit.count({where:{tableId:target.id}}),1);
        assert.equal(await db.order.count({where:{tableId:target.id}}),2);
        await send(randomUUID(),409);
        const snapshot=await api(path+'/qr/'+code+'/visits/'+x.visitId+'/orders',200,{visitToken:x.token});
        assert.equal(snapshot.orders.length,2);
        for(const item of snapshot.orders)await api('orders/'+item.id,200,{auth:auth.ADMIN,method:'PUT',body:{orderStatus:'FAILED',paymentStatus:'FAILED'}});
    });

    await t.test('cashier opens visit, guest uses QR and kitchen receives both orders', async () => {
        const pos = { expectedVisitId:null, items:cartItems, tableId:table.id, paymentMethod:'CASH', isPaid:false, requestId:randomUUID() };
        await api('orders/pos', 403, { method:'POST', body:pos, auth:auth.CHEF });
        const first = await api('orders/pos', 201, { method:'POST', body:pos, auth:auth.CASHIER });
        const { code } = await api('tables/'+table.id+'/qr-code', 200, { auth:auth.CASHIER });
        const route = 'tables/'+table.id+'/qr/'+code;
        const { visitId } = await api(route, 200);
        assert.ok(visitId);
        const body = { visitId, requestId:randomUUID(), cartItems:[{ ...cartItems[0], note:'Ít cay', choices:{ allergy:'Đậu' } }] };
        const ordersRoute = route+'/visits/'+visitId+'/orders';
        await api(route, 403, { method:'POST', body });
        await api(ordersRoute, 403);
        const join = () => api(route+'/join', 200, { method:'POST', body:{ visitId } });
        const [phoneA, phoneB] = await Promise.all([join(), join()]);
        await api(route, 400, { method:'POST', visitToken:phoneA.token,
            body:{ ...body, cartItems:[{ ...cartItems[0], note:'a'.repeat(161) }] } });
        assert.notEqual(phoneA.token, phoneB.token);
        assert.deepEqual((await api(ordersRoute, 200, { visitToken:phoneB.token })).orders, []);
        const qrIngredient = await db.ingredient.create({ data:{
            name:'QR '+marker, unit:'g', stock:1000, unitCost:5, minimum:0
        } });
        const qrStock = async () => (await db.ingredient.findUniqueOrThrow({where:{id:qrIngredient.id}})).stock;
        const recipePath = 'inventory/recipes/'+menu.id;
        const putRecipe = body => api(recipePath,200,{method:'PUT',auth:auth.ADMIN,body});
        await putRecipe(['base','large','egg'].map((variant,i)=>({
            ingredientId:qrIngredient.id, amount:[100,20,10][i], variant
        })));
        assert.equal((await api(route,409,{method:'POST',visitToken:phoneA.token,
            body:{...body,requestId:randomUUID(),expectedTotal:1}})).code,'QR_PRICE_CHANGED');
        const waiting = await api(route, 202, { method:'POST', body, visitToken:phoneA.token });
        assert.equal(waiting.approval, 'PENDING');
        const preview=await api(ordersRoute,200,{visitToken:phoneA.token});
        assert.equal(preview.approval.items[0].note,'DỊ ỨNG: Đậu · Ít cay');
        assert.equal(preview.approval.items[0].name,menu.name);
        assert.equal(preview.approval.totalPrice,menu.price*cartItems[0].quantity);
        assert.equal(preview.bill.due,0);
        assert.deepEqual(preview.orders,[]);
        assert.equal((await api(ordersRoute,200,{visitToken:phoneB.token})).approval,null);
        assert.equal(await qrStock(),1000);
        await api(route, 202, { method:'POST', body, visitToken:phoneA.token });
        await api(route, 409, { method:'POST', body, visitToken:phoneB.token });
        await api(route, 409, { method:'POST', body:{ ...body, requestId:randomUUID() }, visitToken:phoneA.token });
        await api('tables/qr-approvals', 403, { auth:auth.CUSTOMER });
        const queue = await api('tables/qr-approvals', 200, { auth:auth.CASHIER });
        assert.equal(queue.length, 1);
        assert.equal(queue[0].items[0].note, 'DỊ ỨNG: Đậu · Ít cay');
        const approvalRoute = 'tables/'+table.id+'/visit/qr-approvals/'+queue[0].id;
        const review = { method:'PATCH', body:{ approve:true }, auth:auth.CASHIER };
        await api(approvalRoute, 403, { ...review, auth:auth.CHEF });
        assert.ok((await api('orders/kitchen',200,{ auth:auth.CHEF })).every(row => row.id === first.id || row.table?.name !== table.name));
        const resolutions = await Promise.all([api(approvalRoute, 200, review), api(approvalRoute, 200, review)]);
        const second = { id: resolutions[0].orderId, totalPrice: queue[0].totalPrice };
        assert.equal(resolutions[1].orderId, second.id);
        assert.equal((await db.order.findUniqueOrThrow({where:{id:second.id}})).userId,null);
        assert.equal(await qrStock(),900);
        assert.equal((await api(route, 200, { method:'POST', body, visitToken:phoneA.token })).id, second.id);
        const shared = await api(ordersRoute, 200, { visitToken:phoneA.token });
        assert.ok(shared.orders.find(o=>o.id===second.id).waitMinutes > 0);
        assert.deepEqual(shared.orders.map(order => order.id), [first.id, second.id]);
        assert.deepEqual((await api(ordersRoute, 200, { visitToken:phoneB.token })).orders, []);
        await api(route, 202, { method:'POST', body:{ ...body, requestId:randomUUID() }, visitToken:phoneB.token });
        const [decline] = await api('tables/qr-approvals', 200, { auth:auth.CASHIER });
        await api('tables/'+table.id+'/visit/qr-approvals/'+decline.id, 200, { ...review, body:{ approve:false } });
        assert.equal((await api(ordersRoute, 200, { visitToken:phoneB.token })).approval.status, 'REJECTED');
        const customized = choices => ({ ...body, requestId:randomUUID(),
            cartItems:[{ id:menu.id, price:1, quantity:2, note:'Ít cay', choices }] });
        for (const invalid of [{ topping:'pearls' }, { price:1 }, { allergy:'a'.repeat(61) }, { large:'false' }]) {
            await api(route, 400, { method:'POST', body:customized(invalid), visitToken:phoneA.token });
        }
        const followup = customized({ large:true, topping:'egg', allergy:'Lạc' });
        assert.equal((await api(route,409,{method:'POST',visitToken:phoneA.token,
            body:{...followup,requestId:randomUUID(),expectedTotal:1}})).code,'QR_PRICE_CHANGED');
        const third = await api(route, 201, { method:'POST', body:followup, visitToken:phoneA.token });
        assert.equal(third.approval, 'APPROVED');
        const customOrder = await db.order.findUniqueOrThrow({ where:{ id:third.id }, include:{ items:true } });
        assert.equal(customOrder.totalPrice, (menu.price+17000)*2);
        assert.equal(customOrder.items[0].note, 'DỊ ỨNG: Lạc · Size L · Trứng · Ít cay');
        await api(route, 409, { method:'POST', body:{ ...customized({ large:true }), requestId:followup.requestId }, visitToken:phoneA.token });
        assert.equal((await api(route, 200, { method:'POST', body:followup, visitToken:phoneA.token })).id, third.id);
        assert.equal(await qrStock(),640);
        await putRecipe([{ingredientId:qrIngredient.id,amount:100,variant:'base'}]);
        const restrictedMenu=await api(route,200);
        const restricted=restrictedMenu.menu.find(row=>row.id===menu.id);
        assert.equal(restricted.options.large,0);assert.equal(restricted.options.toppings.length,0);
        await api(route,400,{method:'POST',body:customized({large:true}),visitToken:phoneA.token});
        await putRecipe([]);
        await api('orders/'+third.id, 200, {
            method:'PUT', body:{ orderStatus:'FAILED' }, auth:auth.CASHIER
        });
        assert.equal(await qrStock(),900);
        const serviceRoute = route+'/visits/'+visitId+'/requests';
        const queueRoute = 'tables/service-requests';
        const requestService = (kind, status, visitToken) => api(serviceRoute, status, {
            method:'POST', body:{ kind }, visitToken
        });
        await requestService('SERVICE', 403);
        const request = await requestService('SERVICE', 201, phoneA.token);
        await requestService('SERVICE', 403, phoneB.token);
        assert.equal((await requestService('SERVICE', 200, phoneA.token)).id, request.id);
        const queued = await api(queueRoute, 200, { auth:auth.CASHIER });
        assert.equal(queued.find(row => row.id === request.id).visit.table.id, table.id);
        await api(queueRoute, 403, { auth:auth.CUSTOMER });
        const resolution = 'tables/'+table.id+'/visit/requests/'+request.id;
        await api(resolution, 403, { method:'PATCH', body:{}, auth:auth.CUSTOMER });
        await api(resolution, 200, { method:'PATCH', body:{}, auth:auth.STAFF });
        await requestService('SERVICE', 429, phoneA.token);
        await requestService('PAYMENT', 201, phoneA.token);
        const kitchen = await api('orders/kitchen', 200, { auth: auth.CHEF });
        await api('orders/kitchen', 403, { auth: auth.CASHIER });
        assert.equal(kitchen.find(order => order.id === first.id).isAdditional, false);
        const added = kitchen.find(order => order.id === second.id);
        assert.equal(added.isAdditional, true);
        assert.equal(added.items[0].note, 'DỊ ỨNG: Đậu · Ít cay');
        assert.ok(kitchen.some(order => order.id === first.id && order.table.name === table.name));
        assert.ok(kitchen.some(order => order.id === second.id && order.table.name === table.name));
        await api('tables/'+table.id+'/visit/checkout', 409, {
            method:'POST', auth:auth.CASHIER, body:{ visitId, orderIds:[first.id], expectedDue:first.totalPrice, paymentMethod:'BANK' }
        });
        await api('orders/'+first.id, 409, {method:'PUT',auth:auth.CASHIER,body:{paymentStatus:'PAID'}});
        await api('orders/'+first.id, 200, {method:'PUT',auth:auth.CASHIER,body:{orderStatus:'CONFIRMED'}});
        // Simulate a legacy prepaid order alongside the unpaid QR order.
        await db.order.update({where:{id:first.id},data:{paymentStatus:'PAID'}});
        await api('tables/'+table.id+'/visit/checkout', 409, {
            method:'POST', auth:auth.CASHIER, body:{ visitId, orderIds:[first.id, second.id, third.id], expectedDue:first.totalPrice+second.totalPrice, paymentMethod:'BANK' }
        });
        const beforeClose = await api(ordersRoute, 200, { visitToken:phoneA.token });
        assert.deepEqual(beforeClose.bill, { total:first.totalPrice+second.totalPrice, paid:first.totalPrice, due:second.totalPrice });
        assert.deepEqual(beforeClose.pendingRequests, ['PAYMENT']);
        assert.equal(beforeClose.orders[0].orderStatus, 'CONFIRMED');
        const finish = (order, orderStatus) => api('orders/'+order.id, 200, {
            method:'PUT', auth:auth.CHEF, body:{ orderStatus }
        });
        const tryClose = () => api('tables/'+table.id+'/visit/checkout', 409, {
            method:'POST', auth:auth.CASHIER, body:{ visitId, orderIds:[first.id, second.id, third.id], expectedDue:second.totalPrice, paymentMethod:'BANK' }
        });
        await tryClose();
        await finish(first, 'COOKING');
        await finish(second, 'COOKING');
        await tryClose();
        await finish(first, 'COMPLETED');
        await finish(second, 'COMPLETED');
        const timing = await db.order.findUniqueOrThrow({where:{id:second.id}});
        assert.ok(timing.cookingStartedAt && timing.cookingFinishedAt >= timing.cookingStartedAt);
        const ready = await api(ordersRoute,200,{visitToken:phoneA.token});
        assert.equal(ready.orders.find(o=>o.id===second.id).waitMinutes,undefined);
        await api(route, 202, { method:'POST', body:{ ...body, requestId:randomUUID() }, visitToken:phoneB.token });
        await tryClose();
        assert.equal(await db.payment.count({ where:{ orderId:second.id } }), 0);
        const spare = await db.table.create({ data:{ name:marker+'spare', capacity:4 } });
        await api('tables/'+table.id+'/visit/transfer', 409, { method:'POST', auth:auth.CASHIER,
            body:{ visitId, targetId:spare.id, targetVisitId:null } });
        assert.equal(await db.tableVisit.count({ where:{ tableId:spare.id } }), 0);
        const [pending] = await api('tables/qr-approvals', 200, { auth:auth.CASHIER });
        await api('tables/'+table.id+'/visit/qr-approvals/'+pending.id, 200, { ...review, body:{ approve:false } });
        const closed = await api('tables/'+table.id+'/visit/checkout', 200, {
            method:'POST', auth:auth.CASHIER, body:{ visitId, orderIds:[first.id, second.id, third.id], expectedDue:second.totalPrice, paymentMethod:'BANK' }
        });
        assert.equal(closed.table.status, 'EMPTY');
        await api(ordersRoute, 403, { visitToken:phoneB.token });
        await requestService('PAYMENT', 409, phoneB.token);
        assert.ok((await api(queueRoute, 200, { auth:auth.STAFF })).every(row => row.visit.table.id !== table.id));
        await api(route, 409, { method:'POST', body, visitToken:phoneA.token });
        const receipt = await api('tables/'+table.id+'/history/'+visitId, 200, { auth:auth.CASHIER });
        assert.ok(receipt.orders.filter(order => order.orderStatus !== 'FAILED').every(order => order.paymentStatus === 'PAID'));
        assert.equal(receipt.orders.find(order => order.id === first.id).paymentMethod, 'CASH');
        assert.equal(receipt.orders.find(order => order.id === second.id).paymentMethod, 'BANK');
    });

    await t.test('table schedule enforces capacity, overlap, adjacent slots and repeat arrival', async () => {
        const make = (minutes, people) => db.reservation.create({ data: { name:marker, phone:'0900000001', people,
            date:new Date(start + minutes * 60000), status:'CONFIRMED' } });
        const start = Date.now() + 60000;
        const [a, b, c, large] = await Promise.all([make(0, 3), make(30, 2), make(90, 2), make(0, 8)]);
        const act = (row, action, status) => api('reservations/'+row.id+'/'+action, status, {
            method:'PUT', auth:auth.CASHIER, body:{ tableId:table.id, minutes:90 }
        });
        await act(c, 'arrival', 409);
        await act(a, 'schedule', 200);
        await api('tables/'+table.id, 409, { method:'PUT', auth:auth.CASHIER, body:{ status:'OCCUPIED' } });
        await api('orders/pos', 409, { method:'POST', auth:auth.CASHIER, body:{
            expectedVisitId:null, items:cartItems, tableId:table.id, paymentMethod:'CASH', isPaid:false, requestId:randomUUID()
        } });
        await act(b, 'schedule', 409);
        await act(large, 'schedule', 409);
        await act(c, 'schedule', 200);
        const competing = await Promise.all([make(300, 2), make(320, 3)]);
        const responses = await Promise.all(competing.map(row => fetch('http://127.0.0.1:'+port+'/api/reservations/'+row.id+'/schedule', {
            method:'PUT', headers:{ 'content-type':'application/json', authorization:'Bearer '+auth.CASHIER },
            body:JSON.stringify({ tableId:table.id, minutes:90 })
        })));
        assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
        const seated = await act(a, 'arrival', 200);
        assert.equal((await act(a, 'arrival', 200)).seatedVisitId, seated.seatedVisitId);
        const history = await api('tables/'+table.id+'/history', 200, { auth:auth.STAFF });
        assert.ok(history.length);
        const receipt = await api('tables/'+table.id+'/history/'+history[0].id, 200, { auth:auth.STAFF });
        assert.notEqual(receipt.visitId, seated.seatedVisitId);
        const page = await api('orders?page=1&filter=all', 200, { auth:auth.CASHIER });
        assert.ok(page.total >= 2 && page.orders.length <= 20);
        const bookings = await api('reservations?page=1&filter=all', 200, { auth:auth.CASHIER });
        assert.ok(bookings.total >= 4);
    });

    await closeCash();
    await t.test('partial receipts survive transfer and merge, retries cannot double charge', async () => {
        const authOptions = { auth:auth.CASHIER };
        const shift = await api('shifts/open',200,{...authOptions,method:'POST',body:{openingCash:50000}});
        const makeTable = suffix => db.table.create({ data:{ name:marker+suffix, capacity:6 } });
        const [a, b, c] = await Promise.all(['a','b','c'].map(makeTable));
        const pos = tableId => api('orders/pos', 201, { ...authOptions, method:'POST', body:{
            expectedVisitId:null, items:cartItems, tableId, paymentMethod:'CASH', isPaid:false, requestId:randomUUID()
        } });
        const revenue = () => api('reports/revenue?from=2000-01-01&to=2099-12-31', 200, { auth:auth.ADMIN });
        const before = await revenue();
        const first = await pos(a.id);
        const second = await pos(c.id);
        const path = table => 'tables/'+table.id+'/visit';
        const get = table => api(path(table), 200, authOptions);
        const post = (table, action, body, status=200) => api(path(table)+'/'+action, status, { ...authOptions, method:'POST', body });
        const { visitId } = await get(a);
        const body = { visitId, orderIds:[first.id], expectedDue:first.totalPrice, payer:1, amount:10000, paymentMethod:'CASH' };
        assert.equal((await post(a, 'checkout', body)).closed, false);
        await post(a, 'checkout', body, 409);
        const floor = await api('tables/floor', 200, authOptions);
        const current = floor.find(row => row.id === a.id);
        assert.ok(current.openedAt);
        assert.equal(current.due, first.totalPrice - 10000);
        await api('tables/floor', 403, { auth:auth.STAFF });
        const partial = await api('orders/'+first.id, 200, authOptions);
        assert.equal(partial.payments.filter(row => row.status === 'TABLE_RECEIPT').reduce((sum,row) => sum + row.amount, 0), 10000);
        const shiftSummary = await api('shifts',200,authOptions);
        assert.equal(shiftSummary.active.expectedCash,60000);
        await api('shifts/close',200,{...authOptions,method:'POST',body:{id:shift.id,receiptCount:1,countedCash:60000}});
        await openCash(auth.CASHIER);
        const interim = await revenue();
        assert.equal(interim.totalRevenue - before.totalRevenue, 10000);
        assert.equal(interim.totalOrders, before.totalOrders);
        await api('orders/'+first.id, 409, { ...authOptions, method:'PUT', body:{ paymentStatus:'PAID' } });
        await post(a, 'transfer', { visitId, targetId:b.id, targetVisitId:null });
        const moved = await get(b);
        const target = await get(c);
        const { code } = await api('tables/'+c.id+'/qr-code', 200, authOptions);
        const qr = 'tables/'+c.id+'/qr/'+code;
        const guest = await api(qr+'/join', 200, { method:'POST', body:{ visitId:target.visitId } });
        await api(qr, 202, { method:'POST', visitToken:guest.token,
            body:{ visitId:target.visitId, requestId:randomUUID(), cartItems } });
        await post(b, 'transfer', { visitId:moved.visitId, targetId:c.id, targetVisitId:target.visitId }, 409);
        assert.equal((await get(b)).visitId, moved.visitId);
        assert.equal((await get(c)).orders.length, 1);
        const [pending] = await api('tables/qr-approvals', 200, authOptions);
        await api(path(c)+'/qr-approvals/'+pending.id, 200, { ...authOptions, method:'PATCH', body:{ approve:false } });
        await post(b, 'transfer', { visitId:moved.visitId, targetId:c.id, targetVisitId:target.visitId });
        const merged = await get(c);
        assert.equal(merged.orders.length, 2);
        assert.deepEqual(merged.payerTotals, {2:10000});
        for (const order of merged.orders) {
            for (const orderStatus of ['COOKING', 'COMPLETED']) {
                await api('orders/'+order.id, 200, { method:'PUT', auth:auth.CHEF, body:{ orderStatus } });
            }
        }
        const closed = await post(c, 'checkout', { visitId:target.visitId, orderIds:merged.orders.map(row=>row.id),
            expectedDue:first.totalPrice+second.totalPrice-10000, paymentMethod:'BANK' });
        const invoices = await Promise.all([first, second].map(row => api('orders/'+row.id, 200, authOptions)));
        const after = await revenue();
        const total = invoices.reduce((sum, row) => sum + row.totalPrice, 0);
        assert.equal(after.totalRevenue - before.totalRevenue, total);
        assert.equal(after.totalOrders - before.totalOrders, 2);
        for (const invoice of invoices) {
            assert.equal(invoice.paymentStatus, 'PAID');
            assert.equal(invoice.items.reduce((sum, item) => sum + item.price * item.quantity, 0) - invoice.discount, invoice.totalPrice);
            assert.equal(invoice.payments.filter(row => row.status === 'TABLE_RECEIPT').reduce((sum,row) => sum + row.amount, 0), invoice.totalPrice);
        }
        assert.equal(closed.orders[0].paymentMethod, 'MIXED');
        assert.equal(closed.orders[0].payments.reduce((sum, row)=>sum+row.amount,0),first.totalPrice);
    });

    await t.test('voucher amount matches one VNPAY payment and review summary', async () => {
        const voucher = await api('vouchers', 201, { method:'POST', auth:auth.ADMIN, body: {
            code:marker, discountType:'PERCENT', discountValue:10, minOrderValue:0, usageLimit:1,
            expiryDate:new Date(Date.now()+600000).toISOString(), isActive:true, isPublic:true
        }});
        const privateOffer = await api('vouchers', 201, { method:'POST', auth:auth.ADMIN, body: {
            code:marker+'-PRIVATE', discountType:'FIXED', discountValue:1000, minOrderValue:0, usageLimit:null,
            expiryDate:new Date(Date.now()+600000).toISOString(), isActive:true
        }});
        const canceled = await api('orders', 201, { method:'POST', auth:auth.CUSTOMER, body:{
            cartItems, voucherCode:voucher.code, bookingInfo:{ name:marker, phone:'0900000000', date:'2099-01-01T12:00:00Z', people:2 }
        } });
        const booking = 'reservations/'+canceled.reservationId;
        const setStatus = (status, expected=200) => api(booking, expected, { auth:auth.ADMIN, method:'PUT', body:{ status } });
        await setStatus('CONFIRMED');
        await setStatus('NO_SHOW', 409);
        await db.reservation.update({ where:{ id:canceled.reservationId }, data:{ date:new Date(Date.now()-1800000) } });
        await setStatus('NO_SHOW');
        await setStatus('NO_SHOW');
        assert.equal((await db.voucher.findUnique({ where:{code:voucher.code} })).usedCount, 0);
        const publicOffers = await api('vouchers/public', 200);
        assert.ok(publicOffers.some(offer => offer.code === voucher.code));
        assert.ok(!publicOffers.some(offer => offer.code === privateOffer.code));
        const order = await api('orders', 201, { method:'POST', auth:auth.CUSTOMER, body:{
            voucherCode:voucher.code, paymentMethod:'VNPAY', cartItems,
            bookingInfo:{ name:marker, phone:'0900000000', date:'2099-01-01T12:00:00Z', people:2 }
        } });
        await api('orders/'+order.id+'/assign-table',409,{method:'PUT',auth:auth.ADMIN,body:{tableId:table.id}});
        await api('orders/'+order.id,409,{method:'PUT',auth:auth.ADMIN,body:{orderStatus:'CONFIRMED'}});
        assert.equal((await db.reservation.findUniqueOrThrow({where:{id:order.reservationId}})).status,'PENDING');
        assert.equal(order.totalPrice,31505);
        assert.ok(!(await api('vouchers/public', 200)).some(offer => offer.code === voucher.code));
        const payment = await api('payment/create_payment_url', 200, { method:'POST', body:{ orderId:order.id }, auth:auth.CUSTOMER });
        const amount = new URL(payment.paymentUrl).searchParams.get('vnp_Amount');
        assert.equal(amount, '3150500');
        const query = signedQuery({
            vnp_TmnCode:process.env.VNP_TMN_CODE, vnp_TxnRef:order.id, vnp_Amount:amount,
            vnp_ResponseCode:'00', vnp_TransactionStatus:'00', vnp_TransactionNo:String(100000 + order.id)
        });
        const params = '?' + query + '&vnp_SecureHash=' + sign(query);
        const notify = async (sum, code) => {
            const q = signedQuery({vnp_TmnCode:process.env.VNP_TMN_CODE, vnp_TxnRef:order.id, vnp_Amount:sum,
                vnp_ResponseCode:code, vnp_TransactionStatus:'02', vnp_TransactionNo:'0'});
            return (await api('payment/vnpay_ipn?'+q+'&vnp_SecureHash='+sign(q),200)).RspCode;
        };
        assert.equal((await api('payment/vnpay_return'+params,200)).status,'pending');
        assert.equal(await notify('100','24'),'04');
        assert.equal(await notify(amount,'24'),'00');
        assert.equal(await notify(amount,'24'),'02');
        assert.equal((await db.order.findUnique({where:{id:order.id}})).paymentStatus,'FAILED');
        assert.equal(await db.payment.count({where:{orderId:order.id}}),0);
        assert.equal((await api('payment/vnpay_ipn'+params,200)).RspCode,'00');
        assert.equal((await api('payment/vnpay_ipn'+params,200)).RspCode,'02');
        assert.equal((await db.reservation.findUniqueOrThrow({where:{id:order.reservationId}})).status,'CONFIRMED');
        assert.equal(await notify(amount,'24'),'02');
        assert.equal((await db.order.findUnique({where:{id:order.id}})).paymentStatus,'PAID');
        assert.equal(await db.payment.count({ where: { orderId: order.id } }),1);
        await api('orders/'+order.id,200,{ method:'PUT', auth:auth.ADMIN, body:{ orderStatus:'COMPLETED' } });
        await api('reviews/'+menu.id,200,{ method:'PUT', auth:auth.CUSTOMER, body:{ rating:5 } });
        const menus = await api('menu',200);
        assert.equal(menus.find(item=>item.id===menu.id).ratingAverage,5);
    });

    await t.test('checkout retries preserve the order and reject past bookings', async () => {
        const requestId = randomUUID();
        const body = { requestId, cartItems, paymentMethod: 'CASH' };
        const options = { method: 'POST', body, auth: auth.CUSTOMER };
        const first = await api('orders', 201, options);
        const retry = await api('orders', 200, options);
        assert.equal(retry.id, first.id);
        assert.equal(await db.order.count({ where: { checkoutRequestId: requestId } }), 1);
        await api('orders', 409, { ...options, body: { ...body, paymentMethod: 'MOMO' } });
        await api('orders', 409, { ...options, auth: auth.STAFF });
        await api('orders', 400, { ...options, body: { ...body, requestId: randomUUID(), bookingInfo: {
            name: 'Khách cũ', phone: '0900000000', people: 2, date: '2001-01-01T18:00:00+07:00'
        } } });
    });

    await t.test('VNPAY records late receipts for refunds without reviving a canceled order', async () => {
        const order = await api('orders', 201, { method: 'POST', body: { cartItems, paymentMethod: 'VNPAY' }, auth: auth.CUSTOMER });
        const scheduled = await db.reservation.create({data:{name:marker,phone:'0900000000',people:2,
            date:new Date(Date.now()+60000),status:'CONFIRMED',orders:{connect:{id:order.id}}}});
        const freeTable = await db.table.create({data:{name:'VNP-'+marker,capacity:4}});
        const blocked = await api('reservations/'+scheduled.id+'/arrival',409,{
            method:'PUT',auth:auth.ADMIN,body:{tableId:freeTable.id,minutes:90}
        });
        assert.match(blocked.message,/VNPAY/);
        await api('orders/' + order.id, 200, { method: 'PUT', body: { orderStatus: 'FAILED', paymentStatus: 'FAILED' }, auth: auth.ADMIN });
        const query = signedQuery({
            vnp_TmnCode: process.env.VNP_TMN_CODE, vnp_TxnRef: order.id, vnp_Amount: order.totalPrice * 100,
            vnp_ResponseCode: '00', vnp_TransactionStatus: '00', vnp_TransactionNo: String(200000 + order.id)
        });
        const params = '?' + query + '&vnp_SecureHash=' + sign(query);
        assert.equal((await api('payment/vnpay_ipn' + params, 200)).RspCode, '00');
        assert.equal((await api('payment/vnpay_ipn' + params, 200)).RspCode, '02');
        assert.equal((await api('payment/vnpay_return' + params, 200)).status, 'refund_required');
        const after = await db.order.findUniqueOrThrow({ where: { id: order.id }, include: { payments: true } });
        assert.equal(after.orderStatus, 'FAILED');
        assert.equal(after.paymentStatus, 'FAILED');
        assert.deepEqual(after.payments.map(payment => payment.status), ['REFUND_REQUIRED']);
        const path='orders/'+order.id+'/payments/'+after.payments[0].id+'/refund';
        const refund={method:'PATCH',body:{reference:'TEST-55'},auth:auth.ADMIN};
        await api(path,403,{...refund,auth:auth.CASHIER});
        await api(path,400,{...refund,body:{}});
        await api(path,200,refund);
        await api(path,409,refund);
        assert.equal((await api('payment/vnpay_return'+params,200)).status,'refunded');
        assert.equal((await api('payment/vnpay_ipn'+params,200)).RspCode,'02');
        assert.equal(await db.staffActivity.count({where:{entityId:order.id,action:'PAYMENT_REFUND'}}),1);
    });

    await t.test('manual MoMo orders stay unpaid and appear in the customer profile', async () => {
        const order = await api('orders', 201, {
            method: 'POST', auth: auth.CUSTOMER, body: { paymentMethod: 'MOMO', cartItems }
        });
        assert.equal(order.paymentMethod, 'MOMO');
        assert.equal(order.paymentStatus, 'UNPAID');
        const profile = await api('orders/mine', 200, { auth: auth.CUSTOMER });
        assert.ok(profile.some(item => item.id === order.id && item.paymentMethod === 'MOMO'));
    });

    await t.test('checkout sync for customers and guest transfers', async () => {
        const check = (order, auth, expected = 200) => api('orders/payment-status', expected, {
            method: 'POST', auth, body: { orderId: order.id, paymentToken: order.paymentToken }
        });
        const cash = await api('orders', 201, { method: 'POST', body: { paymentMethod: 'CASH', cartItems } });
        await check({id: cash.id}, undefined, 404);
        assert.equal((await check(cash)).paymentMethod, 'CASH');
        const guest = await api('orders', 201, { method: 'POST', body: { paymentMethod: 'BANK', cartItems } });
        await check({ id: guest.id }, undefined, 404);
        const result = await check(guest);
        assert.equal(result.paymentStatus, 'UNPAID');
        assert.equal(result.userId, undefined);
        const matched = { paymentStatus:'PAID', orderStatus:'CONFIRMED', receivedAmount:guest.totalPrice, transferMemo:'ORDER '+guest.id };
        const settle = (body, code, authToken = auth.CASHIER) => api('orders/'+guest.id, code, { method:'PUT', auth:authToken, body });
        await settle(matched, 403, auth.STAFF);
        await settle({...matched, receivedAmount:guest.totalPrice-1}, 400);
        await settle({...matched, transferMemo:'ORDER '+(guest.id+1)}, 400);
        assert.equal(await db.payment.count({where:{orderId:guest.id}}),0);
        await Promise.all([settle(matched, 200), settle(matched, 200)]);
        assert.equal(await db.payment.count({where:{orderId:guest.id,bankCode:'BANK'}}),1);
        assert.equal((await check(guest)).paymentStatus, 'PAID');
        const mine = await api('orders', 201, { method:'POST', auth:auth.CUSTOMER, body:{ paymentMethod:'MOMO', cartItems } });
        await check(mine, auth.STAFF, 404);
        assert.equal((await check(mine, auth.CUSTOMER)).paymentMethod, 'MOMO');
    });

    await t.test('direct payments are recorded once and included in the forecast', async () => {
        const request = { method:'POST', auth:auth.CASHIER, body:{
            items:cartItems, paymentMethod:'BANK', isPaid:true, requestId:randomUUID()
        } };
        const pos = await api('orders/pos', 201, request);
        await api('orders/pos', 200, request);
        const order = await api('orders', 201, { method:'POST', auth:auth.CUSTOMER,
            body:{ cartItems, paymentMethod:'MOMO', requestId:randomUUID() } });
        await db.order.update({ where:{ id:order.id }, data:{ createdAt:new Date('2017-01-01T00:00:00Z') } });
        const confirm = { method:'PUT', auth:auth.CASHIER, body:{ paymentStatus:'PAID', receivedAmount:order.totalPrice, transferMemo:' order  '+order.id } };
        await api('orders/'+order.id, 400, {...confirm, body:{paymentStatus:'PAID'}});
        await api('orders/'+order.id, 400, {...confirm, body:{...confirm.body,receivedAmount:order.totalPrice+1}});
        await api('orders/'+order.id, 200, confirm);
        await api('orders/'+order.id, 200, confirm);
        for (const orderId of [pos.id, order.id]) {
            assert.equal(await db.payment.count({ where:{ orderId, status:'DIRECT_RECEIPT' } }), 1);
        }
        const options = { auth:auth.ADMIN };
        const today = await api('reports/overview', 200, options);
        const report = await api('reports/revenue', 200, options);
        assert.equal(today.revenue, report.totalRevenue);
        const forecast = await api('reports/forecast', 200, options);
        assert.ok(forecast.trend_analysis.includes('['+today.date+']: '+today.revenue+'đ. '+report.totalOrders+' đơn thu đủ'));
    });

    await t.test('split receipts cross Vietnam midnight and settle only once', async () => {
        const order = await db.order.create({ data: {
            createdAt:new Date('2018-05-01T01:00:00Z'), totalPrice:90000, paymentStatus:'PAID',
            orderStatus:'COMPLETED', paymentMethod:'MIXED',
            items:{ create:{ menuId:menu.id, quantity:2, price:45000 } },
            payments:{ create:[
                { amount:30000, status:'TABLE_RECEIPT', createdAt:new Date('2018-05-02T16:59:59Z') },
                { amount:60000, status:'TABLE_RECEIPT', createdAt:new Date('2018-05-02T17:00:00Z') },
                { amount:90000, status:'REFUND_REQUIRED', createdAt:new Date('2018-05-02T18:00:00Z') }
            ] }
        } });
        const daily = (day, path='revenue') => api('reports/'+path+'?from='+day+'&to='+day, 200, { auth:auth.ADMIN });
        assert.equal((await daily('2018-05-01')).totalRevenue, 0);
        const partial = await daily('2018-05-02');
        assert.equal(partial.trend[11].revenue, 30000);
        assert.equal(partial.totalOrders, 0);
        assert.deepEqual(await daily('2018-05-02','top-dishes'), []);
        const final = await daily('2018-05-03');
        assert.equal(final.previousRevenue, 30000);
        assert.equal(final.totalRevenue, 60000);
        assert.equal(final.methods.MIXED, 1);
        assert.equal(final.totalOrders, 1);
        assert.equal(final.estimatedOrders, 0);
        assert.equal((await daily('2018-05-03','top-dishes'))[0].totalSold, 2);
        assert.ok(order.id);
    });

    await t.test('admin overview and reports use the Vietnam business date and exclude canceled orders', async () => {
        await db.order.createMany({ data: [
            { createdAt: new Date('2019-12-31T17:00:00Z'), totalPrice: 70000, paymentStatus: 'PAID', orderStatus: 'COMPLETED' },
            { createdAt: new Date('2020-01-01T17:00:00Z'), totalPrice: 120000, paymentStatus: 'PAID', orderStatus: 'COMPLETED' },
            { createdAt: new Date('2020-01-02T17:00:00Z'), totalPrice: 70000, paymentStatus: 'PAID', orderStatus: 'COMPLETED' },
            { createdAt: new Date('2020-01-02T06:00:00Z'), totalPrice: 50000, paymentStatus: 'PAID', orderStatus: 'FAILED' }
        ] });
        const period = 'from=2020-01-02&to=2020-01-02';
        const report = await api('reports/revenue?' + period, 200, { auth: auth.ADMIN });
        assert.equal(report.estimatedOrders, 1);
        assert.equal(report.totalRevenue, 120000);
        assert.equal(report.previousRevenue, 70000);
        assert.equal(report.trend.length, 12);
        assert.equal(report.trend[0].revenue, 120000);
        assert.equal(report.methods.CASH, 1);
        assert.equal(report.totalOrders, 1);
        assert.deepEqual(await api('reports/top-dishes?' + period, 200, { auth: auth.ADMIN }), []);
        await api('reports/revenue?from=2020-02-30&to=2020-03-01', 400, { auth: auth.ADMIN });
        const overview = await api('reports/overview', 200, { auth: auth.ADMIN });
        assert.equal(typeof overview.orders, 'number');
        assert.equal(typeof overview.freeTables, 'number');
        assert.ok(overview.recentOrders.length <= 5);
        assert.ok(overview.recentOrders.every(order => Number.isInteger(order.id) && !('user' in order)));
        await api('reports/overview', 403, { auth: auth.STAFF });

        const route = 'menu/' + menu.id + '/availability';
        await api(route, 403, { auth: auth.STAFF, method: 'PATCH', body: { isAvailable: false } });
        assert.equal((await api(route, 200, { auth: auth.ADMIN, method: 'PATCH', body: { isAvailable: false } })).isAvailable, false);
        assert.equal((await api(route, 200, { auth: auth.ADMIN, method: 'PATCH', body: { isAvailable: true } })).isAvailable, true);
    });

    await t.test('staff can check in/out, customer cannot and admin can see report', async () => {
        const { workDate } = await api('timekeeping/today',200,{ auth:auth.STAFF });
        await api('timekeeping/today',403,{ auth:auth.CUSTOMER });
        const descriptor=Array(128).fill(0.09);
        const coordinates={latitude:10.855022,longitude:106.785327,accuracy:25};
        const proof={faceData:descriptor,coordinates};
        await api('timekeeping',400,{method:'POST',auth:auth.STAFF,body:{action:'IN',workDate}});
        await api('auth/register-face',400,{method:'POST',auth:auth.STAFF,body:{faceData:{invalid:true}}});
        await api('timekeeping',403,{method:'POST',auth:auth.STAFF,body:{action:'IN',workDate,...proof}});
        await api('auth/register-face',200,{method:'POST',auth:auth.STAFF,body:{faceData:descriptor}});
        await api('auth/register-face',403,{method:'POST',auth:auth.STAFF,body:{faceData:Array(128).fill(-0.09)}});
        const me=await api('auth/me',200,{auth:auth.STAFF});
        assert.equal(me.hasFaceData,true);assert.equal('faceData'in me,false);
        await api('timekeeping',403,{method:'POST',auth:auth.STAFF,body:{action:'IN',workDate,...proof,faceData:Array(128).fill(-0.09)}});
        await api('timekeeping',403,{method:'POST',auth:auth.STAFF,body:{action:'IN',workDate,...proof,coordinates:{latitude:0,longitude:0,accuracy:25}}});
        const data = await api('timekeeping',201,{ method:'POST', auth:auth.STAFF, body:{ action:'IN', workDate,...proof } });
        const checkout = await api('timekeeping',200,{ method:'POST', auth:auth.STAFF, body:{ action:'OUT', workDate,...proof } });
        assert.equal(checkout.record.id,data.record.id);
        assert.ok(checkout.record.checkOutTime);
        const [year,month] = workDate.split('-');
        const report = await api('timekeeping/summary?month='+month+'&year='+year,200,{ auth:auth.ADMIN });
        assert.ok(report.summary.some(row => row.username === marker+'-STAFF' && row.daysPresent === 1 && !row.missingCheckOut));
        const staffId=users.find(u=>u.role==='STAFF').id;
        await db.timekeeping.createMany({data:Array.from({length:51},(_,i)=>({userId:staffId,
            checkIn:new Date(Date.parse(workDate+'T00:00:00+07:00')+i*1000),workDate:null,status:'ON_TIME'}))});
        const page1=await api('timekeeping/summary?month='+month+'&year='+year+'&userId='+staffId+'&page=1',200,{auth:auth.ADMIN});
        const page2=await api('timekeeping/summary?month='+month+'&year='+year+'&userId='+staffId+'&page=2',200,{auth:auth.ADMIN});
        assert.equal(page1.logs.length,50);assert.equal(page2.logs.length,2);assert.equal(page1.total,52);
        assert.ok(page1.logs.every(row=>!page2.logs.some(other=>other.id===row.id)));
        assert.equal(page1.summary.find(row=>row.userId===staffId).daysPresent,1);
        const missing=await api('timekeeping/summary?month='+month+'&year='+year+'&userId='+staffId+'&missing=true',200,{auth:auth.ADMIN});
        assert.equal(missing.total,51);
        await api('timekeeping/summary?month='+month+'&year='+year+'&page=0',400,{auth:auth.ADMIN});
        const staff = users.find(account => account.role === 'STAFF');
        await api('auth/staff/'+staff.id, 200, { method:'PUT', auth:auth.ADMIN, body:{ isActive:false } });
        await api('timekeeping/today',403,{ auth:auth.STAFF });
        const revoked = jwt.decode(auth.STAFF);
        assert.equal(revoked.id,staff.id);
    });
    await t.test('busy shift: shared Wi-Fi, lost responses and concurrent cashiers', async () => {
        const report = () => api('reports/revenue', 200, { auth:auth.ADMIN });
        const before = await report();
        const cashier = { auth:auth.CASHIER };
        const count = 20;
        const tables = await Promise.all(Array.from({ length:count }, async (_, index) => {
            const table = await db.table.create({ data:{ name:marker+'rush'+index, capacity:4 } });
            const path = 'tables/'+table.id;
            await api(path, 200, { ...cashier, method:'PUT', body:{ status:'OCCUPIED' } });
            const { code } = await api(path+'/qr-code', 200, cashier);
            const route = path+'/qr/'+code;
            const { visitId } = await api(route, 200);
            const spectator=await api(route+'/join',200,{method:'POST',body:{visitId}});
            const snapshot=await api(route+'/visits/'+visitId+'/orders',200,{visitToken:spectator.token});
            assert.deepEqual(snapshot.orders,[]);
            await Promise.all([1, 2].map(async quantity => {
                const { token } = await api(route+'/join', 200, { method:'POST', body:{ visitId } });
                const body = { visitId, requestId:randomUUID(), cartItems:[{ id:menu.id, quantity }] };
                const send = () => api(route, 202, { method:'POST', visitToken:token, body });
                await Promise.all([send(), send()]);
            }));
            return { path, visitId, table };
        }));
        const queue = await api('tables/qr-approvals', 200, cashier);
        assert.equal(queue.length, count*2);
        await Promise.all(tables.map(async ({ path, visitId, table }) => {
            const pending = queue.filter(row => row.visit.table.id === table.id);
            assert.equal(pending.length, 2);
            for (const row of pending) {
                const approve = token => api(path+'/visit/qr-approvals/'+row.id, 200, {
                    auth:token, method:'PATCH', body:{ approve:true }
                });
                const results = await Promise.all([approve(auth.CASHIER), approve(auth.ADMIN)]);
                assert.equal(results[0].orderId, results[1].orderId);
            }
            const { orders } = await api(path+'/visit', 200, cashier);
            assert.equal(orders.length, 2);
            for (const order of orders) {
                for (const orderStatus of ['COOKING','COMPLETED']) {
                    await api('orders/'+order.id, 200, { method:'PUT', auth:auth.CHEF, body:{ orderStatus } });
                }
            }
            const body = { visitId, orderIds:orders.map(row=>row.id), expectedDue:menu.price*3, paymentMethod:'CASH' };
            const settle = token => fetch('http://127.0.0.1:'+port+'/api/'+path+'/visit/checkout', {
                method:'POST', headers:{ authorization:'Bearer '+token, 'content-type':'application/json' },
                body:JSON.stringify(body), signal:AbortSignal.timeout(10000)
            });
            const responses = await Promise.all([settle(auth.CASHIER), settle(auth.ADMIN)]);
            assert.deepEqual(responses.map(r=>r.status).sort(), [200,409]);
            assert.equal(await db.payment.count({ where:{ orderId:{ in:body.orderIds } } }), 2);
            assert.equal((await db.table.findUnique({ where:{ id:table.id } })).status, 'EMPTY');
        }));
        const after = await report();
        assert.equal(after.totalRevenue-before.totalRevenue, count*menu.price*3);
        assert.equal(after.totalOrders-before.totalOrders, count*2);
    });


    await closeCash();
    await t.test('cash shift separates cash from transfers and protects reconciliation', async () => {
        const cashier = {auth:auth.CASHIER};
        const submit = (action,body,status=200,token=auth.CASHIER) =>
            api('shifts/'+action,status,{method:'POST',body,auth:token});
        await api('shifts',403,{auth:auth.STAFF});
        await submit('open',{openingCash:-1},400);
        const {id} = await submit('open',{openingCash:100000});
        await submit('open',{openingCash:0},409);
        const pos = { ...cashier,method:'POST',body:{items:cartItems,paymentMethod:'BANK',isPaid:true,requestId:randomUUID()} };
        await api('orders/pos',201,pos);
        await api('orders/pos',200,pos);
        const order = await api('orders',201,{method:'POST',body:{cartItems,paymentMethod:'CASH',requestId:randomUUID()}});
        assert.ok(!(await api('orders/kitchen',200,{auth:auth.CHEF})).some(o=>o.id===order.id));
        await api('orders/'+order.id,409,{auth:auth.CHEF,method:'PUT',body:{orderStatus:'COOKING'}});
        await api('orders/'+order.id,200,{...cashier,method:'PUT',body:{paymentStatus:'PAID',orderStatus:'CONFIRMED'}});
        assert.ok((await api('orders/kitchen',200,{auth:auth.CHEF})).some(o=>o.id===order.id));
        for (const paymentMethod of ['MOMO','BANK']) {
            const transfer = await api('orders',201,{method:'POST',body:{cartItems,paymentMethod,requestId:randomUUID()}});
            await api('orders/'+transfer.id,200,{...cashier,method:'PUT',body:{paymentStatus:'PAID',
                receivedAmount:transfer.totalPrice,transferMemo:'ORDER '+transfer.id}});
        }
        const {active} = await api('shifts',200,cashier);
        assert.equal(active.receiptCount,4);
        assert.equal(active.totals.BANK,2*menu.price);
        assert.equal(active.totals.MOMO,menu.price);
        assert.equal(active.expectedCash,100000+menu.price);
        const close = {id,countedCash:active.expectedCash-1000,receiptCount:4};
        await submit('close',close,409,auth.ADMIN);
        await submit('close',{...close,receiptCount:1},409);
        await submit('close',close,400);
        const result = await submit('close',{...close,note:'test'});
        assert.equal(result.difference,-1000);
        await submit('close',close,409);
        assert.equal((await api('shifts',200,cashier)).active,null);
    });

    await t.test('prep batches: permissions, duplicates, loss and weighted cost',async()=>{
        const admin={auth:auth.ADMIN,method:'POST'};
        const add=(name,stock,unitCost)=>api('inventory/ingredients',200,{...admin,body:{name:marker+name,stock,unitCost,minimum:0,unit:'g'}});
        const raw=await add('raw',1000,210);
        const cooked=await add('prepared',100,100);
        const body={id:randomUUID(),outputId:cooked.id,expected:1000,actual:900,inputs:[{ingredientId:raw.id,amount:1000}]};
        const post=(payload,status,authToken=auth.ADMIN)=>api('inventory/batches',status,{...admin,auth:authToken,body:payload});
        await post(body,403,auth.CASHIER);
        await post({...body,outputId:raw.id},400);
        await post({...body,inputs:[...body.inputs,...body.inputs]},400);
        await post({...body,actual:0},400);
        await post(body,200);
        await post(body,409);
        await post({...body,id:randomUUID()},409);
        const out=await db.ingredient.findUnique({where:{id:cooked.id}});
        assert.equal(out.stock,1000);
        assert.equal(Number(out.unitCost),220);
        assert.equal((await db.ingredient.findUnique({where:{id:raw.id}})).stock,0);
        const guide=await api('orders/kitchen/guide/'+menu.id,200,{auth:auth.CHEF});
        assert.equal(guide.name,menu.name);
        await api('orders/kitchen/guide/'+menu.id,403,{auth:auth.CASHIER});
    });
        await openCash(auth.CASHIER);
    await t.test('inventory: concurrent checkout, stock return, immutable costs, waste and admin access', async () => {
        const admin = { auth:auth.ADMIN };
        await api('inventory',403,{auth:auth.CASHIER});
        const ingredient = await api('inventory/ingredients',200,{ ...admin,method:'POST',
            body:{name:marker, stock:200, minimum:50, unit:'g', unitCost:12.5} });
        const ingredientId = ingredient.id;
        const recipe = amount => api('inventory/recipes/'+menu.id,200,{ ...admin, method:'PUT',
            body:[{ingredientId, amount, variant:'base'}] });
        await recipe(200);
        const buy = () => fetch('http://127.0.0.1:'+port+'/api/orders',{method:'POST',
            headers:{'content-type':'application/json'},body:JSON.stringify({cartItems,paymentMethod:'CASH',requestId:randomUUID()})});
        const results = await Promise.all([buy(),buy()]);
        assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
        const order = await results.find(r=>r.status===201).json();
        const stock = async () => (await db.ingredient.findUniqueOrThrow({where:{id:ingredientId}})).stock;
        assert.equal(await stock(),0);
        assert.equal((await api('menu',200)).find(m=>m.id===menu.id).isAvailable,false);
        await recipe(100);
        await api('orders/'+order.id,200,{...admin,method:'PUT',body:{orderStatus:'FAILED',paymentStatus:'FAILED'}});
        assert.equal(await stock(),200);
        const request = {auth:auth.CASHIER,method:'POST',body:{items:cartItems,requestId:randomUUID(),paymentMethod:'BANK',isPaid:true}};
        await api('orders/pos',201,request);
        await api('orders/pos',200,request);
        assert.equal(await stock(),100);
        await api('inventory/ingredients/'+ingredientId,200,{...admin,method:'PUT',body:{name:marker,minimum:50,unitCost:30}});
        const move = { ...admin, method:'POST',body:{ingredientId,kind:'WASTE',amount:60,requestId:randomUUID()}};
        const [m1,m2]=await Promise.all([api('inventory/moves',200,move),api('inventory/moves',200,move)]);
        assert.equal(m1.id,m2.id);
        await api('inventory/moves',409,{...move,body:{...move.body,amount:20}});
        await api('inventory/moves',409,{...move,body:{...move.body,requestId:randomUUID()}});
        await api('inventory/moves',400,{...move,body:{ingredientId,kind:'IN',amount:20}});
        assert.equal(await stock(),40);
        const report = await api('inventory',200,admin);
        assert.equal(report.movesPage,1);assert.ok(report.movesTotal>=report.moves.length);
        const older=await api('inventory?movesPage=2',200,admin);assert.equal(older.movesPage,2);
        assert.ok(older.moves.every(row=>!report.moves.some(other=>other.id===row.id)));
        await api('inventory?movesPage=0',400,admin);
        const sum = report.totals.find(row=>row.menuId===menu.id)._sum;
        assert.equal(Number(sum.cost),1250+500);
        assert.equal(sum.revenue,menu.price*2);
        assert.equal(report.moves.filter(row=>row.ingredientId===ingredientId && row.kind==='RETURN').length,1);
    });

    await t.test('activity: restricted audit, exact filters and no repeated stock event',async()=>{
        const admin={auth:auth.ADMIN};
        for(const role of ['CHEF','CASHIER','STAFF','CUSTOMER']) await api('activity',403,{auth:auth[role]});
        await api('activity?from=2026-02-30',400,admin);
        await api('activity?from=2026-03-01&to=2026-02-28',400,admin);
        await api('activity?page=0',400,admin);
        const body={name:menu.name,category:menu.category,price:menu.price+1500,isAvailable:true};
        await api('menu/'+menu.id,200,{...admin,method:'PUT',body});
        const prices=await api('activity?action=MENU_PRICE&entityId='+menu.id,200,admin);
        assert.equal(prices.total,1);
        assert.deepEqual(prices.rows[0].details,{name:menu.name,oldPrice:menu.price,price:body.price});
        const {rows,total}=await api('activity?action=STOCK_WASTE',200,admin);
        assert.equal(total,1);
        assert.equal(rows[0].role,'ADMIN');
        assert.deepEqual(rows[0].details,{delta:-60});
        const day=new Date(+new Date(rows[0].createdAt)+7*3600000).toISOString().slice(0,10);
        const filtered=await api('activity?action=STOCK_WASTE&entityId='+rows[0].entityId+'&actor='+encodeURIComponent(rows[0].username)+'&from='+day+'&to='+day,200,admin);
        assert.deepEqual(filtered.rows,rows);
        assert.equal((await api('activity?action=PREP',200,admin)).total,1);
        assert.ok((await api('activity?action=ORDER_CANCEL',200,admin)).total);
        assert.ok((await api('activity',200,admin)).rows.length<=20);
    });

    await t.test('dish report uses paid orders and captured costs only',async()=>{
        await api('dish-report',403,{auth:auth.CASHIER});
        await api('dish-report?days=0',400,{auth:auth.ADMIN});
        const rows=await api('dish-report?days=7',200,{auth:auth.ADMIN});
        const dish=rows.find(r=>r.id===menu.id);
        assert.equal(dish.cost,1750);
        assert.equal(dish.revenue,menu.price*2);
        assert.equal(dish.tracked,2);
        assert.ok(dish.sold>=dish.tracked);
    });
    await t.test('waitlist checks capacity, reservations, replay and concurrent seating',async()=>{
        const cash={auth:auth.CASHIER};
        await api('waitlist',403,{auth:auth.CUSTOMER});
        const create=async suffix=>db.table.create({data:{capacity:42,name:marker+suffix}});
        const a=await create('free'),b=await create('reserved');
        const layout={...cash,method:'PUT',body:{zone:'Sân vườn',position:2}};
        await api('waitlist/layout/'+a.id,403,layout);
        await api('waitlist/layout/'+a.id,200,{...layout,auth:auth.ADMIN});
        await db.reservation.create({data:{name:marker,phone:'0900000000',people:4,status:'CONFIRMED',scheduledTableId:b.id,date:new Date(Date.now()+300000),endAt:new Date(Date.now()+5700000)}});
        const add={...cash,method:'POST',body:{requestId:randomUUID(),alias:marker,people:42}};
        const first=await api('waitlist',200,add);
        assert.deepEqual(await api('waitlist',200,add),first);
        const second=await api('waitlist',200,{...add,body:{...add.body,requestId:randomUUID()}});
        const q=await api('waitlist',200,cash);
        assert.equal(q.rows.find(r=>r.id===first.id).suggestion,a.id);
        assert.equal(q.rows.find(r=>r.id===second.id).suggestion,null);
        assert.equal(q.available.find(r=>r.id===a.id).zone,'Sân vườn');
        const seat=tableId=>({...cash,method:'PATCH',body:{status:'SEATED',tableId}});
        await api('waitlist/'+first.id,409,seat(b.id));
        await api('waitlist/'+first.id,409,seat(table.id));
        const races=await Promise.all([first,second].map(row=>fetch('http://127.0.0.1:'+port+'/api/waitlist/'+row.id,{
            method:'PATCH',headers:{Authorization:'Bearer '+auth.CASHIER,'Content-Type':'application/json'},body:JSON.stringify(seat(a.id).body)
        })));
        assert.deepEqual(races.map(r=>r.status).sort(),[200,409]);
        assert.equal(await db.tableVisit.count({where:{tableId:a.id,closedAt:null}}),1);
        const waiting=(await api('waitlist',200,cash)).rows.find(r=>r.alias===marker);
        const cancel={...cash,method:'PATCH',body:{status:'CANCELLED'}};
        await api('waitlist/'+waiting.id,200,cancel);
        await api('waitlist/'+waiting.id,409,cancel);
    });

    await t.test('loyalty uses settled net purchases, access rules and refund exclusions',async()=>{
        const customer=users.find(u=>u.role==='CUSTOMER');
        const mine=()=>api('loyalty/me',200,{auth:auth.CUSTOMER});
        await api('loyalty/me',403,{auth:auth.ADMIN});
        await api('loyalty',403,{auth:auth.CUSTOMER});
        const before=await mine();
        const order=await db.order.create({data:{userId:customer.id,totalPrice:3000000,orderStatus:'COMPLETED',paymentStatus:'PAID'}});
        const after=await mine();
        assert.equal(after.points,before.points+300);
        assert.ok(['GOLD','DIAMOND'].includes(after.tier));
        const result=await api('loyalty?q='+customer.username,200,{auth:auth.ADMIN});
        assert.deepEqual(result.rows,[after]);
        await db.payment.create({data:{orderId:order.id,amount:order.totalPrice,status:'REFUND_REQUIRED'}});
        assert.deepEqual(await mine(),before);
        await db.order.update({where:{id:order.id},data:{orderStatus:'FAILED'}});
    });
    await t.test('downloadable spreadsheets and PDF reports for admins',async()=>{
        for(const route of ['reports/revenue','dish-report']){
            await api(route+'?format=xlsx',403,{auth:auth.CASHIER});
            await api(route+'?format=txt',400,{auth:auth.ADMIN});
            for(const format of ['xlsx','pdf']){
                const res=await fetch('http://127.0.0.1:'+port+'/api/'+route+'?format='+format,{headers:{Authorization:'Bearer '+auth.ADMIN}});
                assert.equal(res.status,200);
                assert.ok(res.headers.get('content-disposition').includes('.'+format));
                const bytes=Buffer.from(await res.arrayBuffer());
                if(format==='pdf')assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
                else {
                    const workbook=new(require('exceljs').Workbook)();
                    await workbook.xlsx.load(bytes);
                    assert.match(workbook.worksheets[0].getCell('A1').text,/VIET RESTAURANT/);
                    assert.ok(workbook.worksheets[0].rowCount>5);
                }
            }
        }
    });

});

// A separate server keeps the shared-IP rush test independent of these requests.
test('Culinary booking regression', { timeout: 30000 }, async t => {
    const { api, db, port, marker } = await startApi(t);
    const menu = await db.menu.create({data:{name:'QA '+marker,price:25000,category:'DoAn'}});
    const cartItems = [{id:menu.id,quantity:1}];
    await t.test('Culinary booking policy for both public endpoints and chat', async () => {
        const { parseChatBooking } = require('../src/utils/chatBooking');
        const sample = { name: marker, phone: '0900000000', people: 2, date: '2099-03-10T11:30:00+07:00' };
        const invalid = [
            ...['09:00','14:00','15:00','16:59','22:30'].map(time=>({date:'2099-03-10T'+time+':00+07:00'})),
            ...['abc','0000000000','09000','+840900000000','090123456789','090000000a'].map(phone=>({phone}))
        ];
        const before = await db.reservation.count();
        for (const change of invalid) {
            const booking = {...sample,...change};
            assert.equal(parseChatBooking(JSON.stringify({ action:'BOOK_TABLE',booking })).booking, undefined);
            const wire = {...booking,date:new Date(booking.date).toISOString()};
            await api('reservations',400,{method:'POST',body:wire});
            await api('orders',400,{method:'POST',body:{cartItems,bookingInfo:wire}});
        }
        assert.equal(await db.reservation.count(),before);
        for (const time of ['11:30','13:59','17:00','22:29']) {
            const body = {...sample,phone:'+84 900 000 000',date:new Date('2099-03-10T'+time+':00+07:00').toISOString()};
            const result = await api('reservations',201,{method:'POST',body});
            assert.equal(result.data.phone,sample.phone);
        }
    });

    await t.test('City centre serves dinner only and rejects unknown branches', async () => {
        const body={name:marker,people:2,phone:'028 1234 5678',branchId:'trung-tam',date:'2099-01-01T12:00:00+07:00'};
        await api('reservations',400,{method:'POST',body});
        await api('orders',400,{method:'POST',body:{cartItems,bookingInfo:body}});
        await api('reservations',400,{method:'POST',body:{...body,branchId:'unknown'}});
        const at=time=>({...body,date:'2099-01-01T'+time+':00+07:00'});
        const result=await api('reservations',201,{method:'POST',body:at('17:00')});
        assert.match(result.data.note,/Trung tâm/);
        await api('reservations',400,{method:'POST',body:at('22:00')});
        const chat=await api('ai/chat',200,{method:'POST',body:{message:'Giờ mở cửa',branchId:body.branchId,sessionId:randomUUID()}});
        assert.match(chat.reply,/17:00–22:00/);
    });
    await t.test('concurrent reservations and lost responses keep a single booking per request',async()=>{
        const body={requestId:randomUUID(),name:marker,phone:'+84 900 000 000',people:2,date:'2099-03-11T17:00:00+07:00'};
        const send=async()=>fetch('http://127.0.0.1:'+port+'/api/reservations',{
            method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)
        });
        const results=await Promise.all(Array.from({length:8},send));
        assert.deepEqual(results.map(r=>r.status).sort(),[200,200,200,200,200,200,200,201]);
        const where={bookingRequestId:body.requestId};
        assert.equal(await db.reservation.count({where}),1);
        await api('reservations',200,{method:'POST',body});
        await api('reservations',409,{method:'POST',body:{...body,people:3}});
        const {requestId,...bookingInfo}=body;
        const order={cartItems,bookingInfo,requestId};
        const first=await api('orders',201,{method:'POST',body:order});
        const again=await api('orders',200,{method:'POST',body:order});
        assert.equal(again.id,first.id);
        assert.equal(first.reservation.phone,'0900000000');
    });
});

test('supply lots: receipts, FEFO, reversal, expiry and disposal',async t=>{
    const {api,db,marker,password}=await startApi(t);
    const {day}=require('../src/utils/supply');
    const username=marker+'-admin';
    await db.user.create({data:{username,role:'ADMIN',password:await bcrypt.hash(password,4)}});
    const {token:auth}=await api('auth/login',200,{method:'POST',body:{username,password}});
    const post=(path,body,status=200)=>api('inventory/'+path,status,{auth,method:'POST',body});
    const {id:ingredientId}=await post('ingredients',{name:marker,unit:'g',minimum:0,stock:1,unitCost:5});
    const supplier={name:marker,phone:'0900000000',active:true};
    const {id:supplierId}=await post('suppliers',supplier);
    const lot={ingredientId,supplierId,quantity:10,code:'L',manufactured:day(-1),expires:day(10),unitCost:20,requestId:randomUUID()};
    await post('lots',{...lot,manufactured:'2026-02-30'},400);
    const [late,replay]=await Promise.all([post('lots',lot),post('lots',lot)]);
    assert.equal(late.id,replay.id);
    await post('lots',{...lot,requestId:randomUUID()},409);
    const early=await post('lots',{...lot,code:'E',unitCost:10,expires:day(1),requestId:randomUUID()});
    const history=await api('inventory/lots?urgent=true&supplierId='+supplierId,200,{auth});
    assert.equal(history.purchases,300);
    assert.deepEqual(history.rows.map(l=>l.id),[early.id]);
    await api('inventory/lots?page=0',400,{auth});
    const menu=await db.menu.create({data:{name:marker,price:30000,category:'DoAn',recipe:{create:{ingredientId,variant:'base',amount:12}}}});
    const order=status=>api('orders',status,{method:'POST',body:{cartItems:[{id:menu.id,quantity:1}],paymentMethod:'CASH'}});
    const {id}=await order(201);
    const remaining=async l=>(await db.supplyLot.findUnique({where:{id:l.id}})).remaining;
    assert.equal(await remaining(early),0);
    assert.equal(await remaining(late),8);
    assert.equal(Number((await db.dishCost.findFirst({where:{orderId:id}})).cost),140);
    await api('orders/'+id,200,{method:'PUT',auth,body:{orderStatus:'FAILED',paymentStatus:'FAILED'}});
    const reversal=await db.stockMove.findFirst({where:{orderId:id,kind:'RETURN'}});
    assert.deepEqual(reversal.lotUsage.lines,[{id:early.id,qty:10},{id:late.id,qty:2}]);
    assert.equal(await remaining(early),10);
    assert.equal(await remaining(late),10);
    await db.supplyLot.update({where:{id:early.id},data:{expires:day(-1)}});
    assert.ok((await require('../src/utils/inventory').soldOut(db)).has(menu.id));
    await order(409);
    const waste={ingredientId,lotId:early.id,kind:'WASTE',amount:10,note:'expired',requestId:randomUUID()};
    await post('moves',{...waste,amount:11},409);
    await post('moves',waste);
    await post('moves',waste);
    assert.equal(await remaining(early),0);
    const report=await api('inventory',200,{auth});
    assert.equal(report.ingredients.find(i=>i.id===ingredientId).stock,11);
    assert.equal(Number(report.losses.find(i=>i.ingredientId===ingredientId).loss),100);
    await api('inventory/suppliers/'+supplierId,200,{auth,method:'PUT',body:{...supplier,active:false}});
    await post('lots',{...lot,requestId:randomUUID(),code:'disabled'},409);
});

test('work shifts, attendance, overtime authorization and XLSX',async t=>{
    const {api,db,marker,password,port}=await startApi(t);
    async function account(role){
        const username=marker+role;
        const user=await db.user.create({data:{username,password:await bcrypt.hash(password,4),role}});
        const {token}=await api('auth/login',200,{method:'POST',body:{username,password}});
        return {user,token};
    }
    const {token:auth}=await account('ADMIN');
    const {token,user}=await account('STAFF');
    const shift={userId:user.id,workDate:'2028-02-29',start:'09:00',end:'17:00',hourly:60000,overtimeRate:90000,version:0};
    const put=(body,status=200)=>api('timekeeping/shifts',status,{auth,method:'PUT',body});
    const read=()=>api('timekeeping/payroll?month=2028-02',200,{auth});
    await api('timekeeping/payroll?month=2028-02',403,{auth:token});
    await api('timekeeping/shifts',403,{auth:token,method:'PUT',body:shift});
    await put({...shift,workDate:'2028-02-30'},400);
    await put({...shift,end:'02:00'},400);
    const {id}=await put(shift);
    await put(shift,409);
    const change=(approved,status=200)=>api('timekeeping/shifts/'+id,status,{auth,method:'PATCH',body:{approved,version:1}});
    const log=await db.timekeeping.create({data:{userId:user.id,workDate:shift.workDate,checkIn:new Date('2028-02-29T09:15:00+07:00')}});
    assert.equal((await read()).rows[0].state,'missing');
    await change(1,400);
    await api('timekeeping/shifts/'+id,409,{auth,method:'DELETE',body:{version:1}});
    await db.timekeeping.update({where:{id:log.id},data:{checkOutTime:new Date('2028-02-29T17:45:00+07:00')}});
    assert.equal((await read()).rows[0].total,465000);
    await change(46,400);
    await change(30);
    await change(20,409);
    const report=await read();
    assert.equal(report.rows[0].extra,45);
    assert.equal(report.totals[0].total,510000);
    const download=key=>fetch('http://127.0.0.1:'+port+'/api/timekeeping/payroll.xlsx?month=2028-02',{headers:{Authorization:'Bearer '+key}});
    assert.equal((await download(token)).status,403);
    const file=await download(auth);
    assert.equal(file.status,200);
    const book=new (require('exceljs').Workbook)();
    await book.xlsx.load(await file.arrayBuffer());
    assert.equal(book.worksheets[0].getCell('F2').value,510000);
    assert.equal(book.worksheets[1].getCell('I2').value,45);
    const today=require('../src/utils/supply').day();
    const current=await put({...shift,workDate:today});
    assert.deepEqual((await api('timekeeping/today',200,{auth:token})).shift,{start:'09:00',end:'17:00'});
    await put({...shift,workDate:today,version:1,start:'10:00'});
    await api('timekeeping/shifts/'+current.id,200,{auth,method:'DELETE',body:{version:2}});
});

test('recommendations respect budget, expiry, servings and verified history',async t=>{
    const {api,db,marker,password}=await startApi(t);
    const username='guest'+marker;
    const user=await db.user.create({data:{username,password:await bcrypt.hash(password,4),role:'CUSTOMER'}});
    const {token}=await api('auth/login',200,{method:'POST',body:{username,password}});
    const ingredient=await db.ingredient.create({data:{name:marker,unit:'g',stock:30,minimum:0,unitCost:1}});
    await db.supplyLot.create({data:{supplier:{create:{name:marker,phone:'0900000000'}},ingredient:{connect:{id:ingredient.id}},
        requestId:randomUUID(),code:'expired',manufactured:'2000-01-01',expires:'2001-01-01',quantity:10,remaining:10,unitCost:1,actorId:user.id}});
    const dish=(name,price,amount=10,isAvailable=true)=>db.menu.create({data:{name,price,category:'DoAn',isAvailable,
        recipe:{create:{variant:'base',amount,ingredientId:ingredient.id}}}});
    const cheap=await dish('Gà luộc',100);
    const fave=await dish('Phở bò',150);
    await dish('Bò nướng',50,11);
    await dish('Bò kho',30,10,false);
    await dish('Cơm bò',151);
    const order=(menuId,paymentStatus)=>db.order.create({data:{userId:user.id,orderStatus:'COMPLETED',paymentStatus,
        items:{create:{quantity:1,menuId,price:150}}}});
    await order(fave.id,'PAID');await order(cheap.id,'UNPAID');
    const suggest=(params={},auth,status=200)=>api('ai/recommendations',status,{method:'POST',auth,
        body:{budget:300,people:2,preference:'any',...params}});
    const guest=await suggest();
    assert.deepEqual(guest.items.map(i=>i.id),[cheap.id,fave.id]);
    assert.equal(guest.items[1].total,300);
    assert.deepEqual((await suggest({preference:'beef'})).items.map(i=>i.id),[fave.id]);
    const mine=await suggest({personal:true},token);
    assert.equal(mine.items[0].id,fave.id);
    assert.equal(mine.items[0].reason,'repeat');
    assert.equal(mine.items[1].reason,'budget');
    await suggest({personal:true},undefined,401);
    await suggest({userId:user.id},undefined,400);
    await suggest({people:1.5},undefined,400);
    assert.deepEqual((await suggest({budget:199})).items,[]);
    assert.equal((await db.ingredient.findUnique({where:{id:ingredient.id}})).stock,30);
});

test('RFM segments, receipt dates, search, pagination and admin access',async t=>{
    const {api,db,marker,password}=await startApi(t);
    const hash=await bcrypt.hash(password,4);
    async function account(role){
        const username=marker+role;
        await db.user.create({data:{username,role,password:hash}});
        return (await api('auth/login',200,{method:'POST',body:{username,password}})).token;
    }
    const auth=await account('ADMIN');
    await api('loyalty/rfm',401);
    await api('loyalty/rfm',403,{auth:await account('STAFF')});
    await api('loyalty/rfm',403,{auth:await account('CUSTOMER')});
    const get=(suffix='',status=200)=>api('loyalty/rfm?q='+marker+'-'+suffix,status,{auth});
    await get('&segment=bad',400);
    await get('&page=0',400);
    const when=n=>new Date(require('../src/utils/supply').day(-n)+'T00:00:00+07:00');
    for(const [segment,days] of Object.entries({VIP:[0,1,2,3,89],LOYAL:[30,40,50],RISK:[31],NEW:[0],RETURNING:[2,90],NONE:[]})){
        const {id:userId}=await db.user.create({data:{username:marker+'-'+segment}});
        const paid={userId,orderStatus:'COMPLETED',paymentStatus:'PAID',totalPrice:200000};
        for(const n of days)await db.order.create({data:{...paid,createdAt:when(n)}});
        if(segment==='NONE'){
            await db.order.create({data:{...paid,paymentStatus:'UNPAID'}});
            await db.order.create({data:{...paid,orderStatus:'FAILED'}});
            await db.order.create({data:{...paid,payments:{create:{amount:200000,status:'REFUND_REQUIRED'}}}});
        }
        if(segment==='RISK')await db.order.create({data:{...paid,createdAt:when(120),payments:{create:[31,32].map(n=>({
            createdAt:when(n),status:'TABLE_RECEIPT',amount:100000
        }))}}});
    }
    const report=await get();
    assert.equal(report.total,6);
    for(const r of report.rows)assert.equal(r.username,marker+'-'+r.segment);
    const risk=await get('&segment=RISK');
    assert.equal(risk.rows.length,1);
    assert.equal(risk.rows[0].recency,31);
    assert.equal(risk.rows[0].frequency,2);
    assert.equal(risk.rows[0].monetary,400000);
    assert.equal(risk.counts.ALL,6);
    assert.equal((await get('RETURNING')).rows[0].frequency,1);
    assert.equal((await get('NONE')).rows[0].recency,null);
    await db.user.createMany({data:Array.from({length:20},(_,n)=>({username:marker+'-guest'+n}))});
    const first=await get(),second=await get('&page=2');
    assert.equal(first.more,true);
    assert.equal(second.more,false);
    assert.equal(new Set([...first.rows,...second.rows].map(r=>r.id)).size,26);
});

test('combo, daily happy hour, checkout, stock and reversal',async t=>{
    const {api,db,marker,password}=await startApi(t);
    const username='admin'+marker;
    await db.user.create({data:{username,password:await bcrypt.hash(password,4),role:'ADMIN'}});
    const {token:auth}=await api('auth/login',200,{method:'POST',body:{username,password}});
    const {inWindow}=require('../src/utils/deals');
    const overnight={start:'22:00',end:'02:00'};
    assert.equal(inWindow(overnight,new Date('2026-01-01T15:00:00Z')),true);
    assert.equal(inWindow(overnight,new Date('2026-01-01T19:00:00Z')),false);
    const time=offset=>new Date(Date.now()+(7+offset)*3600000).toISOString().slice(11,16);
    const ingredient=await db.ingredient.create({data:{name:marker,stock:100,unit:'g',minimum:0,unitCost:20}});
    const dish=(price,amount)=>db.menu.create({data:{name:marker+price,category:'DoAn',price,
        recipe:{create:{ingredientId:ingredient.id,variant:'base',amount}}}});
    const a=await dish(50000,10),b=await dish(10000,3);
    const items=[{id:a.id,quantity:1},{id:b.id,quantity:2}];
    const hours={start:time(-1),end:time(1)};
    const base={code:'SET'+marker.toUpperCase(),isPublic:true,isActive:true,discountType:'PERCENT',discountValue:20,
        minOrderValue:0,expiryDate:new Date(Date.now()+86400000),usageLimit:2,deal:{items,hours}};
    const create=(body,status=201)=>api('vouchers',status,{auth,method:'POST',body});
    await create({...base,deal:{items:[items[0],items[0]]}},400);
    await create({...base,deal:{hours:{start:'09:00',end:'09:00'}}},400);
    const combo=await create(base);
    const happy=await create({...base,code:'HH'+marker.toUpperCase(),discountValue:5,deal:{hours}});
    const closed=await create({...base,code:'OFF'+marker.toUpperCase(),deal:{hours:{start:time(1),end:time(2)}}});
    const cartItems=[{id:a.id,quantity:3},{id:b.id,quantity:4}];
    const check=(code,cartItems,status)=>api('vouchers/apply',status,{method:'POST',body:{code,cartItems}});
    await check(closed.code,cartItems,409);
    await check(combo.code,[cartItems[0]],409);
    assert.equal((await check(happy.code,cartItems,200)).discount,9500);
    assert.equal((await check(combo.code,cartItems,200)).discount,28000);
    const {best}=await api('vouchers/best',200,{method:'POST',body:{cartItems}});
    assert.equal(best.voucherCode,combo.code);
    const body={cartItems,expectedTotal:162000,voucherCode:combo.code,paymentMethod:'CASH',requestId:randomUUID()};
    const order=(data,status)=>api('orders',status,{method:'POST',body:data});
    await order({...body,expectedTotal:1},409);
    const created=await order(body,201);
    assert.equal(created.totalPrice,162000);
    assert.equal((await db.dishCost.findFirst({where:{orderId:created.id,menuId:a.id}})).revenue,130000);
    await order(body,200);
    const stock=async()=> (await db.ingredient.findUnique({where:{id:ingredient.id}})).stock;
    const used=async()=> (await db.voucher.findUnique({where:{id:combo.id}})).usedCount;
    await api('vouchers/'+combo.id,409,{auth,method:'PUT',body:{...base,code:'NEW'+marker.toUpperCase()}});
    await api('orders/'+created.id,409,{auth,method:'PUT',body:{orderStatus:'FAILED',paymentStatus:'PAID'}});
    assert.equal(await db.payment.count({where:{orderId:created.id}}),0);
    assert.equal(await stock(),58);
    assert.equal(await used(),1);
    await api('orders/'+created.id,200,{auth,method:'PUT',body:{orderStatus:'FAILED',paymentStatus:'FAILED'}});
    assert.equal(await stock(),100);
    assert.equal(await used(),0);
    await api('vouchers/'+combo.id,200,{auth,method:'PUT',body:{...base,discountType:'FIXED',discountValue:90000}});
    assert.equal((await check(combo.code,cartItems,200)).discount,140000);
    await api('vouchers/'+combo.id,200,{auth,method:'PUT',body:{...base,deal:null}});
    assert.equal((await check(combo.code,cartItems,200)).discount,38000);
    await api('vouchers/'+combo.id,200,{auth,method:'PUT',body:{...base,deal:null,discountValue:100}});
    const free=await order({...body,requestId:randomUUID(),expectedTotal:0},201);
    assert.equal(free.paymentStatus,'PAID');
    await api('orders/'+free.id,200,{auth,method:'PUT',body:{orderStatus:'FAILED'}});
    assert.equal(await stock(),100);
    assert.equal(await used(),0);
});

test('57: member booking, QR approval, FEFO, kitchen, split receipts, points and shift close',async t=>{
    const {api,db,marker,password}=await startApi(t);
    const auth={};
    for(const role of ['ADMIN','CASHIER','CHEF','CUSTOMER']){
        const username=marker+role;
        await db.user.create({data:{username,role,password:await bcrypt.hash(password,4)}});
        auth[role]=(await api('auth/login',200,{method:'POST',body:{username,password}})).token;
    }
    const cashier={auth:auth.CASHIER},admin={auth:auth.ADMIN},member={auth:auth.CUSTOMER};
    const post=(path,body,options=cashier,status=200)=>api(path,status,{...options,method:'POST',body});
    const put=(path,body,options=cashier,status=200)=>api(path,status,{...options,method:'PUT',body});
    const table=await db.table.create({data:{name:marker,capacity:4}});
    const {id:ingredientId}=await post('inventory/ingredients',{name:marker,unit:'g',minimum:0,stock:0,unitCost:20},admin);
    const {id:supplierId}=await post('inventory/suppliers',{name:marker,phone:'0900000000',active:true},admin);
    const {day}=require('../src/utils/supply');
    for(const [days,quantity] of [[10,500],[2,150]]){
        await post('inventory/lots',{ingredientId,supplierId,quantity,code:marker+days,manufactured:day(-1),
            expires:day(days),unitCost:days===2?10:20,requestId:randomUUID()},admin);
    }
    const lots=async()=> (await db.supplyLot.findMany({where:{ingredientId},orderBy:{expires:'asc'}})).map(l=>l.remaining);
    const dish=await db.menu.create({data:{name:marker,category:'DoAn',price:75000,
        recipe:{create:{ingredientId,amount:100,variant:'base'}}}});
    const shift=await post('shifts/open',{openingCash:100000});
    const report=()=>api('reports/revenue?from='+day(-1)+'&to='+day(1),200,admin);
    const before=await report();
    const points=()=>api('loyalty/me',200,member);
    const {data:booking}=await post('reservations',{name:marker,phone:'0900000000',people:2,
        date:new Date(day(1)+'T11:30:00+07:00').toISOString(),requestId:randomUUID()},member,201);
    const path='reservations/'+booking.id;
    await put(path,{status:'CONFIRMED'});
    // Move the fixture into the arrival window without depending on the wall clock.
    await db.reservation.update({where:{id:booking.id},data:{date:new Date(Date.now()+300000)}});
    const seating={tableId:table.id,minutes:90};
    await put(path+'/schedule',seating);
    const {seatedVisitId:visitId}=await put(path+'/arrival',seating);
    const base='tables/'+table.id;
    const {code}=await api(base+'/qr-code',200,cashier);
    const qr=base+'/qr/'+code;
    const {token:visitToken}=await post(qr+'/join',{visitId},{});
    const basket=()=>({visitId,requestId:randomUUID(),cartItems:[{id:dish.id,quantity:1}]});
    const first=basket();
    await post(qr,first,{visitToken,auth:'expired'},403);
    await post(qr,first,{...member,visitToken},202);
    await post(qr,first,{visitToken},202);
    assert.deepEqual(await lots(),[150,500]);
    const queue=await api('tables/qr-approvals',200,cashier);
    const entry=queue.find(row=>row.visit.table.id===table.id);
    const approve=()=>api(base+'/visit/qr-approvals/'+entry.id,200,{...cashier,method:'PATCH',body:{approve:true}});
    const {orderId}=await approve();
    assert.equal((await approve()).orderId,orderId);
    const extra=basket();
    const second=await post(qr,extra,{...member,visitToken},201);
    assert.equal((await post(qr,extra,{...member,visitToken})).id,second.id);
    assert.deepEqual(await lots(),[0,450]);
    const ids=[orderId,second.id];
    const kitchen=await api('orders/kitchen',200,{auth:auth.CHEF});
    for(const id of ids){
        assert.ok(kitchen.some(o=>o.id===id&&o.table.name===table.name));
        for(const orderStatus of ['COOKING','COMPLETED'])await put('orders/'+id,{orderStatus},{auth:auth.CHEF});
    }
    assert.deepEqual((await db.dishCost.findMany({where:{orderId:{in:ids}},orderBy:{orderId:'asc'}})).map(c=>Number(c.cost)),[1000,1500]);
    const checkout=(amount,expectedDue,paymentMethod,status=200)=>post(base+'/visit/checkout',
        {visitId,orderIds:ids,amount,expectedDue,paymentMethod},cashier,status);
    await checkout(30000,150000,'CASH');
    await checkout(30000,150000,'CASH',409);
    assert.equal((await points()).points,0);
    assert.equal((await report()).totalRevenue-before.totalRevenue,30000);
    await put(path,{status:'COMPLETED'},cashier,409);
    await checkout(120000,120000,'BANK');
    await checkout(120000,120000,'BANK',409);
    const after=await report();
    assert.equal(after.totalRevenue-before.totalRevenue,150000);
    assert.equal(after.totalOrders-before.totalOrders,2);
    assert.equal((await points()).points,15);
    assert.equal((await api('orders/mine',200,member)).length,2);
    assert.equal((await db.reservation.findUnique({where:{id:booking.id}})).status,'COMPLETED');
    assert.equal((await db.table.findUnique({where:{id:table.id}})).status,'EMPTY');
    await post(qr,basket(),{visitToken},409);
    const {active}=await api('shifts',200,cashier);
    assert.equal(active.totals.BANK,120000);
    assert.equal(active.expectedCash,130000);
    assert.equal(active.receiptCount,3);
    assert.equal((await post('shifts/close',{id:shift.id,countedCash:130000,receiptCount:3})).difference,0);
});

test('58: scarce stock, dropped responses, server restart and simultaneous cashiers', {timeout:60000},async t=>{
    const {api,db,port,marker,password,restart}=await startApi(t);
    const login=async role=>{
        const username=marker+role;
        await db.user.create({data:{username,role,password:await bcrypt.hash(password,4)}});
        return {auth:(await api('auth/login',200,{method:'POST',body:{username,password}})).token};
    };
    const a=await login('ADMIN'), b=await login('CASHIER');
    const post=(path,body,actor=a,status=200)=>api(path,status,{...actor,method:'POST',body});
    for(const actor of [a,b]) await post('shifts/open',{openingCash:0},actor);
    const {day}=require('../src/utils/supply');
    const report=()=>api('reports/revenue?from='+day(-1)+'&to='+day(1),200,a);
    const before=await report();
    const ing=await db.ingredient.create({data:{name:marker,stock:900,minimum:0,unit:'g',unitCost:20}});
    const stock=async()=> (await db.ingredient.findUniqueOrThrow({where:{id:ing.id}})).stock;
    const dish=await db.menu.create({data:{name:marker,category:'DoAn',price:50000,
        recipe:{create:{ingredientId:ing.id,variant:'base',amount:100}}}});
    const items=[{id:dish.id,quantity:1}];
    const table=await db.table.create({data:{name:marker,capacity:4}});
    const base='tables/'+table.id;
    await api(base,200,{...a,method:'PUT',body:{status:'OCCUPIED'}});
    const {code}=await api(base+'/qr-code',200,a);
    const qr=base+'/qr/'+code;
    const {visitId}=await api(qr,200);
    const {token:visitToken}=await post(qr+'/join',{visitId},{});
    const first={visitId,requestId:randomUUID(),cartItems:items};
    const host='http://127.0.0.1:'+port+'/api/';
    const headers=actor=>({'content-type':'application/json',...(actor.auth&&{authorization:'Bearer '+actor.auth}),
        ...(actor.visitToken&&{'x-table-visit-token':actor.visitToken})});
    const send=(path,data,actor)=>fetch(host+path,{method:'POST',body:JSON.stringify(data),
        headers:headers(actor),signal:AbortSignal.timeout(12000)});
    // Disconnect the client only after the API commits. Never retry a payment automatically.
    async function loseReply(path,data,actor,status){
        const proxy=require('node:http').createServer(async(req,res)=>{
            req.resume();
            try{
                const upstream=await send(path,data,actor);
                await upstream.text();
                if(upstream.status!==status)return res.writeHead(502).end();
                res.destroy();
            }catch{res.writeHead(503).end();}
        });
        proxy.listen(0,'127.0.0.1');
        await once(proxy,'listening');
        try{
            await assert.rejects(fetch('http://127.0.0.1:'+proxy.address().port,{method:'POST',
                signal:AbortSignal.timeout(15000)}),{name:'TypeError'});
        }finally{proxy.close();}
    }
    await loseReply(qr,first,{visitToken},202);
    await restart();
    await post(qr,first,{visitToken},202);
    const queue=(await api('tables/qr-approvals',200,b)).filter(x=>x.visit.table.id===table.id);
    assert.equal(queue.length,1);
    assert.equal(await stock(),900);
    const {orderId}=await api(base+'/visit/qr-approvals/'+queue[0].id,200,{...b,method:'PATCH',body:{approve:true}});
    const more={...first,requestId:randomUUID()};
    await loseReply(qr,more,{visitToken},201);
    const second=await post(qr,more,{visitToken});
    assert.equal(await stock(),700);
    const orderIds=[orderId,second.id];
    for(const id of orderIds)for(const orderStatus of ['COOKING','COMPLETED']){
        await api('orders/'+id,200,{...a,method:'PUT',body:{orderStatus}});
    }
    const checkout=base+'/visit/checkout';
    const partial={orderIds,visitId,expectedDue:100000,amount:30000,paymentMethod:'CASH'};
    const crashing=await restart(true);
    const exited=once(crashing,'exit');
    await assert.rejects(send(checkout,partial,b),{name:'TypeError'});
    assert.equal((await exited)[0],58);
    await restart();
    assert.equal(await db.payment.count({where:{orderId:{in:orderIds}}}),0);
    assert.equal((await report()).totalRevenue,before.totalRevenue);
        await loseReply(checkout,partial,b,200);
    await restart();
    await post(checkout,partial,b,409);
    const current=await api(qr+'/visits/'+visitId+'/orders',200,{visitToken});
    assert.deepEqual(current.bill,{total:100000,paid:30000,due:70000});
    const final={...partial,expectedDue:70000,amount:70000,paymentMethod:'BANK'};
    const attempts=await Promise.all([a,b].map(actor=>send(checkout,final,actor)));
    assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
    const receipt=await api(base+'/history/'+visitId,200,b);
    assert.equal(receipt.orders.flatMap(o=>o.payments).reduce((s,p)=>s+p.amount,0),100000);
    assert.equal(receipt.orders.length,2);
    const start=Date.now();
    const sales=await Promise.all(Array.from({length:20},async(_,i)=>{
        const body={items,paymentMethod:'CASH',isPaid:true,requestId:randomUUID()};
        const actor=i%2?a:b;
        const response=await send('orders/pos',body,actor);
        return {status:response.status,body,actor,result:await response.json()};
    }));
    const ok=sales.filter(r=>r.status===201);
    t.diagnostic('58 POS: '+ok.length+' accepted, '+sales.filter(r=>r.status===409).length+' conflicts, '+(Date.now()-start)+' ms');
    assert.equal(ok.length,7);
    assert.equal(sales.filter(r=>r.status===409).length,13);
    assert.equal(await stock(),0);
    assert.equal((await post('orders/pos',ok[0].body,ok[0].actor)).id,ok[0].result.id);
    const ids=orderIds.concat(ok.map(r=>r.result.id));
    assert.equal(new Set(ids).size,9);
    assert.equal(await db.order.count({where:{items:{some:{menuId:dish.id}}}}),9);
    assert.equal(await db.stockMove.count({where:{ingredientId:ing.id,kind:'SALE'}}),9);
    assert.equal(await db.payment.count({where:{orderId:{in:ids}}}),10);
    const after=await report();
    assert.equal(after.totalOrders-before.totalOrders,9);
    assert.equal(after.totalRevenue-before.totalRevenue,450000);
    // The later demo batch must be counted as demo data too.
    await db.order.create({data:{posRequestId:'DEMO56-'+marker,totalPrice:50000,paymentStatus:'PAID',
        orderStatus:'COMPLETED',payments:{create:{amount:50000,status:'DIRECT_RECEIPT'}}}});
    assert.equal((await report()).demoOrders,after.demoOrders+1);
});

test('65: preorders join kitchen and alerts at service time, exact order lookup',async t=>{
    const {api,db,marker,password}=await startApi(t);
    const username=marker+'admin';
    await db.user.create({data:{username,role:'ADMIN',password:await bcrypt.hash(password,4)}});
    const auth=(await api('auth/login',200,{method:'POST',body:{username,password}})).token;
    const read=route=>api(route,200,{auth});
    const now=Date.now();
    const createdAt=new Date(now-86400000);
    const future=new Date(now+3600000);
    const booking=await db.reservation.create({data:{date:future,name:marker,phone:'0900000000',people:3}});
    const order=await db.order.create({data:{reservationId:booking.id,createdAt,orderStatus:'CONFIRMED'}});
    const kitchen=async()=> (await read('orders/kitchen')).find(row=>row.id===order.id);
    const alert=async()=> (await read('admin/notifications')).alerts.find(row=>row.kind==='order'&&row.id===order.id);
    assert.equal(await kitchen(),undefined);
    assert.equal(await alert(),undefined);
    const time=new Date(now-16*60000);
    await db.reservation.update({where:{id:booking.id},data:{date:time}});
    assert.equal(+new Date((await kitchen()).queuedAt),+time);
    assert.equal((await alert()).minutes,16);
    await db.reservation.update({where:{id:booking.id},data:{date:future}});
    await db.order.update({where:{id:order.id},data:{orderStatus:'COOKING',cookingStartedAt:time}});
    assert.ok(await kitchen());
    assert.equal(await alert(),undefined);
    const lookup=await read('orders?page=1&q=%23'+order.id);
    assert.deepEqual(lookup.orders.map(o=>o.id),[order.id]);
    await api('reservations/invalid/available?minutes=60',400,{auth});
});

test('66: five-role acceptance on the rehearsal dataset', {timeout:45000}, async t=>{
    const {db,api,marker}=await startApi(t);
    const {prepare66}=require('../prisma/demo66.cjs');
    const {accounts,table,dish,meat,booking}=await db.$transaction(tx=>prepare66(tx,marker),{timeout:20000});
    const roles={};
    for(const [role,{username,password}] of Object.entries(accounts)){
        const session=await api('auth/login',200,{method:'POST',body:{username,password}});
        assert.equal(session.user.role,role);
        roles[role]={auth:session.token};
    }
    const {ADMIN,CASHIER,STAFF,CHEF,CUSTOMER}=roles;
    const post=(path,body,as,status=200)=>api(path,status,{...as,body,method:'POST'});
    const put=(path,body,as,status=200)=>api(path,status,{...as,body,method:'PUT'});
    const base='tables/'+table.id, path='reservations/'+booking.id;
    const {day}=require('../src/utils/supply');
    const revenue=async()=> (await api('reports/revenue?from='+day(-1)+'&to='+day(1),200,ADMIN)).totalRevenue;
    const initial=await revenue();
    await api('admin/notifications',403,STAFF);
    await api('orders/kitchen',403,CUSTOMER);
    await post('shifts/open',{openingCash:100000},STAFF,403);
    const shift=await post('shifts/open',{openingCash:100000},CASHIER);
    await put(path,{status:'CONFIRMED'},STAFF);
    const slot={tableId:table.id,minutes:90};
    await put(path+'/schedule',slot,STAFF);
    const {seatedVisitId:visitId}=await put(path+'/arrival',slot,STAFF);
    assert.ok(visitId);
    const {code}=await api(base+'/qr-code',200,CASHIER);
    const qr=base+'/qr/'+code;
    assert.equal((await api(qr,200)).visitId,visitId);
    const {token:visitToken}=await post(qr+'/join',{visitId},{});
    const guest={...CUSTOMER,visitToken};
    const body=()=>({visitId,requestId:randomUUID(),cartItems:[{id:dish.id,quantity:1}]});
    const first=body();
    const stock=async()=> (await db.ingredient.findUnique({where:{id:meat.id}})).stock;
    await post(qr,first,guest,202);
    await post(qr,first,guest,202);
    assert.equal(await stock(),1000);
    const pending=(await api('tables/qr-approvals',200,CASHIER)).filter(r=>r.visit.table.id===table.id);
    assert.equal(pending.length,1);
    const decide=base+'/visit/qr-approvals/'+pending[0].id;
    const approve=as=>api(decide,as===STAFF?403:200,{...as,method:'PATCH',body:{approve:true}});
    await approve(STAFF);
    const {orderId}=await approve(CASHIER);
    assert.equal((await approve(CASHIER)).orderId,orderId);
    assert.equal(await stock(),850);
    const extra=body();
    const second=await post(qr,extra,guest,201);
    assert.equal((await post(qr,extra,guest,200)).id,second.id);
    assert.equal(await stock(),700);
    assert.ok((await api('admin/notifications',200,ADMIN)).alerts.some(a=>a.name===meat.name&&a.stock===700));
    const orderIds=[orderId,second.id];
    const group=qr+'/visits/'+visitId;
    const phone={visitToken:(await post(qr+'/join',{visitId},{})).token};
    const join=()=>post(group+'/participate',{},phone,202);
    const read=as=>api(group+'/orders',200,as);
    const save=(as,revision,plan,status=200)=>post(group+'/split',{revision,plan},as,status);
    const decideJoin=(id,approve)=>api(base+'/visit/qr-approvals/'+id,200,{...CASHIER,method:'PATCH',body:{approve}});
    const denied=await join();
    assert.equal((await join()).id,denied.id);
    assert.equal((await read(phone)).approval.joinOnly,true);
    assert.deepEqual((await read(phone)).orders,[]);
    await decideJoin(denied.id,false);
    assert.equal((await read(phone)).approval.status,'REJECTED');
    const {revision}=await read(guest);
    const plan={mode:'even',people:3};
    await save(phone,revision,plan,403);
    const member=await join();
    assert.equal((await decideJoin(member.id,true)).orderId,null);
    assert.equal(await stock(),700);
    const view=await read(phone);
    assert.equal(view.orders.length,2);
    assert.equal(view.bill.due,150000);
    await save(phone,revision,{...plan,people:21},400);
    await save(phone,revision,{...plan,due:1});
    await save(guest,revision,null,409);
    const updated=await read(guest);
    assert.deepEqual(updated.split,plan);
    const allocations=Object.fromEntries(view.orders.map(o=>['item-'+o.items[0].id,[1,0]]));
    const byItem={mode:'items',people:2,allocations};
    await save(guest,updated.revision,{...byItem,allocations:{}},400);
    await save(guest,updated.revision,byItem);
    assert.deepEqual((await read(phone)).split,byItem);
    const settle=(amount,expectedDue,paymentMethod,status=200)=>post(base+'/visit/checkout',{visitId,orderIds,amount,expectedDue,paymentMethod},CASHIER,status);
    await settle(150000,150000,'CASH',409);
    const kitchen=await api('orders/kitchen',200,CHEF);
    for(const id of orderIds){
        assert.ok(kitchen.some(o=>o.id===id&&o.table.name===table.name));
        for(const orderStatus of ['COOKING','COMPLETED'])await put('orders/'+id,{orderStatus},CHEF);
    }
    const collection={visitId,orderIds,amount:30000,expectedDue:150000,paymentMethod:'CASH'};
    await post(base+'/visit/checkout',{...collection,payer:21},CASHIER,400);
    await post(base+'/visit/checkout',{...collection,payer:2},CASHIER,409);
    await save(phone,(await read(phone)).revision,{mode:'custom',people:2,amounts:[50000,99999]},400);
    await save(phone,(await read(phone)).revision,{mode:'custom',people:2,amounts:[50000,100000]});
    const collected=await post(base+'/visit/checkout',{...collection,payer:2,beneficiary:1},CASHIER);
    assert.equal(collected.ledger.rows[0].paid,30000);
    const correction={visitId,paymentId:collected.orders[0].payments[0].id,seat:2,previous:1,reason:'Wrong seat'};
    await post(base+'/visit/members',correction,CASHIER,403);
    const health = await api('admin/health',200,ADMIN);
    assert.equal(health.release,'77');
    assert.equal(health.database.ok,true);
    const beforeCorrection=await read(phone);
    assert.deepEqual(beforeCorrection.ledger.rows.slice(0,2).map(r=>r.target-r.paid),[20000,100000]);
    await post(base+'/visit/members',{...correction,seat:1},ADMIN,400);
    await post(base+'/visit/members',correction,ADMIN);
    await post(base+'/visit/members',correction,ADMIN,409);
    const synced=await read(guest);
    assert.equal(synced.bill.due,120000);
    assert.equal(synced.ledger.available,true);
    assert.deepEqual(synced.ledger.rows.slice(0,2).map(r=>r.target-r.paid),[50000,70000]);
    assert.deepEqual((await read(phone)).ledger.rows,synced.ledger.rows);
    await save(phone,beforeCorrection.revision,null,409);
    await post(base+'/visit/checkout',{...collection,expectedDue:120000,payer:1,version:beforeCorrection.ledger.version},CASHIER,409);
    await save(phone,synced.revision,{mode:'custom',people:2,amounts:[10000,110000]});
    await post(base+'/visit/members',{...correction,previous:2,seat:1},ADMIN,409);
    assert.equal((await read(phone)).bill.due,120000);
    const unchanged = await read(phone);
    assert.deepEqual(unchanged.split.amounts,[10000,110000]);
    assert.equal(unchanged.ledger.rows[1].paid,30000);
    await save(phone,unchanged.revision,null);
    assert.deepEqual((await read(phone)).payerTotals,{'2':30000});
    const newcomers=await Promise.all(Array.from({length:5},async()=>{
        const device={visitToken:(await post(qr+'/join',{visitId},{})).token};
        return post(group+'/participate',{},device,202);
    }));
    assert.equal(new Set(newcomers.map(r=>r.id)).size,5);
    assert.equal((await read(phone)).split,null);
    await post(base+'/visit/members',{visitId,revoke:member.id},CASHIER);
    assert.deepEqual((await read(phone)).orders,[]);
    await settle(30000,150000,'CASH',409);
    assert.equal(await revenue()-initial,30000);
    const points=async()=> (await api('loyalty/me',200,CUSTOMER)).points;
    assert.equal(await points(),0);
    await settle(120000,120000,'BANK');
    assert.equal(await db.tableGuestApproval.count({where:{visitId,status:'PENDING'}}),0);
    await settle(120000,120000,'BANK',409);
    assert.equal(await revenue()-initial,150000);
    assert.equal(await points(),15);
    assert.equal((await api('orders/mine',200,CUSTOMER)).length,2);
    assert.equal((await db.table.findUnique({where:{id:table.id}})).status,'EMPTY');
    assert.equal((await db.reservation.findUnique({where:{id:booking.id}})).status,'COMPLETED');
    await save(phone,revision,plan,409);
    await post(qr,body(),guest,409);
    const {active}=await api('shifts',200,CASHIER);
    assert.equal(active.totals.BANK,120000);
    assert.equal(active.expectedCash,130000);
    assert.equal(active.receiptCount,3);
    assert.equal((await post('shifts/close',{id:shift.id,countedCash:130000,receiptCount:3},CASHIER)).difference,0);
});

test('68: outside receipts, seating capacity, inventory pagination, arrivals and notification sync',async t=>{
    const {db,api,marker}=await startApi(t);
    const {prepare66}=require('../prisma/demo66.cjs');
    const {accounts,table,dish,booking}=await db.$transaction(tx=>prepare66(tx,marker),{timeout:20000});
    async function login({username,password}){
        return {auth:(await api('auth/login',200,{method:'POST',body:{username,password}})).token};
    }
    const admin=await login(accounts.ADMIN), second=await login(accounts.ADMIN), cashier=await login(accounts.CASHIER);
    const get=path=>api(path,200,admin);
    const receipt={requestId:randomUUID(),items:[{id:dish.id,quantity:1}],isPaid:true,paymentMethod:'CASH'};
    assert.equal((await api('shifts/status',200,cashier)).active,false);
    await api('orders/pos',409,{...cashier,method:'POST',body:receipt});
    await api('shifts/open',200,{...cashier,method:'POST',body:{openingCash:0}});
    const order=await api('orders/pos',201,{...cashier,method:'POST',body:receipt});
    assert.equal((await db.order.findUniqueOrThrow({where:{id:order.id}})).orderStatus,'CONFIRMED');
    // Historical unassigned receipt fixture.
    await db.payment.updateMany({where:{orderId:order.id},data:{shiftId:null}});
    const report=(await api('shifts',200,cashier)).outside;
    assert.equal(report.total,dish.price);
    assert.equal(report.rows[0].orderId,order.id);
    assert.equal(report.rows[0].cashierId,accounts.CASHIER.id);
    const dest=await db.table.create({data:{name:marker+'target',capacity:4}});
    const seat=(id,guestCount,status=200)=>api('tables/'+id,status,{...cashier,method:'PUT',body:{status:'OCCUPIED',guestCount}});
    await seat(table.id,2.5,400);
    await seat(table.id,5,409);
    await seat(table.id,3);
    await seat(dest.id,2);
    const read=id=>get('tables/'+id+'/visit');
    const from=await read(table.id),to=await read(dest.id);
    const merge=status=>api('tables/'+table.id+'/visit/transfer',status,{...cashier,method:'POST',
        body:{targetId:dest.id,visitId:from.visitId,targetVisitId:to.visitId}});
    await merge(409);
    assert.equal((await read(table.id)).guestCount,3);
    assert.equal((await read(dest.id)).guestCount,2);
    await db.table.update({where:{id:dest.id},data:{capacity:5}});
    await merge(200);
    assert.equal((await read(dest.id)).guestCount,5);
    const stock=Array.from({length:27},(_,i)=>({name:marker+'-item'+i,stock:i,minimum:1,unit:'g',unitCost:20}));
    await db.ingredient.createMany({data:stock});
    await db.menu.createMany({data:stock.map(({name})=>({name,category:'DoAn',price:100,image:'local'}))});
    for(const tab of [0,1]){
        const path='inventory?tab='+tab+'&q='+marker+'-item';
        const page=await get(path),next=await get(path+'&page=2');
        assert.equal(page.total,27);
        const field=tab?'menus':'ingredients';
        assert.equal(page[field].length,25);
        assert.equal(next[field].length,2);
        assert.equal(page.totalValue,next.totalValue);
        assert.equal(page.moves.length,0);
        if(!tab)assert.equal((await get(path+'&low=true')).total,2);
    }
    for(const tab of [2,3,4,5])await get('inventory?tab='+tab);
    const full=await get('inventory');
    const first=await get('inventory?tab=0');
    assert.ok(Math.abs(first.totalValue-full.ingredients.reduce((n,i)=>n+i.stockValue,0))<0.01);
    assert.equal(first.lowCount,full.ingredients.filter(i=>i.available<=i.minimum).length);
    await db.reservation.update({where:{id:booking.id},data:{status:'CONFIRMED'}});
    const alert=async()=> (await get('admin/notifications')).alerts.find(a=>a.kind==='booking'&&a.id===booking.id);
    const soon=await alert();
    assert.equal(soon.phase,'soon');
    const path='admin/notifications/read';
    const mark={method:'PUT',body:{keys:[soon.key,soon.key,'fake']}};
    await api(path,403,{...cashier,...mark});
    await api(path,204,{...admin,...mark});
    const {seen}=await api('admin/notifications',200,second);
    assert.deepEqual(seen,[soon.key]);
    await db.reservation.update({where:{id:booking.id},data:{date:new Date(Date.now()-16*60000)}});
    assert.equal((await alert()).phase,'release');
    assert.deepEqual((await get('admin/notifications')).seen,[]);
    await db.reservation.update({where:{id:booking.id},data:{status:'NO_SHOW'}});
    assert.equal(await alert(),undefined);
});

test('69: stale POS, concurrent guest edits and scoped spreadsheet',async t=>{
    const {db,api,marker}=await startApi(t);
    const {accounts,table,dish,meat}=await db.$transaction(tx=>require('../prisma/demo66.cjs').prepare66(tx,marker));
    async function login({username,password}){
        return {auth:(await api('auth/login',200,{method:'POST',body:{username,password}})).token};
    }
    const a=await login(accounts.ADMIN),c=await login(accounts.CASHIER);
    const path='tables/'+table.id,visit=path+'/visit';
    const open=async()=>{
        await api(path,200,{...a,method:'PUT',body:{status:'OCCUPIED',guestCount:2}});
        return (await api(visit,200,c)).visitId;
    };
    const old=await open();
    const pos={tableId:table.id,expectedVisitId:old,items:[{id:dish.id,quantity:1}],isPaid:false,paymentMethod:'CASH',requestId:randomUUID()};
    await api(visit+'/checkout',200,{...a,method:'POST',body:{visitId:old,expectedDue:0,amount:0,paymentMethod:'CASH',orderIds:[]}});
    const send=(body,status)=>api('orders/pos',status,{...c,method:'POST',body});
    await send(pos,409);
    const current=await open();
    await send(pos,409);
    await send({...pos,expectedVisitId:null},409);
    assert.equal((await api(visit,200,c)).orders.length,0);
    const edit=(guestCount,status)=>api(visit+'/guests',status,{...c,method:'PATCH',body:{visitId:current,expectedGuests:2,guestCount}});
    await edit(5,409);
    await edit(3,200);
    await edit(4,409);
    assert.equal((await api(visit,200,c)).guestCount,3);
    assert.equal(await db.staffActivity.count({where:{actorId:accounts.CASHIER.id,action:'TABLE_GUESTS'}}),1);
    const live={...pos,expectedVisitId:current};
    const first=await send(live,201);
    assert.equal((await send(live,200)).id,first.id);
    await api('shifts/open',200,{...c,method:'POST',body:{openingCash:0}});
    const legacy=await send({...pos,requestId:randomUUID(),tableId:null,expectedVisitId:null,isPaid:true},201);
    await db.payment.updateMany({where:{orderId:legacy.id},data:{shiftId:null}});
    const today=require('../src/utils/supply').day();
    const query='?method=CASH&from='+today+'&to='+today+'&staff='+accounts.CASHIER.id;
    assert.equal((await api('shifts'+query,200,a)).outside.total,dish.price);
    assert.equal((await api('shifts?method=BANK',200,c)).outside.total,0);
    await api('shifts?from=2026-02-30',400,a);
    const response=await fetch('http://127.0.0.1:'+(process.env.TEST_PORT||5564)+'/api/shifts/outside.xlsx'+query,{headers:{authorization:'Bearer '+a.auth}});
    assert.equal(response.status,200);
    const book=new (require('exceljs').Workbook)();
    await book.xlsx.load(await response.arrayBuffer());
    assert.equal(book.worksheets[0].getCell('F3').value,dish.price);
    const result=await api('inventory?tab=5&q=absent'+marker+'&keep='+meat.id,200,a);
    assert.equal(result.ingredients.length,1);
    assert.equal(result.ingredients[0].id,meat.id);
    assert.equal(result.matches.length,0);
});

test('payOS: bill, amount checks, signed callback, retry and manual checkout', async t=>{
    const {api,db,marker,password}=await startApi(t,true);
    const username=marker+'-payos';
    await db.user.create({data:{role:'CASHIER',username,password:await bcrypt.hash(password,4)}});
    const {token:auth}=await api('auth/login',200,{method:'POST',body:{username,password}});
    const table=await db.table.create({data:{name:marker,capacity:2,status:'OCCUPIED'}});
    const {id:visitId}=await db.tableVisit.create({data:{tableId:table.id}});
    const order=await db.order.create({data:{tableVisitId:visitId,tableId:table.id,totalPrice:42000,orderStatus:'COMPLETED'}});
    const route='tables/'+table.id+'/visit/';
    const body={visitId,expectedDue:42000,orderIds:[order.id]};
    const options={auth,method:'POST',body};
    await api(route+'payos',401,{method:'POST',body});
    await api(route+'payos',409,{...options,body:{...body,expectedDue:1}});
    await api(route+'payos',409,options);
    await api('shifts/open',200,{auth,method:'POST',body:{openingCash:0}});
    const bill=await api(route+'payos',200,options);
    assert.equal((await api(route+'payos',200,options)).code,bill.code);
    await api(route+'checkout',409,{...options,body:{...body,paymentMethod:'CASH'}});
    const data={paymentLinkId:'local'+bill.code,orderCode:Number(bill.code),currency:'VND',code:'00',
        amount:42000,reference:'local',accountNumber:'demo',transactionDateTime:'local',description:'demo',desc:'ok'};
    const sdk=new (require('@payos/node').PayOS)({clientId:'local',apiKey:'local',checksumKey:'local'});
    const signature=await sdk.crypto.createSignatureFromObj(data,'local');
    const callback=(signature,status)=>api('payment/payos/webhook',status,{method:'POST',body:{data,signature}});
    await callback('invalid',400);
    assert.equal(await db.payment.count({where:{orderId:order.id}}),0);
    await Promise.all([callback(signature,200),callback(signature,200)]);
    assert.equal(await db.payment.count({where:{orderId:order.id,status:'TABLE_RECEIPT',amount:42000}}),1);
    const summary=await api(route.slice(0,-1),200,{auth});
    assert.equal(summary.orders[0].paymentStatus,'PAID');
    assert.equal(summary.payos.bill,null);
    const extra=await db.order.create({data:{tableVisitId:visitId,tableId:table.id,totalPrice:20000,orderStatus:'COMPLETED'}});
    const next=await api(route+'payos',200,{...options,body:{visitId,expectedDue:20000,orderIds:[order.id,extra.id]}});
    const mismatch=await api(route+'payos/'+next.code+'/check',200,options);
    assert.equal(mismatch.status,'REVIEW');
    assert.equal(await db.payment.count({where:{orderId:extra.id}}),0);
    await api(route+'checkout',409,{...options,body:{visitId,expectedDue:20000,orderIds:[order.id,extra.id],paymentMethod:'CASH'}});
});
