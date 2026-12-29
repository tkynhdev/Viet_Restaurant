const Joi = require('joi');

const branches = {
    'thao-dien': {name:'Thảo Điền', shifts:[['11:30','14:00'], ['17:00','22:30']]},
    'trung-tam': {name:'Trung tâm', shifts:[['17:00','22:00']]}
};
const branchIdSchema = Joi.string().valid(...Object.keys(branches));
const bookingSchema = Joi.object({
    branchId: branchIdSchema,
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
    if (orderStatus === 'FAILED') {
        if (paymentStatus === 'PAID') return false;
        if (current.totalPrice === 0) return true;
    }
    if (current.paymentStatus === 'PAID' && ((paymentStatus && paymentStatus !== 'PAID') || orderStatus === 'FAILED')) return false;
    return current.orderStatus !== 'FAILED' || paymentStatus !== 'PAID';
}

function serviceHours(branchId = 'thao-dien') {
    const {shifts} = branches[branchId];
    const hours = shifts.map(pair => pair.join('–')).join(' và ');
    return {shifts, hours, hoursReply:'Nhà hàng mở cửa ' + hours + ' (giờ Việt Nam).'};
}

// Retain the existing branch label in reservation notes without changing the DB.
function bookingNote({branchId, note}) {
    return branchId ? [branches[branchId].name, note].filter(Boolean).join(' · ') : note;
}
const localTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh', hourCycle: 'h23', hour: '2-digit', minute: '2-digit'
});

function normalizePhone(phone) {
    const digits = phone.trim().replace(/[ .-]/g, '').replace(/^\+84/, '0');
    return /^0(?:[35789][0-9]{8}|2[0-9]{9})$/.test(digits) ? digits : null;
}

// Apply business rules only after checking for retries of an accepted request.
function bookingIssue({ phone, date, branchId }, now = new Date()) {
    const { shifts, hoursReply } = serviceHours(branchId);
    if (!normalizePhone(phone)) return 'Vui lòng nhập số điện thoại Việt Nam hợp lệ, bắt đầu bằng 0 hoặc +84.';
    if (date <= now) return 'Giờ đặt bàn phải ở trong tương lai.';
    const time = localTime.format(date);
    if (!shifts.some(([start, end]) => start <= time && time < end)) {
        return hoursReply + ' Bạn chọn giờ trong khung giờ phục vụ nhé.';
    }
    return null;
}

module.exports = { bookingSchema, cartSchema, quoteCart, OrderError, canTransitionOrder, bookingIssue, normalizePhone, serviceHours, branchIdSchema, bookingNote };
