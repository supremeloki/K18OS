'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./dom-harness.cjs');

test('the shell boots with a real DOM and renders the dashboard', async () => {
  const app = boot();
  try {
    await app.flush();
    assert.ok(app.window.K18OS, 'the app must publish its diagnostic surface');
    const state = app.window.K18OS.getState();
    assert.ok(Array.isArray(state.projects), 'a booted workspace has a project collection');
    assert.equal(app.document.body.classList.contains('app-booting'), false, 'the boot flag must be cleared');
    assert.ok(app.document.querySelector('#view-home'), 'the home view exists in the shell');
    assert.deepEqual(app.errors, [], 'booting must not log an error: ' + app.errors.join(' | '));
  } finally {
    app.teardown();
  }
});

test('a project created through the modal reaches state and local storage', async () => {
  const app = boot();
  try {
    await app.flush();
    const { window, document } = app;
    window.K18OS.navigate('home');
    await app.flush();
    document.querySelector('#view-home [data-go="projects"]').click();
    await app.flush();
    document.querySelector('#newProject').click();
    await app.flush();
    const name = document.querySelector('#formFields [name="name"]');
    assert.ok(name, 'the project form must render its name field');
    name.value = 'پروژهٔ آزمایشی';
    name.dispatchEvent(new window.Event('input', { bubbles: true }));
    document.querySelector('#entityForm button[type="submit"]').click();
    await app.flush(6);
    const state = window.K18OS.getState();
    assert.ok(state.projects.some(project => project.name === 'پروژهٔ آزمایشی'),
      'the submitted project must be in state: ' + JSON.stringify(state.projects.map(p => p.name)));
    const stored = JSON.parse(app.storage.getItem('k18os.v4'));
    assert.ok(stored.projects.some(project => project.name === 'پروژهٔ آزمایشی'), 'the project must be persisted');
    assert.equal(document.querySelector('#modal').classList.contains('open'), false, 'saving closes the modal');
  } finally {
    app.teardown();
  }
});

test('Escape closes the open modal', async () => {
  const app = boot();
  try {
    await app.flush();
    const { window, document } = app;
    document.querySelector('#newProject').click();
    await app.flush();
    assert.equal(document.querySelector('#modal').classList.contains('open'), true, 'the modal must be open first');
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await app.flush();
    assert.equal(document.querySelector('#modal').classList.contains('open'), false, 'Escape must close the dialog');
  } finally {
    app.teardown();
  }
});

test('a sync on a cold device keeps records created after boot', async () => {
  // The device starts with a sync key but no stored workspace. The first cloud
  // read finds nothing, so localHadStoredState stays false. A record the user
  // adds afterwards must still be there after the next sync: the old condition
  // treated "no stored state at boot" as "this device owns nothing" and replaced
  // the whole workspace with the cloud copy.
  const KEY = 'k'.repeat(32);
  const app = boot({ seedStorage: { 'k18os.cloud-key.v1': KEY }, cloudState: null });
  try {
    await app.flush();
    const { window, document } = app;

    document.querySelector('#newProject').click();
    await app.flush();
    const name = document.querySelector('#formFields [name="name"]');
    name.value = 'پروژهٔ محلی';
    name.dispatchEvent(new window.Event('input', { bubbles: true }));
    document.querySelector('#entityForm button[type="submit"]').click();
    await app.flush(6);
    assert.ok(window.K18OS.getState().projects.some(project => project.name === 'پروژهٔ محلی'),
      'the record must reach local state before the sync');

    // Let the debounced write settle, then point the cloud at an older copy that
    // does not contain the new record, the way another device's write would.
    await new Promise(resolve => setTimeout(resolve, 800));
    const snapshot = window.K18OS.getState();
    app.cloud.state = {
      ...snapshot,
      updatedAt: '2020-01-01T00:00:00.000Z',
      projects: [{ ...snapshot.projects[0], id: 'cloud-project', name: 'پروژهٔ ابری' }]
    };
    app.cloud.etag = 'W/"stale-1"';

    document.querySelector('#syncNow').click();
    for (let tick = 0; tick < 40 && app.cloud.writes < 2; tick += 1) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    await app.flush(6);

    const names = window.K18OS.getState().projects.map(project => project.name);
    assert.ok(names.includes('پروژهٔ محلی'), 'a local record must survive the sync: ' + JSON.stringify(names));
    assert.ok(names.includes('پروژهٔ ابری'), 'the cloud record must still be merged in: ' + JSON.stringify(names));
  } finally {
    app.teardown();
  }
});

async function addProject(app, name) {
  const { document } = app;
  app.window.K18OS.navigate('home');
  await app.flush();
  document.querySelector('#view-home [data-go="projects"]').click();
  await app.flush();
  document.querySelector('#newProject').click();
  await app.flush();
  const field = document.querySelector('#formFields [name="name"]');
  assert.ok(field, 'the project form must expose a name field');
  field.value = name;
  field.dispatchEvent(new app.window.Event('input', { bubbles: true }));
  document.querySelector('#entityForm button[type="submit"]').click();
  await app.flush(6);
  const project = app.window.K18OS.getState().projects.find(item => item.name === name);
  assert.ok(project, 'the project helper must create a record: ' + name);
  return project;
}

test('every destination renders its own view and crumb', async () => {
  const app = boot();
  try {
    await app.flush();
    const views = ['home', 'execution', 'projects', 'plans', 'domains', 'calendar', 'exam', 'hub', 'review', 'settings'];
    for (const view of views) {
      app.window.K18OS.navigate(view);
      await app.flush();
      const section = app.document.querySelector('#view-' + view);
      assert.ok(section, 'the shell must contain the ' + view + ' view');
      assert.ok(section.classList.contains('active'), view + ' must be the active view');
      assert.ok(app.document.querySelector('#crumb').textContent.trim().length > 0, view + ' must set a breadcrumb');
    }
    assert.deepEqual(app.errors, [], 'navigation must not raise errors: ' + app.errors.join(' | '));
  } finally {
    app.teardown();
  }
});

test('the treemap renders tiles, takes the keyboard, and stays cleared after a render', async () => {
  const app = boot();
  try {
    await app.flush();
    await addProject(app, 'پروژهٔ الف');
    await addProject(app, 'پروژهٔ ب');
    app.window.K18OS.navigate('home');
    await app.flush(4);
    const { window, document } = app;
    const svg = document.querySelector('#projectTreemapSvg');
    assert.ok(svg, 'the portfolio must render as a treemap once projects exist');
    const cells = svg.querySelectorAll('[data-treemap-cell]');
    assert.ok(cells.length >= 2, 'both projects must appear as tiles');

    svg.focus();
    svg.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await app.flush();
    assert.ok(svg.getAttribute('aria-activedescendant'), 'an arrow key must move the cursor');

    svg.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await app.flush();
    assert.equal(svg.getAttribute('aria-activedescendant'), null, 'Escape must clear the cursor');

    // A re-render under a resting pointer used to replay pointerover and restore
    // the selection; the cursor must stay cleared.
    svg.dispatchEvent(new window.MouseEvent('pointerover', { bubbles: true }));
    document.querySelector('#projectTreemapSvg').dispatchEvent(new window.MouseEvent('pointerover', { bubbles: true }));
    window.K18OS.render();
    await app.flush();
    assert.equal(
      document.querySelector('#projectTreemapSvg').getAttribute('aria-activedescendant'),
      null,
      'a replayed pointerover must not re-select a tile the user cleared'
    );

    // A real pointermove is still allowed to select.
    const second = document.querySelectorAll('#projectTreemapSvg [data-treemap-cell]')[1];
    second.dispatchEvent(new window.MouseEvent('pointermove', { bubbles: true }));
    await app.flush();
    assert.equal(
      document.querySelector('#projectTreemapSvg').getAttribute('aria-activedescendant'),
      'treemap-cell-1',
      'a real pointermove must select the tile under the pointer'
    );
  } finally {
    app.teardown();
  }
});

test('deleting a project removes it and records a tombstone', async () => {
  const app = boot();
  try {
    await app.flush();
    const project = await addProject(app, 'پروژهٔ حذف‌شدنی');
    app.window.K18OS.openModal('project', project.id);
    await app.flush();
    const remove = app.document.querySelector('#formFields [data-delete-project]');
    assert.ok(remove, 'the edit form must offer a delete action');
    remove.click();
    await app.flush();
    app.document.querySelector('#confirmAccept').click();
    await app.flush(6);

    const state = app.window.K18OS.getState();
    assert.equal(state.projects.some(item => item.id === project.id), false, 'the project must leave state');
    const tombstones = JSON.parse(app.storage.getItem('k18os.deleted-records.v1') || '[]');
    assert.ok(tombstones.some(entry => entry.recordId === project.id && entry.collection === 'projects'), 'the deletion must be recorded so a merge cannot resurrect it');
    const stored = JSON.parse(app.storage.getItem('k18os.v4'));
    assert.equal(stored.projects.some(item => item.id === project.id), false, 'the deletion must be persisted');
  } finally {
    app.teardown();
  }
});

test('export builds a real backup document from the live workspace', async () => {
  const app = boot();
  try {
    await app.flush();
    await addProject(app, 'پروژهٔ پشتیبان');
    const { window } = app;
    let captured = null;
    window.URL.createObjectURL = blob => { captured = blob; return 'blob:k18os-test'; };
    window.URL.revokeObjectURL = () => {};
    app.document.querySelector('#exportData').click();
    await app.flush(4);
    assert.ok(captured, 'export must create a blob');
    const payload = JSON.parse(await captured.text());
    assert.ok(Array.isArray(payload.data?.projects), 'the backup must carry the project collection');
    assert.ok(payload.data.projects.some(item => item.name === 'پروژهٔ پشتیبان'), 'the backup must contain the live record');
    assert.ok(payload.exportedAt || payload.app || payload.schemaVersion, 'the backup must identify itself');
  } finally {
    app.teardown();
  }
});

test('search opens, filters the workspace and closes on Escape', async () => {
  const app = boot();
  try {
    await app.flush();
    await addProject(app, 'پروژهٔ جست‌وجو');
    const { window, document } = app;
    document.querySelector('#searchBtn').click();
    await app.flush();
    assert.equal(document.querySelector('#searchOverlay').hidden, false, 'the search dialog must open');
    const input = document.querySelector('#searchInput');
    input.value = 'جست‌وجو';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    await app.flush();
    assert.ok(document.querySelector('#searchResults').querySelectorAll('button, a, article').length > 0,
      'a matching term must list results: ' + document.querySelector('#searchResults').textContent.trim());
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await app.flush();
    assert.equal(document.querySelector('#searchOverlay').hidden, true, 'Escape must close the search dialog');
  } finally {
    app.teardown();
  }
});

test('a search typed with the other yeh and Persian digits still finds the record', async () => {
  // The fold lives in workspace-search.js, but only the wired shell can prove the
  // overlay actually reaches it: the record is stored with Persian letters and the
  // query arrives with Arabic ones plus Latin digits.
  const app = boot();
  try {
    await app.flush();
    await addProject(app, 'مهندسي ۱۴۰۴');
    const { window, document } = app;
    document.querySelector('#searchBtn').click();
    await app.flush();
    const input = document.querySelector('#searchInput');
    input.value = 'مهندسی 1404';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    await app.flush();
    const result = document.querySelector('#searchResults [data-search-type="project"]');
    assert.ok(result, 'a folded query must find the project: ' + document.querySelector('#searchResults').textContent.trim());
    assert.match(result.textContent, /مهندسي ۱۴۰۴/, 'the result keeps the stored spelling');
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await app.flush();
  } finally {
    app.teardown();
  }
});

test('calendar mode switches the visible calendar and its pressed state', async () => {
  const app = boot();
  try {
    await app.flush();
    const { window, document } = app;
    window.K18OS.setCalendarMode('month');
    await app.flush();
    assert.equal(document.querySelector('#monthCalendarView').hidden, false, 'the month calendar must show');
    assert.equal(document.querySelector('#weekCalendarView').hidden, true, 'the week calendar must hide');
    assert.equal(document.querySelector('#showMonthView').getAttribute('aria-pressed'), 'true');
    window.K18OS.setCalendarMode('week');
    await app.flush();
    assert.equal(document.querySelector('#weekCalendarView').hidden, false, 'the week calendar must come back');
    assert.equal(document.querySelector('#showWeekView').getAttribute('aria-pressed'), 'true');
  } finally {
    app.teardown();
  }
});

// The domain dialog is built by app-modal-sections.js, which reads the shell
// through the accessors views-app.js hands it at init. Opening it with no hub
// context (the plain domains page) is the path that regressed when the view
// layer moved: the builder got its hub list before init had run, so the generic
// form threw instead of rendering its fields.
test('the domain dialog opens both from the plain domains page and from a hub', async () => {
  const app = boot();
  try {
    await app.flush();
    const { window, document } = app;

    window.K18OS.navigate('domains');
    await app.flush();
    document.querySelector('#newDomain').click();
    await app.flush();
    assert.ok(document.querySelector('#formFields [name="name"]'),
      'the generic domain form must render its name field');
    assert.ok(document.querySelector('#formFields [data-select-trigger="category"]'),
      'the plain domains page lets a domain pick its hub category');
    assert.deepEqual(app.errors, [], 'opening the generic domain form must not raise: ' + app.errors.join(' | '));

    document.querySelector('#cancelModal').click();
    await app.flush();
    window.K18OS.navigate('hub');
    await app.flush();
    const finance = document.querySelector('[data-hub-category="finance"]');
    assert.ok(finance, 'the hub page must list its categories');
    finance.click();
    await app.flush();
    document.querySelector('#newDomain').click();
    await app.flush();
    const category = document.querySelector('#formFields input[name="category"]');
    assert.equal(category?.value, 'finance', 'a domain created in a hub carries that hub');
    assert.equal(document.querySelector('#formFields [data-select-trigger="category"]'), null,
      'the hub category is locked, not a free picker');
    assert.deepEqual(app.errors, [], 'opening the hub-scoped form must not raise: ' + app.errors.join(' | '));
  } finally {
    app.teardown();
  }
});
