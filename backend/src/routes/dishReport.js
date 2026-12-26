const files=require('../utils/reportFiles');
const router = require('express').Router();
const { PrismaClient } = require('@prisma/client');
const { receiptEvents } = require('../utils/receipts');
const { verifyAdmin } = require('../middleware/authMiddleware');
const db = new PrismaClient();

router.get('/',verifyAdmin,async(req,res)=>{
    res.set('Cache-Control','no-store');
    const days=Number(req.query.days??30);
    if(![7,30,90].includes(days)) return res.status(400).json({message:'Khoảng ngày không hợp lệ.'});
    const day=86400000, offset=7*3600000;
    const lt=new Date((Math.floor((Date.now()+offset)/day)+1)*day-offset);
    const gte=new Date(+lt-days*day);
    try {
        // Aggregate items before joining frozen costs so split receipts never multiply portions.
        const rows=await db.$queryRaw`
            SELECT m.id,m.name,COALESCE(SUM(s.qty),0) AS sold, COALESCE(SUM(s.demo),0) AS demo,
                COALESCE(SUM(s.tracked),0) AS tracked,COALESCE(SUM(s.revenue),0) AS revenue,
                COALESCE(SUM(s.cost),0) AS cost,COALESCE(SUM(s.estimated),0) AS estimated
            FROM Menu m LEFT JOIN (
                SELECT items.menuId,items.qty,items.demo,c.quantity AS tracked,c.revenue,c.cost,items.estimated
                FROM (
                    SELECT i.orderId,i.menuId,SUM(i.quantity) AS qty,SUM(i.quantity*e.demo) AS demo,MAX(e.estimated) AS estimated
                    FROM (${receiptEvents({gte,lt})}) e
                    JOIN OrderItem i ON i.orderId=e.orderId
                    WHERE e.settled=1 AND NOT EXISTS (
                        SELECT 1 FROM Payment p WHERE p.orderId=e.orderId AND p.status='REFUND_REQUIRED'
                    )
                    GROUP BY i.orderId,i.menuId
                ) items LEFT JOIN DishCost c ON c.orderId=items.orderId AND c.menuId=items.menuId
            ) s ON s.menuId=m.id GROUP BY m.id,m.name ORDER BY m.name`;
        const report=rows.map(r=>({id:r.id,demo:Number(r.demo),name:r.name,sold:Number(r.sold),tracked:Number(r.tracked),
            revenue:Number(r.revenue),cost:Number(r.cost),estimated:Number(r.estimated)}));
        if(req.query.format!==undefined)return await files.send(res,req.query.format,files.dishes(report,days),'dishes-'+days+'d');
        res.json(report);
    } catch(err) {
        console.error('Dish report',err.code);
        res.status(500).json({message:'Không tải được báo cáo món.'});
    }
});
module.exports=router;
