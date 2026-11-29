/* ThinkingOrbs — Composing design, browser Canvas port.
 * Geometry adapted from haplollc/ThinkingOrbs (MIT).
 * Original design/engine: Jakub Antalik. See THIRD_PARTY_NOTICES.md.
 * .composing regular preset: 12 lanes × 44 segments + 38 ghost dots.
 */
(() => {
  'use strict';
  const canvas = document.getElementById('thinkingOrb');
  const splash = document.getElementById('appSplash');
  if (!canvas || !splash) return;
  const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
  if (!ctx) return;
  const SIZE = 300, DPR = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = SIZE * DPR; canvas.height = SIZE * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const TAU = Math.PI * 2, R = SIZE * 0.39;
  const CAM_TILT = 0.3, BAND_TILT = 0.55;
  const LANES = 12, SEGS = 44, GHOSTS = 38, MID = (LANES - 1) / 2;
  const BASE_RADIUS = 1.1 * 0.85, DEPTH_RADIUS = 1.7 * 0.85;
  const REDUCED = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const MIN_VISIBLE_MS = 900;
  const BOOT_TIMEOUT_MS = 8000;
  const splashStartedAt = performance.now();
  let raf = 0, startedAt = 0, finished = false, finishing = false, finishTimer = 0, bootTimer = 0;
  const fibonacci = (i, n) => {
    const golden = Math.PI * (3 - Math.sqrt(5));
    const y = 1 - (2 * (i + 0.5)) / n, radial = Math.sqrt(1 - y * y), angle = i * golden;
    return [radial * Math.cos(angle), y, radial * Math.sin(angle)];
  };
  const project = (x, y, z) => {
    const st = Math.sin(CAM_TILT), ct = Math.cos(CAM_TILT);
    const y1 = y * ct - z * st, z2 = y * st + z * ct;
    return [SIZE / 2 + x, SIZE / 2 - y1, z2];
  };
  function frame(t) {
    const dots = [];
    for (let i = 0; i < GHOSTS; i++) {
      const d = fibonacci(i, GHOSTS), [x, y, z] = project(d[0] * R, d[1] * R, d[2] * R);
      const depth = (z / R + 1) / 2;
      dots.push({x,y,z,r:.8,white:.78,a:.1+.22*depth,order:i});
    }
    const vy = Math.cos(BAND_TILT), vz = Math.sin(BAND_TILT);
    const ny = -Math.sin(BAND_TILT), nz = Math.cos(BAND_TILT);
    for (let w = 0; w < LANES; w++) {
      const laneOffset = (w - MID) * .075, edge = Math.abs(w - MID) / Math.max(1, MID);
      for (let k = 0; k < SEGS; k++) {
        const angle = k / SEGS * TAU;
        const wobble = .16*Math.sin(angle*3-t*1.7+w*.22)+.07*Math.sin(angle*5+t*1.1);
        const off = laneOffset + wobble, x = Math.cos(angle);
        const y = vy*Math.sin(angle)+ny*off, z = vz*Math.sin(angle)+nz*off;
        const length = Math.sqrt(x*x+y*y+z*z);
        const [px,py,pz] = project(x/length*R,y/length*R,z/length*R);
        const depth = (pz/R+1)/2;
        dots.push({x:px,y:py,z:pz,r:Math.max(.3,(BASE_RADIUS+DEPTH_RADIUS*depth)*(1-.25*edge)),white:.52-.44*depth+.18*edge,a:.4+.6*depth,order:GHOSTS+w*SEGS+k});
      }
    }
    return dots.filter(d=>d.a>=.02).sort((a,b)=>a.z-b.z||a.order-b.order);
  }
  function draw(t) {
    ctx.clearRect(0,0,SIZE,SIZE);
    for (const d of frame(t)) {
      const channel = Math.round(Math.max(0,Math.min(1,1-d.white))*255);
      ctx.globalAlpha=d.a; ctx.fillStyle=`rgb(${channel} ${channel} ${channel})`;
      ctx.beginPath(); ctx.arc(d.x,d.y,d.r,0,TAU); ctx.fill();
    }
    ctx.globalAlpha=1;
  }
  function tick(now) {
    if (finished||document.hidden) return;
    if (!startedAt) startedAt=now;
    draw((now-startedAt)/1000*2.34);
    raf=window.requestAnimationFrame(tick);
  }
  function start() {
    if (finished) return;
    window.cancelAnimationFrame(raf);
    if (REDUCED?.matches) { draw(.6); return; }
    startedAt=0; raf=window.requestAnimationFrame(tick);
  }
  function stop() { window.cancelAnimationFrame(raf); raf=0; }
  document.addEventListener('visibilitychange',()=>document.hidden?stop():start());
  REDUCED?.addEventListener?.('change',start);
  start();
  const retryButton = document.getElementById('splashRetry');
  retryButton?.addEventListener('click', () => window.location.reload());
  bootTimer = window.setTimeout(() => {
    if (finished || finishing) return;
    // Boot stalled: never leave the shell hidden behind a splash the user cannot dismiss.
    document.body.classList.remove('app-booting');
    const recovery = document.getElementById('splashRecovery');
    if (recovery) recovery.hidden = false;
    splash.classList.add('boot-stalled');
  }, BOOT_TIMEOUT_MS);
  window.K18Splash={finish(){
    if(finished || finishing) return;
    finishing = true;
    window.clearTimeout(bootTimer);
    const elapsed = performance.now() - splashStartedAt;
    const remaining = Math.max(0, MIN_VISIBLE_MS - elapsed);
    finishTimer = window.setTimeout(() => {
      if (finished) return;
      finished = true;
      stop();
      // Reveal after a full layout frame so boot-time reflow cannot reach the
      // user as a visible layout shift, without delaying the first app paint.
      // The timer is a failsafe for background tabs where rAF is throttled.
      let revealed = false;
      const reveal = () => {
        if (revealed) return;
        revealed = true;
        document.body.classList.remove('app-booting');
        splash.classList.add('is-leaving');
        window.setTimeout(() => splash.remove(), 320);
      };
      window.requestAnimationFrame(() => window.requestAnimationFrame(reveal));
      window.setTimeout(reveal, 600);
    }, remaining);
  }};
})();
