(function (root, factory) {
  const core = root.K18Core || (typeof module === 'object' && module.exports ? require('./core.js') : null);
  const api = factory(core);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.K18Data = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Core) {
  'use strict';
  if (!Core || typeof Core.normaliseState !== 'function') throw new Error('K18OS Core must load before Data Layer');
  const CURRENT_SCHEMA_VERSION = 5;
  const MAX_BACKUP_BYTES = 5 * 1024 * 1024;
  const COLLECTIONS = ['tasks','projects','domains','events','reviews','notes','teams'];
  const REQUIRED = ['tasks','projects','domains'];
  const DOMAIN_REGISTRY = Object.freeze([
    {id:'career',name:'مسیر حرفه‌ای و شغل',group:'career',description:'هویت حرفه‌ای، درآمد، فرصت‌ها و رشد شغلی'},
    {id:'ai',name:'مهندسی هوش مصنوعی',group:'technology',description:'مهارت، معماری، پیاده‌سازی و انتشار محصول هوشمند'},
    {id:'products',name:'محصولات و کسب‌وکارها',group:'career',description:'محصول، مشتری، تیم، تحویل و عملیات'},
    {id:'education',name:'دانشگاه و پژوهش',group:'education',description:'تحصیل، مبانی، مقاله، کنفرانس و گواهی'},
    {id:'legal',name:'امور حقوقی و اداری',group:'legal',description:'مدارک، موعدها، مکاتبات و اقدامات رسمی'},
    {id:'health',name:'سلامت و آمادگی جسمانی',group:'health',description:'سلامت عمومی، آمادگی، انرژی و پیگیری حرفه‌ای'},
    {id:'finance',name:'مالی و دارایی',group:'finance',description:'جریان نقدی، بدهی، بودجه و دارایی'},
    {id:'relationships',name:'روابط و خانواده',group:'relationships',description:'کیفیت ارتباط، گفت‌وگو، تعهد و زمان مشترک'},
    {id:'personal',name:'زندگی شخصی و ذهن',group:'life',description:'جهت زندگی، آرامش، عادت‌ها و تصمیم‌های فردی'},
    {id:'network',name:'شبکه و حضور دیجیتال',group:'relationships',description:'اعتبار حرفه‌ای، انتشار، ارتباط و جامعه'},
    {id:'learning',name:'یادگیری و گواهی‌ها',group:'education',description:'برنامه یادگیری، ارزیابی مهارت و شواهد توانمندی'},
    {id:'operations',name:'زندگی روزمره و عملیات',group:'life',description:'کارهای کوچک، تکرارشونده و تعهدهای روزانه'}
  ].map(Object.freeze));
  const KPI_DEFINITIONS = Object.freeze([
    {id:'now_count',source:'tasks',formula:'count(task where done=false and lane=now)',empty:'۰؛ بدون کار فعال در NOW'},
    {id:'inbox_count',source:'tasks',formula:'count(task where done=false and lane=inbox)',empty:'۰؛ ورودی بازی برای بررسی وجود ندارد'},
    {id:'completed_today',source:'tasks.completedAt',formula:'count(task where done=true and completedAt equals local ISO date)',empty:'۰؛ تکمیلی امروز ثبت نشده'},
    {id:'active_projects',source:'projects.status',formula:'count(project where status=active)',empty:'۰؛ پروژه فعال ثبت نشده'},
    {id:'tracked_domains',source:'domains.status|priority|notes',formula:'count(domain with a non-empty user-entered status, priority, or notes)',empty:'Unknown؛ حوزه‌ای بررسی/ثبت نشده'},
    {id:'notes_reviews',source:'notes + reviews',formula:'count(notes)+count(reviews)',empty:'۰؛ موردی ثبت نشده'}
  ].map(Object.freeze));
  const isRecord = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  function validateWorkspace(value) {
    const errors=[];
    if(!isRecord(value)) return {valid:false,errors:['workspace must be an object']};
    const version=Number(value.schemaVersion || 0);
    if(!Number.isInteger(version)||version<0) errors.push('schemaVersion must be a non-negative integer');
    if(version>CURRENT_SCHEMA_VERSION) errors.push('workspace schema is newer than this application');
    for(const key of COLLECTIONS) if(value[key]!==undefined&&!Array.isArray(value[key])) errors.push(key+' must be an array');
    for(const key of REQUIRED) if(!Array.isArray(value[key])) errors.push(key+' is required and must be an array');
    for(const key of COLLECTIONS) if(Array.isArray(value[key])) {
      const seen=new Set();
      value[key].forEach((item,index)=>{
        if(!isRecord(item)){errors.push(key+'['+index+'] must be an object');return;}
        const id=String(item.id||'');
        if(id&&seen.has(id)) errors.push(key+' contains duplicate id: '+id);
        if(id) seen.add(id);
      });
    }
    return {valid:errors.length===0,errors};
  }
  function normalizeWorkspace(raw,defaults) {
    if(!isRecord(raw)) throw new TypeError('Workspace must be a plain object');
    const version=Number(raw.schemaVersion||0);
    if(!Number.isInteger(version)||version<0) throw new TypeError('Unsupported workspace schema version');
    if(version>CURRENT_SCHEMA_VERSION) throw new Error('Backup was created by a newer K18OS schema');
    const normalized=Core.normaliseState(raw,defaults);
    normalized.schemaVersion=CURRENT_SCHEMA_VERSION;
    return normalized;
  }
  function createBackup(workspace,exportedAt) {
    return {app:'K18OS',schemaVersion:CURRENT_SCHEMA_VERSION,exportedAt:exportedAt||new Date().toISOString(),data:{...workspace,schemaVersion:CURRENT_SCHEMA_VERSION}};
  }
  function parseBackup(text) {
    if(typeof text!=='string') throw new TypeError('Backup content must be text');
    if(typeof TextEncoder!=='undefined'&&new TextEncoder().encode(text).length>MAX_BACKUP_BYTES) throw new Error('Backup file exceeds the 5 MiB safety limit');
    let parsed;
    try{parsed=JSON.parse(text);}catch{throw new Error('Backup is not valid JSON');}
    if(!isRecord(parsed)) throw new Error('Backup root must be an object');
    if(parsed.app!==undefined&&parsed.app!=='K18OS') throw new Error('Backup belongs to another application');
    const envelopeVersion=Number(parsed.schemaVersion||0);
    if(!Number.isInteger(envelopeVersion)||envelopeVersion<0) throw new Error('Backup envelope has an invalid schema version');
    if(envelopeVersion>CURRENT_SCHEMA_VERSION) throw new Error('Backup envelope was created by a newer K18OS schema');
    const raw=isRecord(parsed.data)?parsed.data:parsed;
    const validation=validateWorkspace(raw);
    if(!validation.valid) throw new Error('Invalid K18OS backup: '+validation.errors.join('; '));
    return raw;
  }
  function createLocalStore(storage,key) {
    if(!storage||typeof storage.getItem!=='function'||typeof storage.setItem!=='function') throw new TypeError('A Storage-compatible adapter is required');
    if(!key||typeof key!=='string') throw new TypeError('A storage key is required');
    return Object.freeze({
      readRaw(){return storage.getItem(key);},
      write(value){
        if(!isRecord(value)) throw new TypeError('Only workspace objects can be persisted');
        if(Number(value.schemaVersion||0)>CURRENT_SCHEMA_VERSION) throw new Error('Cannot persist a future workspace schema');
        storage.setItem(key,JSON.stringify({...value,schemaVersion:CURRENT_SCHEMA_VERSION}));
      },
      clear(){storage.removeItem(key);}
    });
  }
  return Object.freeze({CURRENT_SCHEMA_VERSION,MAX_BACKUP_BYTES,DOMAIN_REGISTRY,KPI_DEFINITIONS,validateWorkspace,normalizeWorkspace,createBackup,parseBackup,createLocalStore});
});
