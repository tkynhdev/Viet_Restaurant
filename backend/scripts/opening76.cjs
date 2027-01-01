const assert=require('node:assert/strict');
const serveQr=require('./qr-lan.cjs');

module.exports=async function({browser,pages,base,db,go,btn,see}){
    const a=pages.ADMIN, staff=pages.STAFF, kitchen=pages.CHEF;
    const table=await db.table.create({data:{name:'Bàn 76',capacity:4}});
    const host=process.env.QR_TEST_HOST;
    const server=host ? serveQr(host,process.env.QR_TEST_DIST,5067,5176) : null;
    const origin=host ? 'http://'+host+':5176' : base;
    const mobile=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
    mobile.setDefaultTimeout(15000);
    await mobile.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    mobile.on('pageerror',e=>console.log('QR page error',e.message.slice(0,120)));
    try{
        await go(staff,'/admin/orders');
        await go(kitchen,'/kitchen');
        const response=await a.request.get(base+'/api/tables/'+table.id+'/qr-code',{
            headers:{Authorization:'Bearer '+await a.evaluate(()=>localStorage.getItem('token'))}
        });
        const {code}=await response.json();
        if(host)assert.equal((await mobile.request.get(origin+'/api/auth/me')).status(),404);
        const link=origin+'/table-order/'+table.id+'/'+code;
        await mobile.goto(link,{waitUntil:'domcontentloaded'});
        await see(mobile,'Bàn 76');
        const send=async()=>{
            await mobile.getByLabel('Số khách cả bàn').selectOption('3');
            await btn(mobile,'Thêm Phở bò').click();
            await btn(mobile,'Gửi yêu cầu mở bàn').click();
            await see(mobile,/Chờ nhân viên duyệt mở bàn/);
        };
        await send();
        const waiting=staff.locator('section[aria-labelledby=qr-approval-queue]').getByText(/Bàn 76/).first().locator('..');
        await btn(waiting,'Từ chối').click();
        await see(mobile,/Yêu cầu không còn hiệu lực/);
        await send();
        await mobile.reload({waitUntil:'domcontentloaded'});
        await see(mobile,/Chờ nhân viên duyệt mở bàn/);
        assert.equal(await db.tableVisit.count({where:{tableId:table.id}}),0);
        assert.equal(await db.order.count({where:{tableId:table.id}}),0);
        await btn(waiting,'Duyệt mở bàn và gửi bếp').click();
        await see(mobile.locator('#qr-panel-orders'),/75[., ]000/);
        await see(kitchen.locator('.kitchen-ticket'),/Bàn 76/);
        const visit=await db.tableVisit.findFirstOrThrow({where:{tableId:table.id}});
        assert.equal(visit.guestCount,3);
        assert.equal(await db.order.count({where:{tableId:table.id}}),1);
        assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        console.log('76 mobile reject, retry, reload, STAFF open, kitchen and guest bill OK',origin);
    }catch(error){
        console.log((await mobile.locator('body').innerText()).slice(0,380));
        throw error;
    }finally{
        await mobile.close();
        if(server){server.close();server.closeAllConnections();}
    }
};
