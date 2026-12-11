'use strict';
// The splash is the one screen every visitor sees, so its hand-off is part of
// accessibility, not decoration: when it leaves, focus must land on the main
// landmark instead of falling back to <body>, or a screen reader restarts at the
// top of a page with no sign that the app is ready.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const SPLASH = fs.readFileSync(path.join(ROOT, 'orb-loader.js'), 'utf8');

function bootSplash() {
  const dom = new JSDOM(HTML, { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.eval(SPLASH);
  return dom;
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test('the splash hands focus to the main landmark when it leaves', async () => {
  const dom = bootSplash();
  const { window } = dom;
  const { document } = window;
  try {
    assert.ok(document.getElementById('appSplash'), 'the splash must be in the document while booting');
    assert.equal(document.activeElement, document.body, 'nothing is focused before the splash leaves');
    assert.ok(window.K18Splash, 'the splash publishes a control surface');

    window.K18Splash.dismiss();
    await wait(700);

    assert.equal(document.getElementById('appSplash'), null, 'the splash must be removed from the DOM');
    assert.equal(document.body.classList.contains('app-booting'), false, 'the boot flag must be cleared');
    assert.equal(document.activeElement?.id, 'mainContent', 'focus must move to the main landmark');
  } finally {
    window.close();
  }
});
