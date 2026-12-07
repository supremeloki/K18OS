const test=require('node:test');
const assert=require('node:assert/strict');
const Core=require('../core.js');
global.K18Core=Core;
const Data=require('../data-layer.js');

function defaults(){return {schemaVersion:9,tasks:[],projects:[],domains:[],domainEntries:[],events:[],timeBlocks:[],reviews:[],notes:[],teams:[{id:'personal',name:'شخصی'}],taskHistory:[],plans:[],exam:{subjects:[],studyLogs:[]}};}
function validWorkspace(){return {
  ...defaults(),
  tasks:[
    {id:'t-now',title:'کار جاری',lane:'now',done:false,status:'todo',priority:'متوسط',tags:[],repeat:'none',repeatUntil:'',projectId:'',area:''},
    {id:'t-done',title:'کار انجام‌شده',lane:'done',done:true,status:'done',priority:'متوسط',tags:[],repeat:'none',repeatUntil:'',projectId:'',area:'',completedAt:'2026-11-23'},
    {id:'t-inbox',title:'ورودی',lane:'inbox',done:false,status:'todo',priority:'متوسط',tags:[],repeat:'none',repeatUntil:'',projectId:'',area:''},
    {id:'t-next',title:'کار بعدی',lane:'next',done:false,status:'todo',priority:'متوسط',tags:[],repeat:'none',repeatUntil:'',projectId:'',area:'',due:'2026-11-24'}
  ],
  projects:[{id:'p-active',name:'پروژه فعال',status:'active'},{id:'p-paused',name:'پروژه متوقف',status:'paused'}],
  domains:[{id:'career',name:'مسیر حرفه‌ای',status:'در جریان',priority:'بالا'}],
  events:[{id:'e1',title:'رویداد',date:'2026-11-24',time:'10:00',duration:60,repeat:'none',teamId:'personal'}],
  notes:[{id:'n1',title:'یادداشت'}],reviews:[{id:'r1',title:'مرور'}]
};}

test('the twelve domain definitions match the legacy taxonomy and Hub group mapping',()=>{
  assert.equal(Data.DOMAIN_REGISTRY.length,12);
  assert.equal(new Set(Data.DOMAIN_REGISTRY.map(x=>x.id)).size,12);
  const groups=Object.fromEntries(Data.DOMAIN_REGISTRY.map(x=>[x.id,x.group]));
  assert.deepEqual(groups,{career:'career',ai:'technology',products:'career',education:'education',legal:'legal',health:'health',finance:'finance',relationships:'relationships',personal:'life',network:'relationships',learning:'skills',operations:'life'});
  for(const domain of Data.DOMAIN_REGISTRY){assert.ok(domain.desc);assert.ok(domain.scope);assert.ok(domain.inputs.length);assert.ok(domain.outputs.length);}
  assert.deepEqual(Data.normalizeWorkspace({},defaults()).domains,[]);
});

test('v4 migration is additive, idempotent and preserves user records',()=>{
  const raw={schemaVersion:4,tasks:[{id:'t1',title:'کار قدیمی',lane:'next'}],projects:[{id:'p1',name:'پروژه'}],domains:[{id:'career',name:'حوزه شخصی',notes:'داده کاربر'}],events:[],reviews:[],notes:[]};
  const next=Data.normalizeWorkspace(raw,defaults());
  assert.equal(next.schemaVersion,9);assert.equal(next.tasks[0].id,'t1');assert.equal(next.projects[0].id,'p1');
  assert.equal(next.projects[0].status,'idea');assert.equal(next.domains[0].notes,'داده کاربر');
  assert.equal(Data.normalizeWorkspace(next,defaults()).domains.length,1);
});

test('project phases are normalized with explicit status, order and dependency arrays',()=>{
  const raw={...defaults(),projects:[{id:'p1',name:'پروژه',status:'active',phases:[{id:'ph1',title:'فاز اول'}]}]};
  const normalized=Data.normalizeWorkspace(raw,defaults());
  assert.deepEqual(normalized.projects[0].phases[0],{id:'ph1',title:'فاز اول',status:'planned',order:0,dependencies:[],deliverables:[],startDate:'',endDate:'',blocker:'',risk:'',decision:'',scopeChange:''});
});

test('future workspace and settings schema versions are rejected',()=>{
  assert.throws(()=>Data.normalizeWorkspace({schemaVersion:99},defaults()),/newer/);
  assert.equal(Data.validateWorkspace({schemaVersion:99}).valid,false);
  assert.throws(()=>Data.normalizeSettings({schemaVersion:99}),/newer/);
});

test('strict schema rejects malformed task, project, phase, event and domain records',()=>{
  const bad=validWorkspace();
  bad.tasks[0].lane='urgent';
  bad.projects[0].status='finished';
  bad.projects[1].phases=[{id:'ph1',title:'فاز',status:'unknown',order:0}];
  bad.events[0].time='29:99';
  bad.domains[0].name='';
  const result=Data.validateWorkspace(bad);
  assert.equal(result.valid,false);
  assert.ok(result.errors.some(x=>x.includes('invalid lane')));
  assert.ok(result.errors.some(x=>x.includes('invalid status')));
  assert.ok(result.errors.some(x=>x.includes('phase status')));
  assert.ok(result.errors.some(x=>x.includes('HH:mm')));
  assert.ok(result.errors.some(x=>x.includes('requires a name')));
});

test('home metrics are pure, data-derived and preserve the existing UI formulas',()=>{
  const metrics=Data.calculateHomeMetrics(validWorkspace(),'2026-11-23');
  assert.equal(metrics.nowTasks.length,1);
  assert.equal(metrics.inboxTasks.length,1);
  assert.equal(metrics.doneToday,1);
  assert.equal(metrics.focusPercent,50);
  assert.equal(metrics.activeProjects.length,1);
  assert.equal(metrics.trackedDomains.length,1);
  assert.equal(metrics.notesReviewsCount,2);
  assert.equal(metrics.taskDistribution.find(x=>x.id==='next').value,1);
  assert.equal(metrics.projectDistribution.find(x=>x.id==='paused').value,1);
  assert.equal(metrics.upcoming.length,2);
  assert.equal(metrics.health.totalEvents,1);
  assert.equal(Data.calculateHomeMetrics(defaults(),'2026-11-23').focusPercent,null);
});

test('home metrics group every task by life-domain category',()=>{
  const workspace=validWorkspace();
  workspace.tasks[0].area='career';
  workspace.tasks[3].area='career';
  // A task filed under a domain that no longer exists must fall into the unassigned
  // bucket instead of inventing a slice with no list behind it.
  workspace.tasks[1].area='domain-that-was-deleted';
  const distribution=Data.calculateHomeMetrics(workspace,'2026-11-23').taskCategoryDistribution;
  assert.deepEqual(distribution.map(item=>[item.id,item.value]),[['career',2],['',2]]);
  assert.equal(distribution[0].label,'مسیر حرفه‌ای');
  assert.equal(distribution.reduce((sum,item)=>sum+item.value,0),4,'every task is counted exactly once');
});

test('settings schema normalizes legacy preferences and validates fields',()=>{
  const settings=Data.normalizeSettings({theme:'lime',enabled:false,dailyCheckinTime:'19:45',quietHours:{enabled:true,start:'22:00',end:'07:00'},channels:{inApp:false}});
  assert.equal(settings.schemaVersion,1);
  assert.equal(settings.theme,'lime');
  assert.equal(settings.notifications.enabled,false);
  assert.equal(settings.notifications.dailyCheckinTime,'19:45');
  assert.equal(settings.notifications.channels.inApp,false);
  assert.equal(Data.validateSettings(settings).valid,true);
  assert.equal(Data.validateSettings({schemaVersion:1,theme:'neon'}).valid,false);
  assert.equal(Data.validateSettings({schemaVersion:1,notifications:{dailyCheckinTime:'99:99'}}).valid,false);
});

test('settings store reads, writes and clears a versioned settings document',()=>{
  const map=new Map();
  const storage={getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
  const store=Data.createSettingsStore(storage);
  assert.equal(store.read().schemaVersion,1);
  const next=store.write({theme:'midnight',notifications:{enabled:false}});
  assert.equal(next.theme,'midnight');
  assert.equal(JSON.parse(store.readRaw()).schemaVersion,1);
  assert.equal(store.read().notifications.enabled,false);
  store.clear();assert.equal(store.readRaw(),null);
});

test('backup envelope round trips and duplicate identifiers are rejected',()=>{
  const parsed=Data.parseBackup(JSON.stringify(Data.createBackup(validWorkspace(),'2026-11-23T00:00:00.000Z')));
  assert.equal(parsed.schemaVersion,9);assert.equal(parsed.tasks.length,4);
  const invalid={...validWorkspace(),tasks:[{id:'same',title:'a',lane:'now',done:false},{id:'same',title:'b',lane:'next',done:false}]};
  assert.equal(Data.validateWorkspace(invalid).valid,false);
  assert.throws(()=>Data.parseBackup(JSON.stringify({app:'K18OS',data:invalid})),/duplicate id/);
});

test('backup import rejects malformed JSON, wrong app and missing collections',()=>{
  assert.throws(()=>Data.parseBackup('{'),/valid JSON/);
  assert.throws(()=>Data.parseBackup(JSON.stringify({app:'OtherOS',data:validWorkspace()})),/another application/);
  assert.throws(()=>Data.parseBackup(JSON.stringify({tasks:[],projects:[]})),/domains is required/);
});

test('future schema versions in the backup envelope are rejected even if data payload is older',()=>{
  assert.throws(()=>Data.parseBackup(JSON.stringify({app:'K18OS',schemaVersion:99,data:validWorkspace()})),/newer/);
});

test('local store writes schema version, validates and preserves data across a new adapter instance',()=>{
  const map=new Map();
  const storage={getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
  const first=Data.createLocalStore(storage,'k18os.test');
  first.write(validWorkspace());
  const second=Data.createLocalStore(storage,'k18os.test');
  assert.equal(JSON.parse(second.readRaw()).schemaVersion,9);
  assert.equal(JSON.parse(second.readRaw()).tasks.length,4);
  assert.throws(()=>first.write({...validWorkspace(),tasks:[{id:'bad',title:'bad',lane:'urgent',done:false}]}),/invalid workspace/);
  second.clear();assert.equal(second.readRaw(),null);
});

test('local storage quota failure leaves the previous persisted workspace untouched',()=>{
  const map=new Map();
  const initial=validWorkspace();
  const key='k18os.quota-test';
  map.set(key,JSON.stringify(initial));
  const storage={
    getItem:k=>map.has(k)?map.get(k):null,
    setItem:(k,v)=>{throw new Error('QuotaExceededError');},
    removeItem:k=>map.delete(k)
  };
  const store=Data.createLocalStore(storage,key);
  const before=store.readRaw();
  assert.throws(()=>store.write({...initial,tasks:[...initial.tasks,{id:'t-new',title:'جدید',lane:'next',done:false,status:'todo',priority:'متوسط',tags:[],repeat:'none',repeatUntil:'',projectId:'',area:''}]}),/QuotaExceededError/);
  assert.equal(store.readRaw(),before,'failed setItem must not replace the previous serialized workspace');
});

test('legacy v0 state remains readable and is stamped with current schema',()=>{
  const next=Data.normalizeWorkspace({tasks:[],projects:[],domains:[],events:[],reviews:[],notes:[]},defaults());
  assert.equal(next.schemaVersion,9);
});

test('backup preserves versioned local settings and notification records',()=>{
  const workspace={...validWorkspace(),__k18osLocalData:{'k18os.settings.v1':JSON.stringify(Data.normalizeSettings({theme:'lime'})),'k18os.notifications.v1':'[]'}};
  const parsed=Data.parseBackup(JSON.stringify(Data.createBackup(workspace)));
  assert.equal(JSON.parse(parsed.__k18osLocalData['k18os.settings.v1']).theme,'lime');
  assert.equal(parsed.__k18osLocalData['k18os.notifications.v1'],'[]');
});
test('workspace validator rejects malformed local preference snapshots',()=>{
  const result=Data.validateWorkspace({...validWorkspace(),__k18osLocalData:{'k18os-theme':false}});
  assert.equal(result.valid,false);
  assert.ok(result.errors.some(x=>x.includes('__k18osLocalData.k18os-theme')));
});

test('schema v8 preserves durable task history and migrates older workspaces without inventing past events',()=>{
  const legacy={schemaVersion:5,tasks:[{id:'legacy-1',title:'کار قدیمی',lane:'next',done:false,createdAt:'2026-11-20T10:00:00.000Z'}],projects:[],domains:[],events:[],reviews:[],notes:[]};
  const migrated=Data.normalizeWorkspace(legacy,defaults());
  assert.equal(migrated.schemaVersion,9);
  assert.deepEqual(migrated.taskHistory,[]);
  assert.equal(migrated.tasks[0].status,'todo');
  assert.deepEqual(migrated.tasks[0].tags,[]);
  assert.equal(migrated.tasks[0].repeat,'none');
  assert.equal(migrated.tasks[0].projectId,'');
  assert.equal(migrated.tasks[0].createdAt,'2026-11-20T10:00:00.000Z');
});

test('strict schema validates execution fields and task history records',()=>{
  const workspace=validWorkspace();
  workspace.taskHistory=[{id:'h1',taskId:'t-now',title:'کار جاری',action:'created',date:'2026-11-20',at:'2026-11-20T10:00:00.000Z',changes:{lane:{from:'',to:'now'}}}];
  assert.equal(Data.validateWorkspace(workspace).valid,true);
  const invalid={...workspace,tasks:[{...workspace.tasks[0],status:'unknown',repeat:'yearly',tags:'bad'}],taskHistory:[{id:'h2',taskId:'',title:'',action:'unknown',date:'bad',at:'bad',changes:[]}]};
  const result=Data.validateWorkspace(invalid);
  assert.equal(result.valid,false);
  assert.ok(result.errors.some(error=>error.includes('invalid status')));
  assert.ok(result.errors.some(error=>error.includes('invalid recurrence')));
  assert.ok(result.errors.some(error=>error.includes('tags must be an array')));
  assert.ok(result.errors.some(error=>error.includes('taskHistory')));
});

test('period metrics use real completion history, legacy fallback, overdue tasks and explicit milestones',()=>{
  const workspace=validWorkspace();
  workspace.tasks.push({id:'late',title:'موعد گذشته',lane:'inbox',done:false,status:'todo',priority:'بالا',tags:[],repeat:'none',repeatUntil:'',projectId:'',area:'',due:'2026-11-20',createdAt:'2026-11-18T09:00:00.000Z'});
  workspace.taskHistory=[
    {id:'h-created',taskId:'new-task',title:'کار جدید',action:'created',date:'2026-11-20',at:'2026-11-20T10:00:00.000Z',changes:{}},
    {id:'h-completed',taskId:'new-task',title:'کار جدید',action:'completed',date:'2026-11-22',at:'2026-11-22T11:00:00.000Z',changes:{}}
  ];
  workspace.projects.push({id:'p-milestones',name:'پروژه مراحل‌دار',status:'active',phases:[
    {id:'ph1',title:'مرحله اول',status:'done',order:0,dependencies:[],deliverables:[]},
    {id:'ph2',title:'مرحله دوم',status:'active',order:1,dependencies:['ph1'],deliverables:[]}
  ]});
  const metrics=Data.calculateHomeMetrics(workspace,'2026-11-23',{start:'2026-11-17',end:'2026-11-23'});
  assert.equal(metrics.period.createdCount,2);
  assert.equal(metrics.period.completedCount,2);
  assert.equal(metrics.period.completionTrend.length,7);
  assert.equal(metrics.period.completionTrend.find(day=>day.date==='2026-11-22').value,1);
  assert.equal(metrics.overdueTaskCount,1);
  assert.equal(metrics.milestones.total,2);
  assert.equal(metrics.milestones.completed,1);
  assert.equal(metrics.milestones.progress,50);
  assert.equal(metrics.timeAllocation,null);
});

test('period completion does not double count a legacy completedAt when matching history exists',()=>{
  const workspace=validWorkspace();
  workspace.taskHistory=[{id:'h-done',taskId:'t-done',title:'کار انجام‌شده',action:'completed',date:'2026-11-23',at:'2026-11-23T10:00:00.000Z',changes:{}}];
  const metrics=Data.calculateHomeMetrics(workspace,'2026-11-23',{start:'2026-11-23',end:'2026-11-23'});
  assert.equal(metrics.doneToday,1);
  assert.equal(metrics.period.completedCount,1);
});

test('workspace rejects task phase links that do not belong to the linked project',()=>{const w=validWorkspace();w.projects=[{id:'p1',name:'P',status:'active',phases:[{id:'phase-1',title:'One',status:'planned',order:0,dependencies:[],deliverables:[]}]}];w.tasks=[{id:'t1',title:'Task',lane:'inbox',done:false,status:'todo',priority:'متوسط',tags:[],repeat:'none',repeatUntil:'',projectId:'p1',phaseId:'missing',area:''}];assert.equal(Data.validateWorkspace(w).valid,false);});
test('workspace validates phase dependency cycles and invalid timelines',()=>{const w=validWorkspace();w.projects=[{id:'p1',name:'P',status:'active',phases:[{id:'a',title:'A',status:'planned',order:0,dependencies:['b'],deliverables:[]},{id:'b',title:'B',status:'planned',order:1,dependencies:['a'],deliverables:[]}]}];assert.equal(Data.validateWorkspace(w).valid,false);});

test('schema v8 migrates schema-v6 workspaces with empty TimeBlock and DomainEntry collections and preserves user records',()=>{const legacy={schemaVersion:6,tasks:[{id:'t1',title:'Old task',lane:'next',done:false}],projects:[{id:'p1',name:'Old project'}],domains:[],events:[],reviews:[],notes:[],teams:[],taskHistory:[]};const migrated=Data.normalizeWorkspace(legacy,defaults());assert.equal(migrated.schemaVersion,9);assert.deepEqual(migrated.timeBlocks,[]);assert.deepEqual(migrated.domainEntries,[]);assert.equal(migrated.tasks[0].id,'t1');assert.equal(migrated.projects[0].id,'p1');});

test('schema v8 validates TimeBlock interval, timezone, actual-minute provenance and task/project references',()=>{const workspace={...validWorkspace(),schemaVersion:9,timeBlocks:[{id:'tb1',title:'Deep work',startAt:'2026-11-23T09:00:00.000Z',endAt:'2026-11-23T10:00:00.000Z',timeZone:'UTC',category:'work',taskId:'t-now',projectId:'p-active',actualMinutesRecorded:true,actualMinutes:45,notes:'',createdAt:'2026-11-23T10:00:00.000Z',updatedAt:'2026-11-23T10:00:00.000Z'}]};assert.equal(Data.validateWorkspace(workspace).valid,true);workspace.timeBlocks[0].taskId='missing';assert.equal(Data.validateWorkspace(workspace).valid,false);workspace.timeBlocks[0].taskId='t-now';workspace.timeBlocks[0].projectId='missing';assert.equal(Data.validateWorkspace(workspace).valid,false);workspace.timeBlocks[0].projectId='p-active';workspace.timeBlocks[0].endAt='2026-11-23T08:00:00.000Z';assert.equal(Data.validateWorkspace(workspace).valid,false);});

test('domain reviews reject orphan references and duplicate period/date records',()=>{const base=validWorkspace();base.reviews=[{id:'dr1',domainId:'career',period:'weekly',date:'2026-11-23',wins:'واقعیت ثبت‌شده',createdAt:'2026-11-23T10:00:00.000Z'}];assert.equal(Data.validateWorkspace(base).valid,true);base.reviews.push({id:'dr2',domainId:'career',period:'weekly',date:'2026-11-23',decision:'تصمیم',createdAt:'2026-11-23T11:00:00.000Z'});assert.equal(Data.validateWorkspace(base).valid,false);base.reviews.pop();base.reviews[0].domainId='unknown';assert.equal(Data.validateWorkspace(base).valid,false);});

test('schema v8 rejects missing collection arrays instead of silently normalizing them',()=>{const raw=validWorkspace();delete raw.reviews;assert.throws(()=>Data.normalizeWorkspace(raw,defaults()),/reviews/);});
test('schema v7 upgrades additively to v8 with an empty DomainEntry collection',()=>{
  const legacy={...defaults(),schemaVersion:7,domains:[{id:'career',name:'مسیر حرفه‌ای'}]};
  delete legacy.domainEntries;
  const migrated=Data.normalizeWorkspace(legacy,defaults());
  assert.equal(migrated.schemaVersion,9);
  assert.deepEqual(migrated.domainEntries,[]);
  assert.equal(migrated.domains[0]?.id,'career');
});

test('DomainEntry validation enforces domain references, typed values, units and timestamps',()=>{
  const entry={id:'de1',domainId:'career',recordedAt:'2026-11-23',sourceType:'objective_metric',valueType:'number',value:'87.2',unit:'kg',note:'اندازه‌گیری ثبت‌شده',evidenceUri:'',createdAt:'2026-11-23T10:00:00Z'};
  const valid={...defaults(),domains:[{id:'career',name:'مسیر حرفه‌ای'}],domainEntries:[entry]};
  assert.equal(Data.validateWorkspace(valid).valid,true);
  const orphan={...defaults(),domainEntries:[entry]};
  assert.ok(Data.validateWorkspace(orphan).errors.some(error=>error.includes('domainEntries[0].domainId')));
  const missingUnit={...valid,domainEntries:[{...entry,unit:''}]};
  assert.ok(Data.validateWorkspace(missingUnit).errors.some(error=>error.includes('.unit is required')));
  const invalidDate={...valid,domainEntries:[{...entry,recordedAt:'2026-02-30'}]};
  assert.ok(Data.validateWorkspace(invalidDate).errors.some(error=>error.includes('.recordedAt')));
  const invalidType={...valid,domainEntries:[{...entry,valueType:'score'}]};
  assert.ok(Data.validateWorkspace(invalidType).errors.some(error=>error.includes('.valueType is invalid')));
  const numericSelfAssessment={...valid,domainEntries:[{...entry,sourceType:'self_assessment'}]};
  assert.ok(Data.validateWorkspace(numericSelfAssessment).errors.some(error=>error.includes('must remain text')));
  const unsupportedObjective={...valid,domainEntries:[{...entry,note:'',evidenceUri:''}]};
  assert.ok(Data.validateWorkspace(unsupportedObjective).errors.some(error=>error.includes('objective metrics require a note or evidence URL')));
  const qualitative={...valid,domainEntries:[{...entry,sourceType:'self_assessment',valueType:'text',value:'احساس رضایت'}]};
  assert.equal(Data.validateWorkspace(qualitative).valid,true);
});


test('domain review references require an explicitly created domain record',()=>{
  const review={id:'dr1',domainId:'career',period:'weekly',date:'2026-11-23',createdAt:'2026-11-23T10:00:00Z',wins:'خروجی واقعی'};
  const linked={...defaults(),domains:[{id:'custom-career',taxonomyId:'career',name:'مسیر حرفه‌ای'}],reviews:[review]};
  assert.equal(Data.validateWorkspace(linked).valid,true);
  const orphan={...defaults(),reviews:[review]};
  assert.ok(Data.validateWorkspace(orphan).errors.some(error=>error.includes('unknown domain')));
});
test('domain review validation rejects duplicate period/date keys and invalid taxonomy IDs',()=>{
  const review={id:'dr1',domainId:'career',period:'weekly',date:'2026-11-23',createdAt:'2026-11-23T10:00:00Z',wins:'خروجی واقعی'};
  const duplicate={...defaults(),domains:[{id:'career',name:'مسیر حرفه‌ای'}],reviews:[review,{...review,id:'dr2'}]};
  assert.ok(Data.validateWorkspace(duplicate).errors.some(error=>error.includes('duplicate domain review')));
  const invalidTaxonomy={...defaults(),domains:[{id:'custom-1',taxonomyId:'not-in-registry',name:'حوزه سفارشی'}]};
  assert.ok(Data.validateWorkspace(invalidTaxonomy).errors.some(error=>error.includes('unknown canonical domain')));
});

test('workspace rejects multiple user records mapped to the same canonical taxonomy ID',()=>{
  const workspace={...defaults(),domains:[
    {id:'career-one',taxonomyId:'career',name:'مسیر حرفه‌ای اول'},
    {id:'career-two',taxonomyId:'career',name:'مسیر حرفه‌ای دوم'}
  ]};
  assert.ok(Data.validateWorkspace(workspace).errors.some(error=>error.includes('duplicates canonical taxonomy ID')));
});

test('multi-device workspace merge preserves task history from both devices and resolves duplicate IDs by newer snapshot',()=>{
  const local={...validWorkspace(),updatedAt:'2026-11-24T12:00:00.000Z',taskHistory:[
    {id:'h-local',taskId:'t-now',title:'محلی',action:'created',date:'2026-11-24',at:'2026-11-24T10:00:00.000Z',changes:{}},
    {id:'h-shared',taskId:'t-now',title:'نسخه جدید',action:'updated',date:'2026-11-24',at:'2026-11-24T11:00:00.000Z',changes:{}}
  ]};
  const remote={...validWorkspace(),updatedAt:'2026-11-24T09:00:00.000Z',taskHistory:[
    {id:'h-remote',taskId:'t-next',title:'ابری',action:'created',date:'2026-11-24',at:'2026-11-24T08:00:00.000Z',changes:{}},
    {id:'h-shared',taskId:'t-now',title:'نسخه قدیمی',action:'updated',date:'2026-11-24',at:'2026-11-24T07:00:00.000Z',changes:{}}
  ]};
  local.timeBlocks=[{id:'tb-local',title:'محلی'}];
  remote.timeBlocks=[{id:'tb-remote',title:'ابری'}];
  const merged=Data.mergeWorkspaceStates(local,remote,'2026-11-24T13:00:00.000Z');
  assert.deepEqual(merged.timeBlocks.map(item=>item.id).sort(),['tb-local','tb-remote']);
  assert.deepEqual(merged.taskHistory.map(item=>item.id).sort(),['h-local','h-remote','h-shared']);
  assert.equal(merged.taskHistory.find(item=>item.id==='h-shared').title,'نسخه جدید');
  assert.equal(merged.updatedAt,'2026-11-24T13:00:00.000Z');
});

test('multi-device merge honors task deletion tombstones and does not resurrect stale tasks',()=>{
  const deleted={id:'h-delete',taskId:'t-now',title:'کار جاری',action:'deleted',date:'2026-11-24',at:'2026-11-24T12:00:00.000Z',changes:{title:{from:'کار جاری',to:'حذف‌شده'}}};
  const local={...validWorkspace(),updatedAt:'2026-11-24T12:05:00.000Z',tasks:validWorkspace().tasks.filter(item=>item.id!=='t-now'),taskHistory:[deleted]};
  const remote={...validWorkspace(),updatedAt:'2026-11-24T11:55:00.000Z',tasks:validWorkspace().tasks.map(item=>item.id==='t-now'?{...item,updatedAt:'2026-11-24T11:50:00.000Z'}:item),taskHistory:[]};
  const merged=Data.mergeWorkspaceStates(local,remote,'2026-11-24T12:10:00.000Z');
  assert.equal(merged.tasks.some(item=>item.id==='t-now'),false);
  assert.ok(merged.taskHistory.some(item=>item.id==='h-delete'&&item.action==='deleted'));
  const intentionallyRestored={...remote,tasks:remote.tasks.map(item=>item.id==='t-now'?{...item,updatedAt:'2026-11-24T12:07:00.000Z'}:item)};
  const restored=Data.mergeWorkspaceStates(local,intentionallyRestored,'2026-11-24T12:11:00.000Z');
  assert.equal(restored.tasks.some(item=>item.id==='t-now'),true,'a task changed after its tombstone remains eligible for intentional restoration');
});

test('multi-device merge applies generic deletion tombstones to all deletable record collections',()=>{
  const local={...validWorkspace(),updatedAt:'2026-11-24T12:05:00.000Z',tasks:validWorkspace().tasks.filter(item=>item.id!=='t-now'),projects:validWorkspace().projects.filter(item=>item.id!=='p-active'),events:[],timeBlocks:[],notes:[],domains:[],__k18osLocalData:{'k18os.deleted-records.v1':JSON.stringify([
    {id:'tasks:t-now',collection:'tasks',recordId:'t-now',deletedAt:'2026-11-24T12:00:00.000Z'},
    {id:'projects:p-active',collection:'projects',recordId:'p-active',deletedAt:'2026-11-24T12:00:00.000Z'},
    {id:'events:e1',collection:'events',recordId:'e1',deletedAt:'2026-11-24T12:00:00.000Z'},
    {id:'timeBlocks:tb1',collection:'timeBlocks',recordId:'tb1',deletedAt:'2026-11-24T12:00:00.000Z'},
    {id:'notes:n1',collection:'notes',recordId:'n1',deletedAt:'2026-11-24T12:00:00.000Z'}
  ])}};
  const remote={...validWorkspace(),updatedAt:'2026-11-24T11:55:00.000Z',timeBlocks:[{id:'tb1',title:'بلوک قدیمی'}],__k18osLocalData:{'k18os.deleted-records.v1':JSON.stringify([
    {id:'domains:career',collection:'domains',recordId:'career',deletedAt:'2026-11-24T12:00:00.000Z'}
  ])}};
  const merged=Data.mergeWorkspaceStates(local,remote,'2026-11-24T12:10:00.000Z');
  assert.equal(merged.tasks.some(item=>item.id==='t-now'),false);
  assert.equal(merged.projects.some(item=>item.id==='p-active'),false);
  assert.equal(merged.events.some(item=>item.id==='e1'),false);
  assert.equal(merged.timeBlocks.some(item=>item.id==='tb1'),false);
  assert.equal(merged.notes.some(item=>item.id==='n1'),false);
  assert.equal(merged.domains.some(item=>item.id==='career'),false,'remote tombstones must merge with local tombstones');
});

test('a second tab merges the on-disk snapshot before writing instead of erasing it',()=>{
  const tabA={...validWorkspace(),updatedAt:'2026-11-24T12:00:00.000Z',notes:[
    {id:'note-from-a',title:'یادداشت تب الف'}
  ]};
  const tabB={...validWorkspace(),updatedAt:'2026-11-24T11:59:00.000Z',notes:[
    {id:'note-from-b',title:'یادداشت تب ب'}
  ]};
  const merged=Data.mergeExternalSnapshot(tabB,JSON.stringify(tabA),{fallback:defaults(),mergedAt:'2026-11-24T12:01:00.000Z'});
  assert.deepEqual(merged.notes.map(note=>note.id).sort(),['note-from-a','note-from-b'],'neither tab may drop the other tab record');
  assert.equal(merged.updatedAt,'2026-11-24T12:01:00.000Z');
  // A malformed or empty snapshot must never destroy the in-memory state.
  assert.equal(Data.mergeExternalSnapshot(tabB,'not-json').notes.some(note=>note.id==='note-from-b'),true);
  assert.equal(Data.mergeExternalSnapshot(tabB,'').notes.length,1);
});

test('merging another tab snapshot still honors deletion tombstones',()=>{
  const tabA={...validWorkspace(),updatedAt:'2026-11-24T12:00:00.000Z',notes:[{id:'n1',title:'بازگشته'}],__k18osLocalData:{}};
  const tabB={...validWorkspace(),updatedAt:'2026-11-24T11:59:00.000Z',notes:[{id:'n2',title:'یادداشت تب ب'}]};
  const tombstones=[{id:'notes:n1',collection:'notes',recordId:'n1',deletedAt:'2026-11-24T12:00:00.000Z'}];
  const merged=Data.mergeExternalSnapshot(tabB,JSON.stringify(tabA),{fallback:defaults(),tombstones});
  assert.deepEqual(merged.notes.map(note=>note.id),['n2'],'a record deleted after the snapshot was written must stay deleted');
});

test('local and cloud deletion tombstones are applied consistently during workspace recovery',()=>{
  const workspace={...validWorkspace(),tasks:validWorkspace().tasks.filter(item=>item.id!=='t-now'),projects:validWorkspace().projects,events:validWorkspace().events};
  const tombstones=[{id:'events:e1',collection:'events',recordId:'e1',deletedAt:'2026-11-24T12:00:00.000Z'}];
  const merged=Data.applyDeletionTombstones(workspace,tombstones);
  assert.equal(merged.events.some(item=>item.id==='e1'),false);
  const withTaskHistory=Data.applyDeletionTombstones({...validWorkspace(),taskHistory:[{id:'h-delete',taskId:'t-now',title:'کار جاری',action:'deleted',date:'2026-11-24',at:'2026-11-24T12:00:00.000Z',changes:{}}]},[]);
  assert.equal(withTaskHistory.tasks.some(item=>item.id==='t-now'),false);
});

test('multi-device merge unions plan phases instead of dropping the other device phase edit',()=>{
  const local={...defaults(),updatedAt:'2026-11-24T12:05:00.000Z',plans:[{id:'plan-1',title:'پلن زندگی',status:'active',phases:[
    {id:'phase-a',title:'فاز الف',status:'active',order:0},
    {id:'phase-b',title:'فاز ب',status:'planned',order:1}
  ]}]};
  const remote={...defaults(),updatedAt:'2026-11-24T11:55:00.000Z',plans:[{id:'plan-1',title:'پلن زندگی',status:'active',phases:[
    {id:'phase-a',title:'فاز الف',status:'planned',order:0},
    {id:'phase-c',title:'فاز ج',status:'planned',order:1}
  ]}]};
  const merged=Data.mergeWorkspaceStates(local,remote,'2026-11-24T12:10:00.000Z');
  assert.deepEqual(merged.plans[0].phases.map(phase=>phase.id),['phase-a','phase-b','phase-c']);
  assert.equal(merged.plans[0].phases.find(phase=>phase.id==='phase-a').status,'active','the newer snapshot keeps its own phase content');
  assert.deepEqual(merged.plans[0].phases.map(phase=>phase.order),[0,1,2],'merged phases keep a contiguous manual order');
  const validation=Data.validateWorkspace(merged);
  assert.equal(validation.valid,true,validation.errors.join('; '));
});

test('a deleted plan phase does not come back from another device and leaves no dangling labels',()=>{
  const tombstone={id:'planPhases:plan-1:phase-b',collection:'planPhases',recordId:'plan-1:phase-b',deletedAt:'2026-11-24T12:00:00.000Z'};
  const local={...defaults(),updatedAt:'2026-11-24T12:05:00.000Z',
    tasks:[{id:'t-phase',title:'کار فاز',lane:'now',done:false,status:'todo',priority:'متوسط',tags:[],repeat:'none',repeatUntil:'',projectId:'',area:'',planId:'plan-1',planPhaseId:'phase-b'}],
    plans:[{id:'plan-1',title:'پلن زندگی',status:'active',phases:[{id:'phase-a',title:'فاز الف',status:'active',order:0}]}],
    __k18osLocalData:{'k18os.deleted-records.v1':JSON.stringify([tombstone])}};
  const remote={...defaults(),updatedAt:'2026-11-24T11:55:00.000Z',plans:[{id:'plan-1',title:'پلن زندگی',status:'active',phases:[
    {id:'phase-a',title:'فاز الف',status:'active',order:0},
    {id:'phase-b',title:'فاز حذف‌شده',status:'planned',order:1}
  ]}]};
  const merged=Data.mergeWorkspaceStates(local,remote,'2026-11-24T12:10:00.000Z');
  assert.deepEqual(merged.plans[0].phases.map(phase=>phase.id),['phase-a']);
  assert.equal(merged.tasks[0].planPhaseId,'','a record may not keep a label pointing at a deleted phase');
  const validation=Data.validateWorkspace(merged);
  assert.equal(validation.valid,true,validation.errors.join('; '));
});

test('malformed deletion tombstones without a valid timestamp never delete user records',()=>{
  const workspace=validWorkspace();
  const result=Data.applyDeletionTombstones(workspace,[
    {id:'tasks:t-now',collection:'tasks',recordId:'t-now'},
    {id:'tasks:t-next',collection:'tasks',recordId:'t-next',deletedAt:'not-a-date'}
  ]);
  assert.equal(result.tasks.length,workspace.tasks.length);
});

test('backup export refuses a payload larger than the import safety limit',()=>{
  const workspace={...validWorkspace(),__k18osLocalData:{'k18os.settings.v1':'x'.repeat(Data.MAX_BACKUP_BYTES)}};
  assert.throws(()=>Data.createBackup(workspace,'2026-11-24T00:00:00.000Z'),/5 MiB/);
});

test('backup payloads at or below the safety limit remain round-trippable',()=>{
  const backup=Data.createBackup(validWorkspace(),'2026-11-24T00:00:00.000Z');
  const restored=Data.parseBackup(JSON.stringify(backup));
  assert.equal(restored.tasks.length,validWorkspace().tasks.length);
  assert.equal(restored.schemaVersion,Data.CURRENT_SCHEMA_VERSION);
});

test('schema v9 upgrades a schema-v8 workspace with an empty plans collection and preserves records',()=>{
  const legacy={...defaults(),schemaVersion:8,domains:[{id:'career',name:'مسیر حرفه‌ای'}]};
  delete legacy.plans;
  const migrated=Data.normalizeWorkspace(legacy,defaults());
  assert.equal(migrated.schemaVersion,9);
  assert.deepEqual(migrated.plans,[]);
  assert.equal(migrated.domains[0]?.id,'career');
});

test('schema v9 requires the plans collection instead of silently inventing it',()=>{
  const raw=validWorkspace();
  delete raw.plans;
  assert.throws(()=>Data.normalizeWorkspace(raw,defaults()),/plans/);
  assert.throws(()=>Data.parseBackup(JSON.stringify({app:'K18OS',data:raw})),/plans/);
});

test('plan labels require the referenced plan and phase to exist',()=>{
  const plan={id:'plan-1',title:'سال ساختن',status:'active',phases:[{id:'ph1',title:'تثبیت',status:'active',order:0}]};
  const base={...validWorkspace(),plans:[plan]};
  const linked={...base,tasks:base.tasks.map((task,index)=>index===0?{...task,planId:'plan-1',planPhaseId:'ph1'}:task)};
  assert.equal(Data.validateWorkspace(linked).valid,true);
  const unknownPlan={...linked,tasks:linked.tasks.map((task,index)=>index===0?{...task,planId:'ghost'}:task)};
  assert.equal(Data.validateWorkspace(unknownPlan).valid,false);
  const unknownPhase={...linked,tasks:linked.tasks.map((task,index)=>index===0?{...task,planPhaseId:'ghost-phase'}:task)};
  assert.equal(Data.validateWorkspace(unknownPhase).valid,false);
  // A record without a plan label stays valid: plans are optional labels.
  assert.equal(Data.validateWorkspace({...base,tasks:base.tasks.map(task=>({...task,planId:'',planPhaseId:''}))}).valid,true);
});

test('plan tombstones drop deleted plans across device merges',()=>{
  const plan={id:'plan-1',title:'سال ساختن',status:'active',phases:[],createdAt:'2026-11-01T00:00:00.000Z',updatedAt:'2026-11-01T00:00:00.000Z'};
  const workspace={...validWorkspace(),plans:[plan]};
  const after=Data.applyDeletionTombstones(workspace,[{id:'plans:plan-1',collection:'plans',recordId:'plan-1',deletedAt:'2026-11-30T00:00:00.000Z'}]);
  assert.deepEqual(after.plans,[]);
});
