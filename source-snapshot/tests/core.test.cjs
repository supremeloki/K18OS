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

test('imported state preserves every task and never demotes it between lanes', () => {
  const tasks = [
    ...Array.from({ length: 5 }, (_, i) => ({ id: `n${i}`, title: `NOW ${i}`, lane: 'now' })),
    ...Array.from({ length: 7 }, (_, i) => ({ id: `x${i}`, title: `NEXT ${i}`, lane: 'next' })),
    ...Array.from({ length: 4 }, (_, i) => ({ id: `s${i}`, title: `SOMEDAY ${i}`, lane: 'someday' })),
    { id: 'd', title: 'Done', lane: 'done', done: true }
  ];
  const state = Core.normaliseState({ tasks }, { tasks: [], projects: [], domains: [], events: [], reviews: [], notes: [], teams: [] });
  // V6.1.6 removed the NOW/NEXT capacity ceiling: import is lossless and a lane
  // never silently overflows into another one.
  assert.equal(state.tasks.length, tasks.length);
  assert.equal(state.tasks.filter(task => !task.done && task.lane === 'now').length, 5);
  assert.equal(state.tasks.filter(task => !task.done && task.lane === 'next').length, 7);
  assert.equal(state.tasks.filter(task => !task.done && task.lane === 'someday').length, 4);
  assert.ok(state.tasks.some(task => task.id === 'd' && task.done && task.lane === 'done'));
});

test('manual rank survives normalisation and stays optional', () => {
  const ranked = Core.normaliseTask({ id: 'r1', title: 'Ranked', lane: 'now', order: 4 });
  assert.equal(ranked.order, 4);
  const unranked = Core.normaliseTask({ id: 'r2', title: 'Unranked', lane: 'now' });
  assert.equal(unranked.order, null);
  const negative = Core.normaliseTask({ id: 'r3', title: 'Negative', lane: 'now', order: -2 });
  assert.equal(negative.order, null);
});

test('invalid dates and task lanes are normalised safely', () => {
  assert.equal(Core.fromISO('2026-02-30'), null);
  assert.equal(Core.normaliseTask({ id: 'x', title: '  Task  ', lane: 'invalid' }).lane, 'inbox');
  assert.equal(Core.normaliseTask({ id: 'y', title: 'Done', lane: 'done' }).done, true);
});


test('weekly recurring events occur on exact seven-day intervals and respect their end date', () => {
  const event = Core.normaliseEvent({
    id: 'weekly-1', title: 'Study', date: '2026-11-07', time: '09:00',
    duration: 90, repeat: 'weekly', repeatUntil: '2026-11-28'
  }, [{id:'personal'}]);
  assert.equal(event.repeat, 'weekly');
  assert.equal(Core.eventOccursOn(event, '2026-11-07'), true);
  assert.equal(Core.eventOccursOn(event, '2026-11-14'), true);
  assert.equal(Core.eventOccursOn(event, '2026-11-21'), true);
  assert.equal(Core.eventOccursOn(event, '2026-11-28'), true);
  assert.equal(Core.eventOccursOn(event, '2026-11-15'), false);
  assert.equal(Core.eventOccursOn(event, '2026-12-05'), false);
});

test('event normalisation rejects invalid recurrence end dates and non-weekly repeats', () => {
  const team = [{id:'personal'}];
  const invalidEnd = Core.normaliseEvent({id:'a',title:'A',date:'2026-11-07',repeat:'weekly',repeatUntil:'2026-02-30'},team);
  assert.equal(invalidEnd.repeat,'none');
  assert.equal(invalidEnd.repeatUntil,'');
  const noRepeat = Core.normaliseEvent({id:'b',title:'B',date:'2026-11-07',repeat:'daily',repeatUntil:'2026-11-30'},team);
  assert.equal(noRepeat.repeat,'none');
  assert.equal(noRepeat.repeatUntil,'');
  assert.equal(Core.eventOccursOn({date:'bad',repeat:'weekly'},'2026-11-14'),false);
});

test('task normalisation preserves execution metadata and sanitizes tags, dates and recurrence',()=>{
  const task=Core.normaliseTask({
    id:'task-meta',title:'  اجرای فاز ۶  ',lane:'next',done:false,status:'in_progress',
    priority:'بالا',due:'2026-11-25',time:'18:30',area:'ai',projectId:'p1',
    tags:['AI','سیستم','AI',' '.repeat(3),'x'.repeat(55)],
    repeat:'weekly',repeatUntil:'2026-12-09'
  });
  assert.equal(task.title,'اجرای فاز ۶');
  assert.equal(task.status,'in_progress');
  assert.equal(task.priority,'بالا');
  assert.deepEqual(task.tags,['AI','سیستم','x'.repeat(40)]);
  assert.equal(task.projectId,'p1');
  assert.equal(task.repeat,'weekly');
  assert.equal(task.repeatUntil,'2026-12-09');
  const invalid=Core.normaliseTask({id:'bad-meta',title:'Bad',due:'2026-02-30',time:'29:99',repeat:'monthly',repeatUntil:'2025-01-01'});
  assert.equal(invalid.due,'');
  assert.equal(invalid.time,'');
  assert.equal(invalid.repeat,'monthly');
  assert.equal(invalid.repeatUntil,'');
  assert.equal(invalid.status,'todo');
});


test('normalised events retain explicit IANA timezone and DST fold policy',()=>{const event=Core.normaliseEvent({id:'tz',title:'Timezone event',date:'2026-11-01',time:'01:30',duration:60,timeZone:'America/New_York',dstDisambiguation:'later'},[{id:'personal'}]);assert.equal(event.timeZone,'America/New_York');assert.equal(event.dstDisambiguation,'later');const invalid=Core.normaliseEvent({id:'bad-tz',title:'Fallback',date:'2026-11-01',time:'09:00',timeZone:'Mars/Olympus'},[{id:'personal'}]);assert.equal(Core.validTimeZone(invalid.timeZone),true);});

test('legacy workspace normalization preserves TimeBlock records and defaults missing collection to empty',()=>{const defaults={schemaVersion:7,tasks:[],projects:[],domains:[],events:[],timeBlocks:[],reviews:[],notes:[],taskHistory:[],teams:[{id:'personal'}]};const block={id:'tb1',title:'Study',startAt:'2026-11-23T09:00:00Z',endAt:'2026-11-23T10:00:00Z',timeZone:'UTC'};assert.deepEqual(Core.normaliseState({timeBlocks:[block]},defaults).timeBlocks,[block]);assert.deepEqual(Core.normaliseState({},defaults).timeBlocks,[]);});

test('workspace normalization preserves DomainEntry history and defaults the additive collection',()=>{
  const defaults={schemaVersion:9,tasks:[],projects:[],domains:[],domainEntries:[],events:[],timeBlocks:[],reviews:[],notes:[],taskHistory:[],teams:[{id:'personal'}]};
  const entry={id:'de1',domainId:'career',recordedAt:'2026-11-23',valueType:'text',value:'واقعیت ثبت‌شده'};
  assert.deepEqual(Core.normaliseState({domainEntries:[entry]},defaults).domainEntries,[entry]);
  assert.deepEqual(Core.normaliseState({},defaults).domainEntries,[]);
});
