// Only loaded by the isolated acceptance tests. No calls to payOS.
const { PayOS } = require('@payos/node');
const links = new Map();
PayOS.prototype.post = async (path, {body}) => {
    if (path.endsWith('/cancel')) {
        const row=links.get(path.split('/').at(-2));
        row.status='CANCELLED';
        return row;
    }
    const row = {...body, id:'local'+body.orderCode, paymentLinkId:'local'+body.orderCode,
        qrCode:'DEMO ONLY '+body.orderCode, currency:'VND', status:'PENDING',amountPaid:0,amountRemaining:body.amount};
    links.set(row.id,row);
    return row;
};
PayOS.prototype.get = async path => {
    const row=links.get(path.split('/').pop());
    if (row.amount===20000) return {...row,status:'PAID',amountPaid:19999,amountRemaining:1};
    if (row.amount===150000) return row;
    return {...row,status:'PAID',amountPaid:row.amount,amountRemaining:0};
};
