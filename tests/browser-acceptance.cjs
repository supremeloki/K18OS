'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const BASE_URL = process.env.K18OS_BASE_URL || 'http://127.0.0.1:4173';
const OUTPUT_DIR = path.join(process.cwd(), 'artifacts', 'browser');
const PAGE_TIMEOUT_MS = 20_000;

async function waitForReady(page, diagnostics) {
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: PAGE_TIMEOUT_MS });
  try {
    await page.waitForFunction(() => Boolean(window.K18OS), null, { timeout: PAGE_TIMEOUT_MS });
    await page.locator('#appSplash').waitFor({ state: 'detached', timeout: PAGE_TIMEOUT_MS });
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

(async () => {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const runtimeErrors = [];
  try {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
    const desktopDiagnostics = { consoleErrors: [], requestFailures: [] };
    desktop.on('pageerror', error => runtimeErrors.push('desktop: ' + error.stack));
    desktop.on('console', message => { if (message.type() === 'error') desktopDiagnostics.consoleErrors.push(message.text()); });
    desktop.on('requestfailed', request => desktopDiagnostics.requestFailures.push({ url: request.url(), error: request.failure()?.errorText }));
    await waitForReady(desktop, desktopDiagnostics);
    assert.equal(await desktop.title(), 'K18OS V5.4.0 — سیستم‌عامل شخصی');
    assert.ok(await desktop.locator('#sideNav').isVisible(), 'desktop sidebar navigation must be visible');
    assert.ok(!(await desktop.locator('#mobileNav').isVisible()), 'mobile navigation must be hidden on desktop');
    assert.equal(await desktop.locator('#sideNav [data-view]').count(), 5, 'desktop navigation has five destinations');
    await desktop.locator('#sideNav [data-view="execution"]').click();
    await assertNavigationSynced(desktop, 'execution');
    await desktop.locator('#sideNav [data-view="hub"]').click();
    await assertNavigationSynced(desktop, 'hub');
    await desktop.locator('#sideNav [data-view="home"]').click();
    await assertNavigationSynced(desktop, 'home');
    await checkNoHorizontalOverflow(desktop, 'desktop 1440px');
    await desktop.screenshot({ path: path.join(OUTPUT_DIR, 'desktop-1440x960.png'), fullPage: true });

    const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    const mobile = await mobileContext.newPage();
    const mobileDiagnostics = { consoleErrors: [], requestFailures: [] };
    mobile.on('pageerror', error => runtimeErrors.push('mobile: ' + error.stack));
    mobile.on('console', message => { if (message.type() === 'error') mobileDiagnostics.consoleErrors.push(message.text()); });
    mobile.on('requestfailed', request => mobileDiagnostics.requestFailures.push({ url: request.url(), error: request.failure()?.errorText }));
    await waitForReady(mobile, mobileDiagnostics);
    assert.ok(!(await mobile.locator('#sideNav').isVisible()), 'desktop sidebar must be hidden on mobile');
    assert.ok(await mobile.locator('#mobileNav').isVisible(), 'bottom navigation must be visible on mobile');
    assert.equal(await mobile.locator('#mobileNav [data-view]').count(), 5, 'mobile navigation has five destinations');
    const touchTargets = await mobile.locator('#mobileNav button').evaluateAll(nodes => nodes.map(node => {
      const rect = node.getBoundingClientRect();
      return { width: Math.round(rect.width), height: Math.round(rect.height) };
    }));
    assert.equal(touchTargets.length, 5);
    for (const [index, rect] of touchTargets.entries()) {
      assert.ok(rect.height >= 48, 'mobile navigation item ' + index + ' is shorter than 48px: ' + JSON.stringify(rect));
      assert.ok(rect.width >= 48, 'mobile navigation item ' + index + ' is narrower than 48px: ' + JSON.stringify(rect));
    }
    await mobile.locator('#mobileNav [data-view="execution"]').click();
    await assertNavigationSynced(mobile, 'execution');
    await mobile.locator('#mobileNav [data-view="calendar"]').click();
    await assertNavigationSynced(mobile, 'calendar');
    await mobile.locator('#mobileNav [data-view="home"]').click();
    await assertNavigationSynced(mobile, 'home');
    await checkNoHorizontalOverflow(mobile, 'mobile 390px');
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

    assert.deepEqual(runtimeErrors, [], 'no uncaught browser runtime errors');
    console.log(JSON.stringify({
      result: 'PASS',
      viewports: ['1440x960 desktop', '390x844 mobile'],
      checks: ['app boot/splash exit', 'five-item navigation', 'synchronized aria-current across both nav surfaces', 'view switching', '48px mobile touch targets', 'safe-area layout baseline', 'no horizontal overflow', 'no uncaught runtime errors'],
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
