const router = require('express').Router();
const Joi = require('joi');
const { PrismaClient } = require('@prisma/client');
const { verifyAdmin } = require('../middleware/authMiddleware');
const db = new PrismaClient();
const day = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).custom((v,h)=>{
    const d=new Date(v+'T00:00:00Z');
    return Number.isFinite(+d)&&d.toISOString().startsWith(v)&&d.getUTCFullYear()>=1000?v:h.error('any.invalid');
});
const id = Joi.number().integer().min(1).max(2147483647);
const filters = Joi.object({
    from:day,to:day,actor:Joi.string().trim().max(100),entityId:id,
    action:Joi.string().pattern(/^[A-Z_]{1,32}$/),
    page:Joi.number().integer().min(1).max(1000000).default(1)
});
router.get('/',verifyAdmin,async(req,res)=>{
    res.set('Cache-Control','no-store');
    const {error,value}=filters.validate(req.query);
    if(error || (value.from && value.to && value.from>value.to))
        return res.status(400).json({message:'Bộ lọc không hợp lệ.'});
    const {from,to,actor,action,entityId,page}=value;
    const start=s=>new Date(s+'T00:00:00+07:00');
    const where={action,entityId};
    if(actor) where.username={contains:actor.replace(/[\\%_]/g,'\\$&')};
    if(from||to) where.createdAt={gte:from?start(from):undefined,lt:to?new Date(+start(to)+86400000):undefined};
    try{
        const size=20;
        const [total,rows]=await db.$transaction([
            db.staffActivity.count({where}),
            db.staffActivity.findMany({where,orderBy:{id:'desc'},skip:(page-1)*size,take:size})
        ]);
        res.json({rows,total,page,pages:Math.ceil(total/size)});
    }catch{
        res.status(500).json({message:'Không tải được nhật ký.'});
    }
});
module.exports=router;
