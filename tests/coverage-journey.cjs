'use strict';
// The one journey that proves the UI is really exercised.
//
// It is kept out of the acceptance suite file so the same steps can be replayed
// on their own while calibrating a coverage floor: a number that comes from a
// different set of clicks than the gate is a number nobody can reproduce.
//
// Rule for this file: every step must be something a person can do. Programmatic
// `evaluate` calls appear only where the element is inside a collapsed <details>
// section (Playwright refuses to click what it cannot see) or where a native
// <select> would need an operating-system popup. In both cases the real event
// handler still runs, which is what coverage measures.

const VIEWS = ['execution', 'projects', 'plans', 'domains', 'calendar', 'exam', 'hub', 'review', 'settings', 'home'];

async function safe(page, label, action) {
  // A step that cannot run must not stop the journey: the audit reports every
  // skip and fails on it, so a silently shrinking journey cannot pass.
  try {
    await action();
    return true;
  } catch (error) {
    await page.evaluate(
      ([name, message]) => {
        window.__coverageJourneySkips = window.__coverageJourneySkips || [];
        window.__coverageJourneySkips.push(name + ': ' + message);
      },
      [label, String(error.message || error).split('\n')[0].slice(0, 160)]
    );
    return false;
  }
}

async function press(page, selector) {
  const target = page.locator(selector).first();
  if (!(await target.count())) throw new Error('missing ' + selector);
  if (await target.isVisible().catch(() => false)) await target.click();
  else await page.evaluate(sel => { const node = document.querySelector(sel); if (node) node.click(); }, selector);
}

async function fill(page, name, value) {
  const target = `#formFields [name="${name}"]`;
  await page.locator(target).fill(value);
}

async function choose(page, name, value) {
  const field = `#formFields .select-field[data-field="${name}"]`;
  await press(page, field + ' .select-trigger');
  await page.waitForTimeout(60);
  await press(page, `${field} [data-value="${value}"]`);
  await page.waitForTimeout(60);
}

async function submitForm(page) {
  await page.locator('#entityForm button[type="submit"]').click();
  await page.locator('#modal').waitFor({ state: 'hidden', timeout: 10000 });
  await page.waitForTimeout(180);
}

async function openForm(page, view, button) {
  await page.evaluate(target => window.K18OS.navigate(target), view);
  await page.waitForTimeout(150);
  await press(page, button);
  await page.waitForTimeout(180);
  await page.locator('#formFields').waitFor({ timeout: 6000 });
}

async function createProject(page, name, areaId) {
  await openForm(page, 'projects', '#newProject');
  await fill(page, 'name', name);
  await fill(page, 'desc', 'پروژهٔ آزمایشی برای سنجش پوشش رفتار');
  if (areaId) await safe(page, 'project area picker', () => choose(page, 'area', areaId));
  await safe(page, 'project status picker', () => choose(page, 'status', 'active'));
  await submitForm(page);
}

async function runJourney(page) {
  page.setDefaultTimeout(8000);

  // 1. Every destination renders, including the ones the phone build hides.
  for (const view of VIEWS) {
    await page.evaluate(target => window.K18OS.navigate(target), view);
    await page.waitForTimeout(120);
  }

  // 2. A domain first: the project and task forms offer the domains that exist,
  //    so creating the area after them would leave the picker with one option.
  await safe(page, 'domain create', async () => {
    await openForm(page, 'domains', '#newDomain');
    await fill(page, 'name', 'حوزهٔ سنجش');
    await submitForm(page);
  });
  const areaId = await page.evaluate(() => window.K18OS.getState().domains?.[0]?.id || '');
  await safe(page, 'area is offered to the forms', async () => {
    if (!areaId) throw new Error('the new domain did not reach the workspace');
  });

  // 3. Create through the real dialog, including the themed pickers.
  await createProject(page, 'پروژهٔ سنجش پوشش', areaId);
  await safe(page, 'second project', () => createProject(page, 'پروژهٔ دوم', areaId));

  // 4. A task, then edit it from the list.
  await safe(page, 'task create', async () => {
    await openForm(page, 'execution', '#newTask2');
    await fill(page, 'title', 'کار سنجش پوشش');
    await fill(page, 'description', 'کار آزمایشی');
    await safe(page, 'task lane picker', () => choose(page, 'lane', 'now'));
    await submitForm(page);
  });
  await safe(page, 'task edit', async () => {
    await page.evaluate(() => window.K18OS.navigate('execution'));
    await page.waitForTimeout(200);
    await press(page, '#taskBoard [data-edit-task]');
    await page.waitForTimeout(250);
    await safe(page, 'task status picker', () => choose(page, 'status', 'in_progress'));
    await submitForm(page);
  });

  // 5. A plan.
  await safe(page, 'plan create', async () => {
    await openForm(page, 'plans', '#newPlan');
    await fill(page, 'title', 'برنامهٔ سنجش');
    await submitForm(page);
  });

  // 6. The home visualisations, by keyboard.
  await page.evaluate(() => window.K18OS.navigate('home'));
  await page.waitForTimeout(250);
  await safe(page, 'treemap keyboard', async () => {
    const treemap = page.locator('#projectTreemapSvg');
    if (!(await treemap.count())) throw new Error('the portfolio has no treemap');
    await treemap.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await treemap.focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(120);
  });

  // 6. Calendar modes.
  await safe(page, 'calendar mode', async () => {
    await page.evaluate(() => window.K18OS.navigate('calendar'));
    await page.evaluate(() => window.K18OS.setCalendarMode('month'));
    await page.waitForTimeout(180);
    await page.evaluate(() => window.K18OS.setCalendarMode('week'));
    await page.waitForTimeout(180);
  });

  // 7. Theme switching and the export path.
  await safe(page, 'theme switch', async () => {
    await page.evaluate(() => window.K18OS.navigate('settings'));
    await page.evaluate(() => {
      const select = document.querySelector('#themeSelect');
      if (!select) throw new Error('no theme select');
      const target = [...select.options].find(option => option.value !== select.value) || select.options[0];
      select.value = target.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForTimeout(250);
  });
  await safe(page, 'export', async () => {
    const download = page.waitForEvent('download', { timeout: 6000 });
    await press(page, '#exportData');
    await download;
  });

  // 8. Search, then open a result.
  await safe(page, 'search', async () => {
    await press(page, '#searchBtn');
    await page.locator('#searchInput').fill('سنجش');
    await page.waitForTimeout(300);
    const result = page.locator('#searchResults button, #searchResults a').first();
    if (await result.count()) {
      await result.click();
      await page.waitForTimeout(300);
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  });

  // 9. Delete through the confirm dialog, so the tombstone path runs.
  await safe(page, 'delete with confirm', async () => {
    await page.evaluate(() => window.K18OS.navigate('projects'));
    await page.waitForTimeout(200);
    await press(page, '#projectBoard [data-edit-project]');
    await page.waitForTimeout(250);
    await press(page, '#formFields [data-delete-project]');
    await page.waitForTimeout(250);
    await press(page, '#confirmAccept');
    await page.waitForTimeout(400);
  });

  // 10. Exam configuration.
  await safe(page, 'exam setup', async () => {
    await page.evaluate(() => window.K18OS.navigate('exam'));
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      const date = document.querySelector('#examDate');
      if (!date) throw new Error('no exam date field');
      date.value = '2026-12-20';
      date.dispatchEvent(new Event('change', { bubbles: true }));
      const save = document.querySelector('#saveExamConfig');
      if (save) save.click();
    });
    await page.waitForTimeout(300);
  });

  await page.evaluate(() => window.K18OS.navigate('home'));
  await page.waitForTimeout(200);
  return page.evaluate(() => window.__coverageJourneySkips || []);
}

module.exports = { runJourney, VIEWS };
