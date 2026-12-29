const Joi=require('joi');
const {OrderError}=require('./orderValidation');

const time=Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required();
const schema=Joi.object({
    hours:Joi.object({start:time,end:time.invalid(Joi.ref('start'))}),
    items:Joi.array().min(2).max(12).unique('id').items(Joi.object({
        id:Joi.number().integer().min(1).max(2147483647).required(),
        quantity:Joi.number().integer().min(1).max(20).required()
    }))
}).or('items','hours').allow(null);

function inWindow(hours,now){
    if(!hours)return true;
    const {start,end}=hours;
    const time=new Date(now.getTime()+7*3600000).toISOString().slice(11,16);
    return start<end ? time>=start&&time<end : time>=start||time<end;
}

function priceFor(voucher,subtotal,lines,now,weights){
    if(!inWindow(voucher.deal?.hours,now))throw new OrderError(409,'Ngoài khung giờ ưu đãi (giờ Việt Nam).');
    if(subtotal<voucher.minOrderValue)throw new OrderError(409,'Đơn chưa đạt giá trị tối thiểu của mã.');
    let sets=1,eligible=subtotal;
    if(voucher.deal?.items){
        const cart=new Map(lines.map(i=>[i.menuId,i]));
        sets=Infinity;
        let unit=0;
        for(const item of voucher.deal.items){
            const line=cart.get(item.id);
            if(!line||line.quantity<item.quantity)throw new OrderError(409,'Chưa đủ món hoặc số lượng cho combo.');
            sets=Math.min(sets,Math.floor(line.quantity/item.quantity));
            unit+=line.price*item.quantity;
        }
        eligible=unit*sets;
        if(weights)for(const item of voucher.deal.items)weights.set(item.id,item.quantity*sets*cart.get(item.id).price);
    }
    const amount=voucher.discountType==='PERCENT'
        ? Math.floor(eligible*voucher.discountValue/100)
        : voucher.discountValue*sets;
    const discount=Math.min(eligible,amount);
    if(discount<=0)throw new OrderError(409,'Mã không tạo ra khoản giảm cho đơn này.');
    return {subtotal,discount,totalPrice:subtotal-discount,voucherCode:voucher.code};
}
module.exports={schema,inWindow,priceFor};
