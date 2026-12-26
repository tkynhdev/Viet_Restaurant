// Serialize opening, collecting and closing on the same cashier, even when no shift exists.
// Use a current read after taking the lock (other order queries may have opened a snapshot).
async function lockShift(tx, userId) {
    await tx.$queryRaw`SELECT id FROM User WHERE id=${userId} FOR UPDATE`;
    const [shift] = await tx.$queryRaw`SELECT id FROM CashShift WHERE activeCashier=${userId} FOR UPDATE`;
    return shift?.id ?? null;
}
module.exports = { lockShift };
