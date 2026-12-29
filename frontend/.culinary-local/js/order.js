(() => {
  const site = window.Culinary;
  const { pro, model, settings, escape, money, getCart, setCart, displayDate, decorateLinks, bindSchedule, storage, t, tr } = site;
  const orderStages = record => [
    'Đã nhận đơn', 'Đang chuẩn bị', record.fulfilment === 'delivery' ? 'Đang giao' : 'Chờ nhận tại quầy', 'Hoàn tất',
  ];
  const orders = () => storage.get('orders', {});
  function save(record) {
    const records = { ...orders(), [record.code]: record };
    storage.set('orders', Object.fromEntries(Object.entries(records).slice(-30)));
  }

  const tracking = document.querySelector('#tracking-form');
  if (tracking) {
    const status = document.querySelector('#tracking-status');
    const message = document.querySelector('#tracking-message');
    const reference = tracking.elements.namedItem('reference');

    function lookup(code) {
      const records = orders();
      if (Object.hasOwn(records, code)) return records[code];
      if (code === pro.demoOrder) return { code, fulfilment: 'delivery', stage: 0, total: 415000, branch: pro.branches[0].id };
      return null;
    }

    function render(code) {
      const record = lookup(code);
      if (!record) {
        message.textContent = t('Chưa tìm thấy mã đơn trong trình duyệt này.', 'This order reference was not found in this browser.');
        status.hidden = true;
        return;
      }
      message.textContent = '';
      status.hidden = false;
      const stages = orderStages(record);
      const place = site.branchById(record.branch);
      status.innerHTML = `<p class="eyebrow">${tr(record.code === pro.demoOrder ? 'Đơn mẫu' : 'Đơn lưu trên thiết bị')}</p><h2>${escape(record.code)}</h2>
        <dl class="tracking-facts">
          <div><dt>${tr('Chi nhánh')}</dt><dd>${escape(site.branchName(place))}</dd></div>
          <div><dt>${tr('Hình thức nhận')}</dt><dd>${tr(record.fulfilment === 'delivery' ? 'Giao tận nơi' : 'Nhận tại quầy')}</dd></div>
          <div><dt>${tr('Tổng thanh toán')}</dt><dd>${money(record.total)}</dd></div>
        </dl>
        <div class="progress-bar" role="progressbar" aria-label="${tr('Tiến độ đơn hàng')}" aria-valuemin="0" aria-valuemax="3" aria-valuenow="${record.stage}" aria-valuetext="${tr(stages[record.stage])}">
        <span style="--progress:${(record.stage + 1) * 25}%"></span></div>
        <ol class="order-steps">${stages.map((stage, index) =>
          `<li ${index === record.stage ? 'aria-current="step"' : ''} class="${index <= record.stage ? 'stage-active' : ''}">${tr(stage)}</li>`
        ).join('')}</ol>
        <div class="inline-actions">${record.stage < 3 ? '<button class="button button-wine" type="button" data-step="advance">' + tr('Mô phỏng bước tiếp theo') + '</button>' : ''}
        ${record.code === pro.demoOrder ? '<button class="button button-outline" type="button" data-step="reset">' + tr('Bắt đầu lại đơn mẫu') + '</button>' : ''}</div>`;
    }

    tracking.addEventListener('submit', event => {
      event.preventDefault();
      render(reference.value.trim().toUpperCase());
    });
    document.querySelector('[data-tracking-example]')?.addEventListener('click', () => {
      reference.value = pro.demoOrder;
      tracking.requestSubmit();
    });
    status.addEventListener('click', event => {
      const button = event.target.closest('[data-step]');
      if (!button) return;
      const code = reference.value.trim().toUpperCase();
      const record = lookup(code);
      if (!record) return;
      record.stage = button.dataset.step === 'reset' ? 0 : Math.min(3, record.stage + 1);
      save(record);
      render(code);
      (status.querySelector('button') || reference).focus();
    });
    const code = new URL(location.href).searchParams.get('ma');
    if (code && /^[a-z0-9-]{3,24}$/i.test(code)) {
      reference.value = code;
      render(code.toUpperCase());
    }
    return;
  }

  const page = document.querySelector('#cart-page');
  const layout = document.querySelector('#cart-layout');
  const empty = document.querySelector('#cart-empty');
  const list = document.querySelector('#cart-items');
  const form = document.querySelector('#checkout-form');
  const checkout = document.querySelector('#cart-checkout');
  const checkoutHeading = document.querySelector('#checkout-title');
  const itemsHeading = document.querySelector('#cart-items-title');
  const cartCount = document.querySelector('#cart-count');
  const suggestionInfo = document.querySelector('#cart-suggestion');
  const continueButton = document.querySelector('#cart-continue');
  const continueLabel = document.querySelector('#cart-continue-label');
  const summaryMode = document.querySelector('#cart-summary-mode');
  const receipt = document.querySelector('#order-result');
  const voucherForm = document.querySelector('#voucher-form');
  const voucherInput = voucherForm.elements.namedItem('voucher');
  const delivery = document.querySelector('#delivery-fields');
  const fulfilment = form.elements.namedItem('fulfilment');
  const zone = form.elements.namedItem('zone');
  const address = form.elements.namedItem('address');
  const schedule = bindSchedule(form, { ...settings.pickup, getSlots: () => site.branchSlots(90) });
  const incomingVoucher = new URL(location.href).searchParams.get('voucher');
  const cartUsed = storage.get('cart-used', false) || getCart().length > 0;
  let suggestion = cartUsed ? null : model.normalize(['burrata', 'ribeye', 'spritz'].map(id => ({ key: 'suggested-' + id, id, qty: 1 })));
  let checkoutOpen = false;
  if (cartUsed) storage.set('cart-used', true);
  const displayedLines = () => suggestion ?? getCart();
  let voucher = incomingVoucher === pro.voucher.code ? incomingVoucher : storage.get('voucher', '');
  voucherInput.value = voucher;
  if (incomingVoucher === pro.voucher.code) storage.set('voucher', incomingVoucher);
  document.querySelector('#shipping-threshold').textContent = t(
    'Miễn phí giao từ ' + money(pro.freeShippingAt) + ' tiền món, tính trước voucher.',
    'Free delivery from ' + money(pro.freeShippingAt) + ' before discounts.'
  );

  function renderZones() {
    const selected = zone.value;
    zone.replaceChildren(...site.branch().zones.map(item => new Option(t(...item.label) + ' · ' + money(item.fee), item.id)));
    if ([...zone.options].some(option => option.value === selected)) zone.value = selected;
  }

  function quote() {
    const subtotal = model.total(displayedLines());
    const discount = model.discount(subtotal, voucher);
    const deliveryFee = fulfilment.value === 'delivery' && subtotal < pro.freeShippingAt
      ? site.branch().zones.find(item => item.id === zone.value)?.fee || 0 : 0;
    return { subtotal, discount, shipping: deliveryFee, total: subtotal - discount + deliveryFee };
  }

  function renderTotals() {
    const { subtotal, shipping, discount, total } = quote();
    summaryMode.textContent = site.branchName(site.branch()) + ' · ' + tr(fulfilment.value === 'delivery' ? 'Giao tận nơi' : 'Nhận tại quầy');
    document.querySelector('#cart-total').textContent = money(subtotal);
    document.querySelector('#shipping-total').textContent = money(shipping);
    document.querySelector('#discount-total').textContent = discount ? '−' + money(discount) : money(0);
    document.querySelector('#grand-total').textContent = money(total);
    if (voucher) document.querySelector('#voucher-result').textContent = discount
      ? t('Đã áp dụng ' + voucher + '.', 'Applied ' + voucher + '.')
      : t('Voucher áp dụng cho đơn từ ' + money(pro.voucher.minimum) + '.', 'Voucher requires a subtotal of ' + money(pro.voucher.minimum) + '.');
  }

  function row(line) {
    const item = model.food(line.id);
    const title = escape(site.foodName(item));
    const href = model.bundleById.has(item.id) ? '' : `mon-an.html?id=${encodeURIComponent(item.id)}&amp;tu=mang-ve`;
    const photo = item.platePhoto || item.photo;
    const options = [...(line.size === 'regular' ? [] : [t(...pro.modifiers.size[line.size].label)]),
      ...line.extras.map(key => t(...pro.modifiers.extras[key].label))];
    return `<article class="cart-row" data-cart-row="${line.key}">
      <div class="cart-item-image${photo?.startsWith('plates/') ? ' cart-item-plate' : ''}">
        ${photo ? `<img src="images/${escape(photo)}" alt="" loading="lazy">` : ''}
      </div>
      <div class="cart-copy">
        <h3>${href ? `<a href="${href}">${title}</a>` : title}</h3>
        <p>${money(model.price(line))} <span>${t('/ phần', 'per item')}</span></p>
        ${options.length ? `<p>${escape(options.join(' · '))}</p>` : ''}
        ${line.note ? '<p class="cart-note">' + escape(line.note) + '</p>' : ''}
      </div>
      <div class="cart-row-controls">
        <div class="cart-quantity" role="group" aria-label="${tr('Số lượng')} · ${title}">
          <button type="button" data-delta="-1" data-key="${line.key}" aria-label="${t('Giảm', 'Decrease')} · ${title}">−</button>
          <span>${line.qty}</span>
          <button type="button" data-delta="1" data-key="${line.key}" aria-label="${t('Tăng', 'Increase')} · ${title}" ${line.qty === settings.maxQuantity ? 'disabled' : ''}>+</button>
        </div>
        <button class="cart-remove" type="button" data-delta="0" data-key="${line.key}" aria-label="${tr('Bỏ món')} · ${title}" title="${tr('Bỏ món')}"></button>
      </div>
      <strong class="cart-line-total">${money(model.price(line) * line.qty)}</strong>
    </article>`;
  }

  function renderCheckout() {
    checkout.hidden = !checkoutOpen;
    continueButton.setAttribute('aria-expanded', String(checkoutOpen));
    continueLabel.textContent = tr(suggestion ? 'Dùng giỏ này' : checkoutOpen ? 'Xem thông tin nhận món' : 'Tiếp tục đặt món');
  }

  function render() {
    const lines = displayedLines();
    const count = lines.reduce((total, line) => total + line.qty, 0);
    layout.hidden = lines.length === 0;
    empty.hidden = !receipt.hidden || lines.length > 0;
    if (!lines.length) checkoutOpen = false;
    renderCheckout();
    suggestionInfo.hidden = !suggestion;
    itemsHeading.textContent = tr(suggestion ? 'Giỏ gợi ý' : 'Món đã chọn');
    cartCount.textContent = t(count + ' phần', count + (count === 1 ? ' item' : ' items'));
    list.innerHTML = lines.map(row).join('');
    renderTotals();
    decorateLinks(page);
  }

  function mode() {
    const shipping = fulfilment.value === 'delivery';
    delivery.hidden = !shipping;
    [zone, address].forEach(input => { input.required = shipping; input.disabled = !shipping; });
    renderTotals();
  }

  list.addEventListener('click', event => {
    const trigger = event.target.closest('[data-delta]');
    if (!trigger) return;
    const key = trigger.dataset.key;
    const delta = Number(trigger.dataset.delta);
    const lines = displayedLines();
    const line = lines.find(item => item.key === key);
    if (!line) return;
    receipt.hidden = true;
    const next = delta === 0 || line.qty + delta < 1
      ? lines.filter(item => item.key !== key)
      : lines.map(item => item.key === key ? { ...item, qty: item.qty + delta } : item);
    if (suggestion) {
      suggestion = next.length ? next : null;
      if (!suggestion) storage.set('cart-used', true);
      render();
    } else {
      setCart(next);
    }
    const rowElement = list.querySelector('[data-cart-row="' + key + '"]');
    (rowElement?.querySelector('[data-delta="' + delta + '"]:not(:disabled)') ||
      rowElement?.querySelector('[data-delta="-1"]') || list.querySelector('button') || empty.querySelector('a'))?.focus();
  });

  continueButton.addEventListener('click', () => {
    checkoutOpen = true;
    if (suggestion) {
      const selected = suggestion;
      suggestion = null;
      setCart(selected);
    } else {
      renderCheckout();
    }
    checkoutHeading.focus();
  });

  voucherForm.addEventListener('submit', event => {
    event.preventDefault();
    const requested = voucherInput.value.trim().toUpperCase();
    voucher = requested === pro.voucher.code ? requested : '';
    storage.set('voucher', voucher);
    const feedback = document.querySelector('#voucher-result');
    feedback.textContent = requested && !voucher ? t('Mã voucher không hợp lệ.', 'This voucher code is invalid.') : '';
    renderTotals();
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    const lines = getCart();
    if (!checkoutOpen || !lines.length || !schedule.valid()) return;
    const data = new FormData(form);
    const code = site.reference('CDM');
    const totals = quote();
    const method = data.get('payment');
    const service = data.get('fulfilment');
    save({ code, fulfilment: service, stage: 0, total: totals.total, branch: site.branch().id });
    const slot = escape(data.get('time')) + ' · ' + displayDate(data.get('date'));
    const heading = t('Đã tạo đơn ' + code, 'Order created · ' + code);
    receipt.innerHTML = `<h2>${heading}</h2>
      <p>${tr('Đơn hàng được lưu trên thiết bị này.')}</p>
      <p>${tr(service === 'delivery' ? 'Giao tận nơi' : 'Nhận tại quầy')} · ${slot} · ${escape(site.branchName(site.branch()))}</p>
      <p>${tr(method === 'online' ? 'Thanh toán trực tuyến (mô phỏng)' : 'Thanh toán khi nhận')}</p>
      <ul class="receipt-list">${lines.map(line => '<li><span>' + line.qty + ' × ' + escape(site.foodName(model.food(line.id))) + '</span><strong>' + money(model.price(line) * line.qty) + '</strong></li>').join('')}</ul>
      <div class="order-total"><strong>${tr('Tổng thanh toán')}</strong><strong>${money(totals.total)}</strong></div>
      <div class="inline-actions"><a class="button button-wine" href="theo-doi-don.html?ma=${code}">${tr('Theo dõi đơn')} ↗</a><a class="text-link" href="mang-ve.html">${tr('Quay lại thực đơn ↗')}</a></div>`;
    receipt.hidden = false;
    ['name', 'phone', 'note', 'address'].forEach(name => { form.elements.namedItem(name).value = ''; });
    setCart([]);
    receipt.focus();
  });

  fulfilment.addEventListener('change', mode);
  zone.addEventListener('change', renderTotals);
  document.addEventListener('branchchange', () => { renderZones(); renderTotals(); });
  document.addEventListener('cartchange', () => {
    if (getCart().length) {
      suggestion = null;
      storage.set('cart-used', true);
    }
    render();
  });
  renderZones();
  mode();
  site.enhanceBookingSelects(form);
  render();
})();
