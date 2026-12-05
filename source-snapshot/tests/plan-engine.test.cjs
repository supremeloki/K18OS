const test = require('node:test');
const assert = require('node:assert/strict');
const Plans = require('../plan-engine.js');

const base = {
  id: 'plan-1',
  title: 'فاز ساختن',
  vision: 'یک سال تمرکز روی ساخت',
  status: 'active',
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  phases: []
};

const workspace = {
  tasks: [
    { id: 't1', title: 'کار یک', planId: 'plan-1', planPhaseId: 'ph1', done: true },
    { id: 't2', title: 'کار دو', planId: 'plan-1', planPhaseId: 'ph1', done: false },
    { id: 't3', title: 'بی‌برچسب', done: false }
  ],
  projects: [{ id: 'p1', name: 'پروژه', planId: 'plan-1', planPhaseId: 'ph1' }],
  domains: [],
  events: [],
  notes: [],
  timeBlocks: []
};

test('a plan normalises to a stable, ordered shape', () => {
  const plan = Plans.normalizePlan({
    id: 'p',
    title: '  عنوان  ',
    status: 'weird',
    phases: [
      { id: 'b', title: 'دوم', order: 5 },
      { id: 'a', title: 'اول', order: 1 }
    ]
  });
  assert.equal(plan.title, 'عنوان');
  assert.equal(plan.status, 'active');
  assert.deepEqual(plan.phases.map(phase => phase.id), ['a', 'b']);
  assert.deepEqual(plan.phases.map(phase => phase.order), [0, 1]);
});

test('validation requires a title and rejects reversed dates', () => {
  assert.equal(Plans.validatePlan({ id: 'p', title: '' }).valid, false);
  assert.equal(Plans.validatePlan({ ...base, endDate: '2025-12-31' }).valid, false);
  assert.equal(Plans.validatePlan({ ...base, startDate: 'not-a-date' }).valid, false);
  assert.equal(Plans.validatePlan(base).valid, true);
});

test('duplicate phase identifiers and empty phase titles are rejected', () => {
  const duplicate = Plans.validatePlan({ ...base, phases: [{ id: 'x', title: 'A' }, { id: 'x', title: 'B' }] });
  assert.equal(duplicate.valid, false);
  assert.ok(duplicate.errors.some(error => error.includes('تکراری')));
  assert.throws(() => Plans.addPhase(base, { title: '  ' }), /عنوان فاز/);
});

test('phases are added, reordered and removed without touching other phases', () => {
  const withPhase = Plans.addPhase(base, { id: 'ph1', title: 'تثبیت درآمد' });
  assert.equal(withPhase.phases.length, 1);
  assert.equal(withPhase.phases[0].status, 'planned');
  const active = Plans.setPhaseStatus(withPhase, 'ph1', 'active');
  assert.equal(active.phases[0].status, 'active');
  assert.throws(() => Plans.setPhaseStatus(withPhase, 'ph1', 'nope'), /نامعتبر/);
  const removed = Plans.removePhase(active, 'ph1');
  assert.equal(removed.phases.length, 0);
});

test('a phase moves up and down and every order field follows', () => {
  const two = Plans.addPhase(Plans.addPhase(base, { id: 'a', title: 'اول' }), { id: 'b', title: 'دوم' });
  const moved = Plans.movePhase(two, 'b', 'up');
  assert.deepEqual(moved.phases.map(phase => phase.id), ['b', 'a']);
  assert.deepEqual(moved.phases.map(phase => phase.order), [0, 1]);
  const back = Plans.movePhase(moved, 'b', 'down');
  assert.deepEqual(back.phases.map(phase => phase.id), ['a', 'b']);
  // Moving past either edge is a no-op, not an error, so a double tap is safe.
  assert.deepEqual(Plans.movePhase(back, 'a', 'up').phases.map(phase => phase.id), ['a', 'b']);
  assert.deepEqual(Plans.movePhase(back, 'b', 'down').phases.map(phase => phase.id), ['a', 'b']);
  assert.throws(() => Plans.movePhase(back, 'a', 'sideways'), /نامعتبر/);
  assert.throws(() => Plans.movePhase(back, 'missing', 'up'), /پیدا نشد/);
});

test('linked work keeps its own identity and only carries the label', () => {
  const linked = Plans.linkedItems(workspace, 'plan-1');
  assert.deepEqual(linked.tasks.map(task => task.id), ['t1', 't2']);
  assert.deepEqual(linked.projects.map(project => project.id), ['p1']);
  assert.equal(linked.notes.length, 0);
});

test('progress is task-based, then phase-based, then deliverable-based, else unknown', () => {
  const plan = { ...base, phases: [{ id: 'ph1', title: 'A', status: 'done' }, { id: 'ph2', title: 'B' }] };
  const byTasks = Plans.planProgress(workspace, plan);
  assert.equal(byTasks.basis, 'tasks');
  assert.equal(byTasks.value, 50);
  assert.equal(Plans.planProgress({ ...workspace, tasks: [] }, plan).value, 50);
  const deliverables = {
    ...workspace,
    tasks: [],
    projects: [{ id: 'p1', planId: 'plan-1', phases: [{ deliverables: [{ status: 'done' }, { status: 'todo' }] }] }]
  };
  assert.equal(Plans.planProgress(deliverables, { ...base, phases: [] }).value, 50);
  assert.equal(Plans.planProgress({ tasks: [] }, { ...base, phases: [] }).value, null);
});

test('phase item counts and current phase follow the explicit status', () => {
  const plan = { ...base, phases: [{ id: 'ph1', title: 'A', status: 'planned' }, { id: 'ph2', title: 'B', status: 'active' }] };
  const counts = Plans.phaseItemCounts(workspace, plan);
  assert.equal(counts.get('ph1'), 3);
  assert.equal(Plans.currentPhase(plan).id, 'ph2');
  assert.equal(Plans.currentPhase({ ...base, phases: [] }), null);
  assert.equal(Plans.activePlan([{ ...base, status: 'paused' }, { ...base, id: 'p2' }]).id, 'p2');
});
