const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('index.html');
const app = read('app.js');
const appForms = read('app-forms.js');
const appModalSections = read('app-modal-sections.js');
// The home charts are their own module now: the scheduling and the SVG builds
// that used to sit in app.js are asserted against the file that ships them.
const views = read('views.js');
// The workspace view layer (renders, cards, dialogs, form controls and the
// filters that drive them) is views-app.js; assertions that describe that
// markup read the shell and the module it was moved into.
const viewsApp = read('views-app.js');
const appViews = app + viewsApp;
// Chart markup and its keyboard/pointer contracts live in views.js; assertions
// that describe what ships read both modules so a future move cannot slip by.
const charts = app + views + viewsApp;
// Assertions about dialog markup read both files: the builders moved out of the
// shell, and the contract they describe is the markup that ships.
const dialogs = app + appModalSections;
const appRuntime = read('app-runtime.js');
const core = read('core.js');
const orbLoader = read('orb-loader.js');
const buildScript = read('../vercel-build.sh');
const sw = read('sw.js');
const manifest = JSON.parse(read('manifest.webmanifest'));
const designSystem = read('design-system.css');
const vercelConfig = JSON.parse(read('../vercel.json'));
const rootPackage = JSON.parse(read('../package.json'));

test('mobile navigation contains exactly six usable main destinations', () => {
  const mobileNav = html.match(/<nav class="mobile-nav"[\s\S]*?<\/nav>/)?.[0] || '';
  const count = (mobileNav.match(/<button\b/g) || []).length;
  assert.equal(count, 6);
  for (const view of ['home', 'execution', 'hub', 'plans', 'calendar', 'settings']) {
    assert.match(mobileNav, new RegExp(`data-view="${view}"`));
    assert.match(html, new RegExp(`id="view-${view}"`));
  }
  assert.match(app, /const valid = \[[^\]]*'hub'/);
  const navStart = html.indexOf('<div class="nav-domain-grid">');
  const navEnd = html.indexOf('</div>', navStart);
  const shortcuts = navStart >= 0 && navEnd > navStart ? html.slice(navStart, navEnd) : '';
  assert.equal((shortcuts.match(/data-hub-nav=/g) || []).length, 10);
});

test('the central hub is a ten-category directory with no project names', () => {
  const hubStart = html.indexOf('<section class="view" id="view-hub">');
  const nextView = html.indexOf('<section class="view" id="view-review">', hubStart);
  const hub = hubStart >= 0 && nextView > hubStart ? html.slice(hubStart, nextView) : '';
  assert.ok(hub, 'central hub section should exist');
  const categoryIds = ['technology','career','education','skills','research','health','relationships','legal','finance','life'];
  assert.equal((hub.match(/data-hub-category="/g) || []).length, 10);
  for (const id of categoryIds) assert.ok(hub.includes('data-hub-category="' + id + '"'));
  assert.match(hub, /hub-directory-grid/);
  assert.match(hub, /data-hub-all-domains/);
  assert.doesNotMatch(hub, /hub-section|hubProjectCount|hubNotesMeta/);
  assert.doesNotMatch(hub, /FAVA|SL-AstraCore|NutriPro/i);
  assert.match(html, /اتاق فرمان کنکور کارشناسی ارشد/);
});

test('hub categories filter user-created domains without seeding sample records', () => {
  assert.match(app, /const HUB_CATEGORIES = \[/);
  assert.match(appViews, /function domainCategoryFor/);
  assert.match(appViews, /selectedHubCategory/);
  assert.match(appViews, /data-hub-category/);
  assert.match(appViews, /data-domain-all/);
  assert.match(html, /id="domainContext"/);
  assert.match(appModalSections, /object\.category \|\| (?:deps\.)?domainCategoryFor\(object\)/, 'domain dialog keeps a hub category picker');
  assert.ok(dialogs.includes('name="category" value="${escapeHTML(hub.id)}"'), 'a domain created inside a hub carries that hub, locked');
  assert.ok(app.includes("const domainsSeed = []"));
});



test('project, task, domain, event and research records support safe external links', () => {
  // The filter itself moved to view-logic.js when the shell was split; the
  // contract is that the shell uses it and the module still allows only http(s).
  const viewLogic = read('view-logic.js');
  assert.match(viewLogic, /function safeExternalHref/);
  assert.ok(viewLogic.includes("parsed.protocol === 'https:' || parsed.protocol === 'http:'"));
  assert.ok(viewLogic.includes('rel="noopener noreferrer"'));
  assert.match(app, /const safeExternalHref = View\.safeExternalHref/);
  for (const key of ['repositoryUrl','demoUrl','url']) assert.ok(appViews.includes(key));
  assert.match(appViews, /resourceType/);
  assert.match(appViews, /authors/);
  assert.match(html, /مقاله‌ها، منابع و یادداشت‌ها/);
});

test('weekly planner covers all 24 hours and renders a seven-day detail agenda', () => {
  assert.match(appViews, /const WEEK_START_HOUR = 0/);
  assert.match(appViews, /const WEEK_END_HOUR = 24/);
  assert.ok(app.includes('const eventOccursOn = Core.eventOccursOn;'));
  assert.match(core, /function eventOccursOn/);
  assert.ok(core.includes("event.repeat !== 'weekly'"));
  assert.match(core, /repeatUntil/);
  assert.match(appViews, /function renderWeeklyAgenda/);
  assert.match(html, /id="weekAgenda"/);
  assert.match(html, /id="weekHours"/);
  assert.ok(dialogs.includes("['weekly','هر هفته']"));
  assert.ok(appViews.includes('eventOccursOn(event, date)'));
});


test('weekly calendar uses one consistent 24-hour geometry for its grid and event positions', () => {
  assert.ok(appViews.includes('const SLOT_HEIGHT = 44;'));
  assert.ok(designSystem.includes('--week-hour:44px;'));
  assert.ok(designSystem.includes('--week-hours:24;'));
  assert.ok(designSystem.includes('height:calc(var(--week-hour)*var(--week-hours))'));
  assert.ok(appViews.includes('WEEK_START_HOUR = 0'));
  assert.ok(appViews.includes('WEEK_END_HOUR = 24'));
});

test('weekly calendar supports keyboard entry and external-link errors are attached to their fields', () => {
  assert.match(appViews, /function handleCalendarKeyDown/);
  assert.ok(appViews.includes('tabindex="0"'));
  assert.match(appViews, /addEventListener\('keydown', handleCalendarKeyDown\)/);
  assert.match(appViews, /aria-describedby/);
  assert.match(appViews, /field-error/);
  assert.match(designSystem, /\.field-error/);
});

test('all ten domain shortcuts reference existing SVG symbols', () => {
  const navStart = html.indexOf('<div class="nav-domain-grid">');
  const navEnd = html.indexOf('</div>', navStart);
  const shortcuts = navStart >= 0 && navEnd > navStart ? html.slice(navStart, navEnd) : '';
  const ids = new Set([...html.matchAll(/<symbol id="(i-[^"]+)"/g)].map(match => match[1]));
  const icons = [...shortcuts.matchAll(/<use href="#(i-[^"]+)"/g)].map(match => match[1]);
  assert.equal(icons.length, 10);
  for (const icon of icons) assert.ok(ids.has(icon), 'missing SVG symbol: ' + icon);
});


test('design system honors higher-contrast and reduced-motion preferences', () => {
  assert.match(designSystem, /@media\(prefers-contrast:more\)/);
  assert.match(designSystem, /@media\(prefers-reduced-motion:reduce\)/);
  assert.match(designSystem, /@media\(prefers-reduced-transparency:reduce\)/);
  assert.match(designSystem, /button:active/);
});

test('the dedicated design system stylesheet loads after the base stylesheet', () => {
  const baseIndex = html.indexOf('href="styles.css"');
  const designIndex = html.indexOf('href="design-system.css"');
  assert.ok(baseIndex >= 0 && designIndex > baseIndex);
  assert.ok(sw.includes("'./design-system.css'"));
  assert.ok(buildScript.includes('source-snapshot/design-system.css'));
  assert.ok(buildScript.includes('test -s public/design-system.css'));
});

test('the remaining app sections share solid surfaces, a consistent palette and accessible motion preferences', () => {
  for (const selector of ['.hub-directory-card{','.notification-dialog{','.exam-countdown{','.search-dialog{']) assert.ok(designSystem.includes(selector));
  assert.ok(designSystem.includes('background:var(--surface)'));
  assert.match(designSystem, /@media\(prefers-reduced-motion:reduce\)/);
  assert.match(designSystem, /@media\(prefers-reduced-transparency:reduce\)/);
  assert.ok(designSystem.includes('min-height:44px'));
  assert.ok(designSystem.includes('font-size:var(--fs-section)') && designSystem.includes('--fs-section:17px'),
    'the section step is a token from the type ramp, not a raw 17px literal');
});

test('the boot screen carries the signal splash: emblem, maker mark, rail and three real stages', () => {
  assert.match(html, /id="appSplash"/);
  assert.match(html, /id="bootEmblem"/, 'the emblem is the first thing the splash paints');
  assert.match(html, /class="b-badge" src="mk18-badge\.webp"/, 'the maker badge ships beside the emblem');
  assert.match(html, /Cooked up by/);
  assert.match(html, /MK18\.Dev/);
  assert.match(html, /class="b-wordmark"/);
  assert.equal((html.match(/class="b-rail"/g) || []).length, 1, 'the sequence rail must exist exactly once');
  assert.equal((html.match(/class="b-slice"/g) || []).length, 12, 'the emblem assembles out of twelve strips');
  assert.equal((html.match(/class="b-seg"/g) || []).length, 18, 'three stages, six segments each');
  assert.match(html, /id="bootSkip" aria-label="رد کردن"/, 'the splash is dismissable by pointer and keyboard');
  assert.match(html, /aria-keyshortcuts="Escape"/, 'the exit key is announced, not guessed');
  assert.match(html, /role="progressbar"[^>]*aria-valuemin="0"[^>]*aria-valuemax="3"/, 'the rail is a bounded progressbar');
  assert.ok(html.includes('orb-loader.js'));
  assert.match(orbLoader, /prefers-reduced-motion/);
  assert.match(orbLoader, /'بارگذاری نشان‌ها', 'آماده‌سازی فونت', 'آماده‌سازی فضای کاری'/,
    'the splash reports the three real steps, not a fake percentage');
  assert.match(orbLoader, /\.decode\(\)/, 'both marks must decode before they are shown');
  assert.match(orbLoader, /fonts\.ready/, 'the splash waits for the real webfont, not a timer');
  assert.match(orbLoader, /buildField\(\)/, 'the ring field is drawn once, not shipped as 200 nodes');
  assert.match(orbLoader, /window\.K18Splash = \{/);
  assert.ok(app.includes('if (window.K18Splash) window.K18Splash.finish();'));
  assert.match(orbLoader, /window\.__k18osReady = true/, 'the splash marks the usable-app moment for the perf gate');
  assert.match(app, /window\.__k18osReady = true/, 'a missing splash module must still mark the app usable');
  assert.ok(sw.includes('orb-loader.js'));
  assert.ok(sw.includes('mk18-badge.webp'), 'the maker badge must be part of the offline shell');
  assert.ok(sw.includes('icon.svg'), 'the splash emblem is the product icon and must be part of the offline shell');
  assert.ok(sw.includes('archivo-600.woff2'), 'the splash wordmark face must be part of the offline shell');
  assert.ok(buildScript.includes('source-snapshot/orb-loader.js'), 'production build must copy the boot loader');
  assert.ok(buildScript.includes('test -s public/index.html'));
  assert.ok(buildScript.includes('test -s public/orb-loader.js'));
  assert.ok(buildScript.includes('test -s public/mk18-badge.webp'), 'production build must ship the badge');
  assert.ok(buildScript.includes('id="bootEmblem"') && buildScript.includes('id="bootSkip"'),
    'production build must assert the new splash markup is shipped');
  assert.ok(buildScript.includes('node --check public/orb-loader.js'),
    'the compressed boot script must still parse');
  assert.ok(buildScript.includes("grep -q 'k18os-boot-seen' public/orb-loader.js"),
    'the shipped splash must still remember a return visit');
  assert.ok(buildScript.includes("grep -q 'boot-screen--leaving' public/orb-loader.js"),
    'the shipped splash must still animate its own exit');

  assert.match(sw, /k18os-v6-1-6-0-release-\d+/, 'shell cache must be versioned so updates purge stale assets');
  assert.match(orbLoader, /MIN_VISIBLE_MS = 250/);
  assert.match(orbLoader, /BOOT_TIMEOUT_MS = 8000/);
  assert.match(orbLoader, /SEEN_KEY = 'k18os-boot-seen'/);
  assert.match(orbLoader, /seenBefore\(\) \? 2310 : 5060/, 'a return visit in the same session is shorter');
  assert.match(orbLoader, /REDUCED && REDUCED\.matches \? 600/, 'reduced motion shortens the brand moment');
  assert.match(orbLoader, /const onKey = event => \{/, 'the splash listens for a deliberate key');
  assert.match(orbLoader, /event\.ctrlKey \|\| event\.metaKey \|\| event\.altKey/, 'browser shortcuts are left alone');
  assert.match(orbLoader, /addEventListener\('pointerdown', onClick\)/, 'a deliberate click dismisses the splash');
  assert.doesNotMatch(html, /id="thinkingOrb"/, 'the canvas orb is gone from the splash');
  assert.doesNotMatch(orbLoader, /LANES = 12|SEGS = 44|GHOSTS = 38/, 'the old canvas renderer must not linger');
  assert.match(read('styles.css'), /@font-face\{font-family:'Paladins'[^}]*url\(fonts\/paladins-latin\.woff2\)/,
    'the maker line ships its own subset face instead of borrowing Sora');
  assert.match(read('styles.css'), /\.b-maker\{[^}]*font-family:'Paladins'/);
  assert.match(read('styles.css'), /@font-face\{font-family:'Archivo'[^}]*url\(fonts\/archivo-600\.woff2\)/,
    'the splash wordmark face is self-hosted, not fetched');
  assert.ok(buildScript.includes('test -s public/fonts/paladins-latin.woff2'), 'the build must ship the subset face');
  assert.doesNotMatch(html, /boot-stage-row/, 'the splash prints the brand, not a technical status log');
  assert.match(read('design-system.css'), /\.topbar \.avatar img\{[^}]*border-radius:inherit/,
    'the in-app logo keeps the square tile; only the splash emblem is a circle');
  assert.match(html, /rel="preload" href="fonts\/vazirmatn-arabic\.woff2"/, 'the splash and shell share the self-hosted typefaces');
  assert.match(read('styles.css'), /\.boot-screen\{/);
  assert.match(read('styles.css'), /@keyframes bBeam/, 'the scanning field keeps its motion clock');
  assert.match(read('styles.css'), /@media\(prefers-reduced-motion:reduce\)\{\.boot-screen\{transition:none\}/,
    'reduced motion must not animate the splash');
  assert.doesNotMatch(html, /boot-emblem\.webp/, 'the replaced splash asset must not linger in the document');
  const design = read('design-system.css');
  assert.match(design, /\.modal-backdrop\{z-index:100\}/, 'task dialog must stack above the mobile navigation');
  assert.match(read('styles.css'), /\.mobile-nav\{[\s\S]*?z-index:60/, 'mobile navigation keeps its own layer');
});

test('the splash wordmark face covers every label the splash sets in it', () => {
  // The face is a 39-glyph subset, not a full Latin font. unicode-range states
  // what it can paint, so the labels must stay inside that range: a new label
  // with a fresh character would silently render in Sora at a different weight.
  const styles = read('styles.css');
  const face = styles.match(/font-family:'Archivo'[^}]*unicode-range:([^;}]+)/);
  assert.ok(face, 'the wordmark face declares the range it can paint');
  const ranges = face[1].split(',').map(part => {
    const [, a, b] = part.trim().match(/^U\+([0-9A-Fa-f]+)(?:-([0-9A-Fa-f]+))?$/);
    return [parseInt(a, 16), parseInt(b || a, 16)];
  });
  const covered = cp => ranges.some(([first, last]) => cp >= first && cp <= last);
  const label = name => {
    const match = html.match(new RegExp('class="' + name + '"[^>]*>([\\s\\S]*?)</'));
    assert.ok(match, 'the splash must set ' + name + ' in the wordmark face');
    return match[1].replace(/<[^>]+>/g, '');
  };
  // .b-kicker and .b-cooked are upper-cased by CSS; .b-wordmark is already caps.
  const painted = [label('b-kicker'), label('b-wordmark'), label('b-cooked')].join('').toUpperCase();
  for (const char of painted) {
    assert.ok(covered(char.codePointAt(0)),
      JSON.stringify(char) + ' is set in Archivo but the subset cannot paint it');
  }
  const bytes = fs.statSync(path.join(root, 'fonts/archivo-600.woff2')).size;
  assert.ok(bytes < 3000, 'the wordmark face stays a subset, not a full Latin font (' + bytes + ' B)');
});

test('no later stylesheet cancels the glass button appearance', () => {
  const styles = read('styles.css');
  const design = read('design-system.css');
  const paintedRules = (source, selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return [...source.matchAll(new RegExp(escaped + '\\{[^}]*\\}', 'g'))]
      .map(match => match[0])
      .filter(rule => /background/.test(rule));
  };
  const buttons = paintedRules(styles, '.btn');
  const primary = paintedRules(styles, '.btn.primary');
  assert.ok(buttons.length >= 2, 'the base rule and the glass rule both live in styles.css');
  assert.match(buttons[buttons.length - 1], /--glass-border/, 'the last .btn paint must be the glass one');
  assert.match(primary[primary.length - 1], /#041416/, 'the last .btn.primary paint must be the filled accent one');
  assert.deepEqual(paintedRules(design, '.btn'), [], 'design-system.css must never repaint the button background');
  assert.deepEqual(paintedRules(design, '.btn.primary'), [], 'design-system.css must never repaint the primary action');
  assert.ok(!design.includes('.btn.ghost'), 'the ghost variant belongs to the single .btn source');
});

test('Vercel cloud state API uses the supported Web Fetch export contract', () => {
  const api = read('../api/state.js');
  const rootPackage = JSON.parse(fs.readFileSync(path.resolve(root, '../package.json'), 'utf8'));
  assert.equal(rootPackage.type, 'module');
  assert.ok(api.includes('export default { fetch: handler };'));
  assert.ok(!api.includes('module.exports ='));
  assert.ok(api.includes('new Response('));
});

test('workspace sync uses private cloud storage and preserves local-first writes', () => {
  assert.match(app, /async function syncCloudState\(\)/);
  assert.match(app, /function cloudSnapshot\(\)/);
  assert.match(app, /CLOUD_LOCAL_KEYS/);
  assert.match(app, /If-Match/);
  assert.match(app, /If-None-Match/);
  assert.match(app, /window.addEventListener\('online', syncCloudState\)/);
  assert.match(app, /window.addEventListener\('focus', syncCloudState\)/);
  assert.match(sw, /pathname\.startsWith\('\/api\/'\)/);
  const api = read('../api/state.js');
  assert.match(api, /access: 'private'/);
  assert.match(api, /useCache: false/);
  assert.match(api, /stage = 'blob-get'/);
  assert.match(app, /AbortSignal\.timeout\(10000\)/);
  assert.match(api, /BlobPreconditionFailedError/);
  assert.match(api, /MAX_BYTES/);
  assert.match(api, /function strongValidator/);
  assert.match(api, /const etag = strongValidator\(blob\.blob\.etag\)/);
  assert.match(api, /return json\(\{ state, etag \}, 200, \{ ETag: etag \}\)/);
  assert.match(api, /isPreconditionConflict\(error\)/);
  assert.match(read('view-logic.js'), /function strongEtag/);
  assert.match(app, /const validator = strongEtag\(etag\)/);
  assert.match(read('view-logic.js'), /function snapshotFingerprint/);
  assert.match(app, /let localHadStoredState = false;/);
  assert.ok(app.indexOf('let localHadStoredState = false;') < app.indexOf('let state = loadState();'), 'localHadStoredState must be declared before loadState runs');
  assert.match(app, /localHadStoredState = true;/);
  assert.match(app, /else if \(!hasUserData\(localSnapshot\) \|\| \(localRevision === 0 && !localHadStoredState\)\)/,
    'the cloud may only replace a workspace this device never touched');
  assert.match(html, /فضای ابری خصوصی K18OS/);
});

test('cloud state endpoint is authenticated with a deployment sync key', () => {
  const api = read('../api/state.js');
  assert.match(api, /const MIN_KEY_LENGTH = 24;/);
  assert.match(api, /process\.env\.K18OS_SYNC_KEY/);
  assert.match(api, /createHash\('sha256'\)/);
  assert.match(api, /timingSafeEqual/);
  assert.match(api, /return json\(\{ error: 'Sync API is not configured' \}, 503\)/);
  assert.match(api, /return json\(\{ error: 'A valid sync key is required' \}, 401/);
  assert.match(api, /x-k18os-key/);
  assert.match(api, /WWW-Authenticate/);
  assert.match(api, /Cross-origin writes are not allowed/);
  // Authentication must run before the Blob client is touched, so an
  // unauthenticated caller can never reach storage or learn its existence.
  assert.ok(api.indexOf('configuredSyncKey()') < api.indexOf("stage = 'blob-get'"));
  assert.match(read('storage.js'), /cloudKey: 'k18os\.cloud-key\.v1'/,
    'the sync key name belongs to the storage registry, not to a call site');
  assert.match(app, /Store\.get\('cloudKey'\)/);
  assert.match(app, /const CLOUD_KEY_MIN_LENGTH = 24;/);
  assert.match(app, /'X-K18OS-Key': key/);
  assert.match(api, /Bearer/);
  assert.ok(!app.includes('K18OS_SYNC_KEY'), 'the sync key must never ship in the client bundle');
  assert.match(html, /id="cloudSyncKey"/);
  assert.match(html, /id="saveCloudKey"/);
  assert.match(html, /id="testCloudKey"/);
  assert.match(html, /id="clearCloudKey"/);
});

test('manifest is installable and uses subpath-safe relative URLs', () => {
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.dir, 'rtl');
  const icons = manifest.icons;
  assert.ok(icons.some(icon => icon.src === './icon-192.webp' && icon.sizes === '192x192' && icon.type === 'image/webp'));
  assert.ok(icons.some(icon => icon.src === './icon-512.webp' && icon.sizes === '512x512' && icon.type === 'image/webp'));
  for (const icon of icons) assert.ok(fs.existsSync(path.join(root, icon.src.replace(/^\.\//, ''))));
});

test('all app-shell resources required by the service worker exist', () => {
  for (const asset of ['index.html','styles.css','design-system.css','orb-loader.js','time-engine.js','core.js','execution-engine.js','project-engine.js','data-layer.js','storage.js','life-domain-engine.js','charts.js','glass-fold.js','app.js','notifications.js','settings.js','manifest.webmanifest','icon.svg','icon-180.png','icon-192.webp','icon-512.webp']) {
    assert.ok(fs.existsSync(path.join(root, asset)), `missing ${asset}`);
    assert.ok(sw.includes(`'./${asset}'`), `service worker does not precache ${asset}`);
  }
});

test('iOS install parity: home-screen icon, standalone flags and 16px mobile fields', () => {
  assert.match(html, /<link rel="apple-touch-icon" sizes="180x180" href="icon-180\.png">/, 'iOS needs an opaque 180px home-screen icon');
  assert.match(html, /apple-mobile-web-app-capable" content="yes"/);
  assert.match(html, /apple-mobile-web-app-status-bar-style"/);
  assert.ok(fs.existsSync(path.join(root, 'icon-180.png')), 'icon-180.png must exist');
  assert.match(designSystem, /input:not\(\[type=checkbox\]\)[\s\S]{0,160}font-size:(?:16px|var\(--fs-16\))/, 'phone text fields must reach 16px or iOS zooms the page');
  for (const id of ['reviewWins', 'reviewBlocks', 'reviewStop', 'reviewNext', 'examNotes', 'checkinSummary']) {
    assert.match(html, new RegExp(`id="${id}"[^>]*aria-label=`), `${id} must have an accessible name, not a placeholder alone`);
  }
});

test('application is private cloud sync and sensitive profile seed text is not shipped', () => {
  assert.match(html, /ذخیره‌سازی/);
  assert.match(html, /فضای ابری خصوصی K18OS/);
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

test('the home portfolio chart is a data-driven treemap, not a doughnut', () => {
  assert.match(html, /id="projectDistribution"/);
  assert.match(html, /projectTreemapLegend/);
  assert.match(html, /projectTreemapStatus/);
  assert.match(charts, /function renderProjectTreemap/);
  assert.match(charts, /K18Charts\.layoutTreemap/);
  assert.match(charts, /role="listbox"/);
  assert.match(charts, /sr-only/);
  assert.doesNotMatch(html, /portfolio-panel[^>]*analytics-panel--donut/,
    'the portfolio doughnut was replaced by the treemap');
  assert.match(charts, /state\.tasks\.filter/);
  assert.match(charts, /state\.projects\.filter/);
  assert.match(charts, /هنوز فعالیتی ثبت نشده/);
  assert.match(charts, /پروژه‌ای برای نمایش نیست/);
});

test('Escape clears the treemap cursor even when a re-render dropped focus to <body>', () => {
  // The SVG keeps its own keydown handler, but a ResizeObserver rewrite detaches the
  // focused node for a task; a document-level fallback clears the cursor in that gap
  // and must yield to a modal, the search overlay or an open option list.
  assert.match(views, /function clearTreemapActiveFromDocument\(event\)/);
  assert.match(views, /document\.addEventListener\('keydown', clearTreemapActiveFromDocument\)/);
  const handler = views.slice(views.indexOf('function clearTreemapActiveFromDocument'));
  const body = handler.slice(0, handler.indexOf('document.addEventListener'));
  assert.match(body, /event\.defaultPrevented/, 'the fallback must not re-handle a key the SVG already consumed');
  assert.match(body, /#modal'\)\.classList\.contains\('open'\)/, 'a modal Escape must close the dialog, not the treemap cursor');
  assert.match(body, /#searchOverlay'\)\.classList\.contains\('open'\)/, 'the search overlay owns Escape while it is open');
  assert.match(body, /select-field\.is-open/, 'an open option list consumes Escape first');
  assert.match(body, /setTreemapActive\(-1\)/);
});

test('the treemap cursor follows real pointer movement, never a replayed hover', () => {
  // A re-render swaps the SVG under a resting mouse and the browser replays
  // pointerover into the new tile, which silently undid an Escape that had just
  // cleared the cursor. Only pointermove proves the hand moved.
  const start = views.indexOf('function renderProjectTreemap');
  const render = views.slice(start, views.indexOf('function renderHeatmapLegend'));
  assert.match(render, /addEventListener\('pointermove'/);
  assert.doesNotMatch(render, /addEventListener\('pointerover'/,
    'a replayed pointerover re-selects a tile the user just cleared');
  assert.match(render, /treemapHoverCell = -1;/, 'each fresh SVG must drop the stale hover index');
});

test('an explicit sync click is queued, not dropped, while a pass runs', () => {
  const start = app.indexOf('async function syncCloudState');
  const body = app.slice(start, app.indexOf('function queueCloudSync'));
  assert.match(body, /if \(cloudSyncBusy\) \{ cloudSyncFollowUp = true; return; \}/,
    'a click during an in-flight pass must be remembered');
  assert.match(body, /if \(cloudSyncFollowUp\) \{[\s\S]*setTimeout\(syncCloudState, 0\)/,
    'the remembered click must run as soon as the current pass ends');
});

test('V4.6 domain create, edit and delete actions are wired', () => {
  assert.match(html, /id="newDomain"/);
  assert.match(app, /openModal\('domain'/);
  assert.match(app, /data-edit-domain/);
  assert.match(app, /data-delete-domain/);
});

test('Hub entry scopes every creation action to the same hub', () => {
  assert.match(appViews, /function openHubScopedForm/);
  assert.match(appViews, /hubCategory: hub\.id/);
  assert.match(appViews, /domainsInHub/);
  assert.match(html, /id="hubNewProject"/);
  assert.match(html, /id="hubNewTask"/);
  assert.match(html, /id="domainsTitle"/);
});


test('notification center exposes seven categories, check-in and settings', () => {
  const engine = read('notifications.js');
  for (const id of ['critical','reminders','daily','insights','progress','reviews','strategic']) assert.ok(engine.includes("id:'" + id + "'"));
  for (const id of ['notificationCenter','notificationBell','notificationCategories','dailyCheckinTime','quietHoursEnabled','checkinForm']) assert.ok(html.includes('id="' + id + '"'));
  assert.ok(sw.includes("'./notifications.js'"));
  assert.ok(html.includes('src="notifications.js"'));
  assert.match(engine, /deduplicationKey/);
  assert.match(engine, /todayCheckin/);
});

test('versioned data layer is loaded and shipped in the PWA shell', () => {
  const dataLayer = read('data-layer.js');
  assert.ok(html.includes('data-layer.js'));
  assert.ok(sw.includes('data-layer.js'));
  assert.ok(buildScript.includes('public/data-layer.js'));
  assert.ok(dataLayer.includes('CURRENT_SCHEMA_VERSION = 9'));
  assert.ok(html.includes('plan-engine.js'));
  assert.ok(sw.includes('plan-engine.js') || read('sw.js').includes('plan-engine.js'));
  assert.ok(buildScript.includes('public/plan-engine.js'));
  const execution = read('execution-engine.js');
  assert.ok(html.includes('execution-engine.js'));
  assert.ok(sw.includes('execution-engine.js'));
  assert.ok(buildScript.includes('public/execution-engine.js'));
  assert.ok(execution.includes('canMoveToLane'));
  assert.ok(execution.includes('nextOccurrenceDate'));
});

test('startup applies local deletion tombstones before rendering stale local records', () => {
  assert.match(app, /Data\.applyDeletionTombstones\(result, tombstones\)/);
  assert.match(read('data-layer.js'), /function applyDeletionTombstones\(workspace, tombstones = \[\]\)/);
  assert.match(read('data-layer.js'), /applyDeletionTombstones,mergeWorkspaceStates/);
});

test('all deletable entity types persist and synchronize generic deletion tombstones', () => {
  assert.match(app, /function recordDeletionTombstone\(collection, record\)/);
  assert.match(app, /if \(!recordDeletionTombstone\(key,target\)\) return/);
  assert.match(app, /recordDeletionTombstone\(key,target\)/);
  assert.match(read('storage.js'), /tombstones: 'k18os\.deleted-records\.v1'/);
  assert.match(app, /next\.length > 10000/);
  assert.match(app, /Deletion tombstone safety limit reached/);
  assert.match(read('data-layer.js'), /'k18os\.deleted-records\.v1','id'/);
  assert.match(read('data-layer.js'), /!\['tasks','projects','events','timeBlocks','notes','domains','plans'\]\.includes\(collection\)/);
  assert.match(app, /Data\.applyDeletionTombstones\(state, JSON\.parse\(localData\[Store\.KEYS\.tombstones\]/);
  assert.match(app, /Data\.applyDeletionTombstones\(nextState, tombstones\)/);
});

test('cloud sync recognizes every non-default workspace data family as user data', () => {
  const start = app.indexOf('function hasUserData(value)');
  const end = app.indexOf('\n  }', start);
  const fn = app.slice(start, end);
  for (const key of ['tasks','projects','domains','domainEntries','events','timeBlocks','reviews','notes','taskHistory']) {
    assert.ok(fn.includes("'" + key + "'"), key + ' must prevent an empty-state cloud overwrite');
  }
  for (const key of ['target','track','date','rank','notes','subjects','studyLogs']) assert.ok(fn.includes('exam.' + key));
  assert.ok(fn.includes('teamsDifferFromDefaults'));
  assert.ok(fn.includes('DEFAULT_TEAMS'));
});

test('app uses the data layer for Home calculations, versioned settings and guarded recovery', () => {
  const settings = read('settings.js');
  const notifications = read('notifications.js');
  assert.ok(appViews.includes('Data.calculateHomeMetrics'));
  assert.ok(app.includes('K18OS_LOCAL_PERSIST_FAILED'));
  assert.ok(settings.includes('createSettingsStore'));
  assert.ok(notifications.includes('Data.normalizeSettings'));
});

test('no module outside the storage seam names a storage key or calls localStorage', () => {
  const storage = read('storage.js');
  assert.ok(html.includes('src="storage.js"'), 'the seam must be loaded by the page');
  assert.ok(sw.includes('storage.js') || read('sw.js').includes('storage.js'),
    'the source shell list must name the seam so the bundler can fold it');
  assert.ok(buildScript.includes('source-snapshot/storage.js'), 'the build must copy the seam');
  for (const file of ['app.js', 'settings.js', 'notifications.js']) {
    const source = read(file);
    assert.equal(/localStorage\s*\./.test(source), false, file + ' must reach storage only through K18Storage');
    assert.equal(/['"]k18os\.[a-z-]+/.test(source), false, file + ' must not spell a storage key literal');
  }
  // The registry is the only place that lists keys, and the two screens must be
  // wired to it rather than to their own adapters.
  assert.match(storage, /state: 'k18os\.v4'/);
  assert.match(read('settings.js'), /Store\.asBackend\(\), Store\.KEYS\.settings/);
  assert.match(read('app.js'), /Data\.createLocalStore\(Store\.asBackend\(\), STORAGE_KEY\)/);
  assert.match(read('app.js'), /Store\.migrate\(\)/);
});

test('phase documents contain the required product, design and architecture deliverables', {
  // The deploy host only uploads the app subtree, so a build machine can be
  // missing docs/. That is a property of the upload, not a broken document: the
  // check is skipped with its reason instead of failing a release on ENOENT.
  // GitHub Actions checks out the whole repository and runs this same suite, so
  // the gate still fails on a real missing deliverable.
  skip: fs.existsSync(path.join(root, '..', 'docs')) ? false : 'repo-only check: docs/ is not part of this deployment upload',
}, () => {
  const phase1 = read('../docs/phase-1-product-contract.md');
  const phase2 = read('../docs/phase-2-ux-ia-design-system.md');
  const phase3 = read('../docs/phase-3-core-data-foundation.md');
  assert.ok(phase1.includes('Product-level Data Dictionary'));
  assert.ok(phase1.includes('Twelve Life Domains'));
  assert.ok(phase2.includes('Spacing, radius, elevation and interaction states'));
  assert.ok(phase2.includes('Alert/attention surface'));
  assert.ok(phase2.includes('inline SVG symbol sprite'));
  assert.ok(phase2.includes('182-day task/study activity map'));
  assert.ok(phase3.includes('Settings schema v1'));
  assert.ok(phase3.includes('Data.calculateHomeMetrics'));
  assert.ok(phase3.includes('55/55 tests'));
});


test('main navigation exposes an accessible current destination and matching view controls', () => {
  for (const navId of ['sideNav','mobileNav']) {
    const start = html.indexOf('id="' + navId + '"');
    const end = html.indexOf('</nav>', start);
    const nav = start >= 0 && end > start ? html.slice(start, end) : '';
    assert.ok(nav, navId + ' should exist');
    assert.match(nav, /aria-label=/);
    assert.match(nav, /data-view="home"[^>]*aria-current="page"/);
    for (const view of ['home','execution','hub','calendar','settings']) {
      assert.match(nav, new RegExp('data-view="' + view + '"[^>]*aria-controls="view-' + view + '"'));
    }
  }
  assert.match(app, /\$\$\('\[data-view\]'\)\.forEach\(button => \{/);
  assert.doesNotMatch(app, /(^|[^$])\$\([^)]*\)\.forEach\(/m);
  assert.match(app, /button\.setAttribute\('aria-controls', `view-\$\{button\.dataset\.view\}`\)/);
  assert.match(app, /button\.setAttribute\('aria-current', 'page'\)/);
  assert.match(app, /button\.removeAttribute\('aria-current'\)/);
});

test('phase 4 shell metadata matches the canonical application version and hub taxonomy', () => {
  const { version } = JSON.parse(read('package.json'));
  const persianVersion = version.split('.').map(part => part.replace(/\d/g, digit => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)])).join('.');
  assert.ok(html.includes('K18OS / نسخهٔ ' + persianVersion), 'sidebar must show the canonical version in Persian digits');
  assert.match(html, /۱۰ دستهٔ هاب/);
  assert.doesNotMatch(html, /K18OS \/ نسخهٔ ۵\.۳\.۲/);
});

test('mobile shell accounts for display cutouts and preserves usable navigation touch targets', () => {
  assert.match(designSystem, /height:calc\(58px \+ env\(safe-area-inset-top\)\)/);
  assert.match(designSystem, /min-height:48px/);
  assert.match(designSystem, /env\(safe-area-inset-bottom\)/);
  assert.match(designSystem, /touch-action:manipulation/);
});

test('Phase 5 dashboard exposes date ranges, source drill-downs and formula boundaries',()=>{
  assert.ok(html.includes('id="homeRangeControls"'));
  assert.ok(html.includes('id="homeCompletionTrend"'));
  assert.ok(html.includes('id="homeMilestoneProgress"'));
  assert.ok(html.includes('id="homeTimeAllocation"'));
  assert.ok(appViews.includes('function openHomeDrill'));
  assert.ok(appViews.includes('Data.calculateHomeMetrics(state, today, {start:rangeStart,end:today})'));
  assert.ok(appViews.includes('metrics.timeAllocation === null'));
});

test('Phase 6 execution UI exposes task metadata, filters, capacity guards and task history',()=>{
  for(const id of ['taskSearch','taskStatusFilter','taskSort','taskDueFilter','taskDateFilter']) assert.ok(html.includes('id="'+id+'"'));
  for(const field of ['projectId','status','repeat','repeatUntil','tags']) assert.ok(dialogs.includes("field(") && dialogs.includes("'"+field+"'"));
  assert.ok(appViews.includes('Execution.canMoveToLane'));
  assert.ok(appViews.includes('recordTaskHistory'));
  assert.ok(appViews.includes('Execution.filterTasks'));
  assert.ok(appViews.includes('Execution.nextOccurrenceDate'));
});


test('Phase 5 Home period analytics uses real persisted history and explicit milestone data', () => {
  const data = read('data-layer.js');
  assert.match(appViews, /Data\.calculateHomeMetrics\(state, today, \{start:rangeStart,end:today\}\)/);
  assert.match(appViews, /function renderHomePeriod\(metrics\)/);
  assert.match(appViews, /data-home-range/);
  assert.match(html, /id="homePeriodCreated"/);
  assert.match(html, /id="homePeriodCompleted"/);
  assert.match(html, /id="homeMilestoneProgress"/);
  assert.match(data, /timeAllocation:null/);
  assert.match(appViews, /data-home-drill="completion-date"/);
});

test('Phase 6 execution workflows are integrated and history is durable', () => {
  assert.match(html, /execution-engine\.js/);
  assert.match(appViews, /Execution\.filterTasks\(/);
  assert.match(appViews, /Execution\.canMoveToLane\(/);
  assert.match(appViews, /Execution\.nextOccurrenceDate\(/);
  assert.match(appViews, /recordTaskHistory\('created'/);
  assert.match(appViews, /recordTaskHistory\('completed'/);
  assert.match(appViews, /recordTaskHistory\('reopened'/);
  assert.match(appViews, /recordTaskHistory\('deleted'/);
  assert.match(read('app-modal-sections.js'), /taskHistoryMarkup\(id\)/);
  assert.match(appViews, /taskDateFilter/);
  assert.match(appViews, /taskSort/);
  assert.match(html, /id="taskSearch"/);
  assert.match(html, /id="taskStatusFilter"/);
  assert.match(html, /id="taskDueFilter"/);
  assert.match(html, /id="taskDateFilter"/);
});


test('phase 8–10 engines are shipped and wired before the app modules',()=>{assert.match(html,/time-engine\.js/);assert.match(html,/life-domain-engine\.js/);assert.ok(html.indexOf('time-engine.js')<html.indexOf('app.js'));assert.ok(html.indexOf('life-domain-engine.js')<html.indexOf('app.js'));assert.match(buildScript,/public\/time-engine\.js/);assert.match(buildScript,/public\/life-domain-engine\.js/);});
test('twelve-domain registry and review UI plus settings controls are present',()=>{assert.match(appViews,/window\.K18LifeDomains/);assert.match(appViews,/data-domain-template/);assert.match(appViews,/saveDomainReview/);assert.match(html,/id="timeZoneSelect"/);assert.match(html,/id="notificationsEnabled"/);assert.match(html,/id="weeklyReviewDay"/);assert.match(html,/id="settingsDiagnostics"/);});

test('Phase 8 TimeBlock is included in the versioned offline shell',()=>{const dataLayer=read('data-layer.js');assert.match(sw,/k18os-v6-1-6-0-release-\d+/);assert.match(sw,/\.\/time-engine\.js/);assert.match(sw,/\.\/life-domain-engine\.js/);assert.match(html,/id="calendarAddTimeBlock"/);assert.match(html,/id="timeAllocationSummary"/);assert.match(app,/Time\.normalizeTimeBlock/);assert.match(dataLayer,/CURRENT_SCHEMA_VERSION = 9/);});

test('Phase 9 domain review saves are upserts by domain, cadence and date',()=>{const dataLayer=read('data-layer.js');assert.match(appViews,/state\.reviews\.find\(item=>item\.domainId===review\.domainId&&item\.period===review\.period&&item\.date===review\.date\)/);assert.match(dataLayer,/duplicate domain review for the same domain, period and date/);});

test('Phase 9 DomainEntry is versioned, offline-safe and separates objective from qualitative evidence',()=>{
  const dataLayer=read('data-layer.js');
  const lifeDomains=read('life-domain-engine.js');
  const api=read('../api/state.js');
  const browser=read('../tests/browser-acceptance.cjs');
  assert.match(dataLayer,/CURRENT_SCHEMA_VERSION = 9/);
  assert.match(dataLayer,/DOMAIN_ENTRY_SOURCES/);
  assert.match(dataLayer,/domainEntries/);
  assert.match(appViews,/saveDomainEntry/);
  assert.match(appViews,/domainEntrySourceType/);
  assert.match(appViews,/getLatestDomainEntry/);
  assert.match(lifeDomains,/getDomainEntryHistory/);
  assert.match(api,/schemaVersion \|\| 0\) >= 8/);
  assert.match(sw,/k18os-v6-1-6-0-release-\d+/);
  assert.match(designSystem,/domain-entry-form/);
  assert.match(browser,/DomainEntry must persist across a full reload/);
  assert.match(browser,/mobile 390px with Phase 9 domain entry form/);
});

test('backup import checks declared file size before reading file contents', () => {
  const start = app.indexOf('async function importData(file)');
  const end = app.indexOf("$('#importFile').value = ''", start);
  const importer = app.slice(start, end);
  const sizeCheck = importer.indexOf('file.size');
  const read = importer.indexOf('file.text()');
  assert.ok(sizeCheck >= 0 && read > sizeCheck, 'file size must be checked before reading');
  assert.match(importer, /Data\.MAX_BACKUP_BYTES/);
});

test('workspace merge delegates to the tested data-layer merge implementation', () => {
  assert.match(app, /Data\.mergeWorkspaceStates\(localSnapshot, remote\.state\)/);
  assert.match(read('data-layer.js'), /'taskHistory','plans'\]\)/);
});

test('unreadable local workspace data is quarantined and destructive writes are blocked when preservation fails', () => {
  assert.match(app, /function preserveCorruptState\(raw, error\)/);
  assert.match(app, /Store\.set\('recovery', raw\)/);
  assert.match(app, /storageRecoveryBlocked = true/);
  assert.match(app, /if \(storageRecoveryBlocked\)[\s\S]*?return false/);
  assert.match(app, /function exportRecoveryData\(\)/);
  assert.match(html, /id="recoveryCard"/);
  assert.match(html, /id="exportRecoveryData"/);
});

test('workspace reset is blocked while corrupt source data has not been preserved', () => {
  const start = app.indexOf('function resetWorkspace()');
  const end = app.indexOf('\n  }', start);
  const reset = app.slice(start, end);
  assert.ok(reset.indexOf('storageRecoveryBlocked') >= 0);
  assert.ok(reset.indexOf('storageRecoveryBlocked') < reset.indexOf('localStore.clear()'));
});

test('cloud hydration does not overwrite the damaged local source while recovery is blocked', () => {
  const start = app.indexOf('function applyCloudState(remote)');
  const end = app.indexOf('\n  }', start);
  const apply = app.slice(start, end);
  assert.ok(apply.includes('if (!storageRecoveryBlocked)'));
  assert.ok(apply.indexOf('if (!storageRecoveryBlocked)') < apply.indexOf('localStore.write(state)'));
});


test('PWA updates wait for explicit user approval before replacing the active worker', () => {
  assert.match(sw, /K18OS_SKIP_WAITING/);
  assert.doesNotMatch(sw, /then\(\(\) => self\.skipWaiting\(\)\)/);
  assert.match(app, /pwa-update-notice/);
  assert.match(app, /registration\.waiting/);
  assert.match(app, /controllerchange/);
  assert.match(app, /approvedUpdate/);
  assert.match(app, /نسخهٔ جدید آماده است/);
});

test('deployment applies baseline browser security headers without an unsafe blanket CSP', () => {
  assert.equal(rootPackage.dependencies['@vercel/blob'],'2.9.0');
  assert.equal(rootPackage.overrides['@vercel/oidc'],'4.0.9');
  assert.equal(rootPackage.overrides['@vercel/cli-config'],'0.4.0');
  assert.match(buildScript, /npm audit --omit=dev/);
  assert.match(buildScript, /node --check tests\/browser-acceptance\.cjs/);
  const headers = vercelConfig.headers.find(rule => rule.source === '/(.*)')?.headers || [];
  const values = Object.fromEntries(headers.map(item => [item.key,item.value]));
  assert.equal(values['X-Content-Type-Options'],'nosniff');
  assert.equal(values['X-Frame-Options'],'DENY');
  assert.equal(values['Referrer-Policy'],'strict-origin-when-cross-origin');
  assert.match(values['Permissions-Policy'],/camera=\(\)/);
  assert.equal(values['Cross-Origin-Opener-Policy'],'same-origin','the shell must not be reachable as an opener');
  assert.equal(values['Cross-Origin-Resource-Policy'],'same-origin','no cross-site subresource embedding');
  assert.match(values['Strict-Transport-Security'],/max-age=31536000/);
  const cspKey = Object.keys(values).find(key => /Content-Security-Policy/i.test(key));
  assert.equal(cspKey, 'Content-Security-Policy',
    'CSP ships enforcing: the hash-pinned policy ran with zero refusals in the browser suite first');
});

test('PWA update uses a distinct cache namespace and retires the old cache only on activation', () => {
  assert.match(sw, /k18os-v6-1-6-0-release-\d+/);
  assert.match(sw, /keys\.filter\(key => key !== CACHE_NAME\)/);
  assert.match(sw, /(?:self|sw)\.clients\.claim\(\)/);
});

test('the glass backdrop and the mobile lens ship in the offline shell', () => {
  const glass = read('glass-fold.js');
  assert.match(html, /<script src="glass-fold\.js" defer><\/script>/, 'the backdrop loads before app.js');
  assert.ok(html.indexOf('glass-fold.js') < html.indexOf('app.js'), 'the backdrop must boot before the app renders');
  assert.ok(sw.includes('./glass-fold.js'), 'the backdrop must be precached in the app shell');
  assert.match(glass, /prefers-reduced-motion/);
  assert.match(glass, /requestAnimationFrame/);
  assert.match(glass, /document\.hidden/);
  assert.match(glass, /glass-fold-fallback/, 'a browser without WebGL must fall back to the CSS gradient');
  assert.match(glass, /getContext\('webgl'/);
  assert.match(app, /function syncMobileNavLens/);
  assert.match(app, /mobile-nav-lens/);
  assert.match(app, /const placeLensNow = \(\) => \{/);
  // A width change must place the glass instead of animating it across the bar,
  // and the lens must still be re-measured on every resize.
  assert.match(app, /if \(!widthChanged\) \{ syncMobileNavLens\(\); return; \}/);
  assert.match(app, /window\.addEventListener\('resize', placeLensNow, \{passive:true\}\)/);
  assert.match(designSystem, /\.glass-fold\{/);
  assert.match(designSystem, /--glass-tint:/);
  assert.match(designSystem, /\.mobile-nav-lens\{/);
  assert.match(designSystem, /backdrop-filter:blur\(16px\)/);
  assert.ok(designSystem.includes('.mobile-nav button,.mobile-nav button svg,.mobile-nav button span{transition:none!important}'),
    'the mobile bar must drop its motion when the user asks for less');
  assert.ok(buildScript.includes('source-snapshot/glass-fold.js'), 'the build must copy the backdrop');
  assert.match(read('package.json'), /node --check glass-fold\.js/);
});

test('the mobile bar is a themed capsule with a travelling glass lens', () => {
  assert.match(app, /LENS_BLEED = 4/, 'the lens overhang is one constant, not a magic number twice');
  assert.match(app, /LENS_INSET = 2/, 'the glass keeps a fixed inset from the capsule rim');
  assert.match(app, /Math\.min\(travel, nav\.clientWidth - width - LENS_INSET\)/, 'the glass travel is clamped so it cannot paint over the rim on the last tab');
  assert.match(app, /--lens-x/, 'the lens position is measured from the active button');
  assert.match(app, /--lens-w/, 'the lens width is measured from the active button');
  assert.match(designSystem, /\.mobile-nav\{[\s\S]{0,700}background:linear-gradient\(180deg,var\(--nav-shell-top\)/, 'the capsule is built from the theme surfaces');
  assert.match(designSystem, /--nav-shell-top:color-mix\(in srgb,var\(--surface2\)/, 'the capsule follows the active theme, not a fixed black');
  assert.match(designSystem, /:root\[data-theme="light"\]\{[\s\S]{0,600}--nav-ink-active:#071416/, 'light theme flips the ink instead of faking a dark bar');
  assert.match(designSystem, /\.mobile-nav\{[\s\S]{0,700}border-radius:var\(--r-pill\)!important/, 'the capsule has no corner');
  assert.match(designSystem, /\.mobile-nav-lens\{[\s\S]{0,220}width:var\(--lens-w,58px\)/, 'the glass is a full-height cell-wide capsule');
  assert.match(designSystem, /\.mobile-nav-lens\{[\s\S]{0,900}inset 0 0 0 1px var\(--nav-lens-edge\)/, 'the glass carries a 1px rim');
  assert.match(designSystem, /\.mobile-nav-lens__band\{/, 'the top band is its own painted layer');
  assert.match(designSystem, /\.mobile-nav-lens__glint\{[\s\S]{0,220}inset 3px 0 3px -2px var\(--nav-glint\)/, 'the refracted edges are painted, not faked with a border');
  assert.match(designSystem, /\.mobile-nav button svg\{[\s\S]{0,400}opacity:\.62/, 'inactive icons sit back like the reference component');
  assert.match(designSystem, /--nav-icon-glow:drop-shadow\(0 1px 0 #ffffffb3\)/, 'the active icon glow is a token the light theme can swap');
  assert.match(designSystem, /\.mobile-nav button\.active svg\{[\s\S]{0,160}filter:var\(--nav-icon-glow\)/, 'the active icon uses that token');
  assert.match(designSystem, /\.mobile-nav button\.active\{[\s\S]{0,200}transform:translateY\(-2px\)/, 'the active item lifts inside the capsule');
  assert.match(designSystem, /lens-animated/, 'the lens only travels after it has been placed once');
  assert.match(app, /nav\.classList\.remove\('has-lens'\)/, 'a view with no tab must hide the glass instead of parking it');
});

test('the top strip is one control row', () => {
  assert.match(designSystem, /\.topbar \.avatar\{[\s\S]{0,260}width:44px;height:44px;padding:4px;border-radius:var\(--r-3\)/, 'the logo is the same 44px glass tile as the action buttons');
  assert.match(designSystem, /\.topbar \.avatar\{[\s\S]{0,420}border:1px solid var\(--glass-border\)/, 'the logo shares the same hairline as its siblings');
  assert.match(designSystem, /\.topbar \.avatar\{[\s\S]{0,520}inset 0 1px 0 var\(--glass-shine\)/, 'the logo shares the same inset shine');
  assert.match(designSystem, /\.topbar \.avatar img\{[\s\S]{0,160}box-shadow:inset 0 0 0 1px/, 'the dark artwork keeps a hairline edge on the light theme');
});

test('the infinity logo is the single brand mark in every icon slot', () => {
  assert.match(html, /<div class="brand-mark"><img src="icon-192\.webp"/, 'the sidebar brand uses the app icon');
  assert.match(html, /<div class="avatar"><img src="icon-192\.webp"/, 'the topbar avatar uses the app icon');
  assert.match(read('icon.svg'), /data:image\/webp;base64,/, 'the favicon embeds the same mark, so it cannot drift');
  for (const asset of ['icon-192.webp', 'icon-512.webp', 'icon-180.png']) {
    assert.ok(fs.statSync(path.join(root, asset)).size > 2000, `${asset} must hold a real image`);
  }
  assert.ok(fs.statSync(path.join(root, 'icon-512.webp')).size > fs.statSync(path.join(root, 'icon-192.webp')).size,
    'the 512 icon is the high-resolution source, not an upscale of the small one');
});

test('settings expose Crimson theme and accessible 24-hour time pickers', () => {
  const settings = read('settings.js');
  const notifications = read('notifications.js');
  assert.match(html, /data-theme-choice="crimson"/);
  assert.match(html, /theme-preview--crimson/);
  // Crimson is still a shipped palette; the single list that owns it is the data
  // layer, and the settings screen reads that list instead of copying it.
  assert.match(read('data-layer.js'), /const THEMES = \[[^\]]*'crimson'/);
  assert.match(read('data-layer.js'), /crimson: '#08090b'/);
  assert.match(settings, /window\.K18Data\.THEMES/);
  for (const id of ['dailyCheckinTime','quietHoursStart','quietHoursEnd']) assert.match(html, new RegExp('data-time-picker="' + id + '"'));
  assert.match(notifications, /function syncTimePicker/);
  assert.match(notifications, /length:24/);
  assert.match(notifications, /length:60/);
  assert.match(notifications, /dispatchEvent\(new Event\('change'/);
});


test('navigation is network-first while static shell assets stay stale-while-revalidate', () => {
  assert.match(sw, /NAVIGATION_TIMEOUT_MS = \d+/);
  assert.match(sw, /req\.mode === 'navigate'/);
  assert.match(sw, /networkFirstNavigation/);
  assert.match(sw, /cache\.match\('\.\/index\.html'\)/);
  assert.match(sw, /cacheFirst/);
  assert.match(sw, /stale-while-revalidate/i);
  assert.ok(sw.indexOf("NAVIGATION_TIMEOUT_MS") < sw.indexOf("sw.addEventListener('fetch'"), 'timeout constant must exist before the fetch handler');
  assert.doesNotMatch(sw, /caches\.match\(req\)\.then\(hit => hit \|\| fetch/, 'navigation must not be cache-first');
  for (const font of ['sora-latin.woff2', 'vazirmatn-arabic.woff2', 'vazirmatn-latin.woff2', 'paladins-latin.woff2']) {
    assert.ok(sw.includes('./fonts/' + font), 'offline shell must precache ' + font + ' so text keeps its real typeface offline');
  }
  // The latin-ext subsets covered U+0100-U+02BA, which no string in the shipped
  // source uses. Shipping them cost 34KB of the artifact and 34KB of precache for
  // glyphs that can never render; the guard keeps them out.
  assert.doesNotMatch(sw, /latin-ext\.woff2/, 'dead latin-ext subsets must not come back into the precache');
  assert.doesNotMatch(read('styles.css'), /latin-ext\.woff2/, 'no @font-face may point at a removed subset');
  for (const license of ['OFL-Sora.txt', 'OFL-Vazirmatn.txt']) {
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'fonts', license)), 'self-hosted webfonts must ship their OFL license: ' + license);
  }
});

test('release metadata stays aligned across the shell, build script and test suite', () => {
  const { version } = JSON.parse(read('package.json'));
  assert.match(version, /^\d+\.\d+\.\d+(?:\.\d+)?$/, 'the build label is semver with an optional fourth segment; this private package is never published');
  assert.equal(rootPackage.version, version, 'root and PWA packages must declare the same version');
  assert.ok(html.includes('K18OS V' + version), 'title must carry the canonical version');
  assert.ok(buildScript.includes('K18OS V' + version), 'build gate must assert the canonical version');
  const persianVersion = version.split('.').map(part => part.replace(/\d/g, digit => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)])).join('.');
  assert.ok(html.includes('نسخهٔ ' + persianVersion), 'Persian UI must show the canonical version');
});

test('empty states and form controls use shared, sized presentation', () => {
  const design = read('design-system.css');
  const app = appViews;
  assert.match(design, /input\[type="checkbox"\],input\[type="radio"\]\{[^}]*inline-size:18px/);
  assert.match(design, /\.project-grid>\.empty\{grid-column:1\/-1\}/);
  // A fixed track minimum inside a narrow column is what pushed the whole
  // document 30px wide on a 768px tablet: the track could not shrink below
  // 300px, so its empty state hung out of the panel. min() lets the track fall
  // back to the container width, and the stack declares its own shrinkable
  // column instead of an implicit max-content one.
  assert.match(design, /\.project-grid\{grid-template-columns:repeat\(auto-fill,minmax\(min\(300px,100%\),1fr\)\)\}/,
    'a project card track must be allowed to shrink inside a narrow column');
  assert.match(read('styles.css'), /\.stack\{display:grid;grid-template-columns:minmax\(0,1fr\);/,
    'the home stack must declare a shrinkable column, not an implicit max-content one');
  assert.match(design, /@media\(min-width:901px\)\{\s*\.execution-controls\{grid-template-columns:minmax\(200px,2fr\)/,
    'the four-column execution filter track must not apply inside the 900px breakpoint it overrides');
  assert.match(design, /\.domain-empty\{[^}]*justify-items:center/);
  assert.match(app, /domainList\.hidden = true;/, 'missing-domain state must replace the list instead of duplicating the empty message');
  assert.match(html, /id="examDateHint"/);
  assert.match(html, /id="examCountdownCta"/);
  assert.match(app, /countdown\.classList\.toggle\('is-unset'/);
});

test('the modal never steals focus after the user starts typing', () => {
  assert.match(appViews, /let modalFocusTimer = 0;/, 'the deferred focus needs a cancellable timer');
  assert.match(appViews, /clearTimeout\(modalFocusTimer\)/);
  assert.match(appViews, /formFields\.contains\(active\)/, 'default focus must not override an active form control');
  assert.doesNotMatch(app, /setTimeout\(\(\) => \$\('#formFields input:not\(\[type=radio\]\)/,
    'the unguarded 40ms focus jump merged typed text into the title field');
});

test('the entity dialog uses one themed option picker instead of native selects', () => {
  assert.match(appForms, /function selectMarkup\(label, name, value, options, full, required, hint\)/,
    'every entity form select must render through the shared picker');
  assert.match(appForms, /role="combobox"/);
  assert.match(appForms, /aria-haspopup="listbox"/);
  assert.match(appForms, /role="listbox"/);
  assert.match(appForms, /role="option" tabindex="-1"/);
  assert.match(appForms, /<input type="hidden" name="\$\{escapeHTML\(name\)\}"/,
    'the picker must submit through a named hidden input so FormData keeps working');
  assert.match(appForms, /function commitSelectOption/, 'choosing an option needs a single commit path');
  assert.match(appForms, /function positionSelectMenu/, 'the popup must stay attached to its trigger');
  assert.match(appViews, /syncFormDependencies\(name\)/, 'dependent fields must react to a committed option');
});

test('dependent fields react to each other without losing valid values', () => {
  for (const fn of ['refreshProjectOptions', 'refreshPhaseOptions', 'refreshRepeatFields', 'refreshLaneField']) {
    assert.match(appViews, new RegExp('function ' + fn + '\\('), fn + ' must exist');
  }
  assert.match(appViews, /refreshProjectOptions\(\{ dropMismatch: true \}\)/,
    'changing the life area must clear a project from another area');
  assert.match(appViews, /!projects\.some\(project => project\.id === keepId\)/,
    'the current project must be kept while it is still valid');
  assert.match(appViews, /setFieldDisabled\('repeatUntil', !recurring\)/,
    'the repeat end date is only editable for recurring items');
  assert.match(appViews, /setFieldDisabled\('lane', done\)/,
    'a finished task belongs to the done lane and must not pick another');
  assert.match(appViews, /\$\('#formFields \.select-field\.is-open'\)\) return;/,
    'Escape closes the open option list before it closes the dialog');
  assert.match(html, /id="closeModal" aria-label="/, 'the dialog close control needs an accessible name');
});

test('deployment headers harden the shell and pin the CSP hash to the real inline script', () => {
  const crypto = require('node:crypto');
  const vercel = JSON.parse(read('../vercel.json'));
  const globalRule = vercel.headers.find(rule => rule.source === '/(.*)');
  assert.ok(globalRule, 'deployment config must keep a global header rule');
  const headers = Object.fromEntries(globalRule.headers.map(header => [header.key, header.value]));
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(headers['X-Frame-Options'], 'DENY');
  assert.equal(headers['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.match(headers['Strict-Transport-Security'], /max-age=\d+/);
  assert.match(headers['Permissions-Policy'], /camera=\(\)/);

  const csp = headers['Content-Security-Policy'];
  assert.ok(csp, 'CSP ships in enforcing mode, not report-only');
  assert.equal(headers['Content-Security-Policy-Report-Only'], undefined,
    'the report-only copy is retired, otherwise the browser would evaluate two policies');
  const scriptSrc = csp.split(';').map(part => part.trim()).find(part => part.startsWith('script-src'));
  assert.match(scriptSrc, /'self'/, 'same-origin scripts must stay allowed');
  assert.doesNotMatch(scriptSrc, /'unsafe-inline'/, 'script-src must not fall back to unsafe-inline');

  // Every inline script in the shell must be covered by a hash, otherwise the policy
  // silently misses it when it is later enforced instead of reported.
  const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
  assert.ok(inlineScripts.length >= 1, 'the theme bootstrap is inline and must be hashed');
  for (const source of inlineScripts) {
    const hash = 'sha256-' + crypto.createHash('sha256').update(source, 'utf8').digest('base64');
    assert.ok(csp.includes("'" + hash + "'"), 'CSP must include the hash of the current inline script: ' + hash);
  }
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  const fontSrc = csp.split(';').map(part => part.trim()).find(part => part.startsWith('font-src'));
  const styleSrc = csp.split(';').map(part => part.trim()).find(part => part.startsWith('style-src'));
  assert.equal(fontSrc, "font-src 'self'", 'fonts are self-hosted, so the policy must not allow a third-party font origin');
  assert.doesNotMatch(styleSrc, /fonts\.googleapis\.com/, 'no third-party stylesheet may be allowed once fonts are local');

  const swRule = vercel.headers.find(rule => rule.source === '/sw.js');
  assert.ok(swRule, 'the service worker must override caching');
  assert.equal(swRule.headers.find(header => header.key === 'Cache-Control').value, 'public, max-age=0, must-revalidate');
});

test('user-supplied text inside generated markup always goes through an escaping helper', () => {
  // Static half of the taint audit; the runtime half is auditStoredXss in
  // tests/browser-acceptance.cjs, which poisons real records and asserts the
  // payload never becomes an element or an inline handler.
  const readTemplate = (src, index, exprs) => {
    while (index < src.length) {
      const char = src[index];
      if (char === '\\') { index += 2; continue; }
      if (char === '`') return index + 1;
      if (char === '$' && src[index + 1] === '{') {
        const end = readExpr(src, index + 2, exprs);
        index = end;
        continue;
      }
      index++;
    }
    return index;
  };
  const readExpr = (src, index, exprs) => {
    let depth = 0, body = '';
    const start = index - 2;
    while (index < src.length) {
      const char = src[index];
      if (char === '\\') { body += char + src[index + 1]; index += 2; continue; }
      if (char === '{') depth++;
      if (char === '}') { if (depth === 0) { exprs.push({ body, at: start }); return index + 1; } depth--; }
      if (char === '`') { body += '`'; index = readTemplate(src, index + 1, exprs); continue; }
      body += char; index++;
    }
    return index;
  };

  const sink = new RegExp('(?:innerHTML\\s*\\+?=\\s*[^;`]{0,240}?`|insertAdjacentHTML\\([^,]*,\\s*`)', 'g');
  const owners = 'task|project|domain|note|event|review|entry|subject|team|item|row|phase|log|cell|t|p|d|s';
  const fields = 'title|name|desc|description|notes|note|body|content|summary|label|scope|url|authors|tags|next';
  const userField = new RegExp('\\b(?:' + owners + ')\\s*\\.\\s*(?:' + fields + ')\\b');
  const safeHelper = /escapeHTML\s*\(|escapeAttr\s*\(|externalAnchor\s*\(|empty\s*\(/;

  let sinks = 0;
  const offenders = [];
  // The form layer moved to its own file, so the audit walks both sources: a
  // guard that skips a module is a guard that stops protecting it.
  const markup = app + '\n' + viewsApp + '\n' + appForms;
  while (sink.exec(markup)) {
    sinks++;
    const exprs = [];
    readTemplate(markup, sink.lastIndex, exprs);
    for (const expr of exprs) {
      if (!userField.test(expr.body) || safeHelper.test(expr.body)) continue;
      const line = markup.slice(0, expr.at).split(/\r?\n/).length;
      offenders.push(line + ': ${' + expr.body.trim().replace(/\s+/g, ' ').slice(0, 90) + '}');
    }
  }
  assert.ok(sinks >= 20, 'the audit must actually walk the HTML sinks, found ' + sinks);
  assert.deepEqual(offenders, [], 'user text reaches markup without escaping: ' + offenders.join(' | '));
  assert.match(appRuntime, /\[&<>"'\]/, 'escaping must cover quotes as well as angle brackets');
  assert.match(read('view-logic.js'), /parsed\.protocol === 'https:' \|\| parsed\.protocol === 'http:'/, 'only http(s) links may be rendered');
});

test('muted text tokens keep WCAG AA contrast on every surface in every theme', () => {
  const styles = read('styles.css');
  const luminance = hex => {
    const channels = hex.replace('#', '').match(/.{2}/g)
      .map(part => parseInt(part, 16) / 255)
      .map(channel => channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const ratio = (a, b) => {
    const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (lighter + 0.05) / (darker + 0.05);
  };
  let audited = 0;
  let redAudited = 0;
  const seen = [];
  // The shipped set comes from the data layer, not from a literal in the test:
  // the palette blocks, the cards and the model must agree on one list.
  const declared = read('data-layer.js').match(/const THEMES = \[([^\]]+)\]/);
  assert.ok(declared, 'data-layer.js must be the single owner of the theme list');
  const themes = declared[1].split(',').map(part => part.trim().replace(/'/g, ''));
  // A dark theme that does not re-declare --red inherits the base palette's red,
  // so the contrast audit must follow the cascade instead of counting literals.
  const baseRed = (styles.match(/:root\{[^}]*--red:(#[0-9a-fA-F]{6})/) || [])[1];
  assert.ok(baseRed, 'the base palette must ship the danger red that dark themes inherit');
  for (const [, theme = 'base', body] of styles.matchAll(/:root(?:\[data-theme="([a-z]+)"\])?\{([^}]*)\}/g)) {
    const token = key => (body.match(new RegExp('--' + key + ':(#[0-9a-fA-F]{6})')) || [])[1];
    const dim = token('dim');
    if (!dim) continue;
    seen.push(theme);
    const surfaces = ['bg', 'surface', 'surface2', 'surface3'].map(token).filter(Boolean);
    for (const [key, colour] of [['dim', dim], ['red', token('red') || baseRed]]) {
      if (!colour) continue;
      if (key === 'red') redAudited++;
      for (const surface of surfaces) {
        const value = ratio(colour, surface);
        assert.ok(value >= 4.5, `${theme} --${key} ${colour} on ${surface} is ${value.toFixed(2)}:1, below the 4.5:1 AA floor`);
      }
    }
    audited++;
  }
  // One base palette plus one block per shipped theme. A duplicated layer used to
  // inflate this count and hide a stale override, so the list is pinned exactly.
  assert.deepEqual(seen.sort(), ['base', ...themes].sort(),
    'styles.css must declare one palette per shipped theme and nothing else');
  assert.equal(audited, themes.length + 1, 'every palette must define an audited muted text token');
  assert.equal(redAudited, themes.length + 1, 'every palette must resolve an audited AA danger red');
  // The light palette used to be split across two files, so a stale token silently
  // overrode the audited one. Palette colours now live in styles.css only.
  assert.doesNotMatch(read('design-system.css'), /--(?:bg|surface|surface2|surface3|text|muted|dim|red|accent2?):#[0-9a-fA-F]{3,8}/,
    'palette colours must be declared once, in styles.css');
});

test('a palette swap is a jump, not a fade across the old palette', () => {
  const designSystem = read('design-system.css');
  // Colour is a transitioned property on the nav and the buttons. Swapping the
  // palette while that transition runs paints the outgoing text colour on the
  // incoming surface; axe measured 2.5:1 on the way into the light palette.
  assert.match(designSystem,
    /html\.theme-switching,html\.theme-switching \*,html\.theme-switching :before,html\.theme-switching :after\{transition:none!important\}/,
    'the theme swap must suppress colour transitions for its duration');
  const runtime = read('app-runtime.js');
  assert.match(runtime, /function swapTheme\(theme\) \{[\s\S]{0,300}classList\.add\('theme-switching'\)[\s\S]{0,300}classList\.remove\('theme-switching'\)/,
    'swapTheme must add and then remove the no-transition class');
  assert.match(runtime, /requestAnimationFrame\(\(\) => requestAnimationFrame\(/, 'the class must survive two frames, not one');
  // One owner for the attribute, so no screen can bypass the guard.
  for (const file of ['app.js', 'settings.js', 'notifications.js', 'app-runtime.js']) {
    const assignments = read(file).match(/\.dataset\.theme\s*=/g) || [];
    const allowed = file === 'app-runtime.js' ? 1 : 0;
    assert.equal(assignments.length, allowed, `${file} must swap the palette through K18Shell.swapTheme`);
  }
  assert.match(read('settings.js'), /window\.K18Shell\.swapTheme\(theme\)/, 'the settings screen must use the shared swap');
  assert.match(read('app.js'), /swapTheme\(syncedTheme\)/, 'cloud-synced theme must use the shared swap too');
});

test('every shipped theme is offered once and owns its browser chrome colour', () => {
  const data = read('data-layer.js');
  const themes = data.match(/const THEMES = \[([^\]]+)\]/)[1].split(',').map(part => part.trim().replace(/'/g, ''));
  const colours = {};
  for (const [, name, hex] of data.matchAll(/^\s{4}([a-z]+): '(#[0-9a-f]{6})'/gm)) colours[name] = hex;
  assert.deepEqual(Object.keys(colours).sort(), [...themes].sort(), 'every theme needs one browser chrome colour');

  const cards = [...html.matchAll(/data-theme-choice="([a-z]+)"/g)].map(match => match[1]);
  assert.deepEqual(cards, themes, 'the settings cards must offer every shipped theme, in order');
  const select = html.match(/<select id="themeSelect"[^>]*>([\s\S]*?)<\/select>/)[1];
  const options = [...select.matchAll(/<option value="([a-z]+)"/g)].map(match => match[1]);
  assert.deepEqual(options, themes, 'the hidden select must mirror the cards exactly');

  // The title/status bar colour has to equal the page background of the same
  // palette, or a dark app sits under a bar of a visibly different shade.
  const styles = read('styles.css');
  for (const theme of themes) {
    const block = styles.match(new RegExp(':root\\[data-theme="' + theme + '"\\]\\{([^}]*)\\}'));
    assert.ok(block, theme + ' has no palette block');
    const bg = block[1].match(/--bg:(#[0-9a-f]{6})/)[1];
    assert.equal(colours[theme], bg, theme + ' browser chrome must equal its --bg');
  }
  assert.match(app, /Data\.THEMES\.includes\(syncedTheme\)/, 'cloud hydrate must accept every shipped theme');
  assert.match(app, /Data\.THEME_COLORS\[syncedTheme\]/, 'cloud hydrate must restore the matching chrome colour');
  assert.match(read('settings.js'), /window\.K18Data\.THEMES/, 'settings must not keep a private theme list');
  assert.doesNotMatch(read('settings.js'), /'turquoise',\s*'midnight'/, 'a second theme list is how crimson drifted out of sync');
  assert.equal(html.match(/<meta name="theme-color" content="([^"]+)"/)[1], colours.turquoise,
    'the first paint must carry the default palette background');
  assert.equal(manifest.theme_color, colours.turquoise);
  assert.equal(manifest.background_color, colours.turquoise);
});

test('calendar and chart controls expose ARIA relationships screen readers can follow', () => {
  assert.doesNotMatch(html, /calendar-mode-switch" role="tablist"/, 'a tablist without tabpanels is not navigable');
  assert.match(html, /id="showWeekView"[^>]*aria-pressed="true"/, 'calendar view switch must expose pressed state');
  assert.match(appViews, /setAttribute\('aria-pressed', String\(isWeek\)\)/);
  assert.match(html, /id="weekGrid" role="group"/, 'week grid must be a labelled group');
  assert.match(html, /id="heatmapLegend"[^>]*role="group"/, 'aria-label requires a valid role');
  assert.match(charts, /data-week-date="\$\{date\}" role="group"/);
  assert.doesNotMatch(app, /setAttribute\('aria-rowcount'/);
  assert.match(charts, /role="img"[^>]*aria-describedby="heatmapStatus"/, 'the heatmap is one labelled image backed by a data table');
  assert.doesNotMatch(charts, /data-heat-date="\$\{cell\.iso\}"[^>]*role="gridcell"/, 'grid cells without rows break screen-reader navigation');
  const notifications = read('notifications.js');
  assert.match(notifications, /function renderBellCount\(unread\)/);
  assert.match(notifications, /aria-label',unread\?/, 'the bell accessible name must include its visible badge count');
  assert.doesNotMatch(notifications, /\$\('notificationCount'\)\.textContent=unread\?/,
    'badge text must be written through the shared helper so the label stays in sync');
  assert.doesNotMatch(html, /class="theme-choice" data-theme-choice="[^"]+"[^>]*aria-label=/,
    'theme cards must use their visible Persian and English labels as the accessible name');
  assert.match(html, /class="hub-directory-grid" role="group"/, 'hub directory needs a valid group role for its label');
  assert.doesNotMatch(html, /data-hub-category="[^"]+"[^>]*aria-label=/,
    'hub cards must not replace their visible title and description with a shorter label');
});

test('the shell stays unpainted until boot completes, then reveals in one frame', () => {
  const styles = read('styles.css');
  const orb = read('orb-loader.js');
  assert.match(html, /<body class="app-booting">/, 'the boot class must exist before first paint');
  assert.match(html, /rel="preload" href="fonts\/vazirmatn-arabic\.woff2" as="font" type="font\/woff2" crossorigin/,
    'the Persian subset must start loading with the document');
  assert.doesNotMatch(html, /fonts\.(googleapis|gstatic)\.com/, 'fonts must be served from the app origin');
  assert.match(styles, /@font-face\{font-family:'Vazirmatn'[^}]*url\(fonts\/vazirmatn-arabic\.woff2\)[^}]*unicode-range:/,
    'self-hosted faces must keep their unicode-range so only used subsets download');
  assert.ok(styles.includes('body.app-booting .app,body.app-booting #mobileNav{visibility:hidden}'),
    'the app shell must stay unpainted so boot reflow does not count as CLS');
  assert.ok(styles.includes('body.app-booting{overflow:hidden}'),
    'a tall shell must not put a scrollbar beside a splash that cannot scroll');
  assert.match(orb, /document\.body\.classList\.remove\('app-booting'\)/);
  assert.match(orb, /splash\.classList\.add\('boot-screen--leaving'\)/, 'the splash fades out on the GPU instead of popping');
  assert.match(orb, /window\.setTimeout\(\(\) => \{[\s\S]{0,600}?splash\.remove\(\);[\s\S]{0,900}?\}, REDUCED && REDUCED\.matches \? 0 : 420\)/,
    'removal waits for the 420ms leave transition');
  assert.match(orb, /getElementById\('bootReadyStatus'\)/, 'readiness must be announced after the splash leaves');
  assert.match(orb, /status\.setAttribute\('role', 'status'\)/, 'the readiness notice must be a live region');
  assert.match(orb, /retry\?\.focus\(\{ preventScroll: true \}\)/, 'a stalled boot must focus the retry control');
  assert.match(app, /else document\.body\.classList\.remove\('app-booting'\)/, 'boot must not trap the shell when the splash module is unavailable');
  assert.ok((orb.match(/classList\.remove\('app-booting'\)/g) || []).length >= 2,
    'a stalled boot must reveal the shell instead of leaving it invisible');
});

test('keyboard users can skip the sidebar and the CI job is bounded and cached', () => {
  const design = read('design-system.css');
  assert.match(html, /<a class="skip-link" href="#mainContent">/, 'shell must expose a skip link as the first focusable element');
  assert.match(html, /<main class="main" id="mainContent" tabindex="-1">/, 'skip target must be focusable');
  assert.match(design, /\.skip-link:focus[^{]*\{[^}]*inset-block-start:12px/);
  assert.match(design, /\.main:focus\{outline:none\}/);

  const workflow = read('../.github/workflows/deploy.yml');
  assert.match(workflow, /^\s*timeout-minutes: \d+$/m, 'the CI job needs a hard time limit');
  assert.match(workflow, /cancel-in-progress: true/, 'superseded runs must not burn minutes');
  assert.match(workflow, /npm ci --no-audit --no-fund/, 'CI must install from the lockfile');
  assert.match(workflow, /actions\/cache@v4/, 'the Playwright browser download must be cached');
  assert.doesNotMatch(workflow, /npm install --prefix \/tmp\/k18os-browser[^\n]*\n[^\n]*install --with-deps/, 'system deps must be installed separately from the cached browsers');
});

test('every workflow runs the Node version the project declares', () => {
  // The defect this replaces: a second workflow (`ci.yml`) pinned Node 20 after
  // jsdom began depending on undici@8, which binds zlib.createZstdDecompress as
  // the module loads. Every jsdom test file died on import with "Cannot read
  // properties of undefined (reading 'bind')", so one commit was green in the
  // deploy workflow and red in the duplicate one. One workflow, one Node floor.
  const floor = (rootPackage.engines?.node || '').match(/\d+\.\d+\.\d+/)?.[0];
  assert.ok(floor, 'package.json must declare an engines.node floor, not a range without numbers');

  const parts = (v) => v.split('.').map(Number);
  const atLeast = (v, min) => {
    const a = parts(v); const b = parts(min);
    for (let i = 0; i < 3; i += 1) { if (a[i] !== b[i]) return a[i] > b[i]; }
    return true;
  };
  const nvmrc = read('../.nvmrc').trim();
  assert.match(nvmrc, /^\d+\.\d+\.\d+$/, '.nvmrc must pin an exact version, not a floating tag');
  assert.ok(atLeast(nvmrc, floor), `.nvmrc (${nvmrc}) must satisfy engines.node (${floor})`);

  const dir = path.join(root, '..', '.github', 'workflows');
  const workflows = fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
  assert.ok(workflows.length > 0, 'the repository must ship at least one workflow');
  for (const file of workflows) {
    const yml = fs.readFileSync(path.join(dir, file), 'utf8');
    const pinned = yml.match(/^\s*node-version:\s*\S+$/m);
    assert.equal(pinned, null, `${file} must not pin a second Node version; use node-version-file: .nvmrc`);
    if (/\bnpm (ci|install|run|test)\b/.test(yml)) {
      assert.match(yml, /node-version-file:\s*\.nvmrc/, `${file} runs npm and must take Node from .nvmrc`);
    }
  }
});

test('the production build minifies shipped JavaScript and CSS without rewriting source semantics', () => {
  const vm = require('node:vm');
  const { minifyJS, minifyCSS } = require('../../tools/minify.cjs');

  const minifyStep = buildScript.indexOf('node tools/minify.cjs public');
  assert.ok(minifyStep >= 0, 'the build must run the dependency-free minifier over public/');
  assert.ok(minifyStep < buildScript.indexOf('test -s public/index.html'),
    'minification must finish before the artifact assertions run');
  assert.match(buildScript, /node --check public\/kernel\.js/, 'the shipped kernel must be syntax-checked after minification');

  const js = [
    '// a comment that must not survive',
    "const label = 'two  spaces';",
    'const pattern = /a b+c/gi;',
    'const template = `x  y ${label}`;',
    'function add(a, b) {',
    '  return a + b;',
    '}',
    'console.log(add(2, 3), label, pattern.source, template);'
  ].join('\n');
  const jsOut = minifyJS(js);
  assert.ok(jsOut.length < js.length, 'minified JavaScript must be smaller than its source');
  assert.ok(!jsOut.includes('must not survive'), 'comments must be dropped');
  assert.ok(jsOut.includes("'two  spaces'"), 'string bodies must survive byte for byte');
  assert.match(jsOut, /\/a b\+c\/gi/, 'regex literals must survive byte for byte');
  assert.ok(jsOut.includes('`x  y ${label}`'), 'template literal bodies must survive byte for byte');
  assert.doesNotThrow(() => new vm.Script(jsOut), 'minified JavaScript must still parse');
  const evaluate = code => vm.runInNewContext(code + '\nJSON.stringify([add(2,3), label, pattern.source, template]);');
  assert.equal(evaluate(jsOut), evaluate(js), 'minified JavaScript must behave like its source');

  const css = '.card { color : red ; margin: 0  10px ; }\n/* removable */\n@media (max-width: 600px) { .card { display : none ; } }';
  const cssOut = minifyCSS(css);
  assert.ok(cssOut.length < css.length, 'minified CSS must be smaller than its source');
  assert.ok(!cssOut.includes('/*'), 'CSS comments must be dropped');
  assert.ok(cssOut.includes('.card{'), 'selectors lose the whitespace before a block');
  assert.ok(cssOut.includes('margin:0 10px'), 'whitespace that carries meaning inside a value must stay');
  assert.ok(cssOut.includes('@media (max-width:600px)'), 'media queries stay readable and valid');
  assert.ok(minifyCSS('.a{width:calc(100% - 2px);background:url(fonts/x.woff2)}')
    .includes('calc(100% - 2px)'), 'calc() arithmetic keeps its required spaces');
  assert.ok(minifyCSS('a{background:url(fonts/x.woff2)}')
    .includes('url(fonts/x.woff2)'), 'url() values are copied verbatim');
  assert.ok(minifyCSS('.a :hover{color:red}').startsWith('.a :hover'),
    'a descendant selector must not collapse into a pseudo-class');
});

test('the production build collapses the deferred modules into one ordered kernel script', () => {
  const os = require('node:os');
  const vm = require('node:vm');
  const bundler = require('../../tools/bundle.cjs');

  const copyStep = buildScript.indexOf('source-snapshot/app.js');
  const bundleStep = buildScript.indexOf('node tools/bundle.cjs public');
  const minifyStep = buildScript.indexOf('node tools/minify.cjs public');
  assert.ok(copyStep >= 0, 'the build must copy the canonical modules before bundling');
  assert.ok(bundleStep > copyStep, 'the bundler must run after the copy');
  assert.ok(minifyStep > bundleStep, 'kernel.js must exist before the minifier runs');
  assert.ok(buildScript.includes('node --check public/kernel.js'),
    'the artifact gate must syntax-check kernel.js');
  assert.ok(buildScript.includes('test -s public/kernel.js'),
    'the artifact gate must assert the kernel exists');
  for (const removed of ['app.js', 'time-engine.js', 'core.js', 'execution-engine.js', 'project-engine.js',
    'data-layer.js', 'storage.js', 'life-domain-engine.js', 'charts.js', 'notifications.js', 'settings.js']) {
    assert.ok(!buildScript.includes('test -s public/' + removed),
      'the artifact gate must not assert a file the bundler deletes: ' + removed);
  }

  // Document order is the load-order contract: engines and the data layer must
  // sit before app.js, exactly as index.html wrote them.
  const sourceTags = bundler.deferredScripts(html);
  const sources = sourceTags.map(tag => tag.src).filter(src => src !== 'orb-loader.js');
  assert.deepEqual(sources, ['time-engine.js', 'core.js', 'execution-engine.js', 'project-engine.js', 'plan-engine.js',
    'data-layer.js', 'storage.js', 'persistence.js', 'life-domain-engine.js', 'charts.js', 'glass-fold.js', 'app-runtime.js', 'view-logic.js', 'workspace-search.js', 'app-forms.js',
    'app-modal-sections.js', 'views.js', 'views-app.js', 'app.js', 'notifications.js', 'settings.js'],
    'the kernel must keep the document order of index.html');
  assert.equal(sourceTags[0].src, 'orb-loader.js', 'the splash orb keeps its own leading tag');

  // The separator contract: every module ends on a statement terminator, so the
  // "\n;\n" between modules can only ever be an empty statement.
  assert.equal(bundler.isStatementTerminated('const value = 1'), false);
  assert.equal(bundler.isStatementTerminated('const value = 1;'), true);
  assert.equal(bundler.isStatementTerminated('function boot() {}'), true);
  for (const source of sources) {
    assert.ok(bundler.isStatementTerminated(read(source)), source + ' must end on a statement terminator');
  }

  // Exercise the artifact rewrite on a throwaway copy: public/ is gitignored and
  // the canonical sources must stay untouched by the test run.
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'k18os-bundle-'));
  try {
    fs.cpSync(root, directory, { recursive: true });
    const report = bundler.bundle(directory);
    assert.deepEqual(report.sources, sources, 'the bundler must bundle every script and preserve order');
    assert.deepEqual(report.removed, sources, 'every bundled module must leave the artifact');

    const artifactHtml = fs.readFileSync(path.join(directory, 'index.html'), 'utf8');
    assert.deepEqual(bundler.deferredScripts(artifactHtml).map(tag => tag.src), ['orb-loader.js', 'kernel.js'],
      'the artifact must load the shell through exactly two deferred scripts');

    const kernel = fs.readFileSync(path.join(directory, 'kernel.js'), 'utf8');
    assert.doesNotThrow(() => new vm.Script(kernel, { filename: 'kernel.js' }),
      'the concatenated kernel must parse as one script');

    // app.js and settings.js open with a script-level 'use strict'. In the middle
    // of the kernel that directive would be inert, so each keeps strict mode
    // through an arrow wrapper: exactly two wrappers, both before their module.
    const strictSource = source => /^['"]use strict['"];\r?\n/.test(read(source));
    const expectedText = source => {
      const code = read(source);
      return strictSource(source) ? code.replace(/^['"]use strict['"];\r?\n/, '').trim() : code.replace(/\s+$/, '');
    };
    const strictModules = sources.filter(strictSource);
    assert.deepEqual(strictModules, ['storage.js', 'persistence.js', 'app-runtime.js', 'view-logic.js', 'workspace-search.js', 'app-forms.js', 'app-modal-sections.js', 'views.js', 'views-app.js', 'app.js', 'settings.js'], 'the strict modules must be known to the test');
    assert.equal(kernel.split(bundler.STRICT_WRAPPER_PREFIX).length - 1, strictModules.length,
      'every strict module keeps exactly one directive-prologue wrapper');
    for (const source of strictModules) {
      assert.ok(kernel.includes(bundler.STRICT_WRAPPER_PREFIX + expectedText(source)),
        source + ' must keep its "use strict" as a function-body directive');
    }

    let cursor = -1;
    for (const source of sources) {
      const body = expectedText(source);
      const emitted = strictSource(source)
        ? bundler.STRICT_WRAPPER_PREFIX + body + bundler.STRICT_WRAPPER_SUFFIX
        : body;
      const at = kernel.indexOf(emitted, cursor + 1);
      assert.ok(at > cursor, source + ' must appear intact and after the previous module');
      cursor = at + emitted.length;
      if (source !== sources[sources.length - 1]) {
        assert.equal(kernel.slice(cursor, cursor + bundler.MODULE_SEPARATOR.length), bundler.MODULE_SEPARATOR,
          'modules must be joined by the ASI-safe separator');
      }
    }
    assert.equal(report.kernelBytes, Buffer.byteLength(kernel, 'utf8'));
    assert.ok(!fs.existsSync(path.join(directory, 'app.js')), 'the bundled app.js must not ship twice');
    assert.ok(fs.existsSync(path.join(directory, 'orb-loader.js')), 'the splash orb ships on its own');

    const artifactSw = fs.readFileSync(path.join(directory, 'sw.js'), 'utf8');
    assert.ok(artifactSw.includes("'./kernel.js'"), 'the precache list must gain kernel.js');
    assert.ok(artifactSw.includes("'./orb-loader.js'"), 'the splash orb stays precached');
    for (const source of sources) {
      assert.ok(!artifactSw.includes("'./" + source + "'"), 'the precache list must drop ' + source);
    }
    const release = Number(sw.match(/k18os-v6-1-6-0-release-(\d+)/)[1]);
    // The bundle step folds the precache list but must not guess the cache name:
    // that belongs to tools/cache-name.cjs, which sees the final bytes.
    assert.ok(artifactSw.includes('k18os-v6-1-6-0-release-' + release),
      'bundling alone must leave the source cache name for the stamp step to replace');
    const stamped = require('../../tools/cache-name.cjs').stamp(directory);
    assert.match(stamped, /^k18os-v6-1-6-0-release-\d+$/, 'the stamp keeps the numeric shape');
    assert.notEqual(stamped, 'k18os-v6-1-6-0-release-' + release,
      'the stamped name must differ from the source label, or install never runs again');
    assert.ok(fs.readFileSync(path.join(directory, 'sw.js'), 'utf8').includes(stamped),
      'the stamped name must reach the artifact sw.js');
    const precached = [...artifactSw.matchAll(/'(\.\/[^']+)'/g)].map(match => match[1]);
    assert.ok(precached.length >= 15, 'the precache list must stay complete');
    for (const entry of precached) {
      assert.ok(fs.existsSync(path.join(directory, entry.replace(/^\.\//, ''))), 'missing precache entry: ' + entry);
    }

    assert.equal(bundler.bundle(directory).sources.length, 0, 'a second pass must be a no-op');

    // Behavioural proof of the separator and directive contract: a strict module
    // must stay strict next to a sloppy one, and neither may be swallowed by the
    // other's last statement.
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'k18os-strict-'));
    try {
      fs.writeFileSync(path.join(scratch, 'strict.js'),
        "'use strict';\n(function () { globalThis.__strict = (function () { return this; })() === undefined; })();\n");
      fs.writeFileSync(path.join(scratch, 'sloppy.js'),
        '(function () { globalThis.__sloppy = (function () { return this; })() === globalThis; })();\n');
      const mixed = bundler.buildKernel(scratch, ['strict.js', 'sloppy.js']).kernel;
      const sandbox = {};
      vm.runInNewContext(mixed, sandbox);
      assert.equal(sandbox.__strict, true, 'a strict module must keep strict mode inside the kernel');
      assert.equal(sandbox.__sloppy, true, 'a sloppy module must not inherit its neighbour strict mode');
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});


test('the boot path renders once and leaves the heavy charts and the cloud read off the first paint', () => {
  // boot used to call render() and then navigate('home'), which renders again:
  // every dashboard chart was built twice on a cold load.
  assert.match(app, /bind\(\);\s*\n[\s\S]{0,400}?navigate\('home'\);/, 'boot must reach the first view through navigate()');
  assert.ok(!/bind\(\);\s*\n\s*render\(\);/.test(app), 'boot must not render the first view twice');

  // The three home SVGs are scheduled, never built inline in renderHome.
  assert.ok(appViews.includes('scheduleHomeVisualizations(today);'), 'renderHome must schedule the charts');
  const renderHomeBody = appViews.slice(appViews.indexOf('function renderHome()'), appViews.indexOf('function renderHomePeriod'));
  assert.ok(!renderHomeBody.includes('renderHomeVisualizations('), 'renderHome must not build the charts synchronously');
  assert.match(views, /requestIdleCallback\(run, \{ timeout: 800 \}\)/);

  // Reading the cloud copy cannot change the first screen, so it waits for idle.
  assert.match(app, /requestIdleCallback\(syncCloudState, \{ timeout: 3000 \}\)/);

  // Glass panels sit on an opaque fill: the blur sampled a flat colour and cost a
  // full readback per element. The sticky top bar keeps its blur, where content
  // really does scroll underneath.
  const styles = read('styles.css');
  const panelRule = styles.match(/\.panel,\.stat,[^{]*\{([^}]*)\}/);
  assert.ok(panelRule, 'the glass panel rule must exist');
  assert.ok(!/backdrop-filter/.test(panelRule[1]), 'cards must not pay for a backdrop blur over an opaque background');
  const topbarRule = styles.match(/\n\.topbar\{([^}]*)\}/);
  assert.ok(topbarRule && /backdrop-filter:blur/.test(topbarRule[1]), 'the top bar keeps its blur over scrolling content');
});

test('the built shell starts the kernel download before the CSS finishes', () => {
  const bundle = read('../tools/bundle.cjs');
  assert.match(bundle, /rel="preload" href="kernel\.js" as="script"/, 'the kernel must be preloaded from the head, not discovered at the end of the body');
  assert.match(bundle, /rel="preload" href="orb-loader\.js" as="script"/, 'the splash engine must be preloaded too');
});

test('a deploy that changes the payload gives the service worker a new cache name', () => {
  // The bug this locks: the artifact sw.js was byte-identical on every deploy
  // (source says release-2, build always wrote release-3), so the browser never
  // saw a changed worker and install never ran again.
  const { cacheNameFor } = require('../../tools/cache-name.cjs');
  const base = 'k18os-v6-1-6-0-release-2';
  const first = cacheNameFor(base, 'kernel bytes A');
  assert.match(first, /^k18os-v6-1-6-0-release-\d+$/, 'the name keeps a numeric suffix');
  assert.equal(cacheNameFor(base, 'kernel bytes A'), first,
    'the same payload must produce the same name, or every build looks like a new deploy');
  assert.notEqual(cacheNameFor(base, 'kernel bytes B'), first,
    'a changed payload must produce a different name');
  assert.notEqual(first, base, 'the artifact must not reuse the source label as-is');
  assert.throws(() => cacheNameFor('k18os-v6-1-6-0-release-final', 'seed'), /numeric release suffix/,
    'a name without a release suffix must be refused');
  assert.throws(() => cacheNameFor(base, ''), /seed/,
    'a name without the payload cannot be derived');
  // The stamp must run after every artifact rewriter, or the name describes bytes
  // that never shipped.
  const buildScript = read('../vercel-build.sh');
  const compress = buildScript.indexOf('node tools/compress.cjs public');
  const stamp = buildScript.indexOf('node tools/cache-name.cjs public');
  const budget = buildScript.indexOf('node tools/budget.cjs public');
  assert.ok(compress >= 0 && stamp > compress, 'the stamp must follow compression');
  assert.ok(budget > stamp, 'the budget must be measured after the stamp');
});

test('line endings are not part of the cache identity', () => {
  // This is the bug the deploy gate caught: the same commit produced two names
  // because index.html keeps CRLF on Windows and LF on the Linux builder, while
  // every other file was byte-identical.
  const os = require('node:os');
  const { shippedSeed, STAMPED_FILES } = require('../../tools/cache-name.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'k18os-seed-'));
  const write = (name, text) => {
    const directory = path.join(root, name);
    fs.mkdirSync(directory, { recursive: true });
    for (const file of STAMPED_FILES) fs.writeFileSync(path.join(directory, file), text, 'utf8');
    return directory;
  };
  const lf = write('lf', '<html>\n<body>\n</body>\n</html>\n');
  const crlf = write('crlf', '<html>\r\n<body>\r\n</body>\r\n</html>\r\n');
  assert.equal(shippedSeed(crlf), shippedSeed(lf), 'CRLF and LF artifacts must hash the same');
  fs.rmSync(root, { recursive: true, force: true });
});

test('the release gate owns a named payload budget and a lab performance budget', () => {
  const buildScript = read('../vercel-build.sh');
  assert.match(buildScript, /node tools\/budget\.cjs public/, 'the build must print and enforce the named budgets');
  const budget = read('../tools/budget.cjs');
  for (const name of ['kernel', 'styles', 'shell', 'fonts', 'artifact']) {
    assert.match(budget, new RegExp("name: '" + name + "'"), 'budget "' + name + '" must exist');
  }
  assert.match(budget, /\*\*\/\*/, 'the artifact budget must cover the whole directory');
  const perf = read('../tests/perf-budget.cjs');
  assert.match(perf, /lcp: 2500/, 'LCP budget must stay at 2.5s');
  assert.match(perf, /window\.__k18osReady === true/, 'boot is the usable-app moment, not the splash brand dwell');
  assert.doesNotMatch(perf, /\.splash:not\(\[hidden\]\)/, 'the gate must not wait on a removed splash selector');
  assert.match(perf, /PERF_ENFORCE/, 'the lab run must be enforceable in CI');
  const workflow = read('../.github/workflows/deploy.yml');
  assert.match(workflow, /PERF_ENFORCE: "1"/, 'CI must enforce the performance budget, not only report it');
  assert.match(workflow, /node tests\/perf-budget\.cjs/);
});

test('failed sync keys also spend a budget shared by every instance', () => {
  const api = read('../api/state.js');
  assert.match(api, /import \{ createFailureBudget \} from '\.\/failure-budget\.js'/);
  assert.match(api, /const GLOBAL_FAILURE_LIMIT = 150/);
  assert.match(api, /const global = await globalFailureBudget\.count\(\)/);
  assert.match(api, /if \(global && !global\.allowed\) return rateLimited\(global\.retryAfter\)/);
  const budget = read('../api/failure-budget.js');
  assert.match(budget, /error\?\.precondition/, 'a lost increment race must be retried, not dropped');
  assert.match(budget, /return null;/, 'an unreachable store must degrade to the per-address budget');
  assert.match(read('../vercel-build.sh'), /test -s api\/failure-budget\.js/);
});

test('the storage card names the last writer and the number of queued edits', () => {
  assert.match(html, /id="syncProvenance"/, 'settings must expose the last-writer line');
  assert.match(app, /Store\.set\('provenance', JSON\.stringify\(\{ by, at/);
  assert.match(read('storage.js'), /provenance: 'k18os\.last-cloud-write\.v1'/);
  assert.match(app, /noteCloudWrite\('other'\)/, 'a merge from the other device must be recorded as such');
  assert.match(app, /noteCloudWrite\('this'\)/, 'a successful write is recorded as this device');
  assert.equal((app.match(/noteCloudWrite\('other'\)/g) || []).length, 3, 'pulling a copy, merging a copy and a 409 merge must all record the other device');
  assert.match(app, /pendingCloudEdits \+= 1/);
  assert.match(app, /pendingCloudEdits = 0/, 'a completed write clears the queue depth');
  assert.match(app, /آفلاین؛ تغییرات روی همین دستگاه می‌ماند/);
  assert.match(app, /addEventListener\('offline', renderSyncProvenance\)/);
});

test('the sync key wizard generates a strong key locally and names the host step', () => {
  assert.match(html, /id="generateCloudKey"/, 'settings must offer a generate-key action');
  assert.match(app, /crypto\.getRandomValues\(bytes\)/, 'the key must come from the platform CSPRNG');
  assert.match(app, /const key = 'K18OS-' \+ btoa/, 'the generated key keeps the documented prefix');
  assert.match(html, /K18OS_SYNC_KEY/, 'settings must name the environment variable the operator sets');
  assert.match(html, /چرخش کلید/, 'the rotation steps must be visible in settings');
  assert.ok(!/fetch\([^)]*generateCloudKey/.test(app), 'the generated key must never leave the device before the operator saves it');
});

test('the uptime probe checks the shell, the header set and the key gate', () => {
  const probe = read('../.github/workflows/uptime.yml');
  assert.match(probe, /cron: "\*\/15 \* \* \* \*"/, 'the deployment is probed every 15 minutes');
  assert.match(probe, /K18OS V6\.1\.6\.0/, 'the probe asserts the released version');
  assert.match(probe, /content-security-policy/, 'the probe asserts the shipped header set');
  assert.match(probe, /\$code" != "401"/, 'an unauthenticated API call must be a 401, not an outage');
  assert.match(probe, /announce:/, 'a failing probe must have an alert job, not only a red run');
  assert.match(probe, /issues: write/, 'the alert job needs permission to open its own issue');
  assert.match(probe, /actions\/github-script/, 'the alert uses the maintained GitHub script action');
});

test('every brand tile takes its corner from one token', () => {
  const styles = read('styles.css');
  const design = read('design-system.css');
  assert.match(styles, /\.b-badge\{[^}]*border-radius:var\(--r-3\)/, 'the maker badge must not hard-code its own radius');
  assert.match(design, /\.brand-mark\{border-radius:var\(--r-3\)/, 'the sidebar mark must share the tile radius');
  assert.match(design, /\.topbar \.avatar\{[^}]*border-radius:var\(--r-3\)/, 'the header tile must share the tile radius');
});

test('the same release build runs from npm on a developer machine', () => {
  const wrapper = read('../tools/build.cjs');
  // The wrapper must delegate to the deployed script instead of re-implementing
  // its gates, otherwise a local artifact and a deployed one can diverge.
  assert.match(wrapper, /vercel-build\.sh/, 'the wrapper delegates to the release script');
  assert.match(wrapper, /System32/, 'the WSL launcher is excluded by path before it is run');
  assert.match(wrapper, /GNU bash/i, 'only a real GNU bash is accepted');
  assert.equal(rootPackage.scripts.build, 'node tools/build.cjs');
  assert.match(vercelConfig.buildCommand, /vercel-build\.sh/, 'the deploy host keeps its own entry');
});

test('the published origin is gated against the exact built artifact', () => {
  const gate = read('../tools/verify-deploy.cjs');
  const workflow = read('../.github/workflows/deploy.yml');
  for (const file of ['index.html', 'kernel.js', 'design-system.css', 'styles.css', 'sw.js']) {
    assert.ok(gate.includes("'" + file + "'"), 'the deploy gate must compare ' + file);
  }
  assert.match(gate, /--wait/, 'a deploy is minutes behind the push, so the gate polls');
  assert.match(gate, /x-robots-tag|X-Robots-Tag/, 'the gate also checks the production header set');
  assert.equal(rootPackage.scripts['deploy:verify'], 'node tools/verify-deploy.cjs');
  assert.match(workflow, /node tools\/verify-deploy\.cjs --wait 600/);
  assert.match(workflow, /refs\/heads\/main/, 'a pull request has no deployment to compare');
});

test('the named budgets and the hard build limits cannot drift apart', () => {
  // Two places state the release ceiling: the readable table and the hard test in
  // the build script. When they disagree, the table can say ok while the build
  // refuses, or the hard limit allows what the table calls over.
  const table = read('../tools/budget.cjs');
  const numbers = Object.fromEntries([...table.matchAll(/name: '([a-z]+)',[^}]*max: ([\d_]+)/g)].map(m => [m[1], Number(m[2].replace(/_/g, ''))]));
  assert.ok(numbers.kernel && numbers.artifact, 'both ceilings are declared');
  assert.ok(buildScript.includes('-le ' + numbers.kernel), 'kernel hard limit equals the table');
  assert.ok(buildScript.includes('-le ' + numbers.artifact), 'artifact hard limit equals the table');
  assert.ok(numbers.artifact > numbers.kernel + numbers.styles, 'the artifact ceiling covers the parts it sums');
});
