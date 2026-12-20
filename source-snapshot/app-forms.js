'use strict';

// Form controls, one implementation for every selection surface.
//
// The app had two kinds of picker: an in-house combobox and about twenty native
// <select> elements. The native ones open an operating-system popup that ignores
// the theme and the app font, so each native select is *upgraded in place*: the
// original element stays as the value source (its .value, .options and change
// events behave exactly as before) and gets the same button + listbox UI. This
// file therefore needs no workspace state at all - only the DOM helpers - which
// is why it can live outside the shell and be tested on its own.
(() => {
  const Core = window.K18Core;
  const { $, $$, escapeHTML, jalaliDate } = window.K18Shell;
  // --- Form controls -------------------------------------------------------
  // Native <select> popups are drawn by the operating system, ignore the theme and
  // look different on every browser. Forms use a select-only combobox
  // (button + listbox + hidden input) instead: one look everywhere, fully
  // keyboard operable, and still submitted through FormData.
  function selectMarkup(label, name, value, options, full, required, hint) {
    const list = Array.isArray(options) && options.length ? options : [['', '—']];
    const selected = list.find(option => String(option[0]) === String(value)) || list[0];
    const items = list.map(([optionValue, optionLabel]) => `<li role="option" tabindex="-1" data-value="${escapeHTML(optionValue)}" data-label="${escapeHTML(optionLabel)}" aria-selected="${String(optionValue) === String(selected[0])}"><span>${escapeHTML(optionLabel)}</span><svg class="select-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 13 4 4 10-10"/></svg></li>`).join('');
    return `<div class="field select-field${full ? ' full' : ''}" data-field="${escapeHTML(name)}">
      <label id="label-${name}" for="trigger-${name}">${label}${required ? ' <span class="field-required" aria-hidden="true">*</span>' : ''}</label>
      <div class="select-shell">
        <button type="button" class="select-trigger" id="trigger-${name}" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="list-${name}" aria-labelledby="label-${name}" data-select-trigger="${escapeHTML(name)}">
          <span class="select-value">${escapeHTML(selected[1])}</span>
          <svg class="select-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
        </button>
        <ul class="select-menu" id="list-${name}" role="listbox" aria-labelledby="label-${name}" popover="manual" hidden>${items}</ul>
        <input type="hidden" name="${escapeHTML(name)}" value="${escapeHTML(selected[0])}"${required ? ' data-required="true"' : ''}>
      </div>
      ${hint ? `<small class="field-hint" data-hint="${escapeHTML(name)}">${hint}</small>` : ''}
    </div>`;
  }

  function formSection(title, body) {
    return `<section class="form-section"><h3 class="form-section-title">${title}</h3><div class="form-section-grid">${body}</div></section>`;
  }

  function jalaliDateHint(value) {
    if (!value) return 'تاریخ میلادی را وارد کن؛ معادل شمسی خودکار نمایش داده می‌شود.';
    const parsed = Core.fromISO(value);
    if (!parsed) return 'تاریخ معتبر نیست؛ قالب باید YYYY-MM-DD باشد.';
    try { return 'معادل شمسی: ' + jalaliDate(parsed); } catch { return ''; }
  }

  function field(label, name, value = '', type = 'text', options = null, full = false, required = false, hint = '', placeholder = '') {
    if (type === 'select') return selectMarkup(label, name, value, options, full, required, hint);
    const placeholderAttr = placeholder ? ` placeholder="${escapeHTML(placeholder)}"` : '';
    const requiredAttr = required ? ' required' : '';
    let control, extra = '';
    if (type === 'textarea') {
      control = `<textarea id="${name}" name="${name}"${requiredAttr}${placeholderAttr}>${escapeHTML(value || '')}</textarea>`;
    } else if (type === 'date') {
      control = `<input id="${name}" name="${name}" type="date" dir="ltr" lang="en-CA" value="${escapeHTML(value || '')}"${requiredAttr}>`;
      extra = `<small class="field-hint date-hint" data-date-hint="${escapeHTML(name)}">${jalaliDateHint(value)}</small>`;
    } else if (type === 'time') {
      control = `<input id="${name}" name="${name}" type="time" dir="ltr" value="${escapeHTML(value || '')}"${requiredAttr}>`;
    } else if (type === 'number') {
      control = `<input id="${name}" name="${name}" type="number" inputmode="numeric" dir="ltr" value="${escapeHTML(value || '')}"${requiredAttr}${placeholderAttr}>`;
    } else if (type === 'url') {
      control = `<input id="${name}" name="${name}" type="url" dir="ltr" inputmode="url" maxlength="2048" value="${escapeHTML(value || '')}"${requiredAttr}${placeholderAttr}>`;
    } else {
      control = `<input id="${name}" name="${name}" type="${type}" value="${escapeHTML(value || '')}"${requiredAttr}${placeholderAttr}${type === 'text' ? ' maxlength="180"' : ''}>`;
    }
    return `<div class="field${full ? ' full' : ''}" data-field="${escapeHTML(name)}"><label for="${name}">${label}${required ? ' <span class="field-required" aria-hidden="true">*</span>' : ''}</label>${control}${extra}${hint ? `<small class="field-hint" data-hint="${escapeHTML(name)}">${hint}</small>` : ''}</div>`;
  }

  const formField = name => $('#formFields .field[data-field="' + name + '"]');
  const selectField = name => $('#formFields .select-field[data-field="' + name + '"]');
  const selectNodes = fieldEl => [...fieldEl.querySelectorAll('.select-menu [role="option"]')];
  const selectValueOf = name => selectField(name)?.querySelector('input[type="hidden"]')?.value ?? '';

  function setFieldDisabled(name, disabled) {
    const fieldEl = formField(name);
    if (!fieldEl) return;
    fieldEl.classList.toggle('is-disabled', Boolean(disabled));
    // Hidden inputs keep their value on purpose: they are the submitted value, and the
    // dependent option was already cleared when it stopped being valid.
    for (const control of fieldEl.querySelectorAll('input:not([type="hidden"]), textarea, button.select-trigger')) {
      control.disabled = Boolean(disabled);
    }
  }

  function setFieldHint(name, text) {
    const hint = $('#formFields [data-hint="' + name + '"]');
    if (hint) hint.textContent = text;
  }

  function setSelectValue(name, value, options = {}) {
    const fieldEl = selectField(name);
    if (!fieldEl) return;
    const nodes = selectNodes(fieldEl);
    const match = nodes.find(node => node.dataset.value === String(value));
    if (!match) return;
    const input = fieldEl.querySelector('input[type="hidden"]');
    const changed = input.value !== match.dataset.value;
    input.value = match.dataset.value;
    fieldEl.querySelector('.select-value').textContent = match.dataset.label;
    for (const node of nodes) node.setAttribute('aria-selected', String(node === match));
    if (changed && !options.silent) input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function setSelectOptions(name, options, preferred) {
    const fieldEl = selectField(name);
    if (!fieldEl) return;
    const list = Array.isArray(options) && options.length ? options : [['', '—']];
    const current = preferred === undefined ? selectValueOf(name) : String(preferred ?? '');
    fieldEl.querySelector('.select-menu').innerHTML = list.map(([optionValue, optionLabel]) => `<li role="option" tabindex="-1" data-value="${escapeHTML(optionValue)}" data-label="${escapeHTML(optionLabel)}"><span>${escapeHTML(optionLabel)}</span><svg class="select-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 13 4 4 10-10"/></svg></li>`).join('');
    const target = list.some(([optionValue]) => String(optionValue) === current) ? current : list[0][0];
    setSelectValue(name, target, { silent: true });
  }

  function closeSelect(fieldEl, restoreFocus = false) {
    fieldEl.classList.remove('is-open');
    fieldEl.querySelector('.select-trigger').setAttribute('aria-expanded', 'false');
    const menu = fieldEl.querySelector('.select-menu');
    // The list is a manual popover: it lives in the browser's top layer so no
    // scrolling parent or backdrop filter can clip it, and is taken out of the
    // top layer before the field hides it again.
    if (menu.matches?.(':popover-open')) menu.hidePopover();
    menu.hidden = true;
    if (restoreFocus) fieldEl.querySelector('.select-trigger').focus();
  }

  function closeAllSelects(except) {
    for (const fieldEl of $$('#formFields .select-field.is-open')) {
      if (fieldEl !== except) closeSelect(fieldEl);
    }
  }

  function positionSelectMenu(fieldEl) {
    const trigger = fieldEl.querySelector('.select-trigger');
    const menu = fieldEl.querySelector('.select-menu');
    const rect = trigger.getBoundingClientRect();
    const width = Math.min(rect.width, window.innerWidth - 16);
    menu.style.width = width + 'px';
    menu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + 'px';
    menu.style.right = 'auto';
    const below = window.innerHeight - rect.bottom;
    const openUp = below < 240 && rect.top > below;
    menu.style.top = openUp ? 'auto' : (rect.bottom + 6) + 'px';
    menu.style.bottom = openUp ? (window.innerHeight - rect.top + 6) + 'px' : 'auto';
  }

  function openSelect(fieldEl, position = 'selected') {
    closeAllSelects(fieldEl);
    fieldEl.classList.add('is-open');
    fieldEl.querySelector('.select-trigger').setAttribute('aria-expanded', 'true');
    const menu = fieldEl.querySelector('.select-menu');
    menu.hidden = false;
    // showPopover() puts the list in the top layer: it cannot be clipped by the
    // dialog's scroll container and always paints above the sticky footer.
    if (typeof menu.showPopover === 'function' && !menu.matches(':popover-open')) {
      try { menu.showPopover(); } catch { /* fall back to plain fixed positioning */ }
    }
    positionSelectMenu(fieldEl);
    const nodes = selectNodes(fieldEl);
    const target = position === 'last'
      ? nodes[nodes.length - 1]
      : (nodes.find(node => node.getAttribute('aria-selected') === 'true') || nodes[0]);
    target?.focus();
    target?.scrollIntoView({ block: 'nearest' });
  }

  function moveSelectFocus(fieldEl, delta) {
    const nodes = selectNodes(fieldEl);
    if (!nodes.length) return;
    const index = nodes.indexOf(document.activeElement);
    const next = index === -1 ? (delta > 0 ? 0 : nodes.length - 1) : (index + delta + nodes.length) % nodes.length;
    nodes[next].focus();
    nodes[next].scrollIntoView({ block: 'nearest' });
  }

  function commitSelectOption(option) {
    const fieldEl = option.closest('.select-field');
    const name = fieldEl.dataset.field;
    closeSelect(fieldEl);
    setSelectValue(name, option.dataset.value);
    fieldEl.querySelector('.select-trigger').focus();
  }

  // --- Native select upgrade -----------------------------------------------
  // The app shipped two kinds of selection UI: the combobox above, and about
  // twenty native <select> elements (filter bar, study log, settings, project
  // phases, time pickers). The native ones open an OS popup that ignores the
  // theme, uses a different font and radius on every platform, and breaks the
  // one-scale rule the rest of the UI follows. Instead of rewriting every call
  // site, each native <select> is kept as the value source (so .value, .options
  // and change listeners behave exactly as before) and gets the same button +
  // listbox UI as the forms. A MutationObserver upgrades selects that views
  // render later, so dynamically built panels are covered too.
  const nativeSelectValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  let nativeSelectSeq = 0;

  function nativeSelectLabel(select) {
    const explicit = (select.getAttribute('aria-label') || '').trim();
    if (explicit) return explicit;
    const labels = select.labels ? [...select.labels] : [];
    const label = labels.find(item => item.textContent.trim()) || select.closest('label');
    if (label) {
      // A wrapper label's textContent also contains every option string, so read
      // the caption span first, then the label's own text nodes.
      const caption = label.querySelector(':scope > span');
      if (caption && caption.textContent.trim()) return caption.textContent.trim();
      const direct = [...label.childNodes]
        .filter(node => node.nodeType === 3)
        .map(node => node.textContent)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (direct) return direct;
      const clone = label.cloneNode(true);
      clone.querySelectorAll('select,.ui-select,input,textarea,button').forEach(node => node.remove());
      const text = clone.textContent.replace(/\s+/g, ' ').trim();
      if (text) return text;
    }
    return (select.getAttribute('title') || '').trim();
  }

  function nativeSelectOptionNodes(select) {
    return [...select.options].map((option, index) => {
      const value = option.value;
      return `<li role="option" tabindex="-1" data-value="${escapeHTML(value)}" data-index="${index}" aria-selected="${String(option.selected)}"${option.disabled ? ' aria-disabled="true"' : ''}><span>${escapeHTML(option.label || option.textContent)}</span><svg class="select-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 13 4 4 10-10"/></svg></li>`;
    }).join('');
  }

  function syncNativeSelect(select) {
    const state = select._uiSelect;
    if (!state) return;
    const selected = select.options[select.selectedIndex];
    state.value.textContent = selected ? (selected.label || selected.textContent) : '—';
    state.trigger.disabled = select.disabled;
    if (!select.disabled) state.trigger.removeAttribute('disabled');
    state.menu.innerHTML = nativeSelectOptionNodes(select);
  }

  function closeNativeSelect(state, restoreFocus = false) {
    state.root.classList.remove('is-open');
    state.trigger.setAttribute('aria-expanded', 'false');
    if (state.menu.matches?.(':popover-open')) state.menu.hidePopover();
    state.menu.hidden = true;
    state.menu.style.removeProperty('top');
    state.menu.style.removeProperty('bottom');
    if (restoreFocus) state.trigger.focus();
  }

  function closeOtherNativeSelects(except) {
    for (const open of $$('.ui-select.is-open')) {
      if (open !== except) closeNativeSelect(open._uiSelect);
    }
  }

  function positionNativeMenu(state) {
    const rect = state.trigger.getBoundingClientRect();
    const width = Math.min(Math.max(rect.width, 180), window.innerWidth - 16);
    state.menu.style.width = width + 'px';
    state.menu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + 'px';
    state.menu.style.right = 'auto';
    const below = window.innerHeight - rect.bottom;
    const openUp = below < 260 && rect.top > below;
    state.menu.style.top = openUp ? 'auto' : (rect.bottom + 6) + 'px';
    state.menu.style.bottom = openUp ? (window.innerHeight - rect.top + 6) + 'px' : 'auto';
  }

  function openNativeSelect(state, focus = 'selected') {
    closeOtherNativeSelects(state.root);
    syncNativeSelect(state.select);
    state.root.classList.add('is-open');
    state.trigger.setAttribute('aria-expanded', 'true');
    state.menu.hidden = false;
    if (typeof state.menu.showPopover === 'function' && !state.menu.matches(':popover-open')) {
      try { state.menu.showPopover(); } catch { /* plain fixed fallback */ }
    }
    positionNativeMenu(state);
    const options = [...state.menu.querySelectorAll('[role="option"]:not([aria-disabled="true"])')];
    const selected = options.find(node => node.getAttribute('aria-selected') === 'true');
    const target = focus === 'last' ? options[options.length - 1] : (selected || options[0]);
    target?.focus();
    target?.scrollIntoView({ block: 'nearest' });
  }

  function commitNativeSelect(state, node) {
    const index = Number(node.dataset.index);
    closeNativeSelect(state);
    if (!Number.isInteger(index)) return;
    const option = state.select.options[index];
    if (!option || option.disabled) return;
    const changed = state.select.selectedIndex !== index;
    state.select.selectedIndex = index;
    syncNativeSelect(state);
    state.trigger.focus();
    if (changed) state.select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function upgradeNativeSelect(select) {
    if (select._uiSelect) return;
    if (select.multiple || select.hidden || select.hasAttribute('aria-hidden')) return;
    if (select.closest('.select-field') || select.closest('.ui-select')) return;
    const id = select.id || ('native-select-' + (++nativeSelectSeq));
    const caption = nativeSelectLabel(select);
    const root = document.createElement('span');
    root.className = 'ui-select';
    root.innerHTML = `<button type="button" class="select-trigger" id="ui-trigger-${id}" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="ui-menu-${id}"${caption ? ` aria-label="${escapeHTML(caption)}"` : ''}><span class="select-value">—</span><svg class="select-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><ul class="select-menu" id="ui-menu-${id}" role="listbox"${caption ? ` aria-label="${escapeHTML(caption)}"` : ''} popover="manual" hidden></ul>`;
    select.parentNode.insertBefore(root, select.nextSibling);
    select.classList.add('ui-select-native');
    select.setAttribute('aria-hidden', 'true');
    select.tabIndex = -1;
    if (!select.id) select.id = id;
    // Every associated label (wrapper or `<label for>`) must point at the visible
    // control; left on the hidden select, clicking the caption would do nothing.
    for (const associated of (select.labels ? [...select.labels] : [])) {
      associated.htmlFor = 'ui-trigger-' + id;
    }

    const state = {
      select,
      root,
      trigger: root.querySelector('.select-trigger'),
      value: root.querySelector('.select-value'),
      menu: root.querySelector('.select-menu')
    };
    /** @type {any} */ (select)._uiSelect = state;
    /** @type {any} */ (root)._uiSelect = state;

    // Programmatic `select.value = x` must refresh the button, otherwise views
    // that restore a filter would show the old label over the new value.
    Object.defineProperty(select, 'value', {
      configurable: true,
      enumerable: true,
      get() { return nativeSelectValue.get.call(this); },
      set(next) { nativeSelectValue.set.call(this, next); syncNativeSelect(this); }
    });

    // Option lists are rebuilt in place by the views (study subjects, project
    // phases, priority levels). Rebuild the listbox for any such change.
    const observer = new MutationObserver(() => syncNativeSelect(select));
    observer.observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'label', 'selected', 'value'] });
    root.addEventListener('click', event => {
      if (/** @type {Element} */ (event.target).closest('[role="option"]')) return;
      if (state.root.classList.contains('is-open')) closeNativeSelect(state, true);
      else openNativeSelect(state);
    });
    state.menu.addEventListener('click', event => {
      const node = /** @type {Element} */ (event.target).closest('[role="option"]');
      if (!node) return;
      // Several selects sit inside a <label>. The label forwards a click on any
      // descendant to the labelled control, so picking an option would bounce a
      // second click onto the trigger and reopen the list we just closed.
      event.preventDefault();
      commitNativeSelect(state, node);
    });
    state.menu.addEventListener('keydown', event => {
      const key = /** @type {KeyboardEvent} */ (event);
      const nodes = /** @type {HTMLElement[]} */ ([...state.menu.querySelectorAll('[role="option"]:not([aria-disabled="true"])')]);
      const index = nodes.indexOf(/** @type {HTMLElement} */ (document.activeElement));
      if (key.key === 'ArrowDown' || key.key === 'ArrowUp') {
        key.preventDefault();
        const step = key.key === 'ArrowDown' ? 1 : -1;
        const next = index === -1 ? (step > 0 ? 0 : nodes.length - 1) : (index + step + nodes.length) % nodes.length;
        nodes[next]?.focus();
      } else if (key.key === 'Home' || key.key === 'End') {
        key.preventDefault();
        nodes[key.key === 'Home' ? 0 : nodes.length - 1]?.focus();
      } else if (key.key === 'Enter' || key.key === ' ') {
        key.preventDefault();
        const active = /** @type {HTMLElement} */ (document.activeElement);
        if (active.matches?.('[role="option"]')) commitNativeSelect(state, active);
      } else if (key.key === 'Escape') {
        key.preventDefault();
        closeNativeSelect(state, true);
      } else if (key.key === 'Tab') {
        closeNativeSelect(state);
      }
    });
    state.trigger.addEventListener('keydown', event => {
      const key = /** @type {KeyboardEvent} */ (event);
      if (key.key === 'ArrowDown' || key.key === 'ArrowUp' || key.key === 'Enter' || key.key === ' ') {
        key.preventDefault();
        openNativeSelect(state, key.key === 'ArrowUp' ? 'last' : 'selected');
      } else if (key.key === 'Escape') {
        closeNativeSelect(state, true);
      }
    });
    syncNativeSelect(select);
  }

  /** @param {Document | Element} [scope] */
  function upgradeNativeSelects(scope = document) {
    for (const select of scope.querySelectorAll('select')) upgradeNativeSelect(select);
  }

  function installNativeSelectUpgrades() {
    upgradeNativeSelects(document);
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const raw of record.addedNodes) {
          if (raw.nodeType !== 1) continue;
          const node = /** @type {Element} */ (raw);
          if (node.tagName === 'SELECT') upgradeNativeSelect(/** @type {HTMLSelectElement} */ (node));
          else if (node.querySelectorAll) upgradeNativeSelects(node);
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('click', event => {
      for (const open of $$('.ui-select.is-open')) {
        if (!open.contains(event.target)) closeNativeSelect(open._uiSelect);
      }
    }, true);
    let frame = 0;
    const reposition = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        for (const open of $$('.ui-select.is-open')) positionNativeMenu(open._uiSelect);
      });
    };
    window.addEventListener('resize', reposition, { passive: true });
    document.addEventListener('scroll', reposition, { passive: true, capture: true });
  }
  window.K18UI = window.K18UI || {};
  window.K18UI.forms = Object.freeze({
    formField, selectField, selectNodes, selectValueOf,
    selectMarkup, formSection, jalaliDateHint, field, setFieldDisabled, setFieldHint, setSelectValue, setSelectOptions, closeSelect, closeAllSelects, positionSelectMenu, openSelect, moveSelectFocus, commitSelectOption, nativeSelectLabel, nativeSelectOptionNodes, syncNativeSelect, closeNativeSelect, closeOtherNativeSelects, positionNativeMenu, openNativeSelect, commitNativeSelect, upgradeNativeSelect, upgradeNativeSelects, installNativeSelectUpgrades
  });
})();
