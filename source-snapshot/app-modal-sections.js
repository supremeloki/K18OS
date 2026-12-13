'use strict';

// The dialog bodies, one builder per record type.
//
// app.js was 4,065 lines and most of that was markup: nine section builders and
// the shared danger zone that only ever run inside openModal. They are static
// strings, so they have no reason to live in the file that owns the workspace.
// The only things they need from the shell are the current record set, the
// deletion-history helper and the plan phase the dialog was opened for, and all
// three arrive through one init() call. Everything else (field, formSection,
// escapeHTML) is already a module.
(() => {
  const { escapeHTML } = window.K18Shell;
  const { field, formSection } = window.K18UI.forms;
  // Engines the builders format values with; they are global modules already.
  const Data = window.K18Data;
  const Time = window.K18Time;
  const localISO = window.K18Core.localISO;

  let deps = null;
  function init(next) {
    if (!next || typeof next.getState !== 'function') throw new Error('K18OS modal sections need getState');
    deps = next;
  }

  const MODAL_SECTIONS = {
    task: modalTaskSections,
    project: modalProjectSections,
    event: modalEventSections,
    timeBlock: modalTimeBlockSections,
    domain: modalDomainSections,
    subject: modalSubjectSections,
    note: modalNoteSections,
    plan: modalPlanSections,
    planPhase: modalPlanPhaseSections
  };


  // The delete button belongs to the dialog, not to the type builder: a record
  // that is still being created has nothing to delete yet.
  function modalDangerZone(ctx) {
    const { id, isTask, isProject, isEvent, isTimeBlock, isNote, isDomain, isPlan, isPlanPhase } = ctx;
    if (!id) return '';
    let out = '';
    if (isEvent) out += `<div class="form-danger-zone"><button type="button" class="btn danger" data-delete-event="${escapeHTML(id)}">حذف رویداد</button></div>`;
    if (isTimeBlock) out += `<div class="form-danger-zone"><button type="button" class="btn danger" data-delete-time-block="${escapeHTML(id)}">حذف Time Block</button></div>`;
    if (isTask) {
      out += `<div class="form-danger-zone"><button type="button" class="btn danger" data-delete-task="${escapeHTML(id)}">حذف کار</button></div>`;
      out += '<section class="field full task-history-panel"><b>تاریخچهٔ تغییرها</b>' + deps.taskHistoryMarkup(id) + '</section>';
    }
    if (isProject) out += `<div class="form-danger-zone"><button type="button" class="btn danger" data-delete-project="${escapeHTML(id)}">حذف پروژه</button></div>`;
    if (isNote) out += `<div class="form-danger-zone"><button type="button" class="btn danger" data-delete-note="${escapeHTML(id)}">حذف منبع</button></div>`;
    if (isDomain) out += `<div class="form-danger-zone"><button type="button" class="btn danger" data-delete-domain="${escapeHTML(id)}">حذف حوزه</button></div>`;
    if (isPlan) out += `<div class="form-danger-zone"><button type="button" class="btn danger" data-delete-plan="${escapeHTML(id)}">حذف مسترپلن</button></div>`;
    if (isPlanPhase) out += `<div class="form-danger-zone"><button type="button" class="btn danger" data-plan-delete-phase="1" data-plan="${escapeHTML(deps.getPlanPhasePlanId())}" data-phase="${escapeHTML(id)}">حذف فاز</button></div>`;
    return out;
  }

  // Returns just the markup for one record type.
  function modalTaskSections(ctx) {
    const { object, hub, hubScopedDomains, areaOptions, pickArea, initialPlanId, planField, planPhaseField } = ctx;
    let out = '';
    out += formSection('ماهیت کار',
      field('عنوان کار','title',object.title,'text',null,true,true) +
      field('توضیح','description',object.description,'textarea',null,true));
    out += formSection('جایگاه و ارتباط',
      field('حوزهٔ زندگی','area',object.area || pickArea(),'select',areaOptions,false,false,hub ? (hubScopedDomains.length ? `فقط حوزه‌های هاب «${hub.title}».` : `این هاب هنوز حوزه‌ای ندارد؛ اول از صفحهٔ هاب یک حوزه بساز.`) : 'کار را به یکی از حوزه‌های زندگی وصل کن.') +
      field('پروژهٔ مرتبط','projectId',object.projectId || '','select',[['','بدون پروژه'],...deps.getState().projects.map(project => [project.id,project.name])],false,false,'با انتخاب حوزه، فهرست پروژه‌ها فیلتر می‌شود.') +
      field('فاز','phaseId',object.phaseId || '','select',[['','بدون فاز'],...(deps.getState().projects.find(project => project.id === object.projectId)?.phases || []).map(phase => [phase.id,phase.title])],false,false,'اول پروژه را انتخاب کن تا فازهایش بیاید.') +
      planField(initialPlanId) +
      planPhaseField(initialPlanId, object.planPhaseId || '') +
      field('اولویت','priority',object.priority || 'متوسط','select',[['بالا','بالا'],['متوسط','متوسط'],['پایین','پایین']],false,false,'اولویت اجرا در صفحهٔ امروز.') +
      field('برچسب‌ها','tags',Array.isArray(object.tags)?object.tags.join('، '):object.tags || '','text',null,true,false,'با ویرگول جدا کن: تیم، مشتری، پیگیری'));
    out += formSection('زمان و تکرار',
      field('جایگاه در صف','lane',object.done ? (object.previousLane || 'inbox') : (object.lane || 'inbox'),'select',[['inbox','ورودی'],['now','NOW'],['next','NEXT'],['someday','SOMEDAY']],false,false,'ستون صف؛ با وضعیت «انجام‌شده» هماهنگ می‌شود.') +
      field('وضعیت اجرا','status',object.status || (object.done?'done':'todo'),'select',[['todo','برای انجام'],['in_progress','در حال انجام'],['blocked','مسدود'],['done','انجام‌شده']],false,false,'با انتخاب «انجام‌شده» کار از صف فعال خارج می‌شود.') +
      field('موعد (میلادی)','due',object.due || '','date',null,false,false,'برای کار تکرارشونده، این تاریخ شروع تکرار است.') +
      field('ساعت','time',object.time || '','time',null,false,false,'اختیاری؛ فقط اگر ساعت مشخصی مدنظر داری.') +
      field('تکرار','repeat',object.repeat || 'none','select',[['none','بدون تکرار'],['daily','روزانه'],['weekly','هفتگی'],['monthly','ماهانه']],false,false,'کار تکرارشونده بعد از اتمام دوباره ساخته می‌شود.') +
      field('تکرار تا تاریخ (میلادی)','repeatUntil',object.repeatUntil || '','date',null,false,false,'تاریخ پایان تکرار؛ خالی بگذار تا بی‌پایان تکرار شود.') +
      '<div class="field full"><small id="taskCapacityHint" class="field-hint">ظرفیت NOW و NEXT آزاد است؛ تعداد کارها را خودت تعیین می‌کنی و ترتیب اجرا را در میز اجرا با ▲▼ می‌چینی.</small></div>');
    out += formSection('پیوند',
      field('لینک مرتبط','url',object.url,'url',null,true,false,'فقط نشانی http یا https پذیرفته می‌شود.'));
    return out;
  }

  // Returns just the markup for one record type.
  function modalProjectSections(ctx) {
    const { object, hub, hubScopedDomains, areaOptions, pickArea, initialPlanId, planField, planPhaseField } = ctx;
    let out = '';
    out += formSection('شناسنامهٔ پروژه',
      field('نام پروژه','name',object.name,'text',null,true,true) +
      field('نوع','kind',object.kind || 'محصول','text') +
      field('وضعیت','status',object.status || 'idea','select',[['active','فعال'],['paused','متوقف'],['idea','ایده'],['done','تمام‌شده']]) +
      field('حوزه','area',object.area || pickArea(),'select',areaOptions,false,false,hub ? (hubScopedDomains.length ? `فقط حوزه‌های هاب «${hub.title}».` : `این هاب هنوز حوزه‌ای ندارد؛ اول یک حوزه بساز.`) : 'مشخص کن این پروژه به کدام حوزهٔ زندگی وصل است.') +
      planField(initialPlanId) +
      planPhaseField(initialPlanId, object.planPhaseId || '') +
      field('توضیح','desc',object.desc,'textarea',null,true));
    out += formSection('اجرا و اولویت',
      field('اولویت','priority',object.priority || 'normal','select',[['critical','بحرانی'],['high','بالا'],['normal','معمولی'],['low','پایین']]) +
      field('قدم بعدی','next',object.next,'text',null,true) +
      field('هدف این فصل','goal',object.goal,'textarea',null,true) +
      field('مانع فعلی','blocker',object.blocker,'textarea',null,true) +
      field('ریسک','risk',object.risk,'textarea',null,true));
    out += formSection('تصمیم‌ها',
      field('آخرین تصمیم','decision',object.decision,'textarea',null,true) +
      field('تغییر محدوده / Scope Change','scopeChange',object.scopeChange,'textarea',null,true));
    out += formSection('پیوندها',
      field('تکنولوژی‌ها / استک','stack',object.stack,'text',null,true) +
      field('مخزن / GitHub','repositoryUrl',object.repositoryUrl,'url',null,true) +
      field('دمو / نسخهٔ زنده','demoUrl',object.demoUrl,'url',null,true) +
      field('مستندات پروژه','url',object.url,'url',null,true));
    return out;
  }

  // Returns just the markup for one record type.
  function modalEventSections(ctx) {
    const { object, initialPlanId, planField } = ctx;
    let out = '';
    const teamId = object.teamId || 'work';
    const pills = deps.getState().teams.map(team => `<label class="team-pill"><input type="radio" name="teamId" value="${escapeHTML(team.id)}" ${teamId === team.id ? 'checked' : ''} required><span><i class="team-dot ${escapeHTML(team.color)}"></i>${escapeHTML(team.name)}</span></label>`).join('');
    out += formSection('جزئیات رویداد',
      field('عنوان رویداد','title',object.title,'text',null,true,true) +
      field('تاریخ (میلادی)','date',object.date || deps.getSelectedDay(),'date',null,false,true) +
      field('ساعت شروع','time',object.time || deps.getEventDraftTime() || '09:00','time',null,false,true) +
      field('مدت (دقیقه)','duration',String(object.duration || 60),'number',null,false,true) +
      field('مکان / لینک جلسه','location',object.location,'text',null,true) +
      planField(initialPlanId) +
      field('توضیح','description',object.description,'textarea',null,true));
    out += formSection('تکرار',
      field('تکرار','repeat',object.repeat || 'none','select',[['none','بدون تکرار'],['weekly','هر هفته']],false,false,'رویداد تکرارشونده در تقویم هفتگی تکرار می‌شود.') +
      field('تکرار تا تاریخ (میلادی)','repeatUntil',object.repeatUntil || '','date',null,false,false,'تاریخ پایان تکرار؛ خالی بگذار تا بی‌پایان تکرار شود.'));
    out += formSection('حضور و تنظیمات زمانی',
      `<div class="field full"><span class="field-label" id="teamLabel">تیم / افراد</span><div class="team-pills" role="radiogroup" aria-labelledby="teamLabel">${pills}</div></div>` +
      field('منطقهٔ زمانی (IANA)','timeZone',object.timeZone || Data.normalizeSettings({}).timeZone,'text',null,true,true,'مثال: Asia/Tehran') +
      field('رفتار ساعت تابستانی','dstDisambiguation',object.dstDisambiguation || 'ask','select',[['ask','از من بپرس اگر مبهم بود'],['earlier','وقوع زودتر'],['later','وقوع دیرتر']],true) +
      field('پیوند رویداد','url',object.url,'url',null,true));
    return out;
  }

  // Returns just the markup for one record type.
  function modalTimeBlockSections(ctx) {
    const { object } = ctx;
    let out = '';
    const zone=object.timeZone||Data.normalizeSettings({}).timeZone;
    let startDate=deps.getSelectedDay()||localISO(),startTime='09:00',endDate=deps.getSelectedDay()||localISO(),endTime='10:00';
    try{if(object.startAt){const p=Time.getZonedParts(object.startAt,zone);startDate=[p.year,String(p.month).padStart(2,'0'),String(p.day).padStart(2,'0')].join('-');startTime=String(p.hour).padStart(2,'0')+':'+String(p.minute).padStart(2,'0');}if(object.endAt){const p=Time.getZonedParts(object.endAt,zone);endDate=[p.year,String(p.month).padStart(2,'0'),String(p.day).padStart(2,'0')].join('-');endTime=String(p.hour).padStart(2,'0')+':'+String(p.minute).padStart(2,'0');}}catch{}
    out += formSection('بازهٔ زمانی',
      field('عنوان Time Block','title',object.title,'text',null,true,true) +
      field('تاریخ شروع (میلادی)','date',startDate,'date',null,false,true) +
      field('ساعت شروع','startTime',startTime,'time',null,false,true) +
      field('تاریخ پایان (میلادی)','endDate',endDate,'date',null,false,true) +
      field('ساعت پایان','endTime',endTime,'time',null,false,true) +
      field('دقیقهٔ واقعی','actualMinutes',object.actualMinutesRecorded?String(object.actualMinutes):'','number',null,false,false,'اختیاری؛ تا وقتی پر نشود، این بلوک در گزارش‌ها «بدون زمان واقعی» حساب می‌شود.'));
    out += formSection('ارتباط',
      field('دسته','category',object.category||'work','select',[['work','کار'],['study','مطالعه'],['health','سلامت'],['project','پروژه'],['personal','شخصی'],['other','دیگر']]) +
      field('کار مرتبط','taskId',object.taskId||'','select',[['','بدون کار'],...deps.getState().tasks.map(item=>[item.id,item.title])],true) +
      field('پروژهٔ مرتبط','projectId',object.projectId||'','select',[['','بدون پروژه'],...deps.getState().projects.map(item=>[item.id,item.name])],true));
    out += formSection('تنظیمات زمانی',
      field('منطقهٔ زمانی (IANA)','timeZone',zone,'text',null,true,true) +
      field('رفتار ساعت تابستانی','dstDisambiguation',object.dstDisambiguation||'ask','select',[['ask','از من بپرس اگر مبهم بود'],['earlier','وقوع زودتر'],['later','وقوع دیرتر']],true));
    out += formSection('یادداشت',
      field('یادداشت','notes',object.notes||'','textarea',null,true));
    return out;
  }

  // Returns just the markup for one record type.
  function modalDomainSections(ctx) {
    const { object, id, hub, template } = ctx;
    let out = '';
    const categoryValue = object.category || deps.domainCategoryFor(object) || (template ? deps.domainCategoryFor({id:template.id}) : '') || hub?.id || (id ? '' : deps.getSelectedHubCategory());
    const registryOptions = (hub ? Data.DOMAIN_REGISTRY.filter(item => deps.domainCategoryFor({id:item.id}) === hub.id) : Data.DOMAIN_REGISTRY).map(item => [item.id,item.name]);
    const taxonomyValue = object.taxonomyId || (Data.DOMAIN_REGISTRY.some(item=>item.id===object.id)?object.id:'');
    out += formSection('شناسنامهٔ حوزه',
      field('نام حوزه','name',object.name,'text',null,true,true, 'نامی که خودت این حوزه را با آن می‌شناسی.','مثلاً مالی شخصی') +
      field('حوزهٔ مرجع', 'taxonomyId', taxonomyValue, 'select', [['','بدون مرجع'],...registryOptions], true, false,
        hub ? `فقط حوزه‌های مرجع همین هاب فهرست شده‌اند.` : 'اختیاری؛ اگر این حوزه معادل یکی از حوزه‌های مرجع است، همان را انتخاب کن.') +
      (hub
        ? `<div class="field" data-field="category"><span class="field-label">دستهٔ هاب</span><div class="field-static"><b>${escapeHTML(hub.title)}</b><small>این حوزه به همین هاب وصل می‌شود و از این‌جا تغییر نمی‌کند.</small></div><input type="hidden" name="category" value="${escapeHTML(hub.id)}"></div>`
        : field('دستهٔ هاب','category',categoryValue,'select',[['','بدون دسته'],...deps.HUB_CATEGORIES.map(item=>[item.id,item.title])],false,false,'دسته‌ای که این حوزه در هاب مرکزی زیر آن دیده می‌شود.')) +
      field('اولویت','priority',object.priority || '','select',[['','بدون اولویت'],['بالا','بالا'],['متوسط','متوسط'],['پایین','پایین']]) +
      field('توضیح کوتاه','desc',object.desc,'text',null,true,false,'یک جملهٔ روشن؛ این حوزه دقیقاً چه چیزی را پوشش می‌دهد؟','مثلاً جریان نقدی، بدهی و بودجهٔ شخصی') +
      field('محدودهٔ کار','scope',object.scope,'text',null,true,false,'مرز کار را مشخص کن تا همه‌چیز داخل این حوزه نریزد.','مثلاً درآمد، هزینه و پس‌انداز') +
      field('وضعیت','status',object.status,'text',null,true,false,'وضعیت واقعی همین امروز؛ عدد و درصد خودکار ساخته نمی‌شود.','مثلاً در حال بازسازی'));
    out += formSection('پیوند و یادداشت',
      field('پیوند مرتبط','url',object.url,'url',null,true) +
      field('یادداشت','notes',object.notes,'textarea',null,true));
    return out;
  }

  // Returns just the markup for one record type.
  function modalSubjectSections(ctx) {
    const { object } = ctx;
    let out = '';
    out += formSection('درس و ضریب',
      field('نام درس','name',object.name,'text',null,true,true) +
      field('ضریب','coefficient',String(object.coefficient || 1),'number',null,false,true,'ضریب درس در آزمون؛ عدد ۱ یا بیشتر.'));
    return out;
  }

  // Returns just the markup for one record type.
  function modalNoteSections(ctx) {
    const { object, hub, areaOptions, pickArea, initialPlanId, planField } = ctx;
    let out = '';
    out += formSection('منبع',
      field('عنوان منبع / یادداشت','title',object.title,'text',null,true,true) +
      field('نوع منبع','resourceType',object.resourceType || 'note','select',[['note','یادداشت'],['article','مقاله'],['paper','مقالهٔ علمی'],['book','کتاب'],['course','دوره'],['document','سند']]) +
      field('سال','year',object.year,'number') +
      field('نویسنده / منبع','authors',object.authors,'text',null,true) +
      field('لینک / DOI','url',object.url,'url',null,true));
    out += formSection('دسته‌بندی',
      field('حوزهٔ زندگی','area',object.area || pickArea(),'select',areaOptions,false,false,hub ? `فقط حوزه‌های هاب «${hub.title}».` : '') +
      planField(initialPlanId) +
      field('برچسب‌ها','tags',object.tags,'text',null,true,false,'با ویرگول جدا کن.'));
    out += formSection('متن',
      field('خلاصه / یادداشت','content',object.content,'textarea',null,true,true));
    return out;
  }

  // Returns just the markup for one record type.
  function modalPlanSections(ctx) {
    const { object } = ctx;
    let out = '';
    out += formSection('ماهیت پلن',
      field('عنوان مسترپلن','title',object.title,'text',null,true,true,'مثلاً «سال ساختن» یا «فاز مهاجرت».') +
      field('چشم‌انداز','vision',object.vision,'textarea',null,true,false,'این فاز از زندگی چه چیزی را باید ثابت کند؟') +
      field('وضعیت','status',object.status || 'active','select',[['active','فعال'],['paused','متوقف'],['done','تمام‌شده'],['archived','بایگانی']]));
    out += formSection('بازهٔ زمانی',
      field('شروع (میلادی)','startDate',object.startDate || '','date') +
      field('پایان (میلادی)','endDate',object.endDate || '','date'));
    return out;
  }

  // Returns just the markup for one record type.
  function modalPlanPhaseSections(ctx) {
    const { object } = ctx;
    let out = '';
    out += formSection('فاز پلن',
      field('عنوان فاز','title',object.title,'text',null,true,true,'مثلاً «تثبیت درآمد» یا «آماده‌سازی پرونده».') +
      field('خروجی این فاز','outcome',object.outcome,'textarea',null,true,false,'در پایان این فاز چه چیزی قابل‌مشاهده است؟') +
      field('وضعیت','status',object.status || 'planned','select',[['planned','برنامه‌ریزی‌شده'],['active','در جریان'],['blocked','مسدود'],['done','انجام‌شده']]));
    out += formSection('بازهٔ زمانی',
      field('شروع (میلادی)','startDate',object.startDate || '','date') +
      field('پایان (میلادی)','endDate',object.endDate || '','date'));
    return out;
  }


  window.K18ModalSections = { init, MODAL_SECTIONS, modalDangerZone };
})();
