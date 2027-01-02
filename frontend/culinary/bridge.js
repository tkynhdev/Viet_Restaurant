// Served after the Culinary dictionaries and before the template initializes its cart.
(() => {
  const {translations, api: apiOrigin = ''} = window.vietData
  let menu=window.vietData.menu
  const shared=window.VietCartState
  const {t,lang} = window.CulinaryLanguage
  const pro = window.restaurantPro
  const get = id => document.getElementById(id)
  const read = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback }
  }
  const user = localStorage.getItem('token') && read('user', null)
  const owner = user?.id ?? 'guest'
  const paymentKey = 'restaurant-checkout:' + owner
  const tourLabel=t('Tham quan 360°','360° tour')
  for(const anchor of document.querySelectorAll('.home-salon .inline-actions, .photo-content:has(a[href="#rooms-grid"])')) {
    const tour=document.createElement('a')
    tour.href='/tour-360'
    tour.textContent=tourLabel
    tour.className='button '+(anchor.matches('.photo-content')?'button-gold':'button-wine')
    tour.style.margin='6px 0'
    anchor.prepend(tour)
  }
  const links = [['/tour-360',tourLabel],[user ? '/profile' : '/login', user ? t('Hồ sơ','Profile') : t('Đăng nhập','Sign in')],
    ['/experience',t('Trợ lý và món ăn 3D','Assistant & 3D dishes')]]
  const operations = {ADMIN:'/dashboard',CHEF:'/kitchen',CASHIER:'/tables',STAFF:'/admin/orders'}
  if (operations[user?.role]) links.unshift([operations[user.role], t('Quản lý','Manage')])
  localStorage.setItem('restaurant-language',lang)
  window.restaurantSettings.storageNamespace = 'viet-culinary-' + owner
  const dishes = (menu || []).filter(i=>i.isAvailable)
  const missing = t('Hỏi nhân viên trước khi đặt','Check with staff before ordering')
  const originals = new Map(window.restaurantMenu.map(d=>[d.name,d]))
  const photo=value=>/^https?:\/\//i.test(value||'')?value:'images/'+value
  const livePhoto=d=>{
    if(!d.imageUrl)return 'restaurant/table.webp'
    const url=new URL(d.imageUrl,location.href)
    return !apiOrigin && url.pathname.startsWith('/uploads/') ? location.origin+url.pathname : url.href
  }
  const groupOf = i => i.category !== 'DoAn' ? 'drinks' :
    /^(Gỏi|Salad|Chả Giò)/i.test(i.name) ? 'starters' : 'mains'
  const toItem = d=>{
    const id='viet-'+d.id
    const rating=d.ratingCount ? '★ '+Number(d.ratingAverage).toFixed(1)+' · '+d.ratingCount+t(' đánh giá',' reviews') : ''
    const original=originals.get(d.name)
    if(original) {
      const english=window.restaurantEnglish.foods[original.id]
      window.restaurantEnglish.foods[id]=english
      window.restaurantEnglish.foods[id]=[english?.[0]||d.name,[rating,english?.[1]].filter(Boolean).join(' · '),missing,missing]
      return {...original,id,detail:[rating,original.detail].filter(Boolean).join(' · '),templateId:original.id,english:english?.[0] || d.name,price:d.price,photo:livePhoto(d),platePhoto:undefined,ingredients:missing,allergens:missing,diet:undefined,pickup:true}
    }
    const detail = rating
    const image=livePhoto(d)
    const food={id,name:d.name,english:translations[d.name] || d.name,group:groupOf(d),price:d.price,
      pickup:true,photo:image,
      detail,ingredients:missing,allergens:missing}
    window.restaurantEnglish.foods[id]=[food.english,detail,missing,missing]
    return food
  }
  const items=dishes.map(toItem)
  window.vietData.refreshCatalog = next => {
    menu=window.vietData.menu=next
    dishes.splice(0,dishes.length,...next.filter(row=>row.isAvailable))
    const catalog=window.Culinary.itemById
    const updated=dishes.map(row=>{
      const item=toItem(row)
      return Object.assign(catalog.get(item.id)||{},item)
    })
    items.splice(0,items.length,...updated)
    catalog.clear()
    for(const item of items)catalog.set(item.id,item)
    pro.lunch=items.map(item=>item.id)
  }
  window.restaurantMenu=items
  pro.bundles=[]
  pro.featuredNutrition={}
  pro.reviewDemo=[]
  pro.pairs={}
  const demo=document.querySelector('[data-viet-demo-note]')
  if(demo)demo.textContent=t('Viet Restaurant · Đồ án cơ sở. Chi nhánh, địa chỉ, số liên hệ và không gian chỉ là minh họa. Đơn hàng và đặt bàn sử dụng hệ thống thử nghiệm; xác nhận dị ứng trực tiếp với nhân viên.','Viet Restaurant · Student project. Locations, contact details and rooms are examples. Orders and bookings use the demo system; confirm allergies with staff.')
  const example=document.querySelector('[data-viet-example-notice]')
  if(example){
    example.querySelector('strong').textContent=t('Bản demo đồ án Viet Restaurant','Viet Restaurant project demo')
    example.querySelector('p').textContent=t('Thông tin địa điểm, hình ảnh, nhân sự và dịch vụ trên trang này chỉ để minh họa. Không dùng để liên hệ hoặc đến địa chỉ thật.','Locations, photos, personnel and services on this page are illustrative, not real contact or visiting information.')
  }
  if(get('catalog-loading'))get('catalog-loading').querySelector('p').textContent=t('Đang tải thực đơn…','Loading menu…')
  if(get('cart-loading'))get('cart-loading').querySelector('p').textContent=t('Đang tải giỏ hàng…','Loading cart…')
  if(get('offers-loading'))get('offers-loading').querySelector('p').textContent=t('Đang tải ưu đãi…','Loading offers…')
  const heroTagline=document.querySelector('[data-viet-hero-tagline]')
  if(heroTagline)heroTagline.textContent=t('Viet Restaurant · Bản demo đồ án cơ sở','Viet Restaurant · Student project demo')
  pro.bestSellers=[] // No sales ranking is supplied by the menu endpoint.
  pro.lunch=items.map(i=>i.id)
  const plates=[...document.querySelectorAll('#plate-rack [data-dish]')]
  const featured=items.filter(i=>i.group!=='wine')
  for (const [index,plate] of plates.entries()) {
    const item=items.find(d=>d.templateId===plate.dataset.dish) || featured[index%featured.length] || items[0]
    if(!item) { plate.closest('.showcase')?.setAttribute('hidden',''); break }
    plate.dataset.dish=item.id
    const title=window.CulinaryLanguage.food(item,'name')
    plate.setAttribute('aria-label',title)
    const img=plate.querySelector('img')
    img.src=photo(item.photo)
    if (!item.templateId) Object.assign(img.style,{objectFit:'cover',borderRadius:'50%',border:'5px solid #f8f3e8',aspectRatio:'1',height:'auto'})
    if (plate.dataset.slot==='0') {
      get('dish-name').textContent=title
      get('dish-description').textContent=window.CulinaryLanguage.food(item,'detail')
    }
  }
  if (!items.length) {
    const notice=document.createElement('p')
    notice.dataset.emptyCatalog=''
    notice.className='notice wrap'
    notice.textContent=menu?t('Chưa có món đang bán.','No dishes available.'):t('Không tải được thực đơn. Vui lòng tải lại.','Menu unavailable. Please reload.')
    document.querySelector('main')?.prepend(notice)
  }

  async function api(path,body) {
    const token=localStorage.getItem('token')
    const res=await fetch(apiOrigin+'/api/'+path,{method:body?'POST':'GET',signal:AbortSignal.timeout(15000),
      headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
      body:body?JSON.stringify(body):undefined})
    const data=await res.json()
    if(!res.ok) {const error=new Error(data.message || t('Yêu cầu thất bại','Request failed'));error.status=res.status;throw error}
    return data
  }

  function readCart(model) {
    const cart=shared.readCart(localStorage)
    // Migrate the old sidecar only when its snapshot still matches the canonical cart.
    const saved=read('culinary-lines',null)
    const raw=read('cart',[])
    if(menu && saved?.signature===JSON.stringify(raw) && Array.isArray(saved.lines)){
      const migrated=shared.fromTemplate(cart,saved.lines,menu)
      localStorage.setItem('cart',JSON.stringify(migrated))
      localStorage.removeItem('culinary-lines')
      return model.normalize(shared.toTemplate(migrated,menu))
    }
    if(!menu)return []
    document.querySelector('[data-unavailable-cart]')?.remove()
    const unavailable=cart.filter(row=>!dishes.some(d=>d.id===row.id))
    if(unavailable.length){
      const notice=document.createElement('p');notice.className='notice wrap';notice.dataset.unavailableCart=''
      const link=document.createElement('a');link.href='/cart';link.textContent=t('Kiểm tra giỏ hàng','Review cart')
      notice.append(t('Có món đã ngừng bán. ','Some items are unavailable. '),link);document.querySelector('main')?.prepend(notice)
    }
    const fresh=shared.reconcileMenu(cart,menu)
    if(JSON.stringify(fresh)!==JSON.stringify(cart))localStorage.setItem('cart',JSON.stringify(fresh))
    return model.normalize(shared.toTemplate(fresh,menu))
  }
  function saveCart(lines) {
    if(!menu)return
    localStorage.setItem('cart',JSON.stringify(shared.fromTemplate(shared.readCart(localStorage),lines,menu)))
    localStorage.removeItem('culinary-lines')
  }
  const isChecked=id=>shared.readCart(localStorage).find(row=>row.id===Number(id.replace('viet-','')))?.checked!==false
  function setChecked(id,checked){
    localStorage.setItem('cart',JSON.stringify(shared.readCart(localStorage).map(row=>row.id===Number(id.replace('viet-',''))?{...row,checked}:row)))
  }
  // A cryptographically random UUID works on HTTP LAN too. No personal details in the storage key.
  // Preserve one pending request per operation, including its payload, until the server confirms it.
  async function send(path,body) {
    const key=owner+':request:'+path
    const payload=JSON.stringify(body)
    let old
    try{old=JSON.parse(sessionStorage.getItem(key)||'null')}catch{old=null}
    // Avoid duplicating an order after an unknown network outcome.
    if(old && old.payload!==payload) throw Error(t('Yêu cầu trước chưa xác nhận. Hãy gửi lại với thông tin cũ hoặc liên hệ nhà hàng.','Previous request is unconfirmed. Retry the same details or contact the restaurant.'))
    const requestId=old?.requestId||shared.uuidV4()
    sessionStorage.setItem(key,JSON.stringify({payload,requestId}))
    try {
      const result=await api(path,{...body,requestId})
      sessionStorage.removeItem(key)
      return result
    }catch(error){
      if([400,401,403,404,409,422].includes(error.status))sessionStorage.removeItem(key)
      throw error
    }
  }
  const dateOf=data=>new Date(data.get('date')+'T'+data.get('time')+'+07:00').toISOString()
  function onSubmit(form,result,callback) {
    let busy=false
    form.addEventListener('submit',async event=>{
      event.preventDefault()
      if(busy) return
      busy=true
      const button=form.querySelector('[type=submit]')
      if(button) button.disabled=true
      result.textContent=''
      try {await callback(new FormData(form))}
      catch(e){result.textContent=e.name==='TimeoutError'||e instanceof TypeError ? t('Mất kết nối. Vui lòng gửi lại với cùng thông tin.','Connection lost. Retry with the same details.') : e.message || t('Vui lòng thử lại','Please retry')}
      finally{busy=false;if(button) button.disabled=false}
    })
  }
  function validatePhone(input) {
    const error=document.createElement('small')
    error.id=input.form.id+'-phone-error'
    error.className='form-result'
    error.setAttribute('role','alert')
    error.hidden=true
    input.after(error)
    input.setAttribute('aria-describedby',error.id)
    const check=()=>{
      const ok=input.disabled || shared.validBookingPhone(input.value)
      error.hidden=ok
      error.textContent=ok?'':t('Nhập số Việt Nam hợp lệ bắt đầu bằng 0 hoặc +84.','Enter a valid Vietnamese number starting with 0 or +84.')
      input.setAttribute('aria-invalid',String(!ok))
      return ok
    }
    input.addEventListener('blur',()=>{if(input.value) check()})
    input.addEventListener('input',()=>{if(!error.hidden) check()})
    return ()=>{if(check())return true;input.focus();return false}
  }

  function booking({form,schedule,result,lookup,lookupResult,referenceInput,cancel}) {
    cancel.hidden=true
    const checkPhone=validatePhone(form.elements.phone)
    const layout=form.closest('.reservation-layout')
    const waitlist=layout.querySelector('.waitlist-link')
    if(waitlist)waitlist.textContent=t('Không thấy giờ phù hợp? Hãy liên hệ nhân viên để vào danh sách chờ.','No suitable time? Ask staff to join the waiting list.')
    const intro=layout.querySelector('.reservation-intro')
    if(intro)intro.textContent=t('Giữ mã đặt bàn để đối chiếu với nhân viên.','Keep your reference to check with staff.')
    const hint=lookup.parentElement.querySelector('.reservation-lookup-note')
    if(hint)hint.textContent=user?t('Tra cứu lịch thuộc tài khoản của bạn.','Look up your own bookings.'):t('Khách vãng lai vui lòng cung cấp mã cho nhân viên để kiểm tra.','Guests can give this reference to staff to check a booking.')
    if(!user)lookup.parentElement.querySelector('h2').textContent=t('Mã đặt bàn gần nhất','Latest booking reference')
    const key='culinary:last-booking:'+owner
    const stored=read(key,null)
    const saved=shared.savedBookingCode(stored)
    if(stored&&!saved){try{localStorage.removeItem(key)}catch{/* restricted storage */}}
    referenceInput.placeholder='#123'
    referenceInput.value=saved
    referenceInput.readOnly=!user
    const submit=lookup.querySelector('button[type=submit]')
    if(!user)submit.remove()
    const copy=document.createElement('button')
    copy.type='button'
    copy.className='button button-outline'
    copy.textContent=t('Sao chép mã','Copy code')
    lookup.append(copy)
    const syncCode=()=>{
      copy.hidden=!referenceInput.value.trim()
      if(!user)lookup.hidden=copy.hidden
    }
    referenceInput.addEventListener('input',syncCode)
    syncCode()
    copy.onclick=async()=>{
      const code=referenceInput.value.trim()
      try{
        await navigator.clipboard.writeText(code)
        lookupResult.textContent=t('Đã sao chép mã.','Reference copied.')
      }catch{
        referenceInput.focus()
        referenceInput.select()
        lookupResult.textContent=t('Hãy sao chép mã đã chọn.','Copy the selected reference.')
      }
    }
    form.elements.note.placeholder=t('Dịp đặc biệt hoặc yêu cầu chỗ ngồi','Special occasion or seating request')
    form.elements.note.maxLength=140
    onSubmit(form,result,async data=>{
      if(!checkPhone() || !schedule.valid()) return
      const note=[form.elements.room.selectedOptions[0]?.textContent,data.get('note')].filter(Boolean).join(' · ')
      const response=await send('reservations',{branchId:window.Culinary.branch().id,name:data.get('name'),phone:data.get('phone'),
        people:Number(data.get('guests')),date:dateOf(data),note})
      watched=response.data.id
      referenceInput.value=response.data.id
      syncCode()
      // Store only the latest reference, never the guest's name or telephone.
      const expiresAt=Date.parse(dateOf(data))+86400000
      try{localStorage.setItem(key,JSON.stringify({id:response.data.id,expiresAt}))}catch{/* The receipt still shows the reference. */}
      result.textContent=t('Đã gửi yêu cầu, chờ nhà hàng duyệt #','Pending restaurant approval #')+response.data.id
      lookupResult.textContent=''
      for(const key of ['name','phone','note']) form.elements.namedItem(key).value=''
    })
    let lookupSequence=0, watched=Number(saved)
    async function refreshBooking(id){
      const request=++lookupSequence
      const record=(await api('reservations/mine')).find(r=>r.id===id)
      if(request!==lookupSequence || watched!==id)return
      const states={PENDING:t('Chờ duyệt','Pending'),CONFIRMED:t('Đã xác nhận','Confirmed'),REJECTED:t('Đã hủy','Cancelled'),COMPLETED:t('Đã hoàn tất','Completed'),NO_SHOW:t('Không đến','No show')}
      lookupResult.textContent=record?'#'+id+' · '+new Date(record.date).toLocaleString(lang,{timeZone:'Asia/Ho_Chi_Minh'})+' · '+(states[record.status]||record.status):t('Không tìm thấy lịch.','No matching reservation.')
      if(record && record.status!=='PENDING' && result.textContent.endsWith('#'+id))result.textContent=''
    }
    referenceInput.addEventListener('input',()=>{watched=null;lookupSequence++})
    onSubmit(lookup,lookupResult,async data=>{
      if(!user) throw Error(t('Vui lòng đăng nhập.','Please sign in.'))
      const id=Number(data.get('reference').trim().replace(/^#/, ''))
      if(!Number.isSafeInteger(id)||id<=0)throw Error(t('Mã đặt bàn không hợp lệ.','Invalid booking reference.'))
      watched=id
      await refreshBooking(id)
    })
    if(user)liveUpdates('reservation_status_updated',()=>{
      if(watched)refreshBooking(watched).catch(()=>{})
    })
  }

  function cartItems(lines) {
    const rows=new Map()
    for(const line of lines) {
      const id=Number(line.id.replace('viet-',''))
      const row=rows.get(id) || {id,quantity:0,note:''}
      row.quantity+=line.qty
      if(line.note) row.note=[row.note,line.qty+' × '+line.note].filter(Boolean).join(', ')
      rows.set(id,row)
    }
    return [...rows.values()]
  }
  let applied,automatic,refreshDeals,refreshVoucherChoices
  function lookupDeal(items,key,code){
    if(code||!items.length){
      automatic=null
      return
    }
    if(automatic?.key===key)return
    const current={key,loading:true}
    automatic=current
    setTimeout(async()=>{
      if(automatic!==current)return
      try{
        const {best}=await api('vouchers/best',{cartItems:items})
        current.best=best
      }catch{current.failed=true}
      if(automatic!==current)return
      current.loading=false
      refreshDeals?.()
    },200)
  }
  function quote(lines,subtotal) {
    const items=cartItems(lines)
    const key=JSON.stringify([items,subtotal])
    const code=get('cart-voucher').value.trim().toUpperCase()
    lookupDeal(items,key,code)
    const auto=automatic?.best
    const discount=code?(applied?.key===key && applied.code===code ? applied.discount : 0):(auto?.discount||0)
    return {items,subtotal,discount,total:subtotal-discount,key,code,auto}
  }
  function totals({subtotal,discount,total}) {
    const {money}=window.Culinary
    get('cart-summary-mode').textContent=get('checkout-fulfilment').selectedOptions[0].textContent
    get('cart-total').textContent=money(subtotal)
    get('shipping-total').textContent=money(0)
    get('discount-total').textContent='−'+money(discount)
    get('grand-total').textContent=money(total)
    get('voucher-result').textContent=automatic?.loading?t('Đang kiểm tra ưu đãi…','Checking offers…'):
      automatic?.failed?t('Chưa tải được ưu đãi. Hãy tải lại trang.','Offers unavailable. Please reload.'):
      automatic?.best?t('Tự áp dụng ','Applied automatically ')+automatic.best.voucherCode:
      automatic?.skipped?t('Đang dùng giá gốc','Using regular prices'):
      discount?t('Đã áp dụng mã','Voucher applied'):''
    if(automatic?.failed){
      const skip=document.createElement('button')
      skip.type='button'
      skip.textContent=t('Tiếp tục với giá gốc','Continue at regular prices')
      skip.onclick=()=>{automatic.failed=false;automatic.skipped=true;refreshDeals()}
      get('voucher-result').append(' ',skip)
    }
    refreshVoucherChoices?.()
  }
  function mountVoucherPicker(voucherForm, voucherInput, quote, renderTotals) {
    const { publicVoucherPreview, voucherTerms, voucherNotice } = window.VietVoucherOptions
    const control = document.createElement('section')
    control.className = 'voucher-picker'
    control.setAttribute('aria-label', t('Ưu đãi giỏ hàng','Cart offers'))
    const toggle = document.createElement('button')
    toggle.type = 'button'
    toggle.className = 'button button-outline voucher-picker-toggle'
    toggle.setAttribute('aria-controls', 'cart-public-offers')
    const panel = document.createElement('div')
    panel.id = 'cart-public-offers'
    panel.className = 'voucher-picker-list'
    let offers = null, state = 'idle', lastKey = '', sequence = 0
    const label = () => {
      toggle.textContent = panel.hidden ? t('Chọn ưu đãi +','Choose an offer +') : t('Ẩn ưu đãi −','Hide offers −')
      toggle.setAttribute('aria-expanded', String(!panel.hidden))
    }
    panel.hidden = true
    label()
    control.append(toggle, panel)
    voucherForm.before(control)
    function draw(force = false) {
      if (panel.hidden) return
      const selection = quote()
      const key = state + ':' + selection.key + ':' + selection.subtotal + ':' + (applied?.code || '') + ':' + (selection.auto?.voucherCode || '')
      if (!force && key === lastKey) return
      lastKey = key
      panel.replaceChildren()
      panel.setAttribute('aria-busy', String(state === 'loading'))
      if (state === 'loading' || state === 'error' || !offers?.length) {
        const msg = document.createElement('p')
        msg.setAttribute('role', 'status')
        msg.textContent = state === 'loading' ? t('Đang tải ưu đãi…','Loading offers…') :
          state === 'error' ? t('Chưa tải được ưu đãi. ','Offers unavailable. ') : t('Chưa có mã công khai.','No public offers.')
        if (state === 'error') {
          const retry = document.createElement('button')
          retry.type = 'button'; retry.className = 'button button-outline'
          retry.textContent = t('Thử lại','Retry'); retry.onclick = load
          msg.append(retry)
        }
        panel.append(msg)
        return
      }
      const prices = new Map((menu || []).map(dish => [Number(dish.id), dish.price]))
      const items = selection.items.map(item => ({ ...item, price: prices.get(Number(item.id)) }))
      const options = offers.map(offer => ({ offer, preview: publicVoucherPreview(offer, selection.subtotal, items) }))
        .sort((a,b) => Number(b.preview.eligible) - Number(a.preview.eligible))
      for (const {offer,preview} of options) {
        const card = document.createElement('article')
        card.className = 'voucher-option'
        const description = document.createElement('div')
        description.className = 'voucher-option-text'
        const name = document.createElement('strong')
        name.textContent = offer.code
        const terms = document.createElement('small')
        terms.textContent = voucherTerms(offer,lang)
        const notice = document.createElement('small')
        notice.className = preview.eligible ? 'voucher-eligible' : 'voucher-ineligible'
        const selected = (applied?.key === selection.key && applied.code === selection.code && applied.code === offer.code) ||
          (!selection.code && selection.auto?.voucherCode === offer.code)
        notice.textContent = selected ? t('Đã áp dụng','Applied') : voucherNotice(preview,lang)
        description.append(name,terms,notice)
        const use = document.createElement('button')
        use.type = 'button'
        use.className = 'button button-outline'
        use.textContent = selected ? t('Đã chọn','Selected') : t('Áp dụng','Apply')
        use.disabled = selected || !preview.eligible
        use.onclick = () => {
          if (voucherForm.querySelector('[type=submit]')?.disabled) return
          voucherInput.value = offer.code
          renderTotals()
          voucherForm.requestSubmit()
          panel.hidden = true
          label()
          toggle.focus()
        }
        card.append(description,use)
        panel.append(card)
      }
    }
    async function load() {
      const request = ++sequence; state = 'loading'; draw(true)
      try {
        const data = await api('vouchers/public')
        if (!Array.isArray(data)) throw new Error()
        if(request!==sequence)return; offers = data; state = 'ready'
      } catch { if(request!==sequence)return; state = 'error' }
      draw(true)
    }
    toggle.onclick = () => {
      panel.hidden = !panel.hidden
      label()
      if (!panel.hidden) load()
    }
    return draw
  }
  function checkout({form,schedule,voucherForm,voucherInput,receipt,quote,renderTotals}) {
    refreshDeals=renderTotals
    setInterval(()=>{
      if(!document.hidden&&!voucherInput.value.trim()&&!automatic?.loading&&!automatic?.skipped){automatic=null;renderTotals()}
    },60000)
    const {setCart,money,escape}=window.Culinary
    const checkPhone=validatePhone(form.elements.phone)
    const method=form.elements.payment
    method.replaceChildren(...[['CASH',t('Tiền mặt','Cash')],['BANK','VietQR'],['MOMO','MoMo'],['VNPAY','VNPAY']].map(([key,label])=>new Option(label,key)))
    const mode=form.elements.fulfilment
    mode.replaceChildren(new Option(t('Nhận tại quầy bằng mã đơn','Collect with order number'),'pickup'),
      new Option(t('Đặt bàn kèm món','Reserve with food'),'table'))
    const persons=document.createElement('label')
    persons.textContent=t('Số khách','Guests')
    const people=document.createElement('input')
    Object.assign(people,{type:'number',value:2,min:1,max:1000,required:true})
    persons.append(people)
    form.elements.note.closest('label').before(persons)
    form.elements.note.maxLength=90
    function update() {
      const pickup=mode.value==='pickup'
      persons.hidden=people.disabled=pickup
      form.elements.namedItem('name').closest('.form-row').hidden=pickup
      for(const key of ['name','phone']) form.elements.namedItem(key).disabled=pickup
      renderTotals()
    }
    mode.addEventListener('change',update)
    update()
    const feedback=document.createElement('p')
    feedback.className='form-result'
    feedback.setAttribute('role','status')
    form.append(feedback)
    voucherInput.maxLength = 40
    refreshVoucherChoices = mountVoucherPicker(voucherForm, voucherInput, quote, renderTotals)
    voucherInput.addEventListener('input',renderTotals)
    onSubmit(voucherForm,get('voucher-result'),async()=>{
      applied=null
      renderTotals()
      const {items,key,code}=quote()
      if(!code) return
      get('voucher-result').textContent=t('Đang kiểm tra mã…','Checking voucher…')
      const result=await api('vouchers/apply',{code,cartItems:items})
      applied={key,code,discount:result.discount}
      renderTotals()
    })
    if(voucherInput.value) voucherForm.requestSubmit()
    document.querySelector('.cart-service')?.remove()
    if(sessionStorage.getItem(paymentKey)){
      const pending=document.createElement('a')
      pending.className='button button-outline'
      pending.href='/cart'
      pending.textContent=t('Tiếp tục thanh toán','Resume payment')
      get('cart-page').prepend(pending)
    }
    onSubmit(form,feedback,async data=>{
      if(sessionStorage.getItem(paymentKey)) return location.assign('/cart')
      const {items,key,code,total,auto}=quote()
      if(automatic?.loading)throw Error(t('Đang kiểm tra ưu đãi…','Checking offers…'))
      if(automatic?.failed){automatic=null;renderTotals();throw Error(t('Đang thử lại ưu đãi.','Retrying offers.'))}
      if(!items.length)throw Error(t('Vui lòng chọn món trước khi đặt.','Select items before ordering.'))
      if(!checkPhone() || !schedule.valid())return
      if(items.some(item=>item.quantity>99))throw Error(t('Mỗi món tối đa 99 phần.','Maximum 99 portions per dish.'))
      if(code && (applied?.key!==key || applied?.code!==code)) throw Error(t('Vui lòng áp dụng lại mã.','Please apply the voucher again.'))
      const bookingInfo=mode.value==='table'?{
        branchId:window.Culinary.branch().id,name:data.get('name'),phone:data.get('phone'),date:dateOf(data),people:Number(people.value),note:data.get('note')
      }:undefined
      if(!bookingInfo) {
        if(dateOf(data)<=new Date().toISOString()) throw Error(t('Chọn giờ nhận trong tương lai.','Choose a future time.'))
        const pickup=['Mang về',data.get('date'),data.get('time'),data.get('note')].filter(Boolean).join(' · ')
        for(const row of items) row.note=[pickup,row.note].filter(Boolean).join(' · ')
      }
      if(items.some(i=>i.note.length>160)) throw Error(t('Hãy rút ngắn ghi chú món.','Please shorten the item notes.'))
      const order=await send('orders',{cartItems:items,expectedTotal:total,voucherCode:code||auto?.voucherCode||undefined,paymentMethod:data.get('payment'),bookingInfo})
      const {id,totalPrice,paymentMethod,paymentStatus,paymentToken}=order
      if(paymentToken) { sessionStorage.setItem('viet-receipt-'+id,paymentToken); sessionStorage.setItem('viet-last-guest',String(id)) }
      const pending=paymentStatus!=='PAID' && paymentMethod!=='CASH'
      if(pending) sessionStorage.setItem(paymentKey,JSON.stringify({id,totalPrice,paymentMethod,paymentStatus,paymentToken}))
      receipt.innerHTML='<h2>'+t('Đã tạo đơn #','Order #')+escape(id)+'</h2><p>'+escape(money(totalPrice))+'</p>'
      const link=document.createElement('a')
      link.className='button button-wine'
      link.href=pending?'/cart':user?'/profile':'theo-doi-don.html?ma='+id
      link.textContent=pending?t('Thanh toán','Pay'):user?t('Hồ sơ','My profile'):t('Theo dõi đơn','Track order')
      receipt.append(link)
      receipt.hidden=false
      voucherInput.value=''
      setCart(window.Culinary.getCart().filter(line=>!items.some(item=>item.id===Number(line.id.replace('viet-','')))))
      receipt.focus()
      if(pending) location.assign('/cart')
    })
  }

  // A notification only invalidates the view. The server checks ownership on every read.
  function liveUpdates(event, refresh, interval=30000) {
    let socket, timer, active=true
    const run=()=>{
      if(!active || document.hidden || !navigator.onLine) return
      clearTimeout(timer)
      timer=setTimeout(refresh,100)
    }
    const poll=setInterval(run,interval)
    document.addEventListener('visibilitychange',run)
    window.addEventListener('online',run)
    window.addEventListener('pageshow',()=>{active=true;socket?.connect();run()})
    window.addEventListener('pagehide',e=>{
      active=false
      socket?.disconnect()
      clearTimeout(timer)
      if(!e.persisted)clearInterval(poll)
    })
    if(event && user) import('/culinary/socket.js').then(({io})=>{
      if(!active)return
      socket=io(apiOrigin||location.origin,{auth:{token:localStorage.getItem('token')}})
      socket.on('connect',run)
      socket.on(event,run)
    }).catch(()=>{}) // Polling remains available without the socket bundle.
  }

  function track(form) {
    document.querySelector('[data-tracking-example]')?.remove()
    const status=get('tracking-status')
    const message=get('tracking-message')
    const input=form.elements.reference
    input.placeholder='#123'
    let active=null, timer
    const stage={PENDING:t('Chờ xác nhận','Pending'),CONFIRMED:t('Đã xác nhận','Confirmed'),COOKING:t('Đang nấu','Cooking'),COMPLETED:t('Hoàn tất','Completed'),FAILED:t('Đã hủy','Cancelled')}
    const payment={PAID:t('Đã thanh toán','Paid'),UNPAID:t('Chờ thanh toán','Unpaid'),FAILED:t('Thanh toán thất bại','Payment failed')}
    status.setAttribute('aria-live','polite')
    function schedule(lookup) {
      if(active!==lookup) return
      clearTimeout(timer)
      timer=setTimeout(()=>{if(!document.hidden) void refresh(lookup);else schedule(lookup)},5000)
    }
    async function refresh(lookup) {
      if(active!==lookup || lookup.busy)return
      clearTimeout(timer)
      lookup.busy=true
      try {
        const order=await api('orders/payment-status',{orderId:lookup.orderId,paymentToken:lookup.paymentToken})
        if(active!==lookup)return
        const label=['#'+order.id,stage[order.orderStatus]||order.orderStatus,order.partiallyPaid?t('Đã thu một phần','Partially paid'):payment[order.paymentStatus]||order.paymentStatus,window.Culinary.money(order.totalPrice)].join(' · ')
        if(!status.hidden && status.textContent!==label)window.Culinary.toast?.(label)
        status.dataset.stage=order.orderStatus
        if(order.orderStatus==='FAILED'||(order.orderStatus==='COMPLETED'&&order.paymentStatus==='PAID'))active=null
        if(status.textContent!==label)status.textContent=label
        status.hidden=false
        message.textContent=''
      } catch(error) {
        if(active!==lookup)return
        if([400,401,403,404].includes(error.status)){
          active=null
          status.hidden=true
          message.textContent=error.message
          return
        }
        message.textContent=t('Chưa cập nhật được trạng thái. Hệ thống sẽ tự thử lại.','Unable to refresh status. Retrying automatically.')
      } finally {
        lookup.busy=false
        schedule(lookup)
      }
    }
    onSubmit(form,message,async data=>{
      clearTimeout(timer)
      active=null
      status.hidden=true
      const orderId=Number(data.get('reference').trim().replace(/^#/,''))
      if(!Number.isSafeInteger(orderId)||orderId<=0)throw Error(t('Mã đơn không hợp lệ.','Invalid order reference.'))
      const paymentToken=sessionStorage.getItem('viet-receipt-'+orderId)
      if(!user && !paymentToken) throw Error(t('Đăng nhập hoặc dùng phiên thanh toán gốc để tra cứu.','Sign in or use your original payment session.'))
      active={orderId,paymentToken,busy:false}
      await refresh(active)
    })
    const resume=()=>{if(active&&!document.hidden)void refresh(active)}
    input.addEventListener('input',()=>{clearTimeout(timer);active=null;status.hidden=true})
    if(user)liveUpdates('order_status_updated',resume,30000)
    window.addEventListener('online',resume)
    window.addEventListener('pageshow',resume)
    document.addEventListener('visibilitychange',resume)
    const id=new URL(location.href).searchParams.get('ma') || (!user && sessionStorage.getItem('viet-last-guest'))
    if(id){input.value=id;form.requestSubmit()}
  }
  async function offers() {
    const card=get('offer-code').closest('article')
    const skeleton=get('offers-loading')
    const intro=document.querySelector('.service-intro .intro-copy')
    if(intro)intro.textContent=t('Voucher, combo và ưu đãi theo giờ cho đơn online. Điều kiện được kiểm tra khi thanh toán.','Online voucher, combo and happy-hour offers. Eligibility is checked at checkout.')
    get('happy-detail').closest('article').hidden=true
    card.hidden=true
    const hint=document.createElement('p')
    hint.setAttribute('role','status')
    hint.hidden=true
    card.before(hint)
    let last, busy=false
    const cards=[]
    async function refresh(){
      if(busy)return
      busy=true
      let coupons
      try {
        coupons=await api('vouchers/public')
        if(!Array.isArray(coupons))throw Error()
      } catch {
        hint.textContent=t('Không tải được ưu đãi. Đang thử lại…','Offers unavailable. Retrying…')
        hint.hidden=false
        return
      } finally { busy=false; skeleton?.remove(); card.parentElement?.setAttribute('aria-busy','false') }
      hint.hidden=Boolean(coupons.length)
      if(!coupons.length)hint.textContent=t('Chưa có mã công khai.','No public offers.')
      const stamp=JSON.stringify(coupons)
      if(stamp===last)return
      last=stamp
      for(const el of cards.splice(0))el.remove()
      for (const v of coupons) {
        const copy=card.cloneNode(true)
        copy.hidden=false
        copy.querySelector('#offer-code').textContent=v.code
        copy.querySelector('#voucher-detail').textContent=t('Giảm ','Save ')+(v.discountType==='PERCENT'?v.discountValue+'%':window.Culinary.money(v.discountValue))+t(' cho đơn từ ',' on orders from ')+window.Culinary.money(v.minOrderValue)
        const use=copy.querySelector('a[href*="voucher="]')
        use.href='gio-hang.html?voucher='+encodeURIComponent(v.code)
        const hours=v.deal?.hours
        const note=copy.querySelector('.offer-note')
        if(hours||v.combo){
          copy.querySelector('h2').textContent=[v.combo?'Combo':'',hours?'Happy Hour':''].filter(Boolean).join(' · ')
          note.textContent=hours?hours.start+' – '+hours.end+t(' hằng ngày (giờ VN)',' daily (Vietnam time)'):''
          if(!v.availableNow)note.textContent+=t(' · Ngoài giờ',' · Outside hours')
          use.hidden=!v.availableNow
          if(!v.availableNow)use.style.display='none'
        }
        if(v.combo){
          const detail=copy.querySelector('#voucher-detail')
          detail.textContent+=t(' · Giảm theo bộ',' · Per set')
          const contents=document.createElement('p')
          contents.textContent=v.combo.map(i=>i.quantity+' × '+i.name).join(' + ')
          detail.before(contents)
          if(v.combo.some(i=>!dishes.some(d=>d.id===i.id))){
            note.textContent+=t(' · Có món hết hàng',' · Item unavailable')
            use.style.display='none'
          }
          use.textContent=t('Thêm combo','Add combo')
          use.onclick=e=>{
            e.preventDefault()
            if(!v.availableNow||use.dataset.added)return
            const cart=shared.readCart(localStorage)
            for(const line of v.combo){
              const dish=dishes.find(d=>d.id===line.id)
              if(!dish)return
              const row=cart.find(i=>i.id===line.id)
              if(row&&row.quantity+line.quantity>99)return window.Culinary.toast(t('Mỗi món tối đa 99 phần.','Maximum 99 portions per dish.'))
              if(row){
                row.lineParts.push({key:shared.uuidV4().replaceAll('-',''),qty:line.quantity,note:''})
                row.quantity+=line.quantity
                row.checked=true
                row.note=shared.orderNote(row)
              }else cart.push({...dish,quantity:line.quantity,checked:true})
            }
            if(cart.length>100)return window.Culinary.toast(t('Giỏ hàng tối đa 100 món.','Maximum 100 different dishes.'))
            localStorage.setItem('cart',JSON.stringify(cart))
            localStorage.removeItem('culinary-lines')
            use.dataset.added='true'
            location.assign(use.href)
          }
        }
        copy.querySelector('[data-copy-voucher]').onclick=async()=>{await navigator.clipboard.writeText(v.code);window.Culinary.toast(t('Đã sao chép','Copied'))}
        copy.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'))
        cards.push(copy)
        card.before(copy)
      }
    }
    liveUpdates(null,refresh,30000)
    await refresh()
  }
  function modelButton(item){
    const dish=dishes.find(d=>'viet-'+d.id===item.id)
    if(!dish?.model3dUrl)return ''
    const label=t('Xem 3D','View 3D')
    const name=window.Culinary.escape(window.CulinaryLanguage.food(item,'name'))
    return '<button type="button" class="viet-3d" data-viet-model="'+item.id+'" aria-label="'+label+' · '+name+'">'+label+'</button>'
  }
  window.Viet={modelButton,readCart,saveCart,links,booking,track,checkout,quote,totals,offers,isChecked,setChecked,photo}
})()
