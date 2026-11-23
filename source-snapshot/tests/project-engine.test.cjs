const test=require('node:test');const assert=require('node:assert/strict');const P=require('../project-engine.js');
const base={id:'p1',name:'Project',status:'active',phases:[]};
test('progress stays unknown without deliverables',()=>assert.equal(P.calculateProgress(base).value,null));
test('progress derives only from completed deliverables',()=>{const p={...base,phases:[{id:'a',title:'A',deliverables:[{id:'d1',title:'One',status:'done'},{id:'d2',title:'Two'}]}]};assert.equal(P.calculateProgress(p).value,50);});
test('missing and cyclic dependencies are rejected',()=>{assert.equal(P.validateProject({...base,phases:[{id:'a',title:'A',dependencies:['missing']}]}).valid,false);assert.equal(P.validateProject({...base,phases:[{id:'a',title:'A',dependencies:['b']},{id:'b',title:'B',dependencies:['a']}]}).valid,false);});
test('dependent phase cannot activate before dependency is done',()=>{const p={...base,phases:[{id:'a',title:'A',status:'active'},{id:'b',title:'B',dependencies:['a']}]};assert.throws(()=>P.setPhaseStatus(p,'b','active'),/وابسته/);});
test('phase cannot complete while deliverables remain open',()=>{const p={...base,phases:[{id:'a',title:'A',status:'active',deliverables:[{id:'d',title:'Output'}]}]};assert.throws(()=>P.setPhaseStatus(p,'a','done'),/خروجی/);});
test('phase and deliverable creation preserves records',()=>{let p=P.addPhase(base,{id:'a',title:'Analysis'});p=P.addDeliverable(p,'a',{id:'d',title:'Spec'});assert.equal(p.phases[0].deliverables[0].title,'Spec');});
test('reopening a deliverable reopens its completed phase',()=>{const p={...base,phases:[{id:'a',title:'A',status:'done',deliverables:[{id:'d',title:'Output',status:'done'}]}]};assert.equal(P.setDeliverableStatus(p,'a','d','todo').phases[0].status,'active');});
test('dependency changes reject cycles',()=>{const p={...base,phases:[{id:'a',title:'A'},{id:'b',title:'B',dependencies:['a']}]};assert.throws(()=>P.setDependencies(p,'a',['b']),/cycle/);});

test('new deliverables require an explicit acceptance criterion',()=>{assert.throws(()=>P.addDeliverable(base,'a',{title:'Output'}),/معیار پذیرش/);});
test('phase timeline rejects invalid date order',()=>{assert.throws(()=>P.addPhase(base,{title:'Bad dates',startDate:'2026-11-30',endDate:'2026-11-01'}),/قبل از شروع/);});
test('bottleneck model exposes blocked, dependency and overdue phases',()=>{const p={...base,phases:[{id:'a',title:'A',status:'blocked',blocker:'waiting'},{id:'b',title:'B',dependencies:['a']},{id:'c',title:'C',status:'active',endDate:'2026-01-01'}]};assert.deepEqual(P.getBottlenecks(p,'2026-11-23').map(x=>x.type),['blocked','dependency','overdue']);});
test('legacy deliverable can be upgraded with acceptance criteria before completion',()=>{const p={...base,phases:[{id:'a',title:'A',deliverables:[{id:'d',title:'Output'}]}]};const updated=P.setDeliverableAcceptanceCriteria(p,'a','d','Tests pass');assert.equal(P.setDeliverableStatus(updated,'a','d','done').phases[0].deliverables[0].status,'done');});
