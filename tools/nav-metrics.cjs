// Geometry probe for the bottom nav: prints the capsule, the six buttons and the
// glass lens at 390/360/320 CSS px. `tests/browser-acceptance.cjs` asserts the
// same invariants; this tool exists to read the numbers when a change looks off.
//
//   Playwright is not a root dependency:
//   PLAYWRIGHT_MODULE=... K18OS_BASE_URL=http://127.0.0.1:4175 node tools/nav-metrics.cjs
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const BASE = process.env.K18OS_BASE_URL || 'http://127.0.0.1:4175';

(async () => {
  const browser = await chromium.launch({ channel: process.env.K18OS_BROWSER_CHANNEL || 'chromium' });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('.mobile-nav', { timeout: 30000 });
  await page.waitForTimeout(2600);
  for (const width of [390, 360, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(500);
    const data = await page.evaluate(() => {
      const nav = document.querySelector('.mobile-nav');
      const style = getComputedStyle(nav);
      const box = nav.getBoundingClientRect();
      const buttons = [...nav.querySelectorAll('button')].map(node => {
        const b = node.getBoundingClientRect();
        return { x: Math.round(b.x), right: Math.round(b.right), w: Math.round(b.width) };
      });
      const lens = document.querySelector('.mobile-nav-lens').getBoundingClientRect();
      return {
        viewport: window.innerWidth,
        nav: { left: Math.round(box.left), right: Math.round(box.right), width: Math.round(box.width), height: Math.round(box.height) },
        padding: style.padding, gap: style.gap, justifyContent: style.justifyContent, overflow: style.overflow,
        buttons,
        firstGap: buttons[0].x - Math.round(box.left),
        lastGap: Math.round(box.right) - buttons[buttons.length - 1].right,
        lens: { left: Math.round(lens.left), right: Math.round(lens.right), w: Math.round(lens.width) },
        // Distance from the lens edge to the capsule rim on both sides: the claim
        // that the glass never covers the capsule border.
        rimLeftGap: Math.round(lens.left) - Math.round(box.left),
        rimRightGap: Math.round(box.right) - Math.round(lens.right)
      };
    });
    console.log(JSON.stringify(data));
  }
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
