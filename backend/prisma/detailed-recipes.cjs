const { PrismaClient } = require('@prisma/client');
const catalog = require('./demo-catalog.json');
const { choicesFor } = require('../src/utils/qrChoices');

// Indicative VND per g or ml. Prepared components are purchased stock here.
const grams = {
    'Hành tây':20,'Hành lá':40,'Rau thơm':60,'Giá đỗ':18,'Ớt':60,'Tỏi':60,
    'Đường':24,'Muối':10,'Tiêu':230,'Sả':25,'Mắm ruốc':110,'Gừng':40,
    'Lá chanh':120,'Đậu phộng':65,'Hành phi':150,'Dưa leo':22,'Cà rốt':25,
    'Xà lách':45,'Nấm mèo':180,'Miến khô':75,'Wasabi':420,'Gừng ngâm':110,
    'Đá viên':2,'Bì trộn thính':115,'Chả trứng':110,'Sườn heo':145,'Đồ chua':35,
    'Dứa':30,'Đậu bắp':35,'Bạc hà dọc mùng':28,'Me vắt':80,'Ớt chuông':65,
    'Bơ lạt':210,'Bột nghệ':150,'Sa tế':120,'Mùi tàu':70,'Rau ngổ':60,
    'Hành tím':55,'Nước màu':55,'Củ cải trắng':25,'Mè rang':110
};
const liquids = {
    'Nước dùng bò':15,'Nước dùng bún bò':16,'Nước dùng rau củ':9,'Nước mắm':65,
    'Dầu ăn':42,'Nước tương':45,'Giấm gạo':25,'Dầu hào':80,'Nước cốt dừa':55,
    'Nước dừa':22,'Nước lọc':1,'Sốt tương đậu':75,'Nước mắm pha':30
};
const extras = Object.entries({...grams,...liquids}).map(([name,unitCost])=>{
    const unit = Object.hasOwn(liquids,name) ? 'ml' : 'g';
    const stock = name.startsWith('Nước dùng') || name==='Nước lọc' ? 20000 :
        ['Đá viên','Nước mắm pha'].includes(name) ? 10000 : unitCost>=100 ? 500 : 3000;
    return {name,unit,unitCost,stock,minimum:stock/5};
});

// One serving, then incremental quantities for size L only.
const portions = {
'Gỏi Ngó Sen Tôm Thịt':['Ngó sen 120,Tôm 65,Thịt heo 60,Cà rốt 30,Rau thơm 10,Đậu phộng 12,Hành phi 5,Nước mắm pha 35,Ớt 2'],
'Chả Giò Hải Sản':['Hải sản 80,Bánh tráng 4,Cà rốt 20,Nấm mèo 4,Miến khô 12,Hành tím 5,Tiêu 1,Dầu ăn 20,Xà lách 30,Nước mắm pha 30'],
'Salad Rau Củ Tươi':['Xà lách 100,Cà chua 70,Dưa leo 65,Cà rốt 25,Hành tây 15,Giấm gạo 12,Dầu ăn 8,Mật ong 6,Mè rang 3'],
'Phở Bò Đặc Biệt':['Thịt bò 120,Bánh phở 180,Nước dùng bò 400,Hành tây 20,Hành lá 10,Rau thơm 30,Giá đỗ 40,Chanh 15,Ớt 5,Tiêu 1','Thịt bò 25,Bánh phở 60,Nước dùng bò 80'],
'Bún Bò Huế':['Bún tươi 180,Thịt bò 80,Nước dùng bún bò 400,Hành tây 15,Hành lá 8,Sả 5,Mắm ruốc 3,Sa tế 5,Giá đỗ 40,Rau thơm 20,Chanh 15','Bún tươi 60,Thịt bò 25,Nước dùng bún bò 80'],
'Cơm Rang Dưa Bò':['Thịt bò 65,Gạo 100,Dưa cải 50,Hành lá 8,Tỏi 5,Dầu ăn 14,Nước tương 8,Dầu hào 6,Tiêu 1','Gạo 35,Thịt bò 20,Dưa cải 15,Dầu ăn 4'],
'Bún Chả Hà Nội':['Thịt heo 130,Bún tươi 180,Đồ chua 40,Nước mắm pha 100,Rau thơm 35,Xà lách 40,Hành tím 8,Nước màu 4,Tiêu 1,Nước mắm 8','Bún tươi 60,Thịt heo 35,Nước mắm pha 25'],
'Gà Nướng Mật Ong':['Thịt gà 600,Mật ong 25,Tỏi 15,Hành tím 12,Nước mắm 15,Dầu ăn 12,Tiêu 2,Dưa leo 60,Rau thơm 15'],
'Sashimi Cá Ngừ':['Cá ngừ 180,Wasabi 5,Nước tương 20,Gừng ngâm 15,Củ cải trắng 45'],
'Phở Chay Nấm Hương':['Bánh phở 180,Nước dùng rau củ 400,Nấm hương 35,Đậu hũ 60,Giá đỗ 40,Rau thơm 20,Chanh 15,Nước tương 8,Ớt 3','Bánh phở 65,Nước dùng rau củ 80,Nấm hương 12,Đậu hũ 20'],
'Trà Đá Chanh Mát Lạnh':['Trà 5,Chanh 25,Đường 18,Nước lọc 220,Đá viên 100','Trà 2,Chanh 10,Đường 6,Nước lọc 100,Đá viên 40'],
'Bia Sài Gòn':['Bia Sài Gòn 1'],
'Pepsi Lon':['Pepsi 1'],
'Cà Phê Sữa Đá':['Cà phê 25,Sữa đặc 30,Nước lọc 80,Đá viên 100'],
'Nước Ép Cam Tươi':['Cam 350,Đá viên 80'],
'Bánh Xèo Miền Tây':['Bột gạo 100,Nước cốt dừa 60,Nước lọc 130,Bột nghệ 2,Tôm 55,Thịt heo 65,Giá đỗ 80,Hành lá 8,Dầu ăn 20,Xà lách 60,Rau thơm 30,Nước mắm pha 45'],
'Bánh Cuốn Chả Lụa':['Bột gạo 90,Nước lọc 220,Thịt heo 35,Nấm mèo 5,Hành phi 8,Dầu ăn 6,Chả lụa 65,Giá đỗ 35,Rau thơm 12,Nước mắm pha 45'],
'Bún Thịt Nướng':['Bún tươi 180,Thịt heo 120,Sả 10,Tỏi 5,Nước mắm 8,Đường 5,Dưa leo 40,Đồ chua 35,Rau thơm 20,Đậu phộng 10,Nước mắm pha 45','Bún tươi 60,Thịt heo 35,Nước mắm pha 15'],
'Cơm Tấm Sườn Bì Chả':['Gạo 110,Sườn heo 150,Bì trộn thính 35,Chả trứng 45,Đồ chua 35,Dưa leo 30,Cà chua 25,Hành lá 8,Dầu ăn 8,Nước mắm pha 40,Tỏi 5,Mật ong 8','Gạo 40,Sườn heo 30,Bì trộn thính 10'],
'Gỏi Cuốn Tôm Thịt':['Tôm 45,Thịt heo 40,Bánh tráng 3,Bún tươi 50,Xà lách 30,Rau thơm 12,Dưa leo 30,Sốt tương đậu 35,Đậu phộng 6'],
'Gà Hấp Lá Chanh':['Thịt gà 600,Lá chanh 8,Gừng 20,Sả 30,Muối 5,Tiêu 2,Chanh 20,Ớt 3'],
'Cá Kho Tộ':['Cá lóc 380,Nước mắm 25,Nước màu 8,Đường 12,Hành tím 12,Tỏi 8,Tiêu 3,Ớt 5,Nước dừa 150,Dầu ăn 10,Hành lá 8'],
'Canh Chua Cá Lóc':['Cá lóc 250,Cà chua 100,Dứa 80,Đậu bắp 60,Bạc hà dọc mùng 60,Me vắt 25,Giá đỗ 50,Rau ngổ 8,Mùi tàu 8,Nước mắm 15,Đường 15,Nước lọc 650'],
'Bò Lúc Lắc Khoai Tây':['Thịt bò 200,Khoai tây 150,Ớt chuông 50,Hành tây 50,Tỏi 8,Dầu hào 12,Nước tương 10,Bơ lạt 8,Dầu ăn 20,Tiêu 2'],
'Đậu Hũ Sốt Cà Chua':['Đậu hũ 250,Cà chua 150,Hành lá 10,Hành tím 6,Dầu ăn 15,Nước tương 10,Đường 4,Muối 1,Tiêu 1']
};
function recipe(menu) {
    const [base,large] = portions[menu.name];
    const opts = choicesFor(menu);
    if (!!large !== !!opts.large) throw Error(menu.name);
    function parse(text,variant) {
        return text.split(',').map(line=>{
            const [,name,qty] = line.match(/^(.+) ([1-9]\d*)$/);
            return [name,variant,Number(qty)];
        });
    }
    return [...parse(base,'base'),...(large?parse(large,'large'):[]),
        ...(opts.toppings.some(t=>t.code==='egg')?[['Trứng gà','egg',1]]:[])];
}

async function upgrade(tx) {
    const ingredients = new Map((await tx.ingredient.findMany()).map(i=>[i.name,i]));
    const dishes = await tx.menu.findMany({include:{recipe:{include:{ingredient:true}}}});
    const key = rows=>JSON.stringify(rows.map(r=>JSON.stringify(r)).sort());
    const changes = [];
    for (const original of catalog.menus) {
        const matches = dishes.filter(m=>m.name===original.name);
        if (matches.length!==1) throw Error('Missing or duplicate: '+original.name);
        const dish = matches[0];
        const current = key(dish.recipe.map(r=>[r.ingredient.name,r.variant,r.amount]));
        const next = recipe(dish);
        if (current===key(next)) continue;
        if (current!==key(original.recipe)) throw Error('Custom recipe: '+dish.name);
        changes.push({menuId:dish.id,next});
    }
    if (!changes.length) return 0;
    for (const item of [...catalog.materials,...extras]) {
        const existing = ingredients.get(item.name);
        if (existing && existing.unit!==item.unit) throw Error(item.name);
        if (!existing) {
            const moves = {create:{kind:'IN',delta:item.stock,unitCost:item.unitCost,note:'Demo 35A'}};
            ingredients.set(item.name,await tx.ingredient.create({data:{...item,moves}}));
        }
    }
    for (const {menuId,next} of changes) {
        const data = next.map(([name,variant,amount])=>({menuId,ingredientId:ingredients.get(name).id,variant,amount}));
        await tx.recipeLine.deleteMany({where:{menuId}});
        await tx.recipeLine.createMany({data});
    }
    return changes.length;
}
if (require.main===module) {
    require('dotenv').config();
    const u = new URL(process.env.DATABASE_URL);
    if (u.hostname!=='127.0.0.1'||u.port!=='3306'||u.pathname!=='/restaurant_db'||process.env.NODE_ENV==='production'||!process.argv.includes('--local-demo')) throw Error('Local demo only');
    const db = new PrismaClient();
    db.$transaction(upgrade,{isolationLevel:'Serializable',timeout:30000})
        .then(n=>console.log('Updated:',n)).catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.$disconnect());
}
module.exports={upgrade,recipe,extras};
