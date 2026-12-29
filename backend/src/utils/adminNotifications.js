const {kitchenWhere,queuedAt}=require('./kitchenWait');
const {day}=require('./supply');
const windowMs=15*60000;

function buildAlerts({bookings=[],ingredients,expired,orders,local,recent,now}){
    const alerts=[];
    function add(kind,key,urgent,details={}){
        alerts.push({kind,key:kind+'-'+key,urgent,...details});
    }
    if(local){
        const {disk,backup}=local;
        if(disk.level!=='ok')add('disk',disk.level,disk.level==='critical',{level:disk.level});
        if(!backup||backup.fault)add('backupFault','settings',true);
        if(backup?.task?.state==='failed')
            add('backup',backup.task.started,true,{mode:backup.task.mode});
        else if(['failed','interrupted'].includes(backup?.automatic))
            add('backup',backup.automaticStarted,true,{mode:'automatic'});
    }
    const errors=recent.filter(row=>now-Date.parse(row.at)<windowMs);
    if(errors.length)add('server',Date.parse(errors[0].at),true,{status:errors[0].status,at:errors[0].at});
    for(const order of orders){
        const since=+queuedAt(order);
        if(now-since>=windowMs)add('order',order.id+(now-since>=2*windowMs?'-urgent':''),now-since>=2*windowMs,
            {id:order.id,minutes:Math.floor((now-since)/60000)});
    }
    for(const booking of bookings){
        const minutes=Math.floor((now-booking.date.getTime())/60000);
        const phase=minutes>=15?'release':minutes>=0?'late':'soon';
        add('booking',booking.id+'-'+booking.date.getTime()+'-'+phase,minutes>=15,
            {id:booking.id,minutes,phase,date:booking.date});
    }
    const unusable=new Map(expired.map(row=>[row.ingredientId,row._sum.remaining]));
    for(const row of ingredients){
        const stock=row.stock-(unusable.get(row.id)||0);
        if(stock<=row.minimum)add('stock',row.id+'-'+stock,stock<=0,
            {name:row.name,stock,minimum:row.minimum,unit:row.unit});
    }
    return alerts.sort((a,b)=>Number(b.urgent)-Number(a.urgent));
}

async function notifications(db,local,recent,now=Date.now()){
    const cutoff=new Date(now-windowMs);
    const [ingredients,expired,orders,bookings]=await db.$transaction([
        db.ingredient.findMany({select:{id:true,name:true,stock:true,minimum:true,unit:true},orderBy:{id:'asc'}}),
        db.supplyLot.groupBy({by:['ingredientId'],where:{remaining:{gt:0},expires:{lt:day()}},_sum:{remaining:true}}),
        db.order.findMany({
            where:{...kitchenWhere(cutoff),orderStatus:{in:['PENDING','CONFIRMED']},createdAt:{lte:cutoff}},
            select:{id:true,createdAt:true,tableVisit:{select:{openedAt:true}},reservation:{select:{date:true}}},orderBy:{createdAt:'asc'}
        }),
        db.reservation.findMany({where:{status:'CONFIRMED',seatedVisitId:null,
            date:{gte:new Date(now-90*60000),lte:new Date(now+30*60000)}},
            select:{id:true,date:true},orderBy:{date:'asc'}})
    ]);
    return buildAlerts({bookings,ingredients,expired,orders,local,recent,now});
}
module.exports={notifications,buildAlerts};
