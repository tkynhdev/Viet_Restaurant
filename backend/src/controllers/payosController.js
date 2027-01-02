const { randomInt, randomUUID } = require('node:crypto');
const prisma = require('../db');
const { lockTable, activeVisit, checkPendingApprovals, notifyTable } = require('../utils/tableVisits');
const { OrderError } = require('../utils/orderValidation');
const { lockShift, requireShift } = require('../utils/cashShift');
const record = require('../utils/recordActivity');

const keys = ['PAYOS_CLIENT_ID','PAYOS_API_KEY','PAYOS_CHECKSUM_KEY'];
const enabled = keys.every(key => process.env[key]?.trim());
const client = enabled ? new (require('@payos/node').PayOS)({
    clientId: process.env.PAYOS_CLIENT_ID.trim(), apiKey: process.env.PAYOS_API_KEY.trim(),
    checksumKey: process.env.PAYOS_CHECKSUM_KEY.trim(), timeout: 8000, maxRetries: 0
}) : null;

function display(row) {
    const { code, amount, status, expiresAt } = row;
    return { code, amount, status, expiresAt, qr: status === 'PENDING' ? row.qr : undefined };
}

exports.summary = async id => {
    const row = id && await prisma.payosBill.findUnique({ where: { activeVisit: id } });
    return { enabled, bill: row ? display(row) : null };
};

function route(fn) {
    return async (req, res) => {
        res.set('Cache-Control','no-store');
        try {
            if (!client) throw new OrderError(503,'Chưa cấu hình payOS.');
            res.json(await fn(req));
        } catch (error) {
            if (error instanceof OrderError) return res.status(error.status).json({ message: error.message });
            console.warn('payOS reconciliation', error.name, Number(error.status) || 0);
            res.status(502).json({ message: 'Không xác minh được payOS. Kiểm tra lại trước khi thu tiền.' });
        }
    };
}

exports.endpoints = ({ visitOrders, paidAmount, notifyServiceRequest }) => {
    const balance = o => o.orderStatus === 'FAILED' ? 0 : o.totalPrice - paidAmount(o);
    const create = route(async req => {
        const tableId = Number(req.params.id);
        const { visitId, expectedDue, orderIds } = req.body || {};
        return prisma.$transaction(async tx => {
            await lockTable(tx, tableId);
            const visit = await activeVisit(tx, tableId);
            if (!visit || visit.id !== visitId) throw new OrderError(409,'Lượt phục vụ đã thay đổi.');
            const existing = await tx.payosBill.findUnique({ where:{ activeVisit:visitId } });
            if (existing) return display(existing);
            await checkPendingApprovals(tx, visitId);
            await tx.$queryRaw`SELECT id FROM \`Order\` WHERE tableVisitId = ${visitId} FOR UPDATE`;
            const orders = await visitOrders(tx, visitId);
            const amount = orders.reduce((sum, order) => sum + balance(order), 0);
            if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 2147483647 || amount !== expectedDue ||
                JSON.stringify(orders.map(o => o.id)) !== JSON.stringify(orderIds) ||
                orders.some(o => !['FAILED','COMPLETED'].includes(o.orderStatus) || (balance(o) && o.paymentMethod === 'VNPAY')))
                throw new OrderError(409,'Kiểm tra số tiền, trạng thái bếp và các đơn chờ đối soát.');
            const snapshot = orders.filter(balance).map(o => ({ id:o.id, amount:balance(o) }));
            const shiftId = await requireShift(tx, req.user.id);
            const orderCode = randomInt(100000000000, 1000000000000);
            const url = new URL('/', process.env.FRONTEND_URL || 'http://localhost:5173').href;
            const expiredAt = Math.floor(Date.now()/1000) + 600;
            // Serialize issuance with manual checkout. Expose the QR only after the commit.
            const link = await client.paymentRequests.create({
                orderCode, amount, description: 'BAN ' + orderCode, returnUrl:url, cancelUrl:url, expiredAt
            });
            if (link.orderCode !== orderCode || link.amount !== amount || link.currency !== 'VND' ||
                !link.paymentLinkId || !link.qrCode || link.status !== 'PENDING') throw Error('Invalid payment link');
            return display(await tx.payosBill.create({ data:{
                code:String(orderCode), linkId:link.paymentLinkId, tableId, visitId, activeVisit:visitId,
                amount, snapshot, shiftId, cashierId:req.user.id, qr:link.qrCode, expiresAt:new Date(expiredAt*1000)
            } }));
        }, { isolationLevel:'ReadCommitted', timeout:15000 });
    });

    async function reconcile(req, bill, remote) {
        if (remote.id !== bill.linkId || String(remote.orderCode) !== bill.code || remote.amount !== bill.amount)
            throw new OrderError(409,'Sai thông tin giao dịch payOS.');
        const result = await prisma.$transaction(async tx => {
            const table = await lockTable(tx, bill.tableId);
            const current = await tx.payosBill.findUniqueOrThrow({where:{code:bill.code}});
            if (current.status === 'PAID') return { row:current };
            const save = async (status, release = false) => ({
                table, row:await tx.payosBill.update({ where:{code:bill.code}, data:{
                    status, ...(release && {activeVisit:null,qr:''}), ...(status === 'PAID' && {paidAt:new Date()})
                } })
            });
            if (current.activeVisit !== bill.visitId) {
                if (remote.amountPaid > 0) return save('REVIEW');
                return {row:current};
            }
            if (['EXPIRED','CANCELLED'].includes(remote.status) && remote.amountPaid === 0 && current.status !== 'REVIEW')
                return save(remote.status,true);
            if (remote.status !== 'PAID') {
                if (remote.amountPaid > 0 || remote.status === 'UNDERPAID') return save('REVIEW');
                return {row:current};
            }
            if (remote.amountPaid !== bill.amount || remote.amountRemaining !== 0 ||
                (await activeVisit(tx,bill.tableId))?.id !== bill.visitId) return save('REVIEW');
            await tx.$queryRaw`SELECT id FROM \`Order\` WHERE tableVisitId = ${bill.visitId} FOR UPDATE`;
            const orders = await visitOrders(tx,bill.visitId);
            // Later orders remain due. Never credit a replacement visit or a changed line.
            for (const line of bill.snapshot) {
                const order = orders.find(o=>o.id === line.id);
                if (!order || order.orderStatus !== 'COMPLETED' || balance(order) !== line.amount) return save('REVIEW');
            }
            const actor = await tx.user.findUniqueOrThrow({where:{id:bill.cashierId},select:{id:true,username:true,role:true}});
            const shiftId = await lockShift(tx, actor.id);
            const collectionId = randomUUID();
            for (const line of bill.snapshot) {
                const order = orders.find(o=>o.id === line.id);
                await tx.payment.create({data:{
                    orderId:line.id, amount:line.amount, status:'TABLE_RECEIPT', bankCode:'BANK',
                    cashierId:actor.id, shiftId:shiftId === bill.shiftId ? shiftId : null,
                    payerSeat:0, beneficiary:0, collectionId, transactionNo:bill.linkId, orderInfo:'payOS ' + bill.code
                }});
                await tx.order.update({where:{id:line.id},data:{
                    paymentStatus:'PAID', paymentMethod:order.payments.some(p=>p.bankCode !== 'BANK')?'MIXED':'BANK'
                }});
            }
            await record(tx,actor,'PAYOS_RECEIPT',bill.tableId,{amount:bill.amount,code:bill.code});
            return save('PAID',true);
        },{isolationLevel:'ReadCommitted'});
        if (result.table) {
            const io = req.app.get('socketio');
            notifyTable(io,result.table);
            notifyServiceRequest(io,bill.visitId);
        }
        return display(result.row);
    }

    const lookup = cancel => route(async req => {
        const bill = await prisma.payosBill.findUnique({where:{code:req.params.code}});
        if (!bill || bill.tableId !== Number(req.params.id) || bill.visitId !== req.body?.visitId)
            throw new OrderError(404,'Không tìm thấy giao dịch của bàn.');
        if (!bill.activeVisit) return display(bill);
        let remote = await client.paymentRequests.get(bill.linkId);
        if (cancel && remote.id === bill.linkId && remote.status === 'PENDING' && remote.amountPaid === 0)
            remote = await client.paymentRequests.cancel(bill.linkId,'Cashier cancelled');
        return reconcile(req,bill,remote);
    });

    const webhook = route(async req => {
        let data;
        try { data = await client.webhooks.verify(req.body); }
        catch { throw new OrderError(400,'Chữ ký không hợp lệ.'); }
        const bill = await prisma.payosBill.findUnique({where:{code:String(data.orderCode)}});
        if (!bill) return { received:true }; // payOS channel verification sample
        if (data.paymentLinkId !== bill.linkId || data.currency !== 'VND' || data.code !== '00' ||
            !Number.isSafeInteger(data.amount) || data.amount <= 0)
            throw new OrderError(409,'Giao dịch không khớp.');
        if (bill.status === 'PAID') return {received:true};
        const remote = await client.paymentRequests.get(bill.linkId);
        const state = await reconcile(req,bill,remote);
        if (state.status === 'PENDING') throw new OrderError(503,'Chờ đối soát.');
        return {received:true};
    });
    return { create, check:lookup(false), cancel:lookup(true), webhook };
};
