const Joi = require('joi');

const bookingSchema = Joi.object({
    name: Joi.string().trim().max(191).required(),
    phone: Joi.string().trim().max(30).required(),
    date: Joi.date().iso().required(),
    people: Joi.number().integer().min(1).max(1000).required(),
    note: Joi.string().max(191).allow('').optional()
});

const cartSchema = Joi.array().min(1).max(100).unique('id').items(Joi.object({
    id: Joi.number().integer().positive().max(2147483647).required(),
    note: Joi.string().trim().max(160).allow('').optional(),
    quantity: Joi.number().integer().min(1).max(99).required()
}).unknown(true)).required();

class OrderError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

async function quoteCart(db, items, customize) {
    const { error, value } = cartSchema.validate(items);
    if (error) throw new OrderError(400, 'Giỏ hàng hoặc số lượng món không hợp lệ.');
    const menus = await db.menu.findMany({ where: { id: { in: value.map(item => item.id) } }, ...(customize ? { include:{recipe:{select:{variant:true}}} } : {}) });
    const menuById = new Map(menus.map(menu => [menu.id, menu]));
    let totalPrice = 0;
    const orderItems = value.map(item => {
        const { id, quantity } = item;
        const menu = menuById.get(id);
        if (!menu?.isAvailable) throw new OrderError(409, 'Có món không tồn tại hoặc đã hết hàng.');
        if (!Number.isSafeInteger(menu.price) || menu.price < 0) throw new OrderError(409, 'Giá món phải là số nguyên VND.');
        const { price, note } = customize ? customize(menu, item) : { price: menu.price, note: item.note };
        totalPrice += price * quantity;
        return { menuId: id, quantity, note: note || null, price };
    });
    if (!Number.isSafeInteger(totalPrice) || totalPrice > 2147483647) throw new OrderError(400, 'Tổng tiền vượt giới hạn.');
    return { totalPrice, orderItems };
}

const orderTransitions = {
    PENDING: ['CONFIRMED', 'COOKING', 'FAILED'],
    CONFIRMED: ['COOKING', 'COMPLETED', 'FAILED'],
    COOKING: ['COMPLETED'],
    COMPLETED: [],
    FAILED: []
};

function canTransitionOrder(current, orderStatus, paymentStatus) {
    if (orderStatus && orderStatus !== current.orderStatus && !orderTransitions[current.orderStatus]?.includes(orderStatus)) return false;
    if (current.paymentStatus === 'PAID' && ((paymentStatus && paymentStatus !== 'PAID') || orderStatus === 'FAILED')) return false;
    return current.orderStatus !== 'FAILED' || paymentStatus !== 'PAID';
}

const isFutureBooking = (date, now = new Date()) => date > now;

module.exports = { bookingSchema, cartSchema, quoteCart, OrderError, canTransitionOrder, isFutureBooking };
