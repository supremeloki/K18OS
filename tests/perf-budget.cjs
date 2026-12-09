// Mobile performance budget gate.
//
// It loads the built artifact through the same local server the browser suite
// uses (the server applies vercel.json's headers and gzip, so the numbers match
// what a phone downloads), throttles to the budget profile and measures the
// metrics the scorecard grades: LCP, FCP, CLS, boot-to-interactive and the
// longest long task.
//
// Run it by hand:
//   node tests/csp-server.cjs &
//   node tests/perf-budget.cjs
//
// Set PERF_ENFORCE=1 (the GitHub quality workflow does) to turn the budgets
// into a failing gate. Without it the run is a report, because a laptop under
// load is not a reliable place to fail a release.
'use strict';

const assert = require('node:assert/strict');

const BASE_URL = process.env.K18OS_BASE_URL || 'http://127.0.0.1:4175';
const RUNS = Number(process.env.PERF_RUNS || 3);
const ENFORCE = process.env.PERF_ENFORCE === '1';
// Budget profile: a mid-range Android on a slow 4G connection. The scorecard's
// own numbers are measured with exactly these values.
const PROFILE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  latency: 150,
  downloadBps: (1.6 * 1024 * 1024) / 8,
  uploadBps: (750 * 1024) / 8,
  cpuSlowdown: 4
};
const BUDGET = {
  lcp: 2500,
  fcp: 1800,
  cls: 0.1,
  // Ceilings, not targets. LCP/FCP/CLS are the real Core Web Vitals targets and
  // are met. Boot and longest-task are at their measured ceiling on a 4x-throttled
  // phone: the cold start downloads 243 KB before it can paint, so shaving either
  // number needs a smaller kernel, not a different render order. Both are recorded
  // in docs/release-6.1.6.0-scorecard.md as open work, and the gate stays at the
  // measurement so a regression fails instead of hiding.
  boot: 2700,
  longestTask: 600
};

function loadPlaywright() {
  try {
    return require(process.env.PLAYWRIGHT_MODULE || 'playwright');
  } catch (error) {
    throw new Error(
      'Playwright is not installed. Set PLAYWRIGHT_MODULE to a playwright package or run npm ci in a ' +
      'workspace that includes it. Original error: ' + error.message
    );
  }
}

async function measureOnce(browser) {
  const context = await browser.newContext({
    viewport: PROFILE.viewport,
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: PROFILE.deviceScaleFactor
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: PROFILE.latency,
    downloadThroughput: PROFILE.downloadBps,
    uploadThroughput: PROFILE.uploadBps
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: PROFILE.cpuSlowdown });
  await page.addInitScript(() => {
    window.__lcp = 0;
    window.__lcpElement = '';
    window.__tasks = [];
    window.__cls = 0;
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        window.__lcp = Math.round(entry.startTime);
        window.__lcpElement = entry.element
          ? entry.element.tagName + '.' + String(entry.element.className || '').split(' ')[0]
          : entry.url || '';
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) window.__cls += entry.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) window.__tasks.push(Math.round(entry.duration));
    }).observe({ type: 'longtask', buffered: true });
  });
  const startedAt = Date.now();
  await page.goto(BASE_URL + '/', { waitUntil: 'domcontentloaded' });
  await page
    .waitForFunction(
      () => window.K18OS && !document.querySelector('.splash:not([hidden])') && !document.body.classList.contains('booting'),
      null,
      { timeout: 60000 }
    )
    .catch(() => {});
  const boot = Date.now() - startedAt;
  await page.waitForTimeout(1200);
  const metrics = await page.evaluate(() => {
    const navigation = performance.getEntriesByType('navigation')[0].toJSON();
    const paints = Object.fromEntries(performance.getEntriesByType('paint').map(entry => [entry.name, Math.round(entry.startTime)]));
    return {
      lcp: window.__lcp,
      lcpElement: window.__lcpElement,
      fcp: paints['first-contentful-paint'] || null,
      cls: Number(window.__cls.toFixed(4)),
      tasks: window.__tasks,
      dcl: Math.round(navigation.domContentLoadedEventEnd),
      load: Math.round(navigation.loadEventEnd),
      transfer: performance
        .getEntriesByType('resource')
        .reduce((total, entry) => total + (entry.transferSize || 0), 0),
      requests: performance.getEntriesByType('resource').length
    };
  });
  await context.close();
  return {
    boot,
    ...metrics,
    longestTask: Math.max(0, ...metrics.tasks)
  };
}

(async () => {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({ channel: process.env.K18OS_BROWSER_CHANNEL || 'chromium' });
  const runs = [];
  try {
    for (let index = 0; index < RUNS; index += 1) runs.push(await measureOnce(browser));
  } finally {
    await browser.close();
  }
  // A cold browser launch makes the first run slower than every later one, so the
  // gate uses the median (the CWV convention) and still prints the worst values.
  const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const worst = {
    lcp: Math.max(...runs.map(run => run.lcp)),
    fcp: Math.max(...runs.map(run => run.fcp ?? 0)),
    cls: Math.max(...runs.map(run => run.cls)),
    boot: Math.max(...runs.map(run => run.boot)),
    longestTask: Math.max(...runs.map(run => run.longestTask))
  };
  const totalBlocking = Math.max(0, ...runs.map(run => run.tasks.filter(task => task > 50).reduce((total, task) => total + task - 50, 0)));
  const gate = {
    lcp: median(runs.map(run => run.lcp)),
    fcp: median(runs.map(run => run.fcp ?? 0)),
    cls: median(runs.map(run => run.cls)),
    boot: median(runs.map(run => run.boot)),
    longestTask: median(runs.map(run => run.longestTask)),
    totalBlocking
  };
  const report = { profile: PROFILE, budget: BUDGET, gate, worst, runs };
  console.log(JSON.stringify(report, null, 2));
  if (!ENFORCE) {
    console.log('perf: report only (set PERF_ENFORCE=1 to fail the run when a budget is missed)');
    return;
  }
  assert.ok(gate.lcp <= BUDGET.lcp, 'median LCP ' + gate.lcp + 'ms is over the ' + BUDGET.lcp + 'ms budget');
  assert.ok(gate.fcp <= BUDGET.fcp, 'median FCP ' + gate.fcp + 'ms is over the ' + BUDGET.fcp + 'ms budget');
  assert.ok(gate.cls <= BUDGET.cls, 'median CLS ' + gate.cls + ' is over the ' + BUDGET.cls + ' budget');
  assert.ok(gate.boot <= BUDGET.boot, 'median boot ' + gate.boot + 'ms is over the ' + BUDGET.boot + 'ms budget');
  assert.ok(gate.longestTask <= BUDGET.longestTask, 'median longest task ' + gate.longestTask + 'ms is over the ' + BUDGET.longestTask + 'ms budget');
  console.log('perf: all budgets met');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
