'use strict';

// Small, dependency-free plumbing shared by every UI module.
//
// Why this file exists: the shell used to own its helpers, so nothing else could
// be split out without copying them. These functions are pure (a value in, a
// string out) or a one-line DOM lookup, so they can live before anything else
// loads and be used by every view without a circular dependency. Anything that
// reads or writes workspace state stays in the shell on purpose.
(() => {
  const Core = window.K18Core;
  if (!Core) throw new Error('K18OS Core must load before the UI runtime');

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const fa = value => new Intl.NumberFormat('fa-IR').format(Number(value) || 0);
  // One timestamp format for every record this app writes.
  const nowISO = () => new Date().toISOString();

  function escapeHTML(value = '') {
    return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  }

  function jalaliDate(date) {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'long', day: 'numeric' }).format(date);
  }

  function makeId(prefix = 'id') {
    if (window.crypto?.randomUUID) return `${prefix}-${crypto.randomUUID()}`;
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function empty(message, sub = '') {
    return `<div class="empty"><strong>${escapeHTML(message)}</strong>${sub ? `<span>${escapeHTML(sub)}</span>` : ''}</div>`;
  }

  // Every text sink in the app goes through one of these two helpers, so a new
  // view cannot accidentally interpolate a user string without escaping it.
  const html = (strings, ...values) => strings.reduce(
    (out, text, index) => out + text + (index < values.length ? escapeHTML(values[index]) : ''),
    ''
  );

  // A palette swap is a jump, not a fade: while the class is on the root no
  // colour transition can pair the outgoing text colour with the incoming
  // surface, which is a real low-contrast frame rather than a resting state.
  function swapTheme(theme) {
    const root = document.documentElement;
    root.classList.add('theme-switching');
    root.dataset.theme = theme;
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')));
  }

  window.K18Shell = Object.freeze({
    $, $$, fa, escapeHTML, jalaliDate, makeId, empty, html, swapTheme, nowISO,
    faDigits: Core.faDigits,
    localISO: Core.localISO
  });
})();
