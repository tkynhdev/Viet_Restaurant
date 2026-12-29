// Run from backend with node prisma/demo56.cjs --apply-local. Never reset existing data.
require('dotenv').config({quiet:true});
const {PrismaClient}=require('@prisma/client');
const {randomUUID}=require('node:crypto');
const {schema}=require('../src/utils/deals');
const prefix='DEMO56-';
const day=(age=0)=>new Date(Date.now()+7*3600000-age*86400000).toISOString().slice(0,10);
const at=(date,time)=>new Date(date+'T'+time+':00+07:00');

async function seed(tx){
    // A unique first username prevents two simultaneous runs committing duplicate stock.
    if(await tx.user.findUnique({where:{username:prefix+'Mai'}}))return {skipped:true};
    const addUser=(name,role)=>tx.user.create({data:{username:prefix+name,role,isActive:false}});
    const staff=[
        [await addUser('Mai','STAFF'),'10:00','16:00',35000],
        [await addUser('Khoa','CHEF'),'14:00','22:00',55000],
        [await addUser('Vy','CASHIER'),'09:00','17:00',42000]
    ];
    const actorId=staff[0][0].id;
    const sources=['Nông trại Đà Lạt','Thực phẩm An Phú','Kho khô Bình Minh'];
    const suppliers=[];
    for(const [i,name] of sources.entries()){
        suppliers.push(await tx.supplier.create({data:{name:prefix+name,phone:'000000005'+i}}));
    }
    const lots=[
        [0,'Cà chua',1500,4],[0,'Cà chua',2500,10],[0,'Khoai tây',4000,18],
        [0,'Cam',3500,6],[1,'Thịt bò',2500,20],[1,'Tôm',1500,15],
        [1,'Thịt gà',2200,5],[2,'Gạo',10000,120],[2,'Bột gạo',3000,90],
        [2,'Cà phê',1200,150]
    ];
    for(const [i,[vendor,name,quantity,life]] of lots.entries()){
        const ingredient=await tx.ingredient.findUniqueOrThrow({where:{name}});
        if(ingredient.unit!=='g')throw Error('Sai đơn vị '+name);
        const ingredientId=ingredient.id,unitCost=ingredient.unitCost;
        const code=prefix+'LO'+String(i+1).padStart(2,'0'),requestId=randomUUID();
        const lot=await tx.supplyLot.create({data:{ingredientId,unitCost,requestId,code,actorId,
            supplierId:suppliers[vendor].id,manufactured:day(1),expires:day(-life),quantity,remaining:quantity}});
        await tx.ingredient.update({where:{id:ingredientId},data:{stock:{increment:quantity}}});
        await tx.stockMove.create({data:{ingredientId,unitCost,requestId,actorId,kind:'IN',delta:quantity,
            note:'Lô '+code,lotUsage:{lines:[{id:lot.id,qty:quantity}]}}});
    }
    // Previous completed days only. Keep the last shift available for an overtime approval demo.
    for(const [i,[user,start,end,hourly]] of staff.entries()){
        for(let age=1;age<=7;age++){
            const workDate=day(age),userId=user.id;
            const extra=age===2?30:age===1&&i===1?45:0;
            const late=age===3+i;
            await tx.workShift.create({data:{userId,workDate,start,end,hourly,
                overtimeRate:hourly*1.5,approved:age===2?extra:0}});
            await tx.timekeeping.create({data:{userId,workDate,location:prefix+'Culinary',
                checkIn:new Date(+at(workDate,start)+(late?12:-3)*60000),
                checkOutTime:age===1&&i===0?null:new Date(+at(workDate,end)+extra*60000),
                status:late?'LATE':'ON_TIME'}});
        }
    }
    const menu=await tx.menu.findMany({where:{isAvailable:true,recipe:{some:{variant:'base'}}},
        include:{recipe:{where:{variant:'base'},include:{ingredient:true}}}});
    function dish(name){
        const matches=menu.filter(m=>m.name===name);
        if(matches.length!==1)throw Error('Cần đúng một món đang bán có công thức: '+name);
        return matches[0];
    }
    const sets=[
        ['Phở Bò Đặc Biệt','Nước Ép Cam Tươi'],
        ['Cá hồi áp chảo','Panna cotta vani','Trà đào lạnh'],
        ['Bò Lúc Lắc Khoai Tây','Gỏi Cuốn Tôm Thịt','Cà Phê Sữa Đá'],
        ['Ribeye nướng hương thảo','Súp kem nấm','Spritz bưởi hương thảo'],
        ['Bún Chả Hà Nội','Trà Đá Chanh Mát Lạnh']
    ].map(names=>names.map(dish));
    const combo=index=>({items:sets[index].map(({id})=>({id,quantity:1}))});
    const deals=[
        ['PHO',15,combo(0)],['SALMON',20,combo(1)],
        ['TRUA',12,{...combo(2),hours:{start:'11:00',end:'14:00'}}],
        ['CHIEU',10,{hours:{start:'14:00',end:'17:00'}}]
    ];
    for(const [name,discountValue,deal] of deals){
        await tx.voucher.create({data:{code:prefix+name,discountType:'PERCENT',discountValue,
            expiryDate:at(day(-90),'23:59'),usageLimit:100,isPublic:true,
            deal:await schema.validateAsync(deal)}});
    }
    // Historical sales predate the opening inventory. Store costs without consuming today's lots.
    const customers=[['Lan',[2,6,12,19,26,34]],['Minh',[3,11,25]],['An',[4]],
        ['Bao',[5,18]],['Thu',[43,70]],['Linh',[]]];
    let count=0,revenue=0;
    for(const [i,[name,ages]] of customers.entries()){
        const {id:userId}=await addUser(name,'CUSTOMER');
        for(const [j,age] of ages.entries()){
            const items=[],costs=[];
            let totalPrice=0;
            for(const m of sets[(i+j)%sets.length]){
                const quantity=1;
                const cost=m.recipe.reduce((sum,r)=>sum+r.amount*Number(r.ingredient.unitCost),0);
                items.push({menuId:m.id,quantity,price:m.price});
                costs.push({menuId:m.id,quantity,cost,revenue:m.price});
                totalPrice+=m.price;
            }
            const posRequestId=prefix+name+'-'+age,createdAt=at(day(age),j%2?'18:30':'11:30');
            const paymentMethod=['CASH','BANK','MOMO'][count%3];
            await tx.order.create({data:{userId,posRequestId,createdAt,subtotal:totalPrice,totalPrice,
                paymentStatus:'PAID',orderStatus:'COMPLETED',paymentMethod,items:{create:items},costs:{create:costs},
                payments:{create:{amount:totalPrice,bankCode:paymentMethod,status:'DIRECT_RECEIPT',
                    createdAt:new Date(+createdAt+30*60000),orderInfo:posRequestId}}}});
            count++;revenue+=totalPrice;
        }
    }
    return {suppliers:suppliers.length,lots:lots.length,employees:staff.length,shifts:staff.length*7,
        customers:customers.length,orders:count,revenue,vouchers:deals.length};
}

async function main(){
    const url=new URL(process.env.DATABASE_URL);
    if(process.env.NODE_ENV==='production'||url.hostname!=='127.0.0.1'||url.port!=='3306'||
       url.pathname!=='/restaurant_db'||!process.argv.includes('--apply-local'))throw Error('Local demo only');
    const db=new PrismaClient();
    try{console.log(await db.$transaction(seed,{timeout:30000}));}
    finally{await db.$disconnect();}
}
if(require.main===module)main().catch(e=>{console.error(e.code||e.message);process.exitCode=1;});
module.exports=seed;

