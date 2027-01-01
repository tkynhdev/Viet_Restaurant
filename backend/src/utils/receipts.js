const { Prisma } = require('@prisma/client');

const received = ['1', 'TABLE_RECEIPT', 'DIRECT_RECEIPT'];
const statuses = Prisma.join(received);
// A second VNPAY payment pending refund does not invalidate the original receipt.
// A legacy order without any receipt remains on hold while a refund is pending.
const eligiblePayment = {
    OR: [
        { payments: { some: { status: { in: received } } } },
        { payments: { none: { status: 'REFUND_REQUIRED' } } }
    ]
};
// For queries using the order alias o.
const eligiblePaymentSql = Prisma.sql`(
    EXISTS (SELECT 1 FROM Payment r WHERE r.orderId=o.id AND r.status IN (${statuses}))
    OR NOT EXISTS (SELECT 1 FROM Payment r WHERE r.orderId=o.id AND r.status='REFUND_REQUIRED')
)`;
const fields = Prisma.sql`o.id AS orderId, o.paymentMethod,
    IF(o.posRequestId LIKE 'DEMO40-%' OR o.posRequestId LIKE 'DEMO56-%',1,0) AS demo`;

// Filter timestamps directly so both branches can use date range indexes.
// Only the last valid receipt across ALL dates counts a fully paid order.
function receiptEvents({ gte, lt }) {
    return Prisma.sql`
        SELECT ${fields}, p.createdAt AS receivedAt, p.amount, 0 AS estimated,
               (o.paymentStatus = 'PAID' AND p.id = (
                   SELECT lastPayment.id FROM Payment lastPayment
                   WHERE lastPayment.orderId = o.id AND lastPayment.status IN (${statuses})
                   ORDER BY lastPayment.createdAt DESC, lastPayment.id DESC LIMIT 1
               )) AS settled
        FROM Payment p JOIN \`Order\` o ON p.orderId = o.id
        WHERE p.createdAt >= ${gte} AND p.createdAt < ${lt}
          AND p.status IN (${statuses}) AND o.orderStatus <> 'FAILED'
          AND (o.paymentStatus = 'PAID' OR p.status = 'TABLE_RECEIPT')
        UNION ALL
        SELECT ${fields}, o.createdAt, o.totalPrice, (o.totalPrice > 0), 1
        FROM \`Order\` o
        WHERE o.createdAt >= ${gte} AND o.createdAt < ${lt}
          AND o.orderStatus <> 'FAILED' AND o.paymentStatus = 'PAID'
          AND NOT EXISTS (
              SELECT 1 FROM Payment p WHERE p.orderId=o.id
                AND p.status IN (${statuses}, 'REFUND_REQUIRED')
          )`;
}

function forecastEvents(range, includeDemo = false) {
    return Prisma.sql`SELECT * FROM (${receiptEvents(range)}) receipts
        ${includeDemo ? Prisma.empty : Prisma.sql`WHERE demo = 0`}`;
}

module.exports = { receiptEvents, forecastEvents, eligiblePayment, eligiblePaymentSql };
