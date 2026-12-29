(() => {
  const site = window.Culinary;
  const { pro, storage, escape, t, tr, money, branch, toast } = site;
  const copy = {
    'home-happy': ['Ghé từ 17:00 đến 18:30 để thử spritz bưởi hương thảo tại bàn.', 'Join us between 17:00 and 18:30 for a grapefruit and rosemary spritz.'],
    'home-gift': ['Chọn mệnh giá và thêm lời chúc cho một bữa tối đáng nhớ.', 'Choose an amount and add a message for a memorable evening.'],
    'policy-terms': ['Culinary Delights là một mẫu website nhà hàng. Thực đơn, giá, giờ phục vụ, thông tin liên hệ và đánh giá trên trang là dữ liệu minh họa.', 'Culinary Delights is a restaurant website template. Menu items, prices, opening hours, contact details and reviews are illustrative.'],
    'policy-data': ['Giỏ hàng, chi nhánh, ngôn ngữ, tuỳ chọn bản đồ, mã đặt bàn và trạng thái đơn thử được giữ ở trình duyệt. Biểu mẫu không gửi thông tin cá nhân ra ngoài. Ghi chú tuỳ chỉnh món lưu trong giỏ cục bộ, có thể xóa bằng cách bỏ dòng món.', 'Cart, location, language, map preferences and demo booking or order records stay in your browser. Forms do not send personal details externally. Item notes stay with the local cart and can be removed with that item.'],
    'policy-map': ['Khi cho phép và bấm Hiện bản đồ, trang tải bản đồ từ OpenStreetMap. Có thể tắt nội dung nhúng tại đây.', 'If you allow external maps and select Show map, the page loads OpenStreetMap. Change the embed preference here.'],
    'policy-booking': ['Đặt bàn chỉ tạo mã demo. Bạn có thể tra cứu và hủy bằng mã trên chính trình duyệt đã tạo lịch.', 'Reservations generate demo references. Look up or cancel using the reference in the same browser.'],
    'policy-payment': ['Phí giao, voucher và thanh toán là số liệu mô phỏng. Luồng thử không thu thập thông tin thẻ hoặc chuyển tiền.', 'Delivery fees, vouchers and payment are simulated. This demo does not collect card details or transfer funds.'],
  };
  document.querySelectorAll('[data-copy]').forEach(element => { element.textContent = t(...copy[element.dataset.copy]); });

  const branchOverview = document.querySelector('#location-overview');
  if (branchOverview) {
    branchOverview.innerHTML = pro.branches.map(place => `<a class="location-option" href="chi-nhanh.html?cn=${encodeURIComponent(place.id)}#thong-tin-chi-nhanh" data-branch-link="${escape(place.id)}">
      <img src="images/${escape(place.photo)}" alt="" width="600" height="600">
      <div><strong>${escape(site.branchName(place))}</strong><span>${escape(t(...place.address))}</span></div>
      <span aria-hidden="true">↗</span>
    </a>`).join('');
    function markBranch() {
      branchOverview.querySelectorAll('[data-branch-link]').forEach(link => {
        if (link.dataset.branchLink === branch().id) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      });
    }
    branchOverview.addEventListener('click', event => {
      const link = event.target.closest('[data-branch-link]');
      if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      site.setBranch(link.dataset.branchLink);
      const details = document.querySelector('#thong-tin-chi-nhanh');
      details.focus({ preventScroll: true });
      details.scrollIntoView();
    });
    document.addEventListener('branchchange', markBranch);
    markBranch();
    site.decorateLinks(branchOverview);
  }

  document.querySelectorAll('[data-location-map]').forEach(block => {
    const call = block.querySelector('[data-call-link]');
    const directions = block.querySelector('[data-directions]');
    const preview = block.querySelector('[data-map-photo]');
    const trigger = block.querySelector('[data-load-map]');
    const host = block.querySelector('.map-host');
    const prompt = block.querySelector('.map-prompt');
    const status = block.querySelector('[data-map-status]');
    let active = false;
    let requested = false;

    function render() {
      const place = branch();
      const [lon, lat] = place.point;
      if (call) {
        call.href = 'tel:' + place.phone;
        call.setAttribute('aria-label', tr('Gọi nhanh') + ' · ' + tr('Số gọi mẫu') + ' ' + place.displayPhone);
      }
      block.querySelector('[data-branch-phone]').textContent = place.displayPhone;
      preview.src = 'images/' + place.photo;
      directions.href = 'https://www.openstreetmap.org/?mlat=' + lat + '&mlon=' + lon + '#map=16/' + lat + '/' + lon;
      host.querySelector('iframe')?.remove();
      prompt.hidden = active && storage.get('external-map', false);
      preview.hidden = prompt.hidden;
      if (prompt.hidden) {
        const url = new URL('https://www.openstreetmap.org/export/embed.html');
        url.searchParams.set('bbox', [lon - .012, lat - .009, lon + .012, lat + .009].join(','));
        url.searchParams.set('layer', 'mapnik');
        url.searchParams.set('marker', lat + ',' + lon);
        const frame = document.createElement('iframe');
        frame.src = url.href;
        frame.title = t('Bản đồ khu vực mẫu', 'Map of the demo location');
        frame.referrerPolicy = 'no-referrer';
        host.append(frame);
      }
    }

    trigger.addEventListener('click', () => {
      if (storage.get('external-map', false)) {
        active = true;
        status.textContent = '';
        render();
      } else {
        requested = true;
        status.textContent = tr('Bản đồ đang tắt theo tuỳ chọn cookie.');
        document.querySelector('[data-open-cookie]').click();
      }
    });
    document.addEventListener('map-preference', () => {
      const allowed = storage.get('external-map', false);
      active = allowed && (requested || active);
      requested = false;
      status.textContent = '';
      render();
    });
    document.addEventListener('branchchange', render);
    render();
  });

  const happy = document.querySelector('#happy-detail');
  if (happy) {
    const { from, to, price, drink } = pro.happyHour;
    const title = site.foodName(site.itemById.get(drink));
    document.querySelector('#happy-time').textContent = from + '–' + to;
    happy.textContent = `${title} · ${money(price)} · ${t('Dùng tại bàn', 'Dine-in only')}`;
    const { code, percentage, minimum, cap } = pro.voucher;
    document.querySelector('#offer-code').textContent = code;
    document.querySelector('#voucher-detail').textContent = t(
      `Giảm ${percentage}% cho đơn từ ${money(minimum)}, tối đa ${money(cap)}.`,
      `Save ${percentage}% on orders from ${money(minimum)}, up to ${money(cap)}.`
    );
    const use = document.querySelector('a[href*="voucher="]');
    const url = new URL(use.href);
    url.searchParams.set('voucher', code);
    use.href = url.href;
    document.querySelector('[data-copy-voucher]').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(code); toast(tr('Đã sao chép mã.')); }
      catch { toast(tr('Mã voucher') + ' · ' + code); }
    });
  }

  const gift = document.querySelector('#gift-form');
  if (gift) {
    const amount = gift.elements.namedItem('amount');
    const theme = gift.elements.namedItem('theme');
    const card = document.querySelector('#gift-card');
    const code = document.querySelector('#gift-code');
    const print = document.querySelector('#gift-print');
    amount.replaceChildren(...pro.giftValues.map(value => new Option(money(value), value)));
    theme.replaceChildren(...pro.giftThemes.map(([value, vi, en]) => new Option(t(vi, en), value)));
    site.enhanceBookingSelects(gift);

    function preview() {
      card.dataset.theme = theme.value;
      document.querySelector('#gift-amount').textContent = money(Number(amount.value));
      const recipient = gift.elements.namedItem('recipient').value.trim();
      document.querySelector('#gift-recipient').textContent = recipient ? tr('Dành tặng') + ' ' + recipient : '';
      document.querySelector('#gift-message').textContent = gift.elements.namedItem('message').value;
    }
    gift.addEventListener('input', () => {
      gift.elements.namedItem('recipient').setCustomValidity('');
      code.textContent = '';
      print.hidden = true;
      preview();
    });
    gift.addEventListener('submit', event => {
      event.preventDefault();
      const recipient = gift.elements.namedItem('recipient');
      if (!recipient.value.trim()) {
        recipient.setCustomValidity(t('Nhập tên người nhận.', 'Enter a recipient name.'));
        recipient.reportValidity();
        return;
      }
      preview();
      code.textContent = tr('Mã xem trước') + ' · ' + site.reference('CDG');
      print.hidden = false;
      card.scrollIntoView({ block: 'nearest' });
    });
    print.addEventListener('click', () => window.print());
    preview();
  }

  const reviewSection = document.querySelector('#danh-gia');
  if (reviewSection && pro.reviewDemo?.length) {
    const reviews = pro.reviewDemo;
    const locale = t('vi-VN', 'en-GB');
    const formatCount = new Intl.NumberFormat(locale);
    const formatScore = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const total = reviews.reduce((sum, review) => sum + review.count, 0);
    const summary = reviewSection.querySelector('[data-review-score]');
    summary.hidden = total === 0;
    if (total > 0) {
      const average = reviews.reduce((sum, review) => sum + Number(review.score) * review.count, 0) / total;
      summary.querySelector('[data-review-average]').textContent = formatScore.format(average);
      summary.querySelector('.review-stars').style.setProperty('--star-fill', average * 20 + '%');
    }
    reviewSection.querySelector('[data-review-count]').textContent = total
      ? t(`Từ ${formatCount.format(total)} lượt đánh giá mẫu`, `From ${formatCount.format(total)} sample reviews`)
      : t('Nhận xét mẫu', 'Sample reviews');

    const photos = reviews.map(review => 'images/' + escape(review.photo || 'restaurant/table.webp'));
    const background = reviewSection.querySelector('[data-review-background]');
    background.innerHTML = photos.map((photo, index) =>
      `<img src="${photo}" alt="" loading="lazy"${index === 0 ? ' data-active' : ''}>`).join('');
    const backgrounds = [...background.children];
    const stack = reviewSection.querySelector('[data-reviews]');
    stack.innerHTML = reviews.map((review, index) => `<figure class="review-card" aria-hidden="${index !== 0}">
      <img src="${photos[index]}" alt="" loading="lazy">
      <blockquote>“${escape(t(...review.quote))}”</blockquote>
      <figcaption>
        <strong>${escape(review.author)}</strong>
        <small>${escape(review.platform)} · ${formatScore.format(Number(review.score))}/5 · ${formatCount.format(review.count)} ${t('lượt đánh giá', 'reviews')}</small>
      </figcaption>
    </figure>`).join('');

    const cards = [...stack.children];
    const controls = reviewSection.querySelector('[data-review-controls]');
    const announcement = reviewSection.querySelector('.review-announcement');
    let selected = 0;
    let requested = 0;
    controls.hidden = cards.length < 2;
    controls.addEventListener('click', async event => {
      const button = event.target.closest('[data-review-step]');
      if (!button) return;
      const next = (requested + Number(button.dataset.reviewStep) + cards.length) % cards.length;
      requested = next;
      if (next === selected) return;
      const photo = backgrounds[next];
      if (!photo.complete) {
        photo.loading = 'eager';
        await photo.decode().catch(() => {});
      }
      if (requested !== next || selected === next) return;
      cards[selected].setAttribute('aria-hidden', 'true');
      backgrounds[selected].removeAttribute('data-active');
      selected = next;
      cards[selected].setAttribute('aria-hidden', 'false');
      photo.setAttribute('data-active', '');
      const review = reviews[selected];
      announcement.textContent = `${review.author} · ${review.platform}. ${t(...review.quote)}`;
    });
    reviewSection.hidden = false;
  }

  const social = document.querySelector('[data-instagram]');
  if (social) {
    social.innerHTML = pro.socialDemo.map(item => `<figure class="gallery-tile">
      <img src="images/${escape(item.photo)}" alt="" loading="lazy"><figcaption>${escape(t(...item.caption))}</figcaption>
    </figure>`).join('');
  }
})();
