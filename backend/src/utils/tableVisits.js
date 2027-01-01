const { createHmac, timingSafeEqual } = require('node:crypto');
const { OrderError } = require('./orderValidation');

function tableCode(id) {
    return createHmac('sha256', process.env.TABLE_QR_SECRET || process.env.JWT_SECRET).update('table:' + id).digest('hex');
}

function validTableCode(id, code) {
    return typeof code === 'string' && /^[a-f0-9]{64}$/.test(code) &&
        timingSafeEqual(Buffer.from(code, 'hex'), Buffer.from(tableCode(id), 'hex'));
}

async function lockTable(tx, id) {
    if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) throw new OrderError(400, 'Mã bàn không hợp lệ.');
    const [table] = await tx.$queryRaw`SELECT id, name, capacity, status FROM \`Table\` WHERE id = ${id} FOR UPDATE`;
    if (!table) throw new OrderError(404, 'Không tìm thấy bàn.');
    return table;
}

const activeVisit = (tx, tableId) => tx.tableVisit.findFirst({ where: { tableId, closedAt: null } });

async function openVisit(tx, tableId, reservationId = null, guestCount = 1, fromQr = false) {
    if (!Number.isSafeInteger(guestCount) || guestCount < 1) throw new OrderError(400, 'Số khách phải là số nguyên dương.');
    const table = await tx.table.findUniqueOrThrow({where:{id:tableId}, select:{capacity:true}});
    if (guestCount > table.capacity) throw new OrderError(409, 'Số khách vượt sức chứa của bàn.');
    // The arrival flow checks its own exact interval while holding the table lock.
    if (!reservationId) {
        const now = new Date();
        const reserved = await tx.reservation.findFirst({
            where: {
                scheduledTableId: tableId, status: 'CONFIRMED', seatedVisitId: null,
                date: { lt: new Date(now.getTime() + 90 * 60000) }, endAt: { gt: now }
            },
            select: { id: true }
        });
        if (reserved) throw new OrderError(409, 'Bàn có lịch trong 90 phút tới. Chọn bàn khác hoặc đón khách từ lịch đặt.');
    }
    await tx.table.update({ where: { id: tableId }, data: { status: 'OCCUPIED' } });
    const visit=await tx.tableVisit.create({ data: { tableId, guestCount } });
    // Attach the other waiting devices to this visit, never auto-approve them.
    await tx.tableGuestApproval.updateMany({
        where:{openingTableId:tableId,visitId:null,status:'PENDING',openingUntil:{gt:new Date()}},
        data:fromQr?{visitId:visit.id}:{status:'REJECTED'}
    });
    return visit;
}

async function noPendingPayos(tx, visitId) {
    if (visitId && await tx.payosBill.findUnique({ where: { activeVisit: visitId } }))
        throw new OrderError(409, 'Bàn đang chờ payOS. Kiểm tra hoặc hủy mã trước khi tiếp tục.');
}

async function checkPendingApprovals(tx, visitId) {
    await noPendingPayos(tx, visitId);
    const pending = await tx.tableGuestApproval.findMany({
        where: { visitId, status: 'PENDING', OR:[{openingUntil:null},{openingUntil:{gt:new Date()}}] }, select: { items: true }
    });
    if (pending.some(row => row.items.length)) throw new OrderError(409, 'Hãy duyệt hoặc từ chối đơn QR đang chờ trước khi trả, đổi hoặc gộp bàn.');
}

async function closeVisit(tx, tableId, visit) {
    if (visit) {
        await checkPendingApprovals(tx, visit.id);
        await tx.tableGuestApproval.updateMany({
            where: { visitId: visit.id, status: 'PENDING' }, data: { status: 'REJECTED' }
        });
    }
    if (visit) await tx.tableVisit.update({ where: { id: visit.id }, data: { closedAt: new Date() } });
    return tx.table.update({ where: { id: tableId }, data: { status: 'EMPTY' } });
}

function notifyTable(io, table) {
    io.to('operations').emit('table_status_updated', table);
    io.to('staff').emit('force_refetch_orders');
}

function visitDigest(purpose, visitId) {
    return createHmac('sha256', process.env.TABLE_QR_SECRET || process.env.JWT_SECRET)
        .update(purpose + ':' + visitId).digest();
}

function visitToken(visitId, deviceId) {
    const proof = visitDigest('guest-device', visitId + ':' + deviceId).toString('hex');
    return deviceId + '.' + proof;
}

function deviceFromVisitToken(visitId, token) {
    if (typeof token !== 'string' || !/^[a-f0-9-]{36}\.[a-f0-9]{64}$/.test(token)) return null;
    const [deviceId, proof] = token.split('.');
    return timingSafeEqual(Buffer.from(proof, 'hex'), visitDigest('guest-device', visitId + ':' + deviceId))
        ? deviceId : null;
}

const visitRoom = visitId => 'table_visit:' + visitId;

function notifyVisit(io, visitId) {
    if (visitId) io.to(visitRoom(visitId)).emit('visit_updated');
}

module.exports = { noPendingPayos, checkPendingApprovals, visitToken, deviceFromVisitToken, visitRoom, notifyVisit, tableCode, validTableCode, lockTable, activeVisit, openVisit, closeVisit, notifyTable };
