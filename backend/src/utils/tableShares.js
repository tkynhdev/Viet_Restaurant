function splitEvenly(amount, people) {
    const base = Math.floor(amount / people);
    const remainder = amount % people;
    return Array.from({ length: people }, (_, person) => base + Number(person < remainder));
}

// Use cumulative rounding so all allocations add up to the original amount.
function distribute(amount, weights) {
    const total = weights.reduce((sum, weight) => sum + weight, 0n);
    if (total === 0n) return splitEvenly(amount, weights.length);

    let cumulative = 0n;
    let allocated = 0;
    return weights.map(weight => {
        cumulative += weight;
        const target = Number(BigInt(amount) * cumulative / total);
        const share = target - allocated;
        allocated = target;
        return share;
    });
}

function payableLines(orders) {
    return orders.filter(order => order.totalPrice > 0 &&
        order.paymentStatus !== 'PAID' && order.orderStatus !== 'FAILED').flatMap(order => {
        const outstanding = order.totalPrice - (order.paidAmount ?? 0);
        if (outstanding <= 0) return [];
        const items = order.items;
        if (!items.length) return [{ id: 'order-' + order.id, orderId: order.id, name: 'Tiền đơn', quantity: 1, amount: outstanding }];
        const weights = items.map(item => BigInt(item.price) * BigInt(item.quantity));
        const shares = distribute(outstanding, weights);
        return items.map((item, index) => ({
            id: 'item-' + item.id,
            orderId: order.id,
            name: item.menu?.name || 'Món đã xóa',
            quantity: item.quantity,
            amount: shares[index]
        }));
    });
}

function splitByItems(lines, allocations, people) {
    const totals = Array(people).fill(0);
    let unassignedAmount = 0;
    let unassignedQuantity = 0;
    for (const line of lines) {
        const counts = Array.from({ length: people }, (_, person) => allocations[line.id]?.[person] ?? 0);
        const remaining = line.quantity - counts.reduce((sum, count) => sum + count, 0);
        const shares = distribute(line.amount, [...counts, remaining].map(BigInt));
        totals.forEach((_, person) => { totals[person] += shares[person]; });
        unassignedQuantity += remaining;
        unassignedAmount += shares[people];
    }
    return { totals, unassignedAmount, unassignedQuantity };
}

module.exports = { splitEvenly, payableLines, splitByItems };
