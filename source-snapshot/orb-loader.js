/* K18OS boot screen.
 *
 * The first screen: the emblem, the maker's mark under it, the wordmark and a
 * symmetric wave that moves while the app settles. It reports the three real
 * steps instead of a made-up percentage, it can be dismissed with a click, the
 * skip button or Escape, and it is shorter on a return visit in the same
 * session. The design and its timings mirror the Article Finder boot screen.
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
  const marks = document.getElementById('bootMarks');
  const wave = document.getElementById('bootWave');
  const skip = document.getElementById('bootSkip');
  const recovery = document.getElementById('splashRecovery');
  const retry = document.getElementById('splashRetry');
  const SEEN_KEY = 'k18os-boot-seen';
  const STAGES = ['بارگذاری نشان‌ها', 'آماده‌سازی فونت', 'آماده‌سازی فضای کاری'];
  const MIN_VISIBLE_MS = 250;
  const BOOT_TIMEOUT_MS = 8000;
  const REDUCED = window.matchMedia?.('(prefers-reduced-motion: reduce)');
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
  function paint() {
    const stage = Math.min(done, STAGES.length - 1);
    // The splash carries no caption: the brand moment stays quiet and the stage
    // is announced to assistive tech only, through the progressbar's value text.
    const label = done >= STAGES.length ? 'آماده' : STAGES[stage];
    progress?.setAttribute('aria-valuetext', label);
  }
  function setDone(value) {
    if (value <= done) return;
    done = value;
    paint();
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
      announceReady();
    }, REDUCED?.matches ? 0 : 320);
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
    window.setTimeout(reveal, REDUCED?.matches ? 0 : wait);
  }
  function maybeClose() {
    if (dwellElapsed && appReady) close();
  }

  // The emblem and the maker badge are two separate files; hold both back until
  // both have decoded, so the two marks arrive as one block, not one after the
  // other.
  if (marks) marks.style.opacity = '0';
  const images = Array.from(splash.querySelectorAll('img'));
  Promise.all(
    images.map(image => (image.decode ? image.decode().catch(() => undefined) : Promise.resolve())),
  ).then(() => {
    if (marks) marks.style.opacity = '1';
    setDone(Math.max(done, 1));
  });

  const fonts = 'fonts' in document
    ? document.fonts.ready.catch(() => undefined)
    : Promise.resolve();
  fonts.then(() => setDone(Math.max(done, 2)));

  // First visit keeps the brand moment; a later visit in the same session gets
  // out of the way. Escape, a click or the skip button ends it early.
  const dwell = REDUCED?.matches ? 600 : seenBefore() ? 3000 : 6000;
  const dwellTimer = window.setTimeout(() => {
    dwellElapsed = true;
    setDone(STAGES.length);
    maybeClose();
  }, dwell);

  // Any deliberate gesture dismisses the splash. Escape is announced to screen
  // readers too, so the gesture is not mouse-only.
  // Only Escape dismisses the splash. Enter and Space belong to the focused
  // control, so a keyboard user who tabs to the skip button must not have the
  // key swallowed by a global shortcut first.
  const onKey = event => {
    if (event.key === 'Escape') close();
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

  if (wave) wave.classList.toggle('is-still', Boolean(REDUCED?.matches));
  paint();
})();
