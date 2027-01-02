const recordActivity = require('../utils/recordActivity');
const { requireShift } = require('../utils/cashShift');
const { kitchenWait } = require('../utils/kitchenWait');
const { soldOut, createStockOrder, requirements } = require('../utils/inventory');
const { createHash, randomUUID } = require('node:crypto');
const { qrCartSchema, configuredChoices, customize } = require('../utils/qrChoices');
const { quoteCart, OrderError } = require('../utils/orderValidation');
const { checkPendingApprovals, tableCode, validTableCode, lockTable, activeVisit, openVisit, closeVisit, notifyTable, visitToken, deviceFromVisitToken, notifyVisit } = require('../utils/tableVisits');
const prisma = require('../db');
const payos = require('./payosController');
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function handle(handler) {
    return async (req, res) => {
        try {
            const id = Number(req.params.id);
            if (req.params.id !== undefined && (!Number.isSafeInteger(id) || id < 1 || id > 2147483647)) {
                throw new OrderError(400, 'Mã bàn không hợp lệ.');
            }
            await handler(req, res, id);
        } catch (err) {
            if (!(err instanceof OrderError)) console.error('Table visit:', err);
            res.status(err.status || 500).json({ message: err.status ? err.message : 'Không thể xử lý lượt phục vụ.' });
        }
    };
}

exports.qr = handle(async (req, res, id) => {
    const table = await prisma.table.findUnique({ where: { id } });
    if (!table) throw new OrderError(404, 'Không tìm thấy bàn.');
    res.json({ code: tableCode(id) });
});

exports.menu = handle(async (req, res, id) => {
    if (!validTableCode(id, req.params.code)) throw new OrderError(404, 'Mã QR không hợp lệ.');
    const table = await prisma.table.findUnique({ where: { id }, select: { name: true, capacity:true } });
    if (!table) throw new OrderError(404, 'Không tìm thấy bàn.');
    const visit = await activeVisit(prisma, id);
    const menu = await prisma.menu.findMany({ where: { isAvailable: true }, select: { id: true, name: true, category: true, price: true, image: true, recipe:{select:{variant:true}} }, orderBy: [{ category: 'asc' }, { name: 'asc' }] });
    const unavailable = await soldOut(prisma);
    const wait = visit && await kitchenWait(prisma);
    res.set('Cache-Control', 'no-store').json({ table, visitId: visit?.id ?? null, waitMinutes:wait?.next, fallback:wait?.fallback, menu: menu.filter(item => !unavailable.has(item.id)).map(item => {const {recipe,...row}=item;return {...row,options:configuredChoices(item)};}) });
});

exports.join = handle(async (req, res, id) => {
    if (!validTableCode(id, req.params.code)) throw new OrderError(404, 'Mã QR không hợp lệ.');
    const { visitId } = req.body;
    const visit = await activeVisit(prisma, id);
    if (!visit || visit.id !== visitId) throw new OrderError(409, 'Lượt phục vụ đã thay đổi. Hãy tải lại trang.');
    res.set('Cache-Control', 'no-store').json({ token: visitToken(visit.id, randomUUID()) });
});

exports.resolveGuestVisit = async (visitId, token) => {
    if (typeof visitId !== 'string' || !uuid.test(visitId) || !deviceFromVisitToken(visitId, token)) return null;
    return prisma.tableVisit.findFirst({ where: { id: visitId, closedAt: null }, select: { id: true, tableId: true, guestCount:true, sharedSplit: true } });
};

function deviceApproval(tx, visitId, deviceId, details = false) {
    return tx.tableGuestApproval.findFirst({
        where: { visitId, deviceId }, orderBy: { id: 'desc' },
        select: { id: true, status: true, orderId: true, items:details, totalPrice:details }
    });
}

const receipts = {
    where: { status: 'TABLE_RECEIPT' },
    select: { id:true, payerSeat:true, beneficiary:true, collectionId:true, amount: true, orderInfo: true, bankCode: true, createdAt: true },
    orderBy: { id: 'asc' }
};

// Keep payer numbers stable across new split proposals and partial receipts.
const {splitEvenly, payableLines, splitByItems} = require('../utils/tableShares');

function nickname(value) {
    if (value == null || value === '') return null;
    if (typeof value !== 'string' || value.length > 40 || /[\x00-\x1f]/.test(value))
        throw new OrderError(400, 'Tên khách không hợp lệ.');
    return value.trim() || null;
}

function receiptSeat(r) {
    return r.payerSeat ?? Number(r.orderInfo?.match(/#seat=(\d+)$/)?.[1] || 0);
}

function shares(plan, open) {
    if (!plan) return null;
    const lines = payableLines(open.map(o => ({...o, paidAmount:paidAmount(o)})));
    const due = lines.reduce((sum,l)=>sum+l.amount,0);
    if (plan.mode === 'even') return splitEvenly(due,plan.people);
    if (plan.mode === 'items') return splitByItems(lines,plan.allocations,plan.people).totals;
    if (!Array.isArray(plan.amounts) || plan.amounts.length !== plan.people ||
        !plan.amounts.every(n=>Number.isSafeInteger(n) && n>=0 && n<=due) ||
        plan.amounts.reduce((a,b)=>a+b,0)!==due) throw new OrderError(400,'Tổng phân bổ chưa khớp hóa đơn.');
    return plan.amounts;
}

async function ledger(tx, visit, orders) {
    if (!visit) return {};
    const members = await tx.tableGuestApproval.findMany({
        where:{visitId:visit.id,status:{in:['APPROVED','REVOKED']}},
        select:{id:true,seat:true,nickname:true,status:true}, orderBy:{id:'asc'}
    });
    const seats = new Set(members.map(m=>m.seat));
    let next = 1;
    for(const member of members){
        if(member.seat) continue;
        while(seats.has(next)) next++;
        member.seat=next++;
    }
    const receipts = orders.filter(o=>o.orderStatus!=='FAILED').flatMap(o=>o.payments);
    const saved = visit.sharedSplit;
    const due = orders.filter(o=>o.orderStatus!=='FAILED').reduce((s,o)=>s+o.totalPrice-paidAmount(o),0);
    const size = Math.max(visit.guestCount || 1, members.length, saved?.amounts?.length || 0,
        ...members.map(m=>m.seat || 0), ...receipts.map(receiptSeat), ...receipts.map(r=>r.beneficiary||0));
    const rows = Array.from({length:size},(_,i)=>{
        const seat=i+1;
        const member=members.find(m=>m.seat===seat);
        const paid=receipts.filter(r=>(r.beneficiary??receiptSeat(r))===seat).reduce((s,r)=>s+r.amount,0);
        return {seat, name:member?.nickname, paid, target:(saved?.amounts?.[i]??0)+(saved?.baseline?.[i]??0)};
    });
    const available = !!saved?.amounts && rows.every(r=>r.target>=r.paid) &&
        rows.reduce((s,r)=>s+r.target-r.paid,0)===due;
    return {members: members.filter(m=>m.status==="APPROVED"), rows, available, version:saved?.version ?? null};
}

exports.manageMember = handle(async(req,res,id)=>{
    const {visitId, revoke, paymentId, seat, previous, reason}=req.body;
    await prisma.$transaction(async tx=>{
        await lockTable(tx,id);
        const visit=await activeVisit(tx,id);
        if(!visit || visit.id!==visitId) throw new OrderError(409,'Bàn đã thay đổi.');
        if(revoke){
            const changed=await tx.tableGuestApproval.updateMany({where:{visitId,id:revoke,status:'APPROVED'},data:{status:'REVOKED'}});
            if(!changed.count) throw new OrderError(409,'Thành viên đã thay đổi.');
            await recordActivity(tx,req.user,'TABLE_REVOKE',id,{visitId,revoke});
        }else{
            if(req.user.role!=='ADMIN') throw new OrderError(403,'Cần quản trị viên.');
            const orders=await visitOrders(tx,visitId);
            const row=orders.flatMap(o=>o.payments).find(r=>r.id===paymentId);
            if(!row || (row.beneficiary??receiptSeat(row))!==previous) throw new OrderError(409,'Phiếu thu đã thay đổi.');
            const state=await ledger(tx,visit,orders);
            if(!Number.isInteger(seat)||seat<0||seat>state.rows.length||!nickname(reason))
                throw new OrderError(400,'Kiểm tra người nhận và lý do.');
            if (seat === previous) throw new OrderError(400,'Người nhận chưa thay đổi.');
            const recipient = state.rows[seat - 1];
            if (recipient && state.available && row.amount > recipient.target - recipient.paid)
                throw new OrderError(409,'Phiếu thu vượt phần còn thiếu của người nhận.');
            // Invalidate any pending checkout or split based on the old credits.
            if (visit.sharedSplit) {
                await tx.tableVisit.update({where:{id:visitId},data:{
                    sharedSplit:{...visit.sharedSplit,version:randomUUID()}
                }});
            }
            await tx.payment.update({where:{id:paymentId},data:{beneficiary:seat}});
            await recordActivity(tx,req.user,'TABLE_REALLOCATE',id,{visitId,paymentId,previous,seat,reason});
        }
    });
    notifyTable(req.app.get('socketio'),await prisma.table.findUnique({where:{id}}));
    notifyServiceRequest(req.app.get('socketio'),visitId);
    res.json({ok:true});
});

function payerTotals(orders) {
    const totals = {};
    for (const order of orders) {
        if (order.orderStatus === 'FAILED') continue;
        for (const receipt of order.payments) {
            const key = receiptSeat(receipt);
            totals[key] = (totals[key] || 0) + receipt.amount;
        }
    }
    return totals;
}

function paidAmount(order) {
    if (order.paymentStatus === 'PAID') return order.totalPrice;
    return order.payments.reduce((sum, receipt) => sum + receipt.amount, 0);
}

// The split is a proposal. Only checkout can record receipts.
function billState(visit, orders) {
    const open = orders.filter(o => o.orderStatus !== 'FAILED' && o.totalPrice > paidAmount(o));
    const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
    const billKey = digest([visit.id, visit.tableId, open.map(o => [
        o.id, o.totalPrice, paidAmount(o), o.items.map(i => [i.id, i.quantity, i.price])
    ])]);
    const saved = visit.sharedSplit;
    return {
        open, billKey, revision: digest([billKey, saved?.version]),
        split: saved?.billKey === billKey ? saved.plan : null
    };
}

function validatePlan(plan, open) {
    if (plan === null) return null;
    const { mode, people, allocations } = plan || {};
    if (!Number.isInteger(people) || people < 2 || people > 20)
        throw new OrderError(400, 'Chọn từ 2 đến 20 người.');
    if (mode === 'custom') return {mode,people,amounts:plan.amounts};
    if (mode === 'even') return { mode, people };
    const lines = open.flatMap(o => o.items.length
        ? o.items.map(i => ['item-' + i.id, i.quantity]) : [['order-' + o.id, 1]]);
    if (mode !== 'items' || !allocations || Array.isArray(allocations) ||
        Object.keys(allocations).length !== lines.length || !lines.every(([key, quantity]) => {
            const counts = allocations[key];
            return Array.isArray(counts) && counts.length === people &&
                counts.every(n => Number.isSafeInteger(n) && n >= 0 && n <= quantity) &&
                counts.reduce((sum, n) => sum + n, 0) === quantity;
        })) throw new OrderError(400, 'Vui lòng chia đủ số phần của từng món.');
    return { mode, people, allocations };
}

function guestAction(action) {
    return handle(async (req, res, id) => {
        if (!validTableCode(id, req.params.code)) throw new OrderError(404, 'Mã QR không hợp lệ.');
        const { visitId } = req.params;
        const device = uuid.test(visitId) && deviceFromVisitToken(visitId, req.headers['x-table-visit-token']);
        if (!device) throw new OrderError(403, 'Phiên gọi món không hợp lệ.');
        const result = await prisma.$transaction(async tx => {
            const table = await lockTable(tx, id);
            const visit = await activeVisit(tx, id);
            if (visit?.id !== visitId || table.status !== 'OCCUPIED') throw new OrderError(409, 'Lượt phục vụ đã kết thúc.');
            const review = await deviceApproval(tx, visitId, device, true);
            return action(tx, visit, device, review, req.body);
        }, { isolationLevel: 'ReadCommitted' });
        if (result.changed) notifyServiceRequest(req.app.get('socketio'), visitId);
        res.status(result.status).json(result.data);
    });
}

// An empty request is membership only. The normal QR cart schema requires at least one dish.
exports.participate = guestAction(async (tx, visit, deviceId, review, body) => {
    if (review?.status === 'PENDING' && !review.items.length)
        return { status: 202, data: { id: review.id } };
    if (review && !['REVOKED','REJECTED'].includes(review.status)) throw new OrderError(409, 'Yêu cầu đã được ghi nhận.');
    const visitId = visit.id;
    if (await tx.tableGuestApproval.count({ where: { visitId, status: 'PENDING' } }) >= 12)
        throw new OrderError(429, 'Bàn có nhiều yêu cầu chờ. Vui lòng báo thu ngân.');
    const row = await tx.tableGuestApproval.create({ data: {
        visitId, deviceId, nickname:nickname(body?.nickname), requestId: randomUUID(), requestHash: createHash('sha256').update('join').digest('hex'),
        items: [], totalPrice: 0
    } });
    return { status: 202, changed: true, data: { id: row.id } };
});

exports.shareSplit = guestAction(async (tx, visit, device, review, body) => {
    if (review?.status !== 'APPROVED') throw new OrderError(403, 'Cần thu ngân duyệt tham gia bàn.');
    const orders = await visitOrders(tx, visit.id);
    const { revision, open, billKey } = billState(visit, orders);
    if (!open.length || body?.revision !== revision)
        throw new OrderError(409, 'Hóa đơn hoặc cách chia đã thay đổi. Hãy kiểm tra lại.');
    const plan = validatePlan(body.plan, open);
    const amounts = shares(plan,open);
    const state = await ledger(tx,visit,orders);
    const baseline = state.rows.map(r=>r.paid);
    await tx.tableVisit.update({ where: { id: visit.id }, data: {
        sharedSplit: { billKey, version: randomUUID(), plan, amounts, baseline }
    } });
    return { status: 200, changed: true, data: { split: plan } };
});

exports.guestOrders = handle(async (req, res, id) => {
    if (!validTableCode(id, req.params.code)) throw new OrderError(404, 'Mã QR không hợp lệ.');
    const visit = await exports.resolveGuestVisit(req.params.visitId, req.headers['x-table-visit-token']);
    if (visit?.tableId !== id) throw new OrderError(403, 'Lượt gọi món đã hết hiệu lực.');
    const deviceId = deviceFromVisitToken(visit.id, req.headers['x-table-visit-token']);
    const review = await deviceApproval(prisma, visit.id, deviceId, true);
    const approval = review && {id:review.id,status:review.status,orderId:review.orderId};
    if (review && review.items.length === 0) approval.joinOnly = true;
    if (review?.status === 'PENDING' && !approval.joinOnly) {
        // Only the submitting device sees its pending request, separate from the shared bill.
        const menu = await prisma.menu.findMany({where:{id:{in:review.items.map(i=>i.id)}},select:{id:true,name:true}});
        const names = new Map(menu.map(m=>[m.id,m.name]));
        approval.totalPrice = review.totalPrice;
        approval.items = review.items.map(i=>({id:i.id,name:names.get(i.id),quantity:i.quantity,note:i.displayNote??i.note}));
    }
    if (approval?.status !== 'APPROVED') {
        return res.set('Cache-Control', 'no-store').json({
            approval, orders: [], bill: { total: 0, paid: 0, due: 0 }, pendingRequests: []
        });
    }
    const orders = await prisma.order.findMany({
        where: { tableVisitId: visit.id },
        orderBy: { id: 'asc' },
        select: { payments: receipts, id: true, totalPrice: true, orderStatus: true, paymentStatus: true, items: { orderBy: { id: 'asc' }, select: {
            id: true, note: true, quantity: true, price: true, menu: { select: { name: true } }
        } } }
    });
    const { revision, split } = billState(visit, orders);
    const wait = await kitchenWait(prisma);
    const bill = orders.reduce((totals, order) => {
        if (order.orderStatus !== 'FAILED') {
            totals.total += order.totalPrice;
            totals.paid += paidAmount(order);
        }
        return totals;
    }, { total: 0, paid: 0 });
    const requests = await prisma.tableServiceRequest.findMany({
        where: { visitId: visit.id, resolvedAt: null }, select: { kind: true }
    });
    res.set('Cache-Control', 'no-store').json({
        approval, revision, split, ledger:await ledger(prisma,visit,orders), payerTotals: payerTotals(orders), waitMinutes:wait.next, fallback:wait.fallback,
        orders: orders.map(order => {
            const { payments, ...publicOrder } = order;
            return { ...publicOrder, waitMinutes:wait.remaining.get(order.id), paidAmount: paidAmount(order) };
        }),
        bill: { ...bill, due: bill.total - bill.paid }, pendingRequests: requests.map(request => request.kind)
    });
});

function notifyServiceRequest(io, visitId) {
    notifyVisit(io, visitId);
    io.to('operations').emit('table_service_requests_updated');
}

exports.requestService = handle(async (req, res, id) => {
    if (!validTableCode(id, req.params.code)) throw new OrderError(404, 'Mã QR không hợp lệ.');
    const { visitId } = req.params;
    const { kind } = req.body;
    if (!['SERVICE', 'PAYMENT'].includes(kind)) throw new OrderError(400, 'Yêu cầu không hợp lệ.');
    const deviceId = uuid.test(visitId) && deviceFromVisitToken(visitId, req.headers['x-table-visit-token']);
    if (!deviceId) throw new OrderError(403, 'Phiên gọi món không hợp lệ.');

    const { request, created } = await prisma.$transaction(async tx => {
        await lockTable(tx, id);
        const visit = await activeVisit(tx, id);
        if (visit?.id !== visitId) throw new OrderError(409, 'Lượt phục vụ đã kết thúc.');
        if ((await deviceApproval(tx, visitId, deviceId))?.status !== 'APPROVED') {
            throw new OrderError(403, 'Vui lòng chờ thu ngân duyệt đơn đầu tiên.');
        }
        const pending = await tx.tableServiceRequest.findFirst({ where: { visitId, kind, resolvedAt: null } });
        if (pending) return { request: pending, created: false };
        const recent = await tx.tableServiceRequest.findFirst({
            where: { visitId, kind, resolvedAt: { gt: new Date(Date.now() - 60_000) } }, select: { id: true }
        });
        if (recent) throw new OrderError(429, 'Yêu cầu vừa được xử lý. Vui lòng đợi 1 phút trước khi gửi lại.');
        const request = await tx.tableServiceRequest.create({ data: { visitId, kind } });
        return { request, created: true };
    });
    if (created) notifyServiceRequest(req.app.get('socketio'), visitId);
    res.status(created ? 201 : 200).json({ id: request.id, kind: request.kind });
});

exports.pendingRequests = handle(async (req, res) => {
    const requests = await prisma.tableServiceRequest.findMany({
        where: { resolvedAt: null, visit: { closedAt: null } },
        select: { id: true, kind: true, requestedAt: true, visit: { select: {
            table: { select: { id: true, name: true } }
        } } },
        orderBy: { requestedAt: 'asc' }
    });
    res.set('Cache-Control', 'no-store').json(requests);
});

exports.resolveRequest = handle(async (req, res, id) => {
    const requestId = Number(req.params.requestId);
    if (!Number.isSafeInteger(requestId) || requestId < 1 || requestId > 2147483647) {
        throw new OrderError(400, 'Mã yêu cầu không hợp lệ.');
    }
    const visitId = await prisma.$transaction(async tx => {
        await lockTable(tx, id);
        const visit = await activeVisit(tx, id);
        if (!visit) throw new OrderError(409, 'Lượt phục vụ đã kết thúc.');
        const request = await tx.tableServiceRequest.findUnique({ where: { id: requestId } });
        if (request?.visitId !== visit.id) throw new OrderError(404, 'Không tìm thấy yêu cầu của bàn.');
        if (!request.resolvedAt) {
            await tx.tableServiceRequest.update({ where: { id: requestId }, data: { resolvedAt: new Date() } });
        }
        return visit.id;
    });
    notifyServiceRequest(req.app.get('socketio'), visitId);
    res.json({ id: requestId });
});

exports.send = handle(async (req, res, id) => {
    if (!validTableCode(id, req.params.code)) throw new OrderError(404, 'Mã QR không hợp lệ.');
    const { visitId, requestId, cartItems, expectedTotal } = req.body;
    const customerId = req.user?.role === 'CUSTOMER' ? req.user.id : null;
    if (typeof visitId !== 'string' || typeof requestId !== 'string' || !uuid.test(visitId) || !uuid.test(requestId)) {
        throw new OrderError(400, 'Lượt phục vụ hoặc mã gửi đơn không hợp lệ.');
    }
    const { error, value } = qrCartSchema.validate(cartItems);
    if (error) throw new OrderError(400, 'Giỏ hàng hoặc số lượng không hợp lệ.');
    const normalized = value.map(({ id, quantity, note, choices }) => ({ id, quantity, ...(note && { note }), ...(choices && { choices }) })).sort((a, b) => a.id - b.id);
    const requestHash = createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
    const deviceId = deviceFromVisitToken(visitId, req.headers['x-table-visit-token']);
    if (!deviceId) throw new OrderError(403, 'Phiên gọi món không hợp lệ.');
    const result = await prisma.$transaction(async tx => {
        const table = await lockTable(tx, id);
        const visit = await activeVisit(tx, id);
        if (visit?.id !== visitId || table.status !== 'OCCUPIED') throw new OrderError(409, 'Lượt phục vụ đã đóng.');
        const key = { tableVisitId_requestId: { tableVisitId: visitId, requestId } };
        const review = await tx.tableGuestApproval.findUnique({ where: { visitId_requestId: { visitId, requestId } } });
        if (review) {
            if (review.deviceId !== deviceId || review.requestHash !== requestHash) throw new OrderError(409, 'Mã gửi đã được dùng.');
            return { id: review.orderId, approval: review.status, created: false };
        }
        const approval = await deviceApproval(tx, visitId, deviceId);
        if (approval?.status === 'PENDING') throw new OrderError(409, 'Đơn đầu tiên đang chờ thu ngân duyệt.');
        if (approval?.status !== 'APPROVED') {
            const queued = await tx.tableGuestApproval.count({ where: { visitId, status: 'PENDING' } });
            if (queued >= 12) throw new OrderError(429, 'Bàn có nhiều đơn chờ. Vui lòng báo thu ngân.');
            const { totalPrice, orderItems } = await quoteCart(tx, normalized, customize);
            if (expectedTotal !== undefined && expectedTotal !== totalPrice) return { priceChanged: true };
            await requirements(tx, orderItems, normalized);
            await tx.tableGuestApproval.create({
                data: { visitId, deviceId, customerId, nickname:nickname(req.body.nickname), requestId, requestHash, items: normalized.map((item, i) => ({ ...item, displayNote: orderItems[i].note })), totalPrice }
            });
            return { approval: 'PENDING', created: true };
        }
        const existing = await tx.order.findUnique({ where: key });
        if (existing) {
            if (existing.requestHash !== requestHash) throw new OrderError(409, 'Mã gửi đã được dùng cho giỏ khác.');
            return { id: existing.id, approval: 'APPROVED', created: false };
        }
        const { totalPrice, orderItems } = await quoteCart(tx, normalized, customize);
        if (expectedTotal !== undefined && expectedTotal !== totalPrice) return { priceChanged: true };
        const order = await createStockOrder(tx, {
            data: { userId: customerId, tableId: id, tableVisitId: visitId, requestId, requestHash, totalPrice,
                orderStatus: 'CONFIRMED', items: { create: orderItems } }
        }, normalized);
        return { id: order.id, approval: 'APPROVED', created: true };
    }, { isolationLevel: 'ReadCommitted' });
    if (result.priceChanged) return res.status(409).json({
        code: 'QR_PRICE_CHANGED', message: 'Giá đã thay đổi. Vui lòng kiểm tra lại giỏ hàng.'
    });
    if (result.created) {
        const io = req.app.get('socketio');
        io.to('operations').emit('qr_order_received');
        if (result.id) io.to('staff').emit('new_order', { id: result.id });
        if (result.id && customerId) io.to('user_' + customerId).emit('order_status_updated', { id:result.id });
        notifyServiceRequest(io, visitId);
    }
    res.status(result.approval === 'PENDING' ? 202 : result.created ? 201 : 200)
        .json({ id: result.id ?? null, approval: result.approval });
});

// A device keeps its private ticket across retries. The public QR alone cannot claim it.
function openingKey(req,id) {
    const secret=req.headers['x-table-visit-token'];
    if (!validTableCode(id,req.params.code) || !uuid.test(secret || ''))
        throw new OrderError(403,'Mã yêu cầu không hợp lệ.');
    return createHash('sha256').update(id+':'+secret).digest('hex');
}
const expired = row => row.status==='PENDING' && row.openingUntil && row.openingUntil <= new Date();

exports.requestOpening = handle(async(req,res,id)=>{
    const key=openingKey(req,id);
    const {guestCount,cartItems,expectedTotal}=req.body;
    const {error,value}=qrCartSchema.validate(cartItems);
    if(error || !Number.isSafeInteger(guestCount) || guestCount<1 || !Number.isSafeInteger(expectedTotal))
        throw new OrderError(400,'Kiểm tra số khách và giỏ hàng.');
    const name=nickname(req.body.nickname);
    const requestHash=createHash('sha256').update(JSON.stringify([value,guestCount,name,expectedTotal])).digest('hex');
    const result=await prisma.$transaction(async tx=>{
        const table=await lockTable(tx,id);
        const existing=await tx.tableGuestApproval.findUnique({where:{openingKey:key}});
        if(existing){
            if(existing.requestHash!==requestHash)throw new OrderError(409,'Yêu cầu đã thay đổi.');
            return {id:existing.id};
        }
        if(table.status!=='EMPTY'||await activeVisit(tx,id))throw new OrderError(409,'Bàn đã mở. Hãy kiểm tra lại giỏ hàng.');
        if(guestCount>table.capacity)throw new OrderError(400,'Bàn không đủ ghế.');
        const now=new Date();
        const count=await tx.tableGuestApproval.count({where:{openingTableId:id,status:'PENDING',openingUntil:{gt:now}}});
        if(count>=12)throw new OrderError(429,'Bàn có nhiều yêu cầu chờ. Vui lòng báo thu ngân.');
        const {totalPrice,orderItems}=await quoteCart(tx,value,customize);
        if(totalPrice!==expectedTotal)throw new OrderError(409,'Giá đã thay đổi. Vui lòng kiểm tra lại giỏ hàng.');
        await requirements(tx,orderItems,value);
        const row=await tx.tableGuestApproval.create({data:{
            openingTableId:id,openingKey:key,openingGuests:guestCount,openingUntil:new Date(+now+900000),
            requestId:randomUUID(),deviceId:randomUUID(),requestHash,nickname:name,totalPrice,
            customerId:req.user?.role==='CUSTOMER'?req.user.id:null,
            items:value.map((item,i)=>({...item,displayNote:orderItems[i].note}))
        }});
        return {id:row.id,created:true};
    },{isolationLevel:'ReadCommitted'});
    if(result.created){
        const io=req.app.get('socketio');
        io.to('operations').emit('qr_order_received');
        io.to('operations').emit('table_service_requests_updated');
    }
    res.status(202).json({id:result.id});
});

exports.openingStatus = handle(async(req,res,id)=>{
    const row=await prisma.tableGuestApproval.findUnique({where:{openingKey:openingKey(req,id)},
        select:{status:true,openingUntil:true,deviceId:true,id:true,visit:{select:{id:true,closedAt:true,tableId:true}}}});
    if(!row)throw new OrderError(404,'Không tìm thấy yêu cầu.');
    if(expired(row))return res.json({status:'EXPIRED'});
    if(row.status!=='APPROVED')return res.json({status:row.status,id:row.id});
    if(!row.visit || row.visit.closedAt || row.visit.tableId!==id)return res.json({status:'ENDED'});
    res.json({status:'APPROVED',visitId:row.visit.id,token:visitToken(row.visit.id,row.deviceId)});
});

exports.pendingApprovals = handle(async (req, res) => {
    const queue = await prisma.tableGuestApproval.findMany({
        where: { status:'PENDING', ...(req.user.role==='STAFF'?{openingKey:{not:null}}:{}),
            AND:[
                {OR:[{openingUntil:null},{openingUntil:{gt:new Date()}}]},
                {OR:[{visit:{closedAt:null}},{visitId:null,openingTableId:{not:null}}]}
            ]
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true, nickname:true, items: true, totalPrice: true, createdAt: true,
            openingGuests:true,openingTable:{select:{id:true,name:true}},
            visit: { select: { table: { select: { id: true, name: true } } } } }
    });
    const ids = [...new Set(queue.flatMap(row => row.items.map(item => item.id)))];
    const menu = await prisma.menu.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    const names = new Map(menu.map(item => [item.id, item.name]));
    res.set('Cache-Control', 'no-store').json(queue.map(row => ({
        ...row, opening:!row.visit, visit:row.visit||{table:row.openingTable}, joinOnly: !row.items.length, items: row.items.map(item => ({ ...item, note: item.displayNote ?? item.note, name: names.get(item.id) || 'Món đã xóa' }))
    })));
});

exports.decideApproval = handle(async (req, res, id) => {
    const approvalId = Number(req.params.approvalId);
    const { approve } = req.body;
    if (!Number.isSafeInteger(approvalId) || approvalId < 1 || typeof approve !== 'boolean') {
        throw new OrderError(400, 'Yêu cầu duyệt không hợp lệ.');
    }
    const result = await prisma.$transaction(async tx => {
        const table=await lockTable(tx, id);
        let active = await activeVisit(tx, id);
        const review = await tx.tableGuestApproval.findUnique({ where: { id: approvalId } });
        if (!review || (review.visitId ? active?.id!==review.visitId : review.openingTableId!==id))
            throw new OrderError(409, 'Lượt phục vụ đã kết thúc.');
        if(req.user.role==='STAFF' && !review.openingKey)throw new OrderError(403,'Cần quyền thu ngân.');
        if(expired(review))throw new OrderError(409,'Yêu cầu mở bàn đã hết hạn.');
        const status = approve ? 'APPROVED' : 'REJECTED';
        if (review.status === status) return { visitId: review.visitId, orderId: review.orderId, created: false };
        if (review.status !== 'PENDING') throw new OrderError(409, 'Yêu cầu đã được xử lý.');
        const opening=!review.visitId;
        if(opening && approve){
            if(active || table.status!=='EMPTY')throw new OrderError(409,'Bàn đã được mở.');
            active=await openVisit(tx,id,null,review.openingGuests,true);
            review.visitId=active.id;
            await recordActivity(tx,req.user,'QR_OPEN',id,{guestCount:review.openingGuests,approvalId});
        }
        let orderId = null;
        if (approve && review.items.length) {
            const { totalPrice, orderItems } = await quoteCart(tx, review.items, customize);
            if (totalPrice !== review.totalPrice) throw new OrderError(409, 'Giá món đã thay đổi. Hãy từ chối và nhờ khách gửi lại.');
            const order = await createStockOrder(tx, {
                data: { userId: review.customerId, tableId: id, tableVisitId: review.visitId, requestId: review.requestId, requestHash: review.requestHash,
                    totalPrice, orderStatus: 'CONFIRMED', items: { create: orderItems } }
            }, review.items);
            orderId = order.id;
        }
        const used = !approve ? [] : await tx.tableGuestApproval.findMany({where:{visitId:active.id,status:{in:["APPROVED","REVOKED"]}},select:{seat:true}});
        const seat = approve ? 1 + Math.max(used.length,...used.map(m=>m.seat||0)) : null;
        await tx.tableGuestApproval.update({ where: { id: review.id }, data: { status, orderId, seat } });
        return { visitId: review.visitId, orderId, customerId:review.customerId, created: Boolean(orderId),
            opened: opening && approve ? {...table,status:'OCCUPIED'} : null };
    }, { isolationLevel: 'ReadCommitted' });
    const io = req.app.get('socketio');
    if(result.opened)notifyTable(io,result.opened);
    if (result.created) io.to('staff').emit('new_order', { id: result.orderId });
    if (result.created && result.customerId) io.to('user_' + result.customerId).emit('order_status_updated', { id:result.orderId });
    notifyServiceRequest(io, result.visitId);
    res.json({ orderId: result.orderId });
});

function visitOrders(tx, tableVisitId) {
    return tx.order.findMany({ where: { tableVisitId }, orderBy: { id: 'asc' }, select: {
        payments: receipts, id: true, totalPrice: true, discount: true, voucherCode: true, orderStatus: true, paymentStatus: true, paymentMethod: true,
        items: { orderBy: { id: 'asc' }, select: { id: true, note: true, quantity: true, price: true, menu: { select: { name: true } } } }
    } });
}

exports.changeGuests=handle(async(req,res,id)=>{
    const {visitId,guestCount,expectedGuests}=req.body;
    if(!Number.isSafeInteger(guestCount)||guestCount<1)throw new OrderError(400,'Số khách không hợp lệ.');
    const table=await prisma.$transaction(async tx=>{
        const locked=await lockTable(tx,id);
        const visit=await activeVisit(tx,id);
        if(!visit||visit.id!==visitId||visit.guestCount!==expectedGuests)
            throw new OrderError(409,'Lượt phục vụ đã thay đổi. Vui lòng kiểm tra lại.');
        if(guestCount>locked.capacity)throw new OrderError(409,'Bàn không đủ ghế.');
        if(guestCount!==expectedGuests){
            await tx.tableVisit.update({where:{id:visitId},data:{guestCount}});
            await recordActivity(tx,req.user,'TABLE_GUESTS',id,{visitId,before:expectedGuests,after:guestCount});
        }
        return locked;
    });
    notifyTable(req.app.get('socketio'),table);
    res.json({visitId,guestCount});
});

exports.summary = handle(async (req, res, id) => {
    const visit = await activeVisit(prisma, id);
    const orders = visit ? await visitOrders(prisma, visit.id) : [];
    res.set('Cache-Control', 'no-store').json({ visitId: visit?.id ?? null, payos:await payos.summary(visit?.id), guestCount:visit?.guestCount ?? 0, ledger:await ledger(prisma,visit,orders), payerTotals: payerTotals(orders), orders });
});

exports.checkout = handle(async (req, res, id) => {
    const { visitId, orderIds, expectedDue, paymentMethod, payer = 0 } = req.body;
    if (!Number.isInteger(payer) || payer < 0 || payer > 2147483647) throw new OrderError(400, 'Số người trả không hợp lệ.');
    if (typeof visitId !== 'string' || !uuid.test(visitId) || !Array.isArray(orderIds) || !Number.isSafeInteger(expectedDue) || !['CASH', 'BANK', 'MOMO'].includes(paymentMethod)) {
        throw new OrderError(400, 'Thông tin thanh toán lượt phục vụ không hợp lệ.');
    }
    const result = await prisma.$transaction(async tx => {
        const table = await lockTable(tx, id);
        const visit = await activeVisit(tx, id);
        if (visit?.id !== visitId) throw new OrderError(409, 'Lượt phục vụ đã thay đổi.');
        await tx.$queryRaw`SELECT id FROM \`Order\` WHERE tableVisitId = ${visit.id} FOR UPDATE`;
        const orders = await visitOrders(tx, visit.id);
        const due = orders.filter(order => order.orderStatus !== 'FAILED' && order.paymentStatus !== 'PAID')
            .reduce((sum, order) => sum + order.totalPrice - paidAmount(order), 0);
        await require('../utils/tableVisits').noPendingPayos(tx, visitId);
        if (due !== expectedDue) throw new OrderError(409, 'Số tiền đã thay đổi. Vui lòng kiểm tra lại hóa đơn.');
        if (JSON.stringify(orders.map(order => order.id)) !== JSON.stringify(orderIds)) {
            throw new OrderError(409, 'Có đơn mới. Vui lòng kiểm tra lại hóa đơn.');
        }
        if (orders.some(order => order.paymentMethod === 'VNPAY' && order.paymentStatus !== 'PAID' && order.orderStatus !== 'FAILED')) {
            throw new OrderError(409, 'Bàn còn đơn chờ đối soát VNPAY.');
        }
        const amount = req.body.amount ?? due;
        if (!Number.isSafeInteger(amount) || amount < 0 || amount > due || (!amount && due)) {
            throw new OrderError(400, 'Số tiền thu không hợp lệ.');
        }
        if (amount === due && orders.some(order => !['COMPLETED', 'FAILED'].includes(order.orderStatus))) {
            throw new OrderError(409, 'Bàn còn đơn chưa hoàn tất. Kiểm tra với bếp trước khi trả bàn.');
        }
        const state=await ledger(tx,visit,orders);
        const beneficiary=req.body.beneficiary??payer;
        if(!Number.isInteger(beneficiary)||beneficiary<0||Math.max(payer,beneficiary)>state.rows.length)
            throw new OrderError(400,'Người thanh toán không thuộc bàn.');
        if(req.body.version!==undefined && req.body.version!==state.version)
            throw new OrderError(409,'Phương án chia đã thay đổi.');
        const person=state.rows[beneficiary-1];
        if(person && state.available && amount>person.target-person.paid)
            throw new OrderError(409,'Vượt phần còn thiếu. Kiểm tra lại cách chia.');
        const collectionId=req.body.collectionId??randomUUID();
        if(typeof collectionId!=='string'||!uuid.test(collectionId)) throw new OrderError(400,'Mã lần thu không hợp lệ.');
        if(orders.some(o=>o.payments.some(p=>p.collectionId===collectionId)))
            throw new OrderError(409,'Phiếu thu đã ghi nhận. Hãy tải lại hóa đơn.');
        const shiftId = amount ? await requireShift(tx,req.user.id) : null;
        let remaining = amount;
        for (const order of orders) {
            if (order.orderStatus === 'FAILED' || order.paymentStatus === 'PAID') continue;
            const outstanding = order.totalPrice - paidAmount(order);
            const applied = Math.min(remaining, outstanding);
            if (applied > 0) {
                await tx.payment.create({ data: {
                    orderId: order.id, payerSeat:payer, beneficiary, collectionId, amount: applied, bankCode: paymentMethod,
                    cashierId:req.user.id, shiftId, status: 'TABLE_RECEIPT', orderInfo: 'Thu tại bàn · ' + req.user.id + (payer ? ' #seat=' + payer : '')
                } });
                remaining -= applied;
            }
            if (applied === outstanding) {
                const mixed = order.payments.some(receipt => receipt.bankCode !== paymentMethod);
                await tx.order.update({ where: { id: order.id }, data: {
                    paymentStatus: 'PAID', paymentMethod: mixed ? 'MIXED' : paymentMethod
                } });
            }
        }
        const owners = await tx.order.findMany({where:{tableVisitId:visitId,userId:{not:null}},select:{userId:true}});
        const guests = new Set(owners.map(o=>o.userId));
        if (amount === due) {
            const reservations = await tx.reservation.findMany({where:{seatedVisitId:visitId,userId:{not:null}},select:{userId:true}});
            for (const row of reservations) guests.add(row.userId);
        }
        await recordActivity(tx,req.user,amount<due?'TABLE_PARTIAL':'TABLE_CLOSE',id,{amount,method:paymentMethod,remaining:due-amount});
        if (amount < due) return { guests, table, orders: await visitOrders(tx, visit.id), closed: false };
        const closedTable = await closeVisit(tx, id, visit);
        await tx.reservation.updateMany({where:{seatedVisitId:visit.id,status:'CONFIRMED'},data:{status:'COMPLETED'}});
        return { guests, closed: true, table: closedTable, orders: await visitOrders(tx, visit.id), name: table.name };
    }, { isolationLevel: 'ReadCommitted' });
    const io = req.app.get('socketio');
    notifyTable(io, result.table);
    for (const guest of result.guests) {
        const audience=io.to('user_' + guest);
        audience.emit('order_status_updated', {});
        if(result.closed) audience.emit('reservation_status_updated', {});
    }
    delete result.guests;
    if (result.closed) io.to('operations').emit('reservation_status_updated', {});
    notifyServiceRequest(io, visitId);
    res.json({ ...result, ledger:await ledger(prisma,await prisma.tableVisit.findUnique({where:{id:visitId}}),result.orders), payerTotals: payerTotals(result.orders) });
});

exports.history = handle(async (req, res, id) => {
    const visits = await prisma.tableVisit.findMany({ where: { tableId: id, closedAt: { not: null }, orders: { some: {} } },
        select: { id: true, closedAt: true }, orderBy: { closedAt: 'desc' }, take: 20 });
    res.json(visits);
});

exports.receipt = handle(async (req, res, id) => {
    const visit = await prisma.tableVisit.findFirst({ where: { id: req.params.visitId, tableId: id, closedAt: { not: null } } });
    if (!visit) throw new OrderError(404, 'Không tìm thấy hóa đơn lượt phục vụ.');
    const orders = await visitOrders(prisma, visit.id);
    res.json({ visitId: visit.id, closed: true, closedAt: visit.closedAt, orders, ledger:await ledger(prisma,visit,orders), payerTotals: payerTotals(orders) });
});

exports.transfer = handle(async (req, res, id) => {
    const { targetId, visitId, targetVisitId } = req.body;
    if (!Number.isSafeInteger(targetId) || targetId === id || !uuid.test(visitId)) {
        throw new OrderError(400, 'Chọn bàn khác để chuyển.');
    }
    const result = await prisma.$transaction(async tx => {
        const locked = new Map();
        for (const key of [id, targetId].sort((a, b) => a - b)) locked.set(key, await lockTable(tx, key));
        const source = await activeVisit(tx, id);
        const target = await activeVisit(tx, targetId);
        if (source?.id !== visitId || (target?.id ?? null) !== targetVisitId) {
            throw new OrderError(409, 'Lượt phục vụ đã thay đổi. Kiểm tra lại hai bàn.');
        }
        await require('../utils/tableVisits').noPendingPayos(tx, visitId);
        if (target) await checkPendingApprovals(tx, target.id);
        const guestCount = source.guestCount + (target?.guestCount ?? 0);
        if (req.body.expectedGuests!==undefined && req.body.expectedGuests!==guestCount)
            throw new OrderError(409, 'Số khách đã thay đổi. Vui lòng kiểm tra lại hai bàn.');
        if (guestCount > locked.get(targetId).capacity) throw new OrderError(409, 'Bàn đích không đủ chỗ cho ' + guestCount + ' khách.');
        const destination = target
            ? await tx.tableVisit.update({where:{id:target.id},data:{guestCount}})
            : await openVisit(tx, targetId, null, guestCount);
        const booking = await tx.reservation.findUnique({ where: { seatedVisitId: visitId } });
        if (booking) {
            const other = await tx.reservation.findUnique({ where: { seatedVisitId: destination.id } });
            const table = await tx.table.findUnique({ where: { id: targetId } });
            const conflict = await tx.reservation.findFirst({ where: {
                scheduledTableId: targetId, status: 'CONFIRMED', seatedVisitId: null,
                date: { lt: booking.endAt || new Date(Date.now() + 90 * 60000) }, endAt: { gt: new Date() }
            } });
            if (conflict || other || table.capacity < booking.people) throw new OrderError(409, 'Bàn đích có lịch riêng hoặc không đủ chỗ.');
            await tx.reservation.update({ where: { id: booking.id }, data: {
                seatedVisitId: destination.id, scheduledTableId: targetId
            } });
        }
        // Preserve each party's separate seat numbers when combining visits.
        const offset = target ? (await ledger(tx,target,await visitOrders(tx,target.id))).rows.length : 0;
        const prior = await visitOrders(tx,visitId);
        const sourceMembers=await tx.tableGuestApproval.findMany({where:{visitId,status:{in:['APPROVED','REVOKED']}},orderBy:{id:'asc'}});
        const assigned=new Set(sourceMembers.map(m=>m.seat));
        let nextSeat=1;
        for(const m of sourceMembers.filter(m=>!m.seat)){
            while(assigned.has(nextSeat)) nextSeat++;
            await tx.tableGuestApproval.update({where:{id:m.id},data:{seat:nextSeat++}});
        }
        if(offset){
            for(const r of prior.flatMap(o=>o.payments)){
                const payer=receiptSeat(r), recipient=r.beneficiary??payer;
                await tx.payment.update({where:{id:r.id},data:{
                    payerSeat:payer ? offset+payer : 0, beneficiary:recipient ? offset+recipient : 0
                }});
            }
        }
        await tx.tableGuestApproval.updateMany({where:{visitId,status:{in:['APPROVED','REVOKED']}},
            data:{visitId:destination.id,seat:{increment:offset}}});
        await tx.order.updateMany({ where: { tableVisitId: visitId },
            data: { tableVisitId: destination.id, tableId: targetId } });
        const pending = await tx.tableServiceRequest.findMany({ where: { visitId, resolvedAt: null } });
        for (const request of pending) {
            const duplicate = await tx.tableServiceRequest.findFirst({
                where: { visitId: destination.id, kind: request.kind, resolvedAt: null }
            });
            await tx.tableServiceRequest.update({ where: { id: request.id },
                data: duplicate ? { resolvedAt: new Date() } : { visitId: destination.id }
            });
        }
        const oldTable = await closeVisit(tx, id, source);
        await recordActivity(tx,req.user,target?'TABLE_MERGE':'TABLE_TRANSFER',id,{fromTable:id,toTable:targetId});
        return { oldTable, destination, table: await tx.table.findUnique({ where: { id: targetId } }) };
    }, { isolationLevel: 'ReadCommitted' });
    const io = req.app.get('socketio');
    notifyTable(io, result.oldTable);
    notifyTable(io, result.table);
    notifyServiceRequest(io, visitId);
    notifyVisit(io, result.destination.id);
    io.to('operations').emit('reservation_status_updated', {});
    res.json({ table: result.table });
});

exports.payos = payos.endpoints({ visitOrders, paidAmount, notifyServiceRequest });
