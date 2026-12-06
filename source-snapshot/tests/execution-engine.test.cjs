const test=require('node:test');
const assert=require('node:assert/strict');
const Core=require('../core.js');
const Execution=require('../execution-engine.js');

const tasks=[
  {id:'n1',title:'کار NOW یک',lane:'now',status:'todo',priority:'بالا',done:false,tags:['AI'],createdAt:'2026-11-20T10:00:00.000Z'},
  {id:'n2',title:'کار NOW دو',lane:'now',status:'in_progress',priority:'متوسط',done:false,tags:[],createdAt:'2026-11-20T11:00:00.000Z'},
  {id:'n3',title:'کار NOW سه',lane:'now',status:'blocked',priority:'پایین',done:false,tags:[],createdAt:'2026-11-20T12:00:00.000Z'},
  {id:'x1',title:'NEXT یک',lane:'next',status:'todo',priority:'متوسط',done:false,tags:[],createdAt:'2026-11-20T12:00:00.000Z'},
  {id:'in1',title:'ورودی',lane:'inbox',status:'todo',priority:'متوسط',done:false,tags:['Research'],createdAt:'2026-11-20T13:00:00.000Z'}
];

test('lanes are unbounded and reject only invalid destinations',()=>{
  // V6.1.6: capacity is gone. A lane is an ordered list, never a fixed bucket.
  assert.deepEqual(Execution.canMoveToLane(tasks,'now','n2'),{allowed:true,lane:'now',count:2,limit:null,reason:''});
  assert.equal(Execution.canMoveToLane(tasks,'now').allowed,true);
  assert.equal(Execution.canMoveToLane(tasks,'now').limit,null);
  const crowded=[...tasks,...Array.from({length:12},(_,index)=>({id:'next-'+index,lane:'next',done:false}))];
  assert.equal(Execution.canMoveToLane(crowded,'next').allowed,true);
  assert.equal(Execution.canMoveToLane(crowded,'next').count,13);
  assert.equal(Execution.canMoveToLane(tasks,'inbox').allowed,true);
  const invalid=Execution.canMoveToLane(tasks,'invalid');
  assert.equal(invalid.allowed,false);
  assert.equal(invalid.limit,null);
});

test('manual ordering sorts by rank and moves one step without leaving the lane',()=>{
  const make=()=>[
    {id:'a',title:'A',lane:'now',done:false,order:0},
    {id:'b',title:'B',lane:'now',done:false,order:1},
    {id:'c',title:'C',lane:'now',done:false,order:2},
    {id:'x',title:'X',lane:'next',done:false,order:0}
  ];
  assert.deepEqual(Execution.sortLaneTasks(make(),'now').map(task=>task.id),['a','b','c']);
  assert.equal(Execution.reorderWithinLane(make(),'b','up'),true);
  const moved=make();
  Execution.reorderWithinLane(moved,'c','up');
  assert.deepEqual(Execution.sortLaneTasks(moved,'now').map(task=>task.id),['a','c','b']);
  assert.deepEqual(moved.map(task=>task.lane),['now','now','now','next']);
  // Edges refuse instead of wrapping.
  assert.equal(Execution.reorderWithinLane(make(),'a','up'),false);
  assert.equal(Execution.reorderWithinLane(make(),'c','down'),false);
  assert.equal(Execution.reorderWithinLane(make(),'missing','up'),false);
  // Unranked records fall back to recency until the first manual move.
  const unranked=[
    {id:'old',lane:'next',done:false,createdAt:'2026-11-01T00:00:00.000Z'},
    {id:'new',lane:'next',done:false,createdAt:'2026-11-20T00:00:00.000Z'}
  ];
  assert.deepEqual(Execution.sortLaneTasks(unranked,'next').map(task=>task.id),['new','old']);
  assert.equal(Execution.reorderWithinLane(unranked,'old','up'),true);
  assert.deepEqual(Execution.sortLaneTasks(unranked,'next').map(task=>task.id),['old','new']);
});

test('tags normalize to unique, bounded Persian/Latin labels',()=>{
  const normalized=Execution.normalizeTags('AI، پژوهش, AI; سیستم\nسیستم');
  assert.deepEqual(normalized,['AI','پژوهش','سیستم']);
  const many=Execution.normalizeTags(Array.from({length:15},(_,i)=>'tag-'+i));
  assert.equal(many.length,12);
  assert.ok(many.every(tag=>tag.length<=40));
});

test('execution normalization preserves new status, recurrence, relationships and metadata',()=>{
  const normalized=Execution.normalizeTask({
    id:'task-1',title:'  کار  ',lane:'next',status:'blocked',priority:'بالا',due:'2026-11-27',
    time:'09:30',area:'ai',projectId:'p1',tags:'AI, NLP, AI',repeat:'weekly',repeatUntil:'2026-12-18'
  });
  assert.equal(normalized.title,'کار');
  assert.equal(normalized.status,'blocked');
  assert.equal(normalized.projectId,'p1');
  assert.equal(normalized.area,'ai');
  assert.deepEqual(normalized.tags,['AI','NLP']);
  assert.equal(normalized.repeat,'weekly');
  assert.equal(normalized.repeatUntil,'2026-12-18');
});

test('recurrence generates daily, weekly and month-clamped due dates without infinite loops',()=>{
  assert.equal(Execution.nextOccurrenceDate('2026-11-23','daily'),'2026-11-24');
  assert.equal(Execution.nextOccurrenceDate('2026-11-23','weekly'),'2026-11-30');
  assert.equal(Execution.nextOccurrenceDate('2026-01-31','monthly'),'2026-02-28');
  assert.equal(Execution.nextOccurrenceDate('2028-01-31','monthly'),'2028-02-29');
  assert.equal(Execution.nextOccurrenceDate('2026-11-23','none'),null);
  assert.equal(Execution.nextOccurrenceDate('bad','weekly'),null);
});

test('task diff identifies changed values and ignores unchanged fields',()=>{
  const before={id:'t1',title:'قدیمی',lane:'inbox',status:'todo',tags:['AI']};
  const after={...before,title:'جدید',lane:'next',tags:['AI','ML']};
  const changes=Execution.diffTask(before,after);
  assert.deepEqual(Object.keys(changes).sort(),['lane','tags','title']);
  assert.equal(changes.title.from,'قدیمی');
  assert.equal(changes.title.to,'جدید');
});

test('search, lane/status filters and deterministic sort operate across related entities',()=>{
  const projects=[{id:'p1',name:'سامانه تحلیل'}];
  const domains=[{id:'ai',name:'مهندسی هوش مصنوعی'}];
  const linked={...tasks[4],projectId:'p1',area:'ai',tags:['Research']};
  assert.equal(Execution.filterTasks([linked],{query:'تحلیل',projects,domains}).length,1);
  assert.equal(Execution.filterTasks([linked],{query:'هوش مصنوعی',projects,domains}).length,1);
  assert.equal(Execution.filterTasks(tasks,{lane:'now'}).length,3);
  assert.equal(Execution.filterTasks(tasks,{status:'blocked'}).length,1);
  assert.equal(Execution.filterTasks(tasks,{sort:'priority_desc'})[0].id,'n1');
  assert.equal(Execution.filterTasks(tasks,{sort:'created_asc'}).at(0).id,'n1');
});

test('phaseId is normalized and included in task diffs',()=>{const task=Execution.normalizeTask({id:'phase-task',title:'Linked',projectId:'p1',phaseId:'phase-1'});assert.equal(task.phaseId,'phase-1');assert.deepEqual(Execution.diffTask(task,{...task,phaseId:'phase-2'}).phaseId,{from:'phase-1',to:'phase-2'});});
