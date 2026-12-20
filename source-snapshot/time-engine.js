(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  if(root) root.K18Time=api;
})(/** @type {any} */ (typeof globalThis!=='undefined'?globalThis:this),function(){
  'use strict';
  const DATE_RE=/^(\d{4})-(\d{2})-(\d{2})$/;
  const TIME_RE=/^([01]\d|2[0-3]):([0-5]\d)$/;
  const jalaliFormatter=new Intl.DateTimeFormat('en-u-ca-persian-nu-latn',{timeZone:'UTC',year:'numeric',month:'numeric',day:'numeric'});
  const partsOf=(formatter,date)=>Object.fromEntries(formatter.formatToParts(date).map(x=>[x.type,x.value]));
  function parseISO(value){const m=DATE_RE.exec(String(value||''));if(!m)return null;const [,y,mo,d]=m.map(Number);const date=new Date(Date.UTC(y,mo-1,d));return date.getUTCFullYear()===y&&date.getUTCMonth()+1===mo&&date.getUTCDate()===d?{year:y,month:mo,day:d}:null;}
  function validTimeZone(zone){if(typeof zone!=='string'||!zone.trim())return false;try{new Intl.DateTimeFormat('en',{timeZone:zone}).format(0);return true;}catch{return false;}}
  function systemTimeZone(){try{const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;return validTimeZone(zone)?zone:'UTC';}catch{return 'UTC';}}
  function getZonedParts(value,timeZone=systemTimeZone()){
    if(!validTimeZone(timeZone))throw new RangeError('Invalid IANA time zone: '+timeZone);
    const date=value instanceof Date?value:new Date(value);if(!Number.isFinite(date.getTime()))throw new TypeError('Invalid instant');
    const p=partsOf(new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}),date);
    return {year:Number(p.year),month:Number(p.month),day:Number(p.day),hour:Number(p.hour)%24,minute:Number(p.minute),second:Number(p.second),timeZone};
  }
  function sameWallTime(p,target){return p.year===target.year&&p.month===target.month&&p.day===target.day&&p.hour===target.hour&&p.minute===target.minute;}
  function zonedDateTimeToInstants(dateISO,time,timeZone=systemTimeZone()){
    const d=parseISO(dateISO),t=TIME_RE.exec(String(time||''));
    if(!d||!t)throw new TypeError('A valid YYYY-MM-DD date and HH:mm time are required');
    if(!validTimeZone(timeZone))throw new RangeError('Invalid IANA time zone: '+timeZone);
    const target={...d,hour:Number(t[1]),minute:Number(t[2])},wall=Date.UTC(d.year,d.month-1,d.day,target.hour,target.minute);
    const offsets=new Set();
    for(let h=-36;h<=36;h+=3){
      const instant=new Date(wall+h*3600000),p=getZonedParts(instant,timeZone);
      offsets.add(Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute)-instant.getTime());
    }
    const candidates=[];
    for(const offset of offsets){
      const instant=new Date(wall-offset),p=getZonedParts(instant,timeZone);
      if(sameWallTime(p,target)&&!candidates.some(x=>x.getTime()===instant.getTime()))candidates.push(instant);
    }
    return candidates.sort((a,b)=>a.getTime()-b.getTime());
  }
  function resolveZonedDateTime(dateISO,time,timeZone=systemTimeZone()){
    const instants=zonedDateTimeToInstants(dateISO,time,timeZone);
    return {status:instants.length===0?'nonexistent':instants.length>1?'ambiguous':'exact',timeZone,instants:instants.map(x=>x.toISOString()),selected:instants[0]?.toISOString()||null};
  }
  function gregorianToJalali(value){
    const d=value instanceof Date?value:new Date(value);if(!Number.isFinite(d.getTime()))throw new TypeError('Invalid Gregorian date');
    const utc=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),12));
    const p=partsOf(jalaliFormatter,utc);return {year:Number(p.year),month:Number(p.month),day:Number(p.day)};
  }
  function jalaliToGregorian(year,month,day){
    if(!Number.isInteger(year)||!Number.isInteger(month)||!Number.isInteger(day)||month<1||month>12||day<1||day>31)return null;
    const start=Date.UTC(year+621,0,1,12);
    for(let offset=0;offset<450;offset++){
      const candidate=new Date(start+offset*86400000),p=gregorianToJalali(candidate);
      if(p.year===year&&p.month===month&&p.day===day)return new Date(Date.UTC(candidate.getUTCFullYear(),candidate.getUTCMonth(),candidate.getUTCDate()));
      if(p.year>year||(p.year===year&&p.month>month))break;
    }
    return null;
  }
  function addCalendarDays(dateISO,amount){
    const d=parseISO(dateISO);if(!d||!Number.isInteger(amount))throw new TypeError('Valid ISO date and integer day offset required');
    const date=new Date(Date.UTC(d.year,d.month-1,d.day+amount));
    return date.toISOString().slice(0,10);
  }
  function occursOn(event,dateISO){
    const start=parseISO(event?.date),target=parseISO(dateISO);if(!start||!target||dateISO<event.date)return false;
    if(dateISO===event.date)return true;
    if(event.repeat!=='weekly'||(event.repeatUntil&&(!parseISO(event.repeatUntil)||dateISO>event.repeatUntil)))return false;
    const a=Date.UTC(start.year,start.month-1,start.day),b=Date.UTC(target.year,target.month-1,target.day);
    return (b-a)>0&&(b-a)% (7*86400000)===0;
  }
  function eventInterval(event,viewerTimeZone=systemTimeZone()){
    if(event&&event.startAt&&event.endAt){
      const start=new Date(event.startAt),end=new Date(event.endAt),zone=event.timeZone||viewerTimeZone;
      const explicit=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value);
      if(!explicit(event.startAt)||!explicit(event.endAt)||!parseISO(event.startAt.slice(0,10))||!parseISO(event.endAt.slice(0,10))||!validTimeZone(zone)||!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||end<=start)return {status:'invalid',start:null,end:null,timeZone:zone};
      return {status:'exact',start,end,timeZone:zone};
    }
    const zone=event.timeZone||viewerTimeZone;
    let starts;try{starts=zonedDateTimeToInstants(event.date,event.time,zone);}catch{return {status:'invalid',start:null,end:null,timeZone:zone};}
    if(!starts.length)return {status:'nonexistent',start:null,end:null,timeZone:zone};
    if(starts.length>1&&!['earlier','later'].includes(event.dstDisambiguation))return {status:'ambiguous',start:null,end:null,timeZone:zone};
    const duration=Math.max(1,Math.min(1440,Number(event.duration)||60));
    const chosen=starts.length>1&&event.dstDisambiguation==='later'?starts[starts.length-1]:starts[0];
    return {status:starts.length>1?'ambiguous':'exact',start:chosen,end:new Date(chosen.getTime()+duration*60000),timeZone:zone};
  }
  const TIME_BLOCK_CATEGORIES=Object.freeze(['work','study','health','project','personal','other']);
  function normalizeTimeBlock(input){
    if(!input||typeof input!=='object')throw new TypeError('TimeBlock must be an object');
    const id=String(input.id||'').trim(),title=String(input.title||'').trim();
    if(!id||!title)throw new TypeError('TimeBlock requires a stable id and title');
    const interval=eventInterval(input);
    if(interval.status!=='exact')throw new TypeError('TimeBlock interval requires valid absolute start/end instants and an IANA timezone');
    const minutes=(interval.end.getTime()-interval.start.getTime())/60000;
    if(minutes<=0||minutes>1440)throw new RangeError('TimeBlock duration must be between 1 minute and 24 hours');
    const category=String(input.category||'other');
    if(!TIME_BLOCK_CATEGORIES.includes(category))throw new TypeError('TimeBlock category is invalid');
    const actualMinutesRecorded=input.actualMinutesRecorded===true;
    if(!actualMinutesRecorded&&input.actualMinutes!==undefined&&input.actualMinutes!==null&&input.actualMinutes!=='')throw new TypeError('Unrecorded actual minutes must be empty');
    const actualMinutes=actualMinutesRecorded?Number(input.actualMinutes):null;
    if(actualMinutesRecorded&&(!Number.isInteger(actualMinutes)||actualMinutes<0||actualMinutes>1440))throw new RangeError('Recorded actual minutes must be an integer from 0 to 1440');
    return {id,title,startAt:interval.start.toISOString(),endAt:interval.end.toISOString(),timeZone:interval.timeZone,category,taskId:String(input.taskId||''),projectId:String(input.projectId||''),actualMinutesRecorded,actualMinutes,notes:String(input.notes||'').slice(0,2000),createdAt:String(input.createdAt||new Date().toISOString()),updatedAt:String(input.updatedAt||new Date().toISOString())};
  }
  function aggregateTimeAllocation(blocks,startDate,endDate,viewerTimeZone=systemTimeZone()){
    if(!parseISO(startDate)||!parseISO(endDate)||startDate>endDate)throw new TypeError('Valid inclusive ISO date range required');
    const totals=new Map();
    for(const block of Array.isArray(blocks)?blocks:[]){
      if(block?.actualMinutesRecorded!==true||!Number.isInteger(block.actualMinutes)||block.actualMinutes<0)continue;
      let parts;try{parts=getZonedParts(block.startAt,block.timeZone||viewerTimeZone);}catch{continue;}
      const date=[parts.year,String(parts.month).padStart(2,'0'),String(parts.day).padStart(2,'0')].join('-');
      if(date<startDate||date>endDate)continue;
      const category=TIME_BLOCK_CATEGORIES.includes(block.category)?block.category:'other';
      const current=totals.get(category)||{category,minutes:0,count:0};current.minutes+=block.actualMinutes;current.count++;totals.set(category,current);
    }
    return [...totals.values()].sort((a,b)=>b.minutes-a.minutes||a.category.localeCompare(b.category));
  }
  function findConflicts(events,viewerTimeZone=systemTimeZone()){
    const sorted=(Array.isArray(events)?events:[]).map(event=>({event,interval:eventInterval(event,viewerTimeZone)})).filter(x=>x.interval.start&&x.interval.end).sort((a,b)=>a.interval.start.getTime()-b.interval.start.getTime());
    const conflicts=[];
    for(let i=0;i<sorted.length;i++)for(let j=i+1;j<sorted.length&&sorted[j].interval.start<sorted[i].interval.end;j++){
      if(sorted[j].interval.end>sorted[i].interval.start)conflicts.push({firstId:sorted[i].event.id,secondId:sorted[j].event.id,startsAt:sorted[j].interval.start.toISOString(),endsAt:new Date(Math.min(sorted[i].interval.end.getTime(),sorted[j].interval.end.getTime())).toISOString(),ambiguous:sorted[i].interval.status==='ambiguous'||sorted[j].interval.status==='ambiguous'});
    }
    return conflicts;
  }
  return Object.freeze({parseISO,validTimeZone,systemTimeZone,getZonedParts,zonedDateTimeToInstants,resolveZonedDateTime,gregorianToJalali,jalaliToGregorian,addCalendarDays,occursOn,eventInterval,findConflicts,TIME_BLOCK_CATEGORIES,normalizeTimeBlock,aggregateTimeAllocation});
});