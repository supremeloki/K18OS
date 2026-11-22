const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('index.html');
const app = read('app.js');
const sw = read('sw.js');
const manifest = JSON.parse(read('manifest.webmanifest'));

test('mobile navigation contains exactly five usable main destinations', () => {
  const mobileNav = html.match(/<nav class="mobile-nav"[\s\S]*?<\/nav>/)?.[0] || '';
  const count = (mobileNav.match(/<button\b/g) || []).length;
  assert.equal(count, 5);
  for (const view of ['home', 'execution', 'hub', 'calendar', 'settings']) {
    assert.match(mobileNav, new RegExp(`data-view="${view}"`));
    assert.match(html, new RegExp(`id="view-${view}"`));
  }
  assert.match(app, /const valid = \[[^\]]*'hub'/);
});

test('the main hub links to projects, life domains, graduate exam, and reviews', () => {
  const hubStart = html.indexOf('<section class="view" id="view-hub">');
  const nextView = html.indexOf('<section class="view" id="view-review">', hubStart);
  const hub = hubStart >= 0 && nextView > hubStart ? html.slice(hubStart, nextView) : '';
  assert.ok(hub, 'central hub section should exist');
  for (const target of ['projects', 'domains', 'exam', 'review']) {
    assert.match(hub, new RegExp(`data-(?:go|view)="${target}"`));
  }
  assert.equal((hub.match(/class="hub-section"/g) || []).length, 3);
  assert.match(hub, /hubProjectCount/);
  assert.match(hub, /hubNotesMeta/);
  assert.match(html, /اتاق فرمان کنکور کارشناسی ارشد/);
});

test('manifest is installable and uses subpath-safe relative URLs', () => {
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './index.html');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.dir, 'rtl');
  const icons = manifest.icons;
  assert.ok(icons.some(icon => icon.src === './icon-192.webp' && icon.sizes === '192x192' && icon.type === 'image/webp'));
  assert.ok(icons.some(icon => icon.src === './icon-512.webp' && icon.sizes === '512x512' && icon.type === 'image/webp'));
  for (const icon of icons) assert.ok(fs.existsSync(path.join(root, icon.src.replace(/^\.\//, ''))));
});

test('all app-shell resources required by the service worker exist', () => {
  for (const asset of ['index.html','styles.css','core.js','charts.js','app.js','settings.js','manifest.webmanifest','icon.svg','icon-192.webp','icon-512.webp']) {
    assert.ok(fs.existsSync(path.join(root, asset)), `missing ${asset}`);
    assert.ok(sw.includes(`'./${asset}'`), `service worker does not precache ${asset}`);
  }
});

test('application is local-first and sensitive profile seed text is not shipped', () => {
  assert.match(html, /ذخیره‌سازی/);
  assert.match(html, /همگام‌سازی ابری وجود ندارد/);
  for (const term of ['کوروش','بیمه بیکاری','پرونده اختلاف کار','نازنین']) {
    assert.ok(!app.includes(term) && !html.includes(term), `unexpected private seed term: ${term}`);
  }
});

test('V4.6 starts without seeded projects or life areas', () => {
  assert.match(app, /const projectSeed = \[\]/);
  assert.match(app, /const domainsSeed = \[\]/);
  assert.match(app, /const LEGACY_PROJECT_SEEDS/);
  assert.match(app, /const LEGACY_DOMAIN_SEEDS/);
});

test('Home doughnut charts and empty activity states are data-driven', () => {
  assert.match(html, /analytics-panel--donut/);
  assert.match(app, /function renderDonut/);
  assert.match(app, /state\.tasks\.filter/);
  assert.match(app, /state\.projects\.filter/);
  assert.match(app, /هنوز فعالیتی ثبت نشده/);
  assert.match(app, /هنوز پروژه‌ای ثبت نشده/);
});

test('V4.6 domain create, edit and delete actions are wired', () => {
  assert.match(html, /id="newDomain"/);
  assert.match(app, /openModal\('domain'\)/);
  assert.match(app, /data-edit-domain/);
  assert.match(app, /data-delete-domain/);
});
