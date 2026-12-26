// Historical demo snapshots. No stock moves, active logins, shifts or real payment calls.
async function seed(tx){
    const marker='DEMO40-';
    if(await tx.order.findFirst({where:{posRequestId:{startsWith:marker}}}))return 0;
    const dishes=await tx.menu.findMany({where:{recipe:{some:{variant:'base'}},isAvailable:true},
        orderBy:{id:'asc'},select:{id:true,price:true,recipe:{where:{variant:'base'},include:{ingredient:true}}}});
    if(dishes.length!==25)return 0;
    const guests=['Lan','Minh','Hoa','Nam','An','Linh','Bao','Mai','Khanh','Dung','Hai','Vy'];
    const names=guests.map(s=>marker+s);
    if(await tx.user.count({where:{username:{in:names}}}))throw Error('Demo name conflict');
    await tx.user.createMany({data:names.map(username=>({username,role:'CUSTOMER',isActive:false}))});
    const people=await tx.user.findMany({where:{username:{in:names}},orderBy:{id:'asc'},select:{id:true}});
    const day=86400000;
    const midnight=Math.floor((Date.now()+7*3600000)/day)*day-7*3600000;
    const orders=[],cart=new Map();
    for(let age=1;age<=29;age++){
        for(let j=0;j<2+(age*7%5);j++){
            const n=orders.length;
            // Spread historical orders across all four loyalty tiers.
            let guest=n%5===0?0:n%7===0?1:2+Math.floor(n/3)%10;
            if(guest===11&&n>=30)guest=0;
            if(guest===10&&n>=90)guest=1;
            const posRequestId=marker+String(n+1).padStart(4,'0');
            const lines=[...new Set([(n*7)%25,(n*11+4)%25,n%3===0?3:10+n%5])].map((index,k)=>{
                const dish=dishes[index],quantity=k===0?1+n%3:1;
                const cost=dish.recipe.reduce((s,r)=>s+Number(r.ingredient.unitCost)*r.amount,0)*quantity;
                return {menuId:dish.id,price:dish.price,quantity,cost};
            });
            const totalPrice=lines.reduce((s,l)=>s+l.quantity*l.price,0);
            cart.set(posRequestId,lines);
            orders.push({posRequestId,subtotal:totalPrice,totalPrice,userId:people[guest].id,
                paymentStatus:'PAID',orderStatus:'COMPLETED',paymentMethod:['CASH','BANK','MOMO'][n%3],
                createdAt:new Date(midnight-age*day+(11+j*2)*3600000+(n%40)*60000)});
        }
    }
    await tx.order.createMany({data:orders});
    const inserted=await tx.order.findMany({where:{posRequestId:{in:orders.map(o=>o.posRequestId)}}});
    const items=[],costs=[],payments=[];
    for(const o of inserted){
        for(const {menuId,price,quantity,cost} of cart.get(o.posRequestId)){
            items.push({orderId:o.id,menuId,price,quantity});
            costs.push({orderId:o.id,menuId,quantity,cost,revenue:price*quantity});
        }
        payments.push({orderId:o.id,amount:o.totalPrice,bankCode:o.paymentMethod,status:'DIRECT_RECEIPT',
            createdAt:new Date(+o.createdAt+20*60000),orderInfo:o.posRequestId});
    }
    await tx.orderItem.createMany({data:items});
    await tx.dishCost.createMany({data:costs});
    await tx.payment.createMany({data:payments});
    const offers=[['DEMO10',10,100000],['DEMO15',15,250000],['DEMO50K',50000,450000],['DEMO100K',100000,800000]];
    await tx.voucher.createMany({skipDuplicates:true,data:offers.map(([code,discountValue,minOrderValue])=>({
        code,discountValue,minOrderValue,discountType:discountValue>100?'FIXED':'PERCENT',isPublic:true,
        usageLimit:100,expiryDate:new Date(midnight+91*day-1)
    }))});
    return inserted.length;
}
module.exports=seed;
