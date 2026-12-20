'use strict';
// The view layer's contract, tested directly instead of through whole-page
// snapshots. views-app.js was lifted out of app.js; these tests are what makes
// the move a module with an API rather than the same closure under a new name.
// They boot the real shell (jsdom + every canonical script) and call the
// exported renderers, filters and dialogs with controlled workspaces.
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./dom-harness.cjs');

const STORAGE_KEY = 'k18os.v4';
const now = '2026-01-10T08:00:00.000Z';
let baseWorkspace = null;

test.before(async () => {
  const app = boot();
  try {
    await app.flush();
    baseWorkspace = app.window.K18OS.getState();
  } finally {
    app.teardown();
  }
});

async function bootWith(mutate, run) {
  const workspace = JSON.parse(JSON.stringify(baseWorkspace));
  mutate(workspace);
  const app = boot({ seedStorage: { [STORAGE_KEY]: JSON.stringify(workspace) } });
  await app.flush();
  try {
    await run(app, app.window.K18AppViews);
    assert.deepEqual(app.errors, [], 'the view layer must not log an error: ' + app.errors.join(' | '));
  } finally {
    app.teardown();
  }
}

function domain(id, name, category) {
  return { id, name, category, desc: name + ' desc', scope: 'scope', status: 'در جریان', priority: 'متوسط', notes: '' };
}

function task(id, title, extra = {}) {
  return {
    id, title, desc: '', lane: 'now', status: 'todo', done: false, priority: 'normal',
    area: '', projectId: '', tags: [], createdAt: now, updatedAt: now, ...extra
  };
}

test('viewState and patchViewState are the single surface for view-owned state', async () => {
  const app = boot();
  try {
    await app.flush();
    const views = app.window.K18AppViews;
    assert.equal(typeof views.viewState, 'object');
    views.patchViewState({ taskFilter: 'now', taskSearch: 'گزارش', taskSort: 'due_asc', homeRangeDays: 14,
      projectFilter: 'active', calendarViewMode: 'month', reviewDraftDirty: true });
    assert.equal(views.viewState.taskFilter, 'now');
    assert.equal(views.viewState.taskSearch, 'گزارش');
    assert.equal(views.viewState.taskSort, 'due_asc');
    assert.equal(views.viewState.homeRangeDays, 14);
    assert.equal(views.viewState.projectFilter, 'active');
    assert.equal(views.viewState.calendarViewMode, 'month');
    assert.equal(views.viewState.reviewDraftDirty, true);
    assert.equal(app.window.K18OS.getCalendarMode(), 'month');
    assert.throws(() => views.patchViewState({ notAViewKey: 1 }), /unknown view-state key/);
  } finally {
    app.teardown();
  }
});

test('enterHub scopes the domains renderer to one hub and resetSelection opens it again', async () => {
  await bootWith(workspace => {
    workspace.domains = [domain('dom-tech', 'فناوری', 'technology'), domain('dom-fin', 'مالی', 'finance')];
  }, async (app, views) => {
    // The real path into a hub is navigate('domains', {hubCategory}) — navigate
    // clears any hub scope when no category is passed.
    app.window.K18OS.navigate('domains', { hubCategory: 'finance' });
    await app.flush();
    assert.equal(views.viewState.selectedHubCategory, 'finance');
    assert.equal(views.viewState.selectedDomain, 'dom-fin');
    assert.equal(app.document.querySelector('#domainsTitle').textContent, 'مالی و دارایی');
    assert.equal(app.document.querySelectorAll('#domainList .area-select').length, 1, 'a hub only lists its own domains');
    assert.equal(app.document.querySelector('#hubNewTask').hidden, false, 'hub actions appear inside a hub');

    app.window.K18OS.navigate('domains');
    await app.flush();
    assert.equal(views.viewState.selectedHubCategory, '');
    assert.equal(app.document.querySelector('#domainsTitle').textContent, 'حوزه‌های شخصی');
    assert.equal(app.document.querySelectorAll('#domainList .area-select').length, 2, 'leaving the hub shows every domain');
    assert.equal(app.document.querySelector('#hubNewTask').hidden, true, 'hub actions hide outside a hub');

    views.enterHub('finance');
    views.resetSelection();
    assert.equal(views.viewState.selectedHubCategory, '');
    assert.equal(views.viewState.selectedDomain, 'dom-tech', 'reset picks the first domain of the whole workspace');
  });
});

test('the task renderer applies search, area, due and lane filters to the real DOM', async () => {
  await bootWith(workspace => {
    workspace.domains = [domain('dom-tech', 'فناوری', 'technology'), domain('dom-fin', 'مالی', 'finance')];
    workspace.tasks = [
      task('t-overdue', 'نوشتن گزارش مالی', { lane: 'now', area: 'dom-fin', due: '2020-01-01' }),
      task('t-next', 'خرید کتاب', { lane: 'next', area: 'dom-tech', due: '2999-01-01' }),
      task('t-done', 'کار انجام‌شده', { lane: 'done', done: true, status: 'done', area: 'dom-tech', completedAt: '2026-01-05' })
    ];
  }, async (app, views) => {
    const rows = () => app.document.querySelectorAll('#taskBoard .task-row').length;
    views.patchViewState({ taskFilter: 'all', taskStatusFilter: 'all', taskSort: 'manual', taskSearch: '',
      taskDueFilter: 'all', taskDateFilter: '', taskDateMode: 'completed', taskAreaFilter: 'all' });
    app.window.K18OS.navigate('execution');
    await app.flush();
    assert.equal(rows(), 3, 'unfiltered execution shows every task');
    assert.equal(app.document.querySelectorAll('#taskBoard [data-task-group]').length, 5, 'the all view keeps the five lanes');

    views.patchViewState({ taskSearch: 'گزارش' });
    views.renderTasks();
    assert.equal(rows(), 1);
    assert.equal(app.document.querySelector('#taskBoard .task-row').dataset.taskId, 't-overdue');

    views.patchViewState({ taskSearch: '', taskAreaFilter: 'dom-tech' });
    views.renderTasks();
    assert.equal(rows(), 2, 'area filter keeps only that domain');

    views.patchViewState({ taskAreaFilter: 'all', taskDueFilter: 'overdue' });
    views.renderTasks();
    assert.equal(rows(), 1, 'overdue keeps only open tasks past their due date');
    assert.equal(app.document.querySelector('#taskBoard .task-row').dataset.taskId, 't-overdue');

    views.patchViewState({ taskDueFilter: 'all', taskFilter: 'next' });
    views.renderTasks();
    assert.equal(rows(), 1, 'a single lane renders a flat list');
    assert.equal(app.document.querySelector('#taskBoard .task-row').dataset.taskId, 't-next');
  });
});

test('the project renderer filters by status and escapes hostile titles', async () => {
  await bootWith(workspace => {
    workspace.projects = [
      { id: 'p-active', name: 'پروژهٔ فعال', kind: 'محصول', status: 'active', area: '', desc: '', stack: '', next: '' },
      { id: 'p-paused', name: 'پروژهٔ متوقف', kind: 'محصول', status: 'paused', area: '', desc: '', stack: '', next: '' },
      { id: 'p-xss', name: '<img src=x onerror=alert(1)>', kind: 'محصول', status: 'active', area: '', desc: '', stack: '', next: '' }
    ];
  }, async (app, views) => {
    const cards = () => app.document.querySelectorAll('#projectBoard .project-card').length;
    views.patchViewState({ projectFilter: 'active' });
    app.window.K18OS.navigate('projects');
    await app.flush();
    assert.equal(cards(), 2, 'only active projects are rendered');
    assert.equal(app.document.querySelectorAll('#projectBoard img').length, 0, 'a project title is text, not markup');
    assert.ok(app.document.querySelector('#projectBoard').textContent.includes('<img src=x onerror=alert(1)>'));

    views.patchViewState({ projectFilter: 'paused' });
    views.renderProjects();
    assert.equal(cards(), 1);
    assert.ok(app.document.querySelector('#projectBoard').textContent.includes('پروژهٔ متوقف'));

    views.patchViewState({ projectFilter: 'archived' });
    views.renderProjects();
    assert.equal(cards(), 0, 'an empty status shows the empty state, not stale cards');
  });
});

test('the notes renderer searches Persian text and labels resource types', async () => {
  await bootWith(workspace => {
    workspace.domains = [domain('dom-fin', 'مالی', 'finance')];
    workspace.notes = [
      { id: 'n1', title: 'یادداشت مالی', content: 'متن اول', area: 'dom-fin', tags: 'بودجه', resourceType: 'note', createdAt: now, updatedAt: now },
      { id: 'n2', title: 'مقالهٔ نمونه', content: 'متن دوم', area: '', tags: '', resourceType: 'paper', authors: 'نویسنده', year: '2025', createdAt: now, updatedAt: now }
    ];
  }, async (app, views) => {
    const cards = () => app.document.querySelectorAll('#notesList .note-card').length;
    views.renderNotes('');
    assert.equal(cards(), 2);
    assert.ok(app.document.querySelector('#notesList').textContent.includes('مقالهٔ علمی'), 'the paper label is shown');
    assert.ok(app.document.querySelector('#notesList').textContent.includes('نویسنده'), 'authors are part of the meta line');
    views.renderNotes('بودجه');
    assert.equal(cards(), 1, 'tags participate in the search');
    assert.ok(app.document.querySelector('#notesList').textContent.includes('یادداشت مالی'));
    views.renderNotes('چیزی که نیست');
    assert.equal(cards(), 0);
  });
});

test('the calendar renderer switches modes, draws a full Jalali month and formats dates', async () => {
  const app = boot();
  try {
    await app.flush();
    const views = app.window.K18AppViews;
    app.window.K18OS.navigate('calendar');
    await app.flush();
    views.setCalendarMode('month');
    assert.equal(app.document.querySelector('#monthCalendarView').hidden, false);
    assert.equal(app.document.querySelector('#weekCalendarView').hidden, true);
    assert.equal(app.document.querySelector('#showMonthView').getAttribute('aria-pressed'), 'true');
    const cells = app.document.querySelectorAll('#calGrid [data-day]');
    assert.ok(cells.length >= 29 && cells.length <= 31, 'a Jalali month has 29-31 days, got ' + cells.length);
    const monthLabel = app.document.querySelector('#calTitle').textContent;
    assert.ok(monthLabel.length > 0, 'the month title is filled');

    views.setCalendarMode('week');
    assert.equal(app.document.querySelector('#weekCalendarView').hidden, false);
    assert.equal(app.document.querySelector('#monthCalendarView').hidden, true);
    assert.equal(app.document.querySelectorAll('#weekCalendarView .week-day').length >= 7 || app.document.querySelector('#weekCalendarView').textContent.length > 0, true);

    const formatted = views.fullJalaliDate(new Date('2026-03-21T12:00:00'));
    assert.ok(formatted.includes('فروردین') && formatted.includes('۱۴۰۵'), '21 March 2026 is 1 Farvardin 1405, got ' + formatted);
    assert.ok(views.getJalaliMonthLabel(new Date('2026-03-21T12:00:00')).includes('فروردین'));
    assert.equal(typeof views.knownHoliday(new Date('2026-03-21T12:00:00')), 'string');
  } finally {
    app.teardown();
  }
});

test('askConfirm resolves exactly once and a second prompt cancels the first', async () => {
  const app = boot();
  try {
    await app.flush();
    const views = app.window.K18AppViews;
    const first = views.askConfirm({ title: 'حذف پروژه', message: 'مطمئنی؟', confirmLabel: 'حذف کن' });
    assert.equal(app.document.querySelector('#confirmDialog').classList.contains('open'), true);
    assert.equal(app.document.querySelector('#confirmTitle').textContent, 'حذف پروژه');
    assert.equal(app.document.querySelector('#confirmAccept').textContent, 'حذف کن');
    assert.equal(app.document.body.classList.contains('modal-open'), true);

    const second = views.askConfirm({ title: 'پرسش دوم', danger: false });
    assert.equal(await first, false, 'opening a new prompt cancels the pending one');
    views.settleConfirm(true);
    assert.equal(await second, true);
    assert.equal(app.document.querySelector('#confirmDialog').classList.contains('open'), false);
    assert.equal(app.document.body.classList.contains('modal-open'), false);
    views.settleConfirm(false); // no pending prompt: a no-op, not a crash
  } finally {
    app.teardown();
  }
});

test('every record dialog opens with its own fields and closes without an error', async () => {
  await bootWith(workspace => {
    workspace.domains = [domain('dom-fin', 'مالی', 'finance')];
  }, async (app, views) => {
    const types = ['task', 'project', 'event', 'timeBlock', 'domain', 'note', 'plan', 'subject'];
    for (const type of types) {
      views.openModal(type);
      const fields = app.document.querySelectorAll('#formFields input, #formFields textarea, #formFields select');
      assert.ok(fields.length > 0, type + ' dialog must render fields');
      assert.equal(app.document.querySelector('#modal').classList.contains('open'), true, type + ' dialog is open');
      views.closeModal();
      assert.equal(app.document.querySelector('#modal').classList.contains('open'), false, type + ' dialog closes');
    }
  });
});

test('domain lookup helpers understand both hub categories and legacy domain ids', async () => {
  await bootWith(workspace => {
    workspace.domains = [domain('dom-tech', 'فناوری', 'technology'), { id: 'custom', name: 'سفارشی', desc: '', scope: '' }];
  }, async (app, views) => {
    assert.equal(views.domainCategoryFor({ category: 'technology' }), 'technology');
    assert.equal(views.domainCategoryFor({ id: 'ai' }), 'technology', 'legacy seeds map to their hub');
    assert.equal(views.domainCategoryFor({ id: 'custom', category: '' }), '', 'unknown domains belong to no hub');
    assert.equal(views.domainById('custom').name, 'سفارشی');
    assert.equal(views.domainById('missing'), undefined);
    assert.equal(views.teamById('work').name, 'کار');
    assert.equal(views.teamById('missing-team').id, 'work', 'an unknown team falls back to the first real team');
    assert.equal(views.planById('missing-plan'), null);
  });
});
