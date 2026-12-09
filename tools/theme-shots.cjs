// Visual + geometry evidence for the five themes on a phone. Writes PNGs and a
// report to artifacts/theme-shots/ (gitignored). Each run confirms the logo tile,
// the theme-following bottom bar and the glass lens against the same selectors the
// browser suite asserts.
//
//   PLAYWRIGHT_MODULE=... K18OS_BASE_URL=http://127.0.0.1:4175 node tools/theme-shots.cjs
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const BASE = process.env.K18OS_BASE_URL || 'http://127.0.0.1:4175';
const OUT = path.resolve('artifacts', 'theme-shots');
const THEMES = ['turquoise', 'midnight', 'lime', 'light', 'crimson'];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.K18OS_BROWSER_CHANNEL || 'chromium' });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('.topbar', { timeout: 30000 });
  await page.waitForFunction(
    () => !document.querySelector('#appSplash') || getComputedStyle(document.querySelector('#appSplash')).visibility === 'hidden',
    null,
    { timeout: 30000 }
  );
  await page.waitForTimeout(600);

  const report = {};
  for (const theme of THEMES) {
    await page.evaluate(() => window.K18OS.navigate('settings'));
    await page.waitForTimeout(300);
    await page.click('[data-theme-choice="' + theme + '"]');
    await page.waitForTimeout(250);
    await page.evaluate(() => window.K18OS.navigate('home'));
    await page.waitForTimeout(800);
    const metrics = await page.evaluate(() => {
      const rect = selector => {
        const node = document.querySelector(selector);
        if (!node) return null;
        const box = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        return {
          w: Math.round(box.width), h: Math.round(box.height),
          radius: style.borderRadius, background: style.backgroundColor,
          color: style.color, border: style.borderTopColor
        };
      };
      const nav = document.querySelector('.mobile-nav').getBoundingClientRect();
      const lens = document.querySelector('.mobile-nav-lens')?.getBoundingClientRect();
      return {
        theme: document.documentElement.dataset.theme,
        avatar: rect('.topbar .avatar'),
        iconBtn: rect('.topbar .icon-btn'),
        nav: rect('.mobile-nav'),
        navButton: rect('.mobile-nav button'),
        lens: rect('.mobile-nav-lens'),
        // Both distances must stay >= 2px: the glass rides inside the capsule rim.
        rimLeftGap: lens ? Math.round(lens.left) - Math.round(nav.left) : null,
        rimRightGap: lens ? Math.round(nav.right) - Math.round(lens.right) : null,
        navInk: getComputedStyle(document.querySelector('.mobile-nav button[aria-current="page"]') || document.body).color,
        horizontalOverflow: document.documentElement.scrollWidth - window.innerWidth
      };
    });
    report[theme] = metrics;
    await page.screenshot({ path: path.join(OUT, 'mobile-' + theme + '.png') });
  }

  // 320px pass on the light theme, the narrowest supported width.
  await page.setViewportSize({ width: 320, height: 720 });
  await page.evaluate(() => window.K18OS.navigate('settings'));
  await page.waitForTimeout(300);
  await page.click('[data-theme-choice="light"]');
  await page.evaluate(() => window.K18OS.navigate('home'));
  await page.waitForTimeout(700);
  report.narrow = await page.evaluate(() => {
    const nav = document.querySelector('.mobile-nav').getBoundingClientRect();
    const lens = document.querySelector('.mobile-nav-lens').getBoundingClientRect();
    return {
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      rimLeftGap: Math.round(lens.left) - Math.round(nav.left),
      rimRightGap: Math.round(nav.right) - Math.round(lens.right),
      crumbLines: Math.round(document.querySelector('.crumb').getBoundingClientRect().height / parseFloat(getComputedStyle(document.querySelector('.crumb')).lineHeight || '18'))
    };
  });
  await page.screenshot({ path: path.join(OUT, 'mobile-320-light.png') });

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
