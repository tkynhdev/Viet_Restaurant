const { Prisma } = require('@prisma/client');

// Each receipt contributes money once. Only the last receipt counts a fully paid order.
function receiptEvents({ gte, lt }) {
    return Prisma.sql`
        SELECT o.id AS orderId, o.paymentMethod, IF(o.posRequestId LIKE 'DEMO40-%' OR o.posRequestId LIKE 'DEMO56-%',1,0) AS demo,
               COALESCE(p.createdAt, o.createdAt) AS receivedAt,
               COALESCE(p.amount, o.totalPrice) AS amount,
               (p.id IS NULL AND o.totalPrice > 0) AS estimated,
               (o.paymentStatus = 'PAID' AND (p.id IS NULL OR p.id = (
                   SELECT lastPayment.id FROM Payment lastPayment
                   WHERE lastPayment.orderId = o.id
                     AND lastPayment.status IN ('1','TABLE_RECEIPT','DIRECT_RECEIPT')
                   ORDER BY lastPayment.createdAt DESC, lastPayment.id DESC LIMIT 1
               ))) AS settled
        FROM \`Order\` o
        LEFT JOIN Payment p ON p.orderId = o.id
            AND p.status IN ('1','TABLE_RECEIPT','DIRECT_RECEIPT')
        WHERE o.orderStatus <> 'FAILED'
          AND (o.paymentStatus = 'PAID' OR p.status = 'TABLE_RECEIPT')
          AND COALESCE(p.createdAt, o.createdAt) >= ${gte}
          AND COALESCE(p.createdAt, o.createdAt) < ${lt}`;
}

module.exports = { receiptEvents };
