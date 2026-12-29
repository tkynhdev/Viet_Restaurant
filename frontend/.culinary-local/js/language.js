(() => {
  const settings = window.restaurantSettings;
  const data = window.restaurantEnglish;
  const param = new URL(location.href).searchParams.get('lang');
  let saved;
  try { saved = JSON.parse(localStorage.getItem(settings.storageNamespace + ':language')); } catch { saved = null; }
  const lang = [param, saved, settings.defaultLanguage].find(value => value === 'en' || value === 'vi') ?? 'en';
  const t = (vi, en) => lang === 'en' ? en : vi;
  const tr = text => lang === 'en' && Object.hasOwn(data.ui, text) ? data.ui[text] : text;
  const fields = ['name','detail','ingredients','allergens'];
  const food = (item, field) => lang === 'en' ? data.foods[item.id]?.[fields.indexOf(field)] ?? item[field] : item[field];
  document.documentElement.lang = lang;
  window.CulinaryLanguage = { lang, t, tr, food };

  if (lang !== 'en') return;

  const attributes = ['aria-label', 'title', 'placeholder', 'alt'];
  function translateElement(element) {
    if (element.matches('script, style, textarea')) return;
    attributes.forEach(attribute => {
      const value = element.getAttribute(attribute);
      const translated = value && tr(value);
      if (translated && translated !== value) element.setAttribute(attribute, translated);
    });
  }
  function translateNode(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.parentElement?.closest('script, style, textarea')) return;
      const value = node.nodeValue.trim();
      const translated = tr(value);
      if (value !== translated) node.nodeValue = node.nodeValue.replace(value, translated);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    translateElement(node);
    for (let child = walker.nextNode(); child; child = walker.nextNode()) {
      if (child.nodeType === Node.TEXT_NODE) translateNode(child);
      else translateElement(child);
    }
  }

  translateNode(document.body);
  document.title = document.title.split(' · ').map(tr).join(' · ');
  const observer = new MutationObserver(records => {
    records.forEach(record => {
      if (record.type === 'characterData') translateNode(record.target);
      else record.addedNodes.forEach(translateNode);
    });
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
})();
