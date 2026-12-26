const { Prisma } = require('@prisma/client');
const { OrderError } = require('./orderValidation');

async function soldOut(db) {
    const rows = await db.$queryRaw`
        SELECT DISTINCT r.menuId FROM RecipeLine r JOIN Ingredient i ON i.id=r.ingredientId
        WHERE r.variant='base' AND r.amount>i.stock`;
    return new Set(rows.map(row => row.menuId));
}

async function requirements(tx, items, qr = []) {
    const lines = await tx.recipeLine.findMany({ where: { menuId: { in: items.map(item => item.menuId) } } });
    const needs = new Map();
    const parts = new Map();
    for (const line of lines) {
        const { ingredientId, menuId, variant, amount } = line;
        const options = qr.find(item => item.id === menuId)?.choices;
        if (variant !== 'base' && !(variant === 'large' && options?.large) && options?.topping !== variant) continue;
        const units = amount * items.find(item => item.menuId === menuId).quantity;
        needs.set(ingredientId, (needs.get(ingredientId) || 0) + units);
        if (!parts.has(menuId)) parts.set(menuId, []);
        parts.get(menuId).push({ ingredientId, units });
    }
    const costs = new Map();
    // Acquire shared ingredients in a consistent order. Hold locks until checkout commits.
    for (const id of [...needs.keys()].sort((a,b) => a-b)) {
        const [row] = await tx.$queryRaw`SELECT stock, unitCost FROM Ingredient WHERE id=${id} FOR UPDATE`;
        if (!row || row.stock < needs.get(id)) throw new OrderError(409, 'Không đủ nguyên liệu. Vui lòng chọn lại món.');
        costs.set(id, row.unitCost);
    }
    return { needs, parts, costs };
}

async function createStockOrder(tx, args, qr) {
    const items = args.data.items.create;
    const order = await tx.order.create(args);
    const { needs, parts, costs } = await requirements(tx, items, qr);
    if (!needs.size) return order;
    for (const [id, amount] of needs) {
        await tx.ingredient.update({ where: { id }, data: { stock: { decrement: amount } } });
        await tx.stockMove.create({ data: { ingredientId:id, orderId:order.id, kind:'SALE',
            delta:-amount, unitCost:costs.get(id) } });
    }
    // Allocate a voucher proportionally. Cumulative rounding preserves the exact bill total.
    const subtotal = items.reduce((n, item) => n + item.price * item.quantity, 0);
    let running = 0, allocated = 0;
    for (const item of items) {
        running += item.price * item.quantity;
        const share = subtotal ? new Prisma.Decimal(running).mul(order.totalPrice).div(subtotal).round().toNumber() : 0;
        const revenue = share - allocated;
        allocated = share;
        if (!parts.has(item.menuId)) continue;
        const cost = parts.get(item.menuId).reduce((sum, part) =>
            sum.add(costs.get(part.ingredientId).mul(part.units)), new Prisma.Decimal(0));
        await tx.dishCost.create({ data: { orderId:order.id, menuId:item.menuId, revenue, cost, quantity:item.quantity } });
    }
    return order;
}

async function returnStock(tx, orderId) {
    const sales = await tx.stockMove.findMany({ where:{ orderId, kind:'SALE' }, orderBy:{ ingredientId:'asc' } });
    for (const { ingredientId, delta, unitCost } of sales) {
        const result = await tx.stockMove.createMany({ skipDuplicates:true,
            data:[{ orderId, ingredientId, delta:-delta, kind:'RETURN', unitCost }] });
        if (result.count) await tx.ingredient.update({ where:{ id:ingredientId }, data:{ stock:{ increment:-delta } } });
    }
}

module.exports = { soldOut, requirements, createStockOrder, returnStock };
