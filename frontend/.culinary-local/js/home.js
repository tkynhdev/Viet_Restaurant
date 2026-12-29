(() => {
  const video = document.querySelector('.masthead-video');
  const toggle = document.querySelector('.masthead-video-toggle');
  if (!video || !toggle) return;

  const { t } = window.Culinary;
  const shape = video.parentElement;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  function syncToggle() {
    toggle.toggleAttribute('data-paused', video.paused);
    toggle.setAttribute('aria-label', video.paused
      ? t('Phát video nền', 'Play background video')
      : t('Tạm dừng video nền', 'Pause background video'));
  }

  function play() {
    video.play().catch(error => {
      if (error.name === 'NotAllowedError' && !motion.matches) {
        syncToggle();
        toggle.hidden = false;
      }
    });
  }

  function syncMotion() {
    if (motion.matches) {
      video.pause();
      shape.removeAttribute('data-video-visible');
      toggle.hidden = true;
      return;
    }
    if (!video.hasAttribute('src')) video.src = video.dataset.src;
    play();
  }

  video.addEventListener('playing', () => {
    if (motion.matches) return;
    shape.setAttribute('data-video-visible', '');
    syncToggle();
    toggle.hidden = false;
  });
  video.addEventListener('pause', syncToggle);
  video.addEventListener('error', () => {
    shape.removeAttribute('data-video-visible');
    toggle.hidden = true;
  });
  toggle.addEventListener('click', () => {
    if (video.paused) play();
    else video.pause();
  });
  motion.addEventListener('change', syncMotion);
  syncMotion();
})();

(() => {
  const { itemById: dishes, locale, openFeaturedDish } = window.Culinary;
  const rack = document.querySelector('#plate-rack');
  const plates = [...rack.querySelectorAll('[data-dish]')];
  const dishName = document.querySelector('#dish-name');
  const dishDescription = document.querySelector('#dish-description');
  const captions = plates.map(plate => {
    const dish = dishes.get(plate.dataset.dish);
    return { name: locale.food(dish, 'name'), description: locale.food(dish, 'detail') };
  });
  const visibleCaption = dishName.parentElement;
  // Size the shared grid cell to its tallest caption at the current width.
  const reserves = captions.map(({ name, description }) => {
    const copy = document.createElement('div');
    const heading = document.createElement('h2');
    const summary = document.createElement('p');
    copy.className = 'dish-caption-copy dish-caption-reserve';
    copy.setAttribute('aria-hidden', 'true');
    heading.textContent = name;
    summary.textContent = description;
    copy.append(heading, summary);
    return copy;
  });
  visibleCaption.after(...reserves);
  const count = plates.length;
  const half = count / 2;
  const compactLayout = matchMedia('(max-width: 600px)');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const visibleRadius = () => compactLayout.matches ? 2 : 3;
  const wrap = index => ((index % count) + count) % count;
  const relativeSlot = (index, position) => wrap(index - position + half) - half;
  let destination = Math.max(0, plates.findIndex(plate => plate.getAttribute('aria-pressed') === 'true'));
  let position = destination;
  let velocity = 0;
  let frame = null;
  let previousTime;
  let focusOnArrival = false;
  let turn = null;
  let track;
  let drag;
  let suppressDragClick = false;

  function readTrack() {
    const style = getComputedStyle(rack);
    const value = property => parseFloat(style.getPropertyValue(property));
    const stops = ['center', 'inner', 'middle', 'outer'].map((name, index) => [
      index ? value(`--${name}-plate-offset`) : 0,
      value(`--${name}-plate-drop`),
      value(`--${name}-plate-size`),
      1 - index * .06,
    ]);
    if (!stops.every(([offset, drop, size]) => Number.isFinite(offset) && Number.isFinite(drop) && size > 0 && Number.isFinite(size))) return false;
    const [offset, , size] = stops.at(-1);
    stops.push([offset + 12, 0, size * .8, .76]);
    track = [...stops.slice(1).reverse().map(([x, ...rest]) => [-x, ...rest]), ...stops];
    return true;
  }

  function paintTrack() {
    const middle = (track.length - 1) / 2;
    const baseSize = track[middle][2];
    const unit = rack.getBoundingClientRect().width / 100;
    const radius = visibleRadius();
    const focused = document.activeElement;

    plates.forEach((plate, index) => {
      const offset = relativeSlot(index, position);
      const location = offset + middle;
      const stop = Math.floor(location);
      const t = location - stop;
      const start = track[stop];
      const end = track[stop + 1];
      const before = track[stop - 1] || start;
      const after = track[stop + 2] || end;
      // Interpolate through the existing stops with a continuous tangent.
      const [x, drop, size, light] = start.map((value, key) => {
        const delta = end[key] - value;
        const incoming = (end[key] - before[key]) / 2;
        const outgoing = (after[key] - value) / 2;
        return value + t * (incoming + t * (3 * delta - 2 * incoming - outgoing + t * (incoming + outgoing - 2 * delta)));
      });
      const distance = Math.abs(offset);
      // The plate wraps to the far side only while its edge fade is complete.
      const fade = Math.max(0, Math.min(1, (radius + .5 - distance) * 2));
      const opacity = fade * fade * (3 - 2 * fade);
      const left = (50 + x - baseSize / 2) * unit;
      plate.style.setProperty('--motion-transform', `translate3d(${left}px, ${drop * unit}px, 0) scale(${size / baseSize})`);
      plate.style.setProperty('--motion-light', light);
      plate.style.setProperty('--motion-layer', Math.round((half - distance) * 100));
      plate.style.setProperty('--motion-opacity', opacity);
      plate.style.setProperty('--motion-visibility', opacity || plate === focused ? 'visible' : 'hidden');
      plate.style.setProperty('--motion-pointer-events', opacity > .1 ? 'auto' : 'none');
    });
  }

  function paintTurn() {
    if (!turn) return;
    // A quick change of direction can briefly carry the track away from its target.
    turn.progress = Math.max(turn.progress, 1 - Math.abs(destination - position) / turn.distance);
    const eased = 1 - (1 - turn.progress) ** 2;
    const rotation = (turn.start + turn.amount * eased + 540) % 360 - 180;
    turn.plate.style.setProperty('--plate-roll', `${rotation}deg`);
  }

  function settle() {
    const shouldFocus = focusOnArrival && rack.contains(document.activeElement);
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    position = destination;
    if (!reducedMotion.matches) paintTurn();
    turn = null;
    destination = wrap(destination);
    position = destination;
    velocity = 0;
    // Settled plates use the same CSS slots as the initial HTML.
    const radius = visibleRadius();
    plates.forEach((plate, index) => {
      const slot = relativeSlot(index, position);
      plate.dataset.slot = slot;
      plate.tabIndex = Math.abs(slot) <= radius ? 0 : -1;
      plate.setAttribute('aria-pressed', String(slot === 0));
    });
    rack.removeAttribute('data-moving');
    const caption = captions[destination];
    dishName.textContent = caption.name;
    dishDescription.textContent = caption.description;
    if (shouldFocus) {
      plates[destination].focus({ preventScroll: true });
    }
    focusOnArrival = false;
  }

  function advance(time) {
    frame = null;
    const elapsed = Math.max(0, Math.min(.05, (time - previousTime) / 1000));
    previousTime = time;
    const gap = position - destination;
    const damping = 18;
    // A critically damped movement accelerates more for a farther target.
    const decay = Math.exp(-damping * elapsed);
    const drift = (velocity + damping * gap) * elapsed;
    const remaining = (gap + drift) * decay;
    velocity = (velocity - damping * drift) * decay;
    if (gap * remaining <= 0 || (Math.abs(remaining) < .004 && Math.abs(velocity) < .06)) {
      settle();
      return;
    }
    position = destination + remaining;
    paintTrack();
    paintTurn();
    frame = requestAnimationFrame(advance);
  }

  function nearestPosition(index) {
    return Math.round(position + relativeSlot(index, position));
  }

  function moveTo(target, focus = false) {
    const newTurn = frame === null || target !== destination;
    const distance = Math.abs(target - position);
    destination = target;
    focusOnArrival = focus;
    if (reducedMotion.matches || distance < .001 || (frame === null && !readTrack())) {
      turn = null;
      settle();
      return;
    }
    if (newTurn) {
      const plate = plates[wrap(target)];
      const start = parseFloat(plate.style.getPropertyValue('--plate-roll')) || 0;
      turn = { plate, start, distance, amount: -30 * Math.sign(target - position), progress: 0 };
    }
    if (frame === null) {
      paintTrack();
      rack.setAttribute('data-moving', '');
      previousTime = performance.now();
      frame = requestAnimationFrame(advance);
    }
  }

  plates.forEach((plate, index) => {
    plate.setAttribute('aria-label', captions[index].name);
    plate.setAttribute('aria-haspopup', 'dialog');
    plate.setAttribute('aria-controls', 'quick-dish');
    plate.addEventListener('click', () => openFeaturedDish(plate));
  });
  settle();
  document.querySelector('#previous-dish').addEventListener('click', () => moveTo(destination - 1));
  document.querySelector('#next-dish').addEventListener('click', () => moveTo(destination + 1));

  compactLayout.addEventListener('change', () => {
    if ((drag?.active || frame !== null) && readTrack()) {
      paintTrack();
    } else {
      drag = null;
      rack.removeAttribute('data-dragging');
      settle();
    }
  });
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches && frame !== null) settle();
  });

  rack.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressDragClick = false;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, active: false };
  });
  rack.addEventListener('pointerleave', event => {
    if (drag?.id === event.pointerId && !drag.active) drag = null;
  });

  rack.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const distance = event.clientX - drag.x;
    if (!drag.active) {
      if (Math.abs(distance) < 7 || Math.abs(distance) <= Math.abs(event.clientY - drag.y)) return;
      if (!readTrack()) return;
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      turn = null;
      focusOnArrival = false;
      drag.active = true;
      drag.origin = position;
      drag.lastTime = event.timeStamp;
      const innerStop = track[(track.length + 1) / 2][0];
      drag.pixelsPerSlot = rack.getBoundingClientRect().width * innerStop / 100;
      velocity = 0;
      rack.setAttribute('data-dragging', '');
      rack.setAttribute('data-moving', '');
      rack.setPointerCapture(event.pointerId);
    }
    const next = drag.origin - distance / drag.pixelsPerSlot;
    const elapsed = event.timeStamp - drag.lastTime;
    if (elapsed > 0) {
      const speed = (next - position) * 1000 / Math.max(12, elapsed);
      velocity = .35 * velocity + .65 * Math.max(-12, Math.min(12, speed));
    }
    position = next;
    drag.lastTime = event.timeStamp;
    paintTrack();
  });

  function finishDrag(event) {
    if (drag?.id !== event.pointerId) return;
    const interaction = drag;
    drag = null;
    if (!interaction.active) return;
    suppressDragClick = true;
    rack.removeAttribute('data-dragging');
    if (event.type !== 'pointerup' || event.timeStamp - interaction.lastTime > 100) velocity = 0;
    moveTo(Math.round(position + velocity * .065));
  }
  rack.addEventListener('pointerup', finishDrag);
  rack.addEventListener('pointercancel', finishDrag);
  rack.addEventListener('lostpointercapture', event => {
    // Touch starts with implicit capture on the plate before the rack takes over.
    if (event.target === rack) finishDrag(event);
  });

  rack.addEventListener('click', event => {
    if (!suppressDragClick || event.detail === 0) return;
    event.stopImmediatePropagation();
    event.preventDefault();
  }, true);

  rack.addEventListener('keydown', event => {
    const directions = { ArrowLeft: -1, ArrowRight: 1 };
    const direction = directions[event.key];
    const focused = plates.indexOf(event.target);
    if (!direction || focused === -1) return;
    event.preventDefault();
    const origin = focusOnArrival ? destination : nearestPosition(focused);
    moveTo(origin + direction, true);
  });
})();

(() => {
  const { items, locale, money, escape } = window.Culinary;
  document.querySelectorAll('.category-card[data-category]').forEach(card => {
    const featured = items.filter(item => item.group === card.dataset.category).slice(0, 2);
    card.querySelector('.category-items').innerHTML = featured.map(item => `
      <span class="category-item"><span>${escape(locale.food(item, 'name'))}</span><strong>${money(item.price)}</strong></span>
    `).join('');
  });
})();

(() => {
  const site = window.Culinary;
  const { settings, locale } = site;
  const form = document.querySelector('#quick-booking');
  const guests = form.elements.namedItem('guests');
  const room = form.elements.namedItem('room');
  for (let count = settings.reservation.minGuests; count <= settings.reservation.maxGuests; count++) {
    guests.add(new Option(count + locale.t(' khách',' guests'), count));
  }
  guests.value = '2';

  function renderRooms() {
    const selected = room.value;
    room.replaceChildren(...site.roomsOptions());
    if ([...room.options].some(option => option.value === selected)) room.value = selected;
  }
  renderRooms();
  document.addEventListener('branchchange', renderRooms);
  const schedule = site.bindSchedule(form, { ...settings.reservation, getSlots: () => site.branchSlots(90) });
  site.enhanceBookingSelects(form);

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!schedule.valid()) return;
    site.openReservation(new URLSearchParams(new FormData(form)));
  });
})();
