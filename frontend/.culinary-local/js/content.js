(() => {
  const { settings, escape, clock, displayDate, reference, decorateLinks, t, tr } = window.Culinary;
  const content = window.restaurantContent;
  const page = document.body.dataset.page;
  const params = new URL(location.href).searchParams;

  function editorialCard({ photo, name, detail, size, href, link }) {
    return `<article class="editorial-card">
      ${href ? '<a class="editorial-photo" href="' + href + '" aria-label="' + escape(tr(name)) + '">' : '<div class="editorial-photo">'}
        <img src="images/${escape(photo)}" alt="" loading="lazy">
      ${href ? '</a>' : '</div>'}
      <div class="editorial-copy">
        <p class="eyebrow">${escape(tr(size))}</p><h3>${href ? '<a href="' + href + '">' + escape(tr(name)) + '</a>' : escape(tr(name))}</h3>
        <p>${escape(tr(detail))}</p>${href ? '<a class="text-link" href="' + href + '">' + escape(tr(link)) + ' ↗</a>' : ''}
      </div>
    </article>`;
  }

  if (page === 'khong-gian') {
    const rooms = document.querySelector('#rooms-grid');
    rooms.innerHTML = content.rooms.map(room => editorialCard({
      ...room, href: room.id === 'private' ? 'su-kien.html?loai=private#yeu-cau' : 'dat-ban.html' + (room.id === 'terrace' ? '?cho=san-vuon' : '?cho=sanh-chinh'),
      link: room.id === 'private' ? 'Xem tiệc riêng' : 'Đặt bàn',
    })).join('');
    decorateLinks(rooms);

    const gallery = document.querySelector('#gallery-grid');
    const filters = [...document.querySelectorAll('[data-gallery-filter]')];
    const dialog = document.querySelector('#gallery-dialog');
    const photo = document.querySelector('#gallery-image');
    const caption = document.querySelector('#gallery-caption');
    let visible = content.gallery;
    let index = 0;

    function renderGallery(selected) {
      visible = content.gallery.filter(item => selected === 'all' || item.type === selected);
      filters.forEach(filter => filter.setAttribute('aria-pressed', String(filter.dataset.galleryFilter === selected)));
      gallery.innerHTML = visible.map((item, i) => `<button class="gallery-tile" type="button" data-gallery-index="${i}" aria-label="Xem ảnh ${escape(tr(item.name))}"><img src="images/${escape(item.photo)}" alt="" loading="lazy"><span>${escape(tr(item.name))}</span></button>`).join('');
    }

    function showImage(position) {
      index = (position + visible.length) % visible.length;
      const item = visible[index];
      photo.src = 'images/' + item.photo;
      photo.alt = tr(item.name);
      caption.textContent = tr(item.name) + ' · ' + (index + 1) + '/' + visible.length;
    }

    renderGallery('all');
    filters.forEach(filter => filter.addEventListener('click', () => renderGallery(filter.dataset.galleryFilter)));
    gallery.addEventListener('click', event => {
      const button = event.target.closest('[data-gallery-index]');
      if (!button) return;
      showImage(Number(button.dataset.galleryIndex));
      dialog.showModal();
    });
    document.querySelector('#gallery-prev').addEventListener('click', () => showImage(index - 1));
    document.querySelector('#gallery-next').addEventListener('click', () => showImage(index + 1));
    dialog.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      showImage(index + (event.key === 'ArrowLeft' ? -1 : 1));
    });
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  }

  if (page === 'su-kien') {
    const cards = document.querySelector('#events-grid');
    const request = document.querySelector('#yeu-cau');
    const requestHeading = request.querySelector('h2');
    const form = document.querySelector('#event-form');
    const type = form.elements.namedItem('type');
    const date = form.elements.namedItem('date');
    const guests = form.elements.namedItem('guests');
    const capacity = form.querySelector('#event-capacity');
    const result = form.querySelector('.form-result');
    const venue = form.querySelector('[data-catering-address]');
    const venueInput = form.elements.namedItem('venue');
    cards.innerHTML = content.events.map(({ id, name, photo, size, detail }) => `
      <article class="event-card">
        <div class="event-card-photo"><img src="images/${escape(photo)}" alt="" loading="lazy" decoding="async"></div>
        <div class="event-card-copy">
          <div class="event-card-heading">
            <h3 id="event-format-${escape(id)}">${escape(tr(name))}</h3>
            <span class="event-card-capacity">${escape(tr(size))}</span>
          </div>
          <p>${escape(tr(detail))}</p>
          <a class="events-link" href="su-kien.html?loai=${encodeURIComponent(id)}#yeu-cau" data-event-format="${escape(id)}" aria-labelledby="event-choice-${escape(id)} event-format-${escape(id)}">
            <span id="event-choice-${escape(id)}">${escape(tr('Chọn hình thức này'))}</span> <span class="arrow" aria-hidden="true">↗</span>
          </a>
        </div>
      </article>`).join('');
    decorateLinks(cards);

    content.events.forEach(event => type.add(new Option(tr(event.name), event.id)));
    if (content.events.some(event => event.id === params.get('loai'))) type.value = params.get('loai');
    date.min = clock().day;
    window.Culinary.enhanceBookingSelects(form);

    function updateCapacity() {
      const event = content.events.find(item => item.id === type.value);
      const [min, max] = event.size.split(' ')[0].split('–');
      guests.min = min;
      guests.max = max;
      capacity.textContent = tr(event.size);
      venue.hidden = event.id !== 'catering';
      venueInput.required = !venue.hidden;
      venueInput.disabled = venue.hidden;
    }
    updateCapacity();
    type.addEventListener('change', updateCapacity);
    cards.addEventListener('click', event => {
      const link = event.target.closest('[data-event-format]');
      if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      type.value = link.dataset.eventFormat;
      type.dispatchEvent(new Event('change', { bubbles: true }));
      const address = new URL(location.href);
      address.searchParams.set('loai', type.value);
      address.hash = request.id;
      try { history.replaceState(history.state, '', address); } catch { /* The form still updates when local file URL edits are restricted. */ }
      requestHeading.focus({ preventScroll: true });
      request.scrollIntoView();
    });
    form.addEventListener('change', () => { result.textContent = ''; });
    form.addEventListener('submit', event => {
      event.preventDefault();
      date.min = clock().day;
      if (!date.reportValidity()) return;
      const code = reference('CDS');
      result.textContent = t('Bản xem trước ' + code + ' · ' + guests.value + ' khách · ' + displayDate(date.value) + '. Thông tin chỉ hiển thị trong phiên này.', 'Preview ' + code + ' · ' + guests.value + ' guests · ' + displayDate(date.value) + '. Details are shown for this session only.');
      result.scrollIntoView({ block: 'nearest' });
      venueInput.value = '';
      form.elements.namedItem('name').value = '';
      form.elements.namedItem('email').value = '';
      form.elements.namedItem('note').value = '';
    });
  }

  if (page === 'nhat-ky') {
    const articles = [...content.articles].sort((a, b) => b.date.localeCompare(a.date));
    const filters = document.querySelector('#article-filters');
    const journal = document.querySelector('#journal-grid');
    const categories = [...new Set(articles.map(article => article.category))];
    filters.innerHTML = ['', ...categories].map(category =>
      `<button type="button" data-topic="${escape(category)}" aria-pressed="false">${escape(category || 'Tất cả')}</button>`
    ).join('');

    function renderArticles(topic) {
      filters.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.topic === topic)));
      const visible = articles.filter(article => !topic || article.category === topic);
      journal.toggleAttribute('data-featured', visible.length === 3);
      journal.innerHTML = visible.map(article => editorialCard({
        ...article, detail: article.summary, size: article.category + ' · ' + displayDate(article.date),
        href: 'bai-viet.html?id=' + encodeURIComponent(article.id), link: 'Đọc bài viết',
      })).join('');
      decorateLinks(journal);
    }
    filters.addEventListener('click', event => {
      const button = event.target.closest('[data-topic]');
      if (button) renderArticles(button.dataset.topic);
    });
    renderArticles('');
  }

  if (page === 'bai-viet') {
    const shell = document.querySelector('#article-page');
    const article = content.articles.find(item => item.id === params.get('id'));
    if (!article) {
      shell.innerHTML = '<div class="wrap section-space"><div class="empty-state"><h1>Chưa tìm thấy bài viết</h1><a class="button button-wine" href="nhat-ky.html">Về nhật ký</a></div></div>';
    } else {
      const related = content.articles.filter(item => item.id !== article.id);
      document.title = tr(article.name) + ' · ' + settings.name;
      shell.innerHTML = `<header class="article-heading wrap">
        <div class="article-heading-copy"><a class="text-link" href="nhat-ky.html">← Nhật ký</a>
        <p class="eyebrow">${escape(tr(article.category))} · <time datetime="${escape(article.date)}">${displayDate(article.date)}</time></p>
        <h1>${escape(tr(article.name))}</h1><p class="article-deck">${escape(tr(article.summary))}</p></div>
        <img src="images/${escape(article.photo)}" alt="" fetchpriority="high"></header>
        <div class="wrap section-space"><div class="article-prose prose">
        ${article.sections.map(([title, detail]) => '<section><h2>' + escape(tr(title)) + '</h2><p>' + escape(tr(detail)) + '</p></section>').join('')}</div>
        <section class="related-section article-related"><h2>Đọc tiếp</h2><div class="editorial-grid">${related.map(item => editorialCard({
          ...item, detail: item.summary, size: item.category, href: 'bai-viet.html?id=' + encodeURIComponent(item.id), link: 'Đọc bài viết',
        })).join('')}</div></section></div>`;
    }
    decorateLinks(shell);
  }

  const contact = document.querySelector('#contact-form');
  if (contact) {
    window.Culinary.enhanceBookingSelects(contact);
    const result = contact.querySelector('.form-result');
    contact.addEventListener('input', () => { result.textContent = ''; });
    contact.addEventListener('submit', event => {
      event.preventDefault();
      const { subject, message } = contact.elements;
      result.textContent = t('Lời nhắn xem trước · ' + subject.value, 'Message preview · ' + tr(subject.value)) + '\n' + message.value.trim();
    });
  }
})();
