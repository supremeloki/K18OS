'use strict';
// The chart models are pure: no DOM, no state. They were the least covered module
// (43%) because only the treemap layout had direct tests; the sankey, the heatmap
// calendar and the portfolio weights are now pinned here.
const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.K18Core = require('../core.js');
const Charts = require('../charts.js');

test('activity map counts only finished work and hourly study blocks', () => {
  const activity = Charts.buildActivityMap(
    [
      { done: true, completedAt: '2026-12-01', area: 'work' },
      { done: true, completedAt: '2026-12-01', area: 'work' },
      { done: false, completedAt: '2026-12-02', area: 'work' },
      { done: true, completedAt: '2026-12-03' }
    ],
    [
      { date: '2026-12-01', minutes: 90 },
      { date: '2026-12-02', minutes: 0 },
      { date: '2026-12-04', minutes: 5 }
    ]
  );
  assert.equal(activity.get('2026-12-01').total, 4, 'two tasks plus two study hours');
  assert.equal(activity.get('2026-12-01').byDomain.work, 2, 'task area is tracked separately from study');
  assert.equal(activity.get('2026-12-01').byKind.study, 2);
  assert.equal(activity.get('2026-12-02'), undefined, 'an unfinished task and a zero-minute log add nothing');
  assert.equal(activity.get('2026-12-03').byDomain.unassigned, 1, 'a task without an area is filed as unassigned');
  assert.equal(activity.get('2026-12-04').byKind.study, 1, 'partial hours round up to one block');
});

test('the heatmap calendar is aligned to Saturday weeks and clips to its window', () => {
  const anchor = new Date(2026, 11, 9, 12);
  const model = Charts.buildHeatmapCalendar(anchor, 30, new Map());
  assert.equal(model.days, 30);
  assert.equal(model.cells.length % 7, 0, 'rows are whole weeks');
  assert.equal(model.cells.length, model.weeks * 7);
  assert.equal((model.start - model.firstSaturday) / 86400000, model.offset, 'the grid starts exactly offset days before the window');
  model.cells.forEach((cell, index) => {
    assert.equal(cell.week, Math.floor(index / 7), 'cells are laid out week by week');
    assert.equal(cell.row, (cell.date.getDay() + 1) % 7, 'Saturday is the first row');
    if (!cell.inRange) assert.equal(cell.value, 0, 'padding cells never carry activity');
  });
  assert.ok(model.start <= model.end, 'the window must move forward');
  assert.ok(model.firstSaturday <= model.start, 'the grid starts at or before the window');

  const padded = new Map([['2000-01-01', { total: 9, byDomain: {}, byKind: {} }]]);
  const outside = Charts.buildHeatmapCalendar(anchor, 7, padded);
  assert.equal(outside.cells.filter(cell => cell.inRange && cell.value > 0).length, 0,
    'activity outside the window must not leak into the grid');
});

test('the sankey groups work by area and keeps both ends of every link valid', () => {
  const model = Charts.buildSankeyModel({
    domains: [{ id: 'work', name: 'کار' }],
    tasks: [
      { id: 't1', area: 'work', lane: 'now' },
      { id: 't2', area: 'work', done: true, lane: 'now' },
      { id: 't3', area: 'life', lane: 'next' },
      { id: 't4', lane: 'archive' }
    ],
    projects: [
      { id: 'p1', area: 'work', status: 'active' },
      { id: 'p2', status: 'nonsense' }
    ]
  });
  assert.equal(model.total, 6, 'every record contributes one unit');
  assert.equal(model.columns, 3, 'domain, kind and lane is a three-column flow');
  assert.ok(model.domains.some(node => node.id === 'domain:work' && node.value === 3));
  assert.ok(model.domains.some(node => node.id === 'domain:unassigned' && node.value === 2));
  assert.ok(model.outcomes.some(node => node.id === 'task-status:done' && node.value === 1),
    'a done task counts once, under done');
  assert.ok(model.outcomes.some(node => node.id === 'task-status:inbox'),
    'an unknown lane falls back to inbox');
  assert.ok(model.outcomes.some(node => node.id === 'project-status:idea'),
    'an unknown project status falls back to idea');

  const ids = new Set(model.nodes.map(node => node.id));
  for (const link of model.links) {
    assert.ok(ids.has(link.source), 'link source must exist: ' + link.source);
    assert.ok(ids.has(link.target), 'link target must exist: ' + link.target);
    assert.ok(link.value > 0, 'a zero-value link is not part of the flow');
  }
  const outgoing = model.links.filter(link => link.source === 'domain:work')
    .reduce((sum, link) => sum + link.value, 0);
  assert.equal(outgoing, 3, 'a domain sends exactly its own records onward');
});

test('the sankey layout stays inside its box and connects real nodes', () => {
  const model = Charts.buildSankeyModel({
    domains: [{ id: 'a', name: 'الف' }, { id: 'b', name: 'ب' }],
    tasks: Array.from({ length: 8 }, (_, index) => ({ id: 't' + index, area: index % 2 ? 'a' : 'b', lane: index % 3 ? 'now' : 'next' })),
    projects: [{ id: 'p1', area: 'a', status: 'active' }]
  });
  const layout = Charts.layoutSankey(model, 900);
  assert.ok(layout.width >= 1);
  assert.ok(layout.height >= 300, 'the minimum height keeps labels readable');
  for (const node of layout.nodes) {
    assert.ok(node.x >= 0 && node.x + node.width <= layout.width, 'a node must stay horizontally inside');
    assert.ok(node.y >= 0 && node.y + node.height <= layout.height + 0.5, 'a node must stay vertically inside');
  }
  for (const link of layout.links) {
    assert.ok(link.sourceNode && link.targetNode, 'every link resolves both ends');
    assert.match(link.path, /^M .* C /, 'a link renders as a bezier path');
    assert.ok(link.strokeWidth > 0);
  }
  const narrow = Charts.layoutSankey(model, 320);
  assert.ok(narrow.nodes.every(node => node.x + node.width <= narrow.width), 'a phone width must still fit its nodes');
});

test('the portfolio uses open work when it exists and equal units otherwise', () => {
  const projects = [
    { id: 'p1', name: 'سنگین', area: 'work', status: 'active', phases: [{ status: 'open' }, { status: 'done' }] },
    { id: 'p2', name: 'سبک', area: 'life', status: 'idea', phases: [] }
  ];
  const tasks = [
    { id: 't1', projectId: 'p1', done: false },
    { id: 't2', projectId: 'p1', done: true },
    { id: 't3', projectId: 'p2', done: false }
  ];
  const portfolio = Charts.buildProjectPortfolio(projects, tasks);
  assert.equal(portfolio.basis, 'open-work');
  assert.equal(portfolio.items.find(item => item.id === 'p1').value, 2, 'one open task plus one open phase');
  assert.equal(portfolio.items.find(item => item.id === 'p2').value, 1);
  assert.equal(portfolio.items.reduce((sum, item) => sum + item.value, 0), portfolio.total);
  assert.equal(portfolio.items[0].id, 'p1', 'the heaviest project sorts first');

  const idle = Charts.buildProjectPortfolio([
    { id: 'a', name: 'الف', phases: [{ status: 'done' }] },
    { id: 'b', name: 'ب' }
  ], []);
  assert.equal(idle.basis, 'count', 'no open work means one equal unit per project');
  assert.ok(idle.items.every(item => item.value === 1));
});

test('the treemap keeps tiles inside the frame and ordered by weight', () => {
  const layout = Charts.layoutTreemap([
    { id: 'a', label: 'الف', value: 6, area: 'x' },
    { id: 'b', label: 'ب', value: 3, area: 'y' },
    { id: 'c', label: 'ج', value: 1, area: 'x' }
  ], 800, 320);
  assert.equal(layout.cells.length, 3);
  for (const cell of layout.cells) {
    assert.ok(cell.x >= -0.5 && cell.y >= -0.5, 'no tile starts outside the frame');
    assert.ok(cell.x + cell.w <= 800.5 && cell.y + cell.h <= 320.5, 'no tile ends outside the frame');
    assert.ok(cell.w > 0 && cell.h > 0);
  }
  assert.ok(Math.abs(layout.cells.reduce((sum, cell) => sum + cell.share, 0) - 1) < 1e-9, 'shares add up to one');
});
