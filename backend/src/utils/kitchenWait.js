const minute = 60000;
const activeKitchen = {
    orderStatus: { in: ['PENDING','CONFIRMED','COOKING'] },
    OR: [{ paymentMethod: { not:'VNPAY' } }, { paymentStatus:'PAID' }]
};

// Preorders enter the live queue at the booking time or on early seating.
function kitchenWhere(now=new Date()){
    return {...activeKitchen,AND:[{OR:[
        {reservationId:null},{reservation:{date:{lte:now}}},
        {tableVisitId:{not:null}},{orderStatus:'COOKING'}
    ]}]};
}
function queuedAt(order){
    const created=+order.createdAt;
    const scheduled=+order.reservation?.date;
    if(!scheduled)return new Date(created);
    return new Date(Math.max(created,Math.min(scheduled,
        +order.tableVisit?.openedAt||Infinity,+order.cookingStartedAt||Infinity)));
}
function sortQueue(rows){
    return rows.map(row=>({...row,queuedAt:queuedAt(row)}))
        .sort((a,b)=>a.queuedAt-b.queuedAt||a.id-b.id);
}

// Approximate parallel prep capacity in orders. Do not expose the queue to guests.
function estimate(queue, history, now = Date.now(), capacity = 3) {
    const samples = history.map(row => (row.cookingFinishedAt-row.cookingStartedAt)/minute)
        .filter(n => n >= 1 && n <= 120).sort((a,b) => a-b);
    const fallback = samples.length < 5;
    const duration = fallback ? 12 : Math.round(samples[Math.floor(samples.length/2)]);
    const cooking = queue.filter(row => row.orderStatus === 'COOKING');
    const lanes = Array(Math.max(1,capacity)).fill(0);
    const remaining = new Map();
    for (const order of cooking) {
        const elapsed = order.cookingStartedAt ? Math.max(0,(now-order.cookingStartedAt)/minute) : 0;
        const left = Math.max(1,Math.ceil(duration-elapsed));
        remaining.set(order.id, elapsed >= duration ? 0 : left);
        lanes[lanes.indexOf(Math.min(...lanes))] += left;
    }
    for (const order of queue) {
        if (order.orderStatus === 'COOKING') continue;
        const index = lanes.indexOf(Math.min(...lanes));
        lanes[index] += duration;
        remaining.set(order.id, lanes[index]);
    }
    return { remaining, next:Math.min(...lanes)+duration, fallback };
}

let history, expires = 0;
async function kitchenWait(db, orders) {
    if (!history || expires < Date.now()) {
        history = await db.order.findMany({
            where:{ orderStatus:'COMPLETED', cookingStartedAt:{not:null}, cookingFinishedAt:{not:null} },
            orderBy:{cookingFinishedAt:'desc'}, take:60,
            select:{cookingStartedAt:true,cookingFinishedAt:true}
        });
        expires = Date.now()+60000;
    }
    const queue = orders || await db.order.findMany({
        where:kitchenWhere(), orderBy:[{createdAt:'asc'},{id:'asc'}],
        select:{id:true,orderStatus:true,cookingStartedAt:true,createdAt:true,reservation:{select:{date:true}},tableVisit:{select:{openedAt:true}}}
    });
    return estimate(orders?queue:sortQueue(queue),history);
}
module.exports = { kitchenWhere, queuedAt, sortQueue, estimate, kitchenWait };
