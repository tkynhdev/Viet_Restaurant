(() => {
  const site = window.Culinary;
  const { settings, storage, clock, addDays, bindSchedule, displayDate, reference, t, escape } = site;
  const config = settings.reservation;
  const legacyRooms = new Map([['san-vuon', 'garden'], ['sanh-chinh', 'main']]);

  function reservationMarkup() {
    return `
    <div class="reservation-content">
      <section aria-labelledby="reservation-dialog-heading">
        <h2 id="reservation-dialog-heading" class="reservation-title" tabindex="-1" autofocus>Thông tin đặt bàn</h2>
        <p class="reservation-intro">Mã đặt bàn được lưu trên thiết bị này.</p>
        <form class="reservation-form" id="booking-form">
          <div class="reservation-field">
            <label for="booking-date">Ngày đến</label>
            <span class="quick-control">
              <span class="quick-icon quick-calendar" aria-hidden="true"></span>
              <input id="booking-date" type="date" name="date" required>
            </span>
          </div>
          <div class="reservation-field">
            <label for="booking-time">Giờ đến</label>
            <span class="quick-control">
              <span class="quick-icon quick-clock" aria-hidden="true"></span>
              <select id="booking-time" name="time" required></select>
            </span>
          </div>
          <div class="reservation-field">
            <label for="booking-guests">Số khách</label>
            <span class="quick-control">
              <span class="quick-icon quick-guests" aria-hidden="true"></span>
              <select id="booking-guests" name="guests" required></select>
            </span>
          </div>
          <div class="reservation-field">
            <label for="booking-room">Khu vực</label>
            <span class="quick-control">
              <span class="quick-icon quick-place" aria-hidden="true"></span>
              <select id="booking-room" name="room" required></select>
            </span>
          </div>
          <div class="reservation-field">
            <label for="booking-name">Họ và tên</label>
            <input id="booking-name" name="name" autocomplete="name" maxlength="100" required>
          </div>
          <div class="reservation-field">
            <label for="booking-phone">Số điện thoại</label>
            <input id="booking-phone" name="phone" type="tel" autocomplete="tel" maxlength="25" required>
          </div>
          <div class="reservation-field reservation-note">
            <label for="booking-note">Ghi chú</label>
            <textarea id="booking-note" name="note" rows="2" maxlength="500" placeholder="Dịp đặc biệt hoặc yêu cầu chỗ ngồi"></textarea>
          </div>
          <button class="button button-wine reservation-submit" type="submit">Lưu đặt bàn <span class="arrow" aria-hidden="true">↗</span></button>
        </form>
        <p id="booking-result" class="form-result" role="status"></p>
        <p class="waitlist-link">Không thấy khung giờ phù hợp? <button class="text-link" type="button" data-open-signup="waitlist">Xem danh sách chờ</button></p>
      </section>
      <section class="reservation-lookup" id="tra-cuu" aria-labelledby="reservation-lookup-heading">
        <h2 id="reservation-lookup-heading">Tra cứu đặt bàn</h2>
        <form class="reservation-lookup-form" id="booking-lookup">
          <div class="reservation-field">
            <label for="booking-reference">Mã đặt bàn</label>
            <input id="booking-reference" name="reference" maxlength="16" placeholder="${escape(config.demoReference)}" required>
          </div>
          <button class="button button-outline" type="submit">Tra cứu</button>
        </form>
        <p class="reservation-lookup-note">Dùng mã <strong>${escape(config.demoReference)}</strong> để xem một lịch mẫu.</p>
        <p class="form-result" id="lookup-result" role="status"></p>
        <button class="button button-outline" id="cancel-booking" type="button" hidden>Hủy đặt bàn</button>
      </section>
    </div>
    <aside class="reservation-visit" aria-labelledby="reservation-visit-heading">
      <img src="images/restaurant/reservation.webp" width="1000" height="1500" alt="" decoding="async">
      <div class="reservation-visit-info">
        <h2 id="reservation-visit-heading">Thông tin ghé thăm</h2>
        <p class="reservation-branch"><span data-active-branch></span> · <span data-branch-hours></span></p>
        <p data-branch-address></p>
        <p>Đi cùng nhóm trên 8 khách? Xem các phương án tổ chức tiệc riêng.</p>
        <a class="text-link" href="su-kien.html">Xem tiệc &amp; sự kiện <span class="arrow" aria-hidden="true">↗</span></a>
      </div>
    </aside>
    `;
  }

  function bindReservation(layout, params) {
    const form = layout.querySelector('#booking-form');
    const lookup = layout.querySelector('#booking-lookup');
    const result = layout.querySelector('#booking-result');
    const lookupResult = layout.querySelector('#lookup-result');
    const cancel = layout.querySelector('#cancel-booking');
    const referenceInput = lookup.elements.namedItem('reference');
    const roomSelect = form.elements.namedItem('room');
    const guestSelect = form.elements.namedItem('guests');
    const date = form.elements.namedItem('date');
    const time = form.elements.namedItem('time');
    let records = storage.get('reservations', {});
    let selectedRef = null;

    if (!Object.hasOwn(records, config.demoReference)) {
      records[config.demoReference] = {
        date: addDays(clock().day, 1), time: '19:00', guests: '2', room: 'main', branch: 'thao-dien', cancelled: false,
      };
    }

    const schedule = bindSchedule(form, { ...config, getSlots: () => site.branchSlots(90) }, {
      date: params.get('date'), time: params.get('time'),
    });
    for (let count = config.minGuests; count <= config.maxGuests; count++) {
      guestSelect.add(new Option(count + t(' khách', ' guests'), count));
    }

    function renderRooms(preferred = roomSelect.value) {
      roomSelect.replaceChildren(...site.roomsOptions());
      if ([...roomSelect.options].some(option => option.value === preferred)) roomSelect.value = preferred;
    }

    function setGuests(preferred) {
      if ([...guestSelect.options].some(option => option.value === preferred)) guestSelect.value = preferred;
    }

    function prefill(values) {
      if (values.has('date') || values.has('time')) {
        schedule.setPrefills({ date: values.get('date') || date.value, time: values.get('time') || time.value });
      }
      if (values.has('room') || values.has('cho')) {
        renderRooms(values.get('room') || legacyRooms.get(values.get('cho')));
      }
      if (values.has('guests')) {
        setGuests(values.get('guests'));
        guestSelect.dispatchEvent(new Event('change'));
      }
    }

    setGuests('2');
    setGuests(params.get('guests'));
    renderRooms(params.get('room') || legacyRooms.get(params.get('cho')));
    document.addEventListener('branchchange', () => renderRooms());
    site.renderBranchDetails(layout);
    site.decorateLinks(layout);
    site.enhanceBookingSelects(form);

    function summary(record) {
      const place = site.branchById(record.branch) || site.pro.branches[0];
      const room = place.rooms.find(([id, vi]) => id === record.room || vi === record.room);
      return record.guests + t(' khách', ' guests') + ' · ' + displayDate(record.date) + ', ' + record.time +
        ' · ' + site.branchName(place) + ' · ' + (room ? t(room[1], room[2]) : site.tr(record.room));
    }

    function currentRecords() {
      records = { ...records, ...storage.get('reservations', {}) };
      return records;
    }

    function displayBooking(code) {
      const record = Object.hasOwn(currentRecords(), code) ? records[code] : null;
      lookupResult.textContent = record
        ? code + ' · ' + (record.cancelled ? t('Đã hủy', 'Cancelled') : t('Đã lưu', 'Saved')) + ' · ' + summary(record)
        : t('Chưa tìm thấy mã đặt bàn trong trình duyệt này.', 'This reservation reference was not found in this browser.');
      cancel.hidden = !record || record.cancelled;
      selectedRef = record ? code : null;
    }

    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!schedule.valid()) return;
      const data = new FormData(form);
      let code;
      do { code = reference('CD'); } while (Object.hasOwn(currentRecords(), code));
      const record = { date: data.get('date'), time: data.get('time'), guests: data.get('guests'), room: data.get('room'), branch: site.branch().id, cancelled: false };
      records[code] = record;
      storage.set('reservations', records);
      result.textContent = t('Đã lưu đặt bàn ', 'Reservation saved ') + code + ' · ' + summary(record) + '.';
      referenceInput.value = code;
      displayBooking(code);
      ['name', 'phone', 'note'].forEach(name => { form.elements.namedItem(name).value = ''; });
    });

    lookup.addEventListener('submit', event => {
      event.preventDefault();
      displayBooking(referenceInput.value.trim().toUpperCase());
    });
    referenceInput.addEventListener('input', () => {
      selectedRef = null;
      lookupResult.textContent = '';
      cancel.hidden = true;
    });
    cancel.addEventListener('click', () => {
      if (!selectedRef) return;
      const record = currentRecords()[selectedRef];
      if (!record || record.cancelled) return;
      records[selectedRef] = { ...record, cancelled: true };
      storage.set('reservations', records);
      displayBooking(selectedRef);
      if (result.textContent.includes(selectedRef)) result.textContent = t('Đã hủy đặt bàn ', 'Reservation cancelled ') + selectedRef + '.';
      referenceInput.focus();
    });

    return { prefill, referenceInput };
  }

  let dialog;
  let booking;
  let opening = false;
  site.openReservation = async (params = new URLSearchParams(), showLookup = false) => {
    if (opening || dialog?.open) return;
    opening = true;
    try {
      await site.closeNavigation();
      const requestedBranch = params.get('cn');
      if (requestedBranch) site.setBranch(requestedBranch);
      if (!dialog) {
        dialog = site.mountDialog('reservation-dialog', 'panel reservation-dialog', `
          ${site.closeDialogForm('reservation-close')}
          <div class="reservation-dialog-body">
            <div class="reservation-layout">${reservationMarkup()}</div>
          </div>`);
        booking = bindReservation(dialog.querySelector('.reservation-layout'), params);
      } else {
        booking.prefill(params);
      }
      dialog.querySelector('.reservation-dialog-body').scrollTop = 0;
      dialog.showModal();
      if (showLookup) booking.referenceInput.focus();
    } finally {
      opening = false;
    }
  };

  const bookingPage = new URL('dat-ban.html', location.href);
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    const target = new URL(link.href);
    if (target.protocol !== bookingPage.protocol || target.origin !== bookingPage.origin || target.pathname !== bookingPage.pathname) return;
    event.preventDefault();
    site.openReservation(target.searchParams, target.hash === '#tra-cuu');
  });

  const incoming = new URLSearchParams(location.search);
  const bookingMode = incoming.get('booking');
  if (bookingMode === '1' || bookingMode === 'lookup') site.openReservation(incoming, bookingMode === 'lookup');
})();
