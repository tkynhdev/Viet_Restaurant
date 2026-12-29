(() => {
  const site = window.Culinary;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const opening = {
    mainArrival: 365, liftLead: 25, liftStagger: 90, liftDuration: 405,
    orbitStart: 590, orbitEnd: 1275, tintEnd: 1395,
    dropDuration: 210, dropInterval: 82, morphDuration: 390,
  };
  const closing = { circleEnd: 325, splitEnd: 550, tintEnd: 625, duration: 870 };
  const turn = 1.33 * Math.PI;
  const mainTurn = -turn / 5;
  const pullEase = 'cubic-bezier(.34,.08,.76,.36)';
  const easeOut = 'cubic-bezier(.2,.7,.25,1)';
  const dropShape = '40% 60% 58% 42% / 49% 51% 49% 51%';
  const stage = document.createElement('dialog');
  const artwork = document.createElement('div');
  stage.className = 'dish-flight';
  stage.style.setProperty('--dish-return-duration', closing.duration + 'ms');
  artwork.className = 'dish-flight-artwork';
  artwork.setAttribute('aria-hidden', 'true');
  stage.append(artwork);
  document.body.append(stage);

  let flight = null;

  function clearStage(current) {
    current.stageActive = false;
    if (stage.open) stage.close();
    current.animations.splice(0).forEach(animation => animation.cancel());
    artwork.replaceChildren();
  }

  function restoreCarousel(current) {
    if (flight !== current) return;
    flight = null;
    clearStage(current);
    if (current.dialog.open) current.dialog.close();
    current.rack.removeAttribute('data-opening-dish');
    current.trigger.focus({ preventScroll: true });
  }

  function showStage(current, rewinding) {
    stage.toggleAttribute('data-rewinding', rewinding);
    stage.setAttribute('aria-label', rewinding
      ? site.t('Đang trở về dãy món', 'Returning to the featured dishes')
      : site.t('Đang mở chi tiết món', 'Opening dish details'));
    stage.showModal();
    current.stageActive = true;
  }

  function showDetails(current, morphed) {
    if (flight !== current || current.phase !== 'opening') return;
    current.phase = 'detail';
    current.dialog.toggleAttribute('data-morphed', morphed);
    clearStage(current);
    current.dialog.showModal();
  }

  function finishWithoutMotion() {
    if (!flight) return;
    if (flight.phase === 'opening') showDetails(flight, false);
    else if (flight.phase === 'closing') restoreCarousel(flight);
  }

  stage.addEventListener('close', () => {
    if (flight?.stageActive && !stage.open) restoreCarousel(flight);
  });
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) finishWithoutMotion();
  });
  window.addEventListener('resize', finishWithoutMotion);

  function animate(element, timeline, duration) {
    return element.animate(timeline.map(({ time, ...frame }) => ({
      ...frame, offset: time / duration,
    })), { duration, fill: 'both' });
  }

  function layoutOf(dialog) {
    if (!dialog.open) dialog.setAttribute('data-dish-measuring', '');
    const rect = dialog.getBoundingClientRect();
    const style = getComputedStyle(dialog);
    const surface = {
      rect, color: style.backgroundColor,
      borderRadius: style.borderTopLeftRadius,
    };
    dialog.removeAttribute('data-dish-measuring');
    return surface;
  }

  function readDishes(rack, trigger) {
    const sources = [...rack.querySelectorAll('.plate')].map(plate => {
      const image = plate.querySelector('img');
      const style = getComputedStyle(plate);
      const rect = image.getBoundingClientRect();
      const rotation = (parseFloat(getComputedStyle(image).rotate) || 0) * Math.PI / 180;
      // A rotated square's bounding box is wider than the original plate.
      const size = rect.width / (Math.abs(Math.cos(rotation)) + Math.abs(Math.sin(rotation)));
      return {
        plate, rect, size, rotation, src: image.currentSrc || image.src,
        opacity: style.visibility === 'hidden' ? 0 : Number(style.opacity),
        zIndex: style.zIndex,
      };
    });
    return {
      main: sources.find(source => source.plate === trigger),
      others: sources.filter(source => source.plate !== trigger).sort((a, b) => a.rect.left - b.rect.left),
    };
  }

  function createScene(surface, dishes) {
    const viewport = stage.getBoundingClientRect();
    const center = { x: viewport.left + viewport.width / 2, y: viewport.top + viewport.height / 2 };
    const diameter = Math.min(viewport.width * .48, viewport.height * .43, 332, Math.min(surface.rect.width, surface.rect.height) * .95);
    const satelliteSize = diameter * .45;
    const radius = Math.min(
      diameter * .615 + satelliteSize / 2,
      (Math.min(viewport.width, viewport.height) - satelliteSize) / 2 - 8,
    );
    const liquid = document.createElement('div');
    liquid.className = 'dish-flight-liquid';
    liquid.style.setProperty('--dish-surface-color', surface.color);
    artwork.append(liquid);
    const satellites = dishes.others.map((source, index, list) => ({
      source,
      angle: 4 * Math.PI / 3 - index * 2 * Math.PI / list.length,
      liftStart: opening.liftLead + opening.liftStagger * index / Math.max(1, list.length - 1),
      pullStart: opening.tintEnd + index * opening.dropInterval,
      stagger: 65 * index / Math.max(1, list.length - 1),
    }));
    const lastSatellite = satellites.at(-1);
    const mergeEnd = lastSatellite ? lastSatellite.pullStart + opening.dropDuration : opening.tintEnd;
    return {
      center, diameter, satelliteSize, radius, liquid, surface, main: dishes.main, satellites,
      mergeEnd, openingDuration: mergeEnd + opening.morphDuration,
    };
  }

  function makePlate(scene, source, main) {
    const element = document.createElement('img');
    const { rect, size, rotation, src } = source;
    const targetSize = main ? scene.diameter : scene.satelliteSize;
    const base = Math.max(size, targetSize);
    element.className = main ? 'dish-flight-plate dish-flight-main' : 'dish-flight-plate dish-flight-satellite';
    element.alt = '';
    element.src = src;
    element.style.width = base + 'px';
    element.style.zIndex = main ? '1000' : source.zIndex;
    artwork.append(element);

    function transform(x, y, scale, rotation = 0) {
      return `translate3d(${x - base / 2}px, ${y - base / 2}px, 0) scale(${scale}) rotate(${rotation}rad)`;
    }
    const origin = { x: rect.left + rect.width / 2 - scene.center.x, y: rect.top + rect.height / 2 - scene.center.y };
    const orbitPoint = theta => ({ x: Math.cos(theta) * scene.radius, y: Math.sin(theta) * scene.radius });
    const original = transform(origin.x, origin.y, size / base, rotation);
    const orbit = theta => {
      const { x, y } = orbitPoint(theta);
      return transform(x, y, targetSize / base);
    };
    const center = rotation => transform(0, 0, targetSize / base, rotation);
    function lift(theta, progress) {
      const { x, y } = orbitPoint(theta);
      const rise = Math.sin(Math.PI * progress) * Math.min(26, scene.diameter * .12);
      const diameter = size + (targetSize - size) * progress;
      return transform(origin.x + (x - origin.x) * progress, origin.y + (y - origin.y) * progress - rise,
        diameter / base, rotation * (1 - progress));
    }
    return { element, original, orbit, center, lift };
  }

  function drawOpeningPlate(scene, source, angle, liftStart) {
    const main = angle === undefined;
    const plate = makePlate(scene, source, main);
    const initial = { time: 0, transform: plate.original, opacity: source.opacity };
    const frames = [initial];
    let end;
    if (main) {
      initial.easing = easeOut;
      const centered = { transform: plate.center(), opacity: 1 };
      frames.push(
        { ...centered, time: opening.mainArrival },
        { ...centered, time: opening.orbitStart, easing: 'ease-in-out' },
      );
      end = plate.center(mainTurn);
    } else {
      frames.push({ ...initial, time: liftStart });
      const liftSteps = 12;
      for (let index = 1; index <= liftSteps; index++) {
        const elapsed = index / liftSteps;
        const progress = elapsed * elapsed * (3 - 2 * elapsed);
        frames.push({
          time: liftStart + elapsed * opening.liftDuration,
          transform: plate.lift(angle, progress),
          opacity: source.opacity + (1 - source.opacity) * progress,
        });
      }
      const steps = 24;
      for (let index = 0; index < steps; index++) {
        const progress = index / steps;
        frames.push({
          time: opening.orbitStart + (opening.orbitEnd - opening.orbitStart) * progress,
          transform: plate.orbit(angle + progress * turn), opacity: 1,
        });
      }
      end = plate.orbit(angle + turn);
    }
    frames.push(
      { time: opening.orbitEnd, transform: end, opacity: 1 },
      { time: opening.tintEnd, transform: end, opacity: 0 },
      { time: scene.openingDuration, transform: end, opacity: 0 },
    );
    return animate(plate.element, frames, scene.openingDuration);
  }

  function drawReturningPlate(scene, source, angle) {
    const main = angle === undefined;
    const plate = makePlate(scene, source, main);
    const from = main ? plate.center() : plate.orbit(angle + turn);
    return animate(plate.element, [
      { time: 0, transform: from, opacity: 0 },
      { time: closing.splitEnd, transform: from, opacity: 0 },
      { time: closing.tintEnd, transform: from, opacity: 1, easing: easeOut },
      { time: closing.duration, transform: plate.original, opacity: source.opacity },
    ], closing.duration);
  }

  function makeDrop(scene) {
    const element = document.createElement('span');
    element.className = 'dish-flight-drop';
    element.style.width = scene.satelliteSize + 'px';
    scene.liquid.append(element);
    const transform = (distance, theta, xScale, yScale) =>
      `translate(-50%, -50%) translate3d(${Math.cos(theta) * distance}px, ${Math.sin(theta) * distance}px, 0) rotate(${theta}rad) scale(${xScale}, ${yScale})`;
    return { element, transform };
  }

  function drawMergingDrop(scene, angle, pullStart) {
    const { element, transform } = makeDrop(scene);
    const outside = { transform: transform(scene.radius, angle, 1, 1), borderRadius: '50%' };
    const inside = { transform: transform(scene.radius * .08, angle + .1, .23, .24), borderRadius: '50%' };
    const arrival = pullStart + opening.dropDuration;
    return animate(element, [
      { ...outside, time: 0, opacity: 0 },
      { ...outside, time: opening.orbitEnd, opacity: 0 },
      { ...outside, time: opening.tintEnd, opacity: 1 },
      { ...outside, time: pullStart, opacity: 1, easing: pullEase },
      {
        time: pullStart + opening.dropDuration * .56,
        transform: transform(scene.radius * .72, angle + .04, 1.58, .71),
        opacity: 1, borderRadius: dropShape,
      },
      { ...inside, time: arrival - 1, opacity: 1 },
      { ...inside, time: arrival, opacity: 0 },
      { ...inside, time: scene.openingDuration, opacity: 0 },
    ], scene.openingDuration);
  }

  function drawSplittingDrop(scene, angle, stagger) {
    const { element, transform } = makeDrop(scene);
    const inside = transform(scene.radius * .08, angle + .1, .23, .24);
    const outside = transform(scene.radius, angle, 1, 1);
    const departure = closing.circleEnd + stagger;
    return animate(element, [
      { time: 0, transform: inside, opacity: 0, borderRadius: '50%' },
      { time: closing.circleEnd, transform: inside, opacity: 0, borderRadius: '50%' },
      { time: departure, transform: inside, opacity: 1, borderRadius: '50%', easing: easeOut },
      {
        time: departure + (closing.splitEnd - departure) * .42,
        transform: transform(scene.radius * .58, angle + .04, 1.58, .71),
        opacity: 1, borderRadius: dropShape, easing: easeOut,
      },
      { time: closing.splitEnd, transform: outside, opacity: 1, borderRadius: '50%' },
      { time: closing.tintEnd, transform: outside, opacity: 0 },
      { time: closing.duration, opacity: 0 },
    ], closing.duration);
  }

  function makeSurface(scene) {
    const element = document.createElement('span');
    element.className = 'dish-flight-surface';
    scene.liquid.append(element);
    const { rect, borderRadius } = scene.surface;
    const horizontal = rect.width >= rect.height;
    const shortSide = Math.min(rect.height, rect.width);
    const longSide = Math.max(rect.height, rect.width);
    const round = scene.diameter;
    const taper = Math.min(76, (shortSide - round) * .48);
    const x = rect.left + rect.width / 2 - scene.center.x;
    const y = rect.top + rect.height / 2 - scene.center.y;
    const smooth = t => t * t * (3 - 2 * t);
    const corner = parseFloat(borderRadius);

    function frame(time, progress) {
      const length = round + (longSide - round) * progress;
      const u = Math.max(0, Math.min(1, (length - shortSide + taper) / taper));
      // The shorter side slows into its final size while the longer side keeps moving.
      const breadth = length < shortSide - taper ? length : shortSide - taper + taper * (u + u * u * (1 - u));
      const radius = longSide === shortSide ? round / 2 * (1 - progress) + corner * progress
        : length < shortSide ? round / 2 * (1 - smooth((length - round) / (shortSide - round)))
        : corner * smooth((length - shortSide) / (longSide - shortSide));
      return {
        time,
        width: (horizontal ? length : breadth) + 'px',
        height: (horizontal ? breadth : length) + 'px',
        borderRadius: radius + 'px',
        transform: `translate(-50%, -50%) translate3d(${x * progress}px, ${y * progress}px, 0px)`,
        opacity: 1,
      };
    }

    function frames(from, to, reverse) {
      const steps = 24;
      const samples = Array.from({ length: steps + 1 }, (_, index) => {
        const t = index / steps;
        return { t, progress: smooth(reverse ? 1 - t : t) };
      });
      if (shortSide < longSide) {
        const progress = (shortSide - round) / (longSide - round);
        // Invert smooth() so the exact square lies on the same time curve.
        const t = .5 - Math.sin(Math.asin(1 - 2 * progress) / 3);
        samples.push({ t: reverse ? 1 - t : t, progress });
        samples.sort((a, b) => a.t - b.t);
      }
      return samples.map(({ t, progress }) => frame(from + (to - from) * t, progress));
    }
    return {
      element,
      frames,
      circle: frame(0, 0),
    };
  }

  function drawOpeningSurface(scene) {
    const { element, circle, frames } = makeSurface(scene);
    return animate(element, [
      { ...circle, time: 0, opacity: 0 },
      { ...circle, time: opening.orbitEnd, opacity: 0 },
      { ...circle, time: opening.tintEnd, opacity: 1 },
      ...frames(scene.mergeEnd, scene.openingDuration, false),
    ], scene.openingDuration);
  }

  function drawClosingSurface(scene) {
    const { element, circle, frames } = makeSurface(scene);
    return animate(element, [
      ...frames(0, closing.circleEnd, true),
      { ...circle, time: closing.splitEnd, opacity: 1 },
      { ...circle, time: closing.tintEnd, opacity: 0 },
      { ...circle, time: closing.duration, opacity: 0 },
    ], closing.duration);
  }

  function startClosing(current, surface) {
    if (flight !== current) return;
    const dishes = readDishes(current.rack, current.trigger);
    if (current.dialog.open) current.dialog.close();
    showStage(current, true);
    const scene = createScene(surface, dishes);
    current.animations.push(drawReturningPlate(scene, scene.main));
    scene.satellites.forEach(({ source, angle, stagger }) => {
      current.animations.push(drawReturningPlate(scene, source, angle));
      current.animations.push(drawSplittingDrop(scene, angle + turn, stagger));
    });
    current.animations.push(drawClosingSurface(scene));
    Promise.allSettled(current.animations.map(animation => animation.finished)).then(() => restoreCarousel(current));
  }

  function dismiss(current) {
    if (flight !== current || current.phase !== 'detail') return;
    current.phase = 'closing';
    if (reducedMotion.matches || !artwork.animate) {
      restoreCarousel(current);
      return;
    }
    const surface = layoutOf(current.dialog);
    if (!current.dialog.open) {
      startClosing(current, surface);
      return;
    }
    const content = current.dialog.querySelector('.panel-inner');
    const fade = content.animate([{ opacity: getComputedStyle(content).opacity }, { opacity: 0 }], { duration: 85, fill: 'both' });
    current.animations.push(fade);
    fade.finished.then(() => startClosing(current, surface), () => {});
  }

  site.openFeaturedDish = trigger => {
    if (flight) return false;
    const rack = trigger.closest('.plate-rack');
    const photo = trigger.querySelector('img').getAttribute('src').replace(/^images\//, '');
    const current = { trigger, rack, phase: 'opening', stageActive: false, animations: [] };
    current.dialog = site.prepareDish(trigger.dataset.dish, { photo, trigger, dismiss: () => dismiss(current) });
    if (!current.dialog) return false;
    flight = current;

    const dishes = readDishes(rack, trigger);
    rack.setAttribute('data-opening-dish', '');
    if (reducedMotion.matches || !artwork.animate) {
      showDetails(current, false);
      return true;
    }
    showStage(current, false);
    const scene = createScene(layoutOf(current.dialog), dishes);
    current.animations.push(drawOpeningPlate(scene, scene.main));
    scene.satellites.forEach(({ source, angle, liftStart, pullStart }) => {
      current.animations.push(drawOpeningPlate(scene, source, angle, liftStart));
      current.animations.push(drawMergingDrop(scene, angle + turn, pullStart));
    });
    current.animations.push(drawOpeningSurface(scene));
    Promise.allSettled(current.animations.map(animation => animation.finished)).then(() => showDetails(current, true));
    return true;
  };
})();
