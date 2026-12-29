function parsed(value){
    try{return JSON.parse(value);}catch{return null;}
}

export function getCurrentUser(storage=localStorage){
    try{
        if(!storage.getItem('token'))return null;
        const user=parsed(storage.getItem('user'));
        return Number.isSafeInteger(user?.id)&&user.id>0&&typeof user.username==='string'&&
            ['ADMIN','STAFF','CHEF','CASHIER','CUSTOMER'].includes(user.role)?user:null;
    }catch{return null;}
}

function validLine(line){
    return Number.isSafeInteger(line?.id)&&line.id>0&&Number.isInteger(line.quantity)&&
        line.quantity>0&&line.quantity<=99&&(line.note==null||typeof line.note==='string')&&
        (line.choices?.allergy==null||typeof line.choices.allergy==='string');
}

export function restoreTableCart(draft,saved,visitId){
    const pending=parsed(draft);
    if(visitId&&pending?.visitId===visitId&&typeof pending.requestId==='string'&&pending.requestId&&
        Array.isArray(pending.cartItems)&&pending.cartItems.length&&pending.cartItems.every(validLine)){
        return {previous:pending,items:pending.cartItems,uncertain:false};
    }
    // A broken submission may already have reached the kitchen. Never reconstruct it as a new order.
    if(draft)return {previous:null,items:[],uncertain:true};
    const rows=parsed(saved);
    return {previous:null,items:visitId&&Array.isArray(rows)?rows.filter(validLine):[],uncertain:false};
}
