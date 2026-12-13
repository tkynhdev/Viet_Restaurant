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

async function openVisit(tx, tableId) {
    await tx.table.update({ where: { id: tableId }, data: { status: 'OCCUPIED' } });
    return tx.tableVisit.create({ data: { tableId } });
}

async function closeVisit(tx, tableId, visit) {
    if (visit) await tx.tableVisit.update({ where: { id: visit.id }, data: { closedAt: new Date() } });
    return tx.table.update({ where: { id: tableId }, data: { status: 'EMPTY' } });
}

function notifyTable(io, table) {
    io.to('operations').emit('table_status_updated', table);
    io.to('staff').emit('force_refetch_orders');
}

module.exports = { tableCode, validTableCode, lockTable, activeVisit, openVisit, closeVisit, notifyTable };
