// Run after Culinary has rendered the original navigation and menu.
(() => {
  const {t}=window.CulinaryLanguage
  const el=(tag,cls,text)=>{
    const node=document.createElement(tag)
    node.className=cls
    if(text)node.textContent=text
    return node
  }
  const tools=document.querySelector('.nav-tools')
  let profile=null
  try{profile=JSON.parse(localStorage.getItem('user')||'null')}catch{ /* Corrupt local session cannot break navigation. */ }
  const member=Boolean(localStorage.getItem('token')&&profile?.id)
  const box=el('details','viet-account')
  const icon=el('summary','')
  icon.setAttribute('aria-label',t('Tài khoản','Account'))
  icon.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>'
  const panel=el('div','')
  box.append(icon,panel)
  tools?.prepend(box)
  const add=(url,label)=>{
    const a=el('a','',label)
    a.href=url
    panel.append(a)
  }
  for(const [url,label] of window.Viet.links)if(url!=='/experience')add(url,label)
  if(member){
    add('/profile?tab=orders#history',t('Lịch sử đơn hàng','Order history'))
    add('/profile?tab=bookings#history',t('Lịch đặt bàn','Reservations'))
    if(profile?.role==='CUSTOMER')
      add('/profile#membership',t('Điểm thành viên','Membership points'))
  }
  add('/theo-doi-don.html',t('Theo dõi đơn','Track order'))
  if(member){
    const out=el('button','',t('Đăng xuất','Sign out'))
    out.onclick=()=>{
      for(const key of ['user','token','chatSessionId'])localStorage.removeItem(key)
      location.replace('/')
    }
    panel.append(out)
  }
  document.addEventListener('click',e=>{if(!box.contains(e.target))box.open=false})
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&box.open){box.open=false;icon.focus()}
  })
  // Keep the existing React chat isolated from the template's global form styles.
  if(document.querySelector('#trang-dau,.home-salon') || ['thuc-don.html','mon-an.html','mang-ve.html'].includes(location.pathname.slice(1))){
    const chat=el('button','viet-assistant')
    const label=t('Trợ lý đặt bàn','Booking assistant')
    chat.setAttribute('aria-label',label)
    chat.setAttribute('aria-expanded','false')
    chat.innerHTML='<svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M21 12a9 9 0 0 1-13 8l-5 1 1-5a9 9 0 1 1 17-4Z"/><path d="M7 11h10M7 15h6"/></svg>'
    const frame=el('iframe','viet-chat')
    frame.title=label
    frame.hidden=true
    document.body.append(chat,frame)
    chat.onclick=()=>{
      const src='/culinary-chat?cn='+encodeURIComponent(window.Culinary.branch().id)
      if(frame.getAttribute('src')!==src)frame.src=src
      frame.hidden=false
      chat.hidden=true
      chat.setAttribute('aria-expanded','true')
      frame.focus()
    }
    window.addEventListener('message',e=>{
      if(e.origin===location.origin && e.source===frame.contentWindow && e.data==='culinary-close'){
        frame.hidden=true
        chat.hidden=false
        chat.setAttribute('aria-expanded','false')
        chat.focus()
      }
    })
  }
  const dialog=el('dialog','viet-model')
  const close=el('button','button button-wine',t('Đóng','Close'))
  close.onclick=()=>dialog.close()
  dialog.append(close)
  document.body.append(dialog)
  dialog.onclose=()=>dialog.replaceChildren(close)
  document.addEventListener('click',async e=>{
    const trigger=e.target.closest('[data-viet-model]')
    if(!trigger)return
    const dish=window.vietData.menu?.find(m=>'viet-'+m.id===trigger.dataset.vietModel)
    if(!dish?.model3dUrl)return
    const source=new URL(dish.model3dUrl,location.origin)
    if(source.origin!==location.origin && source.protocol!=='https:')return
    const viewer=el('model-viewer','')
    const msg=el('p','',t('Đang tải mô hình…','Loading model…'))
    dialog.append(msg,viewer)
    dialog.showModal()
    const fail=()=>{msg.textContent=t('Không tải được mô hình 3D.','Unable to load the model.');viewer.remove()}
    viewer.addEventListener('error',fail)
    viewer.addEventListener('load',()=>msg.remove())
    viewer.setAttribute('alt',trigger.getAttribute('aria-label'))
    for(const attr of ['camera-controls','auto-rotate','ar'])viewer.setAttribute(attr,'')
    viewer.setAttribute('src',source.href)
    try{await import('/culinary/viewer.js')}catch{fail()}
  })
  const promo=document.querySelector('[data-copy="home-gift"]')?.parentElement
  if(promo){
    promo.querySelector('h2').textContent=t('Đơn hàng của bạn','Your order')
    promo.querySelector('p').textContent=t('Xem trạng thái đơn và thanh toán trên thiết bị đã đặt.','Check your order and payment on this device.')
    const link=promo.querySelector('a')
    link.href='/theo-doi-don.html'
    link.textContent=t('Theo dõi đơn ↗','Track order ↗')
  }
  const deal=document.querySelector('[data-copy="home-happy"]')
  if(deal){
    deal.parentElement.querySelector('h2').textContent=t('Ưu đãi','Offers')
    deal.textContent=t('Xem mã giảm giá và điều kiện áp dụng.','View available codes and offer terms.')
  }
  for(const a of document.querySelectorAll('a[href*="the-qua-tang.html"],[data-open-signup],.home-newsletter'))a.hidden=true
  const cartNote=document.querySelector('.cart-local-note')
  if(cartNote)cartNote.textContent=t('Đơn được gửi đến nhà hàng. Hãy giữ lại mã đơn và thẻ trình duyệt này để tra cứu.','Orders are sent to the restaurant. Keep your order number and this tab for tracking.')
  const notice=document.querySelector('#tracking-message')?.closest('section')?.querySelector('.notice')
  if(notice)notice.textContent=t('Khách vãng lai dùng lại thẻ trình duyệt đã đặt món.','Guests must use the original order tab.')
  if(['the-qua-tang.html','chi-nhanh.html','lien-he.html'].includes(location.pathname.slice(1))){
    for(const node of document.querySelectorAll('main form,main a[href^="tel:"],main a[href^="mailto:"],main [data-directions],main [data-load-map]'))node.hidden=true
  }
})()