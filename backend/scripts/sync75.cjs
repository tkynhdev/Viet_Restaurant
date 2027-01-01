const assert = require('node:assert/strict');

// Called only by acceptance67 on the disposable demo schema.
module.exports = async function ({ pages, base, go, db, accounts }) {
    const {ADMIN:a, CUSTOMER:u, STAFF:s}=pages;
    const btn=(p,name)=>p.getByRole('button',{name,exact:true});
    async function request(path,body,method='POST'){
        const response=await a.request.fetch(base+'/api/'+path,{
            headers:{Authorization:'Bearer '+await a.evaluate(()=>localStorage.getItem('token'))},
            method,data:body
        });
        assert.ok(response.ok(),path+' '+response.status());
    }
    const tab=async route=>{
        const p=await u.context().newPage();
        p.setDefaultTimeout(12000);
        await p.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
        await go(p,route);
        return p;
    };
    await go(a,'/admin/orders');
    await go(u,'/gio-hang.html');
    await u.waitForFunction(()=>window.Culinary?.addItem && window.restaurantMenu?.length);
    await u.evaluate(()=>window.Culinary.addItem(window.restaurantMenu.find(d=>d.price===30000).id));
    await u.locator('#cart-continue').click();
    await u.locator('#checkout-time').selectOption({index:0},{force:true});
    await u.waitForFunction(()=>!document.querySelector('#voucher-result')?.textContent.includes('kiểm tra'));
    const response=u.waitForResponse(r=>r.url().endsWith('/api/orders')&&r.request().method()==='POST');
    await u.locator('#checkout-form button[type=submit]').click();
    const created=await response;
    assert.equal(created.status(),201);
    const {id}=await created.json();
    const act=a.getByLabel('Thao tác đơn '+id,{exact:true});
    await act.waitFor();
    const tr=await tab('/theo-doi-don.html?ma='+id);
    const status=tr.locator('#tracking-status');
    await go(u,'/profile');
    const row=u.locator('tbody tr').filter({has:u.getByText('#'+id,{exact:true})}).first();
    async function check(stage){
        await row.filter({hasText:stage}).waitFor();
        await status.filter({hasText:stage}).waitFor();
    }
    await check('Chờ xác nhận');
    await act.click();
    await a.getByText('Duyệt',{exact:true}).filter({visible:true}).first().click();
    await check('Đã xác nhận');
    assert.match(await status.innerText(),/Chờ thanh toán/);
    console.log('75 order to admin, approve independently, profile and tracking live OK');
    await u.context().setOffline(true);
    await act.click();
    await a.getByText('Bắt đầu nấu',{exact:true}).first().click();
    await act.locator('xpath=ancestor::tr').filter({hasText:'Đang nấu'}).waitFor();
    await u.context().setOffline(false);
    await check('Đang nấu');
    await act.click();
    await a.getByText('Hoàn tất chế biến',{exact:true}).first().click();
    await check('Hoàn tất');
    await tr.close();
    const table=await db.table.create({data:{name:'MoMo75',capacity:4}});
    const coffee=await db.menu.findFirstOrThrow({where:{price:30000}});
    const result=await u.request.post(base+'/api/orders',{
        headers:{Authorization:'Bearer '+await u.evaluate(()=>localStorage.getItem('token'))},
        data:{paymentMethod:'MOMO',cartItems:[{id:coffee.id,quantity:1}]}
    });
    assert.equal(result.status(),201);
    const momo=await result.json();
    const show=btn(u,'Xem thông tin MoMo');
    await show.click();
    await u.locator('.modal.show').waitFor();
    await request('orders/'+momo.id+'/assign-table',{tableId:table.id,guestCount:1},'PUT');
    await u.locator('.modal.show').waitFor({state:'hidden'});
    assert.equal(await show.count(),0);
    console.log('75 MoMo instructions withdrawn on assignment OK');
    console.log('75 recovery, cooking, completion OK');
    const guest=await u.context().browser().newPage();
    guest.setDefaultTimeout(18000);
    await guest.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    await go(guest,'/gio-hang.html');
    await guest.waitForFunction(()=>window.Culinary?.addItem && window.restaurantMenu?.length);
    await guest.evaluate(()=>window.Culinary.addItem(window.restaurantMenu.find(d=>d.price===30000).id));
    await guest.locator('#cart-continue').click();
    await guest.locator('#checkout-time').selectOption({index:0},{force:true});
    await guest.waitForFunction(()=>!document.querySelector('#voucher-result')?.textContent.includes('kiểm tra'));
    const submitted=guest.waitForResponse(r=>r.url().endsWith('/api/orders')&&r.request().method()==='POST');
    await guest.locator('#checkout-form button[type=submit]').click();
    const guestId=(await (await submitted).json()).id;
    await guest.waitForFunction(()=>sessionStorage.getItem('viet-last-guest'));
    await go(guest,'/theo-doi-don.html?ma='+guestId);
    await guest.locator('#tracking-status').filter({hasText:'Chờ xác nhận'}).waitFor();
    await request('orders/'+guestId,{orderStatus:'FAILED',paymentStatus:'FAILED'},'PUT');
    await guest.locator('#tracking-status').filter({hasText:'Đã hủy'}).waitFor();
    console.log('75 guest cancellation auto-refresh without login OK');
    await guest.close();
    await go(u,'/uu-dai.html');
    await u.waitForFunction(()=>window.Culinary?.toast);
    await request('vouchers',{code:'SYNC75',discountType:'FIXED',discountValue:1000,minOrderValue:0,
        expiryDate:new Date(Date.now()+86400000).toISOString(),usageLimit:10,isPublic:true,isActive:true});
    await u.evaluate(()=>window.dispatchEvent(new Event('online')));
    await u.getByText('SYNC75',{exact:true}).first().waitFor();
    console.log('75 new public voucher OK');
    await go(s,'/admin/orders');
    await s.locator('.admin-top15').first().waitFor();
    await request('auth/staff/'+accounts.STAFF.id,{isActive:false},'PUT');
    await s.waitForURL(url=>url.pathname==='/login',{timeout:15000});
    assert.equal(await s.evaluate(()=>localStorage.getItem('token')),null);
    console.log('75 staff lock clears session OK');
    await require('./catalog75.cjs')({u,go,db});
};
