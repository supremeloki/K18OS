const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../core.js');
require('../time-engine.js');
const Charts = require('../charts.js');

const EPSILON = 1e-6;

function rectArea(cell) {
  return cell.w * cell.h;
}

function overlapArea(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

test('squarified treemap fills the box exactly, with no overlaps and no overflow', () => {
  const items = [
    { id: 'a', label: 'آلفا', value: 12 },
    { id: 'b', label: 'بتا', value: 8 },
    { id: 'c', label: 'گاما', value: 5 },
    { id: 'd', label: 'دلتا', value: 3 },
    { id: 'e', label: 'اپسیلون', value: 1 }
  ];
  const layout = Charts.layoutTreemap(items, 600, 300);
  assert.equal(layout.width, 600);
  assert.equal(layout.height, 300);
  assert.equal(layout.cells.length, items.length);
  assert.equal(layout.total, 29);

  const boxArea = layout.width * layout.height;
  const covered = layout.cells.reduce((sum, cell) => sum + rectArea(cell), 0);
  assert.ok(Math.abs(covered - boxArea) < EPSILON * boxArea, 'tiles must cover the whole box: ' + covered + ' vs ' + boxArea);

  for (const cell of layout.cells) {
    assert.ok(cell.x >= -EPSILON && cell.y >= -EPSILON, 'a tile may not start outside the box');
    assert.ok(cell.x + cell.w <= layout.width + EPSILON, 'a tile may not overflow horizontally');
    assert.ok(cell.y + cell.h <= layout.height + EPSILON, 'a tile may not overflow vertically');
    assert.ok(cell.w > 0 && cell.h > 0, 'every tile must have real area');
  }

  for (let i = 0; i < layout.cells.length; i += 1) {
    for (let j = i + 1; j < layout.cells.length; j += 1) {
      const overlap = overlapArea(layout.cells[i], layout.cells[j]);
      assert.ok(overlap < EPSILON, `tiles ${i} and ${j} overlap by ${overlap}`);
    }
  }

  const shares = layout.cells.reduce((sum, cell) => sum + cell.share, 0);
  assert.ok(Math.abs(shares - 1) < 1e-9, 'shares must sum to 1');
  assert.ok(layout.cells.filter(cell => cell.percent >= 0).length === items.length);
});

test('the layout reads right-to-left: the largest tile touches the right edge', () => {
  const layout = Charts.layoutTreemap([
    { id: 'big', label: 'بزرگ', value: 9 },
    { id: 'small', label: 'کوچک', value: 1 }
  ], 400, 200);
  const big = layout.cells.find(cell => cell.id === 'big');
  const small = layout.cells.find(cell => cell.id === 'small');
  assert.ok(Math.abs(big.x + big.w - 400) < EPSILON, 'the biggest tile must sit at the right edge in RTL');
  assert.ok(small.x < big.x, 'the smaller tile must come to the left of the biggest one');
  assert.ok(big.value > small.value && big.share > small.share);
});

test('squarified tiles stay close to square instead of degenerate slivers', () => {
  const items = Array.from({ length: 8 }, (_, index) => ({ id: `t${index}`, label: `خانهٔ ${index}`, value: 10 }));
  const layout = Charts.layoutTreemap(items, 480, 320);
  const worst = Math.max(...layout.cells.map(cell => Math.max(cell.w / cell.h, cell.h / cell.w)));
  // Eight equal tiles in a 3:2 box cannot all be square, but squarified keeps
  // every tile well under a 3:1 sliver; naive slice-and-dice would exceed it.
  assert.ok(worst < 3, 'worst aspect ratio must stay below 3, got ' + worst.toFixed(2));
  const areas = layout.cells.map(rectArea);
  const mean = areas.reduce((sum, area) => sum + area, 0) / areas.length;
  assert.ok(Math.max(...areas) - Math.min(...areas) < EPSILON * mean * 10, 'equal weights must get equal areas');
});

test('treemap degenerates safely on empty, zero and oversized input', () => {
  const empty = Charts.layoutTreemap([], 320, 200);
  assert.equal(empty.cells.length, 0);
  assert.equal(empty.total, 0);

  const zeroWidth = Charts.layoutTreemap([{ id: 'x', label: 'ایکس', value: 4 }], 0, 0);
  assert.equal(zeroWidth.width, 1);
  assert.equal(zeroWidth.height, 1);
  assert.ok(zeroWidth.cells.every(cell => Number.isFinite(cell.w) && Number.isFinite(cell.h)));

  const filtered = Charts.layoutTreemap([
    { id: 'ok', label: 'درست', value: 2 },
    { id: 'zero', label: 'صفر', value: 0 },
    { id: 'negative', label: 'منفی', value: -5 },
    { id: 'nan', label: 'نان', value: Number.NaN }
  ], 300, 200);
  assert.deepEqual(filtered.cells.map(cell => cell.id), ['ok']);

  const single = Charts.layoutTreemap([{ id: 'only', label: 'تنها', value: 3 }], 300, 200);
  assert.equal(single.cells[0].w, 300);
  assert.equal(single.cells[0].h, 200);
});

test('portfolio weights are open work, with an explicit equal-unit fallback', () => {
  const projects = [
    { id: 'p1', name: 'پروژهٔ یک', area: 'ai', status: 'active', phases: [{ status: 'done' }, { status: 'doing' }] },
    { id: 'p2', name: 'پروژهٔ دو', area: 'design', status: 'active', phases: [{ status: 'todo' }] },
    { id: 'p3', name: 'پروژهٔ سه', area: 'ops', status: 'paused', phases: [] }
  ];
  const tasks = [
    { id: 't1', projectId: 'p1', done: false },
    { id: 't2', projectId: 'p1', done: false },
    { id: 't3', projectId: 'p1', done: true },
    { id: 't4', projectId: 'p2', done: false }
  ];
  const portfolio = Charts.buildProjectPortfolio(projects, tasks);
  assert.equal(portfolio.basis, 'open-work');
  assert.deepEqual(portfolio.items.map(item => item.id), ['p1', 'p2']);
  assert.equal(portfolio.items[0].value, 3, 'two open tasks plus one open phase');
  assert.equal(portfolio.items[1].value, 2, 'one open task plus one open phase');

  // No open work anywhere: every project still appears, one equal unit each,
  // and the caller can label the basis honestly.
  const idleProjects = [
    { id: 'q1', name: 'پروژهٔ چهار', area: 'ai', phases: [{ status: 'done' }] },
    { id: 'q2', name: 'پروژهٔ پنج', area: 'design', phases: [] }
  ];
  const idle = Charts.buildProjectPortfolio(idleProjects, [{ id: 't5', projectId: 'q1', done: true }]);
  assert.equal(idle.basis, 'count');
  assert.equal(idle.items.length, 2);
  assert.ok(idle.items.every(item => item.value === 1));
  assert.equal(idle.total, 2);

  assert.deepEqual(Charts.buildProjectPortfolio([], []), { basis: 'count', total: 0, items: [] });
});

test('chart labels use Persian digits and Jalali dates', () => {
  assert.equal(Core.faDigits(1404), '۱۴۰۴');
  const label = Charts.formatJalaliDate(new Date(2026, 2, 21, 12));
  assert.match(label, /[۰-۹]/u);
});
