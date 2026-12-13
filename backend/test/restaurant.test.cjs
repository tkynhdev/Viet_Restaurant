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

test('restaurant workflow with five roles and a walk-in guest', { timeout: 30000 }, async t => {
    const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
    const secret = randomBytes(32).toString('hex');
    const marker = randomUUID().slice(0, 8);
    const password = 'LocalSmokeOnly123';
    const port = process.env.TEST_PORT || '5564';
    const child = spawn(process.execPath, ['--require', './test/fixtures/gemini.cjs', 'src/app.js'], {
        cwd: path.join(__dirname, '..'),
        env: {
            ...process.env, JWT_SECRET: secret, PORT: port, DATABASE_URL: process.env.TEST_DATABASE_URL, NODE_ENV: 'test',
            GEMINI_API_KEY: 'local-mock-key',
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

    async function api(route, status, { method = 'GET', body, auth } = {}) {
        const response = await fetch('http://127.0.0.1:' + port + '/api/' + route, {
            method, signal: AbortSignal.timeout(6000),
            headers: { 'content-type': 'application/json', ...(auth && { authorization: 'Bearer ' + auth }) },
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

    const menu = await db.menu.create({ data: { name: 'Món CI ' + marker, price: 35005, category: 'DoAn' } });
    const cartItems = [{ id: menu.id, quantity: 1 }];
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
        const second = await api(route, 201, { method:'POST', body:{ visitId, requestId:randomUUID(), cartItems } });
        const kitchen = await api('orders/kitchen', 200, { auth: auth.CHEF });
        await api('orders/kitchen', 403, { auth: auth.CASHIER });
        assert.ok(kitchen.some(order => order.id === first.id && order.table.name === table.name));
        assert.ok(kitchen.some(order => order.id === second.id && order.table.name === table.name));
        await api('tables/'+table.id+'/visit/checkout', 409, {
            method:'POST', auth:auth.CASHIER, body:{ visitId, orderIds:[first.id], expectedDue:first.totalPrice, paymentMethod:'BANK' }
        });
        await api('orders/'+first.id, 200, { method:'PUT', auth:auth.CASHIER, body:{ paymentStatus:'PAID', orderStatus:'CONFIRMED' } });
        await api('tables/'+table.id+'/visit/checkout', 409, {
            method:'POST', auth:auth.CASHIER, body:{ visitId, orderIds:[first.id, second.id], expectedDue:first.totalPrice+second.totalPrice, paymentMethod:'BANK' }
        });
        const closed = await api('tables/'+table.id+'/visit/checkout', 200, {
            method:'POST', auth:auth.CASHIER, body:{ visitId, orderIds:[first.id, second.id], expectedDue:second.totalPrice, paymentMethod:'BANK' }
        });
        assert.equal(closed.table.status, 'EMPTY');
        const receipt = await api('tables/'+table.id+'/history/'+visitId, 200, { auth:auth.CASHIER });
        assert.ok(receipt.orders.every(order => order.paymentStatus === 'PAID'));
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
        await act(a, 'schedule', 200);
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

    await t.test('voucher amount matches one VNPAY payment and review summary', async () => {
        const voucher = await api('vouchers', 201, { method:'POST', auth:auth.ADMIN, body: {
            code:marker, discountType:'PERCENT', discountValue:10, minOrderValue:0, usageLimit:1,
            expiryDate:new Date(Date.now()+600000).toISOString(), isActive:true, isPublic:true
        }});
        const privateOffer = await api('vouchers', 201, { method:'POST', auth:auth.ADMIN, body: {
            code:marker+'-PRIVATE', discountType:'FIXED', discountValue:1000, minOrderValue:0, usageLimit:null,
            expiryDate:new Date(Date.now()+600000).toISOString(), isActive:true
        }});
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

    await t.test('admin overview and reports use the Vietnam business date and exclude canceled orders', async () => {
        await db.order.createMany({ data: [
            { createdAt: new Date('2020-01-01T17:00:00Z'), totalPrice: 120000, paymentStatus: 'PAID', orderStatus: 'COMPLETED' },
            { createdAt: new Date('2020-01-02T17:00:00Z'), totalPrice: 70000, paymentStatus: 'PAID', orderStatus: 'COMPLETED' },
            { createdAt: new Date('2020-01-02T06:00:00Z'), totalPrice: 50000, paymentStatus: 'PAID', orderStatus: 'FAILED' }
        ] });
        const period = 'from=2020-01-02&to=2020-01-02';
        const report = await api('reports/revenue?' + period, 200, { auth: auth.ADMIN });
        assert.equal(report.totalRevenue, 120000);
        assert.equal(report.totalOrders, 1);
        assert.deepEqual(await api('reports/top-dishes?' + period, 200, { auth: auth.ADMIN }), []);
        await api('reports/revenue?from=2020-02-30&to=2020-03-01', 400, { auth: auth.ADMIN });
        const overview = await api('reports/overview', 200, { auth: auth.ADMIN });
        assert.equal(typeof overview.orders, 'number');
        await api('reports/overview', 403, { auth: auth.STAFF });

        const route = 'menu/' + menu.id + '/availability';
        await api(route, 403, { auth: auth.STAFF, method: 'PATCH', body: { isAvailable: false } });
        assert.equal((await api(route, 200, { auth: auth.ADMIN, method: 'PATCH', body: { isAvailable: false } })).isAvailable, false);
        assert.equal((await api(route, 200, { auth: auth.ADMIN, method: 'PATCH', body: { isAvailable: true } })).isAvailable, true);
    });

    await t.test('staff can check in/out, customer cannot and admin can see report', async () => {
        const { workDate } = await api('timekeeping/today',200,{ auth:auth.STAFF });
        await api('timekeeping/today',403,{ auth:auth.CUSTOMER });
        const data = await api('timekeeping',201,{ method:'POST', auth:auth.STAFF, body:{ action:'IN', workDate } });
        const checkout = await api('timekeeping',200,{ method:'POST', auth:auth.STAFF, body:{ action:'OUT', workDate } });
        assert.equal(checkout.record.id,data.record.id);
        assert.ok(checkout.record.checkOutTime);
        const [year,month] = workDate.split('-');
        const report = await api('timekeeping/summary?month='+month+'&year='+year,200,{ auth:auth.ADMIN });
        assert.ok(report.summary.some(row => row.username === marker+'-STAFF' && row.daysPresent === 1 && !row.missingCheckOut));
        const staff = users.find(account => account.role === 'STAFF');
        await api('auth/staff/'+staff.id, 200, { method:'PUT', auth:auth.ADMIN, body:{ isActive:false } });
        await api('timekeeping/today',403,{ auth:auth.STAFF });
        const revoked = jwt.decode(auth.STAFF);
        assert.equal(revoked.id,staff.id);
    });
});
