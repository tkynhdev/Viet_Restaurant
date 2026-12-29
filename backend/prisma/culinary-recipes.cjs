const { PrismaClient } = require('@prisma/client');
const { materials } = require('./demo-catalog.json');
const { extras } = require('./detailed-recipes.cjs');

// Demo purchase costs in VND/g or VND/ml. Sauces, strained egg and cooked
// chickpeas are stocked as prepared components. Wine is poured by the glass.
const grams = {
    'Burrata':650,'Húng quế':120,'Cồi sò điệp':590,'Súp lơ trắng':65,'Cỏ xạ hương':700,
    'Củ dền':32,'Phô mai dê':780,'Hạt óc chó':320,'Nấm mỡ':115,'Nấm đùi gà':75,
    'Bò ribeye':560,'Hương thảo':480,'Phi lê cá hồi':470,'Măng tây':125,'Chanh vàng':95,
    'Thì là':90,'Gạo Arborio':150,'Parmesan':650,'Sốt nấm truffle':1150,
    'Ức vịt':260,'Anh đào bỏ hạt':320,'Ớt Aleppo':700,'Mì trứng Pappardelle khô':180,
    'Ớt khô':180,'Phi lê cá chẽm':235,'Đậu Hà Lan':72,'Đậu gà chín':65,'Mùi tây':160,
    'Sô-cô-la đen':380,'Mâm xôi':450,'Lòng đỏ trứng thanh trùng':160,'Hạt dẻ cười':650,
    'Bột mì':24,'Trứng nguyên quả thanh trùng':95,'Gelatin':490,'Quả mọng hỗn hợp':280,
    'Trà đen':260,'Đào ngâm':95,'Lá bạc hà':180,'Bưởi hồng':85
};
const liquids = {
    'Dầu ô liu':265,'Giấm balsamic':240,'Kem sữa':155,'Nước cốt bò':150,
    'Nước cốt vịt':145,'Chiết xuất vani':1800,'Vang Pinot Noir':510,
    'Vang Chardonnay':480,'Nước đường':28,'Soda':23,'Xi-rô hương thảo':155
};

// One portion. Do not count water discarded after boiling pasta.
const portions = {
    burrata:{'Burrata':100,'Cà chua':130,'Húng quế':4,'Dầu ô liu':10,'Muối':1,'Tiêu':1},
    scallops:{'Cồi sò điệp':120,'Súp lơ trắng':100,'Bơ lạt':22,'Cỏ xạ hương':2,'Muối':1},
    beets:{'Củ dền':130,'Phô mai dê':35,'Hạt óc chó':15,'Rau thơm':5,'Giấm balsamic':12,'Dầu ô liu':6},
    soup:{'Nấm mỡ':70,'Nấm đùi gà':45,'Nước dùng rau củ':160,'Kem sữa':35,'Cỏ xạ hương':1,'Hành tây':20,'Muối':1},
    ribeye:{'Bò ribeye':250,'Hương thảo':3,'Hành tím':25,'Bơ lạt':20,'Nước cốt bò':45,'Muối':2,'Tiêu':1},
    salmon:{'Phi lê cá hồi':180,'Măng tây':90,'Bơ lạt':18,'Chanh vàng':35,'Thì là':4,'Muối':2},
    risotto:{'Gạo Arborio':85,'Nấm mỡ':75,'Nước dùng rau củ':320,'Parmesan':20,'Sốt nấm truffle':12,'Hành tây':20,'Bơ lạt':12},
    duck:{'Ức vịt':200,'Anh đào bỏ hạt':55,'Khoai tây':150,'Bơ lạt':20,'Ớt Aleppo':1,'Nước cốt vịt':45,'Muối':2},
    pappardelle:{'Mì trứng Pappardelle khô':95,'Thịt bò':120,'Cà chua':100,'Hành tây':30,'Ớt khô':1,'Parmesan':15,'Dầu ô liu':8},
    seabass:{'Phi lê cá chẽm':180,'Đậu Hà Lan':90,'Bơ lạt':25,'Chanh vàng':35,'Muối':2,'Tiêu':1},
    cauliflower:{'Súp lơ trắng':210,'Đậu gà chín':90,'Mùi tây':6,'Chanh':30,'Ớt':3,'Dầu ô liu':15,'Muối':2},
    chocolate:{'Sô-cô-la đen':40,'Kem sữa':55,'Mâm xôi':25,'Lòng đỏ trứng thanh trùng':15,'Hạt dẻ cười':8,'Đường':8},
    tart:{'Cam':90,'Mật ong':12,'Bột mì':35,'Bơ lạt':22,'Trứng nguyên quả thanh trùng':28,'Hạt dẻ cười':8,'Đường':12},
    panna:{'Kem sữa':110,'Chiết xuất vani':1,'Gelatin':2,'Quả mọng hỗn hợp':40,'Đường':14,'Nước lọc':10},
    pinot:{'Vang Pinot Noir':150},
    chardonnay:{'Vang Chardonnay':150},
    peach:{'Trà đen':5,'Nước lọc':200,'Đào ngâm':55,'Lá bạc hà':2,'Nước đường':20,'Đá viên':100},
    spritz:{'Bưởi hồng':120,'Soda':150,'Xi-rô hương thảo':20,'Hương thảo':2,'Đá viên':100}
};
const peachLarge = {'Trà đen':2,'Nước lọc':80,'Đào ngâm':20,'Nước đường':8,'Đá viên':40};
const stock = new Map([...materials,...extras].map(m=>[m.name,m]));
for (const [unit,prices] of [['g',grams],['ml',liquids]]) {
    for(const [name,unitCost] of Object.entries(prices)) stock.set(name,{name,unit,unitCost});
}
function recipe(key) {
    return [ ['base',portions[key]], ['large',key==='peach'?peachLarge:{}] ]
        .flatMap(([variant,values])=>Object.entries(values).map(([name,amount])=>({name,amount,variant})));
}
async function seed(tx,note='Culinary demo local') {
    const dishes=await tx.menu.findMany({where:{image:{startsWith:'/uploads/culinary-'}},include:{recipe:true}});
    const existing=new Map((await tx.ingredient.findMany()).map(i=>[i.name,i]));
    let created=0, added=0;
    for(const key of Object.keys(portions)) {
        const matches=dishes.filter(d=>d.image==='/uploads/culinary-'+key+'.webp');
        if(matches.length!==1) throw Error('Missing or duplicate: '+key);
        const dish=matches[0];
        if(dish.recipe.length) continue; // Preserve edits made by kitchen staff.
        const data=[];
        for(const {name,amount,variant} of recipe(key)) {
            const spec=stock.get(name);
            if(!existing.has(name)) {
                const minimum=Math.max(5,amount*3);
                const initial=name.startsWith('Vang ')?3000:minimum*6;
                const row=await tx.ingredient.create({data:{
                    name,unit:spec.unit,unitCost:spec.unitCost,stock:initial,minimum,
                    moves:{create:{kind:'IN',delta:initial,unitCost:spec.unitCost,note}}
                }});
                existing.set(name,row);
                added++;
            }
            const item=existing.get(name);
            if(item.unit!==spec.unit) throw Error('Unit mismatch: '+name);
            data.push({menuId:dish.id,ingredientId:item.id,variant,amount});
        }
        await tx.recipeLine.createMany({data});
        created++;
    }
    return {created,added};
}
if(require.main===module) {
    if(!process.argv.includes('--local-demo') || process.env.NODE_ENV==='production') throw Error('Local only');
    const db=new PrismaClient({datasources:{db:{url:'mysql://root@127.0.0.1:3306/restaurant_db'}}});
    db.$transaction(seed,{isolationLevel:'Serializable',timeout:30000})
      .then(console.log).catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.$disconnect());
}
module.exports={portions,recipe,stock,seed};

