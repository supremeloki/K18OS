'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { measureFile } = require('./source-coverage.cjs');
const { runJourney } = require('./coverage-journey.cjs');

const BASE_URL = process.env.K18OS_BASE_URL || 'http://127.0.0.1:4173';
const OUTPUT_DIR = path.join(process.cwd(), 'artifacts', 'browser');
const PAGE_TIMEOUT_MS = 20_000;
// axe is served same-origin by tests/csp-server.cjs: a Content-Security-Policy that
// forbids inline scripts must not be bypassed just to run the accessibility audit.
const AXE_URL = new URL('/__tests/axe.min.js', BASE_URL).href;
// The unit suite can prove the engines, but only the browser can prove how much
// of the shipped UI actually ran. The journey below is the same one a person
// takes; tests/csp-server.cjs serves the canonical sources so Chrome can attribute
// coverage to a module and a line instead of one minified blob.
//
// Floors are the measured baseline rounded down, never a wish: raise them when a
// journey step is added, never lower them to make a build pass.
const COVERAGE_FLOORS = {
  // The UI layer is what only the browser can prove, so only the UI layer is
  // gated here; the engines are gated by the unit suite where their numbers are
  // meaningful. Each floor is the measured baseline minus a small margin.
  //
  // The workspace UI moved out of app.js into views-app.js, so the two floors
  // are read together: app.js keeps the shell (state, persistence, boot, the
  // bindings) and views-app.js carries the renders and dialogs. Measured on the
  // 6.1.6.0 journey: app.js 36.0% (644/1789) and views-app.js 61.1% (747/1222)
  // against app.js alone at 40%+ before the split — the executed UI lines went
  // up, they did not move under the carpet.
  'app.js': 33,
  'views-app.js': 58,
  'app-forms.js': 55,
  'app-runtime.js': 65,
  'charts.js': 68,
  // The home visualisations moved out of app.js into views.js; the journey still
  // reaches the treemap, the heatmap, the matrix and the Sankey, so the new module
  // gets the same measured-minus-a-margin floor as the shell (42.3% measured).
  'views.js': 38
};

async function waitForReady(page, diagnostics) {
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: PAGE_TIMEOUT_MS });
  try {
    await page.waitForFunction(() => Boolean(window.K18OS), null, { timeout: PAGE_TIMEOUT_MS });
    // Hidden is enough: the splash sets visibility:hidden before it removes itself,
    // so the app is already uncovered and interactive at that point.
    await page.locator('#appSplash').waitFor({ state: 'hidden', timeout: PAGE_TIMEOUT_MS });
  } catch (error) {
    const state = await page.evaluate(() => ({
      title: document.title,
      readyState: document.readyState,
      k18os: typeof window.K18OS,
      splash: document.querySelector('#appSplash')?.className || 'removed',
      scripts: Array.from(document.scripts).map(script => ({ src: script.src, defer: script.defer })),
      bodyText: document.body.innerText.slice(0, 1200)
    })).catch(e => ({ diagnosticError: e.message }));
    await page.screenshot({ path: path.join(OUTPUT_DIR, 'boot-failure.png'), fullPage: true }).catch(() => {});
    throw new Error('K18OS boot did not reach ready state: ' + JSON.stringify({ state, ...diagnostics }) + '; cause: ' + error.message);
  }
}

// The entity form uses a select-only combobox (button + listbox) instead of a native
// <select>, so drive the real UI: open the picker, click the option, check what will submit.
async function chooseOption(page, name, value) {
  const trigger = page.locator('#formFields [data-select-trigger="' + name + '"]');
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const menu = page.locator('#formFields .select-menu:not([hidden])');
  await menu.locator('[data-value="' + value + '"]').click();
  const submitted = await page.locator('#formFields input[type="hidden"][name="' + name + '"]').inputValue();
  assert.equal(submitted, value, 'option picker "' + name + '" must submit ' + value);
}

// Every remaining native <select> (filters, time pickers, domain entry, notification
// priority) is upgraded in place by app.js: the original element stays as the value
// store, hidden, and a button + listbox pair is inserted right after it. Drive the
// visible control, then assert the value landed on the original element so the change
// listeners the views rely on still fire.
async function pickNative(page, selector, value) {
  const root = page.locator(selector + ' + .ui-select');
  const trigger = root.locator('.select-trigger');
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  await root.locator('.select-menu:not([hidden]) [role="option"][data-value="' + value + '"]').click();
  assert.equal(await page.locator(selector).inputValue(), value, 'picker for ' + selector + ' must submit ' + value);
}

async function assertNavigationSynced(page, view) {
  const current = page.locator('[data-view][aria-current="page"]');
  assert.equal(await current.count(), 2, 'both navigation surfaces must expose one current destination');
  for (const navId of ['sideNav', 'mobileNav']) {
    const button = page.locator('#' + navId + ' [data-view="' + view + '"]');
    assert.equal(await button.getAttribute('aria-current'), 'page', navId + ' current destination');
    assert.equal(await button.getAttribute('aria-controls'), 'view-' + view, navId + ' view relationship');
    assert.ok(await button.evaluate(node => node.classList.contains('active')), navId + ' active class');
  }
  assert.ok(await page.locator('#view-' + view).evaluate(node => node.classList.contains('active')), 'destination view must be visible');
}

async function checkNoHorizontalOverflow(page, label) {
  const dimensions = await page.evaluate(() => ({ viewport: window.innerWidth, document: document.documentElement.scrollWidth }));
  assert.ok(dimensions.document <= dimensions.viewport + 1, label + ' horizontal overflow: ' + JSON.stringify(dimensions));
}

// A @font-face that returns status "error" renders in the fallback and looks
// almost right, which is why the suite asserts the loaded state and not just the
// declaration: a font subset with a required table missing (post, for TrueType)
// fails here instead of shipping a silently different typeface.
async function auditFonts(page) {
  const faces = await page.evaluate(async () => {
    await document.fonts.ready;
    const rows = [];
    document.fonts.forEach(face => rows.push({ family: face.family, weight: face.weight, status: face.status }));
    return rows;
  });
  assert.ok(faces.length > 0, 'the shell must declare its self-hosted faces');
  const broken = faces.filter(face => face.status === 'error');
  assert.deepEqual(broken, [], 'a face failed to load: ' + JSON.stringify(broken));
  const unloaded = faces.filter(face => face.status === 'unloaded');
  assert.ok(unloaded.length <= faces.length - 1, 'at least one face must be loaded: ' + JSON.stringify(unloaded));
  return { faces: faces.length, loaded: faces.filter(face => face.status === 'loaded').length };
}

const AXE_PATH = path.join(__dirname, '..', 'node_modules', 'axe-core', 'axe.min.js');
const VISUAL_BASELINE_PATH = path.join(__dirname, 'baselines', 'visual-home.json');
const VISUAL_GRID = 16;

// The screenshot is decoded by the same browser that rendered it, so the suite
// needs no image library. A 16x16 average-colour grid is deliberately blunt: it
// catches a moved pane, a lost radius or a colour regression, and it does not
// fail because a font hinting engine shifted one antialiased pixel.
async function visualSignature(page, buffer) {
  return page.evaluate(async ({ base64, grid }) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + base64;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = grid;
    canvas.height = grid;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0, grid, grid);
    const pixels = context.getImageData(0, 0, grid, grid).data;
    const signature = [];
    for (let index = 0; index < pixels.length; index += 4) {
      signature.push(pixels[index], pixels[index + 1], pixels[index + 2]);
    }
    return signature;
  }, { base64: buffer.toString('base64'), grid: VISUAL_GRID });
}

async function auditVisualBaseline(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Freeze motion for a deterministic frame, then remove the override: leaving a
  // global animation-duration:0 rule on the page would change how every later
  // audit (axe, transitions, zoom) sees the app.
  const freeze = await page.addStyleTag({
    content: '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;caret-color:transparent!important}'
  });
  await page.evaluate(() => window.K18OS.navigate('home'));
  await page.waitForTimeout(1200);
  const buffer = await page.screenshot({ clip: { x: 0, y: 0, width: 1440, height: 960 } });
  const signature = await visualSignature(page, buffer);
  await freeze.evaluate(node => node.remove());
  await page.emulateMedia({ reducedMotion: null });

  if (process.env.UPDATE_VISUAL_BASELINE === '1' || !fs.existsSync(VISUAL_BASELINE_PATH)) {
    fs.mkdirSync(path.dirname(VISUAL_BASELINE_PATH), { recursive: true });
    fs.writeFileSync(
      VISUAL_BASELINE_PATH,
      JSON.stringify({ viewport: '1440x960', grid: VISUAL_GRID, signature }, null, 2) + '\n',
      'utf8'
    );
    return { created: true, mean: 0, max: 0 };
  }
  const baseline = JSON.parse(fs.readFileSync(VISUAL_BASELINE_PATH, 'utf8'));
  assert.equal(baseline.grid, VISUAL_GRID, 'the visual baseline was recorded with a different grid');
  assert.equal(baseline.signature.length, signature.length, 'the visual baseline has a different signature length');
  let total = 0;
  let max = 0;
  for (let index = 0; index < signature.length; index += 1) {
    const delta = Math.abs(signature[index] - baseline.signature[index]);
    total += delta;
    if (delta > max) max = delta;
  }
  const mean = total / signature.length;
  assert.ok(max <= 48, 'a screen region changed by ' + max + '/255; run with UPDATE_VISUAL_BASELINE=1 only after reviewing the screenshot');
  assert.ok(mean <= 10, 'the home screen drifted by ' + mean.toFixed(2) + '/255 on average; review the screenshot before updating the baseline');
  return { created: false, mean: Number(mean.toFixed(2)), max };
}

// Two independent browser profiles share one fake cloud. This is the claim the
// single-context 409 test cannot make: the second device really boots empty,
// pulls the first device's copy, and its storage card says the copy came from the
// other device. Both sides must then converge on the same record set.
async function auditTwoDevices(browser, backupJson) {
  const cloud = { state: null, etag: 0 };
  const errors = [];
  const devices = [];
  const openDevice = async label => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await context.addInitScript(() => {
      try { localStorage.setItem('k18os.cloud-key.v1', 'e2e-two-device-key-0123456789abcdef'); } catch {}
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(label + ': ' + error.message));
    await page.route('**/api/state', async route => {
      if (route.request().method() === 'GET') {
        const tag = cloud.state ? 'W/"cloud-' + cloud.etag + '"' : 'W/"empty"';
        await route.fulfill({
          status: 200, contentType: 'application/json', headers: { ETag: tag },
          body: JSON.stringify({ state: cloud.state, etag: tag })
        });
        return;
      }
      cloud.state = JSON.parse(route.request().postData()).state;
      cloud.etag += 1;
      const tag = 'W/"cloud-' + cloud.etag + '"';
      await route.fulfill({
        status: 200, contentType: 'application/json', headers: { ETag: tag },
        body: JSON.stringify({ ok: true, etag: tag })
      });
    });
    await waitForReady(page, { consoleErrors: errors, requestFailures: [] });
    const device = { label, context, page };
    devices.push(device);
    return device;
  };
  const createProject = async (device, name) => {
    const area = await device.page.evaluate(() => window.K18OS.getState().domains[0]?.id);
    assert.ok(area, device.label + ' must start with a domain to file a project under');
    await device.page.evaluate(() => window.K18OS.navigate('home'));
    await device.page.locator('#view-home [data-go="projects"]').click();
    await device.page.locator('#newProject').click();
    await device.page.locator('#formFields [name="name"]').fill(name);
    await chooseOption(device.page, 'area', area);
    await device.page.locator('#entityForm button[type="submit"]').click();
    await device.page.locator('#modal').waitFor({ state: 'hidden' });
  };
  const provenance = async device => {
    await device.page.evaluate(() => window.K18OS.navigate('settings'));
    await device.page.waitForTimeout(150);
    return device.page.locator('#syncProvenance').innerText();
  };

  try {
    const first = await openDevice('device A');
    // The first device starts from a real backup file, so it writes a workspace
    // this test did not hand-build record by record.
    await first.page.evaluate(() => window.K18OS.navigate('settings'));
    await first.page.setInputFiles('#importFile', {
      name: 'k18os-two-device.json',
      mimeType: 'application/json',
      buffer: Buffer.from(backupJson, 'utf8')
    });
    await first.page.locator('#confirmAccept').click();
    await first.page.locator('#confirmDialog').waitFor({ state: 'hidden' });
    // importData replaces the workspace and persists it before it resolves; the
    // confirmation closing first means the imported records are already in memory
    // and in local storage, so the sync below pushes them and not the pre-import copy.
    await first.page.waitForFunction(
      () => window.K18OS.getState().projects.length > 0,
      null, { timeout: 20_000 }
    );
    // An idle boot may not have reached the cloud yet; an explicit sync makes the
    // first write deterministic instead of racing the 3s idle callback.
    await first.page.evaluate(() => window.K18OS.navigate('settings'));
    await first.page.locator('#syncNow').click();
    for (let attempt = 0; attempt < 100 && cloud.etag < 1; attempt += 1) await first.page.waitForTimeout(100);
    assert.ok(cloud.etag >= 1, 'the first device must write its copy to the shared cloud');
    assert.ok(await first.page.evaluate(() => window.K18OS.getState().projects.length > 0), 'the imported workspace must contain a project');

    const second = await openDevice('device B');
    await second.page.waitForFunction(
      () => window.K18OS.getState().projects.length > 0,
      null, { timeout: 20_000 }
    );
    const pulledLine = await provenance(second);
    assert.match(pulledLine, /دستگاه دیگر/, 'the second device must name the other device as the source: ' + pulledLine);
    const pulledProjects = await second.page.evaluate(() => window.K18OS.getState().projects.map(project => project.name));

    await createProject(second, 'پروژهٔ دستگاه دوم');
    // The pull below can only see this project once the upload has landed; waiting
    // for that explicitly turns a 20s "not converged" timeout into a clear failure.
    for (let attempt = 0; attempt < 200 && cloud.etag < 2; attempt += 1) await second.page.waitForTimeout(100);
    assert.ok(cloud.etag >= 2, 'the second device must upload its project before the first one pulls');

    // The first device already knows this second project from the pull, so the
    // claim worth asserting is convergence plus the source line on the second one.
    await first.page.evaluate(() => window.K18OS.navigate('settings'));
    await first.page.locator('#syncNow').click();
    await first.page.waitForFunction(
      () => window.K18OS.getState().projects.some(project => project.name === 'پروژهٔ دستگاه دوم'),
      null, { timeout: 20_000 }
    );
    const mergedLine = await provenance(first);
    assert.match(mergedLine, /دستگاه دیگر|این دستگاه/, 'the first device must name a writer after merging: ' + mergedLine);
    const [aProjects, bProjects] = await Promise.all(devices.map(device =>
      device.page.evaluate(() => window.K18OS.getState().projects.map(project => project.name).sort())
    ));
    assert.deepEqual(aProjects, bProjects, 'both devices must converge on the same projects: ' + JSON.stringify({ aProjects, bProjects }));
    assert.deepEqual(errors, [], 'two-device run console errors: ' + errors.join(' | '));
    return {
      cloudWrites: cloud.etag,
      secondDeviceSaw: pulledLine,
      firstDeviceSaw: mergedLine,
      pulledProjects: pulledProjects.length,
      convergedProjects: aProjects.length
    };
  } finally {
    for (const device of devices) await device.context.close().catch(() => {});
  }
}

// 200% zoom on a 1440px desktop leaves the same 720 CSS pixels a 200%-zoomed
// browser gives. WCAG 1.4.10 asks the content to reflow without a horizontal
// scrollbar at that width, on every destination, not only on the home page.
// The unit suite can prove the engines, but only the browser can prove how much
// of the shipped bundle actually ran. Chrome's precise coverage is the honest
// number: it is the released file, executed by the released flows. The floor is
// enforced here, so a change that stops exercising the UI fails the build.
async function auditAppCoverage(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const diagnostics = { consoleErrors: [], requestFailures: [] };
  page.on('console', message => { if (message.type() === 'error') diagnostics.consoleErrors.push(message.text()); });
  page.on('requestfailed', request => diagnostics.requestFailures.push(request.url()));
  try {
    await page.coverage.startJSCoverage({ resetOnNavigation: false });
    await page.goto(new URL('/source.html', BASE_URL).href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.K18OS));
    const skips = await runJourney(page);
    const entries = await page.coverage.stopJSCoverage();
    const modules = {};
    for (const entry of entries) {
      const match = entry.url.match(/\/__tests\/src\/([a-z][a-z0-9-]*\.js)$/);
      if (!match) continue;
      const source = path.join(__dirname, '..', 'source-snapshot', match[1]);
      if (!fs.existsSync(source)) continue;
      modules[match[1]] = measureFile(entry, fs.readFileSync(source, 'utf8'));
    }
    assert.ok(Object.keys(modules).length >= 12, 'the coverage report must attribute every module: ' + Object.keys(modules).join(', '));
    assert.deepEqual(diagnostics.consoleErrors, [], 'the coverage journey must not log an error: ' + diagnostics.consoleErrors.join(' | '));
    assert.deepEqual(diagnostics.requestFailures, [], 'the coverage journey must not fail a request: ' + diagnostics.requestFailures.join(' | '));
    assert.deepEqual(skips, [], 'every coverage step must be able to run: ' + skips.join(' | '));
    const short = [];
    const table = [];
    for (const [name, floor] of Object.entries(COVERAGE_FLOORS)) {
      assert.ok(modules[name], 'the report is missing ' + name);
      table.push(name + ' ' + modules[name].percent + '% (' + modules[name].covered + '/' + modules[name].measurable + ') floor ' + floor + '%');
      if (modules[name].percent < floor) short.push(name + ' ' + modules[name].percent + '% < ' + floor + '%');
    }
    console.log('coverage: ' + table.join(' | '));
    assert.deepEqual(short, [], 'module coverage fell under its floor: ' + short.join(', '));
    return { modules };
  } finally {
    await context.close();
  }
}

// The single-column phone layout and the 1440px desktop were both covered, and a
// 768-1024px tablet fell between them: the home grid's fixed 300px track minimum
// pushed the document 30px wider than the viewport there, which also clipped the
// right gutter of the boot screen. This walks the widths in between.
async function auditTabletWidths(browser) {
  const widths = [1024, 900, 820, 768];
  const results = {};
  for (const width of widths) {
    const context = await browser.newContext({ viewport: { width, height: 1024 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const diagnostics = { consoleErrors: [], requestFailures: [] };
    page.on('pageerror', error => diagnostics.consoleErrors.push(error.message));
    await waitForReady(page, diagnostics);
    for (const view of ['home', 'execution', 'projects', 'settings']) {
      await page.evaluate(target => window.K18OS.navigate(target), view);
      await page.waitForTimeout(220);
      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth
      }));
      assert.ok(
        dimensions.document <= dimensions.viewport + 1,
        width + 'px ' + view + ' must not scroll horizontally: ' + JSON.stringify(dimensions)
      );
      results[width + ':' + view] = dimensions.document;
    }
    assert.deepEqual(diagnostics.consoleErrors, [], width + 'px console errors: ' + diagnostics.consoleErrors.join(' | '));
    await context.close();
  }
  return results;
}

async function auditZoom(browser) {
  const context = await browser.newContext({ viewport: { width: 720, height: 480 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const diagnostics = { consoleErrors: [], requestFailures: [] };
  page.on('pageerror', error => diagnostics.consoleErrors.push(error.message));
  await waitForReady(page, diagnostics);
  const results = {};
  for (const view of ['home', 'execution', 'settings', 'calendar']) {
    await page.evaluate(target => window.K18OS.navigate(target), view);
    await page.waitForTimeout(250);
    const dimensions = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      topbar: document.querySelector('.topbar')?.getBoundingClientRect().width || 0
    }));
    assert.ok(
      dimensions.document <= dimensions.viewport + 1,
      '200% zoom (' + view + ') must not scroll horizontally: ' + JSON.stringify(dimensions)
    );
    results[view] = dimensions.viewport;
  }
  assert.deepEqual(diagnostics.consoleErrors, [], 'zoom run console errors: ' + diagnostics.consoleErrors.join(' | '));
  await context.close();
  return results;
}

// The glass travels and fades on CSS transitions, so a wall-clock sleep can
// sample it mid-flight on a loaded machine (the suite has caught it a fifth of the
// way through a move, 4px outside the capsule). Wait until three consecutive
// rendered frames report the same geometry and opacity instead of guessing a
// duration; the frame cap keeps a stuck animation from hanging the run.
async function settleNavLens(page) {
  await page.evaluate(() => new Promise(resolve => {
    let last = '';
    let stable = 0;
    let frames = 0;
    const tick = () => {
      frames += 1;
      const lens = document.querySelector('#mobileNav .mobile-nav-lens');
      let key = 'absent';
      if (lens) {
        const rect = lens.getBoundingClientRect();
        key = [Math.round(rect.left), Math.round(rect.right), getComputedStyle(lens).opacity].join(':');
      }
      if (key === last) stable += 1; else { stable = 0; last = key; }
      if (stable >= 3 || frames > 600) return resolve();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
}

async function auditAccessibility(page, view) {
  if (!fs.existsSync(AXE_PATH)) {
    throw new Error('axe-core is missing; run npm ci before the browser acceptance suite');
  }
  await page.evaluate(target => window.K18OS.navigate(target), view);
  // Let theme/background transitions settle so contrast is measured on final colors.
  // A fixed sleep is not enough: the incoming view fades from opacity 0, and on a
  // loaded machine axe can sample it at ~12% opacity, where every text colour
  // fails contrast against the page behind it. Wait for the real end state.
  await page.waitForFunction(() => {
    const active = document.querySelector('.view.active');
    if (!active || Number(getComputedStyle(active).opacity) !== 1) return false;
    return document.getAnimations().every(animation => animation.playState !== 'running');
  }, null, { timeout: 8000 }).catch(() => {});
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.addScriptTag({ url: AXE_URL });
  const violations = await page.evaluate(async () => {
    const report = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
    return report.violations.map(violation => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.slice(0, 3).map(node => ({ target: node.target.join(' '), summary: node.failureSummary }))
    }));
  });
  assert.deepEqual(violations, [], 'WCAG A/AA violations on ' + view + ': ' + JSON.stringify(violations, null, 2));
}

async function auditKeyboardFlow(page) {
  // Start from a fresh document: Chrome keeps the sequential focus starting point
  // after a blur, so only a reload gives a real "first Tab stop" measurement.
  await waitForReady(page);
  await page.keyboard.press('Tab');
  const firstStop = await page.evaluate(() => ({
    cls: document.activeElement?.className || '',
    tag: document.activeElement?.tagName || ''
  }));
  assert.match(firstStop.cls, /skip-link/, 'the skip link must be the first Tab stop, got ' + JSON.stringify(firstStop));

  // Activating it must move focus (not just scroll) into the main landmark.
  await page.keyboard.press('Enter');
  const skipped = await page.evaluate(() => ({
    id: document.activeElement?.id || '',
    tag: document.activeElement?.tagName || ''
  }));
  assert.equal(skipped.id, 'mainContent', 'the skip link must move focus into #mainContent, got ' + JSON.stringify(skipped));

  // Enter on a task edit button opens the dialog, focuses a field, and Escape returns focus to it.
  await page.evaluate(() => window.K18OS.navigate('execution'));
  const trigger = page.locator('#view-execution [data-edit-task]').first();
  await trigger.focus();
  const taskId = await trigger.getAttribute('data-edit-task');
  await page.keyboard.press('Enter');
  await page.locator('#modal').waitFor({ state: 'visible' });
  // Opening defers default focus by ~40ms so a fast typist keeps their caret; assert the
  // end state, not the instant the class flips, or a loaded machine fails on that timer.
  await page.waitForFunction(() => document.querySelector('#modal')?.contains(document.activeElement), null, { timeout: 5000 });
  const focusInside = await page.evaluate(() => document.querySelector('#modal').contains(document.activeElement));
  assert.ok(focusInside, 'opening the dialog from the keyboard must move focus inside it');
  await page.keyboard.press('Escape');
  await page.locator('#modal').waitFor({ state: 'hidden' });
  const restored = await page.evaluate(id => document.activeElement?.getAttribute('data-edit-task') === id, taskId);
  assert.ok(restored, 'closing the dialog must return focus to the control that opened it');
}

async function auditThemeContrast(page) {
  const themes = ['turquoise', 'midnight', 'lime', 'crimson', 'light'];
  // Colour transitions must not be mid-flight when axe samples a theme: on a
  // loaded machine a 180ms fade can still be running after a fixed sleep and
  // produce half-applied colours (the old palette's text on the new palette's
  // background) that no user ever sees. Wait for the transitions to actually
  // finish, then for two frames, instead of trusting a wall-clock guess.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const settle = async () => {
    await page.waitForFunction(() => document.getAnimations().every(animation => animation.playState !== 'running'), null, { timeout: 5000 }).catch(() => {});
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  await page.evaluate(() => window.K18OS.navigate('home'));
  await page.evaluate(() => window.K18OS.navigate('settings'));
  for (const theme of themes) {
    for (const view of ['home', 'settings', 'plans']) {
      await page.evaluate(([target, name]) => {
        document.documentElement.dataset.theme = name;
        window.K18OS.navigate(target);
      }, [view, theme]);
      await settle();
      await page.addScriptTag({ url: AXE_URL });
      const violations = await page.evaluate(async () => {
        const report = await window.axe.run(document, { runOnly: { type: 'rule', values: ['color-contrast'] } });
        return report.violations.map(violation => ({
          id: violation.id,
          nodes: violation.nodes.slice(0, 3).map(node => ({ target: node.target.join(' '), summary: node.failureSummary }))
        }));
      });
      assert.deepEqual(violations, [], 'contrast violations in the ' + theme + ' theme on ' + view + ': ' + JSON.stringify(violations, null, 2));
    }
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = 'turquoise'; });
  await page.waitForTimeout(400);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
}

// A stored-XSS probe: the payload is inert when escaped and fires when it is not.
const XSS_PAYLOAD = '<img src=x onerror="window.__k18osXss=(window.__k18osXss||0)+1">K18XSS';

async function assertNoXssInView(page, label) {
  const verdict = await page.evaluate(() => ({
    fired: window.__k18osXss || 0,
    images: document.querySelectorAll('img[src="x"]').length,
    handlers: Array.from(document.querySelectorAll('*'))
      .filter(node => node.hasAttribute('onerror') || node.hasAttribute('onload')).length
  }));
  assert.equal(verdict.fired, 0, 'stored payload executed in ' + label + ': ' + JSON.stringify(verdict));
  assert.equal(verdict.images, 0, 'stored payload created an element in ' + label + ': ' + JSON.stringify(verdict));
  assert.equal(verdict.handlers, 0, 'stored payload survived as an inline handler in ' + label + ': ' + JSON.stringify(verdict));
}

async function auditStoredXss(page) {
  await page.evaluate(payload => {
    const state = window.K18OS.getState();
    const today = new Date().toISOString().slice(0, 10);
    const now = new Date().toISOString();
    for (const task of state.tasks) { task.title = payload; task.notes = payload; }
    for (const project of state.projects) { project.name = payload; project.desc = payload; project.next = payload; }
    for (const domain of state.domains) { domain.name = payload; domain.desc = payload; domain.notes = payload; }
    for (const entry of state.domainEntries) entry.note = payload;
    for (const review of state.reviews) { review.notes = payload; review.summary = payload; }
    for (const team of state.teams || []) team.name = payload;
    if (!state.events.length) state.events.push({ id: 'xss-event', title: payload, date: today, time: '09:00', duration: 30, repeat: 'none', createdAt: now });
    state.exam = state.exam || { subjects: [], studyLogs: [] };
    state.exam.subjects = state.exam.subjects || [];
    if (!state.exam.subjects.length) state.exam.subjects.push({ id: 'xss-subject', name: payload, coefficient: 1 });
    if (!state.notes.length) state.notes.push({ id: 'xss-note', title: payload, body: payload, createdAt: now });
    for (const note of state.notes) { note.title = payload; note.body = payload; }
    // Plans are rendered by their own view, so their free text is poisoned too.
    state.plans = state.plans || [];
    if (!state.plans.length) state.plans.push({ id: 'xss-plan', title: payload, vision: payload, status: 'active', phases: [] });
    for (const plan of state.plans) {
      plan.title = payload;
      plan.vision = payload;
      for (const phase of plan.phases || []) { phase.title = payload; phase.outcome = payload; }
    }
    // Only free-text fields are poisoned, so the workspace must still pass validation
    // and survive a reload. Validate first so a bad probe fails with the exact rule.
    const validation = window.K18Data.validateWorkspace(state);
    if (!validation.valid) throw new Error('poisoned workspace is invalid: ' + validation.errors.join('; '));
    localStorage.setItem('k18os.v4', JSON.stringify(state));
  }, XSS_PAYLOAD);

  await waitForReady(page);
  await page.waitForTimeout(500);

  for (const view of ['home', 'execution', 'calendar', 'hub', 'settings', 'domains', 'projects', 'plans', 'exam', 'review']) {
    await page.evaluate(target => window.K18OS.navigate(target), view);
    await page.waitForTimeout(200);
    await assertNoXssInView(page, view);
  }

  // The payload must survive as text; otherwise the probe proves nothing.
  await page.evaluate(() => window.K18OS.navigate('execution'));
  const markerVisible = await page.evaluate(() => document.body.innerText.includes('K18XSS'));
  assert.ok(markerVisible, 'poisoned records must survive normalization and render as text, not be silently dropped');

  // Attribute context: the edit form writes the title back into value="".
  await page.locator('#view-execution [data-edit-task]').first().click();
  await page.locator('#modal').waitFor({ state: 'visible' });
  await assertNoXssInView(page, 'edit dialog');
  const roundTrip = await page.locator('#formFields [name="title"]').inputValue();
  assert.equal(roundTrip, XSS_PAYLOAD, 'the edit form must read the stored title verbatim');
  await page.keyboard.press('Escape');
  await page.locator('#modal').waitFor({ state: 'hidden' });

  // Search echoes the query, which is the other string a user controls directly.
  await page.evaluate(() => { document.querySelector('#searchOverlay').hidden = false; });
  await page.locator('#searchInput').fill(XSS_PAYLOAD);
  await page.waitForTimeout(300);
  await assertNoXssInView(page, 'search results');
  await page.evaluate(() => { document.querySelector('#searchOverlay').hidden = true; });
}

// Chrome's own installability verdict, then a launch with the network off.
// Playwright opens an incognito context, so the browser always reports
// in-incognito; every other complaint is a real defect (a bad manifest field, a
// missing icon size, an inactive worker, a start_url outside the scope).
async function auditInstallability(page) {
  const session = await page.context().newCDPSession(page);
  const manifest = await session.send('Page.getAppManifest');
  assert.deepEqual(manifest.errors || [], [], 'manifest parse errors: ' + JSON.stringify(manifest.errors));
  const verdict = await session.send('Page.getInstallabilityErrors');
  const blocking = (verdict.installabilityErrors || []).filter(error => error.errorId !== 'in-incognito');
  assert.deepEqual(blocking, [], 'installability errors: ' + JSON.stringify(blocking));
  // The offline launch is only meaningful once the worker controls this page.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise(resolve => {
        const timer = setTimeout(resolve, 5000);
        navigator.serviceWorker.addEventListener('controllerchange', () => { clearTimeout(timer); resolve(); }, { once: true });
      });
    }
  });
  assert.equal(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), true,
    'the service worker must control the page before the offline launch');
  // An installed app that needs the network to open is not installed.
  const context = page.context();
  await context.setOffline(true);
  try {
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 25000 });
    await page.waitForFunction(() => Boolean(window.K18OS), null, { timeout: 25000 });
    await page.locator('#appSplash').waitFor({ state: 'hidden', timeout: 25000 });
  } finally {
    await context.setOffline(false);
  }
  return { manifestErrors: (manifest.errors || []).length, blockingInstallability: blocking.length, offlineLaunch: true };
}

(async () => {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true, ...(process.env.K18OS_BROWSER_CHANNEL ? { channel: process.env.K18OS_BROWSER_CHANNEL } : {}) });
  const runtimeErrors = [];
  try {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
    const desktopDiagnostics = { consoleErrors: [], requestFailures: [] };
    desktop.on('pageerror', error => runtimeErrors.push('desktop: ' + error.stack));
    desktop.on('console', message => { if (message.type() === 'error') desktopDiagnostics.consoleErrors.push(message.text()); });
    desktop.on('requestfailed', request => desktopDiagnostics.requestFailures.push({ url: request.url(), error: request.failure()?.errorText }));
    await waitForReady(desktop, desktopDiagnostics);
    assert.equal(await desktop.title(), 'K18OS V6.1.6.0 — سیستم‌عامل شخصی');
    const fonts = await auditFonts(desktop);
    const visualBaseline = await auditVisualBaseline(desktop);
    assert.ok(await desktop.locator('#sideNav').isVisible(), 'desktop sidebar navigation must be visible');
    assert.ok(!(await desktop.locator('#mobileNav').isVisible()), 'mobile navigation must be hidden on desktop');
    assert.equal(await desktop.locator('#sideNav [data-view]').count(), 6, 'desktop navigation has six destinations');
    await desktop.locator('#sideNav [data-view="execution"]').click();
    await assertNavigationSynced(desktop, 'execution');
    await desktop.locator('#sideNav [data-view="hub"]').click();
    await assertNavigationSynced(desktop, 'hub');
    await desktop.locator('#sideNav [data-view="home"]').click();
    await assertNavigationSynced(desktop, 'home');

    // A hub is a scoped workspace: its page takes the hub's name and every creation
    // action there is bound to that hub, not to a generic free-form picker.
    await desktop.locator('#sideNav [data-view="hub"]').click();
    await desktop.locator('[data-hub-category="finance"]').click();
    assert.ok(await desktop.locator('#view-domains').evaluate(node => node.classList.contains('active')), 'hub entry opens the domains workspace');
    assert.equal(await desktop.locator('#domainsTitle').innerText(), 'مالی و دارایی');
    assert.equal(await desktop.locator('#crumb').innerText(), 'هاب مرکزی › مالی و دارایی');
    assert.equal(await desktop.locator('#newDomain').innerText(), 'افزودن حوزه به این هاب');
    assert.ok(await desktop.locator('#hubNewTask').isVisible(), 'hub exposes a scoped task action');
    await desktop.locator('#newDomain').click();
    assert.equal(await desktop.locator('#formFields input[name="category"]').inputValue(), 'finance', 'a domain created in a hub carries that hub');
    assert.equal(await desktop.locator('#formFields [data-select-trigger="category"]').count(), 0, 'the hub category is locked, not a free picker');
    await desktop.locator('#formFields [name="name"]').fill('مالی خانگی');
    await desktop.locator('#entityForm button[type="submit"]').click();
    await desktop.locator('#modal').waitFor({ state: 'hidden' });
    assert.ok(await desktop.evaluate(() => window.K18OS.getState().domains.some(item => item.name === 'مالی خانگی' && item.category === 'finance')), 'hub-created domain must keep its category');
    await desktop.locator('#hubNewTask').click();
    const scopedAreaId = await desktop.locator('#formFields input[name="area"]').inputValue();
    assert.ok(scopedAreaId, 'a task created from a hub must preselect one of its domains');
    assert.ok(await desktop.evaluate(id => window.K18OS.getState().domains.some(item => item.id === id && item.category === 'finance'), scopedAreaId), 'the preselected area must belong to the same hub');
    await desktop.locator('#cancelModal').click();
    // Leaving the hub must drop the filter; the generic domains page shows everything again.
    await desktop.evaluate(() => window.K18OS.navigate('domains'));
    assert.equal(await desktop.locator('#domainsTitle').innerText(), 'حوزه‌های شخصی', 'leaving a hub clears its scope');

    // Create a real Life Domain through the UI.
    await desktop.evaluate(() => window.K18OS.navigate('domains'));
    await desktop.locator('#newDomain').click();
    await desktop.locator('#formFields [name="name"]').fill('حوزه E2E');
    await chooseOption(desktop, 'category', 'technology');
    await desktop.locator('#formFields [name="status"]').fill('در حال اجرا');
    await desktop.locator('#entityForm button[type="submit"]').click();
    await desktop.locator('#modal').waitFor({ state: 'hidden' });
    const domainId = await desktop.evaluate(() => window.K18OS.getState().domains.find(item => item.name === 'حوزه E2E')?.id);
    assert.ok(domainId, 'domain must persist after create');
    assert.ok((await desktop.locator('#domainList').innerText()).includes('داده ثبت نشده'), 'a domain without entries must remain explicitly unrecorded');

    // Record a typed, dated DomainEntry and verify it survives reload.
    const domainEntryDate = await desktop.evaluate(() => { const d=new Date(); return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'); });
    await desktop.locator('#domainEntryRecordedAt').fill(domainEntryDate);
    await pickNative(desktop, '#domainEntrySourceType', 'objective_metric');
    await pickNative(desktop, '#domainEntryValueType', 'number');
    await desktop.locator('#domainEntryValue').fill('87.2');
    await desktop.locator('#domainEntryUnit').fill('kg');
    await desktop.locator('#domainEntryNote').fill('اندازه‌گیری ثبت‌شده در تست مرورگر');
    await desktop.locator('#domainEntryEvidence').fill('https://example.com/e2e-evidence');
    await desktop.locator('#saveDomainEntry').click();
    await desktop.waitForFunction(({id,date}) => window.K18OS.getState().domainEntries.some(item => item.domainId===id && item.recordedAt===date && item.value==='87.2' && item.unit==='kg'), {id:domainId,date:domainEntryDate});
    assert.ok((await desktop.locator('.domain-entry-history').innerText()).includes('87.2 kg'), 'domain detail must show the recorded value and unit');
    assert.ok((await desktop.locator('.domain-entry-history').innerText()).includes(domainEntryDate), 'domain detail must show the recorded date');

    // Weekly and monthly reviews are independent and every supplied field remains visible.
    await pickNative(desktop, '#domainReviewPeriod', 'weekly');
    await desktop.locator('#domainReviewWins').fill('دستاورد واقعی E2E');
    await desktop.locator('#domainReviewBlocks').fill('مانع واقعی E2E');
    await desktop.locator('#domainReviewDecision').fill('تصمیم واقعی E2E');
    await desktop.locator('#domainReviewNext').fill('اقدام بعدی E2E');
    await desktop.locator('#domainReviewEvidence').fill('شاهد واقعی E2E');
    await desktop.locator('#saveDomainReview').click();
    await desktop.waitForFunction(id => window.K18OS.getState().reviews.some(item => item.domainId===id && item.period==='weekly'), domainId);
    await pickNative(desktop, '#domainReviewPeriod', 'monthly');
    await desktop.locator('#domainReviewDecision').fill('تصمیم ماهانه E2E');
    await desktop.locator('#saveDomainReview').click();
    await desktop.waitForFunction(id => window.K18OS.getState().reviews.filter(item => item.domainId===id).length===2, domainId);
    const domainReviewText = await desktop.locator('.domain-review-history').innerText();
    for (const field of ['دستاورد واقعی E2E','مانع واقعی E2E','تصمیم واقعی E2E','اقدام بعدی E2E','شاهد واقعی E2E','تصمیم ماهانه E2E']) assert.ok(domainReviewText.includes(field), 'domain review history must render '+field);

    await desktop.reload({ waitUntil: 'domcontentloaded' });
    await waitForReady(desktop, desktopDiagnostics);
    await desktop.evaluate(() => window.K18OS.navigate('domains'));
    assert.ok((await desktop.locator('.domain-entry-history').innerText()).includes('87.2 kg'), 'DomainEntry must persist across a full reload');
    assert.ok((await desktop.locator('.domain-review-history').innerText()).includes('دستاورد واقعی E2E'), 'domain reviews must persist across a full reload');

    // Create a project and link it to the new domain.
    await desktop.locator('#sideNav [data-view="home"]').click();
    await desktop.locator('#view-home [data-go="projects"]').click();
    await desktop.locator('#newProject').click();
    await desktop.locator('#formFields [name="name"]').fill('پروژه E2E');
    await chooseOption(desktop, 'area', domainId);
    await desktop.locator('#entityForm button[type="submit"]').click();
    await desktop.locator('#modal').waitFor({ state: 'hidden' });
    const projectId = await desktop.evaluate(() => window.K18OS.getState().projects.find(item => item.name === 'پروژه E2E')?.id);
    assert.ok(projectId, 'project must persist after create');

    const addTask = async (title, options = {}) => {
      await desktop.evaluate(() => window.K18OS.navigate('home'));
      await desktop.locator('#newTask').click();
      const form = desktop.locator('#formFields');
      await form.locator('[name="title"]').fill(title);
      await chooseOption(desktop, 'area', options.area || domainId);
      await chooseOption(desktop, 'projectId', options.projectId || projectId);
      await chooseOption(desktop, 'lane', options.lane || 'now');
      await chooseOption(desktop, 'status', options.status || 'todo');
      await chooseOption(desktop, 'priority', options.priority || 'بالا');
      if (options.due) await form.locator('[name="due"]').fill(options.due);
      if (options.repeat) await chooseOption(desktop, 'repeat', options.repeat);
      if (options.tags) await form.locator('[name="tags"]').fill(options.tags);
      if (options.description) await form.locator('[name="description"]').fill(options.description);
      if (options.plan) await chooseOption(desktop, 'planId', options.plan);
      if (options.planPhase) await chooseOption(desktop, 'planPhaseId', options.planPhase);
      await desktop.locator('#entityForm button[type="submit"]').click();
      return desktop.locator('#modal').waitFor({ state: 'hidden' }).catch(() => null);
    };

    const today = await desktop.evaluate(() => {
      const d = new Date();
      return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
    });
    const recurringTitle = 'کار تکرارشونده E2E';
    await addTask(recurringTitle,{lane:'now',status:'in_progress',priority:'بالا',due:today,repeat:'weekly',tags:'E2E، AI، E2E',description:'شرح اولیه'});
    let task = await desktop.evaluate(title => window.K18OS.getState().tasks.find(item => item.title === title), recurringTitle);
    assert.ok(task, 'task must persist after create');
    assert.equal(task.area,domainId);
    assert.equal(task.projectId,projectId);
    assert.equal(task.status,'in_progress');
    assert.deepEqual(task.tags,['E2E','AI']);
    assert.equal(task.repeat,'weekly');

    // Search, filter and sort are bound to persisted task data.
    await desktop.locator('#sideNav [data-view="execution"]').click();
    await desktop.locator('#taskSearch').fill('کار تکرارشونده E2E');
    assert.equal(await desktop.locator('#taskCount').innerText(),'۱ مورد');
    await pickNative(desktop, '#taskStatusFilter', 'blocked');
    assert.equal(await desktop.locator('#taskCount').innerText(),'۰ مورد');
    await pickNative(desktop, '#taskStatusFilter', 'all');
    await pickNative(desktop, '#taskSort', 'priority_desc');
    await desktop.locator('#taskSearch').fill('');
    const taskId = task.id;

    // Master plan: a life phase is filed under one label, and the work keeps its
    // own identity. Create the plan and its first phase through the real UI.
    await desktop.evaluate(() => window.K18OS.navigate('plans'));
    await desktop.locator('#newPlan').click();
    await desktop.locator('#formFields [name="title"]').fill('پلن E2E');
    await desktop.locator('#formFields [name="vision"]').fill('فاز زندگی که در تست مرورگر ثبت شد');
    await desktop.locator('#formFields [name="startDate"]').fill(today);
    await desktop.locator('#entityForm button[type="submit"]').click();
    await desktop.locator('#modal').waitFor({ state: 'hidden' });
    const plan = await desktop.evaluate(() => window.K18OS.getState().plans.find(item => item.title === 'پلن E2E'));
    assert.ok(plan?.id, 'plan must persist after create');
    assert.equal(await desktop.locator('.plan-card h2').filter({ hasText: 'پلن E2E' }).count(), 1, 'the plan board must render the new plan');

    await desktop.locator('[data-plan-add-phase]').click();
    await desktop.locator('#formFields [name="title"]').fill('فاز E2E');
    await desktop.locator('#formFields [name="outcome"]').fill('خروجی قابل سنجش فاز');
    await desktop.locator('#entityForm button[type="submit"]').click();
    await desktop.locator('#modal').waitFor({ state: 'hidden' });
    const phaseId = await desktop.evaluate(id => window.K18OS.getState().plans.find(item => item.id === id)?.phases?.[0]?.id, plan.id);
    assert.ok(phaseId, 'a plan phase must persist after create');
    assert.ok((await desktop.locator('.plan-card').innerText()).includes('فاز E2E'), 'the plan card must list its phase');

    // A task filed under the plan and its phase keeps its own record but gains the label.
    await addTask('کار پلن E2E', { area: domainId, projectId, plan: plan.id, planPhase: phaseId, lane: 'someday', status: 'todo' });
    const planTask = await desktop.evaluate(() => window.K18OS.getState().tasks.find(item => item.title === 'کار پلن E2E'));
    assert.equal(planTask.planId, plan.id);
    assert.equal(planTask.planPhaseId, phaseId);

    await desktop.evaluate(() => window.K18OS.navigate('plans'));
    const planCardText = await desktop.locator('.plan-card').filter({ hasText: 'پلن E2E' }).innerText();
    assert.ok(planCardText.includes('کار'), 'the plan card must summarise its linked work');
    assert.ok(planCardText.includes('۰٪'), 'a plan with no completed tasks must report zero progress');

    // Phase status is an explicit action from the card.
    await desktop.locator('[data-plan-phase-status="active"]').first().click();
    await desktop.waitForFunction(id => window.K18OS.getState().plans.find(item => item.id === id)?.phases?.[0]?.status === 'active', plan.id);

    // The phase sequence belongs to the owner: the arrow buttons reorder it, and
    // every phase keeps a contiguous order field afterwards.
    await desktop.locator('[data-plan-add-phase]').first().click();
    await desktop.locator('#formFields [name="title"]').fill('فاز دوم E2E');
    await desktop.locator('#entityForm button[type="submit"]').click();
    await desktop.locator('#modal').waitFor({ state: 'hidden' });
    const appendedOrder = await desktop.evaluate(id => window.K18OS.getState().plans.find(item => item.id === id).phases.map(phase => phase.title), plan.id);
    assert.deepEqual(appendedOrder.slice(0, 2), ['فاز E2E', 'فاز دوم E2E'], 'a new phase must be appended last');
    await desktop.locator('.plan-card [data-plan-phase-move="up"]').first().click();
    await desktop.waitForFunction(id => window.K18OS.getState().plans.find(item => item.id === id).phases[0].title === 'فاز دوم E2E', plan.id);
    const reordered = await desktop.evaluate(id => window.K18OS.getState().plans.find(item => item.id === id).phases.map(phase => phase.order), plan.id);
    assert.deepEqual(reordered.slice(0, 2), [0, 1], 'reordering must renumber every phase order');
    await desktop.locator('.plan-card [data-plan-phase-move="down"]').first().click();
    await desktop.waitForFunction(id => window.K18OS.getState().plans.find(item => item.id === id).phases[0].title === 'فاز E2E', plan.id);

    // Search must find plans and deep-link to the plan editor.
    await desktop.locator('#searchBtn').click();
    await desktop.locator('#searchInput').fill('پلن E2E');
    await desktop.locator('#searchResults .search-result[data-search-type="plan"]').first().click();
    await desktop.locator('#modal').waitFor({ state: 'visible' });
    assert.equal(await desktop.locator('#modalTitle').innerText(), 'ویرایش مسترپلن');
    await desktop.locator('#cancelModal').click();

    // A plan is only a label: deleting it drops the label but never the work.
    await desktop.evaluate(() => window.K18OS.navigate('plans'));
    await desktop.locator('.plan-card').filter({ hasText: 'پلن E2E' }).locator('[data-plan-delete]').click();
    await desktop.locator('#confirmAccept').click();
    await desktop.waitForFunction(id => !window.K18OS.getState().plans.some(item => item.id === id), plan.id);
    const survived = await desktop.evaluate(() => window.K18OS.getState().tasks.find(item => item.title === 'کار پلن E2E'));
    assert.ok(survived, 'deleting a plan must never delete the work filed under it');
    assert.equal(survived.planId, '', 'deleting a plan must clear its stale label');
    assert.equal(survived.planPhaseId, '');

    // Reload persistence is checked after the plan workflow below.
    await desktop.evaluate(() => window.K18OS.navigate('execution'));

    // Edit the task and verify a durable change-history event.
    await desktop.locator('#view-execution [data-edit-task="' + taskId + '"]').click();
    assert.ok(await desktop.locator('.task-history-list li').count() >= 1, 'created history should appear in edit form');
    // The deferred default focus must not steal the caret from a user who already started
    // typing: doing so merged the description into the title input.
    await desktop.evaluate(() => document.querySelector('#formFields [name="description"]').focus());
    await desktop.waitForTimeout(150);
    assert.equal(await desktop.evaluate(() => document.activeElement?.name), 'description', 'opening the form must not move focus away from an active field');
    await desktop.locator('#formFields [name="description"]').fill('شرح ویرایش‌شده');
    await desktop.locator('#entityForm button[type="submit"]').click();
    await desktop.locator('#modal').waitFor({ state: 'hidden' });
    await desktop.locator('#view-execution [data-edit-task="' + taskId + '"]').click();
    assert.ok((await desktop.locator('.task-history-panel').innerText()).includes('ویرایش کار'), 'edit event should be retained');
    await desktop.locator('#closeModal').click();

    // Completion creates the next recurrence and keeps both records. The click handler runs
    // after the service worker settles, so wait for the durable state instead of sampling once.
    await desktop.locator('#view-execution [data-complete="' + taskId + '"]').click();
    try {
      await desktop.waitForFunction(title => {
        const tasks = window.K18OS.getState().tasks.filter(item => item.title === title);
        return tasks.length === 2 && tasks.some(item => item.done) && tasks.some(item => !item.done);
      }, recurringTitle, { timeout: PAGE_TIMEOUT_MS });
    } catch (error) {
      const diagnostic = await desktop.evaluate(title => ({
        tasks: window.K18OS.getState().tasks.filter(item => item.title === title).map(item => ({ id: item.id, done: item.done, lane: item.lane, due: item.due, repeat: item.repeat, repeatUntil: item.repeatUntil || null })),
        total: window.K18OS.getState().tasks.length,
        toast: document.querySelector('#toast')?.textContent || '',
        button: Boolean(document.querySelector('#view-execution [data-complete="' + title + '"]'))
      }), taskId);
      throw new Error('recurrence was not created: ' + JSON.stringify(diagnostic) + '; cause: ' + error.message);
    }
    const recurrenceState = await desktop.evaluate(title => {
      const state = window.K18OS.getState();
      return {
        tasks: state.tasks.filter(item => item.title === title),
        actions: state.taskHistory.filter(item => item.taskId && state.tasks.some(task => task.title === title && task.id === item.taskId)).map(item => item.action)
      };
    }, recurringTitle);
    assert.equal(recurrenceState.tasks.length,2,'one completed occurrence and one next occurrence must exist');
    assert.equal(recurrenceState.tasks.filter(item=>item.done).length,1);
    assert.ok(recurrenceState.tasks.some(item=>!item.done && item.due && item.due>today));
    assert.ok(recurrenceState.actions.includes('completed'));
    assert.ok(recurrenceState.actions.includes('recurrence_created'));

    // V6.1.6.0 has no lane ceiling: a fourth active NOW item is accepted, stays in
    // NOW, and the lane is ordered manually instead of overflowing into NEXT.
    await addTask('کار NOW دوم E2E',{lane:'now',status:'todo'});
    await addTask('کار NOW سوم E2E',{lane:'now',status:'todo'});
    await desktop.evaluate(() => window.K18OS.navigate('home'));
    await desktop.locator('#newTask').click();
    await desktop.locator('#formFields [name="title"]').fill('کار NOW چهارم E2E');
    await chooseOption(desktop, 'lane', 'now');
    await chooseOption(desktop, 'status', 'todo');
    await desktop.locator('#entityForm button[type="submit"]').click();
    await desktop.waitForFunction(
      () => window.K18OS.getState().tasks.some(item => item.title === 'کار NOW چهارم E2E' && !item.done && item.lane === 'now'),
      null, { timeout: 10000 }
    );
    const laneState = await desktop.evaluate(() => {
      const titles = ['کار NOW دوم E2E','کار NOW سوم E2E','کار NOW چهارم E2E'];
      return window.K18OS.getState().tasks
        .filter(item => titles.includes(item.title))
        .map(item => ({ title: item.title, lane: item.lane, done: item.done }));
    });
    assert.equal(laneState.length, 3, 'every manually created NOW task must persist');
    assert.ok(laneState.every(item => item.lane === 'now' && !item.done),
      'no task may be demoted out of NOW: ' + JSON.stringify(laneState));

    // Manual priority: ▲ moves the last NOW card exactly one slot up, the move is
    // persisted on the task, and the re-render keeps the new position.
    const manualBefore = await desktop.evaluate(() => {
      const rows = [...document.querySelectorAll('#homeNow article.task-row[data-task-id]')];
      const last = rows[rows.length - 1];
      return last ? { id: last.dataset.taskId, index: rows.length - 1, count: rows.length } : null;
    });
    assert.ok(manualBefore && manualBefore.count >= 2, 'manual ordering needs at least two NOW cards on the board');
    await desktop.locator(`#homeNow [data-task-move="up"][data-task-id="${manualBefore.id}"]`).click();
    const manualAfter = await desktop.evaluate(id => {
      const rows = [...document.querySelectorAll('#homeNow article.task-row[data-task-id]')];
      const task = window.K18OS.getState().tasks.find(item => item.id === id);
      return { index: rows.findIndex(node => node.dataset.taskId === id), rank: task?.order ?? null };
    }, manualBefore.id);
    assert.equal(manualAfter.index, manualBefore.index - 1, '▲ must move the card exactly one slot up');
    assert.ok(Number.isInteger(manualAfter.rank), 'a manual move must persist an explicit rank on the task');

    // Home is one tidy column: the charts sit inside a collapsed <details>, so the
    // boards above stay readable. Prove it starts closed, test the treemap that
    // replaced the portfolio doughnut, then open it to reach the range controls.
    await desktop.evaluate(() => window.K18OS.navigate('home'));
    assert.equal(await desktop.locator('#homeMore').evaluate(node => node.open), false,
      'the analytics block must be collapsed by default');
    const treemap = desktop.locator('#projectTreemapSvg');
    assert.equal(await treemap.count(), 1, 'the project portfolio must render as a treemap');
    assert.equal(await treemap.getAttribute('viewBox'), null, 'the treemap must use real pixels, not a viewBox');
    assert.ok(Number(await treemap.getAttribute('width')) > 0, 'the treemap must measure its box');
    assert.ok(await desktop.locator('#projectTreemapLegend [data-treemap-legend]').count() >= 1,
      'the treemap legend must list the visible areas');
    assert.equal(await desktop.locator('#projectDistribution table.sr-only').count(), 1,
      'the treemap must expose an accessible table');
    await treemap.focus();
    await desktop.keyboard.press('ArrowLeft');
    await desktop.waitForFunction(
      () => Boolean(document.querySelector('#projectTreemapSvg')?.getAttribute('aria-activedescendant')),
      null, { timeout: 5000 }
    );
    assert.ok((await desktop.locator('#projectTreemapStatus').innerText()).length > 0,
      'the treemap cursor must be announced in the live region');
    // Any width change re-renders the SVG through ResizeObserver; the keyboard
    // cursor must survive that rewrite instead of silently dropping to <body>.
    await desktop.evaluate(() => {
      const box = document.querySelector('#projectDistribution');
      if (box) box.style.maxWidth = '92%';
    });
    await desktop.waitForTimeout(250);
    assert.equal(await desktop.evaluate(() => document.activeElement?.id), 'projectTreemapSvg',
      'a resize re-render must keep the treemap keyboard focus');
    await desktop.evaluate(() => {
      const box = document.querySelector('#projectDistribution');
      if (box) box.style.maxWidth = '';
    });
    await desktop.waitForTimeout(200);
    await desktop.keyboard.press('Escape');
    await desktop.waitForFunction(
      () => document.querySelector('#projectTreemapSvg')?.getAttribute('aria-activedescendant') === null,
      null, { timeout: 5000 }
    );

    await desktop.locator('#homeMore > summary').click();
    await desktop.locator('#homeRangeControls [data-home-range="7"]').click();
    assert.ok((await desktop.locator('#homeRangeLabel').innerText()).length>0);
    assert.notEqual((await desktop.locator('#homePeriodCreated').innerText()).trim(),'۰');
    assert.ok(await desktop.locator('#homeMilestoneProgress').count()===1);
    const completionBar = desktop.locator('#homeCompletionTrend [data-home-drill="completion-date"]').last();
    if (await completionBar.count()) {
      await completionBar.click();
      assert.ok(await desktop.locator('#view-execution').evaluate(node=>node.classList.contains('active')));
      assert.ok(await desktop.locator('#taskDateFilter').inputValue());
    }
    await desktop.reload({waitUntil:'domcontentloaded'});
    await waitForReady(desktop,{consoleErrors:[],requestFailures:[]});
    const persisted = await desktop.evaluate(title => {
      const state=window.K18OS.getState();
      return {
        task:state.tasks.some(item=>item.title===title),
        history:state.taskHistory.some(item=>item.action==='completed'&&item.title===title),
        linkedProject:state.tasks.some(item=>item.title===title&&item.projectId)
      };
    },recurringTitle);
    assert.ok(persisted.task && persisted.history && persisted.linkedProject,'task, project relationship and history must survive reload');
    await desktop.evaluate(() => window.K18OS.navigate('home'));
    await desktop.locator('#homeMore > summary').click();
    await desktop.locator('#homeRangeControls [data-home-range="30"]').click();
    await checkNoHorizontalOverflow(desktop, 'desktop 1440px');
    await desktop.screenshot({ path: path.join(OUTPUT_DIR, 'desktop-1440x960.png'), fullPage: true });

    // Phase 10: exercise real Settings controls, persistence, diagnostics and recovery flows.
    await desktop.locator('#sideNav [data-view="settings"]').click();
    await assertNavigationSynced(desktop, 'settings');
    await desktop.locator('[data-theme-choice="midnight"]').click();
    assert.equal(await desktop.locator('html').getAttribute('data-theme'), 'midnight', 'theme selection must apply immediately');
    assert.equal(await desktop.locator('[data-theme-choice="midnight"]').getAttribute('aria-pressed'), 'true', 'active theme card must expose its selected state');
    assert.equal(await desktop.locator('#themeSelect').inputValue(), 'midnight', 'hidden theme select must stay in sync for assistive fallbacks');
    assert.ok((await desktop.locator('#themePreferenceStatus').innerText()).includes('ذخیره شد'), 'theme persistence must report success');
    await desktop.locator('#timeZoneSelect').fill('Asia/Tehran');
    await desktop.locator('#timeZoneSelect').dispatchEvent('change');
    await desktop.waitForFunction(() => window.K18Data.createSettingsStore(localStorage).read().timeZone === 'Asia/Tehran');
    await desktop.locator('#timeZoneSelect').fill('Mars/Olympus');
    await desktop.locator('#timeZoneSelect').dispatchEvent('change');
    assert.ok((await desktop.locator('#timeZoneStatus').innerText()).includes('معتبر نیست'), 'invalid IANA timezone must be rejected');
    assert.equal(await desktop.locator('#timeZoneSelect').inputValue(), 'Asia/Tehran');
    await desktop.locator('#notificationsEnabled').uncheck();
    await pickNative(desktop, '#weeklyReviewDay', '1');
    const setTime = async (id, hour, minute) => {
      const picker = '[data-time-picker="' + id + '"] [data-time-part=';
      await pickNative(desktop, picker + '"hour"]', hour);
      await pickNative(desktop, picker + '"minute"]', minute);
    };
    await setTime('dailyCheckinTime', '19', '15');
    await desktop.locator('#quietHoursEnabled').check();
    await setTime('quietHoursStart', '22', '00');
    await setTime('quietHoursEnd', '07', '00');
    assert.equal(await desktop.locator('#dailyCheckinTime').inputValue(), '19:15', '24-hour picker must write back the canonical time value');
    await desktop.locator('#inAppNotificationsEnabled').uncheck();
    await desktop.locator('#notificationCategories [data-notification-category="critical"]').uncheck();
    await pickNative(desktop, '#notificationCategories [data-notification-priority="reminders"]', '80');
    // Browser-owned permission is granted only through an explicit user action in a secure context.
    await desktop.context().grantPermissions(['notifications'], { origin: new URL(BASE_URL).origin });
    await desktop.locator('#enableNotifications').click();
    const permissionState = async () => desktop.evaluate(() => ({
      permission: 'Notification' in window ? Notification.permission : 'missing',
      secure: window.isSecureContext,
      status: document.querySelector('#notificationEngineStatus')?.textContent || ''
    }));
    await desktop.waitForFunction(
      () => 'Notification' in window && Notification.permission === 'granted',
      null, { timeout: 10_000 }
    ).catch(async error => {
      throw new Error('browser notification permission was not granted: ' + JSON.stringify(await permissionState()) + '; cause: ' + error.message);
    });
    await desktop.waitForFunction(() => JSON.parse(localStorage.getItem('k18os.notification-preferences.v1') || '{}').channels?.browser === true);
    await desktop.locator('#testNotification').click();
    await desktop.waitForFunction(() => document.querySelector('#notificationEngineStatus').textContent.includes('اعلان آزمایشی فرستاده شد'));

    const phase10Settings = await desktop.evaluate(() => ({
      settings: JSON.parse(localStorage.getItem('k18os.settings.v1') || '{}'),
      preferences: JSON.parse(localStorage.getItem('k18os.notification-preferences.v1') || '{}')
    }));
    assert.equal(phase10Settings.settings.theme, 'midnight');
    assert.equal(phase10Settings.settings.timeZone, 'Asia/Tehran');
    assert.equal(phase10Settings.preferences.enabled, false);
    assert.equal(phase10Settings.preferences.weeklyReviewDay, 1);
    assert.equal(phase10Settings.preferences.dailyCheckinTime, '19:15');
    assert.equal(phase10Settings.preferences.quietHours.start, '22:00');
    assert.equal(phase10Settings.preferences.quietHours.end, '07:00');
    assert.equal(phase10Settings.preferences.channels.inApp, false);
    assert.equal(phase10Settings.preferences.channels.browser, true);
    assert.equal(phase10Settings.preferences.categories.critical, false);
    assert.equal(phase10Settings.preferences.priorities.reminders, 80);
    const diagnosticsText = await desktop.locator('#settingsDiagnostics').innerText();
    assert.ok(diagnosticsText.includes('ذخیره‌سازی محلی'), 'diagnostics must report local storage capability in Persian');
    assert.ok(diagnosticsText.includes('شبکه'), 'diagnostics must report network state in Persian');
    assert.ok(diagnosticsText.includes('اعلان مرورگر'), 'diagnostics must report browser permission state in Persian');
    assert.ok(diagnosticsText.includes('Secure context'), 'diagnostics must report secure-context requirements');
    assert.ok(diagnosticsText.includes('Notification API'), 'diagnostics must report Notification API support');
    assert.ok(!/[0-9]/.test(diagnosticsText.replace(/K18OS|6\.1\.6|V6/g, '')), 'diagnostics must not leak Latin digits');
    assert.ok(diagnosticsText.includes('Service Worker'), 'diagnostics must report service-worker control');
    assert.ok((await desktop.locator('#settingsAboutVersion').innerText()).includes('K18OS'), 'About must expose the application identity');

    // Settings and notification preferences must survive a full browser reload.
    await desktop.reload({ waitUntil: 'domcontentloaded' });
    await waitForReady(desktop, { consoleErrors: [], requestFailures: [] });
    await desktop.locator('#sideNav [data-view="settings"]').click();
    assert.equal(await desktop.locator('html').getAttribute('data-theme'), 'midnight');
    assert.equal(await desktop.locator('#timeZoneSelect').inputValue(), 'Asia/Tehran');
    assert.equal(await desktop.locator('#notificationsEnabled').isChecked(), false);
    assert.equal(await desktop.locator('#weeklyReviewDay').inputValue(), '1');
    assert.equal(await desktop.locator('#dailyCheckinTime').inputValue(), '19:15');
    assert.equal(await desktop.locator('#quietHoursEnabled').isChecked(), true);
    assert.equal(await desktop.locator('#inAppNotificationsEnabled').isChecked(), false);
    assert.equal(await desktop.locator('#browserNotificationsEnabled').isChecked(), true);
    assert.equal(await desktop.locator('#notificationCategories [data-notification-category="critical"]').isChecked(), false);
    assert.equal(await desktop.locator('#notificationCategories [data-notification-priority="reminders"]').inputValue(), '80');

    // Export includes versioned workspace data plus local theme/notification preferences.
    const backupDownloadPromise = desktop.waitForEvent('download');
    await desktop.locator('#exportData').click();
    const backupDownload = await backupDownloadPromise;
    const backupPath = path.join(OUTPUT_DIR, 'phase10-backup.json');
    await backupDownload.saveAs(backupPath);
    const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    assert.equal(backup.app, 'K18OS');
    assert.ok(backup.data.domainEntries.some(item => item.value === '87.2'), 'backup must include DomainEntry history');
    assert.ok(backup.data.reviews.some(item => item.domainId === domainId && item.period === 'monthly'), 'backup must include per-domain review history');
    assert.ok(backup.data.__k18osLocalData['k18os.settings.v1'], 'backup must include versioned settings');
    assert.ok(backup.data.__k18osLocalData['k18os.notification-preferences.v1'], 'backup must include notification preferences');

    // Destructive confirmations are an in-page dialog now, so the test drives the
    // dialog's buttons instead of a native window.confirm().
    const answerDialog = async action => {
      await desktop.locator('#confirmDialog.open').waitFor({ state: 'visible', timeout: 20_000 });
      await desktop.locator(action === 'accept' ? '#confirmAccept' : '#confirmCancel').click();
    };

    // Import cancellation and reset cancellation must leave the current workspace intact.
    const stateBeforeCancel = await desktop.evaluate(() => window.K18OS.getState());
    const importCancel = answerDialog('dismiss');
    await desktop.locator('#importFile').setInputFiles(backupPath);
    await importCancel;
    assert.deepEqual(await desktop.evaluate(() => window.K18OS.getState()), stateBeforeCancel, 'cancelled import must not mutate workspace data');
    const resetCancel = answerDialog('dismiss');
    await desktop.locator('#resetData').click();
    await resetCancel;
    assert.deepEqual(await desktop.evaluate(() => window.K18OS.getState()), stateBeforeCancel, 'cancelled reset must preserve workspace data');

    // Confirm reset, then restore the exact backup and verify settings/data recovery.
    const resetConfirm = answerDialog('accept');
    await desktop.locator('#resetData').click();
    await resetConfirm;
    await desktop.waitForFunction(() => window.K18OS.getState().tasks.length === 0 && window.K18OS.getState().domainEntries.length === 0);
    const importConfirm = answerDialog('accept');
    await desktop.locator('#importFile').setInputFiles(backupPath);
    await importConfirm;
    await desktop.waitForFunction(({title,entryValue}) => window.K18OS.getState().tasks.some(item => item.title === title) && window.K18OS.getState().domainEntries.some(item => item.value === entryValue), {title:recurringTitle,entryValue:'87.2'});
    await desktop.reload({ waitUntil: 'domcontentloaded' });
    await waitForReady(desktop, { consoleErrors: [], requestFailures: [] });
    await desktop.locator('#sideNav [data-view="settings"]').click();
    assert.equal(await desktop.locator('html').getAttribute('data-theme'), 'midnight', 'backup restore must recover theme');
    assert.equal(await desktop.locator('#timeZoneSelect').inputValue(), 'Asia/Tehran', 'backup restore must recover timezone');
    assert.equal(await desktop.locator('#notificationsEnabled').isChecked(), false, 'backup restore must recover notification master switch');
    assert.equal(await desktop.locator('#weeklyReviewDay').inputValue(), '1', 'backup restore must recover weekly review day');
    assert.equal(await desktop.locator('#notificationCategories [data-notification-priority="reminders"]').inputValue(), '80', 'backup restore must recover category priorities');

    // Phase 8: exercise TimeBlock create, calendar visibility, edit, backup persistence and delete.
    const timeBlockDate = await desktop.evaluate(() => {
      const d = new Date();
      return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
    });
    await desktop.evaluate(() => window.K18OS.navigate('calendar'));
    await desktop.locator('#showWeekView').click();
    await desktop.locator('#calendarAddTimeBlock').click();
    await desktop.locator('#formFields [name="title"]').fill('TimeBlock CRUD E2E');
    await desktop.locator('#formFields [name="date"]').fill(timeBlockDate);
    await desktop.locator('#formFields [name="startTime"]').fill('09:00');
    await desktop.locator('#formFields [name="endDate"]').fill(timeBlockDate);
    await desktop.locator('#formFields [name="endTime"]').fill('10:30');
    await desktop.locator('#formFields [name="timeZone"]').fill('UTC');
    await chooseOption(desktop, 'category', 'study');
    await desktop.locator('#formFields [name="actualMinutes"]').fill('45');
    await desktop.locator('#formFields [name="notes"]').fill('Phase 8 browser acceptance');
    await desktop.locator('#entityForm button[type="submit"]').click();
    await desktop.locator('#modal').waitFor({ state: 'hidden' });
    const timeBlockId = await desktop.evaluate(title => window.K18OS.getState().timeBlocks.find(item => item.title === title)?.id, 'TimeBlock CRUD E2E');
    assert.ok(timeBlockId, 'TimeBlock must persist after create');
    let timeBlock = await desktop.evaluate(id => window.K18OS.getState().timeBlocks.find(item => item.id === id), timeBlockId);
    assert.equal(timeBlock.timeZone, 'UTC');
    assert.equal(timeBlock.actualMinutesRecorded, true);
    assert.equal(timeBlock.actualMinutes, 45);
    await desktop.locator('#showMonthView').click();
    const monthDay = desktop.locator('#calGrid [data-day="' + timeBlockDate + '"]');
    await monthDay.waitFor({ state: 'visible' });
    assert.equal(await monthDay.locator('.cal-marker').count(), 1, 'month view must mark a day containing a TimeBlock');
    await monthDay.click();
    assert.ok(await desktop.locator('#dayEvents [data-edit-time-block="' + timeBlockId + '"]').count() === 1, 'month day details must expose the TimeBlock');
    await desktop.locator('#showWeekView').click();
    const weeklyEdit = desktop.locator('#weekAgenda [data-edit-time-block="' + timeBlockId + '"]');
    await weeklyEdit.waitFor({ state: 'visible' });
    await weeklyEdit.click();
    await desktop.locator('#formFields [name="actualMinutes"]').fill('50');
    await desktop.locator('#formFields [name="notes"]').fill('Edited by browser acceptance');
    await desktop.locator('#entityForm button[type="submit"]').click();
    await desktop.locator('#modal').waitFor({ state: 'hidden' });
    await desktop.waitForFunction(id => window.K18OS.getState().timeBlocks.some(item => item.id === id && item.actualMinutes === 50 && item.notes === 'Edited by browser acceptance'), timeBlockId);
    await desktop.reload({ waitUntil: 'domcontentloaded' });
    await waitForReady(desktop, { consoleErrors: [], requestFailures: [] });
    timeBlock = await desktop.evaluate(id => window.K18OS.getState().timeBlocks.find(item => item.id === id), timeBlockId);
    assert.equal(timeBlock?.actualMinutes, 50, 'TimeBlock edits must survive a full reload');
    await desktop.evaluate(() => window.K18OS.navigate('calendar'));
    await desktop.locator('#showMonthView').click();
    await desktop.locator('#calGrid [data-day="' + timeBlockDate + '"]').click();
    await desktop.locator('#dayEvents [data-edit-time-block="' + timeBlockId + '"]').click();
    const deleteTimeBlock = answerDialog('accept');
    await desktop.locator('#formFields [data-delete-time-block="' + timeBlockId + '"]').click();
    await deleteTimeBlock;
    await desktop.waitForFunction(id => !window.K18OS.getState().timeBlocks.some(item => item.id === id), timeBlockId);

    const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    const mobile = await mobileContext.newPage();
    const mobileDiagnostics = { consoleErrors: [], requestFailures: [] };
    mobile.on('pageerror', error => runtimeErrors.push('mobile: ' + error.stack));
    mobile.on('console', message => { if (message.type() === 'error') mobileDiagnostics.consoleErrors.push(message.text()); });
    mobile.on('requestfailed', request => mobileDiagnostics.requestFailures.push({ url: request.url(), error: request.failure()?.errorText }));
    await waitForReady(mobile, mobileDiagnostics);
    assert.ok(!(await mobile.locator('#sideNav').isVisible()), 'desktop sidebar must be hidden on mobile');
    assert.ok(await mobile.locator('#mobileNav').isVisible(), 'bottom navigation must be visible on mobile');
    assert.equal(await mobile.locator('#mobileNav [data-view]').count(), 6, 'mobile navigation has six destinations');
    const touchTargets = await mobile.locator('#mobileNav button').evaluateAll(nodes => nodes.map(node => {
      const rect = node.getBoundingClientRect();
      return { width: Math.round(rect.width), height: Math.round(rect.height) };
    }));
    assert.equal(touchTargets.length, 6);
    for (const [index, rect] of touchTargets.entries()) {
      assert.ok(rect.height >= 48, 'mobile navigation item ' + index + ' is shorter than 48px: ' + JSON.stringify(rect));
      assert.ok(rect.width >= 48, 'mobile navigation item ' + index + ' is narrower than 48px: ' + JSON.stringify(rect));
    }
    await mobile.locator('#mobileNav [data-view="execution"]').click();
    await assertNavigationSynced(mobile, 'execution');
    await mobile.locator('#mobileNav [data-view="calendar"]').click();
    await assertNavigationSynced(mobile, 'calendar');
    // The glass is decoration only if it lands on the wrong tab: measure it on
    // every destination, because the cells are unequal and the bar is RTL.
    const rimGaps = {};
    for (const view of ['home', 'execution', 'hub', 'plans', 'calendar', 'settings']) {
      await mobile.locator('#mobileNav [data-view="' + view + '"]').click();
      await settleNavLens(mobile);
      const glass = await mobile.evaluate(() => {
        const nav = document.querySelector('#mobileNav');
        const lens = nav.querySelector('.mobile-nav-lens');
        const active = nav.querySelector('button.active');
        const navRect = nav.getBoundingClientRect();
        const lensRect = lens.getBoundingClientRect();
        const activeRect = active.getBoundingClientRect();
        return {
          centreDelta: Math.abs((lensRect.left + lensRect.right) / 2 - (activeRect.left + activeRect.right) / 2),
          covers: lensRect.left <= activeRect.left && lensRect.right >= activeRect.right,
          gapStart: Math.round(lensRect.left - navRect.left),
          gapEnd: Math.round(navRect.right - lensRect.right),
          width: Math.round(lensRect.width),
          buttonWidth: Math.round(activeRect.width),
          inside: lensRect.left >= navRect.left - 6 && lensRect.right <= navRect.right + 6,
          opacity: Number(getComputedStyle(lens).opacity)
        };
      });
      rimGaps[view] = { start: glass.gapStart, end: glass.gapEnd };
      assert.ok(glass.covers, 'the glass must cover its whole cell on ' + view);
      assert.ok(glass.gapStart >= 2 && glass.gapEnd >= 2, 'the glass must leave the capsule rim visible on ' + view + ': ' + JSON.stringify(glass));
      assert.ok(glass.centreDelta <= 4, 'the glass must stay on the active cell on ' + view + ', off by ' + glass.centreDelta + 'px');
      assert.ok(glass.width > glass.buttonWidth, 'the glass must overhang its cell on ' + view);
      assert.ok(glass.inside, 'the glass must stay inside the capsule on ' + view);
      assert.ok(glass.opacity > 0.9, 'the glass must be visible on ' + view);
    }
    // The two ends must breathe by the same amount, otherwise the bar looks
    // shifted even though each lens is individually inside the capsule.
    assert.ok(
      Math.abs(rimGaps.home.end - rimGaps.settings.start) <= 1,
      'the end tabs must leave the same rim: ' + JSON.stringify(rimGaps)
    );
    // A destination without its own tab (review, analytics, exam) must not leave
    // the glass parked on a stale tab, claiming that tab is current.
    await mobile.evaluate(() => window.K18OS.navigate('review'));
    await settleNavLens(mobile);
    assert.equal(await mobile.evaluate(() => Number(getComputedStyle(document.querySelector('#mobileNav .mobile-nav-lens')).opacity)), 0,
      'a view with no tab must hide the glass instead of parking it on another tab');
    await mobile.evaluate(() => window.K18OS.navigate('home'));
    await mobile.waitForTimeout(320);
    await mobile.locator('#mobileNav [data-view="calendar"]').click();
    await assertNavigationSynced(mobile, 'calendar');
    await mobile.locator('#calendarAddTimeBlock').click();
    const mobileTimeBlockForm = await mobile.locator('#formFields').evaluate(element => {
      const form=element.getBoundingClientRect();
      const controls=Array.from(element.querySelectorAll('input,select,textarea,button')).map(node=>node.getBoundingClientRect());
      return {left:form.left,right:form.right,controlsWithin:controls.every(rect=>rect.left>=0&&rect.right<=window.innerWidth)};
    });
    assert.ok(mobileTimeBlockForm.left>=0 && mobileTimeBlockForm.right<=390 && mobileTimeBlockForm.controlsWithin,'TimeBlock form must fit the 390px mobile viewport: '+JSON.stringify(mobileTimeBlockForm));
    await mobile.locator('#cancelModal').click();

    await mobile.locator('#mobileNav [data-view="home"]').click();
    await assertNavigationSynced(mobile, 'home');

    // The Phase 9 entry/review workflow must remain usable on a narrow touch viewport.
    await mobile.evaluate(() => window.K18OS.navigate('domains'));
    await mobile.locator('#newDomain').click();
    await mobile.locator('#formFields [name="name"]').fill('حوزه موبایل E2E');
    await chooseOption(mobile, 'category', 'life');
    await mobile.locator('#formFields [name="status"]').fill('در حال اجرا');
    await mobile.locator('#entityForm button[type="submit"]').click();
    await mobile.locator('#modal').waitFor({ state: 'hidden' });
    await pickNative(mobile, '#domainEntrySourceType', 'self_assessment');
    assert.equal(await mobile.locator('#domainEntryValueType').inputValue(),'text','qualitative self-assessment must not expose numeric scoring');
    // Playwright's isDisabled() inspects the element itself; <option> disabled state is a
    // DOM property, so read it directly instead of relying on actionability heuristics.
    assert.equal(await mobile.evaluate(() => document.querySelector('#domainEntryValueType option[value="number"]').disabled),true,'qualitative self-assessment must disable the numeric value type');
    await mobile.locator('#domainEntryValue').fill('ارزیابی کیفی موبایل');
    await mobile.locator('#saveDomainEntry').click();
    await mobile.waitForFunction(() => window.K18OS.getState().domainEntries.some(item => item.sourceType==='self_assessment' && item.value==='ارزیابی کیفی موبایل'));
    const mobileEntryForm = await mobile.locator('.domain-entry-form').evaluate(element => {
      const form=element.getBoundingClientRect();
      const controls=Array.from(element.querySelectorAll('input,select,textarea,button')).map(node=>node.getBoundingClientRect());
      return {left:form.left,right:form.right,controlsWithin:controls.every(rect=>rect.left>=0&&rect.right<=window.innerWidth),width:form.width};
    });
    assert.ok(mobileEntryForm.left>=0 && mobileEntryForm.right<=390 && mobileEntryForm.controlsWithin,'DomainEntry controls must fit the 390px viewport: '+JSON.stringify(mobileEntryForm));
    await checkNoHorizontalOverflow(mobile, 'mobile 390px with Phase 9 domain entry form');
    // WCAG 2.2 target size: nothing a thumb must hit on a phone may stay under
    // 44x44, including the chips and time pickers that only look compact on desktop.
    for (const view of ['home', 'execution', 'calendar', 'domains', 'settings', 'projects', 'plans', 'analytics', 'exam', 'review']) {
      await mobile.evaluate(target => window.K18OS.navigate(target), view);
      await mobile.waitForTimeout(180);
      const undersized = await mobile.evaluate(() => {
        const nodes = Array.from(document.querySelectorAll('button, [role="button"], summary, select, .select-trigger, a[href], input[type="checkbox"], input[type="radio"]'));
        return nodes.map(node => {
          if (node.closest('.skip-link')) return null;
          const style = getComputedStyle(node);
          if (style.display === 'none' || style.visibility === 'hidden') return null;
          let rect = node.getBoundingClientRect();
          if (node.matches('input[type="checkbox"],input[type="radio"]')) {
            const label = node.closest('label');
            if (label) rect = label.getBoundingClientRect();
          }
          if (!rect.width || !rect.height) return null;
          const width = Math.round(rect.width);
          const height = Math.round(rect.height);
          if (width >= 44 && height >= 44) return null;
          return node.tagName.toLowerCase() + '#' + (node.id || '') + '.' + String(node.className || '').split(' ')[0] + ' ' + width + 'x' + height;
        }).filter(Boolean);
      });
      assert.deepEqual(undersized, [], 'view ' + view + ' has a phone target under 44x44: ' + undersized.join(' | '));
    }
    await mobile.evaluate(() => window.K18OS.navigate('home'));
    await mobile.waitForTimeout(620);
    // The narrowest supported phone: the widest Persian label and the glass must
    // still fit, and the lens must re-measure itself after the viewport changes.
    await mobile.setViewportSize({ width: 320, height: 640 });
    // A width change must *place* the glass, not slide it: one rendered frame after
    // the resize the lens already sits inside the narrower capsule. This is what
    // stops a rotation from showing the glass travelling across the bar.
    const immediateRim = await mobile.evaluate(() => new Promise(resolve => requestAnimationFrame(() => {
      const nav = document.querySelector('#mobileNav').getBoundingClientRect();
      const lens = document.querySelector('#mobileNav .mobile-nav-lens').getBoundingClientRect();
      resolve({ left: Math.round(lens.left - nav.left), right: Math.round(nav.right - lens.right) });
    })));
    assert.ok(immediateRim.right >= 0 && immediateRim.left >= 0,
      'a viewport width change must place the glass inside the capsule instead of sliding it: ' + JSON.stringify(immediateRim));
    await settleNavLens(mobile);
    const narrowNav = await mobile.evaluate(() => {
      const nav = document.querySelector('#mobileNav');
      const active = nav.querySelector('button.active');
      const lens = nav.querySelector('.mobile-nav-lens');
      const lensRect = lens.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        centreDelta: Math.abs((lensRect.left + lensRect.right) / 2 - (activeRect.left + activeRect.right) / 2),
        covers: lensRect.left <= activeRect.left && lensRect.right >= activeRect.right,
        rimGap: Math.round(nav.getBoundingClientRect().right - lensRect.right),
        rimLeftGap: Math.round(lensRect.left - nav.getBoundingClientRect().left),
        height: Math.round(activeRect.height),
        width: Math.round(activeRect.width),
        clipped: Array.from(nav.querySelectorAll('button span')).filter(span => span.scrollWidth > span.clientWidth + 1).length
      };
    });
    assert.ok(narrowNav.overflow <= 0, '320px viewport must not scroll horizontally: ' + narrowNav.overflow + 'px');
    assert.ok(narrowNav.height >= 44 && narrowNav.width >= 44, '320px nav target is under 44x44: ' + JSON.stringify(narrowNav));
    assert.ok(narrowNav.centreDelta <= 4, 'the glass must re-measure after the viewport shrinks: ' + JSON.stringify(narrowNav));
    assert.ok(narrowNav.covers && narrowNav.rimGap >= 2 && narrowNav.rimLeftGap >= 2, 'the narrow-bar glass must stay inside the capsule rim: ' + JSON.stringify(narrowNav));
    assert.equal(narrowNav.clipped, 0, 'no nav label may be clipped at 320px');
    await mobile.setViewportSize({ width: 390, height: 844 });
    await settleNavLens(mobile);
    await mobile.evaluate(() => window.K18OS.navigate('home'));
    const mobileMetrics = await mobile.evaluate(() => ({
      viewport: window.innerWidth,
      topbarHeight: Math.round(document.querySelector('.topbar').getBoundingClientRect().height),
      mobileNavHeight: Math.round(document.querySelector('#mobileNav').getBoundingClientRect().height),
      touchTargets: Array.from(document.querySelectorAll('#mobileNav button')).map(node => Math.round(node.getBoundingClientRect().height))
    }));
    assert.ok(mobileMetrics.topbarHeight >= 58, 'mobile topbar must preserve safe-area baseline');
    assert.ok(mobileMetrics.mobileNavHeight >= 62, 'mobile bottom navigation must preserve safe-area baseline');
    await mobile.screenshot({ path: path.join(OUTPUT_DIR, 'mobile-390x844.png'), fullPage: true });
    await mobileContext.close();

    for (const view of ['home', 'execution', 'calendar', 'hub', 'settings', 'domains', 'projects', 'plans', 'exam', 'review']) {
      await auditAccessibility(desktop, view);
    }

    await auditKeyboardFlow(desktop);
    await auditThemeContrast(desktop);
    await auditStoredXss(desktop);

    // Two devices write at the same moment: the server rejects the stale write with
    // 409. The client must merge both snapshots and retry, never drop this device's
    // edit. The route below serves one realistic conflict and records the retry.
    await addTask('کار دستگاه اول', { lane: 'next', status: 'todo' });
    const localTask = await desktop.evaluate(() => window.K18OS.getState().tasks.find(task => task.title === 'کار دستگاه اول'));
    assert.ok(localTask?.id, 'the local task must exist before the conflict test');
    const remoteState = await desktop.evaluate(() => JSON.parse(JSON.stringify(window.K18OS.getState())));
    remoteState.tasks.push({
      id: 'remote-only-task',
      title: 'کار دستگاه دوم',
      description: '',
      date: '',
      lane: 'next',
      status: 'todo',
      done: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    // The other device never saw this device's newest task, which is exactly why
    // the union has to be written back instead of the remote snapshot winning.
    remoteState.tasks = remoteState.tasks.filter(task => task.id !== localTask.id);
    remoteState.updatedAt = new Date(Date.now() + 60_000).toISOString();
    let putCount = 0, conflictServed = false, lastWritten = null;
    await desktop.route('**/api/state', async route => {
      if (route.request().method() === 'GET') {
        await route.fulfill({ status: 200, contentType: 'application/json', headers: { ETag: 'W/"remote-1"' }, body: JSON.stringify({ state: remoteState, etag: 'W/"remote-1"' }) });
        return;
      }
      putCount += 1;
      if (putCount === 1) {
        conflictServed = true;
        await route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'Workspace changed on another device; reload before writing' }) });
        return;
      }
      lastWritten = JSON.parse(route.request().postData()).state;
      await route.fulfill({ status: 200, contentType: 'application/json', headers: { ETag: 'W/"merged-2"' }, body: JSON.stringify({ ok: true, etag: 'W/"merged-2"' }) });
    });
    await desktop.evaluate(() => localStorage.setItem('k18os.cloud-key.v1', 'e2e-sync-key-0123456789abcdef'));
    await waitForReady(desktop);
    await desktop.waitForFunction(() => window.K18OS.getState().tasks.some(task => task.id === 'remote-only-task'), null, { timeout: 15_000 });
    // The write is chained behind the fetch and the merge, so poll the recorded
    // response instead of assuming it already happened when the view updates.
    for (let attempt = 0; attempt < 100 && !lastWritten; attempt += 1) await desktop.waitForTimeout(100);
    const conflictDiagnostics = await desktop.evaluate(() => ({
      controller: Boolean(navigator.serviceWorker?.controller),
      storageStatus: document.querySelector('#storageStatus')?.textContent || '',
      detail: document.querySelector('#cloudSyncDetail')?.textContent || '',
      hasKey: Boolean(localStorage.getItem('k18os.cloud-key.v1')),
      remoteTask: window.K18OS.getState().tasks.some(task => task.id === 'remote-only-task')
    }));
    assert.ok(conflictServed, 'the conflict scenario must really receive a 409; ' + JSON.stringify({ putCount, ...conflictDiagnostics }));
    assert.ok(lastWritten, 'the client must retry the write after merging');
    const writtenIds = lastWritten.tasks.map(task => task.id);
    assert.ok(writtenIds.includes(localTask.id), 'the retried write must still contain the local edit');
    assert.ok(writtenIds.includes('remote-only-task'), 'the retried write must include the other device record');
    await desktop.unroute('**/api/state');
    await desktop.evaluate(() => localStorage.removeItem('k18os.cloud-key.v1'));

    const twoDevices = await auditTwoDevices(
      browser,
      await desktop.evaluate(() => JSON.stringify(window.K18Data.createBackup(window.K18OS.getState())))
    );
    const zoomViewports = await auditZoom(browser);
    const tabletWidths = await auditTabletWidths(browser);
    const appCoverage = await auditAppCoverage(browser);
    assert.deepEqual(runtimeErrors, [], 'no uncaught browser runtime errors');
    // Collected diagnostics only mean something when they are asserted: a console
    // error or a failed request is exactly how a CSP refusal, a 404 or a broken
    // fetch would surface, so the claim "no console errors" must be enforced.
    // The single allowed entry is the browser's own log for the 409 that the
    // conflict scenario above provokes on purpose.
    const expectedConflictNoise = message => /status of 409 \(Conflict\)/.test(message);
    const unexpectedDesktopErrors = desktopDiagnostics.consoleErrors.filter(message => !expectedConflictNoise(message));
    assert.deepEqual(unexpectedDesktopErrors, [], 'desktop console errors: ' + unexpectedDesktopErrors.join(' | '));
    // Chrome re-requests the favicon on every navigation and aborts the duplicate.
    // It also cancels an in-flight self-hosted font when a layout change removes the
    // only text using that face; the same face is requested again right away. Both
    // are cancellations, never a refusal: a missing font or a CSP block shows up as
    // ERR_FAILED / ERR_BLOCKED_BY_CSP and still fails this gate.
    const toleratedAbort = failure => failure.error === 'net::ERR_ABORTED'
      && (/\/icon\.(svg|webp|png)$/.test(failure.url) || /\/fonts\/[^/]+\.woff2$/.test(failure.url));
    assert.deepEqual(desktopDiagnostics.requestFailures.filter(failure => !toleratedAbort(failure)), [], 'desktop failed requests: ' + JSON.stringify(desktopDiagnostics.requestFailures));
    assert.deepEqual(mobileDiagnostics.consoleErrors, [], 'mobile console errors: ' + mobileDiagnostics.consoleErrors.join(' | '));
    assert.deepEqual(mobileDiagnostics.requestFailures.filter(failure => !toleratedAbort(failure)), [], 'mobile failed requests: ' + JSON.stringify(mobileDiagnostics.requestFailures));
    // Last: this reloads the desktop page with the network off.
    const installability = await auditInstallability(desktop);
    console.log(JSON.stringify({
      result: 'PASS',
      viewports: ['1440x960 desktop', '390x844 mobile'],
      checks: ['app boot/splash exit', 'six-item navigation', 'glass lens covers the active tab, keeps the capsule rim visible and hides on a tabless view', 'synchronized aria-current across both nav surfaces', 'view switching', '48px mobile touch targets', '44x44 target size on every phone view', 'safe-area layout baseline', 'no horizontal overflow', '1024/900/820/768px tablets reflow without horizontal scrolling on four views', 'every self-hosted @font-face reports loaded, none failed', 'glass lens re-measures at 320px without clipping a label', 'zero WCAG 2.1 A/AA violations on every view', 'keyboard-only flow: skip link first, dialog focus moves in and back out', 'no contrast violation in any of the five themes', 'stored-XSS payload stays inert in every view, the edit form and search', 'master plan: create, add phase, reorder phases, link work, search, delete label without losing work', 'concurrent 409 write merges both devices instead of dropping the local edit', 'enforcing Content-Security-Policy causes no refusals, console errors or failed requests', 'home screen matches the committed visual signature (16x16 colour grid, tolerance 48 max / 10 mean)', '200% zoom (720px CSS) reflows without horizontal scrolling on four views', 'two devices converge through one cloud and the second names the other as its source', 'the shipped bundle is exercised past the coverage floor by real flows', 'Chrome reports the app installable and it opens with the network off', 'no uncaught runtime errors'],
      visualBaseline,
      zoomViewports,
      tabletWidths,
      fonts,
      twoDevices,
      appCoverage,
      installability,
      mobileMetrics,
      screenshots: ['artifacts/browser/desktop-1440x960.png', 'artifacts/browser/mobile-390x844.png']
    }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
