'use strict';
// The view math extracted from app.js. Every function here is a value in, a
// value out: no DOM, no storage, no state. That is what makes the shell's core
// testable, and it is why these tests need no browser and no fixtures.
const test = require('node:test');
const assert = require('node:assert/strict');
const View = require('../view-logic.js');

test('only http and https survive the link filter', () => {
  assert.equal(View.safeExternalHref('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(View.safeExternalHref('  http://example.com  '), 'http://example.com/');
  // A scheme that executes on click is a valid URL, not a valid link.
  assert.equal(View.safeExternalHref('javascript:alert(1)'), '');
  assert.equal(View.safeExternalHref('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(View.safeExternalHref('file:///C:/secret.txt'), '');
  assert.equal(View.safeExternalHref('example.com'), '');
  assert.equal(View.safeExternalHref(''), '');
  assert.equal(View.safeExternalHref(null), '');
});

test('an external anchor escapes both the href and the label', () => {
  const html = View.externalAnchor('https://example.com/?a="b"', '<b>x</b>');
  assert.ok(html.startsWith('<a class="resource-link"'), 'keeps the shared class');
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /target="_blank"/);
  assert.ok(!html.includes('<b>'), 'label markup is escaped');
  assert.ok(!html.includes('"b"'), 'quotes in the href are escaped');
  assert.equal(View.externalAnchor('javascript:alert(1)', 'x'), '');
});

test('chart colours cycle over six tokens for any index', () => {
  assert.equal(View.chartColor(0), 'var(--chart-1, var(--accent))');
  assert.equal(View.chartColor(5), 'var(--chart-6, var(--accent))');
  assert.equal(View.chartColor(6), 'var(--chart-1, var(--accent))');
  assert.equal(View.chartColor(-3), 'var(--chart-1, var(--accent))');
  assert.equal(View.chartColor('x'), 'var(--chart-1, var(--accent))');
  assert.equal(View.chartColor(), 'var(--chart-1, var(--accent))');
});

test('fixed holidays match by Jalali month and day, and nothing else does', () => {
  assert.equal(View.holidayFor({ month: 1, day: 1 }), 'نوروز');
  assert.equal(View.holidayFor({ month: 1, day: 13 }), 'روز طبیعت');
  assert.equal(View.holidayFor({ month: 1, day: 2 }), '');
  assert.equal(View.holidayFor(null), '');
  // Every entry is a real Jalali date: month 1-12, day 1-31.
  for (const item of View.FIXED_HOLIDAYS) {
    assert.ok(item.month >= 1 && item.month <= 12, 'month in range');
    assert.ok(item.day >= 1 && item.day <= 31, 'day in range');
    assert.ok(item.title.length > 0, 'title is not empty');
  }
});

test('the heatmap bin never puts a busy day in the zero bin', () => {
  assert.equal(View.activityLevel(0, 10), 0);
  assert.equal(View.activityLevel(1, 10), 1);
  assert.equal(View.activityLevel(10, 10), 5);
  assert.equal(View.activityLevel(50, 10), 5, 'above the maximum clamps');
  assert.equal(View.activityLevel(3, 0), 5, 'a zero maximum cannot divide by zero');
  assert.equal(View.activityLevel(0.1, 1), 1);
});

const parseTime = value => {
  const [hour, minute] = String(value || '0:0').split(':').map(Number);
  return hour * 60 + minute;
};

test('an event is placed from its start, its duration and the visible window', () => {
  const position = View.eventPosition({ time: '10:00', duration: 60 }, { parseTime, slotHeight: 44 });
  assert.deepEqual(position, { top: 10 * 44, height: 44 });
  // A 15-minute event still gets a readable block: 22px is the floor.
  assert.equal(View.eventPosition({ time: '10:00', duration: 15 }, { parseTime, slotHeight: 20 }).height, 22);
  // An event that starts before the window is clipped, not dropped.
  assert.deepEqual(
    View.eventPosition({ time: '07:00', duration: 120 }, { parseTime, startHour: 8, endHour: 24 }),
    { top: 0, height: 44 }
  );
  // An event entirely outside the window has no position at all.
  assert.equal(View.eventPosition({ time: '02:00', duration: 60 }, { parseTime, startHour: 8, endHour: 24 }), null);
  assert.equal(View.eventPosition({ time: '23:30', duration: 60 }, { parseTime, startHour: 8, endHour: 24 }).height, 22);
});

test('the pointer minute is clamped and snapped to a quarter hour', () => {
  const rect = { top: 100, height: 600 };
  // Top of the grid, middle, last pixel: 0, ~12:00, 23:45.
  assert.equal(View.timeAtPointer(rect, 100), 0);
  assert.equal(View.timeAtPointer(rect, 400), 720);
  assert.equal(View.timeAtPointer(rect, 699), 23 * 60 + 45);
  // Outside the grid is clamped to the ends rather than extrapolated.
  assert.equal(View.timeAtPointer(rect, -500), 0);
  assert.equal(View.timeAtPointer(rect, 5000), 23 * 60 + 45);
  // A zero-height column reports the start of the day, not the end.
  assert.equal(View.timeAtPointer({ top: 10, height: 0 }, 999), 0);
});

test('a weak etag is unwrapped and an empty one is null', () => {
  assert.equal(View.strongEtag('W/"abc"'), '"abc"');
  assert.equal(View.strongEtag('"abc"'), '"abc"');
  assert.equal(View.strongEtag('  W/"abc"  '), '"abc"');
  assert.equal(View.strongEtag(''), null);
  assert.equal(View.strongEtag('   '), null);
  assert.equal(View.strongEtag(null), null);
  assert.equal(View.strongEtag(42), null);
});

test('the fingerprint ignores updatedAt and keeps everything else', () => {
  const base = { tasks: [{ id: 't1' }], updatedAt: '2026-01-01T00:00:00.000Z' };
  const later = { tasks: [{ id: 't1' }], updatedAt: '2026-06-01T00:00:00.000Z' };
  assert.equal(View.snapshotFingerprint(base), View.snapshotFingerprint(later));
  const changed = { tasks: [{ id: 't2' }], updatedAt: base.updatedAt };
  assert.notEqual(View.snapshotFingerprint(base), View.snapshotFingerprint(changed));
  assert.equal(View.snapshotFingerprint(null), '');
  assert.equal(View.snapshotFingerprint('x'), '');
});
