const assert = require('node:assert/strict');

// Called by acceptance67 on its isolated demo DB.
module.exports = async function ({u,go,db}) {
    const dish=await db.menu.create({data:{name:'Catalog '+Date.now(),price:75000,category:'DoAn'}})
    const key='viet-'+dish.id
    const p=await u.context().newPage()
    let previous
    async function sync(price){
        await p.evaluate(()=>window.dispatchEvent(new Event('online')))
        await p.waitForFunction(({key,price})=>
            (window.Culinary.itemById.get(key)?.price??null)===price,{key,price})
    }
    try {
        await p.bringToFront()
        await go(p,'/thuc-don.html')
        await p.waitForFunction(key=>window.Culinary?.itemById.has(key),key)
        previous=await p.evaluate(()=>localStorage.getItem('cart'))
        await db.menu.update({where:{id:dish.id},data:{price:85000}})
        await sync(85000)
        const selector='[data-quick-item="'+key+'"]'
        await p.locator('#catalog-filters [name="search"]').fill(dish.name)
        await p.locator(selector).first().waitFor()
        assert.match(await p.locator(selector).first().locator('..').innerText(),/85[., ]?000/)
        await p.evaluate(id=>window.Culinary.addItem(id,{note:'Catalog test'},2),key)
        await go(p,'/gio-hang.html')
        await p.waitForFunction(key=>window.Culinary?.getCart().some(item=>item.id===key),key)
        await p.evaluate(()=>{document.querySelector('#checkout-form [name="phone"]').value='0900000000'})
        await db.menu.update({where:{id:dish.id},data:{price:95000}})
        await sync(95000)
        assert.equal(await p.locator('#checkout-form [name="phone"]').inputValue(),'0900000000')
        assert.match(await p.locator('#cart-page').innerText(),/190[., ]?000/)
        await db.menu.update({where:{id:dish.id},data:{isAvailable:false}})
        await sync(null)
        assert.equal(await p.evaluate(id=>window.Culinary.getCart().some(item=>item.id===id),key),false)
        const row=await p.evaluate(id=>JSON.parse(localStorage.cart).find(item=>item.id===id),dish.id)
        assert.equal(row.note,'Catalog test')
        assert.equal(row.checked,false)
        console.log('75 catalog live menu, cart price, stock and draft OK')
    } finally {
        if(previous!==undefined)await p.evaluate(raw=>raw===null?localStorage.removeItem('cart'):localStorage.setItem('cart',raw),previous)
        await p.close()
        await db.menu.delete({where:{id:dish.id}})
    }
}
