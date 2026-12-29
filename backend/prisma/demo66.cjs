const bcrypt=require('bcryptjs');
const {randomBytes}=require('node:crypto');
const names={ADMIN:'quantri66',CUSTOMER:'khach66',STAFF:'phucvu66',CHEF:'bep66',CASHIER:'thungan66'};

// Only called inside a fresh demo database or the disposable acceptance suite.
async function prepare66(db,prefix=''){
    const accounts={};
    for(const [role,name] of Object.entries(names)){
        const password=randomBytes(10).toString('hex');
        const username=prefix+name;
        const user=await db.user.create({data:{username,role,password:await bcrypt.hash(password,10)}});
        accounts[role]={id:user.id,username,password};
    }
    const table=await db.table.create({data:{name:prefix+'Bàn 66',capacity:4}});
    const meat=await db.ingredient.create({data:{name:prefix+'Thịt bò',unit:'g',stock:1000,minimum:700,unitCost:200}});
    const dish=await db.menu.create({data:{name:prefix+'Phở bò',category:'DoAn',price:75000,image:'/uploads/seed/pho-bo.jpg',
        recipe:{create:{ingredientId:meat.id,amount:150,variant:'base'}}}});
    await db.menu.createMany({data:[
        {name:prefix+'Chả giò',price:45000,category:'DoAn',image:'/uploads/seed/cha-gio.jpg'},
        {name:prefix+'Cà phê sữa đá',price:30000,category:'DoUong',image:'/uploads/seed/ca-phe-sua-da.jpg'}
    ]});
    const booking=await db.reservation.create({data:{name:prefix+'Khách demo 66',phone:'0900000066',people:2,
        date:new Date(Date.now()+25*60000),userId:accounts.CUSTOMER.id,note:'Lượt đặt mẫu để diễn tập'}});
    return {accounts,table,dish,meat,booking};
}
module.exports={prepare66};
