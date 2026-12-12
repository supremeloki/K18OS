'use strict';

// Pure view math and link safety, extracted from the app shell.
//
// Why this file exists: these functions used to live inside app.js's closure.
// The shell is 3,800 lines and the linter's ratchet is the only thing stopping
// it from growing; every value that is a function of its arguments alone
// belongs in a module with its own tests, so the shell keeps state and wiring
// and nothing else. Nothing here reads DOM, storage or workspace state.
//
// The dependency is one string escaper, taken from K18Shell at call time (the
// runtime loads first). In Node the tests pass their own escaper, so this file
// has no load-order requirement for unit testing.
(() => {
  const root = globalThis;

  function escape(value) {
    const shell = root.K18Shell;
    if (shell && typeof shell.escapeHTML === 'function') return shell.escapeHTML(value);
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * A stored URL is only rendered when it parses and its scheme is http(s).
   * `javascript:` and `data:` links are the reason this is not a truthiness
   * check: both are valid URLs and both execute when clicked.
   */
  function safeExternalHref(value = '') {
    const raw = String(value || '').trim();
    if (!raw) return '';
    try {
      const parsed = new URL(raw);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : '';
    } catch { return ''; }
  }

  function externalAnchor(value, label) {
    const href = safeExternalHref(value);
    if (!href) return '';
    return '<a class="resource-link" href="' + escape(href) + '" target="_blank" rel="noopener noreferrer">' +
      escape(label) + '</a>';
  }

  /** The six chart tokens, cycling; an index of -3 or 1e9 still yields a token. */
  function chartColor(index = 0) {
    const token = (Math.max(0, Number(index) || 0) % 6) + 1;
    return 'var(--chart-' + token + ', var(--accent))';
  }

  // Only four holidays are fixed on the Jalali calendar; the movable ones need
  // the moon, and guessing them would be worse than showing nothing.
  const FIXED_HOLIDAYS = [
    { month: 1, day: 1, title: 'نوروز' },
    { month: 1, day: 13, title: 'روز طبیعت' },
    { month: 11, day: 22, title: 'پیروزی انقلاب اسلامی' },
    { month: 12, day: 29, title: 'روز ملی‌شدن صنعت نفت' }
  ];

  function holidayFor(parts) {
    if (!parts) return '';
    const hit = FIXED_HOLIDAYS.find(item => item.month === parts.month && item.day === parts.day);
    return hit ? hit.title : '';
  }

  /**
   * Five bins, but a day with any activity never lands in the zero bin: the
   * heatmap's lightest colour must still mean "something happened".
   */
  function activityLevel(value, maximum) {
    if (!value) return 0;
    return Math.max(1, Math.min(5, Math.ceil((value / Math.max(1, maximum)) * 5)));
  }

  /**
   * Where a timed event sits inside the visible day, in pixels.
   * Returns null when the whole event is outside the window, so a 02:00 event
   * on a 08:00–24:00 grid is not drawn as a zero-height sliver at the top.
   */
  function eventPosition(event, options = {}) {
    const parseTime = options.parseTime;
    if (typeof parseTime !== 'function') throw new TypeError('eventPosition needs a parseTime function');
    const slotHeight = Number(options.slotHeight) || 44;
    const startHour = options.startHour == null ? 0 : Number(options.startHour);
    const endHour = options.endHour == null ? 24 : Number(options.endHour);
    const startMinutes = parseTime(event && event.time);
    const duration = Math.max(15, Number(event && event.duration) || 60);
    const visibleStart = startHour * 60;
    const visibleEnd = endHour * 60;
    const clippedStart = Math.max(startMinutes, visibleStart);
    const clippedEnd = Math.min(startMinutes + duration, visibleEnd);
    if (clippedEnd <= clippedStart) return null;
    return {
      top: (clippedStart - visibleStart) / 60 * slotHeight,
      height: Math.max(22, (clippedEnd - clippedStart) / 60 * slotHeight)
    };
  }

  /**
   * The minute under the pointer, snapped to a quarter hour and clamped inside
   * the grid. Takes a rectangle instead of an element: the same function serves
   * a real drag and a keyboard-driven test.
   */
  function timeAtPointer(rect, clientY, options = {}) {
    const startHour = options.startHour == null ? 0 : Number(options.startHour);
    const endHour = options.endHour == null ? 24 : Number(options.endHour);
    const top = Number(rect && rect.top) || 0;
    const height = Number(rect && rect.height) || 0;
    // A detached or zero-height column reports height 0; dividing by it would
    // snap to the end of the day and create a block nobody pointed at.
    if (!height) return startHour * 60;
    const ratio = Math.max(0, Math.min(0.999, (clientY - top) / height));
    const rawMinutes = startHour * 60 + ratio * (endHour - startHour) * 60;
    return Math.max(startHour * 60, Math.min(endHour * 60 - 15, Math.round(rawMinutes / 15) * 15));
  }

  /**
   * A weak validator (`W/"etag"`) is unusable for If-Match, so it is unwrapped
   * to its strong form. Anything that is not a string or is empty becomes null,
   * which the write path treats as "no precondition" rather than "match ''".
   */
  function strongEtag(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    const strong = trimmed.startsWith('W/') ? trimmed.slice(2) : trimmed;
    return strong || null;
  }

  /**
   * Two snapshots that differ only in updatedAt are the same content; a merge
   * that bumps the timestamp must not turn every page load into a cloud write.
   */
  function snapshotFingerprint(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return '';
    const rest = { ...snapshot };
    delete rest.updatedAt;
    return JSON.stringify(rest);
  }

  const api = Object.freeze({
    safeExternalHref, externalAnchor, chartColor,
    holidayFor, activityLevel, eventPosition, timeAtPointer,
    strongEtag, snapshotFingerprint,
    FIXED_HOLIDAYS
  });

  if (typeof module === 'object' && module.exports) module.exports = api;
  root.K18View = api;
})();
