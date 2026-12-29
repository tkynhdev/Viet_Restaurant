(() => {
  const settings = window.restaurantSettings;
  const pro = window.restaurantPro;
  const model = window.CulinaryCart;
  const locale = window.CulinaryLanguage;
  const theme = window.CulinaryTheme;
  const { t, tr, lang } = locale;
  const items = window.restaurantMenu;
  const categories = window.restaurantCategories;
  const itemById = model.catalog;
  const categoryById = new Map(categories.map(category => [category.id, category]));
  const page = document.body.dataset.page;
  const status = document.querySelector('#site-toast');
  const localFile = location.protocol === 'file:';
  const ownFolder = location.pathname.slice(0, location.pathname.lastIndexOf('/') + 1);
  const route = new URL(location.href);
  const money = new Intl.NumberFormat(lang === 'en' ? 'en-GB' : 'vi-VN', { style: 'currency', currency: 'VND' });
  const dateClock = new Intl.DateTimeFormat('en-GB', {
    timeZone: settings.timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  let toastTimeout;

  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
  const storage = {
    get(key, fallback) {
      try { return JSON.parse(localStorage.getItem(settings.storageNamespace + ':' + key)) ?? fallback; }
      catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(settings.storageNamespace + ':' + key, JSON.stringify(value)); }
      catch { /* In-memory state stays available. */ }
    },
  };
  const badged = branch => branch.id === 'trung-tam' ? t(branch.name, 'City centre') : branch.name;
  const branchById = id => pro.branches.find(branch => branch.id === id);
  let branch = branchById(route.searchParams.get('cn')) || branchById(storage.get('branch', '')) || pro.branches[0];
  let cart = model.read(storage);
  storage.set('cart', cart);

  function setRoute(url) {
    try { history.replaceState(history.state, '', url); } catch { /* Links carry state when files restrict URL edits. */ }
  }
  function carryLocalState(url) {
    if (!localFile) return;
    url.searchParams.set('bag', model.pack(cart));
    url.searchParams.set('theme', theme.current);
  }
  function decorateLinks(root = document) {
    root.querySelectorAll('a[href]').forEach(link => {
      const href = link.getAttribute('href');
      if (!href || !href.includes('.html')) return;
      const target = new URL(href, location.href);
      if (target.origin !== location.origin || target.protocol !== location.protocol || !target.pathname.startsWith(ownFolder)) return;
      target.searchParams.set('cn', branchById(link.dataset.branchLink)?.id || branch.id);
      target.searchParams.set('lang', lang);
      carryLocalState(target);
      link.href = target.href;
      if (target.pathname === ownFolder + 'dat-ban.html' && (!link.target || link.target === '_self')) {
        link.setAttribute('aria-haspopup', 'dialog');
      }
    });
  }
  function refreshBag() {
    const count = cart.reduce((sum, line) => sum + line.qty, 0);
    document.querySelectorAll('[data-cart-count]').forEach(label => {
      label.textContent = count;
      label.hidden = count === 0;
    });
    decorateLinks();
  }
  function setCart(next) {
    cart = model.normalize(next);
    storage.set('cart', cart);
    if (localFile) {
      const url = new URL(location.href);
      carryLocalState(url);
      setRoute(url);
    }
    refreshBag();
    document.dispatchEvent(new Event('cartchange'));
  }
  function toast(message) {
    status.textContent = message;
    status.classList.add('is-visible');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => status.classList.remove('is-visible'), 3300);
  }
  const foodName = item => Array.isArray(item.name) ? t(...item.name) : locale.food(item, 'name');
  function searchMenu(query, selection = items) {
    const normalize = value => value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd').trim();
    const phrase = normalize(query ?? '');
    if (!phrase) return selection;
    return selection.filter(item => normalize([
      item.name, item.ingredients, foodName(item), locale.food(item, 'ingredients'),
    ].join(' ')).includes(phrase));
  }
  function addItem(id, input = {}, qty = 1) {
    const item = model.food(id);
    if (!item || !(item.pickup || model.bundleById.has(id))) return false;
    const selected = model.selection(id, input);
    const line = cart.find(entry => entry.id === id && entry.size === selected.size &&
      entry.extras.join() === selected.extras.join() && entry.note === selected.note);
    const count = (line?.qty || 0) + Number(qty);
    if (!Number.isInteger(count) || count > settings.maxQuantity || (!line && cart.length >= 40)) {
      toast(t('Giỏ đã đạt giới hạn số lượng.', 'The quantity limit for this cart has been reached.'));
      return false;
    }
    setCart(line ? cart.map(entry => entry === line ? { ...entry, qty: count } : entry)
      : [...cart, { key: model.code('L-'), id, qty: count, ...selected }]);
    toast(t('Đã thêm ' + foodName(item) + ' vào giỏ.', foodName(item) + ' added to your cart.'));
    return true;
  }

  function clock() {
    const parts = Object.fromEntries(dateClock.formatToParts(new Date()).map(part => [part.type, part.value]));
    return { day: [parts.year, parts.month, parts.day].join('-'), minutes: Number(parts.hour) * 60 + Number(parts.minute) };
  }
  function addDays(day, days) {
    const date = new Date(day + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }
  const minutesOf = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const timeOf = value => String(Math.floor(value / 60)).padStart(2, '0') + ':' + String(value % 60).padStart(2, '0');
  const hours = location => location.opening.map(pair => pair.join('–')).join(' / ');
  function openingStatus(location) {
    const time = clock().minutes;
    return location.opening.some(([from, to]) => time >= minutesOf(from) && time < minutesOf(to));
  }
  function branchSlots(closeLead = 60) {
    return branch.opening.flatMap(([from, to]) => {
      const first = minutesOf(from);
      const last = minutesOf(to) - closeLead;
      return Array.from({ length: Math.max(0, Math.floor((last - first) / 30) + 1) }, (_, index) => timeOf(first + index * 30));
    });
  }
  function bindSchedule(form, config, prefills = {}) {
    const date = form.elements.namedItem('date');
    const time = form.elements.namedItem('time');
    const minNotice = config.minNoticeMinutes ?? 1;
    const getSlots = config.getSlots;
    const available = day => {
      const now = clock();
      if (!day || day < now.day) return [];
      const slots = getSlots();
      return day === now.day ? slots.filter(slot => minutesOf(slot) >= now.minutes + minNotice) : slots;
    };

    function refresh(preferred = time.value) {
      const today = clock().day;
      date.min = today;
      date.max = addDays(today, config.maxDays);
      const slots = date.validity.valid ? available(date.value) : [];
      time.replaceChildren(...(slots.length ? slots.map(slot => new Option(slot, slot))
        : [new Option(t('Chọn khung giờ khác', 'Choose another slot'), '')]));
      if (slots.includes(preferred)) time.value = preferred;
    }
    function setPrefills({ date: requested, time: preferred } = {}) {
      const today = clock().day;
      const dateMax = addDays(today, config.maxDays);
      date.value = /^\d{4}-\d{2}-\d{2}$/.test(requested) && requested >= today && requested <= dateMax
        ? requested : available(today).length ? today : addDays(today, 1);
      if (!date.value) date.value = today;
      refresh(preferred || '19:00');
    }
    setPrefills(prefills);
    date.addEventListener('change', () => refresh());
    document.addEventListener('branchchange', () => refresh());
    return {
      setPrefills,
      valid() {
        const chosen = time.value;
        refresh(chosen);
        if (!date.reportValidity()) return false;
        if (chosen !== time.value || !time.value) {
          time.setCustomValidity(t('Hãy chọn một khung giờ còn khả dụng.', 'Choose an available time slot.'));
          time.reportValidity();
          time.setCustomValidity('');
          return false;
        }
        return true;
      },
    };
  }
  const displayDate = iso => typeof iso === 'string' ? iso.split('-').reverse().join('/') : '';
  const roomsOptions = () => branch.rooms.map(([id, vi, en]) => new Option(t(vi, en), id));
  const active = ({ 'mon-an': 'thuc-don', 'bai-viet': 'nhat-ky', 'gio-hang': 'mang-ve' })[page] || page;
  const current = href => href === active + '.html' ? ' aria-current="page"' : '';
  const navLink = ([href, label]) => `<a href="${href}"${current(href)}>${escape(tr(label))}</a>`;
  const links = [['index.html','Trang chủ'], ...settings.navigation, ['chi-nhanh.html','Chi nhánh'], ['uu-dai.html','Ưu đãi'], ['the-qua-tang.html','Thẻ quà tặng'], ['dat-ban.html','Đặt bàn'], ['mang-ve.html','Mang về'], ['gio-hang.html','Giỏ hàng'], ['theo-doi-don.html','Theo dõi đơn'], ['cau-hoi.html','Câu hỏi thường gặp'], ['chinh-sach.html','Chính sách']];
  const headerLogo = settings.headerLogo;
  const brandImage = headerLogo?.src
    ? `<img src="${escape(headerLogo.src)}" width="960" height="132" alt="${escape(settings.name)}">`
    : escape(settings.name);
  const headerBrand = headerLogo?.src ? `<picture class="header-logo">
    ${headerLogo.compact ? `<source media="(max-width: 380px)" srcset="${escape(headerLogo.compact)}" width="600" height="212">` : ''}
    ${brandImage}
  </picture>` : brandImage;
  const header = document.querySelector('[data-site-header]');
  header.innerHTML = `<div class="inner-nav-shell"><div class="wrap inner-nav">
    <a class="site-wordmark" href="index.html">${headerBrand}</a>
    <nav class="direct-nav" aria-label="${tr('Điều hướng chính')}">${[settings.navigation[0], settings.navigation[1], settings.navigation[3], ['mang-ve.html','Mang về']].map(navLink).join('')}</nav>
    <div class="nav-actions">
      <div class="nav-tools">
        <button class="search-toggle" type="button" aria-label="${tr('Tìm món')}" aria-controls="site-search" aria-expanded="false"><span class="search-glyph" aria-hidden="true"></span></button>
        <a class="site-cart" href="gio-hang.html" title="${tr('Giỏ hàng')}" aria-label="${tr('Giỏ hàng')}"><span class="cart-icon" aria-hidden="true"></span><span class="cart-count" data-cart-count hidden></span></a>
        <button class="locale-toggle" type="button" data-language title="${t('Chuyển sang tiếng Anh','Switch to Vietnamese')}" aria-label="${t('Chuyển sang tiếng Anh','Switch to Vietnamese')}">${t('EN','VI')}</button>
        <button class="menu-toggle" type="button" data-open-nav title="${t('Mở điều hướng','Open navigation')}" aria-label="${t('Mở điều hướng','Open navigation')}" aria-haspopup="dialog" aria-controls="site-navigation" aria-expanded="false"><span class="menu-glyph" aria-hidden="true"></span></button>
      </div>
      <a class="button nav-book" href="dat-ban.html">${tr('Đặt bàn')} <span class="arrow" aria-hidden="true">↗</span></a>
    </div>
  </div></div>
  <div class="header-search" id="site-search" inert>
    <div class="header-search-scroll">
      <div class="wrap header-search-inner">
        <div class="header-search-heading">
          <label for="site-search-input">${tr('Tìm món')}</label>
          <button type="button" class="header-search-close" aria-label="${tr('Đóng')}"><span aria-hidden="true">×</span></button>
        </div>
        <form class="header-search-form" role="search" aria-label="${tr('Tìm món')}" action="thuc-don.html">
          <div class="header-search-field">
            <span class="search-glyph" aria-hidden="true"></span>
            <input type="search" id="site-search-input" name="q" placeholder="${tr('Tên món hoặc nguyên liệu')}" maxlength="100" autocomplete="off">
          </div>
          <button class="button button-wine" type="submit">${t('Tìm kiếm','Search')} <span class="arrow" aria-hidden="true">↗</span></button>
        </form>
        <p class="header-search-status" role="status"></p>
        <ul class="header-search-results"></ul>
      </div>
    </div>
  </div>
  <div class="branch-strip-slot" data-near-top>
    <div class="branch-strip"><div class="wrap branch-strip-inner">
      <button class="branch-trigger" type="button" data-open-branch aria-haspopup="dialog" aria-controls="branch-picker" aria-expanded="false">
        <span class="branch-pin" aria-hidden="true"></span>
        <strong data-active-branch></strong><span class="branch-chevron" aria-hidden="true"></span>
      </button>
      <span class="branch-service"><span class="open-badge" data-open-badge></span><span class="branch-clock" data-branch-hours></span></span>
      <a class="branch-link" href="chi-nhanh.html" title="${tr('Địa chỉ & bản đồ')}">${t('Bản đồ','Map')} <span aria-hidden="true">↗</span></a>
    </div></div>
  </div>`;

  const searchToggle = header.querySelector('.search-toggle');
  const searchPanel = header.querySelector('#site-search');
  const searchContent = searchPanel.querySelector('.header-search-scroll');
  const searchForm = searchPanel.querySelector('form');
  const searchInput = searchForm.elements.namedItem('q');
  const searchStatus = searchPanel.querySelector('.header-search-status');
  const searchResults = searchPanel.querySelector('.header-search-results');
  const suggestedDishes = pro.bestSellers.map(id => itemById.get(id)).filter(Boolean);
  const searchMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const coarsePointer = matchMedia('(pointer: coarse)');
  const branchSlot = header.querySelector('.branch-strip-slot');
  const scrollRoot = document.scrollingElement;
  let branchStripHeight = branchSlot.offsetHeight;
  let branchScrollLimit = scrollRoot.scrollHeight - scrollRoot.clientHeight;
  let branchTurnY = Math.max(0, window.scrollY);
  let branchScrollFrame = 0;
  let searchAnimation;
  let renderedQuery;

  function setBranchStripCollapsed(collapsed) {
    if (branchSlot.inert === collapsed) return;
    if (collapsed && branchSlot.contains(document.activeElement)) navToggle.focus({ preventScroll: true });
    branchSlot.inert = collapsed;
  }

  function keepBranchStripAtPageStart(position) {
    const nearTop = position <= branchStripHeight;
    branchSlot.toggleAttribute('data-near-top', nearTop);
    if (nearTop) {
      branchTurnY = position;
      setBranchStripCollapsed(false);
    }
    return nearTop;
  }

  function updateBranchScrollGeometry() {
    branchStripHeight = Math.ceil(branchSlot.getBoundingClientRect().height);
    branchScrollLimit = scrollRoot.scrollHeight - scrollRoot.clientHeight;
    keepBranchStripAtPageStart(Math.max(0, Math.min(window.scrollY, branchScrollLimit)));
  }
  const branchScrollObserver = new ResizeObserver(updateBranchScrollGeometry);
  branchScrollObserver.observe(document.body);
  branchScrollObserver.observe(branchSlot);
  window.addEventListener('resize', updateBranchScrollGeometry);

  function updateBranchStripOnScroll() {
    branchScrollFrame = 0;
    const position = Math.max(0, Math.min(window.scrollY, branchScrollLimit));
    // The page has to reach the sticky navigation before it can cover the strip's space.
    if (keepBranchStripAtPageStart(position)) return;
    if (searchPanel.hasAttribute('data-animating')) {
      branchTurnY = position;
      return;
    }
    // Measure from the latest turning point so small reversals do not replay the slide.
    const collapsed = branchSlot.inert;
    branchTurnY = collapsed ? Math.max(branchTurnY, position) : Math.min(branchTurnY, position);
    const distance = position - branchTurnY;
    if (Math.abs(distance) < 10) return;
    branchTurnY = position;
    setBranchStripCollapsed(!collapsed);
  }

  window.addEventListener('scroll', () => {
    if (!branchScrollFrame) branchScrollFrame = requestAnimationFrame(updateBranchStripOnScroll);
  }, { passive: true });

  function renderSearch() {
    const query = searchInput.value.trim();
    if (query === renderedQuery) return;
    renderedQuery = query;
    const matches = query ? searchMenu(query) : suggestedDishes;
    searchStatus.textContent = query
      ? matches.length
        ? matches.length + t(' món phù hợp', matches.length === 1 ? ' matching dish' : ' matching dishes')
        : tr('Chưa tìm thấy món phù hợp')
      : t('Món gợi ý', 'Suggested dishes');
    searchResults.innerHTML = matches.slice(0, 3).map(item => `
      <li><a href="mon-an.html?id=${encodeURIComponent(item.id)}">
        ${item.photo ? `<img src="images/${escape(item.photo)}" width="56" height="56" alt="" loading="lazy" decoding="async">` : ''}
        <span><strong>${escape(foodName(item))}</strong><small>${money.format(item.price)}</small></span>
        <span class="arrow" aria-hidden="true">↗</span>
      </a></li>
    `).join('');
    decorateLinks(searchResults);
    if (searchAnimation && !searchPanel.inert) setSearchOpen(true);
  }

  function setSearchOpen(open, focusTarget) {
    if (open) {
      setBranchStripCollapsed(false);
      branchTurnY = Math.max(0, Math.min(window.scrollY, branchScrollLimit));
    }
    const animate = !searchMotion.matches && typeof searchPanel.animate === 'function';
    const start = animate ? searchPanel.getBoundingClientRect().height : 0;
    searchAnimation?.cancel();
    searchPanel.toggleAttribute('data-animating', animate);
    searchToggle.setAttribute('aria-expanded', String(open));
    searchPanel.toggleAttribute('data-open', open);
    searchPanel.inert = !open;
    focusTarget?.focus({ preventScroll: true });

    const fullHeight = animate ? searchContent.getBoundingClientRect().height : 0;
    const end = open ? fullHeight : 0;
    if (start === end) {
      searchPanel.removeAttribute('data-animating');
      searchAnimation = null;
      return;
    }
    // Read the current height so a second click reverses from the visible position.
    const animation = searchPanel.animate([{ height: start + 'px' }, { height: end + 'px' }], {
      duration: Math.max(70, 180 * Math.abs(end - start) / Math.max(fullHeight, start)),
      easing: 'cubic-bezier(.24,.72,.3,1)',
    });
    searchAnimation = animation;
    animation.finished.then(() => {
      if (searchAnimation !== animation) return;
      searchPanel.removeAttribute('data-animating');
      searchAnimation = null;
    }, () => {});
  }

  searchToggle.addEventListener('click', event => {
    const open = searchPanel.inert;
    const touch = event.pointerType === 'touch' || (!event.pointerType && event.detail > 0 && coarsePointer.matches);
    setSearchOpen(open, open && !touch ? searchInput : searchToggle);
  });
  searchPanel.querySelector('.header-search-close').addEventListener('click', () => setSearchOpen(false, searchToggle));
  searchMotion.addEventListener('change', () => {
    if (searchMotion.matches && searchAnimation) setSearchOpen(!searchPanel.inert);
  });
  searchInput.addEventListener('input', renderSearch);
  renderSearch();
  searchForm.addEventListener('submit', event => {
    event.preventDefault();
    const target = new URL(searchForm.action);
    const query = searchInput.value.trim();
    if (query) target.searchParams.set('q', query);
    target.searchParams.set('cn', branch.id);
    target.searchParams.set('lang', lang);
    carryLocalState(target);
    location.assign(target);
  });
  header.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || searchPanel.inert) return;
    event.preventDefault();
    setSearchOpen(false, searchToggle);
  });
  document.addEventListener('click', event => {
    if (!searchPanel.inert && !searchPanel.contains(event.target) && !searchToggle.contains(event.target)) {
      setSearchOpen(false);
    }
  });

  const footer = document.querySelector('[data-site-footer]');
  const footerLinks = footer.querySelector('[data-footer-links]') || footer;
  const newsletterForm = document.querySelector('#home-newsletter-form');
  footerLinks.innerHTML = `<div class="wrap footer-grid">
    <div><a class="site-wordmark" href="index.html">${escape(settings.name)}</a><p>${tr(settings.tagline)}</p><div class="footer-branches"></div></div>
    <nav aria-label="${tr('Khám phá nhà hàng')}"><h2>${tr('Khám phá')}</h2>${settings.navigation.slice(0, 5).map(navLink).join('')}</nav>
    <nav aria-label="${tr('Dịch vụ')}"><h2>${tr('Dịch vụ')}</h2>${[['dat-ban.html','Đặt bàn'], ['mang-ve.html','Mang về'], ['theo-doi-don.html','Theo dõi đơn'], ['the-qua-tang.html','Thẻ quà tặng'], ['uu-dai.html','Ưu đãi'], ['chi-nhanh.html','Chi nhánh']].map(navLink).join('')}</nav>
    <div><h2>${tr('Kết nối')}</h2><p class="footer-email">${escape(settings.email)}</p><div class="footer-social">
      <a href="${escape(pro.socialLinks.instagram || 'khong-gian.html#instagram')}">${pro.socialLinks.instagram ? 'Instagram ↗' : tr('Ảnh nhà hàng') + ' ↗'}</a>
      ${pro.socialLinks.facebook ? '<a href="' + escape(pro.socialLinks.facebook) + '">Facebook ↗</a>' : ''}
      ${newsletterForm ? '' : `<button class="footer-button" type="button" data-open-signup="newsletter">${tr('Nhận bản tin')}</button>`}
    </div></div>
    <div class="footer-bottom"><span>© ${escape(settings.name)}</span><div>
      <a href="lien-he.html">${tr('Liên hệ')}</a><a href="cau-hoi.html">${tr('Câu hỏi thường gặp')}</a><a href="chinh-sach.html">${tr('Chính sách')}</a>
      <button class="footer-button" type="button" data-open-cookie>${tr('Tuỳ chọn cookie')}</button><a href="#trang-dau">${tr('Về đầu trang')} ↑</a>
    </div></div>
  </div>`;

  function mountDialog(id, className, contents, dismiss = dialog => dialog.close()) {
    const dialog = document.createElement('dialog');
    dialog.className = 'dialog-surface ' + className;
    dialog.id = id;
    dialog.setAttribute('aria-labelledby', id + '-heading');
    dialog.innerHTML = contents;
    document.body.append(dialog);
    dialog.addEventListener('click', event => { if (event.target === dialog) dismiss(dialog); });
    return dialog;
  }

  function closeDialogForm(alignment = '') {
    return `<form class="dialog-close-form ${alignment}" method="dialog">
      <button class="dialog-close" type="submit" aria-label="${tr('Đóng')}"><span aria-hidden="true">×</span></button>
    </form>`;
  }

  function dialogHeader(id, title, beforeTitle = '') {
    return `<header class="dialog-header">
      <div>${beforeTitle}<h2 class="dialog-title" id="${id}-heading" tabindex="-1" autofocus>${escape(title)}</h2></div>
      ${closeDialogForm()}
    </header>`;
  }

  function createDialog(id, title, contents) {
    return mountDialog(id, 'panel navigation-panel', `<div class="panel-inner">
      ${dialogHeader(id, title)}
      <div class="dialog-body">${contents}</div>
    </div>`);
  }

  const drawerIcons = {
    'index.html': 'home',
    'thuc-don.html': 'menu',
    'dat-ban.html': 'booking',
    'nha-hang.html': 'restaurant',
    'su-kien.html': 'events',
    'chi-nhanh.html': 'location',
    'lien-he.html': 'contact',
  };
  const mainLinks = Object.keys(drawerIcons).flatMap(href => links.filter(([path]) => path === href));
  const moreLinks = links.filter(([href]) => !Object.hasOwn(drawerIcons, href));
  const activeInMore = moreLinks.some(([href]) => href === active + '.html');
  const drawerMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const drawerThemes = [
    ['bordeaux', 'Bordeaux'],
    ['cream', t('Kem ấm', 'Warm cream')],
    ['forest', t('Xanh đêm', 'Night green')],
    ['amber', t('Hổ phách', 'Amber')],
  ];
  let drawerSlide;

  async function closeDrawer(dialog) {
    if (!dialog.hasAttribute('data-visible')) return;
    dialog.removeAttribute('data-visible');
    if (drawerSlide && !drawerMotion.matches) {
      drawerSlide.reverse();
      await drawerSlide.finished.catch(() => {});
    }
    dialog.close();
    drawerSlide?.cancel();
    drawerSlide = null;
  }

  const drawerIcon = icon => `<span class="drawer-link-icon" aria-hidden="true"><span class="drawer-glyph" data-icon="${icon}"></span></span>`;
  const navDialog = mountDialog('site-navigation', 'site-drawer', `
    <div class="drawer-header">
      <h2 id="site-navigation-heading" class="dialog-title drawer-brand" tabindex="-1" autofocus>${brandImage}</h2>
      ${closeDialogForm('drawer-close')}
      <div class="drawer-themes" role="group" aria-label="${t('Tông màu website', 'Website colour theme')}">
        ${drawerThemes.map(([id, label]) => `<button type="button" data-drawer-theme="${id}" aria-pressed="${id === theme.current}">${escape(label)}</button>`).join('')}
      </div>
    </div>
    <div class="drawer-content">
      <nav class="drawer-nav" aria-label="${tr('Tất cả các trang')}">
        ${mainLinks.map(([href, label]) => `<a class="drawer-link" data-drawer-link="${drawerIcons[href]}" href="${href}"${current(href)}>
          ${drawerIcon(drawerIcons[href])}
          <span class="drawer-link-label"><span class="drawer-link-text">${escape(tr(label))}</span></span>
          ${href === 'dat-ban.html' ? '<span class="drawer-book-arrow" aria-hidden="true">→</span>' : ''}
        </a>`).join('')}
        <details class="drawer-more"${activeInMore ? ' open' : ''}>
          <summary class="drawer-link">
            ${drawerIcon('more')}
            <span class="drawer-link-label"><span class="drawer-link-text">${t('Các trang khác','More pages')}</span></span>
          </summary>
          <div class="drawer-more-links">${moreLinks.map(navLink).join('')}</div>
        </details>
      </nav>
      <div class="drawer-footer">
        <a class="drawer-location" href="chi-nhanh.html">
          ${drawerIcon('location')}
          <span><strong data-active-branch></strong><span class="drawer-address" data-branch-address></span>
          <span class="drawer-branch-status"><span class="open-badge" data-open-badge></span><span data-branch-hours></span></span></span>
        </a>
        <div class="drawer-languages" role="group" aria-label="${t('Ngôn ngữ','Language')}">
          <span class="drawer-globe" aria-hidden="true"></span>
          <button type="button" data-language="vi" lang="vi" aria-pressed="${lang === 'vi'}">Tiếng Việt</button>
          <button type="button" data-language="en" lang="en" aria-pressed="${lang === 'en'}">English</button>
        </div>
      </div>
    </div>`, closeDrawer);
  const themeButtons = [...navDialog.querySelectorAll('[data-drawer-theme]')];
  themeButtons.forEach(button => button.addEventListener('click', () => theme.select(button.dataset.drawerTheme)));
  document.addEventListener('themechange', () => {
    themeButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.drawerTheme === theme.current)));
    if (localFile) {
      const url = new URL(location.href);
      carryLocalState(url);
      setRoute(url);
      decorateLinks();
    }
  });
  const navToggle = header.querySelector('[data-open-nav]');
  navToggle.addEventListener('click', () => {
    navDialog.showModal();
    if (!drawerMotion.matches && typeof navDialog.animate === 'function') {
      drawerSlide = navDialog.animate([
        { transform: 'translateX(calc(100% + max(18px, env(safe-area-inset-right))))' },
        { transform: 'translateX(0)' },
      ], { duration: 260, easing: 'cubic-bezier(.2, .75, .25, 1)', fill: 'both' });
    }
    navDialog.setAttribute('data-visible', '');
    navToggle.setAttribute('aria-expanded', 'true');
  });
  function dismissDrawer(event) {
    event.preventDefault();
    closeDrawer(navDialog);
  }
  navDialog.addEventListener('cancel', dismissDrawer);
  drawerMotion.addEventListener('change', () => {
    if (drawerMotion.matches) drawerSlide?.finish();
  });
  navDialog.querySelector('.drawer-close').addEventListener('submit', dismissDrawer);
  navDialog.addEventListener('close', () => {
    navToggle.setAttribute('aria-expanded', 'false');
    navToggle.focus({ preventScroll: true });
  });
  navDialog.querySelector('.drawer-nav').addEventListener('click', event => {
    const link = event.target.closest('a');
    if (link?.href === location.href) dismissDrawer(event);
  });
  function closeNavigation() {
    if (!navDialog.open) return;
    return new Promise(resolve => {
      navDialog.addEventListener('close', resolve, { once: true });
      closeDrawer(navDialog);
    });
  }
  const cookieDialog = createDialog('cookie-dialog', tr('Tuỳ chọn cookie'), `
    <form class="page-form" id="cookie-form">
      <p>${tr('Tuỳ chọn này điều khiển bản đồ bên ngoài. Giỏ hàng và các lựa chọn thiết yếu vẫn lưu trên trình duyệt.')}</p>
      <label class="choice dialog-option"><input type="checkbox" name="maps"><span>${tr('Cho phép nhúng bản đồ OpenStreetMap')}</span></label>
      <div class="dialog-form-actions"><button class="button button-wine" type="submit">${tr('Lưu tuỳ chọn')}</button></div>
    </form>`);
  const signup = createDialog('signup-dialog', tr('Nhận bản tin'), `
    <form class="page-form" id="site-signup">
      <p class="notice" data-waitlist-notice hidden>${tr('Biểu mẫu demo xử lý ngay trong trình duyệt.')}</p>
      <label>${tr('Email')} <input type="email" name="email" maxlength="150" autocomplete="email" required></label>
      <div class="form-row" data-waitlist-fields hidden><label>${tr('Ngày đến')} <input type="date" name="date"></label><label>${tr('Số khách')} <input type="number" name="guests" min="1" max="8"></label></div>
      <div class="dialog-form-actions"><button class="button button-wine" type="submit">${t('Đăng ký','Subscribe')}</button></div><p class="form-result" role="status"></p>
    </form>`);

  const cookieForm = cookieDialog.querySelector('#cookie-form');
  cookieForm.addEventListener('submit', event => {
    event.preventDefault();
    storage.set('external-map', cookieForm.elements.namedItem('maps').checked);
    cookieDialog.close();
    document.dispatchEvent(new Event('map-preference'));
    toast(tr('Đã lưu tuỳ chọn.'));
  });
  const signupForm = signup.querySelector('#site-signup');
  const waitlistFields = signupForm.querySelector('[data-waitlist-fields]');
  function completeSignup(event, waitlist = false) {
    event.preventDefault();
    const form = event.currentTarget;
    form.querySelector('[role="status"]').textContent = waitlist
      ? tr('Đã hoàn tất đăng ký danh sách chờ demo.')
      : t('Cảm ơn bạn đã quan tâm đến bản tin.', 'Thank you for your interest in our newsletter.');
    form.elements.namedItem('email').value = '';
  }
  signupForm.addEventListener('submit', event => completeSignup(event, !waitlistFields.hidden));
  if (newsletterForm) {
    const result = newsletterForm.querySelector('[role="status"]');
    newsletterForm.addEventListener('submit', completeSignup);
    newsletterForm.addEventListener('input', () => { result.textContent = ''; });
    newsletterForm.hidden = false;
  }

  const branchTrigger = header.querySelector('[data-open-branch]');
  const branchDialog = mountDialog('branch-picker', 'panel branch-picker', `
    <div class="panel-inner branch-picker-inner">
      ${dialogHeader('branch-picker', t('Chọn chi nhánh', 'Choose a location'))}
      <div class="dialog-body branch-picker-body">
        <div class="branch-carousel">
          <div class="branch-photo-window" id="branch-photo-window">
            <div class="branch-photo-track">
              ${pro.branches.map(place => `<figure class="branch-slide">
                <img src="images/${escape(place.photo)}" alt="" loading="lazy" draggable="false">
                <figcaption><span class="open-badge" data-preview-status></span><h3>${escape(badged(place))}</h3></figcaption>
              </figure>`).join('')}
            </div>
          </div>
          <button class="circle-button branch-arrow branch-prev" type="button" aria-label="${t('Chi nhánh trước', 'Previous location')}" aria-controls="branch-photo-window">‹</button>
          <button class="circle-button branch-arrow branch-next" type="button" aria-label="${t('Chi nhánh tiếp theo', 'Next location')}" aria-controls="branch-photo-window">›</button>
        </div>
        <div class="branch-thumbnails" role="group" aria-label="${t('Xem ảnh các chi nhánh', 'Browse location photos')}">
          ${pro.branches.map((place, index) => `<button class="branch-thumbnail" type="button" data-preview-index="${index}" aria-pressed="false">
            <img src="images/${escape(place.photo)}" alt="" loading="lazy" draggable="false"><span>${escape(badged(place))}</span>
          </button>`).join('')}
        </div>
        <div class="branch-picker-details">
          ${pro.branches.map(place => `<dl class="branch-detail-card">
            <div><dt>${tr('Địa chỉ mẫu')}</dt><dd>${escape(t(...place.address))}</dd></div>
            <div><dt>${tr('Giờ mở cửa')}</dt><dd class="branch-picker-hours">${place.opening.map(period => `<span>${period.join('–')}</span>`).join('')}</dd></div>
          </dl>`).join('')}
        </div>
        <p class="branch-picker-announcement" role="status"></p>
      </div>
      <div class="dialog-actions branch-picker-actions">
        <a class="text-link branch-picker-map" href="chi-nhanh.html">${tr('Địa chỉ & bản đồ')} <span aria-hidden="true">↗</span></a>
        <button class="button button-wine branch-confirm" type="button"></button>
      </div>
    </div>`);
  const photoWindow = branchDialog.querySelector('.branch-photo-window');
  const photoTrack = branchDialog.querySelector('.branch-photo-track');
  const slides = [...branchDialog.querySelectorAll('.branch-slide')];
  const thumbnails = [...branchDialog.querySelectorAll('.branch-thumbnail')];
  const previousBranch = branchDialog.querySelector('.branch-prev');
  const nextBranch = branchDialog.querySelector('.branch-next');
  const branchMap = branchDialog.querySelector('.branch-picker-map');
  const confirmBranch = branchDialog.querySelector('.branch-confirm');
  const branchDetails = [...branchDialog.querySelectorAll('.branch-detail-card')];
  const branchAnnouncement = branchDialog.querySelector('.branch-picker-announcement');
  let previewIndex = 0;
  let swipeStart;

  function renderBranchPreview() {
    const place = pro.branches[previewIndex];
    photoTrack.style.setProperty('--branch-slide-offset', `${-100 * previewIndex}%`);
    slides.forEach((slide, index) => slide.setAttribute('aria-hidden', String(index !== previewIndex)));
    thumbnails.forEach((thumbnail, index) => thumbnail.setAttribute('aria-pressed', String(index === previewIndex)));
    previousBranch.setAttribute('aria-disabled', String(previewIndex === 0));
    nextBranch.setAttribute('aria-disabled', String(previewIndex === slides.length - 1));
    branchDetails.forEach((details, index) => details.setAttribute('aria-hidden', String(index !== previewIndex)));
    branchAnnouncement.textContent = badged(place) + ' · ' + t(...place.address);
    branchMap.dataset.branchLink = place.id;
    confirmBranch.textContent = place === branch
      ? t('Giữ chi nhánh này', 'Keep this location')
      : t('Chọn chi nhánh này', 'Select this location');
    decorateLinks(branchDialog);
  }

  function previewBranch(index) {
    if (index < 0 || index >= slides.length || index === previewIndex) return;
    previewIndex = index;
    renderBranchPreview();
  }

  branchTrigger.addEventListener('click', () => {
    previewIndex = pro.branches.indexOf(branch);
    renderBranchPreview();
    branchDialog.showModal();
    branchTrigger.setAttribute('aria-expanded', 'true');
  });
  branchDialog.addEventListener('close', () => {
    branchTrigger.setAttribute('aria-expanded', 'false');
    branchTrigger.focus({ preventScroll: true });
  });
  previousBranch.addEventListener('click', () => previewBranch(previewIndex - 1));
  nextBranch.addEventListener('click', () => previewBranch(previewIndex + 1));
  thumbnails.forEach((thumbnail, index) => thumbnail.addEventListener('click', () => previewBranch(index)));
  confirmBranch.addEventListener('click', () => {
    setBranch(pro.branches[previewIndex].id);
    branchDialog.close();
  });
  branchDialog.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    previewBranch(previewIndex + (event.key === 'ArrowRight' ? 1 : -1));
  });
  photoWindow.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    swipeStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
    photoWindow.setPointerCapture(event.pointerId);
  });
  photoWindow.addEventListener('pointerup', event => {
    if (swipeStart?.id !== event.pointerId) return;
    const x = event.clientX - swipeStart.x;
    const y = event.clientY - swipeStart.y;
    swipeStart = null;
    if (Math.abs(x) >= 42 && Math.abs(x) > Math.abs(y)) previewBranch(previewIndex - Math.sign(x));
  });
  photoWindow.addEventListener('lostpointercapture', () => { swipeStart = null; });

  function renderOpenBadge(badge, place) {
    const open = openingStatus(place);
    badge.textContent = tr(open ? 'Đang mở' : 'Đã đóng');
    badge.classList.toggle('is-open', open);
  }
  function renderBranchDetails(root) {
    root.querySelectorAll('[data-branch-hours]').forEach(element => { element.textContent = hours(branch); });
    root.querySelectorAll('[data-active-branch]').forEach(element => { element.textContent = badged(branch); });
    root.querySelectorAll('[data-branch-address]').forEach(element => { element.textContent = t(...branch.address); });
  }
  function renderBranch() {
    document.querySelectorAll('[data-branch-select]').forEach(select => {
      if (!select.options.length) select.replaceChildren(...pro.branches.map(place => new Option(badged(place), place.id)));
      select.value = branch.id;
    });
    document.querySelectorAll('[data-open-badge]').forEach(badge => renderOpenBadge(badge, branch));
    slides.forEach((slide, index) => renderOpenBadge(slide.querySelector('[data-preview-status]'), pro.branches[index]));
    branchTrigger.setAttribute('aria-label', t('Chọn chi nhánh', 'Choose a location') + ' · ' + badged(branch));
    renderBranchDetails(document);
  }
  function setBranch(id) {
    const next = branchById(id);
    if (!next || next === branch) return;
    branch = next;
    storage.set('branch', branch.id);
    const url = new URL(location.href);
    url.searchParams.set('cn', branch.id);
    carryLocalState(url);
    setRoute(url);
    renderBranch();
    decorateLinks();
    document.dispatchEvent(new Event('branchchange'));
  }
  storage.set('branch', branch.id);
  renderBranch();
  setInterval(renderBranch, 60000);

  footer.querySelector('.footer-branches').innerHTML = pro.branches.map(place =>
    `<p><a href="chi-nhanh.html" data-branch-link="${place.id}">${escape(badged(place))}</a> · ${hours(place)}</p>`).join('');
  document.querySelectorAll('[data-setting]').forEach(element => {
    const value = element.dataset.setting.split('.').reduce((object, key) => object[key], settings);
    element.textContent = tr(value);
  });
  document.addEventListener('change', event => {
    if (event.target.matches('[data-branch-select]')) setBranch(event.target.value);
  });
  document.addEventListener('click', event => {
    const language = event.target.closest('[data-language]');
    if (language) {
      const next = language.dataset.language || (lang === 'vi' ? 'en' : 'vi');
      if (next === lang) return;
      const url = new URL(location.href);
      storage.set('language', next);
      url.searchParams.set('lang', next);
      url.searchParams.set('cn', branch.id);
      carryLocalState(url);
      location.assign(url);
    }
    if (event.target.closest('[data-open-cookie]')) {
      cookieForm.elements.namedItem('maps').checked = storage.get('external-map', false);
      cookieDialog.showModal();
    }
    const openSignup = event.target.closest('[data-open-signup]');
    if (openSignup) {
      const waitlist = openSignup.dataset.openSignup === 'waitlist';
      signupForm.reset();
      waitlistFields.hidden = !waitlist;
      signupForm.querySelector('[data-waitlist-notice]').hidden = !waitlist;
      waitlistFields.querySelectorAll('input').forEach(input => { input.required = waitlist; input.disabled = !waitlist; });
      signupForm.elements.namedItem('date').min = clock().day;
      signupForm.querySelector('[type="submit"]').textContent = waitlist ? tr('Đăng ký thử') : t('Đăng ký','Subscribe');
      signupForm.querySelector('.form-result').textContent = '';
      signup.querySelector('h2').textContent = tr(waitlist ? 'Danh sách chờ' : 'Nhận bản tin');
      signup.showModal();
    }
    const button = event.target.closest('[data-add-item]');
    if (button) addItem(button.dataset.addItem);
  });
  if (!localFile) window.addEventListener('storage', event => {
    if (event.key !== settings.storageNamespace + ':cart' && event.key !== null) return;
    cart = model.normalize(storage.get('cart', []));
    refreshBag();
    document.dispatchEvent(new Event('cartchange'));
  });

  refreshBag();
  window.Culinary = {
    settings, pro, model, items, categories, itemById, categoryById, escape, locale, t, tr, foodName, searchMenu,
    money: value => money.format(value),
    storage, toast, clock, addDays, bindSchedule, displayDate, reference: prefix => model.code(prefix + '-'), decorateLinks,
    branch: () => branch, branchById, branchName: badged, hours, openingStatus, branchSlots, roomsOptions, setBranch,
    createDialog, mountDialog, dialogHeader, closeDialogForm, closeNavigation, renderBranchDetails,
    getCart: () => cart.map(line => ({ ...line, extras: [...line.extras] })), setCart, addItem,
  };
})();
