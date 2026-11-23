(function(root,factory){
  const api=factory(root&&root.K18Data);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.K18LifeDomains=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Data){
  'use strict';
  const REGISTRY=Data?.DOMAIN_REGISTRY||[];
  const VALID_PERIODS=['weekly','monthly'];
  const clean=value=>String(value??'').trim().slice(0,2000);
  const validDate=value=>{const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value||''));if(!match)return false;const [,y,m,day]=match.map(Number),date=new Date(Date.UTC(y,m-1,day));return date.getUTCFullYear()===y&&date.getUTCMonth()+1===m&&date.getUTCDate()===day;};
  function createReview(input,now=new Date()){
    if(!input||typeof input!=='object')throw new TypeError('Review input must be an object');
    const domainId=String(input.domainId||'').trim();
    if(!domainId)throw new TypeError('A domainId is required');
    if(!VALID_PERIODS.includes(input.period))throw new TypeError('Review period must be weekly or monthly');
    const date=String(input.date||now.toISOString().slice(0,10));
    if(!validDate(date))throw new TypeError('Review date must be a valid ISO date');
    const createdAt=String(input.createdAt||now.toISOString());
    if(!Number.isFinite(Date.parse(createdAt)))throw new TypeError('Review createdAt must be a valid timestamp');
    const review={id:String(input.id||'').trim(),domainId,period:input.period,date,
      wins:clean(input.wins),blocks:clean(input.blocks),decision:clean(input.decision),nextAction:clean(input.nextAction),
      evidence:clean(input.evidence),createdAt};
    if(!review.id)review.id='domain-review-'+now.getTime().toString(36)+'-'+Math.random().toString(36).slice(2,8);
    if(![review.wins,review.blocks,review.decision,review.nextAction,review.evidence].some(Boolean))throw new TypeError('A review needs at least one real note or evidence item');
    return review;
  }
  function dayDifference(from,to){return Math.floor((Date.parse(to+'T12:00:00Z')-Date.parse(from+'T12:00:00Z'))/86400000);}
  function addCalendarDays(dateISO,amount){const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(dateISO);if(!match)return dateISO;const [,year,month,day]=match.map(Number),date=new Date(Date.UTC(year,month-1,day+amount));return date.toISOString().slice(0,10);}
  function addCalendarMonths(dateISO,amount){const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(dateISO);if(!match)return dateISO;const [,year,month,day]=match.map(Number),base=new Date(Date.UTC(year,month-1+amount,1)),last=new Date(Date.UTC(base.getUTCFullYear(),base.getUTCMonth()+1,0)).getUTCDate();return [base.getUTCFullYear(),String(base.getUTCMonth()+1).padStart(2,'0'),String(Math.min(day,last)).padStart(2,'0')].join('-');}
  function buildOverview(domains=[],reviews=[],today=new Date().toISOString().slice(0,10)){
    const records=Array.isArray(domains)?domains:[],entries=Array.isArray(reviews)?reviews:[];
    return REGISTRY.map(definition=>{
      const linked=records.filter(item=>item.taxonomyId===definition.id||item.id===definition.id);
      const latest=entries.filter(item=>item.domainId===definition.id&&validDate(item.date)).sort((a,b)=>b.date.localeCompare(a.date)||String(b.createdAt||'').localeCompare(String(a.createdAt||'')))[0]||null;
      const dueDate=latest?(latest.period==='monthly'?addCalendarMonths(latest.date,1):addCalendarMonths(latest.date,0)):null;
      const weeklyDue=latest&&latest.period!=='monthly'?addCalendarDays(latest.date,7):null;
      const reviewDue=latest?(latest.period==='monthly'?today>=dueDate:today>=weeklyDue):true;
      return {id:definition.id,name:definition.name,group:definition.group,recordCount:linked.length,lastReviewDate:latest?.date||null,lastReviewPeriod:latest?.period||null,reviewDue,status:linked.length?'recorded':'not_recorded',dataState:latest?'reviewed':'unknown'};
    });
  }
  function getDomainHistory(reviews,domainId){
    return (Array.isArray(reviews)?reviews:[]).filter(item=>item.domainId===domainId&&validDate(item.date)).slice().sort((a,b)=>b.date.localeCompare(a.date));
  }
  function getRegistryEntry(id){return REGISTRY.find(item=>item.id===id)||null;}
  return Object.freeze({REGISTRY,VALID_PERIODS,createReview,buildOverview,getDomainHistory,getRegistryEntry});
});