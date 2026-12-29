(() => {
  const site = window.Culinary;
  const { pro, model, items, categories, itemById, categoryById, escape, money, decorateLinks, settings, t, tr, locale, searchMenu } = site;
  const params = new URL(location.href).searchParams;
  const catalog = document.querySelector('[data-catalog]');
  const onPickup = catalog?.hasAttribute('data-pickup') ?? params.get('tu') === 'mang-ve';
  const dishName = item => escape(locale.food(item, 'name'));
  const dishDetail = item => escape(locale.food(item, 'detail'));
  const allergens = item => escape(locale.food(item, 'allergens'));
  const dietLabels = { vegetarian: tr('Món chay'), vegan: tr('Thuần chay') };
  const image = (item, eager = false, photo = item.photo) => photo
    ? `<div class="product-photo${photo.startsWith('plates/') ? ' product-plate' : ''}"><img src="images/${escape(photo)}" alt="" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'}></div>`
    : `<div class="product-photo product-type"><span>${dishName(item)}</span></div>`;
  const detailHref = item => `mon-an.html?id=${encodeURIComponent(item.id)}${onPickup ? '&amp;tu=mang-ve' : ''}`;
  const quickViewArrow = catalog && !onPickup ? '<span class="arrow" aria-hidden="true">↗</span>' : '';
  const quick = (item, order = false) => `<button class="button button-outline item-add" type="button" data-quick-item="${escape(item.id)}" aria-label="${order ? tr('Thêm') : tr('Xem nhanh')} · ${dishName(item)}">${order ? '＋ ' + tr('Thêm') : tr('Xem nhanh')}${quickViewArrow}</button>`;
  const card = item => `<article class="product-card">
    <a class="product-visual" href="${detailHref(item)}" aria-label="${dishName(item)}">${image(item)}</a>
    <div class="product-copy"><p class="eyebrow">${tr(categoryById.get(item.group).name)}</p>
      <h3><a href="${detailHref(item)}">${dishName(item)}</a></h3><p class="product-detail">${dishDetail(item)}</p>
      <div class="product-tags">${item.diet ? '<span class="diet-label">' + dietLabels[item.diet] + '</span>' : ''}<span class="allergy-tag">${tr('Dị ứng')}: ${allergens(item)}</span></div>
      <div class="product-end"><strong>${money(item.price)}</strong>${quick(item, onPickup && item.pickup)}</div>
    </div>
  </article>`;

  const modal = site.mountDialog('quick-dish', 'panel quick-dish-panel', '');
  const quickOrder = { formId: 'modifier-form', fieldPrefix: 'quick-dish', priceId: 'quick-price' };
  let returnFocus = null;
  let onDismiss = null;

  function nutritionPanel(item, headingId = 'featured-nutrition-title') {
    const nutrition = pro.featuredNutrition?.[item.id];
    const facts = [
      [t('Chất đạm', 'Protein'), nutrition?.protein, 'g'],
      [t('Chất béo', 'Fat'), nutrition?.fat, 'g'],
      [t('Carbohydrate', 'Carbohydrates'), nutrition?.carbohydrates, 'g'],
      [t('Chất béo bão hòa', 'Saturated fat'), nutrition?.saturatedFat, 'g'],
      [t('Natri', 'Sodium'), nutrition?.sodium, 'mg'],
    ];
    return `<section class="featured-dish-nutrition" aria-labelledby="${headingId}">
      <h2 id="${headingId}">${t('Thông tin dinh dưỡng', 'Nutrition facts')}</h2>
      ${nutrition ? `<p>${t('Số liệu minh họa · Phần tiêu chuẩn', 'Illustrative · Regular serving')}</p>
      <dl>
        <div class="featured-dish-energy"><dt>${t('Năng lượng', 'Energy')}</dt><dd>${nutrition.energy} kcal</dd></div>
        ${facts.map(([name, value, unit]) => `<div><dt>${name}</dt><dd>${value} ${unit}</dd></div>`).join('')}
      </dl>` : `<p>${t('Chưa có số liệu minh họa cho món này.', 'Illustrative values are unavailable for this dish.')}</p>`}
    </section>`;
  }

  function modifierForm(item, { formId, fieldPrefix }) {
    if (!item.pickup) return '';
    const choice = model.options(item.id);
    return `<form class="page-form" id="${formId}">
      <div class="form-row">
        <div class="dish-size-field">
          <label class="dish-size-label" for="${fieldPrefix}-size">${tr('Kích cỡ')}<small data-size-extra aria-hidden="true"></small></label>
          <span class="quick-control">
            <select id="${fieldPrefix}-size" name="size">
              ${choice.sizes.map(key => {
                const size = pro.modifiers.size[key];
                const label = escape(t(...size.label));
                return `<option value="${key}" data-select-label="${label}">${label}${size.price ? ' +' + money(size.price) : ''}</option>`;
              }).join('')}
            </select>
          </span>
        </div>
        <div class="dish-quantity-field">
          <label for="${fieldPrefix}-qty">${tr('Số lượng')}</label>
          <div class="dish-quantity">
            <button type="button" data-quantity-step="-1" aria-label="${t('Giảm số lượng', 'Decrease quantity')}">−</button>
            <input id="${fieldPrefix}-qty" type="number" name="qty" min="1" max="${settings.maxQuantity}" value="1" required>
            <button type="button" data-quantity-step="1" aria-label="${t('Tăng số lượng', 'Increase quantity')}">+</button>
          </div>
        </div>
      </div>
      ${choice.extras.length ? '<fieldset class="dish-addons"><legend>' + tr('Thêm topping') + '</legend>' + choice.extras.map(key => {
        const extra = pro.modifiers.extras[key];
        return `<label class="choice dialog-option"><input type="checkbox" name="extras" value="${key}"><span>${t(...extra.label)}</span>${extra.price ? '<small>+' + money(extra.price) + '</small>' : ''}</label>`;
      }).join('') + '</fieldset>' : ''}
      <label>${tr('Ghi chú cho bếp')} <textarea name="note" maxlength="140" rows="2" placeholder="${tr('Tùy chọn')}"></textarea></label>
    </form>`;
  }

  function orderActions(item, { formId, priceId, cartLink, priceLabel }) {
    return `<div class="dialog-actions dish-panel-actions" data-quick-actions>
      <div class="dish-panel-price">
        <span>${priceLabel ?? (item.pickup ? tr('Tổng tiền món') : t('Giá món', 'Price'))}</span>
        <strong id="${priceId}" aria-live="polite" aria-atomic="true">${money(item.price)}</strong>
      </div>
      ${item.pickup
        ? `<button class="button button-wine" type="submit" form="${formId}">${tr('Thêm vào giỏ')} <span aria-hidden="true">↗</span></button>`
        : `<a class="button button-wine" href="dat-ban.html">${tr('Đặt bàn')} <span aria-hidden="true">↗</span></a>`}
      ${cartLink && item.pickup ? `<a class="text-link dish-order-cart" href="gio-hang.html">${tr('Xem giỏ hàng')} <span aria-hidden="true">↗</span></a>` : ''}
    </div>`;
  }

  function prepareDish(item, { photo, trigger, dismiss } = {}) {
    if (!item || modal.open) return null;
    returnFocus = trigger;
    onDismiss = dismiss;
    modal.toggleAttribute('data-featured-dish', Boolean(photo));
    modal.removeAttribute('data-morphed');
    const category = `<p class="dish-panel-category">${tr(categoryById.get(item.group).name)}</p>`;
    const form = modifierForm(item, quickOrder);
    const description = `<p class="dish-panel-description">${dishDetail(item)}</p>`;
    const facts = `<dl class="dish-panel-facts">
        <div><dt>${tr('Dị ứng')}</dt><dd>${allergens(item)}</dd></div>
        <div><dt>${tr('Thành phần')}</dt><dd>${escape(locale.food(item, 'ingredients'))}</dd></div>
      </dl>`;
    const dishLink = `<a class="text-link" href="${detailHref(item)}">${tr('Xem món')} <span aria-hidden="true">↗</span></a>`;
    const actions = orderActions(item, quickOrder);
    modal.innerHTML = photo ? `<div class="panel-inner featured-dish-layout">
      ${site.closeDialogForm('featured-dish-close')}
      <div class="featured-dish-content" id="quick-dish-content">
        <section class="featured-dish-overview" aria-labelledby="quick-dish-heading">
          ${category}<h2 class="dialog-title" id="quick-dish-heading" tabindex="-1" autofocus>${dishName(item)}</h2>
          ${description}${image(item, true, photo)}${facts}${dishLink}
        </section>
        ${nutritionPanel(item)}
        <div class="dish-panel-body featured-dish-order">
          ${form || `<h3>${t('Phục vụ tại bàn', 'Available for dine-in')}</h3>`}
        </div>
      </div>
      ${actions}
    </div>` : `<div class="panel-inner dish-panel-layout">
      ${site.dialogHeader('quick-dish', locale.food(item, 'name'), category)}
      <div class="dish-panel-main" id="quick-dish-content">
        ${image(item, true)}<div class="dialog-body dish-panel-body">${description}${facts}${dishLink}${form}</div>
      </div>
      ${actions}
    </div>`;
    bindDishOrder(modal, item, quickOrder, dismissDish);
    decorateLinks(modal);
    return modal;
  }

  function showDish(item, options) {
    const dialog = prepareDish(item, options);
    if (!dialog) return false;
    dialog.showModal();
    return true;
  }

  function formSelection(form) {
    const data = new FormData(form);
    return { qty: Number(data.get('qty')), size: data.get('size'), extras: data.getAll('extras'), note: data.get('note') };
  }
  function bindDishOrder(root, item, { formId, priceId }, onAdded) {
    const form = root.querySelector('#' + formId);
    if (!form) return;
    const input = form.elements.namedItem('qty');
    const price = root.querySelector('#' + priceId);
    const sizeExtra = form.querySelector('[data-size-extra]');
    const decrease = form.querySelector('[data-quantity-step="-1"]');
    const increase = form.querySelector('[data-quantity-step="1"]');

    function updatePrice() {
      const choices = formSelection(form);
      const quantity = input.validity.valid ? choices.qty : 1;
      const selected = model.selection(item.id, choices);
      const size = pro.modifiers.size[selected.size];
      sizeExtra.textContent = size.price ? '+' + money(size.price) : '';
      const total = money(model.price({ id: item.id, ...selected }) * quantity);
      if (price.textContent !== total) price.textContent = total;
      decrease.setAttribute('aria-disabled', String(quantity <= 1));
      increase.setAttribute('aria-disabled', String(quantity >= settings.maxQuantity));
    }

    form.addEventListener('input', updatePrice);
    form.addEventListener('click', event => {
      const step = event.target.closest('[data-quantity-step]');
      if (!step || step.getAttribute('aria-disabled') === 'true') return;
      const current = Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : 1;
      const next = current + Number(step.dataset.quantityStep);
      input.value = Math.min(settings.maxQuantity, Math.max(1, Math.round(next)));
      updatePrice();
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const choices = formSelection(form);
      if (site.addItem(item.id, choices, choices.qty)) onAdded?.();
    });
    site.enhanceBookingSelects(form);
    updatePrice();
  }

  function dismissDish() {
    if (onDismiss) onDismiss();
    else modal.close();
  }
  modal.addEventListener('cancel', event => {
    if (!onDismiss) return;
    event.preventDefault();
    dismissDish();
  });
  modal.addEventListener('click', event => {
    if (!onDismiss || event.target !== modal) return;
    event.stopImmediatePropagation();
    dismissDish();
  }, true);
  modal.addEventListener('close', () => {
    if (modal.open) return;
    if (onDismiss) onDismiss();
    else returnFocus?.focus({ preventScroll: true });
    onDismiss = null;
    returnFocus = null;
  });
  modal.addEventListener('submit', event => {
    if (!onDismiss || event.target.method !== 'dialog') return;
    event.preventDefault();
    dismissDish();
  });
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-quick-item]');
    if (button) showDish(itemById.get(button.dataset.quickItem));
  });
  site.openDish = (id, options) => showDish(itemById.get(id), options);
  site.prepareDish = (id, options) => prepareDish(itemById.get(id), options);

  if (catalog) {
    const filters = catalog.querySelector('#catalog-filters');
    const advancedToggle = filters.querySelector('.catalog-toggle');
    const categoriesNav = catalog.querySelector('#menu-categories');
    const grid = catalog.querySelector('#catalog-grid');
    const noResults = catalog.querySelector('#catalog-empty');
    const quantity = catalog.querySelector('#catalog-count');
    const search = filters.elements.namedItem('search');
    search.value = params.get('q') ?? '';
    const menuItems = items.filter(item => !onPickup || item.pickup);
    const groups = categories.filter(group => menuItems.some(item => item.group === group.id));
    let selected = groups.some(group => group.id === params.get('nhom')) ? params.get('nhom') : 'all';
    const categoryLink = group => `<button type="button" data-category="${group.id}" aria-pressed="false">${tr(group.name)}</button>`;
    categoriesNav.innerHTML = [{ id: 'all', name: 'Tất cả' }, ...groups].map(categoryLink).join('');
    const buttons = [...categoriesNav.querySelectorAll('button')];
    const ranges = { under: item => item.price < 200000, mid: item => item.price >= 200000 && item.price < 400000, over: item => item.price >= 400000 };

    function render() {
      const data = new FormData(filters);
      const diet = data.get('diet');
      const sort = data.get('sort');
      const meal = data.get('meal');
      const spice = data.get('spice');
      const range = ranges[data.get('range')];
      const applied = ['diet', 'sort', 'meal', 'spice', 'range'].filter(key => data.get(key)).length;
      advancedToggle.textContent = tr('Bộ lọc') + (applied ? ' (' + applied + ')' : '');
      const visible = searchMenu(data.get('search'), menuItems).filter(item =>
        (selected === 'all' || item.group === selected) &&
        (!meal || meal === 'dinner' || pro.lunch.includes(item.id)) &&
        (!spice || spice === (pro.spice[item.id] || 'none')) &&
        (!range || range(item)) &&
        (!diet || item.diet === diet || (diet === 'vegetarian' && item.diet === 'vegan'))
      );
      if (sort === 'low') visible.sort((a, b) => a.price - b.price);
      if (sort === 'high') visible.sort((a, b) => b.price - a.price);
      buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.category === selected)));
      grid.innerHTML = visible.map(card).join('');
      decorateLinks(grid);
      quantity.textContent = visible.length + t(' món', visible.length === 1 ? ' item' : ' items');
      noResults.hidden = visible.length > 0;
      grid.hidden = visible.length === 0;
    }

    function select(group) {
      selected = group;
      const url = new URL(location.href);
      if (group === 'all') url.searchParams.delete('nhom');
      else url.searchParams.set('nhom', group);
      const query = search.value.trim();
      if (query) url.searchParams.set('q', query);
      else url.searchParams.delete('q');
      try { history.replaceState(history.state, '', url); } catch { /* Filter stays selected in the current page. */ }
      render();
    }

    buttons.forEach(button => button.addEventListener('click', () => select(button.dataset.category)));
    advancedToggle.addEventListener('click', () => {
      const expanded = filters.classList.toggle('is-expanded');
      advancedToggle.setAttribute('aria-expanded', String(expanded));
    });
    function syncMeals() {
      const meal = filters.elements.namedItem('meal');
      const servesLunch = site.branch().opening.some(([from]) => from < '15:00');
      meal.querySelector('[value="lunch"]').disabled = !servesLunch;
      if (!servesLunch && meal.value === 'lunch') meal.value = '';
      render();
    }
    document.addEventListener('branchchange', syncMeals);
    filters.addEventListener('input', render);
    filters.addEventListener('submit', event => { event.preventDefault(); render(); });
    catalog.querySelector('#reset-catalog').addEventListener('click', () => {
      filters.reset();
      select('all');
      search.focus();
    });
    syncMeals();
    site.enhanceBookingSelects(filters);
  }

  const best = document.querySelector('[data-best-sellers]');
  const favourites = best ? pro.bestSellers.map(id => itemById.get(id)).filter(Boolean) : [];
  if (favourites.length) {
    const track = best.querySelector('.favourites-track');
    const controls = best.querySelector('.favourites-controls');
    const currentNumber = controls.querySelector('strong');
    const total = controls.querySelector('.favourites-position span');
    const number = index => String(index + 1).padStart(2, '0');
    track.style.setProperty('--favourites-count', favourites.length);
    track.innerHTML = favourites.map((item, index) => `
      <div class="favourite-slide">
        <article class="favourite-panel" id="favourite-panel-${index}" aria-labelledby="favourite-title-${index}">
          <a class="favourite-visual" href="${detailHref(item)}" aria-label="${dishName(item)}">${image(item)}</a>
          <div class="favourite-details">
            <div class="favourite-summary">
              <p class="eyebrow">${escape(tr(categoryById.get(item.group).name))}</p>
              <h3 id="favourite-title-${index}" tabindex="-1"><a href="${detailHref(item)}">${dishName(item)}</a></h3>
              <p class="favourite-description">${dishDetail(item)}</p>
            </div>
            <div class="favourite-actions">
              <strong>${money(item.price)}</strong>
              <button type="button" class="text-link" data-quick-item="${escape(item.id)}" aria-label="${tr('Xem nhanh')} · ${dishName(item)}">${tr('Xem nhanh')} <span class="arrow" aria-hidden="true">↗</span></button>
            </div>
          </div>
        </article>
        <button type="button" class="favourite-tab" aria-controls="favourite-panel-${index}">
          <span class="favourite-tab-number" aria-hidden="true">${number(index)}</span>
          <span class="favourite-tab-name">${dishName(item)}</span>
        </button>
      </div>
    `).join('');
    const slides = [...track.children].map(slide => ({
      slide, panel: slide.querySelector('.favourite-panel'),
      title: slide.querySelector('h3'), tab: slide.querySelector('.favourite-tab'),
    }));
    let selected = 0;
    function selectFavourite(index, focusTitle = false) {
      selected = (index + slides.length) % slides.length;
      slides.forEach(({ slide, panel, tab }, i) => {
        const active = i === selected;
        slide.toggleAttribute('data-active', active);
        panel.inert = !active;
        tab.disabled = active;
      });
      currentNumber.textContent = number(selected);
      if (focusTitle) slides[selected].title.focus({ preventScroll: true });
    }
    slides.forEach(({ tab }, index) => tab.addEventListener('click', () => selectFavourite(index, true)));
    controls.querySelectorAll('[data-favourite-step]').forEach(button => {
      button.addEventListener('click', () => selectFavourite(selected + Number(button.dataset.favouriteStep)));
    });
    track.addEventListener('keydown', event => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!step) return;
      event.preventDefault();
      selectFavourite(selected + step, true);
    });
    total.textContent = '/ ' + number(slides.length - 1);
    controls.hidden = slides.length < 2;
    selectFavourite(0);
    decorateLinks(best);
    best.hidden = false;
  }
  const bundles = document.querySelector('[data-bundles]');
  if (bundles) {
    bundles.innerHTML = pro.bundles.map(bundle => `<article class="editorial-card bundle-card">
      <div class="editorial-photo"><img src="images/${escape(bundle.photo)}" alt="" loading="lazy"></div>
      <div class="editorial-copy"><h3>${escape(t(...bundle.name))}</h3><p>${escape(t(...bundle.detail))}</p><span class="allergy-tag">${tr('Dị ứng')}: ${escape(t(...bundle.allergens))}</span>
      <div class="product-end"><strong>${money(bundle.price)}</strong><button class="button button-outline" type="button" data-add-item="${bundle.id}" aria-label="${tr('Thêm')} · ${escape(t(...bundle.name))}">＋ ${tr('Thêm')}</button></div></div>
    </article>`).join('');
  }

  const dishPage = document.querySelector('#dish-content');
  if (!dishPage) return;
  const item = itemById.get(params.get('id'));
  if (!item) {
    dishPage.innerHTML = `<div class="empty-state"><h1>${tr('Chưa tìm thấy món')}</h1><p>${tr('Hãy chọn một món từ thực đơn.')}</p><a class="button button-wine" href="thuc-don.html">${tr('Về thực đơn')}</a></div>`;
    decorateLinks(dishPage);
    return;
  }
  const group = categoryById.get(item.group);
  const back = document.querySelector('#dish-back');
  back.href = (onPickup && item.pickup ? 'mang-ve.html' : 'thuc-don.html') + '?nhom=' + group.id;
  back.textContent = '← ' + tr(group.name);
  const related = items.filter(other => other.id !== item.id && other.group === item.group && (!onPickup || other.pickup)).slice(0, 3);
  const pair = itemById.get(pro.pairs[item.id]);
  const spiceLabel = { none: 'Không cay', mild: 'Cay nhẹ', medium: 'Cay vừa' };
  document.title = locale.food(item, 'name') + ' · ' + settings.name;
  const pageOrder = { formId: 'dish-order-form', fieldPrefix: 'dish-order', priceId: 'dish-order-price', cartLink: true };
  const information = `<div class="dish-detail-info">
    <dl class="dish-panel-facts dish-detail-facts">
      <div><dt>${tr('Thành phần')}</dt><dd>${escape(locale.food(item, 'ingredients'))}</dd></div>
      <div><dt>${tr('Dị ứng')}</dt><dd>${allergens(item)}</dd></div>
      ${item.diet ? '<div><dt>' + tr('Chế độ ăn') + '</dt><dd>' + dietLabels[item.diet] + '</dd></div>' : ''}
      <div><dt>${tr('Vị cay')}</dt><dd>${tr(spiceLabel[pro.spice[item.id] || 'none'])}</dd></div>
    </dl>
    ${pro.featuredNutrition?.[item.id] ? nutritionPanel(item, 'dish-nutrition-title') : ''}
  </div>`;
  dishPage.innerHTML = `<article class="dish-detail-layout" aria-labelledby="dish-detail-title">
    <div class="dish-detail-hero${item.photo ? '' : ' dish-detail-hero-text'}">
      <header class="dish-detail-heading">
        <p class="dish-panel-category">${tr(group.name)}</p>
        <h1 id="dish-detail-title">${dishName(item)}</h1>
        <p class="dish-panel-description">${dishDetail(item)}</p>
      </header>
      ${item.photo ? `<div class="dish-detail-visual">${image(item, true, item.platePhoto || item.photo)}</div>` : ''}
      <div class="dish-detail-main">
        ${item.pickup ? `<section class="dish-panel-body dish-detail-order" aria-labelledby="dish-order-title">
          <h2 id="dish-order-title">${tr('Tuỳ chỉnh món')}</h2>
          ${modifierForm(item, pageOrder)}
          ${orderActions(item, pageOrder)}
        </section>` : `${orderActions(item, { ...pageOrder, priceLabel: t('Phục vụ tại bàn', 'Available for dine-in') })}
          ${information}`}
      </div>
    </div>
    ${item.pickup ? information : ''}
  </article>
  ${pair ? `<aside class="pairing dish-pairing">
    <a href="${detailHref(pair)}" aria-label="${dishName(pair)}">${image(pair)}</a>
    <div><p class="eyebrow">${tr('Gợi ý dùng kèm')}</p><a class="text-link" href="${detailHref(pair)}">${dishName(pair)} ↗</a></div>
    ${pair.pickup ? quick(pair, true) : ''}
  </aside>` : ''}
  ${related.length ? '<section class="related-section"><h2>' + tr('Món cùng nhóm') + '</h2><div class="product-grid">' + related.map(card).join('') + '</div></section>' : ''}`;
  bindDishOrder(dishPage, item, pageOrder);
  decorateLinks(document.querySelector('#dish-detail'));
})();
