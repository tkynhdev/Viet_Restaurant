(() => {
  const header = document.querySelector('.inner-header');
  let expanded;
  document.addEventListener('pointerdown', event => {
    if (expanded && !expanded.control.contains(event.target)) expanded.close();
  });

  function visibleBounds(control) {
    const dialog = control.closest('dialog');
    if (!dialog) return { top: header?.getBoundingClientRect().bottom ?? 0, bottom: window.innerHeight };
    const frame = dialog.getBoundingClientRect();
    let top = Math.max(0, frame.top);
    let bottom = Math.min(window.innerHeight, frame.bottom);
    for (let node = control.parentElement; node !== dialog; node = node.parentElement) {
      if (getComputedStyle(node).overflowY === 'visible') continue;
      const bounds = node.getBoundingClientRect();
      top = Math.max(top, bounds.top);
      bottom = Math.min(bottom, bounds.bottom);
    }
    return { top, bottom };
  }

  function enhanceSelect(select) {
    const control = select.parentElement;
    const label = select.labels[0];
    const trigger = document.createElement('button');
    const value = document.createElement('span');
    const list = document.createElement('span');
    const error = document.createElement('span');
    let activeIndex = -1;

    label.id = select.id + '-label';
    label.htmlFor = trigger.id = select.id + '-trigger';
    value.id = select.id + '-value';
    value.className = 'booking-select-value';
    trigger.type = 'button';
    trigger.className = 'booking-select-trigger';
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-labelledby', label.id + ' ' + value.id);
    trigger.setAttribute('aria-expanded', 'false');
    list.id = select.id + '-options';
    list.className = 'booking-select-options';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-labelledby', label.id);
    list.hidden = true;
    trigger.setAttribute('aria-controls', list.id);
    error.id = select.id + '-error';
    error.className = 'booking-select-error';
    error.setAttribute('role', 'alert');
    error.hidden = true;
    trigger.setAttribute('aria-describedby', error.id);
    trigger.append(value);
    control.append(trigger, list);
    control.after(error);
    select.hidden = true;

    function close() {
      if (expanded?.control === control) expanded = null;
      list.hidden = true;
      control.removeAttribute('data-expanded');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.removeAttribute('aria-activedescendant');
      list.children[activeIndex]?.removeAttribute('data-active');
      activeIndex = -1;
    }

    function syncValue() {
      trigger.disabled = select.disabled;
      trigger.setAttribute('aria-required', String(select.required));
      const selected = select.selectedOptions[0];
      value.textContent = selected?.dataset.selectLabel ?? selected?.label ?? '';
      for (const option of list.children) {
        option.setAttribute('aria-selected', String(Number(option.dataset.index) === select.selectedIndex));
      }
      if (select.validity.valid) {
        error.hidden = true;
        trigger.removeAttribute('aria-invalid');
      }
    }

    function render() {
      close();
      list.replaceChildren(...Array.from(select.options, (source, index) => {
        const option = document.createElement('span');
        option.id = list.id + '-' + index;
        option.dataset.index = index;
        option.textContent = source.label;
        option.setAttribute('role', 'option');
        if (source.disabled || (select.required && !source.value)) option.setAttribute('aria-disabled', 'true');
        return option;
      }));
      syncValue();
    }

    function highlight(option) {
      if (!option) return;
      list.children[activeIndex]?.removeAttribute('data-active');
      activeIndex = Number(option.dataset.index);
      option.setAttribute('data-active', '');
      trigger.setAttribute('aria-activedescendant', option.id);
      if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
      const bottom = option.offsetTop + option.offsetHeight;
      if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    }

    function open() {
      expanded?.close();
      trigger.focus({ preventScroll: true });
      const bounds = trigger.getBoundingClientRect();
      const viewport = visibleBounds(control);
      const above = bounds.top - viewport.top - 10;
      const below = viewport.bottom - bounds.bottom - 10;
      list.hidden = false;
      const up = below < Math.min(list.scrollHeight + 2, 300) && above > below;
      control.toggleAttribute('data-open-up', up);
      list.style.setProperty('--booking-list-space', Math.max(48, up ? above : below) + 'px');
      control.setAttribute('data-expanded', '');
      trigger.setAttribute('aria-expanded', 'true');
      expanded = { control, close };
      highlight(list.querySelector('[aria-selected="true"]:not([aria-disabled])') || list.querySelector(':not([aria-disabled])'));
    }

    function choose(option) {
      if (!option || option.hasAttribute('aria-disabled')) return;
      const changed = select.selectedIndex !== Number(option.dataset.index);
      select.selectedIndex = Number(option.dataset.index);
      close();
      if (changed) {
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        syncValue();
      }
    }

    trigger.addEventListener('click', () => list.hidden ? open() : close());
    trigger.addEventListener('blur', close);
    trigger.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !list.hidden) {
        event.preventDefault();
        event.stopPropagation();
        close();
      } else if (['Enter', ' '].includes(event.key) && !list.hidden) {
        event.preventDefault();
        choose(list.children[activeIndex]);
      } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        if (list.hidden) {
          open();
          if (event.key.startsWith('Arrow')) return;
        }
        const choices = [...list.querySelectorAll(':not([aria-disabled])')];
        const current = choices.indexOf(list.children[activeIndex]);
        switch (event.key) {
          case 'Home': highlight(choices[0]); break;
          case 'End': highlight(choices.at(-1)); break;
          case 'ArrowDown': highlight(choices[Math.min(choices.length - 1, current + 1)]); break;
          case 'ArrowUp': highlight(choices[Math.max(0, current - 1)]); break;
        }
      }
    });
    list.addEventListener('mousedown', event => event.preventDefault());
    list.addEventListener('click', event => choose(event.target.closest('[role="option"]')));
    select.addEventListener('change', syncValue);
    select.form?.addEventListener('reset', () => requestAnimationFrame(() => {
      close();
      syncValue();
    }));
    select.addEventListener('invalid', event => {
      event.preventDefault();
      error.textContent = select.validationMessage;
      error.hidden = false;
      trigger.setAttribute('aria-invalid', 'true');
      trigger.focus();
    });
    new MutationObserver(render).observe(select, {
      childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'label', 'required'],
    });
    render();
    return syncValue;
  }

  function enhanceBookingSelects(root) {
    const refresh = Array.from(root.querySelectorAll('.quick-control select:not([hidden])'), enhanceSelect);
    return () => refresh.forEach(syncValue => syncValue());
  }

  window.Culinary.enhanceBookingSelects = enhanceBookingSelects;
  const locationChoice = document.querySelector('.location-choice');
  if (locationChoice) document.addEventListener('branchchange', enhanceBookingSelects(locationChoice));
  document.addEventListener('DOMContentLoaded', () => enhanceBookingSelects(document));
})();
