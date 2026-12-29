(() => {
  const root = document.documentElement;
  const key = window.restaurantSettings.storageNamespace + ':drawer-theme';
  const themes = ['bordeaux', 'cream', 'forest', 'amber'];
  const isFile = location.protocol === 'file:';
  function readTheme() {
    try { return JSON.parse(localStorage.getItem(key)); }
    catch { return null; }
  }

  const param = isFile ? new URLSearchParams(location.search).get('theme') : null;
  root.dataset.theme = [param, readTheme()].find(theme => themes.includes(theme)) || themes[0];

  function updateBrowserColour() {
    const meta = document.querySelector('meta[name="theme-color"]');
    const colour = getComputedStyle(root).getPropertyValue('--theme-header').trim();
    if (meta && colour) meta.content = colour;
  }

  function apply(theme) {
    if (root.dataset.theme === theme) return;
    root.dataset.theme = theme;
    updateBrowserColour();
    document.dispatchEvent(new Event('themechange'));
  }

  window.CulinaryTheme = {
    get current() { return root.dataset.theme; },
    select(theme) {
      if (!themes.includes(theme)) return;
      try { localStorage.setItem(key, JSON.stringify(theme)); }
      catch { /* The current page can still use the selected theme. */ }
      apply(theme);
    },
  };
  document.addEventListener('DOMContentLoaded', updateBrowserColour, { once: true });

  if (!isFile) {
    function restorePreference() {
      const saved = readTheme();
      apply(themes.includes(saved) ? saved : themes[0]);
    }
    window.addEventListener('pageshow', event => {
      if (event.persisted) restorePreference();
    });
    window.addEventListener('storage', event => {
      if (event.key === key || event.key === null) restorePreference();
    });
  }
})();
