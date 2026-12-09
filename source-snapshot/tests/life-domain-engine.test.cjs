const test=require('node:test'),assert=require('node:assert/strict');
// The engine reads the canonical registry from the shared K18Data global.
require('../data-layer.js');
const Domains=require('../life-domain-engine.js');
test('canonical registry matches the user-selected PR11 taxonomy and complete I/O metadata',()=>{assert.equal(Domains.REGISTRY.length,12);assert.deepEqual(Domains.REGISTRY.map(x=>x.id),['career','ai','products','education','legal','health','finance','relationships','personal','network','learning','operations']);assert.deepEqual(Domains.REGISTRY.map(x=>x.name),['مسیر حرفه‌ای و شغل','مهندسی هوش مصنوعی','محصولات و کسب‌وکارها','دانشگاه و پژوهش','امور حقوقی و اداری','سلامت و آمادگی جسمانی','مالی و دارایی','روابط و خانواده','زندگی شخصی و ذهن','شبکه و حضور دیجیتال','یادگیری و گواهی‌ها','زندگی روزمره و عملیات']);assert.equal(new Set(Domains.REGISTRY.map(x=>x.id)).size,12);assert.ok(Domains.REGISTRY.every(x=>x.inputs.length&&x.outputs.length));});
test('overview distinguishes recorded from unknown and never manufactures scores',()=>{const overview=Domains.buildOverview([{id:'career-record',taxonomyId:'career'}],[{domainId:'career',period:'weekly',date:'2026-11-20'}],'2026-11-23');assert.equal(overview.length,12);assert.equal(overview.find(x=>x.id==='career').status,'recorded');assert.equal(overview.find(x=>x.id==='ai').status,'not_recorded');assert.equal(overview.find(x=>x.id==='career').reviewDue,false);assert.ok(overview.every(x=>!Object.hasOwn(x,'score')&&!Object.hasOwn(x,'rating')));});
test('review creation requires valid period, real date and at least one evidence field',()=>{const review=Domains.createReview({id:'r1',domainId:'ai',period:'monthly',date:'2026-11-23',decision:'ادامه آزمایش'},new Date('2026-11-23T10:00:00Z'));assert.equal(review.domainId,'ai');assert.equal(review.period,'monthly');assert.throws(()=>Domains.createReview({domainId:'ai',period:'daily',wins:'x'}));assert.throws(()=>Domains.createReview({domainId:'ai',period:'weekly',date:'2026-02-30',wins:'x'}));assert.throws(()=>Domains.createReview({domainId:'ai',period:'weekly'}));});
test('review history is isolated by domain and sorted newest first',()=>{const rows=[{domainId:'ai',date:'2026-10-01'},{domainId:'health',date:'2026-11-01'},{domainId:'ai',date:'2026-11-02'}];assert.deepEqual(Domains.getDomainHistory(rows,'ai').map(x=>x.date),['2026-11-02','2026-10-01']);});
test('custom domain records are not falsely mapped to canonical domains',()=>{const result=Domains.buildOverview([{id:'custom-1',name:'Custom'}],[],'2026-11-23');assert.equal(result.every(x=>x.recordCount===0),true);});
test('monthly review cadence is based on calendar months rather than a fake score',()=>{const result=Domains.buildOverview([{id:'career-record',taxonomyId:'career'}],[{domainId:'career',period:'monthly',date:'2026-10-23'}],'2026-11-23');assert.equal(result.find(x=>x.id==='career').reviewDue,true);});
test('review creation rejects invalid creation timestamps and overview tie-breaks on newest record',()=>{assert.throws(()=>Domains.createReview({domainId:'ai',period:'weekly',wins:'واقعیت',createdAt:'not-a-date'}));const rows=Domains.buildOverview([{id:'career-record',taxonomyId:'career'}],[{domainId:'career',period:'weekly',date:'2026-11-23',createdAt:'2026-11-23T09:00:00Z'},{domainId:'career',period:'monthly',date:'2026-11-23',createdAt:'2026-11-23T11:00:00Z'}],'2026-11-23');assert.equal(rows.find(x=>x.id==='career').lastReviewPeriod,'monthly');});

test('weekly and monthly reviews keep independent latest dates and due states',()=>{
  const reviews=[
    {domainId:'career',period:'weekly',date:'2026-11-10',createdAt:'2026-11-10T10:00:00Z'},
    {domainId:'career',period:'monthly',date:'2026-10-25',createdAt:'2026-10-25T10:00:00Z'}
  ];
  const row=Domains.buildOverview([{id:'career-record',taxonomyId:'career'}],reviews,'2026-11-23').find(item=>item.id==='career');
  assert.equal(row.weeklyLastReviewDate,'2026-11-10');
  assert.equal(row.monthlyLastReviewDate,'2026-10-25');
  assert.equal(row.weeklyNextReviewDate,'2026-11-17');
  assert.equal(row.monthlyNextReviewDate,'2026-11-25');
  assert.equal(row.weeklyReviewDue,true);
  assert.equal(row.monthlyReviewDue,false);
  assert.equal(row.reviewDue,true);
});
test('monthly cadence clamps month-end dates and invalid overview dates are rejected',()=>{
  const row=Domains.buildOverview([{id:'career',name:'مسیر حرفه‌ای'}],[{domainId:'career',period:'monthly',date:'2026-01-31'}],'2026-02-28').find(item=>item.id==='career');
  assert.equal(row.monthlyNextReviewDate,'2026-02-28');
  assert.equal(row.monthlyReviewDue,true);
  assert.throws(()=>Domains.buildOverview([],[],'2026-02-30'));
});
test('history uses creation timestamp to order different cadence reviews on the same date',()=>{
  const rows=Domains.getDomainHistory([
    {domainId:'career',period:'weekly',date:'2026-11-23',createdAt:'2026-11-23T09:00:00Z'},
    {domainId:'career',period:'monthly',date:'2026-11-23',createdAt:'2026-11-23T11:00:00Z'}
  ],'career');
  assert.equal(rows[0].period,'monthly');
});

test('domain entry history is isolated and ordered by recorded date then creation time',()=>{
  const entries=[
    {domainId:'career',recordedAt:'2026-11-20',createdAt:'2026-11-20T09:00:00Z',value:'A'},
    {domainId:'health',recordedAt:'2026-11-23',createdAt:'2026-11-23T10:00:00Z',value:'B'},
    {domainId:'career',recordedAt:'2026-11-23',createdAt:'2026-11-23T09:00:00Z',value:'C'},
    {domainId:'career',recordedAt:'2026-11-23',createdAt:'2026-11-23T11:00:00Z',value:'D'}
  ];
  assert.equal(Domains.getLatestDomainEntry(entries,'career').value,'D');
  assert.deepEqual(Domains.getDomainEntryHistory(entries,'career').map(item=>item.value),['D','C','A']);
  assert.equal(Domains.getLatestDomainEntry(entries,'missing'),null);
});
