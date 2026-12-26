const { PrismaClient } = require('@prisma/client');
const { menus, materials } = require('./demo-catalog.json');

async function populate(tx) {
    if (await tx.ingredient.count()) return false;
    const current = await tx.menu.findMany({select:{id:true,name:true}});
    const dishes = new Map(current.map(m => [m.name,m.id]));
    if (current.length !== 15 || !menus.slice(0,15).every(m => dishes.has(m.name))) return false;
    const ids = new Map();
    for (const material of materials) {
        const {stock, unitCost} = material;
        const row = await tx.ingredient.create({data:{
            ...material, moves:{create:{kind:'IN',delta:stock,unitCost,note:'Demo'}}
        }});
        ids.set(material.name,row.id);
    }
    const lines = [];
    for (const {recipe,...menu} of menus) {
        const menuId = dishes.get(menu.name) ?? (await tx.menu.create({data:menu})).id;
        for (const [name,variant,amount] of recipe) {
            lines.push({menuId,ingredientId:ids.get(name),variant,amount});
        }
    }
    await tx.recipeLine.createMany({data:lines});
    return true;
}

async function run() {
    if (process.env.FRONTEND_URL?.replace(/\/$/,'') !== 'https://http--restaurant-web--5x48cdw5xdz5.code.run'
        || new URL(process.env.DATABASE_URL).pathname !== '/restaurant_demo') return;
    const db = new PrismaClient();
    try {
        const added = await db.$transaction(populate,{isolationLevel:'Serializable',timeout:30000});
        console.log('Demo catalog:',added ? 'added' : 'skipped');
        const changed = await db.$transaction(async tx=>{
            if (await tx.stockMove.findFirst({where:{note:'Demo 35A'}})) return 0;
            if (await tx.menu.count()!==25 || await tx.ingredient.count()!==29) return 0;
            return require('./detailed-recipes.cjs').upgrade(tx);
        },{isolationLevel:'Serializable',timeout:30000});
        console.log('Detailed demo recipes:',changed);
        const sales=await db.$transaction(require('./sales-demo.cjs'),{isolationLevel:'Serializable',timeout:60000});
        console.log('Demo sales:',sales);
    } finally {
        await db.$disconnect();
    }
}

if (require.main === module) run().catch(e => {
    console.error('Demo catalog rolled back or unavailable',e.code);
});
module.exports = populate;
