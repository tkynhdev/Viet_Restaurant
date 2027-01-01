// Keep template objects and checkout fields alive while updating catalog-backed views.
(() => {
  const site = window.Culinary
  const data = window.vietData
  if (!site || !data.refreshCatalog || !document.querySelector('[data-catalog],#cart-page,.home-salon,#dish-detail,#dish-detail-title')) return
  const signature = rows => JSON.stringify(rows?.map(({id,price,isAvailable,name,imageUrl,category}) => [id,price,isAvailable,name,imageUrl,category]))
  let loading=false
  async function sync(){
    if(loading || document.hidden || !navigator.onLine)return
    loading=true
    try {
      const response=await fetch(data.api+'/api/menu',{cache:'no-store',signal:AbortSignal.timeout(8000)})
      if(!response.ok)return
      const rows=await response.json()
      if(!Array.isArray(rows) || signature(data.menu)===signature(rows))return
      data.refreshCatalog(rows)
      if(site.items.length)document.querySelector('[data-empty-catalog]')?.remove()
      // Use the same reconciliation path as a change from another tab.
      window.dispatchEvent(new StorageEvent('storage',{key:'cart'}))
      document.dispatchEvent(new Event('viet:menu'))
      for(const form of document.querySelectorAll('[data-live-dish]'))form.dispatchEvent(new Event('input'))
      for(const card of document.querySelectorAll('.category-card[data-category]')){
        const items=site.items.filter(item=>item.group===card.dataset.category).slice(0,2)
        card.querySelector('.category-items')?.replaceChildren(...items.map(item=>{
          const row=document.createElement('span')
          row.className='category-item'
          const name=document.createElement('span')
          name.textContent=site.locale.food(item,'name')
          const price=document.createElement('strong')
          price.textContent=site.money(item.price)
          row.append(name,price)
          return row
        }))
      }
      site.toast(site.t('Thực đơn đã cập nhật. Vui lòng kiểm tra giỏ hàng.','Menu updated. Please review your cart.'))
    }catch(error){
      if(error.name!=='TimeoutError')console.warn('Catalog sync',error.message)
    }finally{loading=false}
  }
  window.addEventListener('online',sync)
  document.addEventListener('visibilitychange',sync)
  setInterval(sync,60000)
})()
