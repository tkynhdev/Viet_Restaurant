(() => {
  const pro = window.restaurantPro;
  const settings = window.restaurantSettings;
  const local = location.protocol === 'file:';
  const params = new URL(location.href).searchParams;
  const code = (prefix = '') => prefix + Array.from(crypto.getRandomValues(new Uint8Array(6)),
    byte => (byte % 36).toString(36).toUpperCase()).join('');
  const catalog = new Map(window.restaurantMenu.map(item => [item.id, item]));
  const bundleById = new Map(pro.bundles.map(bundle => [bundle.id, bundle]));
  const food = id => catalog.get(id) || bundleById.get(id);

  function options(id) {
    const item = catalog.get(id);
    const sizes = item?.group === 'mains' ? ['regular', 'large'] : ['regular'];
    const extras = item?.group === 'mains' ? ['herb-sauce', 'roast-potato'] : item?.group === 'drinks' ? ['extra-ice'] : [];
    return { sizes, extras };
  }

  function selection(id, input = {}) {
    const allowed = options(id);
    return {
      size: allowed.sizes.includes(input.size) ? input.size : 'regular',
      extras: allowed.extras.filter(key => input.extras?.includes?.(key)),
      note: typeof input.note === 'string' ? input.note.trim().slice(0, 140) : '',
    };
  }

  function normalize(raw) {
    const lines = Array.isArray(raw) ? raw : Object.entries(raw || {}).map(([id, qty]) => ({ id, qty, key: 'v2-' + id }));
    const used = new Set();
    return lines.flatMap(line => {
      if (!line || !/^[a-z0-9-]{2,32}$/i.test(line.key || '') || used.has(line.key)) return [];
      if (!catalog.get(line.id)?.pickup && !bundleById.has(line.id)) return [];
      if (!Number.isInteger(line.qty) || line.qty < 1) return [];
      used.add(line.key);
      return [{ key: line.key, id: line.id, qty: Math.min(line.qty, settings.maxQuantity), ...selection(line.id, line) }];
    }).slice(0, 40);
  }

  function read(storage) {
    const saved = normalize(storage.get('cart', []));
    if (!local || !params.has('bag')) return saved;
    const raw = params.get('bag');
    if (raw.length > 7000) return saved;
    try {
      const data = JSON.parse(raw);
      if (!Array.isArray(data)) return saved;
      const previous = new Map(saved.map(line => [line.key, line]));
      return normalize(data.filter(Array.isArray).map(([key, id, qty, size, extras]) => {
        const stored = previous.get(key);
        return { key, id, qty, size, extras, note: stored?.id === id ? stored.note : '' };
      }));
    } catch {
      return normalize(Object.fromEntries(raw.split(',').map(token => {
        const [id, value] = token.split(':');
        return [id, Number(value)];
      })));
    }
  }

  function price(line) {
    const item = food(line.id);
    return item.price + pro.modifiers.size[line.size].price +
      line.extras.reduce((sum, key) => sum + pro.modifiers.extras[key].price, 0);
  }

  const total = cart => cart.reduce((sum, line) => sum + price(line) * line.qty, 0);
  const discount = (subtotal, voucher) => voucher === pro.voucher.code && subtotal >= pro.voucher.minimum
    ? Math.min(pro.voucher.cap, Math.floor(subtotal * pro.voucher.percentage / 100)) : 0;
  const pack = cart => JSON.stringify(cart.map(({ key, id, qty, size, extras }) => [key, id, qty, size, extras]));

  window.CulinaryCart = { catalog, bundleById, options, selection, normalize, read, price, total, discount, pack, code, food };
})();
