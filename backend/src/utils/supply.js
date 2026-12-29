const { Prisma } = require('@prisma/client');
const { OrderError } = require('./orderValidation');
const day = (offset=0) => new Date(Date.now()+7*3600000+offset*86400000).toISOString().slice(0,10);

// Call under Ingredient FOR UPDATE. QR quotes only plan, approval consumes.
async function plan(tx,id,row,amount,discardId) {
    const lots = await tx.$queryRaw`SELECT id, remaining, expires, unitCost FROM SupplyLot
        WHERE ingredientId=${id} AND remaining>0 ORDER BY expires,id FOR UPDATE`;
    const today = day();
    const legacy = row.stock-lots.reduce((n,l)=>n+l.remaining,0);
    let left=amount, cost=new Prisma.Decimal(0);
    const usage=[];
    for(const lot of lots){
        if(discardId ? lot.id!==discardId : lot.expires<today) continue;
        const qty=Math.min(left,lot.remaining);
        cost=cost.plus(lot.unitCost.times(qty));
        usage.push({id:lot.id,qty});
        left-=qty;
        if(!left) break;
    }
    if(legacy<0 || left>(discardId?0:legacy))
        throw new OrderError(409,'Không đủ nguyên liệu còn hạn hoặc số lượng lô không hợp lệ.');
    cost=cost.plus(row.unitCost.times(left));
    return {usage,cost,unitCost:cost.div(amount)};
}
async function apply(tx,usage,restore=false){
    for(const {id,qty} of usage || []){
        await tx.supplyLot.update({where:{id},data:{remaining:{increment:restore?qty:-qty}}});
    }
}
module.exports={plan,apply,day};
