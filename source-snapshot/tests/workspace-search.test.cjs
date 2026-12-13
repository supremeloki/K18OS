'use strict';
// The search rule extracted from app.js. Every input is a plain workspace object
// and a query string; nothing here needs a DOM, a browser or a fixture file.
const test = require('node:test');
const assert = require('node:assert/strict');
const Search = require('../workspace-search.js');

const workspace = {
  tasks: [
    { id: 't1', title: 'نوشتن مقالهٔ هوش مصنوعی', description: 'برای کنفرانس' },
    { id: 't2', title: 'خرید نان', description: '' }
  ],
  projects: [{ id: 'p1', name: 'K18OS', desc: 'سیستم شخصی', stack: 'PWA · JS' }],
  events: [{ id: 'e1', title: 'جلسهٔ تیم', description: '', date: '2026-12-20' }],
  notes: [{ id: 'n1', title: 'ایده', content: 'کاهش حجم بسته', tags: 'کارایی' }],
  exam: { subjects: [{ id: 's1', name: 'ریاضی مهندسی' }] },
  domains: [{ id: 'd1', name: 'سلامت', desc: '', notes: '' }],
  plans: [{ id: 'pl1', title: 'مسترپلن ۱۴۰۴', vision: 'تمرکز' }]
};

test('folding makes the two yehs, the two kafs and the alef forms one letter', () => {
  assert.equal(Search.fold('مي'), 'می');
  assert.equal(Search.fold('كتاب'), 'کتاب');
  assert.equal(Search.fold('آن'), 'ان');
  assert.equal(Search.fold('أمل'), 'امل');
  assert.equal(Search.fold('اة'), 'اه');
});

test('folding drops ZWNJ, diacritics and the tatweel instead of skipping the word', () => {
  assert.equal(Search.fold('می‌خواهم'), 'می خواهم');
  assert.equal(Search.fold('مُهم'), 'مهم');
  assert.equal(Search.fold('کــتاب'), 'کتاب');
  assert.equal(Search.fold('  دو   فاصله  '), 'دو فاصله');
});

test('folding maps Persian and Arabic-Indic digits to ASCII', () => {
  assert.equal(Search.fold('۱۴۰۴'), '1404');
  assert.equal(Search.fold('١٤٠٤'), '1404');
  const { results } = Search.searchWorkspace(workspace, '1404');
  assert.deepEqual(results.map(item => item.id), ['pl1'], 'a Latin year finds a Persian-digit plan');
  assert.deepEqual(Search.searchWorkspace(workspace, '۱۴۰۴').results.map(item => item.id), ['pl1']);
});

test('a query typed with Arabic letters still finds the Persian spelling', () => {
  const { results } = Search.searchWorkspace(workspace, 'هوش مصنوعي');
  assert.deepEqual(results.map(item => item.id), ['t1']);
});

test('results keep the document order of the collections and name their type', () => {
  const { term, results } = Search.searchWorkspace(workspace, 'K18');
  assert.equal(term, 'k18');
  assert.deepEqual(results.map(item => item.type), ['project']);
  // A match in a body field is as good as a match in the title: that was the
  // old rule and it stays the rule.
  const body = Search.searchWorkspace(workspace, 'کارایی').results;
  assert.deepEqual(body.map(item => item.id), ['n1']);
});

test('an event subtitle carries the date label the caller supplies', () => {
  const fixed = Search.searchWorkspace(workspace, 'جلسه', { labelDate: () => '۲۹ آذر ۱۴۰۴' });
  assert.equal(fixed.results[0].meta, 'رویداد · ۲۹ آذر ۱۴۰۴');
  // Without a calendar the subtitle is still a label, not a dangling separator.
  assert.equal(Search.searchWorkspace(workspace, 'جلسه').results[0].meta, 'رویداد');
});

test('the cap is 30 by default and the caller can lower it', () => {
  const many = { tasks: Array.from({ length: 40 }, (_, index) => ({ id: 't' + index, title: 'کار مشترک' })) };
  assert.equal(Search.searchWorkspace(many, 'مشترک').results.length, 30);
  assert.equal(Search.searchWorkspace(many, 'مشترک', { limit: 5 }).results.length, 5);
});

test('an empty query is "type something", not "nothing matched"', () => {
  for (const query of ['', '   ', '\u200c', null, undefined]) {
    const { term, results } = Search.searchWorkspace(workspace, query);
    assert.equal(term, '');
    assert.deepEqual(results, []);
  }
});

test('a workspace with no plans or exam cannot throw', () => {
  const sparse = { tasks: [{ id: 't1', title: 'کار' }] };
  assert.deepEqual(Search.searchWorkspace(sparse, 'کار').results.map(item => item.id), ['t1']);
  assert.deepEqual(Search.searchWorkspace({}, 'کار').results, []);
  assert.deepEqual(Search.searchWorkspace(null, 'کار').results, []);
  // Non-record entries and non-array collections are skipped, not fatal.
  const messy = { tasks: [null, 'x', 3], notes: 'not a list' };
  assert.deepEqual(Search.searchWorkspace(messy, 'x').results, []);
});

test('a record without a title falls back to its name and never renders undefined', () => {
  const named = { domains: [{ id: 'd1', name: 'مالی', desc: '' }] };
  assert.equal(Search.searchWorkspace(named, 'مالی').results[0].title, 'مالی');
  const untitled = { notes: [{ id: 'n1', content: 'بی‌عنوان' }] };
  assert.equal(Search.searchWorkspace(untitled, 'بی عنوان').results[0].title, '');
});
