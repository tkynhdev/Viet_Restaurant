const Joi = require('joi');
const { OrderError, cartSchema } = require('./orderValidation');

// Only QR accepts customisations. Codes and charges come from the same catalogue.
const choices = Joi.object({
    large: Joi.boolean().strict(),
    topping: Joi.string().valid('egg', 'pearls'),
    allergy: Joi.string().max(60)
});
const qrCartSchema = cartSchema.concat(Joi.array().custom((items, helpers) => {
    for (const item of items) {
        if (choices.validate(item.choices).error) return helpers.error('any.invalid');
    }
    return items;
}));

function choicesFor(menu) {
    const tea = /^trà\s/iu.test(menu.name);
    const bowl = /^(phở|bún|mì|cơm)\s/iu.test(menu.name);
    return {
        large: tea ? 5000 : bowl ? 10000 : 0,
        toppings: tea && /sữa/iu.test(menu.name)
            ? [{ code: 'pearls', name: 'Trân châu', price: 8000 }]
            : bowl && !/chay/iu.test(menu.name)
                ? [{ code: 'egg', name: 'Trứng', price: 7000 }] : []
    };
}

function customize(menu, item) {
    const { large, topping, allergy } = item.choices || {};
    const options = choicesFor(menu);
    const extra = options.toppings.find(row => row.code === topping);
    if ((large && !options.large) || (topping && !extra)) {
        throw new OrderError(400, 'Tùy chọn không phù hợp với món.');
    }
    const note = [allergy?.trim() && 'DỊ ỨNG: ' + allergy.trim(), large && 'Size L',
        extra?.name, item.note].filter(Boolean).join(' · ');
    if (note.length > 160) throw new OrderError(400, 'Ghi chú và tùy chọn vượt quá 160 ký tự.');
    return { note, price: menu.price + (large ? options.large : 0) + (extra?.price || 0) };
}

module.exports = { qrCartSchema, choicesFor, customize };
