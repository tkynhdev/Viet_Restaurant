const {PrismaClient}=require('@prisma/client');
const {seed,portions,recipe}=require('./culinary-recipes.cjs');
const dishes=require('./culinary-menu.json');

async function append(tx){
    const existing=await tx.menu.findMany({select:{id:true,name:true,image:true}});
    if(existing.some(d=>d.image?.startsWith('/uploads/culinary-')))return {skipped:true};
    if(existing.length!==25||dishes.length!==18||new Set(dishes.map(d=>d.image)).size!==18)
        throw Error('Unexpected demo catalog');
    if(await tx.menu.count({where:{name:{in:dishes.map(d=>d.name)}}}))throw Error('Duplicate name');
    await tx.menu.createMany({data:dishes});
    const result=await seed(tx,'Nhập kho demo Culinary');
    const rows=await tx.menu.findMany({where:{image:{in:dishes.map(d=>d.image)}},include:{recipe:{include:{ingredient:true}}}});
    const normalize=lines=>JSON.stringify(lines.map(l=>[l.name,l.amount,l.variant]).sort());
    for(const key of Object.keys(portions)){
        const dish=rows.find(d=>d.image==='/uploads/culinary-'+key+'.webp');
        if(!dish||normalize(dish.recipe.map(l=>({...l,name:l.ingredient.name})))!==normalize(recipe(key)))
            throw Error('Recipe mismatch');
    }
    return {...result,lines:rows.reduce((n,d)=>n+d.recipe.length,0)};
}
module.exports=append;
if(require.main===module){
    const url=new URL(process.env.DATABASE_URL);
    if(url.pathname==='/restaurant_demo'&&process.env.FRONTEND_URL?.replace(/\/$/,'')==='https://http--restaurant-web--5x48cdw5xdz5.code.run'){
        const db=new PrismaClient();
        db.$transaction(append,{isolationLevel:'Serializable',timeout:45000})
            .then(result=>console.log('Culinary import',result))
            .catch(err=>console.error('Culinary import rolled back',err.code||err.name))
            .finally(()=>db.$disconnect());
    }
}
