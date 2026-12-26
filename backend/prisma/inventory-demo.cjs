// Add missing demo recipes only. Existing recipes and ingredient balances stay intact.
const { PrismaClient } = require('@prisma/client');
const { choicesFor } = require('../src/utils/qrChoices');
const db = new PrismaClient();
const materials = {
    beef:['Thịt bò',210], pork:['Thịt heo',125], shrimp:['Tôm',190], lotus:['Ngó sen',65],
    seafood:['Hải sản',160], wrap:['Bánh tráng',500,'cái'], veg:['Rau củ',38], pho:['Bánh phở',18],
    bun:['Bún tươi',17], rice:['Gạo',23], pickle:['Dưa cải',32], chicken:['Thịt gà',95],
    honey:['Mật ong',120,'ml'], tuna:['Cá ngừ',300], mushroom:['Nấm hương',170],
    tea:['Trà',180], lemon:['Chanh',40], beer:['Bia Sài Gòn',11500,'cái'], soda:['Pepsi',8500,'cái'],
    coffee:['Cà phê',220], milk:['Sữa đặc',54,'ml'], orange:['Cam',31], flour:['Bột gạo',28],
    ham:['Chả lụa',145], fish:['Cá lóc',115], potato:['Khoai tây',32], tofu:['Đậu hũ',30],
    tomato:['Cà chua',29], egg:['Trứng gà',3000,'cái']
};
const recipes = {
    'Gỏi Ngó Sen Tôm Thịt':{lotus:120,shrimp:65,pork:60},
    'Chả Giò Hải Sản':{seafood:80,wrap:4,veg:30},
    'Salad Rau Củ Tươi':{veg:250,tomato:80},
    'Phở Bò Đặc Biệt':{beef:120,pho:180},
    'Bún Bò Huế':{beef:80,bun:180,veg:40},
    'Cơm Rang Dưa Bò':{rice:100,beef:65,pickle:50},
    'Bún Chả Hà Nội':{bun:180,pork:130,veg:50},
    'Gà Nướng Mật Ong':{chicken:600,honey:25},
    'Sashimi Cá Ngừ':{tuna:180},
    'Phở Chay Nấm Hương':{pho:180,mushroom:60,veg:60},
    'Trà Đá Chanh Mát Lạnh':{tea:5,lemon:25},
    'Bia Sài Gòn':{beer:1}, 'Pepsi Lon':{soda:1},
    'Cà Phê Sữa Đá':{coffee:25,milk:30}, 'Nước Ép Cam Tươi':{orange:350},
    'Bánh Xèo Miền Tây':{flour:100,shrimp:55,pork:65,veg:50},
    'Bánh Cuốn Chả Lụa':{flour:90,ham:65,pork:35},
    'Bún Thịt Nướng':{bun:180,pork:120,veg:60},
    'Cơm Tấm Sườn Bì Chả':{rice:110,pork:150,ham:40},
    'Gỏi Cuốn Tôm Thịt':{wrap:3,shrimp:45,pork:40,bun:50},
    'Gà Hấp Lá Chanh':{chicken:600,lemon:15},
    'Cá Kho Tộ':{fish:380}, 'Canh Chua Cá Lóc':{fish:250,tomato:100,veg:100},
    'Bò Lúc Lắc Khoai Tây':{beef:200,potato:150},
    'Đậu Hũ Sốt Cà Chua':{tofu:250,tomato:100}
};
async function main() {
    const url = new URL(process.env.DATABASE_URL);
    if (url.hostname !== '127.0.0.1' || url.port !== '3306' || url.pathname !== '/restaurant_db' ||
        process.env.NODE_ENV === 'production' || !process.argv.includes('--local-demo')) throw Error('Local demo only');
    await db.$transaction(async tx => {
        const menus = await tx.menu.findMany({where:{recipe:{none:{}}}});
        const ids = new Map();
        const lines = [];
        for (const dish of menus) {
            const formula = recipes[dish.name];
            if (!Object.hasOwn(recipes,dish.name)) continue;
            const add = async (key,amount,variant) => {
                const [name,unitCost,unit='g'] = materials[key];
                if (!ids.has(key)) {
                    const stock = unit==='cái'?100:unit==='ml'?3000:20000;
                    const row = await tx.ingredient.upsert({where:{name},update:{},create:{
                        name,unit,unitCost,stock,minimum:stock/5,moves:{create:{kind:'IN',delta:stock,unitCost,note:'Demo'}}
                    }});
                    if(row.unit!==unit) throw Error('Unit mismatch: '+name);
                    ids.set(key,row.id);
                }
                lines.push({menuId:dish.id,ingredientId:ids.get(key),amount,variant});
            };
            const opts = choicesFor(dish);
            for(const [key,n] of Object.entries(formula)){
                await add(key,n,'base');
                if(opts.large) await add(key,Math.ceil(n/3),'large');
            }
            if(opts.toppings.some(t=>t.code==='egg')) await add('egg',1,'egg');
        }
        if(lines.length) await tx.recipeLine.createMany({data:lines});
        console.log('Recipes added:',new Set(lines.map(l=>l.menuId)).size);
    },{timeout:30000});
}
main().catch(err=>{ console.error(err.message);process.exitCode=1; }).finally(()=>db.$disconnect());
