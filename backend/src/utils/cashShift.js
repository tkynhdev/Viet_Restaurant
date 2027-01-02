// Serialize opening, collecting and closing on the same cashier, even when no shift exists.
// Use a current read after taking the lock (other order queries may have opened a snapshot).
const { OrderError } = require('./orderValidation');

async function lockShift(tx, userId) {
    await tx.$queryRaw`SELECT id FROM User WHERE id=${userId} FOR UPDATE`;
    const [shift] = await tx.$queryRaw`SELECT id FROM CashShift WHERE activeCashier=${userId} FOR UPDATE`;
    return shift?.id ?? null;
}
async function requireShift(tx, userId) {
    const id = await lockShift(tx, userId);
    if (!id) throw new OrderError(409, 'Vui lòng mở ca thu ngân trước khi thu tiền.');
    return id;
}
module.exports = { lockShift, requireShift };
