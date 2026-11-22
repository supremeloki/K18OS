const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../core.js');

test('Jalali month builder returns a valid month with 29–31 days', () => {
  const result = Core.jalaliMonthDays(new Date(2026, 10, 22, 12));
  assert.ok(result.days.length >= 29 && result.days.length <= 31);
  assert.equal(result.days[0].day, 1);
  assert.equal(result.days.at(-1).month, result.month);
});

test('week view starts on Saturday and returns seven consecutive days', () => {
  const week = Core.saturdayWeek(new Date(2026, 10, 22, 12));
  assert.equal(week.length, 7);
  assert.equal(week[0].getDay(), 6);
  for (let i = 1; i < week.length; i++) {
    assert.equal((week[i] - week[i - 1]) / 86400000, 1);
  }
});

test('overlapping calendar events are assigned separate lanes', () => {
  const result = Core.layoutOverlappingEvents([
    { id: 'a', time: '09:00', duration: 90 },
    { id: 'b', time: '09:30', duration: 60 },
    { id: 'c', time: '11:00', duration: 30 }
  ]);
  assert.equal(result.length, 3);
  assert.equal(result[0].laneCount, 2);
  assert.equal(result[1].laneCount, 2);
  assert.equal(result[2].laneCount, 1);
});

test('imported state preserves every task while enforcing NOW 3 / NEXT 5 limits', () => {
  const tasks = [
    ...Array.from({ length: 5 }, (_, i) => ({ id: `n${i}`, title: `NOW ${i}`, lane: 'now' })),
    ...Array.from({ length: 7 }, (_, i) => ({ id: `x${i}`, title: `NEXT ${i}`, lane: 'next' })),
    { id: 'd', title: 'Done', lane: 'done', done: true }
  ];
  const state = Core.normaliseState({ tasks }, { tasks: [], projects: [], domains: [], events: [], reviews: [], notes: [], teams: [] });
  assert.equal(state.tasks.length, tasks.length);
  assert.equal(state.tasks.filter(task => !task.done && task.lane === 'now').length, 3);
  assert.equal(state.tasks.filter(task => !task.done && task.lane === 'next').length, 5);
  assert.ok(state.tasks.some(task => task.id === 'd' && task.done && task.lane === 'done'));
});

test('invalid dates and task lanes are normalised safely', () => {
  assert.equal(Core.fromISO('2026-02-30'), null);
  assert.equal(Core.normaliseTask({ id: 'x', title: '  Task  ', lane: 'invalid' }).lane, 'inbox');
  assert.equal(Core.normaliseTask({ id: 'y', title: 'Done', lane: 'done' }).done, true);
});
