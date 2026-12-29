const db=require('../db');
const {Prisma}=require('@prisma/client');
const Joi=require('joi');

const segments=['VIP','LOYAL','NEW','RETURNING','RISK','NONE'];
const filters=Joi.object({
    page:Joi.number().integer().min(1).max(1000000).default(1),
    q:Joi.string().trim().max(100).allow('').default(''),
    segment:Joi.string().valid('ALL',...segments).default('ALL')
});

// Keep lifetime recency even when no receipts fall within the spending window.
module.exports=async function rfm(req,res){
    const {error,value}=filters.validate(req.query);
    if(error)return res.status(400).json({message:'Bộ lọc RFM không hợp lệ.'});
    const {page,q,segment}=value;
    const now=new Date();
    const asOf=new Date(+now+7*3600000).toISOString().slice(0,10);
    const since=new Date(+new Date(asOf+'T00:00:00+07:00')-89*86400000);
    const filter=segment==='ALL'?Prisma.empty:Prisma.sql`WHERE segment=${segment}`;
    try{
        const result=await db.$queryRaw`
            WITH customers AS (
                SELECT id,username FROM User WHERE role='CUSTOMER' AND LOCATE(${q},username)>0
            ), purchases AS (
                SELECT o.id,o.userId,o.totalPrice,COALESCE(MAX(p.createdAt),o.createdAt) AS paidAt
                FROM \`Order\` o
                JOIN customers c ON c.id=o.userId
                LEFT JOIN Payment p ON p.orderId=o.id AND p.status IN ('1','TABLE_RECEIPT','DIRECT_RECEIPT')
                WHERE o.userId IS NOT NULL AND o.orderStatus='COMPLETED' AND o.paymentStatus='PAID'
                  AND NOT EXISTS (SELECT 1 FROM Payment r WHERE r.orderId=o.id AND r.status='REFUND_REQUIRED')
                GROUP BY o.id,o.userId,o.totalPrice,o.createdAt
            ), metrics AS (
                SELECT u.id,u.username,COUNT(b.id) AS lifetime,
                    DATEDIFF(${asOf},DATE_ADD(MAX(b.paidAt),INTERVAL 7 HOUR)) AS recency,
                    COUNT(CASE WHEN b.paidAt>=${since} THEN 1 END) AS frequency,
                    SUM(CASE WHEN b.paidAt>=${since} THEN b.totalPrice ELSE 0 END) AS monetary
                FROM customers u LEFT JOIN purchases b ON b.userId=u.id AND b.paidAt<=${now}
                GROUP BY u.id,u.username
            ), grouped AS (
                SELECT *,CASE
                    WHEN lifetime=0 THEN 'NONE'
                    WHEN recency>30 THEN 'RISK'
                    WHEN frequency>=5 AND monetary>=1000000 THEN 'VIP'
                    WHEN frequency>=3 THEN 'LOYAL'
                    WHEN lifetime=1 THEN 'NEW'
                    ELSE 'RETURNING' END AS segment
                FROM metrics
            ), paged AS (
                SELECT * FROM grouped ${filter}
                ORDER BY monetary DESC,frequency DESC,id LIMIT 20 OFFSET ${(page-1)*20}
            )
            SELECT segment,COUNT(*) AS size,NULL AS id,NULL AS username,NULL AS recency,
                NULL AS frequency,NULL AS monetary,NULL AS lifetime FROM grouped GROUP BY segment
            UNION ALL
            SELECT segment,NULL,id,username,recency,frequency,monetary,lifetime FROM paged
            ORDER BY monetary DESC,frequency DESC,id`;
        const counts=Object.fromEntries(segments.map(k=>[k,0]));
        const rows=[];
        for(const r of result){
            if(r.id===null)counts[r.segment]=Number(r.size);
            else rows.push({id:Number(r.id),username:r.username,segment:r.segment,
                recency:r.recency===null?null:Number(r.recency),frequency:Number(r.frequency),
                monetary:Number(r.monetary),lifetime:Number(r.lifetime)});
        }
        counts.ALL=Object.values(counts).reduce((s,n)=>s+n,0);
        res.json({asOf,counts,rows,page,total:counts[segment],more:page*20<counts[segment]});
    }catch{
        res.status(500).json({message:'Không tải được phân tích khách hàng.'});
    }
};
