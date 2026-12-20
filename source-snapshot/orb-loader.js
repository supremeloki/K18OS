/* K18OS boot screen — the signal splash.
 *
 * Ported from splash-v2 (direction B, "Signal"): a scanning ring field, the
 * emblem assembling out of twelve strips, the maker plate, the wordmark and a
 * three-stage rail. It reports the three real things the boot waits for instead
 * of a made-up percentage, it can be dismissed with any key, a click or the exit
 * hint, and it leaves sooner on a return visit in the same session.
 *
 * The file name is historical: it used to paint the ThinkingOrbs canvas. The
 * build keeps it as its own leading script so the splash paints before the
 * application kernel is parsed.
 */
(() => {
  'use strict';
  const splash = document.getElementById('appSplash');
  if (!splash) return;
  const progress = document.getElementById('bootProgress');
  const stageText = document.getElementById('bootStageText');
  const arc = document.getElementById('bArc');
  const skip = document.getElementById('bootSkip');
  const recovery = document.getElementById('splashRecovery');
  const retry = document.getElementById('splashRetry');
  /** @type {HTMLElement | null} */
  const shell = document.querySelector('.app');
  const SEEN_KEY = 'k18os-boot-seen';
  const STAGES = ['بارگذاری نشان‌ها', 'آماده‌سازی فونت', 'آماده‌سازی فضای کاری'];
  const READY = 'آماده';
  const MIN_VISIBLE_MS = 250;
  const BOOT_TIMEOUT_MS = 8000;
  const REDUCED = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const startedAt = performance.now();
  let done = 0;
  let appReady = false;
  let dwellElapsed = false;
  let leaving = false;
  let finished = false;
  let bootTimer = 0;

  function seenBefore() {
    try {
      return window.sessionStorage.getItem(SEEN_KEY) === '1';
    } catch {
      return false;
    }
  }
  function markSeen() {
    try {
      window.sessionStorage.setItem(SEEN_KEY, '1');
    } catch {
      // Private mode with storage blocked: the splash simply shows in full again.
    }
  }

  // The rail is the visible progress; the value text and the hidden status line
  // are what a screen reader hears, so both move together.
  function paint() {
    const stage = Math.min(done, STAGES.length - 1);
    const label = done >= STAGES.length ? READY : STAGES[stage];
    splash.dataset.stage = String(done);
    if (progress) {
      progress.setAttribute('aria-valuenow', String(done));
      progress.setAttribute('aria-valuetext', label);
    }
    if (stageText && stageText.textContent !== label) stageText.textContent = label;
    if (arc) arc.style.strokeDashoffset = String(1 - Math.min(done, STAGES.length) / STAGES.length);
  }
  function setDone(value) {
    if (value <= done) return;
    done = value;
    paint();
  }

  // The ring field and the wide arcs are drawn once, on the client, so the
  // document keeps a single small SVG instead of ~200 hand-written nodes.
  function buildField() {
    const NS = 'http://www.w3.org/2000/svg';
    const geo = document.getElementById('bbGeo');
    if (geo && !geo.childElementCount) {
      const add = (tag, attrs) => {
        const el = document.createElementNS(NS, tag);
        for (const key in attrs) el.setAttribute(key, attrs[key]);
        geo.appendChild(el);
      };
      const cx = 416;
      const cy = 412;
      [118, 182, 246, 312, 382, 456, 534, 616].forEach((r, i) => {
        const attrs = { cx, cy, r, fill: 'none', 'stroke-width': i % 2 ? '.7' : '1' };
        if (i % 3 === 2) attrs['stroke-dasharray'] = '1 10';
        add('circle', attrs);
      });
      for (let i = 0; i < 72; i++) {
        const a = ((i * 5 - 90) * Math.PI) / 180;
        const major = i % 6 === 0;
        add('line', {
          x1: (cx + Math.cos(a) * 246).toFixed(1),
          y1: (cy + Math.sin(a) * 246).toFixed(1),
          x2: (cx + Math.cos(a) * (major ? 263 : 255)).toFixed(1),
          y2: (cy + Math.sin(a) * (major ? 263 : 255)).toFixed(1),
          'stroke-width': major ? '1.2' : '.7',
        });
      }
      add('line', { x1: 0, y1: cy, x2: 1440, y2: cy, 'stroke-width': '.8', 'stroke-dasharray': '1 11' });
      add('line', { x1: cx, y1: 26, x2: cx, y2: 874, 'stroke-width': '.8', 'stroke-dasharray': '1 11' });
      [-135, -45, 45, 135].forEach(deg => {
        const a = (deg * Math.PI) / 180;
        add('circle', {
          cx: (cx + Math.cos(a) * 382).toFixed(1),
          cy: (cy + Math.sin(a) * 382).toFixed(1),
          r: 2.4,
          fill: 'currentColor',
          stroke: 'none',
        });
      });
      for (let y = 90; y < 860; y += 38) {
        const major = (y - 90) % 152 === 0;
        add('line', { x1: 54, y1: y, x2: 54 + (major ? 13 : 6), y2: y, 'stroke-width': major ? '1' : '.7' });
        add('line', { x1: 1386 - (major ? 13 : 6), y1: y, x2: 1386, y2: y, 'stroke-width': major ? '1' : '.7' });
      }
    }
    const rings = document.getElementById('bbRings');
    if (rings && !rings.childElementCount) {
      [[620, 418], [790, 530], [980, 656], [1190, 796], [1420, 950]].forEach(([rx, ry], i) => {
        const el = document.createElementNS(NS, 'ellipse');
        el.setAttribute('cx', '720');
        el.setAttribute('cy', '450');
        el.setAttribute('rx', String(rx));
        el.setAttribute('ry', String(Math.min(ry, 900)));
        el.setAttribute('stroke-width', i % 2 ? '.65' : '1');
        if (i % 2) el.setAttribute('stroke-dasharray', '2 13');
        rings.appendChild(el);
      });
    }
  }

  // Twelve strips each show one band of the same image; the CSS animation moves
  // them into place. Their height follows the live emblem box, so they land on
  // any viewport and after a rotation.
  function layoutSlices() {
    const box = document.getElementById('bootEmblem');
    if (!box) return;
    const slices = box.querySelectorAll('.b-slice');
    const size = Math.round(box.clientWidth);
    if (!size || !slices.length) return;
    const h = size / slices.length;
    Array.prototype.forEach.call(slices, (el, i) => {
      el.style.top = (i * h).toFixed(2) + 'px';
      el.style.height = h.toFixed(2) + 'px';
      el.style.backgroundSize = size + 'px ' + size + 'px';
      el.style.backgroundPosition = '0 ' + (-i * h).toFixed(2) + 'px';
    });
  }

  function reveal() {
    if (finished) return;
    finished = true;
    window.clearTimeout(bootTimer);
    cleanup();
    document.body.classList.remove('app-booting');
    splash.classList.add('boot-screen--leaving');
    window.setTimeout(() => {
      splash.remove();
      if (shell) {
        shell.inert = false;
        shell.removeAttribute('aria-hidden');
      }
      announceReady();
    }, REDUCED && REDUCED.matches ? 0 : 420);
  }
  // The splash is a live region, so removing it takes the announcement with it.
  // Moving focus to the main landmark would say "ready" but it also jumps past
  // the skip link, which must stay the first Tab stop in a fresh document. A
  // short-lived hidden status region says the same thing without moving focus.
  function announceReady() {
    if (document.getElementById('bootReadyStatus')) return;
    const status = document.createElement('p');
    status.id = 'bootReadyStatus';
    status.className = 'sr-only';
    status.setAttribute('role', 'status');
    status.textContent = 'برنامه آماده است';
    document.body.appendChild(status);
    window.setTimeout(() => status.remove(), 4000);
  }
  function close() {
    if (leaving || finished) return;
    leaving = true;
    markSeen();
    setDone(STAGES.length);
    const wait = Math.max(0, MIN_VISIBLE_MS - (performance.now() - startedAt));
    window.setTimeout(reveal, REDUCED && REDUCED.matches ? 0 : wait);
  }
  function maybeClose() {
    if (dwellElapsed && appReady) close();
  }

  // The emblem, the maker badge and the display face are three separate files.
  // The first stage does not advance until both images have decoded, so the two
  // marks arrive as one block and the strips never animate against a blank box.
  const emblemReady = new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const decoded = img.decode ? img.decode() : Promise.resolve();
      decoded.then(() => resolve(true), () => resolve(true));
    };
    img.onerror = () => resolve(true);
    img.src = 'icon.svg';
  });
  const badge = /** @type {HTMLImageElement | null} */ (splash.querySelector('.b-badge'));
  const badgeReady = badge && badge.decode ? badge.decode().catch(() => undefined) : Promise.resolve();
  Promise.all([emblemReady, badgeReady]).then(() => setDone(Math.max(done, 1)));

  const fonts = 'fonts' in document ? document.fonts : null;
  const fontsReady = fonts
    ? Promise.all([fonts.load('1em Archivo').catch(() => undefined), fonts.load('1em Paladins').catch(() => undefined), fonts.ready]).catch(() => undefined)
    : Promise.resolve();
  fontsReady.then(() => setDone(Math.max(done, 2)));

  // Stage three is the first painted frame of the assembled emblem, not a timer.
  /** @type {Promise<void>} */
  const painted = new Promise(resolve => {
    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    if (window.requestAnimationFrame) window.requestAnimationFrame(() => window.requestAnimationFrame(settle));
    window.setTimeout(settle, 180);
  });
  painted.then(() => setDone(STAGES.length));

  // First visit keeps the brand moment; a later visit in the same session gets
  // out of the way. Any key, a click or the exit hint ends it early.
  const dwell = REDUCED && REDUCED.matches ? 600 : seenBefore() ? 2310 : 5060;
  splash.dataset.visit = seenBefore() ? 'repeat' : 'first';
  const dwellTimer = window.setTimeout(() => {
    dwellElapsed = true;
    setDone(STAGES.length);
    maybeClose();
  }, dwell);

  // Only modifier keys, function keys and the browser's own controls are left
  // alone: anything a user presses to say "enough" dismisses the splash.
  const onKey = event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'AltGraph', 'Tab'].includes(event.key)) return;
    close();
  };
  const onClick = () => close();
  window.addEventListener('keydown', onKey);
  window.addEventListener('pointerdown', onClick);
  skip?.addEventListener('click', close);
  retry?.addEventListener('click', () => window.location.reload());

  bootTimer = window.setTimeout(() => {
    if (finished || leaving) return;
    // Boot stalled: never leave the shell hidden behind a splash the user
    // cannot dismiss.
    window.clearTimeout(dwellTimer);
    document.body.classList.remove('app-booting');
    if (recovery) recovery.hidden = false;
    splash.classList.add('boot-stalled');
    // The visible recovery panel is useless to a keyboard or screen-reader user
    // if focus stays on the document. Send it to the one control that recovers.
    retry?.focus({ preventScroll: true });
  }, BOOT_TIMEOUT_MS);

  const cleanup = () => {
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('pointerdown', onClick);
    window.removeEventListener('resize', layoutSlices);
  };

  window.K18Splash = {
    finish() {
      if (finished) return;
      appReady = true;
      // Time-to-interactive is when the app is usable behind the splash, not
      // when the deliberate brand dwell ends. The perf gate reads this marker.
      window.__k18osReady = true;
      maybeClose();
    },
    dismiss: close,
  };

  window.addEventListener('resize', layoutSlices, { passive: true });
  // The shell is painted but not reachable while the splash owns the screen.
  if (shell) {
    shell.inert = true;
    shell.setAttribute('aria-hidden', 'true');
  }
  buildField();
  layoutSlices();
  paint();
})();
