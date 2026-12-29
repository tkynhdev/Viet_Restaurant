const router=require('express').Router();
const { Prisma }=require('@prisma/client');
const {verifyToken,verifyAdmin}=require('../middleware/authMiddleware');
const db=require('../db');
const tiers=[['MEMBER',0],['SILVER',100],['GOLD',300],['DIAMOND',600]];
function member(row){
    const spend=Number(row.spend);
    const points=Math.floor(spend/10000);
    const next=tiers.findIndex(([,min])=>min>points);
    const [tier,minimum]=tiers[next<0?tiers.length-1:next-1];
    return {id:row.id,username:row.username,orders:Number(row.orders),spend,points,tier,minimum,
        next:tiers[next]?.[0]??null,threshold:tiers[next]?.[1]??null};
}
// Derive points from eligible net totals. Partial receipts and retries never earn extra points.
async function summary(where,skip=0){
    const rows=await db.$queryRaw`
        SELECT u.id,u.username,COUNT(o.id) AS orders,COALESCE(SUM(o.totalPrice),0) AS spend
        FROM User u LEFT JOIN \`Order\` o ON u.id=o.userId AND o.orderStatus='COMPLETED'
        AND o.paymentStatus='PAID' AND NOT EXISTS
            (SELECT 1 FROM Payment p WHERE p.orderId=o.id AND p.status='REFUND_REQUIRED')
        WHERE u.role='CUSTOMER' AND ${where}
        GROUP BY u.id,u.username ORDER BY spend DESC,u.id LIMIT 21 OFFSET ${skip}`;
    return rows.map(member);
}
router.use((req,res,next)=>{res.set('Cache-Control','no-store');next();});
router.get('/rfm',verifyAdmin,require('../controllers/rfm'));
router.get('/me',verifyToken,async(req,res)=>{
    if(req.user.role!=='CUSTOMER')return res.status(403).json({message:'Chỉ dành cho khách hàng.'});
    try{
        const [row]=await summary(Prisma.sql`u.id=${req.user.id}`);
        res.json(row);
    }catch{res.status(500).json({message:'Không tải được điểm.'});}
});
router.get('/',verifyAdmin,async(req,res)=>{
    const {q=''}=req.query;
    const page=Number(req.query.page??1);
    if(!Number.isInteger(page)||page<1||page>1000000||typeof q!=='string'||q.length>100)
        return res.status(400).json({message:'Bộ lọc không hợp lệ.'});
    try{
        const list=await summary(Prisma.sql`LOCATE(${q.trim()},u.username)>0`,(page-1)*20);
        res.json({rows:list.slice(0,20),more:list.length>20});
    }catch{res.status(500).json({message:'Không tải được danh sách.'});}
});
module.exports=router;
