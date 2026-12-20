(function (root, factory) {
  const core = root.K18Core || (typeof module === 'object' && module.exports ? require('./core.js') : null);
  const projectEngine = root.K18ProjectEngine || (typeof module === 'object' && module.exports ? require('./project-engine.js') : null);
  const planEngine = root.K18Plans || (typeof module === 'object' && module.exports ? require('./plan-engine.js') : null);
  const api = factory(core, projectEngine, planEngine);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.K18Data = api;
  // The UMD factory is the module scope: its budget is the file-level max-lines
  // ratchet, so a per-function ceiling would only restate it.
  // eslint-disable-next-line max-lines-per-function
})(/** @type {any} */ (typeof globalThis !== 'undefined' ? globalThis : this), function (Core, ProjectEngine, PlanEngine) {
  'use strict';
  if (!Core || typeof Core.normaliseState !== 'function') throw new Error('K18OS Core must load before Data Layer');

  const CURRENT_SCHEMA_VERSION = 9;
  const SETTINGS_SCHEMA_VERSION = 1;
  const MAX_BACKUP_BYTES = 5 * 1024 * 1024;
  const COLLECTIONS = ['tasks','projects','domains','domainEntries','events','timeBlocks','reviews','notes','teams','taskHistory','plans'];
  const REQUIRED = ['tasks','projects','domains','taskHistory'];
  const TASK_LANES = ['inbox','now','next','someday','done'];
  const PROJECT_STATUSES = ['active','paused','idea','done'];
  const TASK_STATUSES = ['todo','in_progress','blocked','done'];
  const TASK_RECURRENCES = ['none','daily','weekly','monthly'];
  const TASK_HISTORY_ACTIONS = ['created','updated','moved','status_changed','completed','reopened','deleted','recurrence_created'];
  // The one theme list every layer reads: the cards in index.html, settings.js,
  // the cloud hydrate path in app.js and the palette blocks in styles.css. It
  // used to be copied per file, which is how crimson shipped selectable and
  // contrast-audited but was silently rejected on reload by two whitelists.
  const THEMES = ['turquoise','midnight','lime','crimson','light'];
  // The browser UI colour (status bar / title bar) must equal the page
  // background of the same palette, otherwise a dark app sits under a bar that
  // is visibly a different shade. One map, checked against styles.css by test.
  const THEME_COLORS = Object.freeze({
    turquoise: '#080d10',
    midnight: '#090e16',
    lime: '#0b100d',
    crimson: '#08090b',
    light: '#f1f4f6'
  });
  const DEFAULT_TIME_ZONE = (() => { try { const value=Intl.DateTimeFormat().resolvedOptions().timeZone; return Core.validTimeZone(value)?value:'UTC'; } catch { return 'UTC'; } })();
  const NOTIFICATION_CATEGORIES = ['critical','reminders','daily','insights','progress','reviews','strategic'];
  const DOMAIN_ENTRY_TYPES = ['text','number','date','boolean','duration','currency','percentage'];
  const DOMAIN_ENTRY_SOURCES = ['objective_metric','self_assessment','qualitative_observation'];

  const DOMAIN_REGISTRY = Object.freeze([
    {id:'career',name:'مسیر حرفه‌ای و شغل',desc:'مهارت، فرصت شغلی، رزومه، برند حرفه‌ای و شبکه‌سازی',scope:'هویت حرفه‌ای، درآمد، فرصت‌ها و رشد شغلی',group:'career',inputs:['نقش و وضعیت شغلی','مهارت‌ها و شکاف‌ها','فرصت‌ها و موعدها','رزومه و نمونه‌کار','اقدام‌های شبکه‌سازی'],outputs:['اقدام بعدی شغلی','شواهد مهارت و دستاورد','تصمیم و موعد پیگیری']},
    {id:'ai',name:'مهندسی هوش مصنوعی',desc:'یادگیری ماشین کاربردی، معماری، زیرساخت، عامل‌ها و تحقیق و توسعه',scope:'مهارت، معماری، پیاده‌سازی و انتشار محصول هوشمند',group:'technology',inputs:['مسئله و معیار موفقیت','داده و محدودیت‌ها','معماری و وابستگی‌ها','نتیجه آزمایش و ارزیابی','وضعیت استقرار'],outputs:['تصمیم فنی مستند','نتیجه آزمایش قابل تکرار','نسخه/تحویل قابل ارزیابی','ریسک و گام بعدی']},
    {id:'products',name:'محصولات و کسب‌وکارها',desc:'محصول‌ها، پروژه‌ها، ایده‌ها و همکاری‌ها',scope:'محصول، مشتری، تیم، تحویل و عملیات',group:'career',inputs:['کاربر و مسئله','فرضیه و نیازمندی','وضعیت و مسئول','تحویل‌دادنی و موعد','بازخورد و سنجه'],outputs:['تصمیم محصولی','فاز و تحویل‌دادنی بعدی','شواهد پذیرش/انتشار','ریسک و مانع']},
    {id:'education',name:'دانشگاه و پژوهش',desc:'درس‌ها، پژوهش، مقاله، کنفرانس و نقشه یادگیری',scope:'تحصیل، مبانی، مقاله، کنفرانس و گواهی',group:'education',inputs:['درس و نیم‌سال','تکلیف و امتحان','منبع و مقاله','مهلت و وضعیت','خروجی پژوهشی'],outputs:['برنامه مطالعه/تحویل','وضعیت درس و مهلت','مقاله/گزارش/ارسال قابل ارجاع']},
    {id:'legal',name:'امور حقوقی و اداری',desc:'اسناد، مکاتبات، مهلت‌ها و پیگیری‌های اداری',scope:'ثبت مدارک، موعدها، مکاتبات و اقدامات رسمی',group:'legal',inputs:['موضوع و مرجع','سند و شماره پیگیری','تاریخ و مهلت','مکاتبه و پاسخ','وضعیت اقدام'],outputs:['اقدام بعدی و مهلت','فهرست مدارک ناقص','تاریخچه پیگیری مستند']},
    {id:'health',name:'سلامت و آمادگی جسمانی',desc:'فعالیت، تغذیه، خواب، ریکاوری و عادت‌های سلامت',scope:'سلامت عمومی، آمادگی، انرژی و پیگیری حرفه‌ای',group:'health',inputs:['فعالیت و تمرین','خواب و ریکاوری','تغذیه و عادت','اندازه‌گیری و تاریخ','محدودیت یا توصیه متخصص'],outputs:['روند مبتنی بر داده','برنامه فعالیت/ریکاوری','سؤال یا اقدام برای متخصص؛ نه تشخیص خودکار']},
    {id:'finance',name:'مالی و دارایی',desc:'درآمد، هزینه، تعهدات، پس‌انداز و تصمیم‌های مالی',scope:'جریان نقدی، بدهی، بودجه و دارایی',group:'finance',inputs:['مبلغ و واحد پول','تاریخ و دسته','درآمد/هزینه/بدهی','سررسید و سند','دارایی و تعهد'],outputs:['جریان نقدی ثبت‌شده','تعهد و سررسید','انحراف بودجه و تصمیم بعدی']},
    {id:'relationships',name:'روابط و خانواده',desc:'خانواده، دوستان، ارتباطات و مرزبندی‌ها',scope:'کیفیت ارتباط، گفت‌وگو، تعهد و زمان مشترک',group:'relationships',inputs:['تعامل یا تعهد','موضوع قابل پیگیری','زمان و توافق','یادداشت غیرحساس و داوطلبانه'],outputs:['گفت‌وگو/پیگیری بعدی','تعهد روشن','مرز یا تصمیم ثبت‌شده؛ بدون امتیازدهی خودکار']},
    {id:'personal',name:'زندگی شخصی و ذهن',desc:'تصمیم‌ها، ارزش‌ها، عادت‌ها و تعادل فردی',scope:'جهت زندگی، آرامش، عادت‌ها و تصمیم‌های فردی',group:'life',inputs:['هدف و ارزش','تصمیم و گزینه‌ها','عادت و مانع','بازتاب و تاریخ مرور'],outputs:['تصمیم روشن','اقدام بعدی','عادت قابل پیگیری']},
    {id:'network',name:'شبکه و حضور دیجیتال',desc:'GitHub، LinkedIn، X، Telegram، Portfolio و ارتباطات',scope:'اعتبار حرفه‌ای، انتشار، ارتباط و جامعه',group:'relationships',inputs:['پلتفرم و پروفایل','محتوا/انتشار','ارتباط و پیگیری','بازخورد و نتیجه قابل مشاهده'],outputs:['به‌روزرسانی حضور دیجیتال','محتوای منتشرشده','پیگیری ارتباط حرفه‌ای']},
    {id:'learning',name:'یادگیری و گواهی‌ها',desc:'دوره‌ها، مسیرهای تخصصی و مدارک حرفه‌ای',scope:'برنامه یادگیری، ارزیابی مهارت و شواهد توانمندی',group:'skills',inputs:['مهارت هدف','دوره و منبع','تمرین و زمان مطالعه','ارزیابی و مدرک'],outputs:['شواهد مهارت','برنامه تمرین بعدی','گواهی/خروجی قابل راستی‌آزمایی']},
    {id:'operations',name:'زندگی روزمره و عملیات',desc:'کارهای خانه، خرید، امور جاری، قرارها و نگهداری',scope:'کارهای کوچک، تکرارشونده و تعهدهای روزانه',group:'life',inputs:['کار یا قرار','تکرار و موعد','مکان/منبع در صورت نیاز','وضعیت انجام'],outputs:['چک‌لیست تکمیل‌شده','یادآور یا time block','کار بعدی یا زمان نگهداری']}
  ].map(item => Object.freeze({...item,inputs:Object.freeze(item.inputs),outputs:Object.freeze(item.outputs)})));

  const DEFAULT_SETTINGS = Object.freeze({
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    theme: 'turquoise',
    timeZone: DEFAULT_TIME_ZONE,
    notifications: Object.freeze({
      enabled: true,
      categories: Object.freeze({critical:true,reminders:true,daily:true,insights:true,progress:true,reviews:true,strategic:true}),
      dailyCheckinTime: '20:30',
      weeklyReviewDay: 6,
      quietHours: Object.freeze({enabled:false,start:'23:00',end:'08:00'}),
      priorities: Object.freeze({critical:100,reminders:60,daily:50,insights:55,progress:20,reviews:40,strategic:70}),
      channels: Object.freeze({inApp:true,browser:false})
    })
  });

  const KPI_DEFINITIONS = Object.freeze([
    {id:'now_count',source:'tasks.lane',formula:'count(open task where lane=now)',meaning:'تعداد کارهای فعال NOW؛ سقف ۳'},
    {id:'done_today',source:'taskHistory + tasks.completedAt',formula:'count(completed event on local today; legacy completedAt only when no matching event exists)',meaning:'تکمیل ثبت‌شده امروز؛ بدون رویداد تکراری'},
    {id:'inbox_count',source:'tasks.lane',formula:'count(open task where lane=inbox)',meaning:'ورودی‌های بررسی‌نشده'},
    {id:'open_tasks',source:'tasks.done',formula:'count(task where done=false)',meaning:'کل کارهای باز'},
    {id:'focus_ratio',source:'tasks.completedAt + tasks.lane',formula:'doneToday / (doneToday + openNow) * 100; null when denominator=0',meaning:'نسبت snapshot؛ معیار تکمیل برنامه یا بهره‌وری نیست'},
    {id:'active_projects',source:'projects.status',formula:'count(project where status=active)',meaning:'پروژه‌های فعال'},
    {id:'tracked_domains',source:'domains.status/priority/notes',formula:'count(domain with a non-empty user-entered status, priority or notes)',meaning:'حوزه‌های واقعاً پیکربندی‌شده؛ نبود داده Unknown است'},
    {id:'notes_reviews',source:'notes + reviews',formula:'count(notes)+count(reviews)',meaning:'یادداشت‌ها و مرورهای ثبت‌شده'},
    {id:'task_distribution',source:'tasks.lane/done',formula:'count per inbox/now/next/someday/done lane',meaning:'نمودار توزیع صف اجرا'},
    {id:'project_distribution',source:'projects.status',formula:'count per active/paused/idea/done status',meaning:'نمودار وضعیت پروژه‌ها'},
    {id:'upcoming_commitments',source:'tasks.due + events.date',formula:'next 4 open tasks with due>=today and next 4 events with date>=today; merge and take first 5',meaning:'تعهدهای آینده؛ موعدهای گذشته در overdue count جدا هستند'},
    {id:'overdue_tasks',source:'tasks.done + tasks.due',formula:'count(open task where due < local today)',meaning:'موعدهای عقب‌افتادهٔ هنوز باز'},
    {id:'period_created',source:'taskHistory.created + tasks.createdAt',formula:'count unique create events within the selected inclusive date range; legacy task.createdAt is a fallback only when no matching event exists',meaning:'کارهای ایجادشده در بازه'},
    {id:'period_completed',source:'taskHistory.completed + tasks.completedAt',formula:'count completion events within the selected inclusive date range; legacy completedAt is a fallback only when no matching event exists',meaning:'کارهای تکمیل‌شده در بازه'},
    {id:'completion_trend',source:'taskHistory.completed + tasks.completedAt',formula:'daily count of completion events across the selected inclusive date range',meaning:'روند تکمیل روزانه؛ روزهای بدون رویداد صفر محاسبه می‌شوند'},
    {id:'milestone_progress',source:'projects.phases.status',formula:'completed project phases / all explicitly defined phases * 100; null when no project phases exist',meaning:'پیشرفت فقط برای milestoneهای واقعی ثبت‌شده'},
    {id:'domain_priority',source:'domains.priority/status/notes',formula:'configured domains sorted by priority high/medium/low, show first 6',meaning:'اولویت حوزه‌های دارای داده'},
    {id:'system_health',source:'tasks.area + projects.status + events + notes/reviews',formula:'unassigned open tasks; paused projects; total events; notes+reviews',meaning:'چک‌لیست سلامت داده و کار'}
  ].map(Object.freeze));

  const isRecord = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  const validTime = value => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(value || ''));
  const validDate = value => Boolean(Core.fromISO(value));
  const validHttpUrl = value => { const text=String(value||'').trim(),lower=text.toLowerCase(); return !/\s/.test(text)&&((lower.startsWith('https://')&&text.length>8)||(lower.startsWith('http://')&&text.length>7)); };
  const clone = value => JSON.parse(JSON.stringify(value));

  function validateSettings(value) {
    const errors=[];
    if(!isRecord(value)) return {valid:false,errors:['settings must be an object']};
    const version=Number(value.schemaVersion||0);
    if(!Number.isInteger(version)||version<0) errors.push('settings schemaVersion must be a non-negative integer');
    if(version>SETTINGS_SCHEMA_VERSION) errors.push('settings schema is newer than this application');
    if(value.theme!==undefined&&!THEMES.includes(value.theme)) errors.push('settings theme is invalid');
    if(value.timeZone!==undefined&&!Core.validTimeZone(value.timeZone)) errors.push('settings timeZone must be a valid IANA identifier');
    const n=value.notifications;
    if(n!==undefined&&!isRecord(n)) errors.push('settings notifications must be an object');
    if(isRecord(n)){
      if(n.enabled!==undefined&&typeof n.enabled!=='boolean') errors.push('notifications.enabled must be boolean');
      if(n.dailyCheckinTime!==undefined&&!validTime(n.dailyCheckinTime)) errors.push('notifications.dailyCheckinTime must be HH:mm');
      if(n.weeklyReviewDay!==undefined&&(!Number.isInteger(n.weeklyReviewDay)||n.weeklyReviewDay<0||n.weeklyReviewDay>6)) errors.push('notifications.weeklyReviewDay must be 0..6');
      if(n.categories!==undefined&&!isRecord(n.categories)) errors.push('notifications.categories must be an object');
      if(isRecord(n.categories)) for(const key of NOTIFICATION_CATEGORIES) if(n.categories[key]!==undefined&&typeof n.categories[key]!=='boolean') errors.push('notifications.categories.'+key+' must be boolean');
      if(n.priorities!==undefined&&!isRecord(n.priorities)) errors.push('notifications.priorities must be an object');
      if(isRecord(n.priorities)) for(const key of NOTIFICATION_CATEGORIES) if(n.priorities[key]!==undefined&&(!Number.isFinite(n.priorities[key])||n.priorities[key]<0||n.priorities[key]>100)) errors.push('notifications.priorities.'+key+' must be 0..100');
      if(n.channels!==undefined&&!isRecord(n.channels)) errors.push('notifications.channels must be an object');
      if(isRecord(n.channels)) for(const key of ['inApp','browser']) if(n.channels[key]!==undefined&&typeof n.channels[key]!=='boolean') errors.push('notifications.channels.'+key+' must be boolean');
      if(n.quietHours!==undefined&&!isRecord(n.quietHours)) errors.push('notifications.quietHours must be an object');
      if(isRecord(n.quietHours)){
        if(n.quietHours.enabled!==undefined&&typeof n.quietHours.enabled!=='boolean') errors.push('notifications.quietHours.enabled must be boolean');
        if(n.quietHours.start!==undefined&&!validTime(n.quietHours.start)) errors.push('notifications.quietHours.start must be HH:mm');
        if(n.quietHours.end!==undefined&&!validTime(n.quietHours.end)) errors.push('notifications.quietHours.end must be HH:mm');
      }
    }
    return {valid:errors.length===0,errors};
  }

  function normalizeSettings(raw) {
    if(!isRecord(raw)) raw={};
    const version=Number(raw.schemaVersion||0);
    if(!Number.isInteger(version)||version<0) throw new TypeError('Unsupported settings schema version');
    if(version>SETTINGS_SCHEMA_VERSION) throw new Error('Settings were created by a newer K18OS schema');
    const incoming=isRecord(raw.notifications)?raw.notifications:raw;
    const base=DEFAULT_SETTINGS.notifications;
    const categories={...base.categories};
    const priorities={...base.priorities};
    for(const key of NOTIFICATION_CATEGORIES){
      if(incoming.categories&&typeof incoming.categories[key]==='boolean') categories[key]=incoming.categories[key];
      if(incoming.priorities&&Number.isFinite(Number(incoming.priorities[key]))) priorities[key]=Math.max(0,Math.min(100,Number(incoming.priorities[key])));
    }
    const normalized={
      schemaVersion:SETTINGS_SCHEMA_VERSION,
      theme:THEMES.includes(raw.theme)?raw.theme:DEFAULT_SETTINGS.theme,
      timeZone:Core.validTimeZone(raw.timeZone)?raw.timeZone:DEFAULT_SETTINGS.timeZone,
      notifications:{
        enabled:typeof incoming.enabled==='boolean'?incoming.enabled:base.enabled,
        categories,
        dailyCheckinTime:validTime(incoming.dailyCheckinTime)?incoming.dailyCheckinTime:base.dailyCheckinTime,
        weeklyReviewDay:Number.isInteger(incoming.weeklyReviewDay)&&incoming.weeklyReviewDay>=0&&incoming.weeklyReviewDay<=6?incoming.weeklyReviewDay:base.weeklyReviewDay,
        quietHours:{
          enabled:typeof incoming.quietHours?.enabled==='boolean'?incoming.quietHours.enabled:base.quietHours.enabled,
          start:validTime(incoming.quietHours?.start)?incoming.quietHours.start:base.quietHours.start,
          end:validTime(incoming.quietHours?.end)?incoming.quietHours.end:base.quietHours.end
        },
        priorities,
        channels:{
          inApp:typeof incoming.channels?.inApp==='boolean'?incoming.channels.inApp:base.channels.inApp,
          browser:typeof incoming.channels?.browser==='boolean'?incoming.channels.browser:base.channels.browser
        }
      }
    };
    return normalized;
  }

  // One validator per collection: these are the field rules for a single
  // record type, kept apart so the loop below only holds what every record
  // shares (object-ness, a stable id, no duplicates).
  const STABLE_ID_COLLECTIONS = [
    'tasks', 'projects', 'domains', 'domainEntries', 'events', 'timeBlocks',
    'teams', 'taskHistory', 'plans'
  ];

  const COLLECTION_RULES = {
    tasks: validateTaskRecord,
    taskHistory: validateTaskHistoryRecord,
    projects: validateProjectRecord,
    domains: validateDomainRecord,
    domainEntries: validateDomainEntryRecord,
    events: validateEventRecord,
    timeBlocks: validateTimeBlockRecord,
    reviews: validateReviewRecord,
    plans: validatePlanRecord,
    teams: validateTeamRecord
  };

  function validateTaskRecord(item,index,errors){
    if(!String(item.title||'').trim()) errors.push('tasks['+index+'] requires a title');
    if(!TASK_LANES.includes(item.lane)) errors.push('tasks['+index+'] has an invalid lane');
    if(typeof item.done!=='boolean') errors.push('tasks['+index+'].done must be boolean');
    if(!TASK_STATUSES.includes(item.status)) errors.push('tasks['+index+'] has an invalid status');
    if(!TASK_RECURRENCES.includes(item.repeat)) errors.push('tasks['+index+'] has an invalid recurrence');
    if(!Array.isArray(item.tags)) errors.push('tasks['+index+'].tags must be an array');
    else if(item.tags.length>12||item.tags.some(tag=>typeof tag!=='string'||!tag.trim()||tag.length>40)) errors.push('tasks['+index+'].tags contains an invalid value');
    if(item.due&&!validDate(item.due)) errors.push('tasks['+index+'].due must be a valid ISO date');
    if(item.repeatUntil&&(!validDate(item.repeatUntil)||!validDate(item.due)||item.repeatUntil<item.due)) errors.push('tasks['+index+'].repeatUntil must be on/after the due date');
    if(item.time&&!validTime(item.time)) errors.push('tasks['+index+'].time must be HH:mm');
    if(item.order!==undefined&&item.order!==null&&(!Number.isInteger(item.order)||item.order<0)) errors.push('tasks['+index+'].order must be a non-negative integer or null');
    if(item.projectId!==undefined&&typeof item.projectId!=='string') errors.push('tasks['+index+'].projectId must be a string');
    if(item.phaseId!==undefined&&typeof item.phaseId!=='string') errors.push('tasks['+index+'].phaseId must be a string');
    if(item.area!==undefined&&typeof item.area!=='string') errors.push('tasks['+index+'].area must be a string');
    if(item.done&&item.status!=='done') errors.push('tasks['+index+'] completed state must use status=done');
    if(!item.done&&item.status==='done') errors.push('tasks['+index+'] status=done requires done=true');
  }

  function validateTaskHistoryRecord(item,index,errors){
    if(!String(item.taskId||'').trim()) errors.push('taskHistory['+index+'] requires taskId');
    if(!String(item.title||'').trim()) errors.push('taskHistory['+index+'] requires a title snapshot');
    if(!TASK_HISTORY_ACTIONS.includes(item.action)) errors.push('taskHistory['+index+'] has an invalid action');
    if(!validDate(item.date)) errors.push('taskHistory['+index+'] requires a valid local ISO date');
    if(typeof item.at!=='string'||!Number.isFinite(Date.parse(item.at))) errors.push('taskHistory['+index+'] requires a valid timestamp');
    if(!isRecord(item.changes)) errors.push('taskHistory['+index+'].changes must be an object');
  }

  function validateProjectRecord(item,index,errors){
    if(!String(item.name||'').trim()) errors.push('projects['+index+'] requires a name');
    if(!PROJECT_STATUSES.includes(item.status)) errors.push('projects['+index+'] has an invalid status');
    if(item.phases!==undefined&&!Array.isArray(item.phases)) errors.push('projects['+index+'].phases must be an array');
    if(ProjectEngine){const result=ProjectEngine.validateProject(item);if(!result.valid)errors.push(...result.errors.map(error=>'projects['+index+']: '+error));}
    if(Array.isArray(item.phases)) item.phases.forEach((phase,pIndex)=>{
      if(!isRecord(phase)||!String(phase.id||'').trim()||!String(phase.title||'').trim()) errors.push('projects['+index+'].phases['+pIndex+'] requires id and title');
      if(isRecord(phase)&&!['planned','active','blocked','done'].includes(phase.status)) errors.push('phase status must be planned/active/blocked/done');
      if(isRecord(phase)&&!Number.isInteger(phase.order)) errors.push('phase order must be an integer');
      if(isRecord(phase)&&phase.dependencies!==undefined&&!Array.isArray(phase.dependencies)) errors.push('phase dependencies must be an array');
      if(isRecord(phase)&&phase.deliverables!==undefined&&!Array.isArray(phase.deliverables)) errors.push('phase deliverables must be an array');
    });
  }

  function validateDomainRecord(item,index,errors){
    if(!String(item.name||'').trim()) errors.push('domains['+index+'] requires a name');
    if(item.taxonomyId!==undefined&&item.taxonomyId!==''&&!DOMAIN_REGISTRY.some(domain=>domain.id===item.taxonomyId)) errors.push('domains['+index+'].taxonomyId references an unknown canonical domain');
  }

  function validateDomainEntryRecord(item,index,errors){
    if(typeof item.domainId!=='string'||!item.domainId.trim()) errors.push('domainEntries['+index+'].domainId is required');
    if(!validDate(item.recordedAt)) errors.push('domainEntries['+index+'].recordedAt must be a valid ISO date');
    if(!DOMAIN_ENTRY_TYPES.includes(item.valueType)) errors.push('domainEntries['+index+'].valueType is invalid');
    if(!DOMAIN_ENTRY_SOURCES.includes(item.sourceType)) errors.push('domainEntries['+index+'].sourceType is invalid');
    if(item.sourceType!=='objective_metric'&&item.valueType!=='text') errors.push('self-assessment and qualitative observations must remain text until a scoring rubric is approved');
    if(typeof item.value!=='string'||!item.value.trim()||item.value.length>2000) errors.push('domainEntries['+index+'].value must be a non-empty string of at most 2000 characters');
    if(['number','duration','currency','percentage'].includes(item.valueType)){
      if(!Number.isFinite(Number(item.value))) errors.push('domainEntries['+index+'].value must be numeric for its valueType');
      if(typeof item.unit!=='string'||!item.unit.trim()||item.unit.length>40) errors.push('domainEntries['+index+'].unit is required for numeric values');
    } else if(item.unit!==undefined&&(typeof item.unit!=='string'||item.unit.length>40)) errors.push('domainEntries['+index+'].unit must be at most 40 characters');
    if(item.valueType==='date'&&!validDate(item.value)) errors.push('domainEntries['+index+'].value must be a valid ISO date');
    if(item.valueType==='boolean'&&!['true','false'].includes(item.value)) errors.push('domainEntries['+index+'].value must be true or false');
    if(item.note!==undefined&&(typeof item.note!=='string'||item.note.length>2000)) errors.push('domainEntries['+index+'].note must be at most 2000 characters');
    if(item.evidenceUri!==undefined&&(typeof item.evidenceUri!=='string'||item.evidenceUri.length>2048||(item.evidenceUri&&!validHttpUrl(item.evidenceUri)))) errors.push('domainEntries['+index+'].evidenceUri must be an HTTP(S) URL');
    if(item.sourceType==='objective_metric'&&!String(item.note||'').trim()&&!String(item.evidenceUri||'').trim()) errors.push('domainEntries['+index+'] objective metrics require a note or evidence URL');
    if(typeof item.createdAt!=='string'||!Number.isFinite(Date.parse(item.createdAt))) errors.push('domainEntries['+index+'].createdAt must be a valid timestamp');
  }

  function validateEventRecord(item,index,errors){
    if(!String(item.title||'').trim()) errors.push('events['+index+'] requires a title');
    if(!validDate(item.date)) errors.push('events['+index+'] requires a valid ISO date');
    if(!validTime(item.time)) errors.push('events['+index+'] requires a valid HH:mm time');
    if(!Number.isFinite(Number(item.duration))||Number(item.duration)<15||Number(item.duration)>720) errors.push('events['+index+'] duration must be 15..720 minutes');
    if(item.repeat!==undefined&&!['none','weekly'].includes(item.repeat)) errors.push('events['+index+'] has an invalid recurrence');
    if(item.timeZone!==undefined&&!Core.validTimeZone(item.timeZone)) errors.push('events['+index+'].timeZone must be a valid IANA identifier');
    if(item.dstDisambiguation!==undefined&&!['ask','earlier','later'].includes(item.dstDisambiguation)) errors.push('events['+index+'].dstDisambiguation is invalid');
  }

  function validateTimeBlockRecord(item,index,errors){
    if(!String(item.title||'').trim()) errors.push('timeBlocks['+index+'] requires a title');
    const instant=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)&&validDate(value.slice(0,10))&&Number.isFinite(Date.parse(value));
    if(!instant(item.startAt)||!instant(item.endAt)||Date.parse(item.endAt)<=Date.parse(item.startAt)) errors.push('timeBlocks['+index+'] requires an ordered absolute ISO interval');
    else if(Date.parse(item.endAt)-Date.parse(item.startAt)>86400000) errors.push('timeBlocks['+index+'] cannot exceed 24 hours');
    if(!Core.validTimeZone(item.timeZone)) errors.push('timeBlocks['+index+'].timeZone must be a valid IANA identifier');
    if(!['work','study','health','project','personal','other'].includes(item.category)) errors.push('timeBlocks['+index+'] has an invalid category');
    if(item.actualMinutesRecorded!==true&&item.actualMinutesRecorded!==false) errors.push('timeBlocks['+index+'].actualMinutesRecorded must be boolean');
    if(item.actualMinutesRecorded===true&&(!Number.isInteger(item.actualMinutes)||item.actualMinutes<0||item.actualMinutes>1440)) errors.push('timeBlocks['+index+'].actualMinutes must be 0..1440 when recorded');
    if(item.actualMinutesRecorded===false&&item.actualMinutes!==null&&item.actualMinutes!==undefined) errors.push('timeBlocks['+index+'] cannot contain unrecorded actual minutes');
    if(item.taskId!==undefined&&typeof item.taskId!=='string') errors.push('timeBlocks['+index+'].taskId must be a string');
    if(item.projectId!==undefined&&typeof item.projectId!=='string') errors.push('timeBlocks['+index+'].projectId must be a string');
    if(item.notes!==undefined&&(typeof item.notes!=='string'||item.notes.length>2000)) errors.push('timeBlocks['+index+'].notes must be at most 2000 characters');
    if(typeof item.createdAt!=='string'||!Number.isFinite(Date.parse(item.createdAt))) errors.push('timeBlocks['+index+'].createdAt must be a valid timestamp');
    if(typeof item.updatedAt!=='string'||!Number.isFinite(Date.parse(item.updatedAt))) errors.push('timeBlocks['+index+'].updatedAt must be a valid timestamp');
  }

  function validateReviewRecord(item,index,errors){
    // A legacy review may carry no domain id; the old loop skipped those records
    // entirely, so keep the same rule now that the body is its own function.
    if(!item.domainId) return;
    if(typeof item.domainId!=='string'||!item.domainId.trim()) errors.push('reviews['+index+'].domainId must be a non-empty string');
    if(!['weekly','monthly'].includes(item.period)) errors.push('reviews['+index+'].period must be weekly or monthly');
    if(!validDate(item.date)) errors.push('reviews['+index+'].date must be a valid ISO date');
    if(typeof item.createdAt!=='string'||!Number.isFinite(Date.parse(item.createdAt))) errors.push('reviews['+index+'].createdAt must be a valid timestamp');
    const fields=['wins','blocks','decision','nextAction','evidence'];
    for(const field of fields) if(item[field]!==undefined&&(typeof item[field]!=='string'||item[field].length>2000)) errors.push('reviews['+index+'].'+field+' must be at most 2000 characters');
    if(!fields.some(field=>String(item[field]||'').trim())) errors.push('reviews['+index+'] requires real evidence or a decision');
  }

  function validatePlanRecord(item,index,errors){
    if(!String(item.title||'').trim()) errors.push('plans['+index+'] requires a title');
    if(!['active','paused','done','archived'].includes(item.status)) errors.push('plans['+index+'] has an invalid status');
    if(item.startDate&&!validDate(item.startDate)) errors.push('plans['+index+'].startDate must be a valid ISO date');
    if(item.endDate&&!validDate(item.endDate)) errors.push('plans['+index+'].endDate must be a valid ISO date');
    if(item.startDate&&item.endDate&&item.endDate<item.startDate) errors.push('plans['+index+'] ends before it starts');
    if(item.phases!==undefined&&!Array.isArray(item.phases)) errors.push('plans['+index+'].phases must be an array');
    if(Array.isArray(item.phases)) item.phases.forEach((phase,pIndex)=>{
      if(!isRecord(phase)||!String(phase.id||'').trim()||!String(phase.title||'').trim()) errors.push('plans['+index+'].phases['+pIndex+'] requires id and title');
      if(isRecord(phase)&&!['planned','active','blocked','done'].includes(phase.status)) errors.push('plan phase status must be planned/active/blocked/done');
      if(isRecord(phase)&&!Number.isInteger(phase.order)) errors.push('plan phase order must be an integer');
      if(isRecord(phase)&&phase.startDate&&!validDate(phase.startDate)) errors.push('plan phase startDate must be a valid ISO date');
      if(isRecord(phase)&&phase.endDate&&!validDate(phase.endDate)) errors.push('plan phase endDate must be a valid ISO date');
      if(isRecord(phase)&&phase.startDate&&phase.endDate&&phase.endDate<phase.startDate) errors.push('plan phase ends before it starts');
    });
  }

  function validateTeamRecord(item,index,errors){
    if(!String(item.name||'').trim()) errors.push('teams['+index+'] requires a name');
  }

  function validateWorkspace(value) {
    const errors=[];
    if(!isRecord(value)) return {valid:false,errors:['workspace must be an object']};
    const version=Number(value.schemaVersion||0);
    if(!Number.isInteger(version)||version<0) errors.push('schemaVersion must be a non-negative integer');
    if(version>CURRENT_SCHEMA_VERSION) errors.push('workspace schema is newer than this application');
    const strict=version>=CURRENT_SCHEMA_VERSION;
    for(const key of COLLECTIONS) if(value[key]!==undefined&&!Array.isArray(value[key])) errors.push(key+' must be an array');
    for(const key of REQUIRED) if(!Array.isArray(value[key])) errors.push(key+' is required and must be an array');
    if(strict) for(const key of COLLECTIONS) if(!Array.isArray(value[key])) errors.push(key+' is required for schema v9');
    for(const key of COLLECTIONS) if(Array.isArray(value[key])){
      const seen=new Set();
      value[key].forEach((item,index)=>{
        if(!isRecord(item)){errors.push(key+'['+index+'] must be an object');return;}
        const id=String(item.id||'').trim();
        if(id&&seen.has(id)) errors.push(key+' contains duplicate id: '+id);
        if(id) seen.add(id);
        if(!strict)return;
        if(STABLE_ID_COLLECTIONS.includes(key)&&!id) errors.push(key+'['+index+'] requires a stable id');
        COLLECTION_RULES[key]?.(item,index,errors);
      });
    }
    if(strict&&Array.isArray(value.tasks)&&Array.isArray(value.projects)&&Array.isArray(value.timeBlocks)){
      const projects=new Map(value.projects.map(project=>[project.id,project]));
      // Registry entries are metadata, not user records. A review must point to an explicitly
      // created canonical or custom domain (by record ID or preserved taxonomy ID).
      const knownDomainIds=new Set(Array.isArray(value.domains)?value.domains.flatMap(domain=>[domain.id,domain.taxonomyId].filter(Boolean)):[]);
      const taxonomyKeys=new Set();
      (Array.isArray(value.domains)?value.domains:[]).forEach((domain,index)=>{
        const taxonomyId=domain.taxonomyId||(DOMAIN_REGISTRY.some(item=>item.id===domain.id)?domain.id:'');
        if(taxonomyId){if(taxonomyKeys.has(taxonomyId))errors.push('domains['+index+'] duplicates canonical taxonomy ID: '+taxonomyId);taxonomyKeys.add(taxonomyId);}
      });
      const reviewKeys=new Set();
      (Array.isArray(value.reviews)?value.reviews:[]).forEach((review,index)=>{if(!review.domainId)return;if(!knownDomainIds.has(review.domainId))errors.push('reviews['+index+'].domainId references an unknown domain');const key=[review.domainId,review.period,review.date].join('|');if(reviewKeys.has(key))errors.push('duplicate domain review for the same domain, period and date');reviewKeys.add(key);});
      (Array.isArray(value.domainEntries)?value.domainEntries:[]).forEach((entry,index)=>{if(!knownDomainIds.has(entry.domainId))errors.push('domainEntries['+index+'].domainId references an unknown domain');});
      const taskIds=new Set(value.tasks.map(task=>task.id));
      value.timeBlocks.forEach((block,index)=>{if(block.taskId&&!taskIds.has(block.taskId))errors.push('timeBlocks['+index+'].taskId references a missing task');if(block.projectId&&!projects.has(block.projectId))errors.push('timeBlocks['+index+'].projectId references a missing project');});
      value.tasks.forEach((task,index)=>{if(task.phaseId){const project=projects.get(task.projectId);if(!project||!Array.isArray(project.phases)||!project.phases.some(phase=>phase.id===task.phaseId))errors.push('tasks['+index+'].phaseId must reference a phase in its linked project');}});
      // A plan label is only meaningful when the plan still exists. Records
      // without a label are valid; dangling labels are not.
      const plans=new Map((Array.isArray(value.plans)?value.plans:[]).map(plan=>[plan.id,plan]));
      for(const collection of ['tasks','projects','domains','events','notes','timeBlocks']){
        const records=Array.isArray(value[collection])?value[collection]:[];
        records.forEach((record,index)=>{
          if(!record.planId) return;
          const plan=plans.get(record.planId);
          if(!plan) { errors.push(collection+'['+index+'].planId references a missing plan'); return; }
          if(record.planPhaseId && !(Array.isArray(plan.phases)?plan.phases:[]).some(phase=>phase.id===record.planPhaseId)) errors.push(collection+'['+index+'].planPhaseId references a missing plan phase');
        });
      }
    }
    if(value.__k18osLocalData!==undefined){
      if(!isRecord(value.__k18osLocalData)) errors.push('__k18osLocalData must be an object');
      else for(const [key,item] of Object.entries(value.__k18osLocalData)) if(typeof item!=='string') errors.push('__k18osLocalData.'+key+' must be a string');
    }
    if(strict&&value.settings!==undefined){
      const settings=validateSettings(value.settings);
      if(!settings.valid) errors.push(...settings.errors.map(error=>'settings: '+error));
    }
    return {valid:errors.length===0,errors};
  }

  function normalizeWorkspace(raw,defaults) {
    if(!isRecord(raw)) throw new TypeError('Workspace must be a plain object');
    const version=Number(raw.schemaVersion||0);
    if(!Number.isInteger(version)||version<0) throw new TypeError('Unsupported workspace schema version');
    if(version>CURRENT_SCHEMA_VERSION) throw new Error('Backup was created by a newer K18OS schema');
    // Each schema gate lists exactly the collections that schema introduced.
    // Deriving them from COLLECTIONS would make every later addition retroactively
    // mandatory for old snapshots and break their migration.
    const schemaV7Collections=['tasks','projects','domains','events','timeBlocks','reviews','notes','teams','taskHistory'];
    const schemaV8Collections=schemaV7Collections.concat('domainEntries');
    const schemaV9Collections=schemaV8Collections.concat('plans');
    if(version>=7) for(const key of schemaV7Collections) if(!Array.isArray(raw[key])) throw new Error('Schema-v7 workspace requires '+key+' to be an array');
    if(version>=8) for(const key of schemaV8Collections) if(!Array.isArray(raw[key])) throw new Error('Schema-v8 workspace requires '+key+' to be an array');
    if(version>=9) for(const key of schemaV9Collections) if(!Array.isArray(raw[key])) throw new Error('Schema-v9 workspace requires '+key+' to be an array');
    const normalized=Core.normaliseState(raw,defaults);
    normalized.schemaVersion=CURRENT_SCHEMA_VERSION;
    normalized.projects=normalized.projects.map(project=>{
      if(!isRecord(project)) return project;
      const next={...project,status:project.status===undefined?'idea':project.status};
      if(Array.isArray(project.phases)) next.phases=project.phases.map((phase,index)=>isRecord(phase)?{...phase,status:phase.status||'planned',order:Number.isInteger(phase.order)?phase.order:index,dependencies:Array.isArray(phase.dependencies)?phase.dependencies:[],deliverables:Array.isArray(phase.deliverables)?phase.deliverables:[]}:phase);
      return next;
    });
    normalized.timeBlocks=(Array.isArray(raw.timeBlocks)?raw.timeBlocks:[]).map(item=>isRecord(item)?{...item,id:String(item.id||''),title:String(item.title||''),taskId:String(item.taskId||''),projectId:String(item.projectId||''),actualMinutesRecorded:item.actualMinutesRecorded===true,actualMinutes:item.actualMinutesRecorded===true?item.actualMinutes:null,notes:String(item.notes||'')}:item);
    normalized.domainEntries=(Array.isArray(raw.domainEntries)?raw.domainEntries:[]).map(item=>isRecord(item)?{...item,id:String(item.id||''),domainId:String(item.domainId||''),recordedAt:String(item.recordedAt||''),valueType:String(item.valueType||''),sourceType:String(item.sourceType||''),value:String(item.value??''),unit:String(item.unit||''),note:String(item.note||''),evidenceUri:String(item.evidenceUri||''),createdAt:String(item.createdAt||'')}:item);
    const planList=Array.isArray(raw.plans)?raw.plans:[];
    normalized.plans=planList.map((item,index)=>PlanEngine?PlanEngine.normalizePlan(item,index):item);
    // Removed plans must not resurrect from a stale device snapshot, so every
    // plan keeps a stable string identity before it reaches the validator.
    normalized.plans=normalized.plans.map(plan=>({...plan,id:String(plan?.id||''),title:String(plan?.title||''),createdAt:String(plan?.createdAt||''),updatedAt:String(plan?.updatedAt||'')}));
    normalized.tasks=normalized.tasks.map(task=>({
      ...Core.normaliseTask(task),
      status:task.done||task.lane==='done'?'done':TASK_STATUSES.includes(task.status)?task.status:'todo'
    }));
    normalized.taskHistory=(Array.isArray(raw.taskHistory)?raw.taskHistory:[]).map(item=>{
      if(!isRecord(item)) return item;
      return {
        ...item,
        id:String(item.id||''),
        taskId:String(item.taskId||''),
        title:String(item.title||''),
        action:String(item.action||''),
        date:String(item.date||''),
        at:String(item.at||''),
        changes:isRecord(item.changes)?item.changes:{}
      };
    });
    if(ProjectEngine) normalized.projects=normalized.projects.map(project=>ProjectEngine.normalizeProject(project));
    if(raw.settings!==undefined) normalized.settings=normalizeSettings(raw.settings);
    const validation=validateWorkspace(normalized);
    if(!validation.valid) throw new Error('Invalid K18OS workspace: '+validation.errors.join('; '));
    return normalized;
  }

  function calculateHomeMetrics(workspace,today=Core.localISO(),rangeOptions={}) {
    const tasks=Array.isArray(workspace?.tasks)?workspace.tasks:[];
    const projects=Array.isArray(workspace?.projects)?workspace.projects:[];
    const domains=Array.isArray(workspace?.domains)?workspace.domains:[];
    const events=Array.isArray(workspace?.events)?workspace.events:[];
    const notes=Array.isArray(workspace?.notes)?workspace.notes:[];
    const reviews=Array.isArray(workspace?.reviews)?workspace.reviews:[];
    const taskHistory=Array.isArray(workspace?.taskHistory)?workspace.taskHistory:[];
    const openTasks=tasks.filter(task=>!task.done);
    // V6.1.6: manual rank decides the order inside a lane. A record that has never
    // been moved keeps falling back to its last-change time, so imported data still
    // shows a sensible order before the owner's first drag.
    const laneOrder=(a,b)=>{
      const aRank=Number.isInteger(a.order)?a.order:null;
      const bRank=Number.isInteger(b.order)?b.order:null;
      if(aRank!==null&&bRank!==null&&aRank!==bRank)return aRank-bRank;
      if(aRank!==null&&bRank===null)return -1;
      if(aRank===null&&bRank!==null)return 1;
      return String(b.updatedAt||b.createdAt||'').localeCompare(String(a.updatedAt||a.createdAt||''));
    };
    const nowTasks=openTasks.filter(task=>task.lane==='now').sort(laneOrder);
    const nextTasks=openTasks.filter(task=>task.lane==='next').sort(laneOrder);
    const inboxTasks=openTasks.filter(task=>task.lane==='inbox');
    const doneTodayEvents=taskHistory.filter(item=>item.action==='completed'&&item.date===today);
    const doneTodayFallback=tasks.filter(task=>task.done&&task.completedAt===today&&!doneTodayEvents.some(item=>item.taskId===task.id));
    const doneToday=doneTodayEvents.length+doneTodayFallback.length;
    const activeProjects=projects.filter(project=>project.status==='active');
    const trackedDomains=domains.filter(domain=>String(domain.status||'').trim()||String(domain.priority||'').trim()||String(domain.notes||'').trim());
    const focusBase=doneToday+nowTasks.length;
    const focusPercent=focusBase?Math.min(100,Math.round(doneToday/focusBase*100)):null;
    const taskDistribution=[
      {id:'inbox',label:'ورودی',value:inboxTasks.length},
      {id:'now',label:'NOW',value:nowTasks.length},
      {id:'next',label:'NEXT',value:openTasks.filter(task=>task.lane==='next').length},
      {id:'someday',label:'SOMEDAY',value:openTasks.filter(task=>task.lane==='someday').length},
      {id:'done',label:'انجام‌شده',value:tasks.filter(task=>task.done).length}
    ];
    // Every task is classified by the life domain it is filed under, completed ones included,
    // so a slice always matches the list its drill-down opens. A task whose area was never set
    // (or whose domain was deleted) is grouped under the empty id, so the chart never invents
    // a category the user did not choose.
    const domainNames=new Map(domains.map(domain=>[domain.id,String(domain.name||'').trim()||'حوزهٔ بی‌نام']));
    const categoryCounts=new Map();
    for(const task of tasks){
      const id=task.area&&domainNames.has(task.area)?task.area:'';
      categoryCounts.set(id,(categoryCounts.get(id)||0)+1);
    }
    const domainRank=id=>{const index=domains.findIndex(domain=>domain.id===id);return index<0?Number.MAX_SAFE_INTEGER:index;};
    const taskCategoryDistribution=[...categoryCounts.entries()]
      .map(([id,value])=>({id,label:id?domainNames.get(id):'بدون حوزه',value}))
      .sort((a,b)=>b.value-a.value||domainRank(a.id)-domainRank(b.id));
    const taskStatusDistribution=[
      {id:'todo',label:'برای انجام',value:openTasks.filter(task=>(task.status||'todo')==='todo').length},
      {id:'in_progress',label:'در حال انجام',value:openTasks.filter(task=>task.status==='in_progress').length},
      {id:'blocked',label:'مسدود',value:openTasks.filter(task=>task.status==='blocked').length},
      {id:'done',label:'انجام‌شده',value:tasks.filter(task=>task.done).length}
    ];
    const projectDistribution=[
      {id:'active',label:'فعال',value:projects.filter(project=>project.status==='active').length},
      {id:'paused',label:'متوقف',value:projects.filter(project=>project.status==='paused').length},
      {id:'idea',label:'ایده',value:projects.filter(project=>project.status==='idea').length},
      {id:'done',label:'تمام‌شده',value:projects.filter(project=>project.status==='done').length}
    ];
    const dueTasks=tasks.filter(task=>!task.done&&task.due&&task.due>=today).sort((a,b)=>a.due.localeCompare(b.due)).slice(0,4);
    const upcomingEvents=events.filter(event=>event.date>=today).sort((a,b)=>a.date.localeCompare(b.date)||String(a.time||'').localeCompare(String(b.time||''))).slice(0,4);
    const upcoming=[...dueTasks.map(task=>({id:task.id,source:'task',date:task.due,title:task.title,kind:'موعد کار'})),...upcomingEvents.map(event=>({id:event.id,source:'event',date:event.date,title:event.title,kind:'رویداد'}))]
      .sort((a,b)=>a.date.localeCompare(b.date)||String(a.title).localeCompare(String(b.title),'fa')).slice(0,5);
    const priorityOrder={بالا:0,متوسط:1,پایین:2};
    const configuredDomains=[...trackedDomains].sort((a,b)=>(priorityOrder[a.priority]??3)-(priorityOrder[b.priority]??3));
    const unassignedOpenTasks=openTasks.filter(task=>!task.area).length;
    const pausedProjects=projects.filter(project=>project.status==='paused').length;
    const overdueTasks=openTasks.filter(task=>validDate(task.due)&&task.due<today).sort((a,b)=>a.due.localeCompare(b.due));
    
    const rangeStart=validDate(rangeOptions?.start)?rangeOptions.start:today;
    const rangeEnd=validDate(rangeOptions?.end)?rangeOptions.end:today;
    const safeStart=rangeStart<=rangeEnd?rangeStart:rangeEnd;
    const safeEnd=rangeStart<=rangeEnd?rangeEnd:rangeStart;
    const rangeDates=[];
    let cursor=Core.fromISO(safeStart);
    const last=Core.fromISO(safeEnd);
    for(let index=0;cursor&&last&&cursor<=last&&index<366;index++){
      rangeDates.push(Core.localISO(cursor));
      cursor=Core.addDays(cursor,1);
    }
    const rangeSet=new Set(rangeDates);
    const rangeHistory=taskHistory.filter(item=>rangeSet.has(item.date));
    const createEvents=rangeHistory.filter(item=>item.action==='created'||item.action==='recurrence_created');
    const completionEvents=rangeHistory.filter(item=>item.action==='completed');
    const createdKeys=new Set(createEvents.map(item=>item.taskId+'|'+item.date));
    const completedKeys=new Set(completionEvents.map(item=>item.taskId+'|'+item.date));
    const createdFallback=tasks.filter(task=>{
      if(!task.id||!task.createdAt)return false;
      const createdAt=new Date(task.createdAt);
      if(!Number.isFinite(createdAt.getTime()))return false;
      const date=Core.localISO(createdAt);
      return rangeSet.has(date)&&!createdKeys.has(task.id+'|'+date);
    }).map(task=>({taskId:task.id,date:Core.localISO(new Date(task.createdAt)),title:task.title,legacy:true}));
    const completedFallback=tasks.filter(task=>{
      if(!task.id||!task.done||!validDate(task.completedAt))return false;
      return rangeSet.has(task.completedAt)&&!completedKeys.has(task.id+'|'+task.completedAt);
    }).map(task=>({taskId:task.id,date:task.completedAt,title:task.title,legacy:true}));
    const createdByDay=new Map(rangeDates.map(date=>[date,0]));
    const completedByDay=new Map(rangeDates.map(date=>[date,0]));
    for(const event of [...createEvents,...createdFallback]) createdByDay.set(event.date,(createdByDay.get(event.date)||0)+1);
    for(const event of [...completionEvents,...completedFallback]) completedByDay.set(event.date,(completedByDay.get(event.date)||0)+1);
    const createdCount=[...createdByDay.values()].reduce((sum,value)=>sum+value,0);
    const completedCount=[...completedByDay.values()].reduce((sum,value)=>sum+value,0);
    const completionTrend=rangeDates.map(date=>({date,value:completedByDay.get(date)||0}));
    const createdTrend=rangeDates.map(date=>({date,value:createdByDay.get(date)||0}));
    const milestoneProjects=projects.filter(project=>Array.isArray(project.phases)&&project.phases.length>0).map(project=>{
      const total=project.phases.length;
      const completed=project.phases.filter(phase=>phase.status==='done').length;
      return {id:project.id,name:project.name,total,completed,percent:Math.round(completed/total*100),phases:project.phases};
    });
    const totalMilestones=milestoneProjects.reduce((sum,item)=>sum+item.total,0);
    const completedMilestones=milestoneProjects.reduce((sum,item)=>sum+item.completed,0);
    const milestoneProgress=totalMilestones?Math.round(completedMilestones/totalMilestones*100):null;

    return {
      openTasks,nowTasks,nextTasks,inboxTasks,doneToday,activeProjects,trackedDomains,configuredDomains,focusPercent,
      taskDistribution,taskCategoryDistribution,taskStatusDistribution,projectDistribution,upcoming,notesReviewsCount:notes.length+reviews.length,
      overdueTasks,overdueTaskCount:overdueTasks.length,
      period:{
        start:safeStart,end:safeEnd,days:rangeDates.length,createdCount,completedCount,
        createdTrend,completionTrend,hasActivity:createdCount>0||completedCount>0,
        historyEventCount:rangeHistory.length
      },
      milestones:{projects:milestoneProjects,total:totalMilestones,completed:completedMilestones,progress:milestoneProgress},
      timeAllocation:null,
      health:{unassignedOpenTasks,pausedProjects,totalEvents:events.length,notesReviewsCount:notes.length+reviews.length}
    };
  }

    function mergeRecords(preferred = [], secondary = [], keyField = 'id') {
    const merged = new Map();
    for (const item of secondary) merged.set(item?.[keyField] || JSON.stringify(item), item);
    for (const item of preferred) merged.set(item?.[keyField] || JSON.stringify(item), item);
    return [...merged.values()];
  }

  // A plan phase is a row inside its plan, so a plain record merge lets the newest
  // whole-plan snapshot win and silently drops the phase the other device added.
  // Union the phase lists by id instead and let the preferred snapshot set the order.
  const MAX_MERGED_PHASES = 24;

  function mergePlanPhases(preferredPhases = [], secondaryPhases = []) {
    const base = Array.isArray(preferredPhases) ? preferredPhases : [];
    const other = Array.isArray(secondaryPhases) ? secondaryPhases : [];
    const merged = [];
    const seen = new Set();
    for (const phase of base.concat(other)) {
      const id = phase && typeof phase === 'object' ? String(phase.id || '') : '';
      if (!id || seen.has(id)) continue;
      seen.add(id);
      merged.push(phase);
      if (merged.length >= MAX_MERGED_PHASES) break;
    }
    if (merged.length === base.length) return base;
    return merged.map((phase, order) => ({ ...phase, order }));
  }

  function applyDeletionTombstones(workspace, tombstones = []) {
    const latest = new Map();
    const phaseLatest = new Map();
    const add = (collection, recordId, deletedAt) => {
      if (!['tasks','projects','events','timeBlocks','notes','domains','plans'].includes(collection) || !recordId) return;
      if (typeof deletedAt !== 'string' || !deletedAt.trim()) return;
      const timestamp = Date.parse(deletedAt);
      if (!Number.isFinite(timestamp)) return;
      const key = collection + ':' + String(recordId);
      if (timestamp > (latest.get(key) || 0)) latest.set(key, timestamp);
    };
    // Phase tombstones use recordId "<planId>:<phaseId>" because a phase id is only
    // unique inside its plan. They are permanent: a new phase always gets a new id.
    const addPhase = (recordId, deletedAt) => {
      const [planId, phaseId] = String(recordId || '').split(':');
      if (!planId || !phaseId) return;
      if (typeof deletedAt !== 'string' || !deletedAt.trim()) return;
      const timestamp = Date.parse(deletedAt);
      if (!Number.isFinite(timestamp)) return;
      const key = planId + ':' + phaseId;
      if (timestamp > (phaseLatest.get(key) || 0)) phaseLatest.set(key, timestamp);
    };
    for (const item of Array.isArray(tombstones) ? tombstones : []) {
      if (item?.collection === 'planPhases') addPhase(item?.recordId, item?.deletedAt);
      else add(item?.collection, item?.recordId, item?.deletedAt);
    }
    for (const item of Array.isArray(workspace?.taskHistory) ? workspace.taskHistory : []) {
      if (item.action === 'deleted') add('tasks', item.taskId, item.at);
    }
    const result = { ...workspace };
    for (const collection of ['tasks','projects','events','timeBlocks','notes','domains','plans']) {
      if (!Array.isArray(workspace?.[collection])) continue;
      result[collection] = workspace[collection].filter(record => {
        const deletedAt = latest.get(collection + ':' + String(record.id)) || 0;
        const changedValue = record.updatedAt || record.createdAt;
        const changedAt = changedValue ? (Date.parse(changedValue) || 0) : 0;
        return !deletedAt || changedAt > deletedAt;
      });
    }
    if (phaseLatest.size && Array.isArray(result.plans)) {
      result.plans = result.plans.map(plan => {
        const phases = Array.isArray(plan?.phases) ? plan.phases : [];
        const kept = phases.filter(phase => !phaseLatest.has(String(plan.id) + ':' + String(phase?.id || '')));
        if (kept.length === phases.length) return plan;
        return { ...plan, phases: kept.map((phase, order) => ({ ...phase, order })) };
      });
      // A record can never point at a phase that no longer exists; validateWorkspace
      // rejects the whole workspace in that case, so clear the dangling label here.
      for (const collection of ['tasks','projects','events','timeBlocks','reviews','notes','domains','teams']) {
        if (!Array.isArray(result[collection])) continue;
        result[collection] = result[collection].map(record => {
          if (!record?.planPhaseId) return record;
          const key = String(record.planId || '') + ':' + String(record.planPhaseId);
          return phaseLatest.has(key) ? { ...record, planPhaseId: '' } : record;
        });
      }
    }
    return result;
  }

  function mergeWorkspaceStates(local, remote, mergedAt = new Date().toISOString()) {
    const localIsNewer = Date.parse(local?.updatedAt || 0) >= Date.parse(remote?.updatedAt || 0);
    const preferred = localIsNewer ? local : remote;
    const secondary = localIsNewer ? remote : local;
    const merged = { ...secondary, ...preferred };
    for (const key of ['tasks','projects','domains','domainEntries','events','timeBlocks','reviews','notes','teams','taskHistory','plans']) {
      merged[key] = mergeRecords(preferred[key] || [], secondary[key] || []);
    }
    // A plan is a container, not a single last-write-wins row: phase 2 may be edited
    // on the desktop while phase 5 is edited on the phone. Union the phases by id so
    // neither device's phase edit disappears into the other's newer plan snapshot.
    const preferredPlans = new Map((preferred.plans || []).map(plan => [String(plan?.id || ''), plan]));
    const secondaryPlans = new Map((secondary.plans || []).map(plan => [String(plan?.id || ''), plan]));
    merged.plans = merged.plans.map(plan => {
      const other = secondaryPlans.get(String(plan?.id || ''));
      if (!other || !Array.isArray(other.phases)) return plan;
      const base = preferredPlans.get(String(plan?.id || '')) || plan;
      const phases = mergePlanPhases(base.phases, other.phases);
      return phases === base.phases ? plan : { ...plan, phases };
    });
    // Task deletion is represented by an immutable taskHistory tombstone; honor it
    // after unioning device snapshots so a stale copy cannot resurrect the task.
    const latestTaskDeletion = new Map();
    for (const item of merged.taskHistory) {
      if (item.action !== 'deleted') continue;
      const taskId = String(item.taskId);
      const deletedAt = Date.parse(item.at || 0);
      if (Number.isFinite(deletedAt) && deletedAt > (latestTaskDeletion.get(taskId) || 0)) latestTaskDeletion.set(taskId, deletedAt);
    }
    if (latestTaskDeletion.size) {
      merged.tasks = merged.tasks.filter(task => {
        const deletedAt = latestTaskDeletion.get(String(task.id)) || 0;
        const changedAt = Date.parse(task.updatedAt || task.createdAt || 0) || 0;
        return !deletedAt || changedAt > deletedAt;
      });
    }
    merged.exam = { ...(secondary.exam || {}), ...(preferred.exam || {}) };
    for (const key of ['target','track','date','rank','notes']) {
      if (!merged.exam[key] && secondary.exam?.[key]) merged.exam[key] = secondary.exam[key];
    }
    merged.exam.subjects = mergeRecords(preferred.exam?.subjects || [], secondary.exam?.subjects || []);
    merged.exam.studyLogs = mergeRecords(preferred.exam?.studyLogs || [], secondary.exam?.studyLogs || []);
    const preferredLocal = preferred.__k18osLocalData || {};
    const secondaryLocal = secondary.__k18osLocalData || {};
    merged.__k18osLocalData = { ...secondaryLocal, ...preferredLocal };
    const localThemeTime = Date.parse(local?.__k18osLocalData?.['k18os-theme-updated'] || 0);
    const remoteThemeTime = Date.parse(remote?.__k18osLocalData?.['k18os-theme-updated'] || 0);
    if (remoteThemeTime > localThemeTime && remote?.__k18osLocalData?.['k18os-theme']) {
      merged.__k18osLocalData['k18os-theme'] = remote.__k18osLocalData['k18os-theme'];
      merged.__k18osLocalData['k18os-theme-updated'] = remote.__k18osLocalData['k18os-theme-updated'];
    }
    for (const [key, field] of [['k18os.notifications.v1','id'],['k18os.daily-checkins.v1','date'],['k18os.deleted-records.v1','id']]) {
      try {
        const a = JSON.parse(preferredLocal[key] || '[]'), b = JSON.parse(secondaryLocal[key] || '[]');
        merged.__k18osLocalData[key] = JSON.stringify(mergeRecords(a, b, field));
      } catch {}
    }
    try {
      const tombstones = JSON.parse(merged.__k18osLocalData['k18os.deleted-records.v1'] || '[]');
      Object.assign(merged, applyDeletionTombstones(merged, tombstones));
    } catch {}
    merged.updatedAt = mergedAt;
    return merged;
  }

  // Two tabs of the same browser each keep their own in-memory snapshot. Without a
  // merge, the second writer overwrites the file with a copy that never saw the
  // first writer's records, so an edit made seconds earlier disappears. Fold the
  // on-disk snapshot into the state before every write and apply the deletion
  // tombstones afterwards so the union cannot resurrect a removed record.
  function mergeExternalSnapshot(localState, raw, options = {}) {
    if (typeof raw !== 'string' || !raw.trim() || !isRecord(localState)) return localState;
    let parsed;
    try { parsed = JSON.parse(raw); } catch { return localState; }
    if (!isRecord(parsed)) return localState;
    const remote = normalizeWorkspace(parsed, options.fallback || localState);
    const merged = mergeWorkspaceStates(localState, remote, options.mergedAt);
    const tombstones = Array.isArray(options.tombstones) ? options.tombstones : [];
    if (!tombstones.length) return merged;
    try { return applyDeletionTombstones(merged, tombstones); } catch { return merged; }
  }

  function createBackup(workspace,exportedAt) {
    const validation=validateWorkspace(workspace);
    if(!validation.valid) throw new Error('Cannot export invalid workspace: '+validation.errors.join('; '));
    const backup = {app:'K18OS',schemaVersion:CURRENT_SCHEMA_VERSION,exportedAt:exportedAt||new Date().toISOString(),data:{...workspace,schemaVersion:CURRENT_SCHEMA_VERSION}};
    const serialized = JSON.stringify(backup);
    if (new TextEncoder().encode(serialized).byteLength > MAX_BACKUP_BYTES) {
      throw new Error('Backup file exceeds the 5 MiB safety limit and cannot be restored by this version');
    }
    return backup;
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
    if(!storage||typeof storage.getItem!=='function'||typeof storage.setItem!=='function'||typeof storage.removeItem!=='function') throw new TypeError('A Storage-compatible adapter is required');
    if(!key||typeof key!=='string') throw new TypeError('A storage key is required');
    return Object.freeze({
      readRaw(){return storage.getItem(key);},
      write(value){
        if(!isRecord(value)) throw new TypeError('Only workspace objects can be persisted');
        const candidate={...value,schemaVersion:CURRENT_SCHEMA_VERSION};
        const validation=validateWorkspace(candidate);
        if(!validation.valid) throw new Error('Cannot persist invalid workspace: '+validation.errors.join('; '));
        storage.setItem(key,JSON.stringify(candidate));
      },
      clear(){storage.removeItem(key);}
    });
  }

  function createSettingsStore(storage,key='k18os.settings.v1') {
    if(!storage||typeof storage.getItem!=='function'||typeof storage.setItem!=='function'||typeof storage.removeItem!=='function') throw new TypeError('A Storage-compatible adapter is required');
    return Object.freeze({
      readRaw(){return storage.getItem(key);},
      read(){
        const raw=storage.getItem(key);
        if(!raw) return normalizeSettings({});
        let parsed;
        try{parsed=JSON.parse(raw);}catch{return normalizeSettings({});}
        return normalizeSettings(parsed);
      },
      write(value){
        const normalized=normalizeSettings(value);
        const validation=validateSettings(normalized);
        if(!validation.valid) throw new Error('Cannot persist invalid settings: '+validation.errors.join('; '));
        storage.setItem(key,JSON.stringify(normalized));
        return clone(normalized);
      },
      clear(){storage.removeItem(key);}
    });
  }

  return Object.freeze({
    CURRENT_SCHEMA_VERSION,SETTINGS_SCHEMA_VERSION,MAX_BACKUP_BYTES,DOMAIN_REGISTRY,DOMAIN_ENTRY_TYPES,DOMAIN_ENTRY_SOURCES,KPI_DEFINITIONS,DEFAULT_SETTINGS,THEMES,THEME_COLORS,
    validateWorkspace,normalizeWorkspace,calculateHomeMetrics,mergeRecords,applyDeletionTombstones,mergeWorkspaceStates,mergeExternalSnapshot,createBackup,parseBackup,createLocalStore,
    normalizeSettings,validateSettings,createSettingsStore
  });
});
