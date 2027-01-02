import { readFileSync, existsSync, readdirSync, mkdirSync, copyFileSync, cpSync, writeFileSync, renameSync } from 'node:fs'
import { resolve, join } from 'node:path'
import sirv from 'sirv'
import { fileURLToPath } from 'node:url'

// Adapt the original static template in memory, leaving the supplied files untouched.
function replaceBlock(source, from, until, replacement) {
  const start = source.indexOf(from)
  const end = source.indexOf(until, start + from.length)
  if (start < 0 || end < 0) throw new Error('Unexpected Culinary version: ' + from)
  return source.slice(0, start) + replacement + source.slice(end)
}

function adapt(name, source) {
  switch (name) {
    case 'pro':
      return source.replaceAll(/phone: '\+8400000000[12]', displayPhone: '[^']+'/g, "phone: '+84967877911', displayPhone: '0967.877.911'")
    case 'cart-model':
      return replaceBlock(source, '  function options(', '  function selection(',
        "  function options() { return { sizes: ['regular'], extras: [] }; }\n").replace('}).slice(0, 40);','});')
    case 'home':
      return source.replace('const plates =', 'if (!dishes.size) return; const plates =')
        .replace('if (video.paused) play();', "if (video.paused) { if (!video.hasAttribute('src')) video.src=video.dataset.src; play(); }")
        .replace("if (!video.hasAttribute('src')) video.src = video.dataset.src;\n    play();", "if (!video.hasAttribute('src')) { toggle.hidden=false; syncToggle(); return; }\n    play();")
    case 'booking-select':
      return source.replace("document.addEventListener('DOMContentLoaded', () => enhanceBookingSelects(document));","if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',()=>enhanceBookingSelects(document)); else enhanceBookingSelects(document);")
    case 'language':
      return source.replace('[param, saved, settings.defaultLanguage]', "[param, localStorage.getItem('restaurant-language'), saved, 'vi']")
    case 'site':
      return source.replace("tr('Cho phép nhúng bản đồ OpenStreetMap')", "t('Cho phép nhúng Google Maps và OpenStreetMap','Allow embedded Google Maps and OpenStreetMap')")
        .replace('const mainLinks =', 'links.unshift(...window.Viet.links); const mainLinks =')
        .replace('let cart = model.read(storage);', 'let cart = window.Viet.readCart(model);')
        .replace('cart = model.normalize(next);', 'cart = model.normalize(next); window.Viet.saveCart(cart);')
        .replace("if (event.key !== settings.storageNamespace + ':cart' && event.key !== null) return;", "if (event.key !== 'cart' && event.key !== null) return;")
        .replace("cart = model.normalize(storage.get('cart', []));", "cart = window.Viet.readCart(model);")
        .replace('item.name, item.ingredients,', 'item.name, item.english, item.ingredients,')
        .replace("const badged = branch => branch.id === 'trung-tam' ? t(branch.name, 'City centre') : branch.name;", "const badged = branch => (branch.id === 'trung-tam' ? t(branch.name, 'City centre') : branch.name) + t(' (mẫu)',' (demo)');")
        .replace('${headerBrand}</a>', '${headerBrand}<small class="viet-brand-caption">Viet Restaurant · Demo</small></a>')
        .replace('${tr(settings.tagline)}</p><div class="footer-branches">', "${t('Viet Restaurant · Đồ án cơ sở (demo)','Viet Restaurant · Student project (demo)')}</p><div class=\"footer-branches\">")
        .replace('${escape(settings.email)}</p>', "${t('Thông tin liên hệ minh họa','Example contact details only')}</p>")
        .replaceAll('images/${escape(item.photo)}','${escape(window.Viet.photo(item.photo))}')
    case 'menu':
      return source.replaceAll('images/${escape(photo)}','${escape(window.Viet.photo(photo))}')
        .replace('const menuItems = items.filter', 'let menuItems = items.filter')
        .replace('function select(group) {', "document.addEventListener('viet:menu',()=>{menuItems=items.filter(item=>!onPickup||item.pickup); render()}); function select(group) {")
        .replace('function updatePrice() {', `form.dataset.liveDish=item.id;
          function updatePrice() {
            const unavailable=!model.food(item.id);
            for(const button of document.querySelectorAll('button[type="submit"]')) if(button.form===form) button.disabled=unavailable;
            if(unavailable){price.textContent=t('Hết món','Sold out'); return;}`)
        .replace('<div class="product-end">','${window.Viet.modelButton(item)}<div class="product-end">')
        .replace('<h1 id="dish-detail-title">${dishName(item)}</h1>', '$&${window.Viet.modelButton(item)}')
    case 'reservation':
      return replaceBlock(source, "    form.addEventListener('submit'", '    return { prefill, referenceInput };',
        '    window.Viet.booking({form,schedule,result,lookup,lookupResult,referenceInput,cancel});\n')
    case 'order': {
      let code = replaceBlock(source, '  if (tracking) {', '  const page =', '  if (tracking) return window.Viet.track(tracking);\n')
      code = replaceBlock(code, '  let suggestion =', '  let checkoutOpen', '  let suggestion = null;\n')
      code = replaceBlock(code, '  let voucher =', "  document.querySelector('#shipping-threshold')",
        "  let voucher = ''; voucherInput.value = incomingVoucher || '';\n")
      code = replaceBlock(code, '    const discount = model.discount', '  function row(',
        `    return window.Viet.quote(displayedLines().filter(line => window.Viet.isChecked(line.id)), model.total(displayedLines().filter(line => window.Viet.isChecked(line.id))));
  }
  function renderTotals() {
    window.Viet.totals(quote());
  }
`)
      code = code.replace('<div class="cart-copy">','<div class="cart-copy"><label><input type="checkbox" data-line-check="${line.id}" ${window.Viet.isChecked(line.id) ? "checked" : ""}> ${t("Chọn món","Select item")}</label>')
        .replace("  list.addEventListener('click'", "  list.addEventListener('change', event => { if(event.target.matches('[data-line-check]')) { window.Viet.setChecked(event.target.dataset.lineCheck,event.target.checked); render(); } });\n  list.addEventListener('click'")
      code = code.replaceAll('images/${escape(photo)}','${escape(window.Viet.photo(photo))}')
      return replaceBlock(code, "  voucherForm.addEventListener('submit'", "  fulfilment.addEventListener('change'",
        '  window.Viet.checkout({form, schedule, voucherForm, voucherInput, receipt, quote, renderTotals});\n')
    }
    case 'hospitality':
      return replaceBlock(source, '  if (happy) {', '  const gift =', '  if (happy) window.Viet.offers();\n')
        .replace(/'policy-terms': .*$/m, "'policy-terms': ['Giá và món đang bán lấy từ hệ thống nhà hàng. Địa chỉ và thông tin liên hệ chỉ để minh họa.','Menu items and prices come from the restaurant system. Addresses and contact information are examples.'],")
        .replace(/'policy-booking': .*$/m, "'policy-booking': ['Yêu cầu đặt bàn cần được nhà hàng xác nhận. Đăng nhập để xem lịch đã đặt.','Reservations require confirmation. Sign in to see your bookings.'],")
        .replace(/'policy-data': .*$/m, "'policy-data': ['Thông tin đặt bàn và đơn hàng được gửi đến hệ thống nhà hàng.','Bookings and orders are sent to the restaurant system.'],")
        .replace(/'policy-payment': .*$/m, "'policy-payment': ['Kiểm tra số tiền trước khi xác nhận thanh toán.','Check your total before confirming payment.'],")
    default: return source
  }
}

const dir = fileURLToPath(new URL('../.culinary-local/', import.meta.url))
const read = name => readFileSync(join(dir,name),'utf8').replaceAll('\r\n','\n')
const assetName = name => name.replace(/[^a-z0-9-]/gi,'-')
const shared = readFileSync(new URL('./cart-state.js',import.meta.url),'utf8').replace(/^export /gm,'')+
  '\nwindow.VietCartState={validBookingPhone,savedBookingCode,readCart,normalizeCart,partsOf,orderNote,fromTemplate,toTemplate,uuidV4,reconcileMenu};\n'
const voucherOptions = readFileSync(new URL('./voucher-options.js', import.meta.url), 'utf8').replace(/^export /gm, '') +
  '\nwindow.VietVoucherOptions={publicVoucherPreview,voucherTerms,voucherNotice};\n'
const socketPath = fileURLToPath(new URL('../node_modules/socket.io-client/dist/socket.io.esm.min.js', import.meta.url))
const bridge = readFileSync(new URL('./bridge.js',import.meta.url),'utf8')
function serveViewer(res){
  res.setHeader('Content-Type','text/javascript; charset=utf-8')
  res.end(readFileSync(viewerPath))
}
const viewerPath=fileURLToPath(new URL('../node_modules/@google/model-viewer/dist/model-viewer.min.js',import.meta.url))
const catalogSync=readFileSync(new URL('./catalog-sync.js',import.meta.url),'utf8')
const enhancements=readFileSync(new URL('./enhancements.js',import.meta.url),'utf8')
const translations = JSON.parse(readFileSync(new URL('../src/dishes.json',import.meta.url),'utf8'))

export function compileCulinary(name,api) {
  let html=read(name).replaceAll('bonjour@culinarydelights.example','thinhdev6604@gmail.com').replace('>Email mẫu<','>Email<'), scripts=[]
  html=html.replace(/<script\s+src="([^"]+)"\s+defer><\/script>/g,(_,src)=>{scripts.push(src.split('?')[0]);return ''})
  if(!scripts.length)return {html,js:null}
  const path='/culinary-runtime/'+assetName(name)+'.js'
  const preloadFonts = '<link rel="preload" href="/fonts/PlusJakartaSans.woff2" as="font" type="font/woff2" crossorigin>' +
    (name==='index.html' ? '<link rel="preload" href="/fonts/CormorantGaramond.woff2" as="font" type="font/woff2" crossorigin>' : '')
  const preconnect = /^https:\/\/[^/"<>]+$/.test(api) ? '<link rel="preconnect" href="'+api+'" crossorigin>' : ''
  html=html.replace('</head>',preloadFonts+preconnect+'<link rel="preload" href="'+path+'" as="script"><link rel="stylesheet" href="/culinary/storefront.css"></head>')
    .replace('<html ', '<html data-viet-loading ')
    .replace('</title>', ' · Viet Restaurant demo</title>')
    .replace('</main>', '<p class="viet-demo-note wrap" data-viet-demo-note>Viet Restaurant · Đồ án cơ sở. Chi nhánh, địa chỉ, liên hệ và không gian là minh họa; đơn hàng và đặt bàn sử dụng hệ thống thử nghiệm.</p></main>')
  const skeleton=(id,text)=>'<div id="'+id+'" class="viet-loading-skeleton" role="status"><p>'+text+'</p><div aria-hidden="true"><span></span><span></span><span></span></div></div>'
  if(name==='thuc-don.html' || name==='mang-ve.html') {
    html=html.replace('<div class="product-grid" id="catalog-grid"></div>', '<div class="product-grid" id="catalog-grid">'+skeleton('catalog-loading','Đang tải thực đơn…')+'</div>')
      .replace('class="wrap section-space bundle-section"', 'class="wrap section-space bundle-section" hidden')
  }
  if(name==='gio-hang.html') html=html.replace('<div class="checkout-layout" id="cart-layout" hidden>', skeleton('cart-loading','Đang tải giỏ hàng…')+'<div class="checkout-layout" id="cart-layout" hidden>')
  if(name==='uu-dai.html') html=html.replace('<section class="offer-layout">','<section class="offer-layout" aria-busy="true">'+skeleton('offers-loading','Đang tải ưu đãi…'))
    .replace('class="offer-card offer-hour"','class="offer-card offer-hour" hidden').replace('class="offer-card offer-voucher"','class="offer-card offer-voucher" hidden')
    .replace('Ưu đãi đồ uống khi dùng tại bàn và voucher cho đơn mang về.', 'Voucher, combo và ưu đãi theo giờ cho đơn online. Điều kiện được kiểm tra khi thanh toán.')
  if(['chi-nhanh.html','lien-he.html','nha-hang.html','khong-gian.html','su-kien.html','nhat-ky.html','bai-viet.html','the-qua-tang.html'].includes(name)) {
    html=html.replace(/<main\b[^>]*>/,tag=>tag+'<aside class="wrap viet-example-notice" data-viet-example-notice role="note"><strong>Bản demo đồ án Viet Restaurant</strong><p>Thông tin địa điểm, hình ảnh, nhân sự và dịch vụ trên trang này chỉ để minh họa. Không dùng để liên hệ hoặc đến địa chỉ thật.</p></aside>')
  }
  if(name==='index.html') html=html.replace('<p>Nhà hàng Âu đương đại</p>', '<p data-viet-hero-tagline>Viet Restaurant · Bản demo đồ án cơ sở</p>')
    .replace(/(<img src="images\/plates\/(?!plate-ribeye)[^"]+" width="408" height="408" alt="")>/g,'$1 loading="lazy" decoding="async">')
    .replace('src="images/restaurant/dining-room.webp" alt=', 'src="images/restaurant/dining-room.webp" srcset="images/restaurant/dining-room-840.webp 840w, images/restaurant/dining-room.webp 1536w" sizes="(max-width: 665px) calc(100vw - 24px), 50vw" width="1536" height="1024" decoding="async" alt=')
  html=html.replace('</body>','<script src="'+path+'" defer></script></body>')
  // Keep the supplied template's script order and fetch offers only on the offers page.
  const start="(async()=>{if(window.restaurantSettings)window.restaurantSettings.email='thinhdev6604@gmail.com';const api="+JSON.stringify(api)+"; const get=async endpoint=>{const r=await fetch(api+endpoint,{signal:AbortSignal.timeout(7000)});if(!r.ok)throw Error('API '+r.status);return r.json()}; const menu=await get('/api/menu').catch(()=>null);window.vietData={menu,api,translations:"+JSON.stringify(translations)+"};\n"
  const js=start+scripts.map(src=>{
    const name=src.split('/').at(-1).replace('.js','')
    return (name==='cart-model'?shared+'\n;'+voucherOptions+'\n;'+bridge+'\n;':'')+adapt(name,read(src))
  }).join('\n;\n')+'\n;'+enhancements+'\n;'+catalogSync+"\ndocument.documentElement.removeAttribute('data-viet-loading');\n})().catch(error=>{document.documentElement.removeAttribute('data-viet-loading');document.querySelectorAll('.viet-loading-skeleton').forEach(node=>node.hidden=true);console.error('Culinary initialization',error);const p=document.createElement('p');p.setAttribute('role','alert');p.textContent='Không tải được trang. Vui lòng tải lại.';document.body.prepend(p)})"
  return {html,js,path}
}

export function culinaryPreview(api) {
  const enabled=existsSync(join(dir,'index.html'))
  let config
  return {
    name:'culinary-storefront',
    config(){return {define:{'import.meta.env.CULINARY_LOCAL':JSON.stringify(enabled)}}},
    configResolved(c){config=c},
    configureServer(server){
      if(!enabled)return
      server.middlewares.use((req,res,next)=>{
        const url=req.url.split('?')[0]
        if(url==='/culinary/socket.js'){
          res.setHeader('Content-Type','text/javascript; charset=utf-8')
          return res.end(readFileSync(socketPath))
        }
        if(url==='/culinary/viewer.js')return serveViewer(res)
        const name=url==='/'?'index.html':url.slice(1)
        const files=readdirSync(dir).filter(n=>n.endsWith('.html'))
        const htmlName=files.find(n=>n===name)
        const scriptName=files.find(n=>url==='/culinary-runtime/'+assetName(n)+'.js')
        if(!htmlName&&!scriptName)return next()
        try{
          const compiled=compileCulinary(htmlName||scriptName,'')
          res.setHeader('Content-Type',htmlName?'text/html; charset=utf-8':'text/javascript; charset=utf-8')
          res.setHeader('Cache-Control','no-store')
          res.end(htmlName?compiled.html:compiled.js)
        }catch(e){next(e)}
      })
      const assets=sirv(dir,{dev:true,extensions:[]})
      server.middlewares.use((req,res,next)=>{
        const path=req.url.split('?')[0]
        if(!/\.[a-z0-9]+$/i.test(path)||/\.html?$/i.test(path))return next()
        assets(req,res,next)
      })
    },
    writeBundle(){
      const out=resolve(config.root,config.build.outDir)
      // app.html is the SPA entry; index.html belongs to the storefront.
      renameSync(join(out,'index.html'),join(out,'app.html'))
      if(!enabled){copyFileSync(join(out,'app.html'),join(out,'index.html'));return}
      cpSync(dir,out,{recursive:true})
      mkdirSync(join(out,'culinary'),{recursive:true})
      copyFileSync(fileURLToPath(new URL('./account.css',import.meta.url)),join(out,'culinary','account.css'))
      mkdirSync(join(out,'culinary-runtime'),{recursive:true})
      copyFileSync(socketPath,join(out,'culinary','socket.js'))
      copyFileSync(viewerPath,join(out,'culinary','viewer.js'))
      copyFileSync(fileURLToPath(new URL('./storefront.css',import.meta.url)),join(out,'culinary','storefront.css'))
      for(const name of readdirSync(dir).filter(n=>n.endsWith('.html'))){
        const compiled=compileCulinary(name,api)
        writeFileSync(join(out,name),compiled.html)
        if(compiled.js)writeFileSync(join(out,compiled.path.slice(1)),compiled.js)
      }
    },
    configurePreviewServer(server){
      server.middlewares.use((req,res,next)=>{
        const url=req.url.split('?')[0]
        if(url!=='/'&&!url.includes('.')&&!url.startsWith('/api/')&&!url.startsWith('/uploads/'))
          req.url='/app.html'
        next()
      })
    }
  }
}
