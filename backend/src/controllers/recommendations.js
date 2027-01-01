const { eligiblePayment } = require('../utils/receipts');
const Joi = require('joi');
const db = require('../db');
const {day} = require('../utils/supply');

const input = Joi.object({
    people:Joi.number().integer().min(1).max(20).required(),
    budget:Joi.number().integer().min(1).max(100000000).required(),
    preference:Joi.string().valid('any','beef','chicken','seafood','veg','drink').required(),
    personal:Joi.boolean().strict().default(false)
}).required();

function tags(name) {
    const words=name.toLowerCase().normalize('NFC').replace(/[^\p{L}]+/gu,' ');
    const has=pattern=>new RegExp('(?:^| )('+pattern+')(?: |$)','u').test(words);
    return [
        has('bò|ribeye|beef')&&'beef',
        has('gà|chicken')&&!has('đậu gà')&&'chicken',
        has('cá|tôm|mực|cua|hải sản|sò|nghêu|hàu')&&'seafood',
        has('rau|nấm|chay|salad|súp lơ')&&'veg',
        has('nướng|áp chảo')&&'grilled',
        has('phở|bún|mì|pappardelle')&&'noodles'
    ].filter(Boolean);
}

// Content-based scoring. No personal order data leaves the server.
function rank(menus,ratings,history,{people,budget,preference}) {
    const today=day();
    const frequencies=new Map(), tastes=new Map();
    for(const order of history){
        for(const item of order.items){
            frequencies.set(item.menuId,(frequencies.get(item.menuId)||0)+1);
            for(const tag of tags(item.menu.name))tastes.set(tag,(tastes.get(tag)||0)+1);
        }
    }
    const reviews=new Map(ratings.map(r=>[r.menuId,r]));
    const candidates=[];
    for(const menu of menus){
        const total=menu.price*people;
        if(total>budget||menu.price<=0||!menu.recipe.length)continue;
        const labels=tags(menu.name);
        if(!['any','drink'].includes(preference)&&!labels.includes(preference))continue;
        const enough=menu.recipe.every(({amount,ingredient})=>{
            const expired=ingredient.lots.reduce((s,l)=>s+(l.expires<today?l.remaining:0),0);
            return ingredient.stock-expired>=amount*people;
        });
        if(!enough)continue;
        const review=reviews.get(menu.id);
        const count=review?._count.rating||0, avg=review?._avg.rating||0;
        const affinity=labels.reduce((n,k)=>n+Math.min(3,tastes.get(k)||0),0);
        const repeat=frequencies.get(menu.id)||0;
        const score=(avg*count+12)/(count+3)+Math.min(3,repeat)*2+Math.min(4,affinity)*0.45;
        const reason=repeat?'repeat':affinity?'similar':count&&avg>=4?'rated':'budget';
        candidates.push({id:menu.id,name:menu.name,price:menu.price,total,reason,score});
    }
    return candidates.sort((a,b)=>b.score-a.score||a.price-b.price||a.id-b.id)
        .slice(0,3).map(({id,name,price,total,reason})=>({id,name,price,total,reason}));
}

module.exports=async function recommendations(req,res){
    res.set('Cache-Control','private, no-store');
    const {value,error}=input.validate(req.body);
    if(error)return res.status(400).json({message:'Kiểm tra số người, sở thích và ngân sách.'});
    const personal=value.personal&&req.user?.role==='CUSTOMER';
    if(value.personal&&!personal)return res.status(401).json({message:'Vui lòng đăng nhập tài khoản khách hàng.'});
    try{
        const [menus,ratings,history]=await db.$transaction([
            db.menu.findMany({where:{isAvailable:true,category:value.preference==='drink'?'DoUong':'DoAn',
                price:{gt:0,lte:Math.floor(value.budget/value.people)}},
                select:{id:true,name:true,price:true,recipe:{where:{variant:'base'},select:{
                    amount:true,ingredient:{select:{stock:true,lots:{where:{remaining:{gt:0}},select:{expires:true,remaining:true}}}}
                }}}}),
            db.review.groupBy({by:['menuId'],_avg:{rating:true},_count:{rating:true}}),
            ...(personal?[db.order.findMany({where:{userId:req.user.id,orderStatus:'COMPLETED',paymentStatus:'PAID',
                ...eligiblePayment},orderBy:{id:'desc'},take:30,
                select:{items:{select:{menuId:true,menu:{select:{name:true}}}}}})]:[])
        ]);
        res.json({people:value.people,budget:value.budget,items:rank(menus,ratings,history||[],value)});
    }catch{
        res.status(500).json({message:'Không tải được gợi ý món.'});
    }
};
