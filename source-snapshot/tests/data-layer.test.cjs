const test=require('node:test');
const assert=require('node:assert/strict');
const Core=require('../core.js');
global.K18Core=Core;
const Data=require('../data-layer.js');
function defaults(){return {schemaVersion:5,tasks:[],projects:[],domains:[],events:[],reviews:[],notes:[],teams:[{id:'personal',name:'شخصی'}],exam:{subjects:[],studyLogs:[]}};}
test('twelve stable domain definitions do not seed personal records',()=>{
  assert.equal(Data.DOMAIN_REGISTRY.length,12);
  assert.equal(new Set(Data.DOMAIN_REGISTRY.map(x=>x.id)).size,12);
  assert.deepEqual(Data.normalizeWorkspace({},defaults()).domains,[]);
});
test('v4 migration is additive, idempotent and preserves user records',()=>{
  const raw={schemaVersion:4,tasks:[{id:'t1',title:'کار قدیمی',lane:'next'}],projects:[{id:'p1',name:'پروژه'}],domains:[{id:'career',notes:'داده کاربر'}],events:[],reviews:[],notes:[]};
  const next=Data.normalizeWorkspace(raw,defaults());
  assert.equal(next.schemaVersion,5);assert.equal(next.tasks[0].id,'t1');assert.equal(next.projects[0].id,'p1');assert.equal(next.domains[0].notes,'داده کاربر');
  assert.equal(Data.normalizeWorkspace(next,defaults()).domains.length,1);
});
test('future schema versions are rejected',()=>{
  assert.throws(()=>Data.normalizeWorkspace({schemaVersion:99},defaults()),/newer/);
  assert.equal(Data.validateWorkspace({schemaVersion:99}).valid,false);
});
test('backup envelope round trips and duplicate IDs are rejected',()=>{
  const parsed=Data.parseBackup(JSON.stringify(Data.createBackup(defaults(),'2026-11-23T00:00:00.000Z')));
  assert.equal(parsed.schemaVersion,5);assert.deepEqual(parsed.tasks,[]);
  const bad={...defaults(),tasks:[{id:'same'},{id:'same'}]};
  assert.equal(Data.validateWorkspace(bad).valid,false);
  assert.throws(()=>Data.parseBackup(JSON.stringify({app:'K18OS',data:bad})),/duplicate id/);
});
test('backup import rejects malformed JSON, wrong app and missing collections',()=>{
  assert.throws(()=>Data.parseBackup('{'),/valid JSON/);
  assert.throws(()=>Data.parseBackup(JSON.stringify({app:'OtherOS',data:defaults()})),/another application/);
  assert.throws(()=>Data.parseBackup(JSON.stringify({tasks:[],projects:[]})),/domains is required/);
});
test('local store reads, writes schema version and clears only its own key',()=>{
  const map=new Map();const storage={getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
  const store=Data.createLocalStore(storage,'k18os.test');
  assert.equal(store.readRaw(),null);store.write({tasks:[],projects:[],domains:[]});
  assert.equal(JSON.parse(store.readRaw()).schemaVersion,5);store.clear();assert.equal(store.readRaw(),null);
});
test('validation reports malformed collection and record structures',()=>{
  const result=Data.validateWorkspace({schemaVersion:5,tasks:{},projects:[],domains:[]});
  assert.equal(result.valid,false);assert.ok(result.errors.some(x=>x.includes('tasks must be an array')));assert.ok(result.errors.some(x=>x.includes('must be an array')));
});
test('legacy v0 state remains readable',()=>{
  const next=Data.normalizeWorkspace({tasks:[],projects:[],domains:[],events:[],reviews:[],notes:[]},defaults());
  assert.equal(next.schemaVersion,5);
});

test('future schema versions in the backup envelope are rejected even if data payload is older',()=>{
  const payload={app:'K18OS',schemaVersion:99,data:defaults()};
  assert.throws(()=>Data.parseBackup(JSON.stringify(payload)),/newer/);
});
