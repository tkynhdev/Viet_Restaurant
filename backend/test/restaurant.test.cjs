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

test('restaurant workflow with five roles and a walk-in guest', { timeout: 90000 }, async t => {
    const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
    const secret = randomBytes(32).toString('hex');
    const marker = randomUUID().slice(0, 8);
    const password = 'LocalSmokeOnly123';
    const port = process.env.TEST_PORT || '5564';
    const child = spawn(process.execPath, ['--require', './test/fixtures/gemini.cjs', 'src/app.js'], {
        cwd: path.join(__dirname, '..'),
        env: {
            ...process.env, JWT_SECRET: secret, PORT: port, DATABASE_URL: process.env.TEST_DATABASE_URL, NODE_ENV: 'test',
            GEMINI_API_KEY: 'local-mock-key', PUBLIC_API_URL:'https://qa.example.invalid',
            VNP_URL: 'https://example.invalid/pay', VNP_RETURN_URL: 'http://localhost:5173/payment-result'
        },
        stdio: ['ignore', 'pipe', 'inherit']
    });
    t.after(async () => {
        if (child.exitCode === null) {
            const stopped = once(child, 'exit');
            child.kill();
            await stopped;
        }
        await db.$disconnect();
    });
    await new Promise((resolve, reject) => {
        child.on('error', reject);
        child.once('exit', code => reject(new Error('Backend exited with ' + code)));
        child.stdout.on('data', bytes => { if (bytes.toString().includes('Socket.IO')) resolve(); });
    });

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

    await t.test('cashier opens visit, guest uses QR and kitchen receives both orders', async () => {
        const pos = { items:cartItems, tableId:table.id, paymentMethod:'CASH', isPaid:false, requestId:randomUUID() };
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
        const waiting = await api(route, 202, { method:'POST', body, visitToken:phoneA.token });
        assert.equal(waiting.approval, 'PENDING');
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
        await api('orders/'+first.id, 200, { method:'PUT', auth:auth.CASHIER, body:{ paymentStatus:'PAID', orderStatus:'CONFIRMED' } });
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
            items:cartItems, tableId:table.id, paymentMethod:'CASH', isPaid:false, requestId:randomUUID()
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

    await t.test('partial receipts survive transfer and merge, retries cannot double charge', async () => {
        const authOptions = { auth:auth.CASHIER };
        const shift = await api('shifts/open',200,{...authOptions,method:'POST',body:{openingCash:50000}});
        const makeTable = suffix => db.table.create({ data:{ name:marker+suffix, capacity:6 } });
        const [a, b, c] = await Promise.all(['a','b','c'].map(makeTable));
        const pos = tableId => api('orders/pos', 201, { ...authOptions, method:'POST', body:{
            items:cartItems, tableId, paymentMethod:'CASH', isPaid:false, requestId:randomUUID()
        } });
        const revenue = () => api('reports/revenue?from=2000-01-01&to=2099-12-31', 200, { auth:auth.ADMIN });
        const before = await revenue();
        const first = await pos(a.id);
        const second = await pos(c.id);
        const path = table => 'tables/'+table.id+'/visit';
        const get = table => api(path(table), 200, authOptions);
        const post = (table, action, body, status=200) => api(path(table)+'/'+action, status, { ...authOptions, method:'POST', body });
        const { visitId } = await get(a);
        const body = { visitId, orderIds:[first.id], expectedDue:first.totalPrice, amount:10000, paymentMethod:'CASH' };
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
        const order = await api('orders', 201, { method:'POST', auth:auth.CUSTOMER, body:{ voucherCode:voucher.code, paymentMethod:'VNPAY', cartItems } });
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
        assert.equal((await api('payment/vnpay_return'+params,200)).status,'pending');
        assert.equal((await api('payment/vnpay_ipn'+params,200)).RspCode,'00');
        assert.equal((await api('payment/vnpay_ipn'+params,200)).RspCode,'02');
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
        const guest = await api('orders', 201, { method: 'POST', body: { paymentMethod: 'BANK', cartItems } });
        await check({ id: guest.id }, undefined, 404);
        const result = await check(guest);
        assert.equal(result.paymentStatus, 'UNPAID');
        assert.equal(result.userId, undefined);
        await api('orders/'+guest.id, 200, { method:'PUT', auth:auth.CASHIER, body:{ paymentStatus:'PAID', orderStatus:'CONFIRMED' } });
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
        const confirm = { method:'PUT', auth:auth.CASHIER, body:{ paymentStatus:'PAID' } };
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
        assert.ok(forecast.prompt.includes('['+today.date+']: '+today.revenue+'đ. '+report.totalOrders+' đơn thu đủ'));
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
        const count = 12;
        const tables = await Promise.all(Array.from({ length:count }, async (_, index) => {
            const table = await db.table.create({ data:{ name:marker+'rush'+index, capacity:4 } });
            const path = 'tables/'+table.id;
            await api(path, 200, { ...cashier, method:'PUT', body:{ status:'OCCUPIED' } });
            const { code } = await api(path+'/qr-code', 200, cashier);
            const route = path+'/qr/'+code;
            const { visitId } = await api(route, 200);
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
        await api('orders/'+order.id,200,{...cashier,method:'PUT',body:{paymentStatus:'PAID',orderStatus:'CONFIRMED'}});
        const {active} = await api('shifts',200,cashier);
        assert.equal(active.receiptCount,2);
        assert.equal(active.totals.BANK,menu.price);
        assert.equal(active.expectedCash,100000+menu.price);
        const close = {id,countedCash:active.expectedCash-1000,receiptCount:2};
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
