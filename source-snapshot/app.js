'use strict';

(() => {
  const Core = window.K18Core;
  const Data = window.K18Data;
  // Every key name and every byte that reaches localStorage goes through this
  // module, so the set of keys a release owns can be read in one place.
  const Store = window.K18Storage;
  if (!Store) throw new Error('K18OS storage must load before the app');
  const Time = window.K18Time;
  const Execution = window.K18Execution;
  const PlanEngine = window.K18Plans;
  if (!Execution) throw new Error('K18OS Execution Engine must load before the app');
  if (!PlanEngine) throw new Error('K18OS Plan Engine must load before the app');
  // The shell owns workspace state; everything stateless lives in the runtime so
  // a view module can use it without this file having to export it first.
  const { $, $$, fa, escapeHTML, jalaliDate, makeId, empty, swapTheme, nowISO } = window.K18Shell;
  // Pure view math and link safety live in view-logic.js with their own tests;
  // the shell keeps state and wiring, and binds the module to the calendar
  // geometry once, here, instead of duplicating the numbers at each call site.
  const View = window.K18View;
  if (!View) throw new Error('K18OS view logic must load before the app');
  const safeExternalHref = View.safeExternalHref;
  const externalAnchor = View.externalAnchor;
  const chartColor = View.chartColor;
  const activityLevel = View.activityLevel;
  const strongEtag = View.strongEtag;
  const snapshotFingerprint = View.snapshotFingerprint;
  // Search folding and the per-collection field list live in workspace-search.js;
  // the shell only renders what the module returns.
  const Search = window.K18Search;
  if (!Search) throw new Error('K18OS workspace search must load before the app');
  // The durable mirror: localStorage stays the synchronous source of truth, and
  // IndexedDB keeps the copy that survives an eviction. A build without the
  // module simply runs without a mirror instead of failing to boot.
  const Persistence = window.K18Persistence;
  const mirror = Persistence ? Persistence.createMirror(Persistence.createIndexedDbAdapter(window.indexedDB)) : null;
  let mirrorTimer = 0;
  function mirrorSoon() {
    if (!mirror) return;
    clearTimeout(mirrorTimer);
    // Coalesce: a save happens per keystroke-sized edit, and IndexedDB has to
    // clone the whole workspace for each write. The synchronous copy is already
    // on disk, so a single trailing write is enough.
    mirrorTimer = setTimeout(() => { mirror.write(state); }, 800);
  }
  const { installNativeSelectUpgrades } = window.K18UI.forms;
  const faDigits = Core.faDigits;
  const localISO = Core.localISO;
  const STORAGE_KEY = Store.KEYS.state;
  // Set when another tab writes the workspace; the next persist folds that
  // snapshot in before saving instead of overwriting it (see persist).
  let externalWorkspaceRaw = null;
  const CLOUD_KEY_MIN_LENGTH = 24;
  let pendingCloudEdits = 0;
  let storageRecoveryBlocked = false;
  let storageRecoveryAvailable = false;
  const localStore = Data.createLocalStore(Store.asBackend(), STORAGE_KEY);
  const LEGACY_KEYS = [Store.KEYS.legacyState];
  const WEEK_START_HOUR = 0;
  const WEEK_END_HOUR = 24;

  const HUB_CATEGORIES = [
    {id:'technology',title:'هوش و فناوری',description:'فناوری‌های نو، سیستم‌های هوشمند و توسعهٔ فنی',icon:'i-cpu'},
    {id:'career',title:'مسیر شغلی',description:'کار، رشد حرفه‌ای، فرصت‌ها و شبکه‌سازی شغلی',icon:'i-briefcase'},
    {id:'education',title:'دانشگاه و تحصیل',description:'درس‌ها، برنامهٔ آموزشی و مسیر دانشگاهی',icon:'i-graduation'},
    {id:'skills',title:'مهارت و رقابت',description:'تمرین مهارت، مسابقه و سنجش توانایی',icon:'i-award'},
    {id:'research',title:'پژوهش و توسعه علمی',description:'تحقیق، مقاله، منابع و گواهی‌های علمی',icon:'i-flask'},
    {id:'health',title:'سلامت و عملکرد',description:'سلامت جسم و ذهن، تمرین و ریکاوری',icon:'i-heart-pulse'},
    {id:'relationships',title:'روابط و ارتباطات',description:'روابط شخصی، خانواده و ارتباطات اجتماعی',icon:'i-users'},
    {id:'legal',title:'امور اداری و حقوقی',description:'اسناد، مکاتبات، پرونده‌ها و پیگیری‌ها',icon:'i-landmark'},
    {id:'finance',title:'مالی و دارایی',description:'درآمد، هزینه، بودجه و مدیریت دارایی',icon:'i-wallet'},
    {id:'life',title:'زندگی و برنامه‌ریزی',description:'زندگی روزمره، تصمیم‌ها، هدف‌ها و تعادل',icon:'i-compass'}
  ];
  const LEGACY_DOMAIN_CATEGORIES = {
    ai:'technology', products:'career', career:'career', education:'education',
    learning:'skills', health:'health', relationships:'relationships', network:'relationships',
    legal:'legal', finance:'finance', personal:'life', operations:'life'
  };

  const domainsSeed = [];
  const LEGACY_DOMAIN_SEEDS = new Map([{"id":"career","name":"مسیر حرفه‌ای و شغل","desc":"مهارت، فرصت شغلی، رزومه، برند حرفه‌ای و شبکه‌سازی","scope":"هویت حرفه‌ای، درآمد، فرصت‌ها و رشد شغلی","status":"در حال برنامه‌ریزی","priority":"بالا","notes":"هدف‌ها، فرصت‌ها و اقدام‌های حرفه‌ای را با خروجی قابل‌اندازه‌گیری ثبت کن."},{"id":"ai","name":"مهندسی هوش مصنوعی","desc":"یادگیری ماشین کاربردی، معماری، زیرساخت، عامل‌ها و تحقیق و توسعه","scope":"مهارت، معماری، پیاده‌سازی و انتشار محصول هوشمند","status":"در جریان","priority":"بالا","notes":"برای هر کار، مسئله، معیار ارزیابی و خروجی قابل‌تکرار مشخص کن."},{"id":"products","name":"محصولات و کسب‌وکارها","desc":"محصول‌ها، پروژه‌ها، ایده‌ها و همکاری‌ها","scope":"محصول، مشتری، تیم، تحویل و عملیات","status":"در جریان","priority":"بالا","notes":"هر پروژه باید مسئله، کاربر، خروجی قابل‌تحویل و معیار موفقیت روشن داشته باشد."},{"id":"education","name":"دانشگاه و پژوهش","desc":"درس‌ها، پژوهش، مقاله، کنفرانس و نقشه یادگیری","scope":"تحصیل، مبانی، مقاله، کنفرانس و گواهی","status":"در جریان","priority":"متوسط","notes":"وضعیت درس‌ها، منابع، مهلت‌ها و خروجی‌های پژوهشی را ثبت کن."},{"id":"legal","name":"امور حقوقی و اداری","desc":"اسناد، مکاتبات، مهلت‌ها و پیگیری‌های اداری","scope":"ثبت مدارک، موعدها، مکاتبات و اقدامات رسمی","status":"قابل پیگیری","priority":"متوسط","notes":"هر اقدام را به سند، تاریخ، مرجع و مهلت مرتبط کن."},{"id":"health","name":"سلامت و آمادگی جسمانی","desc":"فعالیت، تغذیه، خواب، ریکاوری و عادت‌های سلامت","scope":"سلامت عمومی، آمادگی، انرژی و پیگیری حرفه‌ای","status":"قابل برنامه‌ریزی","priority":"متوسط","notes":"عادت‌ها و فعالیت‌های سلامت را به‌شکل منظم و قابل‌اندازه‌گیری ثبت کن."},{"id":"finance","name":"مالی و دارایی","desc":"درآمد، هزینه، تعهدات، پس‌انداز و تصمیم‌های مالی","scope":"جریان نقدی، بدهی، بودجه و دارایی","status":"نیازمند ساختار","priority":"متوسط","notes":"اطلاعات مالی را فقط با عدد و سند ثبت کن؛ تخمین را از واقعیت جدا نگه دار."},{"id":"relationships","name":"روابط و خانواده","desc":"خانواده، دوستان، ارتباطات و مرزبندی‌ها","scope":"کیفیت ارتباط، گفت‌وگو، تعهد و زمان مشترک","status":"شخصی","priority":"متوسط","notes":"برای ارتباطات مهم، کیفیت تعامل و تصمیم‌های روشن را ثبت کن."},{"id":"personal","name":"زندگی شخصی و ذهن","desc":"تصمیم‌ها، ارزش‌ها، عادت‌ها و تعادل فردی","scope":"جهت زندگی، آرامش، عادت‌ها و تصمیم‌های فردی","status":"در جریان","priority":"بالا","notes":"ساختار باید تصمیم‌گیری و اجرا را ساده‌تر کند."},{"id":"network","name":"شبکه و حضور دیجیتال","desc":"GitHub، LinkedIn، X، Telegram، Portfolio و ارتباطات","scope":"اعتبار حرفه‌ای، انتشار، ارتباط و جامعه","status":"در حال توسعه","priority":"متوسط","notes":"هویت منسجم و خروجی قابل مشاهده؛ کیفیت پروژه‌ها مقدم بر تزئین پروفایل."},{"id":"learning","name":"یادگیری و گواهی‌ها","desc":"دوره‌ها، مسیرهای تخصصی و مدارک حرفه‌ای","scope":"برنامه یادگیری، ارزیابی مهارت و شواهد توانمندی","status":"جاری","priority":"متوسط","notes":"مدرک باید خروجی و مهارت را اثبات کند، نه صرفاً تعداد گواهی‌ها را زیاد کند."},{"id":"operations","name":"زندگی روزمره و عملیات","desc":"کارهای خانه، خرید، امور جاری، قرارها و نگهداری","scope":"کارهای کوچک، تکرارشونده و تعهدهای روزانه","status":"پشتیبان","priority":"پایین","notes":"کارهای ریز باید سریع ثبت و دسته‌ای انجام شوند تا تمرکز اصلی را نخورند."}].map(item => [item.id,item]));


  const projectSeed = [];
  const LEGACY_PROJECT_SEEDS = new Map([{"id":"data-product","name":"سامانه تحلیل داده","kind":"محصول سازمانی","status":"active","area":"products","desc":"محصولی برای پردازش، تحلیل و ارائه بینش از داده‌های سازمانی.","stack":"Data Platform · Analytics · AI","next":"تعریف خروجی MVP و معیار پذیرش"},{"id":"dev-tool","name":"ابزار هوشمند توسعه","kind":"ابزار توسعه‌دهنده","status":"active","area":"ai","desc":"ابزاری برای تحلیل ساختار نرم‌افزار و افزایش بهره‌وری توسعه.","stack":"Python · AI · Testing","next":"تعیین سنجه‌های ارزیابی و تست‌های قابل‌تکرار"},{"id":"wellness-product","name":"محصول سلامت دیجیتال","kind":"محصول سلامت","status":"paused","area":"products","desc":"محصولی برای مدیریت اطلاعات و فعالیت‌های سلامت.","stack":"Data · UX · AI","next":"بازبینی دامنه و وضعیت داده‌ها"},{"id":"tech-radar","name":"رادار فناوری","kind":"سامانه پایش","status":"idea","area":"ai","desc":"پایش انتشارها، ابزارها، پژوهش‌ها و روندهای فناوری.","stack":"Monitoring · Research · Automation","next":"تعریف منابع و اولویت‌های پایش"},{"id":"k18","name":"K18OS","kind":"سیستم شخصی","status":"active","area":"personal","desc":"سیستم مرکزی برای مدیریت تصمیم‌ها، پروژه‌ها، حوزه‌های زندگی و اجرا.","stack":"Local-first · PWA · Data Architecture","next":"تکمیل تست نصب و پایداری موبایل"},{"id":"recommender-research","name":"پژوهش سیستم توصیه‌گر","kind":"پژوهش","status":"idea","area":"education","desc":"ارزیابی روش‌های توصیه‌گر و مقایسه رویکردهای مختلف.","stack":"Python · Dataset · Evaluation","next":"صورت‌بندی پرسش پژوهش و پروتکل ارزیابی"}].map(item => [item.id,item]));

  const DEFAULT_TEAMS = [
    {id:'work',name:'کار',color:'work'},
    {id:'personal',name:'شخصی',color:'personal'},
    {id:'study',name:'دانشگاه',color:'study'},
    {id:'health',name:'سلامت',color:'health'},
    {id:'project',name:'پروژه‌ها',color:'project'}
  ];

  const defaultState = {
    schemaVersion: Data.CURRENT_SCHEMA_VERSION,
    tasks: [], projects: projectSeed.map(x => ({...x})), domains: domainsSeed.map(x => ({...x})),
    events: [], timeBlocks: [], reviews: [], domainEntries: [], notes: [], taskHistory: [], plans: [], exam: {target:'',track:'',date:'',rank:'',notes:'',subjects:[],studyLogs:[]}, teams: DEFAULT_TEAMS.map(x => ({...x})),
    createdAt: nowISO(), updatedAt: nowISO()
  };

  function safeClone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function preserveCorruptState(raw, error) {
    if (typeof raw !== 'string' || !raw) return;
    try {
      const existing = Store.get('recovery');
      if (existing === null) {
        Store.set('recovery', raw);
        storageRecoveryAvailable = Store.get('recovery') === raw;
        if (!storageRecoveryAvailable) storageRecoveryBlocked = true;
      } else {
        storageRecoveryAvailable = true;
        if (existing !== raw) storageRecoveryBlocked = true;
      }
    } catch (recoveryError) {
      storageRecoveryBlocked = true;
      console.warn('K18OS: corrupt local data could not be quarantined; writes are blocked.', recoveryError);
    }
    console.warn('K18OS: preserved unreadable workspace data for manual recovery.', error);
  }

  function loadState() {
    // Record the storage shape before the first read, so a later release knows
    // what it inherited even when this boot finds nothing to convert.
    Store.migrate();
    let raw = null;
    try {
      raw = localStore.readRaw();
      let migrated = false;
      if (!raw) {
        for (const key of LEGACY_KEYS) {
          raw = Store.raw(key);
          if (raw) { migrated = true; break; }
        }
      }
      if (!raw) return safeClone(defaultState);
      localHadStoredState = true;
      const parsed = JSON.parse(raw);
      let result = Data.normalizeWorkspace(parsed, defaultState);
      try {
        const tombstones = JSON.parse(Store.get('tombstones') || '[]');
        result = Data.applyDeletionTombstones(result, tombstones);
      } catch (tombstoneError) {
        console.warn('K18OS: local deletion tombstones could not be applied during startup.', tombstoneError);
      }
      const beforeCleanup = JSON.stringify({projects:result.projects,domains:result.domains});
      result.projects = result.projects.filter(project => {
        const seed = LEGACY_PROJECT_SEEDS.get(project.id);
        if (!seed) return true;
        const untouched = project.name === seed.name && project.kind === seed.kind &&
          project.status === seed.status && project.area === seed.area && project.desc === seed.desc &&
          project.stack === seed.stack && project.next === seed.next;
        return !untouched;
      });
      result.domains = result.domains.flatMap(domain => {
        const seed = LEGACY_DOMAIN_SEEDS.get(domain.id);
        if (!seed) return [domain];
        const untouched = domain.name === seed.name && domain.desc === seed.desc && domain.scope === seed.scope &&
          (domain.status || '') === seed.status && (domain.priority || '') === seed.priority && (domain.notes || '') === seed.notes;
        if (untouched) return [];
        const clean = {...domain};
        if (clean.status === seed.status) clean.status = '';
        if (clean.priority === seed.priority) clean.priority = '';
        if (clean.notes === seed.notes) clean.notes = '';
        return [clean];
      });
      const cleanupChanged = beforeCleanup !== JSON.stringify({projects:result.projects,domains:result.domains});
      if (migrated || cleanupChanged || Number(parsed.schemaVersion || 0) !== Data.CURRENT_SCHEMA_VERSION) { try { localStore.write(result); } catch (migrationError) { console.warn('K18OS: legacy data loaded but could not be migrated yet.', migrationError); } }
      return result;
    } catch (error) {
      preserveCorruptState(raw, error);
      console.warn('K18OS: local data could not be read.', error);
      return safeClone(defaultState);
    }
  }

  // Must be in scope before loadState() runs: loadState() marks it during boot.
  let localHadStoredState = false;
  let state = loadState();
  let localRevision = 0, cloudEtag = null, cloudReady = false, cloudSyncTimer = null, cloudSyncBusy = false, cloudSyncFollowUp = false;
  let activeView = 'home';
  // View state (filters, the selected domain and hub, the calendar mode and the
  // dashboard range) belongs to views-app.js: it is what the view layer renders
  // from, and the shell only reads or patches it through that module.
  let selectedDay = localISO();
  let formType = null;
  let editId = null;
  let planPhasePlanId = '';
  let eventDraftTime = '';
  let searchReturnFocus = null;
  let visibleTeams = new Set(state.teams.map(team => team.id));
  let toastTimer = null;
  // The projects view re-renders after every inline save, which would close the
  // <details> section the user is working in. Keep the open sections by project id.
  let openProjectPhases = new Set();

  function recordTaskHistory(action, task, changes = {}) {
    if (!task?.id) return;
    if (!Array.isArray(state.taskHistory)) state.taskHistory = [];
    const compactValue = value => {
      if (typeof value === 'string') return value.slice(0,180);
      if (Array.isArray(value)) return value.slice(0,12).map(item => typeof item === 'string' ? item.slice(0,40) : null);
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).slice(0,8).map(([key,item]) => [key,compactValue(item)]));
      return value === null || ['number','boolean'].includes(typeof value) ? value : '';
    };
    const compactChanges = {};
    if (changes && typeof changes === 'object' && !Array.isArray(changes)) {
      for (const [key,value] of Object.entries(changes).slice(0,16)) compactChanges[String(key).slice(0,40)] = compactValue(value);
    }
    state.taskHistory.unshift({
      id: makeId('task-history'),
      taskId: String(task.id),
      title: String(task.title || 'کار حذف‌شده').slice(0,180),
      action,
      date: localISO(),
      at: nowISO(),
      changes: compactChanges
    });
    // Bound local/cloud payload growth while retaining a useful recent audit trail.
    if (state.taskHistory.length > 1500) state.taskHistory.length = 1500;
  }

  function taskHistoryFor(taskId) {
    return (Array.isArray(state.taskHistory) ? state.taskHistory : [])
      .filter(item => item.taskId === taskId)
      .sort((a,b) => String(b.at || '').localeCompare(String(a.at || '')));
  }

  function taskHistoryMarkup(taskId) {
    const history = taskHistoryFor(taskId).slice(0,20);
    if (!history.length) return '<div class="task-history-empty">برای این کار سابقه‌ای از قبل ثبت نشده؛ تاریخچه از این نسخه به بعد نگهداری می‌شود.</div>';
    return '<ol class="task-history-list">' + history.map(item => {
      const stamp = item.at ? new Intl.DateTimeFormat('fa-IR',{dateStyle:'medium',timeStyle:'short'}).format(new Date(item.at)) : item.date;
      const summary = Object.entries(item.changes || {}).slice(0,3).map(([key,value]) => {
        const labels={lane:'صف',status:'وضعیت',priority:'اولویت',due:'موعد',projectId:'پروژه',area:'حوزه',title:'عنوان'};
        return (labels[key] || key) + ': ' + String(value?.to?.name || value?.to || '—');
      }).join(' · ');
      return '<li><b>' + escapeHTML(Execution.historyLabel(item.action)) + '</b><time>' + escapeHTML(stamp) + '</time>' + (summary ? '<small>' + escapeHTML(summary) + '</small>' : '') + '</li>';
    }).join('') + '</ol>';
  }


  function safeLinkFields(data, form) {
    let firstInvalid = null;
    for (const key of ['url','repositoryUrl','demoUrl']) {
      const raw = String(data[key] || '').trim();
      const input = form?.elements?.namedItem(key);
      const field = input?.closest('.field');
      const errorId = key + '-error';
      if (raw && !safeExternalHref(raw)) {
        if (input) {
          input.setAttribute('aria-invalid','true');
          input.setAttribute('aria-describedby',errorId);
          field?.classList.add('is-invalid');
          if (field && !field.querySelector('.field-error')) {
            const error = document.createElement('small');
            error.className = 'field-error';
            error.id = errorId;
            error.setAttribute('role','alert');
            error.textContent = 'آدرس باید با http:// یا https:// شروع شود.';
            field.appendChild(error);
          }
          firstInvalid ||= input;
        }
        continue;
      }
      input?.removeAttribute('aria-invalid');
      if (input?.getAttribute('aria-describedby') === errorId) input.removeAttribute('aria-describedby');
      field?.classList.remove('is-invalid');
      field?.querySelector('.field-error')?.remove();
      data[key] = raw ? safeExternalHref(raw) : '';
    }
    if (firstInvalid) {
      firstInvalid.focus();
      return false;
    }
    return true;
  }

  const eventOccursOn = Core.eventOccursOn;

  function renderWeeklyAgenda(days) {
    let totalMinutes = 0;
    const markup = days.map(day => {
      const iso = localISO(day);
      const events = state.events.filter(item => eventOccursOn(item, iso) && visibleTeams.has(item.teamId))
        .sort((a,b) => Core.parseTime(a.time) - Core.parseTime(b.time));
      const tasks = state.tasks.filter(item => item.due === iso && !item.done)
        .sort((a,b) => Core.parseTime(a.time || '09:00') - Core.parseTime(b.time || '09:00'));
      const timeBlocks = state.timeBlocks.filter(block=>{try{const p=Time.getZonedParts(block.startAt,block.timeZone);return [p.year,String(p.month).padStart(2,'0'),String(p.day).padStart(2,'0')].join('-')===iso;}catch{return false;}});
      totalMinutes += events.reduce((sum,item) => sum + (Number(item.duration) || 0), 0)+timeBlocks.reduce((sum,item)=>sum+(Date.parse(item.endAt)-Date.parse(item.startAt))/60000,0);
      const items = [];
      events.forEach(item => {
        const team = teamById(item.teamId);
        const link = externalAnchor(item.url, 'بازکردن لینک');
        items.push({time:item.time || '09:00', html:
          '<article class="week-agenda-item week-agenda-event"><div class="week-agenda-time">' + escapeHTML(faDigits(item.time || '09:00')) + '</div>' +
          '<div class="week-agenda-copy"><b>' + escapeHTML(item.title) + '</b><small>' + fa(item.duration || 60) + ' دقیقه · ' + escapeHTML(team.name) + (item.repeat === 'weekly' ? ' · تکرار هفتگی' : '') + '</small>' +
          (item.location ? '<span>' + escapeHTML(item.location) + '</span>' : '') +
          (item.description ? '<p>' + escapeHTML(item.description) + '</p>' : '') +
          (link ? '<div class="resource-links">' + link + '</div>' : '') +
          '</div><button class="mini-icon" type="button" data-edit-event="' + escapeHTML(item.id) + '">ویرایش</button></article>'});
      });
      timeBlocks.forEach(block=>{const p=Time.getZonedParts(block.startAt,block.timeZone),time=String(p.hour).padStart(2,'0')+':'+String(p.minute).padStart(2,'0');items.push({time,html:'<article class="week-agenda-item week-agenda-time-block"><div class="week-agenda-time">'+escapeHTML(faDigits(time))+'</div><div class="week-agenda-copy"><b>'+escapeHTML(block.title)+'</b><small>Time Block · '+escapeHTML(block.category)+' · '+escapeHTML(block.timeZone)+(block.actualMinutesRecorded?' · واقعی: '+fa(block.actualMinutes)+' دقیقه':' · زمان واقعی ثبت نشده')+'</small>'+(block.notes?'<p>'+escapeHTML(block.notes)+'</p>':'')+'</div><button class="mini-icon" type="button" data-edit-time-block="'+escapeHTML(block.id)+'">ویرایش</button></article>'});});
      tasks.forEach(item => {
        const link = externalAnchor(item.url, 'بازکردن منبع');
        const domain = domainById(item.area);
        items.push({time:item.time || '09:00', html:
          '<article class="week-agenda-item week-agenda-task"><div class="week-agenda-time">' + escapeHTML(faDigits(item.time || '09:00')) + '</div>' +
          '<div class="week-agenda-copy"><b>' + escapeHTML(item.title) + '</b><small>موعد کار · ' + escapeHTML(domain ? domain.name : 'بدون حوزه') + ' · ' + escapeHTML(String(item.lane || 'inbox').toUpperCase()) + '</small>' +
          (item.description ? '<p>' + escapeHTML(item.description) + '</p>' : '') +
          (link ? '<div class="resource-links">' + link + '</div>' : '') +
          '</div><button class="mini-icon" type="button" data-edit-task="' + escapeHTML(item.id) + '">ویرایش</button></article>'});
      });
      items.sort((a,b) => Core.parseTime(a.time) - Core.parseTime(b.time));
      const parts = Core.jalaliParts(day);
      const weekday = new Intl.DateTimeFormat('fa-IR',{weekday:'long'}).format(day);
      return '<section class="week-agenda-day"><header><div><b>' + escapeHTML(weekday) + '</b><small>' + fa(parts.day) + ' · ' + escapeHTML(getJalaliMonthLabel(day)) + '</small></div><span>' +
        fa(events.length) + ' رویداد · ' + fa(timeBlocks.length) + ' Time Block · ' + fa(tasks.length) + ' موعد</span></header><div class="week-agenda-items">' +
        (items.length ? items.map(item => item.html).join('') : empty('برنامه‌ای ثبت نشده','برای افزودن رویداد، از دکمهٔ ثبت رویداد استفاده کن.')) +
        '</div></section>';
    }).join('');
    const hours = Math.floor(totalMinutes/60), minutes = totalMinutes%60;
    $('#weekHours').textContent = fa(hours) + ' ساعت و ' + fa(minutes) + ' دقیقه زمان‌بندی‌شده';
    $('#weekAgenda').innerHTML = markup;
  }

  function toast(message, kind = 'success') {
    const element = $('#toast');
    if (!element) return;
    element.textContent = message;
    element.dataset.kind = kind;
    element.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => element.classList.remove('show'), 2600);
  }

  window.addEventListener('error', event => {
    const message = String(event.message || 'unknown error');
    // ResizeObserver loop warnings are harmless browser noise emitted while the charts are
    // re-measured; surfacing them as "unexpected error" toast scares people into reloading.
    // The browser already reports this as a console warning; logging it again as an
    // error would make a harmless re-measure look like a defect in diagnostics.
    if (/ResizeObserver loop/.test(message)) { console.debug('K18OS resize observer warning:', message); return; }
    console.error('K18OS runtime error:', message);
    toast('خطای غیرمنتظره رخ داد؛ داده‌های ذخیره‌شده حفظ شده‌اند. صفحه را تازه‌سازی کن.', 'error');
  });
  window.addEventListener('unhandledrejection', event => {
    const reason = event.reason;
    console.error('K18OS unhandled rejection:', reason instanceof Error ? reason.message : 'non-error rejection');
    toast('یک عملیات کامل نشد؛ داده‌های محلی حفظ شده‌اند. وضعیت اتصال یا ذخیره‌سازی را بررسی کن.', 'error');
  });

  // "Which copy am I looking at, and is anything still waiting to leave this
  // device?" is the question a second device raises. It is answered from one
  // small record and the in-memory queue depth, not from a guess.
  function noteCloudWrite(by) {
    try {
      Store.set('provenance', JSON.stringify({ by, at: nowISO() }));
    } catch {}
    renderSyncProvenance();
  }

  function renderSyncProvenance() {
    const node = $('#syncProvenance');
    if (!node) return;
    let record = null;
    try { record = JSON.parse(Store.get('provenance') || 'null'); } catch {}
    const pending = pendingCloudEdits
      ? fa(pendingCloudEdits) + ' تغییر در انتظار ارسال · '
      : '';
    if (!navigator.onLine) {
      node.textContent = pending + 'آفلاین؛ تغییرات روی همین دستگاه می‌ماند و پس از اتصال ارسال می‌شود.';
      return;
    }
    if (!record?.at || !Number.isFinite(Date.parse(record.at))) {
      node.textContent = pending + 'هنوز نوشتن ابری ثبت نشده است.';
      return;
    }
    const when = new Intl.DateTimeFormat('fa-IR', { timeStyle: 'short' }).format(new Date(record.at));
    node.textContent = pending + (record.by === 'this' ? 'آخرین نوشتن ابری از این دستگاه' : 'آخرین نوشتن ابری از دستگاه دیگر') + ' · ' + when;
  }

  function setCloudStatus(message, detail = message) {
    const status = $('#storageStatus'), info = $('#cloudSyncDetail'), shell = $('#localState');
    // The header is chrome, not a log. It keeps one state dot and stays wordless
    // while sync is healthy; only a state the user must act on earns a sentence.
    // The full detail always lands in the settings card, where it belongs.
    if (status) {
      const needsAttention = /ناموفق|برقرار نشد|خطا/.test(message);
      status.textContent = needsAttention ? message : '';
      shell?.classList.toggle('is-warn', !needsAttention && /لازم است|در صف|آماده‌سازی|آفلاین/.test(message));
      shell?.classList.toggle('is-error', needsAttention);
      shell?.setAttribute('title', message);
    }
    if (info) info.textContent = detail;
  }

  // The workspace endpoint is authenticated with a per-deployment sync key.
  // It is stored only in this browser and sent as a header, never in the URL.
  function cloudSyncKey() {
    try { return (Store.get('cloudKey') || '').trim(); } catch { return ''; }
  }

  function storeCloudSyncKey(value) {
    const key = String(value || '').trim();
    try {
      if (key) Store.set('cloudKey', key);
      else Store.remove('cloudKey');
      return true;
    } catch { return false; }
  }

  function cloudAuthError(error) {
    return /HTTP 401|HTTP 503/.test(String(error?.message || ''));
  }

  function cloudOfflineForAuth() {
    cloudReady = false;
    cloudEtag = null;
    setCloudStatus('کلید همگام‌سازی لازم است', 'برای همگام‌سازی با فضای ابری، کلید را در تنظیمات › ذخیره‌سازی وارد کن. داده‌ها روی همین دستگاه محفوظ‌اند.');
  }

  function setCloudKeyStatus(message, tone = '') {
    const element = $('#cloudKeyStatus');
    if (!element) return;
    element.textContent = message;
    element.dataset.tone = tone;
  }

  function refreshCloudKeyField() {
    const input = $('#cloudSyncKey');
    if (!input) return;
    const saved = cloudSyncKey();
    if (!input.value && saved) input.value = saved;
    setCloudKeyStatus(saved
      ? 'کلید روی همین دستگاه ذخیره شده است؛ در خروجی پشتیبان نوشته نمی‌شود.'
      : 'هنوز کلیدی روی این دستگاه ذخیره نشده است؛ بدون کلید، همگام‌سازی ابری کار نمی‌کند.', saved ? 'ok' : 'warn');
    renderSyncProvenance();
  }

  $('#saveCloudKey')?.addEventListener('click', () => {
    const input = $('#cloudSyncKey');
    const key = String(input?.value || '').trim();
    if (!key) { setCloudKeyStatus('کلید خالی است.', 'error'); input?.focus(); return; }
    if (key.length < CLOUD_KEY_MIN_LENGTH) { setCloudKeyStatus('کلید باید حداقل ' + CLOUD_KEY_MIN_LENGTH + ' نویسه باشد.', 'error'); input?.focus(); return; }
    if (!storeCloudSyncKey(key)) { setCloudKeyStatus('ذخیرهٔ کلید در این مرورگر ممکن نشد.', 'error'); return; }
    cloudReady = false;
    cloudEtag = null;
    setCloudKeyStatus('کلید ذخیره شد؛ در حال همگام‌سازی…', 'ok');
    syncCloudState();
  });

  // A key has to be long and random, and asking a person to invent 32 characters
  // is how weak keys get chosen. The wizard generates one locally, never sends it
  // anywhere, and states the one host-side step the operator still owns.
  $('#generateCloudKey')?.addEventListener('click', async () => {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    const key = 'K18OS-' + btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, '').slice(0, 32);
    const input = $('#cloudSyncKey');
    if (input) {
      input.value = key;
      input.type = 'text';
      input.focus();
      input.select();
    }
    let copied = false;
    try {
      await navigator.clipboard?.writeText(key);
      copied = true;
    } catch {
      copied = false;
    }
    setCloudKeyStatus(
      (copied ? 'کلید تازه ساخته و در حافظه کپی شد. ' : 'کلید تازه ساخته شد؛ از کادر کپی کن. ') +
      'آن را در تنظیمات استقرار (همان متغیر محیطی که در همین کارت توضیح داده شده) ثبت کن، بعد «ذخیره و همگام‌سازی» را بزن.',
      'warn'
    );
  });

  $('#testCloudKey')?.addEventListener('click', async () => {
    const input = $('#cloudSyncKey');
    const key = String(input?.value || '').trim() || cloudSyncKey();
    if (!key) { setCloudKeyStatus('اول کلید را وارد کن.', 'error'); return; }
    setCloudKeyStatus('در حال تست اتصال…');
    try {
      const response = await fetch('/api/state', { method: 'GET', cache: 'no-store', credentials: 'same-origin', headers: { Accept: 'application/json', 'X-K18OS-Key': key }, signal: AbortSignal.timeout(10000) });
      if (response.status === 401) { setCloudKeyStatus('کلید درست نیست یا با این استقرار هم‌خوان نیست.', 'error'); return; }
      if (response.status === 503) { setCloudKeyStatus('سرور کلید همگام‌سازی را تنظیم نکرده است.', 'error'); return; }
      if (!response.ok) { setCloudKeyStatus('اتصال برقرار نشد (HTTP ' + response.status + ').', 'error'); return; }
      setCloudKeyStatus('اتصال و کلید تأیید شد.', 'ok');
    } catch {
      setCloudKeyStatus('تست اتصال ناموفق بود؛ شبکه را بررسی کن.', 'error');
    }
  });

  $('#clearCloudKey')?.addEventListener('click', () => {
    storeCloudSyncKey('');
    cloudReady = false;
    cloudEtag = null;
    const input = $('#cloudSyncKey');
    if (input) input.value = '';
    setCloudKeyStatus('کلید از این دستگاه حذف شد.', 'warn');
    setCloudStatus('کلید همگام‌سازی لازم است', 'کلید از دستگاه حذف شد؛ دادهٔ محلی دست‌نخورده است.');
  });

  document.addEventListener('DOMContentLoaded', refreshCloudKeyField, { once: true });

  function hasUserData(value) {
    const exam = value?.exam || {};
    const teamsDifferFromDefaults = Array.isArray(value?.teams) && JSON.stringify(value.teams) !== JSON.stringify(DEFAULT_TEAMS);
    return Object.keys(value?.__k18osLocalData || {}).length > 0 ||
      ['tasks','projects','domains','domainEntries','events','timeBlocks','reviews','notes','taskHistory','plans'].some(key => Array.isArray(value?.[key]) && value[key].length > 0) ||
      teamsDifferFromDefaults ||
      Boolean(exam.target || exam.track || exam.date || exam.rank || exam.notes || exam.subjects?.length || exam.studyLogs?.length);
  }


  const CLOUD_LOCAL_KEYS = Store.CLOUD_MIRRORED_KEYS;

  function cloudSnapshot() {
    const snapshot = safeClone(state);
    snapshot.__k18osLocalData = {};
    for (const key of CLOUD_LOCAL_KEYS) {
      try { const value = Store.raw(key); if (value !== null) snapshot.__k18osLocalData[key] = value; } catch {}
    }
    return snapshot;
  }

  function applyCloudState(remote) {
    if (!remote || typeof remote !== 'object') return false;
    const incoming = safeClone(remote);
    const localData = incoming.__k18osLocalData || {};
    delete incoming.__k18osLocalData;
    for (const key of CLOUD_LOCAL_KEYS) {
      try { if (Object.prototype.hasOwnProperty.call(localData, key)) Store.setRaw(key, localData[key]); } catch {}
    }
    const syncedTheme = localData[Store.KEYS.theme];
    if (syncedTheme && Data.THEMES.includes(syncedTheme)) {
      swapTheme(syncedTheme);
      const meta = /** @type {HTMLMetaElement | null} */ (document.querySelector('meta[name="theme-color"]'));
      if (meta) meta.content = Data.THEME_COLORS[syncedTheme] || '#080d10';
    }
    state = Data.normalizeWorkspace(incoming, defaultState);
    try { state = Data.applyDeletionTombstones(state, JSON.parse(localData[Store.KEYS.tombstones] || '[]')); }
    catch (tombstoneError) { console.warn('K18OS: cloud deletion tombstones could not be applied.', tombstoneError); }
    resetSelection();
    visibleTeams = new Set(state.teams.map(team => team.id));
    if (!storageRecoveryBlocked) {
      try { localStore.write(state); localHadStoredState = true; mirrorSoon(); }
      catch (error) { console.warn('K18OS: cloud data loaded but local cache failed.', error); }
    } else {
      console.warn('K18OS: cloud state is available, but damaged local source remains untouched until recovery.');
    }
    render();
    window.K18SettingsUI?.reloadFromStorage?.();
    window.K18NotificationsUI?.reloadFromStorage?.();
    return true;
  }

  async function readCloudState() {
    const key = cloudSyncKey();
    if (!key) { const auth = new Error('Cloud read failed: HTTP 401'); throw auth; }
    const response = await fetch('/api/state', { method: 'GET', cache: 'no-store', credentials: 'same-origin', headers: { Accept: 'application/json', 'X-K18OS-Key': key }, signal: AbortSignal.timeout(10000) });
    if (response.status === 404) return { state: null, etag: null };
    if (!response.ok) throw new Error('Cloud read failed: HTTP ' + response.status);
    const payload = await response.json();
    return { state: payload.state, etag: strongEtag(payload.etag || response.headers.get('ETag')) };
  }

  async function writeCloudState(snapshot, etag, attempt = 0) {
    const key = cloudSyncKey();
    if (!key) throw new Error('Cloud write failed: HTTP 401');
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json', 'X-K18OS-Key': key };
    const validator = strongEtag(etag);
    if (validator) headers['If-Match'] = validator;
    else headers['If-None-Match'] = '*';
    const response = await fetch('/api/state', {
      method: 'PUT', cache: 'no-store', credentials: 'same-origin',
      headers, body: JSON.stringify({ state: snapshot })
    });
    if (response.status === 409 && attempt < 2) {
      const latest = await readCloudState();
      if (!latest.state) {
        cloudEtag = latest.etag;
        return writeCloudState(snapshot, cloudEtag, attempt + 1);
      }
      // A concurrent write from another device is not a reason to drop this
      // device's edits: union both snapshots, apply the result, and retry only
      // while the merge still carries data the server does not have.
      const merged = Data.mergeWorkspaceStates(snapshot, latest.state);
      const mergedHasNewData = snapshotFingerprint(merged) !== snapshotFingerprint(latest.state);
      if (mergedHasNewData) merged.updatedAt = nowISO();
      cloudEtag = latest.etag;
      applyCloudState(merged);
      noteCloudWrite('other');
      if (mergedHasNewData) return writeCloudState(cloudSnapshot(), cloudEtag, attempt + 1);
      setCloudStatus('اطلاعات دو دستگاه ادغام شد', 'تغییر هم‌زمان دستگاه دیگر بدون از دست رفتن کار این دستگاه اعمال شد.');
      return true;
    }
    if (!response.ok) throw new Error('Cloud write failed: HTTP ' + response.status);
    const result = await response.json();
    cloudEtag = strongEtag(response.headers.get('ETag') || result.etag) || cloudEtag;
    pendingCloudEdits = 0;
    noteCloudWrite('this');
    return true;
  }

  async function syncCloudState() {
    renderSyncProvenance();
    if (!navigator.onLine) return;
    // An explicit "sync now" must never be dropped because a background pass is
    // already in flight: record the intent and run again as soon as it finishes,
    // otherwise the button reports a request that never happened.
    if (cloudSyncBusy) { cloudSyncFollowUp = true; return; }
    cloudSyncBusy = true;
    const revisionAtStart = localRevision;
    const localSnapshot = cloudSnapshot();
    try {
      const remote = await readCloudState();
      if (revisionAtStart !== localRevision) {
        cloudEtag = remote.etag;
        cloudReady = true;
        queueCloudSync();
        return;
      }
      cloudEtag = remote.etag;
      if (!remote.state) {
        cloudReady = true;
        if (hasUserData(localSnapshot)) await writeCloudState(localSnapshot, cloudEtag);
        setCloudStatus('همگام‌سازی فعال', 'فضای ابری خصوصی آماده است؛ اطلاعات این دستگاه بارگذاری شد.');
      } else if (!hasUserData(localSnapshot) || (localRevision === 0 && !localHadStoredState)) {
        // Adopt the cloud only when this device has nothing of its own: an empty
        // workspace, or the untouched seed a first run starts from. The second
        // clause used to be just `!localHadStoredState`, which also matched a
        // device where the user had imported a backup or typed records after a
        // cold boot: the first sync then replaced that work with the cloud copy.
        // A local edit bumps localRevision, so anything the user created since
        // boot now goes through the merge below instead of being overwritten.
        applyCloudState(remote.state);
        noteCloudWrite('other');
        setCloudStatus('همگام‌سازی فعال', 'آخرین اطلاعات مشترک از فضای ابری دریافت شد.');
        cloudReady = true;
      } else {
        const merged = Data.mergeWorkspaceStates(localSnapshot, remote.state);
        applyCloudState(merged);
        // The screen now shows records this device did not create, so the status
        // line says so instead of claiming a local write.
        noteCloudWrite('other');
        cloudReady = true;
        if (snapshotFingerprint(cloudSnapshot()) !== snapshotFingerprint(remote.state)) {
          await writeCloudState(cloudSnapshot(), cloudEtag);
          setCloudStatus('همگام‌سازی فعال', 'اطلاعات دو دستگاه بدون حذف رکوردهای مستقل ادغام شد.');
        } else {
          setCloudStatus('همگام‌سازی فعال', 'همهٔ اطلاعات از قبل با فضای ابری همگام بود.');
        }
      }
    } catch (error) {
      console.warn('K18OS: cloud sync unavailable; local data remains safe.', error);
      if (cloudAuthError(error)) { cloudOfflineForAuth(); return; }
      setCloudStatus('ذخیرهٔ محلی فعال', 'اتصال ابری برقرار نشد؛ اطلاعات روی همین دستگاه محفوظ است و با اتصال دوباره تلاش می‌شود.');
    } finally {
      cloudSyncBusy = false;
      if (cloudSyncFollowUp) {
        cloudSyncFollowUp = false;
        setTimeout(syncCloudState, 0);
      }
    }
  }

  function queueCloudSync() {
    if (!cloudReady) return;
    clearTimeout(cloudSyncTimer);
    setCloudStatus('در صف همگام‌سازی…', 'تغییرات ابتدا محلی ذخیره شده‌اند.');
    cloudSyncTimer = setTimeout(async () => {
      if (!navigator.onLine) { setCloudStatus('ذخیرهٔ محلی فعال', 'آفلاین هستی؛ همگام‌سازی پس از اتصال انجام می‌شود.'); return; }
      try {
        await writeCloudState(cloudSnapshot(), cloudEtag);
        setCloudStatus('همگام‌سازی فعال', 'آخرین تغییرات با فضای ابری خصوصی همگام شد.');
      } catch (error) {
        console.warn('K18OS: cloud write queued for retry.', error);
        if (cloudAuthError(error)) cloudOfflineForAuth();
        else setCloudStatus('ذخیرهٔ محلی فعال', 'ارسال ابری ناموفق بود؛ با اتصال بعدی دوباره تلاش می‌شود.');
      }
    }, 650);
  }

  function persist(showError = true) {
    if (storageRecoveryBlocked) {
      if (showError) toast('دادهٔ قبلی هنوز ایمن‌سازی نشده؛ ابتدا خروجی بازیابی اضطراری بگیر یا یک پشتیبان معتبر بازیابی کن.', 'error');
      return false;
    }
    state.updatedAt = nowISO();
    localRevision++;
    try {
      state.schemaVersion = Data.CURRENT_SCHEMA_VERSION;
      // Another tab may have written since our last save. Fold that snapshot in
      // before writing so one tab can never erase the other's newest records.
      if (externalWorkspaceRaw) {
        const pending = externalWorkspaceRaw;
        externalWorkspaceRaw = null;
        try {
          let tombstones = [];
          try { tombstones = JSON.parse(Store.get('tombstones') || '[]'); } catch {}
          state = Data.mergeExternalSnapshot(state, pending, { fallback: defaultState, tombstones });
        } catch (mergeError) {
          console.warn('K18OS: could not merge a snapshot from another tab.', mergeError);
        }
      }
      localStore.write(state);
      mirrorSoon();
      if (cloudSyncKey()) pendingCloudEdits += 1;
      renderSyncProvenance();
      if (cloudReady) queueCloudSync();
      else setCloudStatus('ذخیرهٔ محلی فعال', 'در حال آماده‌سازی همگام‌سازی ابری…');
      return true;
    } catch (error) {
      console.error('K18OS: save failed.', error);
      if (showError) toast('ذخیره‌سازی مرورگر در دسترس نیست؛ فوراً خروجی JSON بگیر.', 'error');
      return false;
    }
  }

  function navigate(view, options = {}) {
    const valid = ['home','execution','hub','projects','plans','domains','calendar','exam','review','settings'];
    if (!valid.includes(view)) return;
    // Hub scoping lasts only while the user is on that hub's page. Any other
    // destination — including the all-domains page — resets it, so a stale hub
    // never silently filters a later form.
    if (view === 'domains' && Object.prototype.hasOwnProperty.call(options, 'hubCategory')) {
      enterHub(options.hubCategory || '');
    } else {
      enterHub('');
    }
    activeView = view;
    $$('.view').forEach(section => section.classList.toggle('active', section.id === `view-${view}`));
    $$('[data-view]').forEach(button => {
      const active = button.dataset.view === view;
      button.classList.toggle('active', active);
      button.setAttribute('aria-controls', `view-${button.dataset.view}`);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    syncMobileNavLens();
    const names = {home:'نمای کلی',execution:'میز اجرا',hub:'هاب اصلی',projects:'پروژه‌ها و سیستم‌ها',plans:'مسترپلن',domains:'حوزه‌های زندگی',calendar:'تقویم و زمان',exam:'کنکور کارشناسی ارشد',review:'مرور و یادداشت‌ها',settings:'تنظیمات و داده‌ها'};
    // A hub category filter changes what the domains view shows, so the breadcrumb
    // has to name it; otherwise the user cannot tell why only a few domains appear.
    const hubCategory = view === 'domains' ? activeHubCategory() : null;
    $('#crumb').textContent = hubCategory ? `هاب مرکزی › ${hubCategory.title}` : names[view];
    render();
    window.scrollTo({top:0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  }

  // The mobile bar is a dark capsule with a frosted glass lens riding the active
  // cell: the glass is a touch wider and taller than the button, so it reads as a
  // lens resting on the bar instead of a highlight painted inside it. Geometry is
  // measured, never guessed, so it lands on the active button in both directions
  // (RTL/LTR), after a resize and after a theme change.
  function syncMobileNavLens() {
    const nav = document.getElementById('mobileNav');
    if (!nav) return;
    let lens = nav.querySelector('.mobile-nav-lens');
    if (!lens) {
      lens = document.createElement('span');
      lens.className = 'mobile-nav-lens';
      lens.setAttribute('aria-hidden', 'true');
      lens.innerHTML = '<span class="mobile-nav-lens__band"></span><span class="mobile-nav-lens__glint"></span>';
      nav.insertBefore(lens, nav.firstChild);
    }
    const active = nav.querySelector('button.active');
    // Views such as review, analytics and exam have no tab of their own. A glass
    // parked on the last tab would claim that tab is current, so it hides.
    if (!active) { nav.classList.remove('has-lens'); return; }
    const rect = active.getBoundingClientRect();
    const navRect = nav.getBoundingClientRect();
    if (!rect.width || !navRect.width) return;
    const LENS_BLEED = 4;   // each side of the glass overhangs its cell by 4px
    const LENS_MIN = 56;    // narrower than this and the glass stops reading as a lens
    // On the first and last tab an overhanging glass reaches past the cell and
    // paints over the capsule's rim, which reads as a broken, clipped edge. The
    // travel is therefore clamped inside the rim; the glass still covers its cell.
    const LENS_INSET = 2;
    const first = !nav.classList.contains('has-lens');
    const width = Math.round(Math.max(LENS_MIN, rect.width + LENS_BLEED * 2));
    const travel = rect.left - navRect.left - nav.clientLeft - LENS_BLEED;
    const x = Math.round(Math.max(LENS_INSET, Math.min(travel, nav.clientWidth - width - LENS_INSET)));
    nav.style.setProperty('--lens-x', `${Math.round(x)}px`);
    nav.style.setProperty('--lens-w', `${Math.round(width)}px`);
    nav.classList.add('has-lens');
    // The glass must not slide in from the left edge on first paint; it travels
    // only after it has been placed once.
    if (first) requestAnimationFrame(() => nav.classList.add('lens-animated'));
  }

  // The view layer (renders, cards, dialogs, form controls, filters) lives in
  // views-app.js. Every shell value it reads is an accessor, so a cloud merge or
  // a reload can never be painted from a stale capture.
  const AppViews = window.K18AppViews;
  if (!AppViews) throw new Error('K18OS app views must load before the app');
  AppViews.init({
    get state() { return state; },
    get activeView() { return activeView; },
    set activeView(value) { activeView = value; },
    get formType() { return formType; },
    set formType(value) { formType = value; },
    get editId() { return editId; },
    set editId(value) { editId = value; },
    get selectedDay() { return selectedDay; },
    set selectedDay(value) { selectedDay = value; },
    get eventDraftTime() { return eventDraftTime; },
    set eventDraftTime(value) { eventDraftTime = value; },
    get planPhasePlanId() { return planPhasePlanId; },
    set planPhasePlanId(value) { planPhasePlanId = value; },
    get visibleTeams() { return visibleTeams; },
    get openProjectPhases() { return openProjectPhases; },
    persist, toast, navigate, taskHistoryMarkup, renderWeeklyAgenda, safeClone, taskHistoryFor,
    HUB_CATEGORIES, LEGACY_DOMAIN_CATEGORIES, DEFAULT_TEAMS
  });
  const {
    teamById, domainById, domainCategoryFor, activeHubCategory,
    render, renderHome, renderTasks, renderProjects, renderDomains, renderReviews, renderNotes,
    renderWeekCalendar, renderMonthCalendar, setCalendarMode,
    renderExam, saveExamConfig, addExamSubject, addStudyLog,
    openModal, closeModal, askConfirm, settleConfirm, bindFormControls,
    openHubScopedForm, openHomeDrill, planById,
    fullJalaliDate, knownHoliday, getJalaliMonthLabel
  } = AppViews;
  const viewState = AppViews.viewState;
  const patchViewState = AppViews.patchViewState;
  const enterHub = AppViews.enterHub;
  const resetSelection = AppViews.resetSelection;

  function saveForm(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    const now = nowISO();
    if (!String(data.title || data.name || '').trim()) { toast('عنوان را وارد کن.', 'error'); return; }
    // The form is `novalidate` so the browser never answers in its own language:
    // every required field is checked here and reported with the app's own label.
    const missing = [...form.querySelectorAll('[required]')]
      .find(element => !['radio','hidden','checkbox'].includes(element.type) && !String(element.value || '').trim());
    if (missing) {
      const label = missing.closest('.field')?.querySelector('label')?.textContent?.replace('*', '').trim() || 'فیلد';
      toast(`«${label}» را کامل کن.`, 'error');
      missing.focus();
      return;
    }
    if (!safeLinkFields(data, form)) return;
    // Master plan labels are validated once for every record type that carries
    // one; a stale or mismatched phase must never be saved silently.
    data.planId = String(data.planId || '').trim();
    data.planPhaseId = String(data.planPhaseId || '').trim();
    if (data.planId || data.planPhaseId) {
      const plan = data.planId ? planById(data.planId) : null;
      if (!plan) { toast('پلن انتخاب‌شده دیگر وجود ندارد.', 'error'); return; }
      if (data.planPhaseId && !(plan.phases || []).some(phase => phase.id === data.planPhaseId)) {
        toast('فاز انتخاب‌شده به این پلن تعلق ندارد.', 'error'); return;
      }
      if (!data.planPhaseId) data.planPhaseId = '';
    } else {
      data.planPhaseId = '';
    }
    // Every record type persists through one named handler; adding a type is a
    // row in this table, not another else-if in a function that already had 199
    // branches. saveEvent also carries the event-only preflight checks.
    const saveRecord = SAVE_RECORDS[formType];
    if (saveRecord && saveRecord(data, now, form) === false) return;

    persist();
    closeModal();
    render();
    toast('ذخیره شد');
  }

  const SAVE_RECORDS = {
    timeBlock: saveTimeBlock,
    task: saveTask,
    project: saveProject,
    event: saveEvent,
    domain: saveDomain,
    subject: saveSubject,
    note: saveNote,
    plan: savePlan,
    planPhase: savePlanPhase
  };

  // One record type. Returns false when a validation error was already
  // reported, so the caller stops before persist()/render().
  function saveTimeBlock(data, now) {
    const zone=String(data.timeZone||Data.normalizeSettings({}).timeZone).trim();
    if(!Time.validTimeZone(zone)){toast('منطقه زمانی معتبر نیست.','error');return false;}
    if(!Core.fromISO(data.date)||!Core.fromISO(data.endDate)){toast('تاریخ شروع و پایان معتبر نیست.','error');return false;}
    const policy=['earlier','later'].includes(data.dstDisambiguation)?data.dstDisambiguation:'ask';
    const resolve=(date,time,label)=>{const wall=Time.resolveZonedDateTime(date,time,zone);if(wall.status==='nonexistent')throw new Error('ساعت '+label+' به‌دلیل تغییر ساعت فصلی وجود ندارد.');if(wall.status==='ambiguous'&&policy==='ask')throw new Error('ساعت '+label+' مبهم است؛ زمان اول یا دوم را انتخاب کن.');if(!wall.instants.length)throw new Error('زمان '+label+' قابل تبدیل نیست.');return wall.instants[policy==='later'?wall.instants.length-1:0];};
    let startAt,endAt;try{startAt=resolve(data.date,data.startTime,'شروع');endAt=resolve(data.endDate,data.endTime,'پایان');}catch(error){toast(error.message,'error');return false;}
    const actualRaw=String(data.actualMinutes??'').trim();
    const actualMinutesRecorded=actualRaw!=='';
    const actualMinutes=actualMinutesRecorded?Number(actualRaw):null;
    if(actualMinutesRecorded&&(!Number.isInteger(actualMinutes)||actualMinutes<0||actualMinutes>1440)){toast('دقیقه واقعی باید عدد صحیح بین صفر تا ۱۴۴۰ باشد.','error');return false;}
    if(data.taskId&&!state.tasks.some(item=>item.id===data.taskId)){toast('کار مرتبط دیگر وجود ندارد.','error');return false;}
    if(data.projectId&&!state.projects.some(item=>item.id===data.projectId)){toast('پروژه مرتبط دیگر وجود ندارد.','error');return false;}
    const existing=editId?state.timeBlocks.find(item=>item.id===editId):null;
    if(editId&&!existing){toast('Time Block موردنظر پیدا نشد.','error');return false;}
    let normalized;try{normalized=Time.normalizeTimeBlock({id:existing?.id||makeId('time-block'),title:data.title,startAt,endAt,timeZone:zone,category:data.category,taskId:data.taskId,projectId:data.projectId,actualMinutesRecorded,actualMinutes,notes:data.notes,createdAt:existing?.createdAt||now,updatedAt:now});}catch(error){toast(error.message,'error');return false;}
    if(existing)Object.assign(existing,normalized);else state.timeBlocks.unshift(normalized);
    return true;
  }
  // One record type. Returns false when a validation error was already
  // reported, so the caller stops before persist()/render().
  function saveTask(data, now) {
    const existing = editId ? state.tasks.find(task => task.id === editId) : null;
    if (editId && !existing) { toast('این کار دیگر وجود ندارد؛ فهرست را تازه کن.', 'error'); return false; }
    const lane = data.status === 'done' ? 'done' : data.lane;
    const recurrence = ['none','daily','weekly','monthly'].includes(data.repeat) ? data.repeat : 'none';
    if (recurrence !== 'none' && !Core.fromISO(data.due)) { toast('برای کار تکرارشونده باید موعد شروع مشخص باشد.', 'error'); return false; }
    if (data.repeatUntil && (recurrence === 'none' || !Core.fromISO(data.repeatUntil) || data.repeatUntil < data.due)) {
      toast('تاریخ پایان تکرار باید برابر یا بعد از موعد شروع باشد.', 'error'); return false;
    }
    if (data.area && !state.domains.some(item => item.id === data.area)) { toast('حوزهٔ انتخاب‌شده دیگر وجود ندارد.', 'error'); return false; }
    if (data.projectId && !state.projects.some(item => item.id === data.projectId)) { toast('پروژهٔ انتخاب‌شده دیگر وجود ندارد.', 'error'); return false; }
    if (data.phaseId && !state.projects.some(project=>project.id===data.projectId&&(project.phases||[]).some(phase=>phase.id===data.phaseId))) { toast('فاز انتخاب‌شده به پروژهٔ مرتبط تعلق ندارد.', 'error'); return false; }
    if (data.status !== 'done') {
      // V6.1.6: lanes are not quotas. Keep the guard only to reject an unknown
      // lane, never to refuse a task because NOW or NEXT already has work.
      const laneCheck = Execution.canMoveToLane(state.tasks, lane, editId || '');
      if (!laneCheck.allowed) { toast(laneCheck.reason, 'error'); return false; }
    }
    const previous = existing ? safeClone(existing) : null;
    const normalized = Execution.normalizeTask({
      ...(previous || {}),
      ...data,
      id: existing?.id || makeId('task'),
      title: String(data.title || '').trim(),
      lane,
      status: data.status,
      done: data.status === 'done',
      priority: data.priority,
      area: data.area || '',
      projectId: data.projectId || '',
      phaseId: data.phaseId || '',
      tags: Execution.normalizeTags(data.tags),
      repeat: recurrence,
      repeatUntil: recurrence === 'none' ? '' : (data.repeatUntil || ''),
      due: data.due || '',
      time: data.time || '',
      createdAt: previous?.createdAt || now,
      updatedAt: now,
      completedAt: data.status === 'done' ? (previous?.completedAt || localISO()) : null,
      previousLane: data.status === 'done' ? (previous?.previousLane || previous?.lane || data.lane || 'inbox') : undefined
    });
    if (normalized.done) normalized.lane = 'done';
    if (!normalized.done) delete normalized.previousLane;
    if (existing) {
      const changes = Execution.diffTask(previous, normalized);
      if (Object.keys(changes).length) {
        Object.assign(existing, normalized);
        if (!previous.done && normalized.done) recordTaskHistory('completed', existing, changes);
        else if (previous.done && !normalized.done) recordTaskHistory('reopened', existing, changes);
        else {
          if (previous.lane !== normalized.lane) recordTaskHistory('moved', existing, changes);
          else if (previous.status !== normalized.status) recordTaskHistory('status_changed', existing, changes);
          else recordTaskHistory('updated', existing, changes);
        }
      } else {
        toast('تغییری برای ذخیره وجود ندارد.', 'info');
        return false;
      }
    } else {
      state.tasks.unshift(normalized);
      recordTaskHistory('created', normalized, {lane:{from:'',to:normalized.lane},status:{from:'',to:normalized.status}});
      if (normalized.done) recordTaskHistory('completed', normalized, {status:{from:'todo',to:'done'}});
    }
    return true;
  }
  // One record type. Returns false when a validation error was already
  // reported, so the caller stops before persist()/render().
  function saveProject(data, now) {
    const existing = editId ? state.projects.find(project => project.id === editId) : null;
    const normalized = window.K18ProjectEngine.normalizeProject({
      ...(existing || {}), ...data, id:existing?.id || makeId('project'),
      phases:existing?.phases || [], updatedAt:now
    });
    const validation = window.K18ProjectEngine.validateProject(normalized);
    if (!validation.valid) { toast(validation.errors.join('؛ '), 'error'); return false; }
    if (existing) Object.assign(existing, normalized);
    else state.projects.unshift(normalized);
    return true;
  }
  // One record type. Returns false when a validation error was already
  // reported, so the caller stops before persist()/render().
  function saveEvent(data, now, form) {
    if (!form.querySelector('input[name="teamId"]:checked')) { toast('تیم رویداد را انتخاب کن.', 'error'); return false; }
    if (!Core.fromISO(data.date)) { toast('تاریخ رویداد معتبر نیست.', 'error'); return false; }
    if (!/^\d{2}:\d{2}$/.test(String(data.time || ''))) { toast('ساعت شروع را کامل وارد کن.', 'error'); return false; }
    const duration = Number(data.duration);
    if (!Number.isFinite(duration) || duration < 15 || duration > 720 || duration % 15 !== 0) {
      toast('مدت رویداد باید مضربی از ۱۵ دقیقه، بین ۱۵ تا ۷۲۰ باشد.', 'error'); return false;
    }
    data.duration = duration;
    data.repeat = data.repeat === 'weekly' ? 'weekly' : 'none';
    if (data.repeat === 'weekly' && data.repeatUntil && data.repeatUntil < data.date) {
      toast('تاریخ پایان تکرار نمی‌تواند قبل از شروع رویداد باشد.', 'error'); return false;
    }
    if (data.repeat !== 'weekly') data.repeatUntil = '';
    const zone = String(data.timeZone || Data.normalizeSettings({}).timeZone).trim();
    if (!window.K18Time?.validTimeZone?.(zone)) { toast('منطقه زمانی معتبر نیست؛ از شناسه IANA مانند Asia/Tehran استفاده کن.', 'error'); return false; }
    const wall = window.K18Time.resolveZonedDateTime(data.date, data.time, zone);
    if (wall.status === 'nonexistent') { toast('این ساعت به‌دلیل تغییر ساعت فصلی در منطقه زمانی انتخاب‌شده وجود ندارد؛ ساعت دیگری انتخاب کن.', 'error'); return false; }
    if (wall.status === 'ambiguous' && !['earlier','later'].includes(data.dstDisambiguation)) { toast('این ساعت دو بار رخ می‌دهد؛ زمان اول یا دوم را در گزینه مربوط انتخاب کن.', 'error'); return false; }
    data.timeZone = zone;
    data.dstDisambiguation = ['earlier','later'].includes(data.dstDisambiguation) ? data.dstDisambiguation : 'ask';
    const existing = editId ? state.events.find(item => item.id === editId) : null;
    if (existing) Object.assign(existing, data, {updatedAt:now});
    else state.events.push({id:makeId('event'), ...data, createdAt:now});
    return true;
  }
  // One record type. Returns false when a validation error was already
  // reported, so the caller stops before persist()/render().
  function saveDomain(data, now) {
    const existing = editId ? state.domains.find(item => item.id === editId) : null;
    if (data.taxonomyId && !Data.DOMAIN_REGISTRY.some(item=>item.id===data.taxonomyId)) { toast('شناسه حوزه مادر معتبر نیست.', 'error'); return false; }
    data.taxonomyId = data.taxonomyId || '';
    data.category = String(data.category || '').trim();
    if (data.category && !HUB_CATEGORIES.some(category => category.id === data.category)) { toast('دستهٔ هاب معتبر نیست.', 'error'); return false; }
    for (const key of ['name','desc','scope','status','notes']) data[key] = String(data[key] || '').trim();
    if (!data.name) { toast('نام حوزه را کامل بنویس.', 'error'); return false; }
    const duplicateName = state.domains.find(item => item.id !== existing?.id
      && domainCategoryFor(item) === data.category
      && item.name.trim().toLocaleLowerCase('fa') === data.name.toLocaleLowerCase('fa'));
    if (duplicateName) { toast('در همین هاب حوزه‌ای با همین نام هست؛ همان رکورد را ویرایش کن.', 'error'); return false; }
    if (existing) {
      const duplicate=data.taxonomyId && state.domains.find(item=>item.id!==existing.id&&(item.taxonomyId===data.taxonomyId||item.id===data.taxonomyId));
      if(duplicate){toast('این حوزه مادر قبلاً ثبت شده است؛ همان رکورد را ویرایش کن.','error');return false;}
      const oldIdentity=existing.taxonomyId||existing.id,nextIdentity=data.taxonomyId||existing.id;
      const oldKeys=new Set([existing.id,existing.taxonomyId].filter(Boolean));
      const hasHistory=state.reviews.some(item=>oldKeys.has(item.domainId))||state.domainEntries.some(item=>oldKeys.has(item.domainId));
      if(oldIdentity!==nextIdentity&&hasHistory){toast('شناسهٔ حوزه به سابقهٔ داده و مرور متصل است و قابل تغییر نیست.','error');return false;}
      Object.assign(existing,data,{updatedAt:now});
    } else { const duplicate=data.taxonomyId && state.domains.find(item=>item.taxonomyId===data.taxonomyId || item.id===data.taxonomyId); if(duplicate){toast('این حوزه مادر قبلاً ثبت شده است؛ همان رکورد را ویرایش کن.','error');return false;} const created={id:makeId('domain'),...data,createdAt:now}; state.domains.unshift(created); patchViewState({selectedDomain:created.id}); }
    return true;
  }
  // One record type. Returns false when a validation error was already
  // reported, so the caller stops before persist()/render().
  function saveSubject(data, now) {
    const exam=state.exam||(state.exam={target:'',track:'',date:'',rank:'',notes:'',subjects:[],studyLogs:[]});
    exam.subjects=Array.isArray(exam.subjects)?exam.subjects:[];
    const name=String(data.name||'').trim();
    const coefficient=Math.round(Number(data.coefficient));
    if(!Number.isFinite(coefficient)||coefficient<1||coefficient>100){toast('ضریب درس باید عددی بین ۱ تا ۱۰۰ باشد.','error');return false;}
    const existing=editId?exam.subjects.find(item=>item.id===editId):null;
    if(editId&&!existing){toast('این درس دیگر وجود ندارد؛ صفحه را تازه کن.','error');return false;}
    const duplicate=exam.subjects.find(item=>item!==existing&&item.name.trim()===name);
    if(duplicate){toast('درسی با همین نام ثبت شده است؛ همان را ویرایش کن.','error');return false;}
    if(existing)Object.assign(existing,{name,coefficient});
    else exam.subjects.push({id:makeId('subject'),name,coefficient});
    return true;
  }
  // One record type. Returns false when a validation error was already
  // reported, so the caller stops before persist()/render().
  function saveNote(data, now) {
    const existing = editId ? state.notes.find(item => item.id === editId) : null;
    if (existing) Object.assign(existing, data, {updatedAt:now, updatedLabel:jalaliDate(new Date())});
    else state.notes.unshift({id:makeId('note'), ...data, createdAt:now, createdLabel:jalaliDate(new Date()), updatedLabel:jalaliDate(new Date())});
    return true;
  }
  // One record type. Returns false when a validation error was already
  // reported, so the caller stops before persist()/render().
  function savePlan(data, now) {
    const existing = editId ? planById(editId) : null;
    if (editId && !existing) { toast('این پلن دیگر وجود ندارد.', 'error'); return false; }
    const candidate = {
      ...(existing || {}), ...data,
      id: existing?.id || makeId('plan'),
      phases: existing?.phases || [],
      createdAt: existing?.createdAt || now,
      updatedAt: now
    };
    // Validate the raw form values, then trust the normalised plan it returns:
    // normalisation intentionally drops unparseable dates, so validating the
    // normalised copy would silently erase a typo instead of reporting it.
    const validation = PlanEngine.validatePlan(candidate);
    if (!validation.valid) { toast(validation.errors.join('؛ '), 'error'); return false; }
    if (existing) Object.assign(existing, validation.plan);
    else state.plans.unshift(validation.plan);
    return true;
  }
  // One record type. Returns false when a validation error was already
  // reported, so the caller stops before persist()/render().
  function savePlanPhase(data, now) {
    const plan = planById(planPhasePlanId);
    if (!plan) { toast('پلن این فاز پیدا نشد.', 'error'); return false; }
    plan.phases = Array.isArray(plan.phases) ? plan.phases : [];
    const existing = editId ? plan.phases.find(phase => phase.id === editId) : null;
    if (editId && !existing) { toast('این فاز دیگر وجود ندارد.', 'error'); return false; }
    const phaseId = existing?.id || makeId('phase');
    const phaseRaw = {
      ...(existing || {}), ...data,
      id: phaseId,
      order: existing?.order ?? plan.phases.length
    };
    const nextPhases = existing
      ? plan.phases.map(phase => phase.id === existing.id ? phaseRaw : phase)
      : plan.phases.concat(phaseRaw);
    const validation = PlanEngine.validatePlan({ ...plan, phases: nextPhases, updatedAt: now });
    if (!validation.valid) { toast(validation.errors.join('؛ '), 'error'); return false; }
    Object.assign(plan, validation.plan);
    return true;
  }

  function recordDeletionTombstone(collection, record) {
    const allowed = new Set(['tasks','projects','events','timeBlocks','notes','domains','plans','planPhases']);
    if (!allowed.has(collection) || !record?.id) return false;
    try {
      const raw = Store.get('tombstones');
      const entries = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(entries)) throw new Error('Deletion tombstone store is malformed');
      const id = collection + ':' + String(record.id);
      const tombstone = {id,collection,recordId:String(record.id),deletedAt:nowISO()};
      const next = entries.filter(item => item?.id !== id);
      next.push(tombstone);
      if (next.length > 10000) throw new Error('Deletion tombstone safety limit reached');
      Store.set('tombstones',JSON.stringify(next));
      return true;
    } catch (error) {
      console.error('K18OS: deletion tombstone could not be persisted.', error);
      toast('ثبت امن حذف ممکن نشد؛ برای جلوگیری از بازگشت یا از دست‌رفتن داده، حذف انجام نشد.', 'error');
      return false;
    }
  }

  async function deleteItem(type, id) {
    const labels = {task:'کار',project:'پروژه',event:'رویداد',timeBlock:'Time Block',note:'یادداشت',domain:'حوزه',plan:'مسترپلن'};
    const key = {task:'tasks',project:'projects',event:'events',timeBlock:'timeBlocks',note:'notes',domain:'domains',plan:'plans'}[type];
    const target = state[key]?.find(item => item.id === id);
    if (!target) return;
    if(type==='domain'){
      const domainKeys=new Set([target.id,target.taxonomyId].filter(Boolean));
      const hasHistory=state.reviews.some(item=>domainKeys.has(item.domainId))||state.domainEntries.some(item=>domainKeys.has(item.domainId));
      if(hasHistory){toast('این حوزه سابقهٔ داده یا مرور دارد؛ برای حفظ تاریخچه حذفش نمی‌کنیم.','error');return;}
    }
    const name = type === 'event' || type === 'timeBlock' || type === 'note' || type === 'domain'
      ? (target.title || target.name || labels[type])
      : target.title;
    const accepted = await askConfirm({
      title: `حذف ${labels[type]}`,
      message: `«${name}» حذف شود؟ این کار از طریق سطل بازیافت فایل پشتیبان قابل بازگشت نیست.`,
      confirmLabel: 'حذف کن'
    });
    if (!accepted) return;
    if (!recordDeletionTombstone(key,target)) return;
    if (type === 'task') {
      recordTaskHistory('deleted',target,{title:{from:target.title,to:'حذف‌شده'},lane:{from:target.lane,to:''}});
      state.timeBlocks.forEach(block=>{if(block.taskId===id)block.taskId='';});
    }
    if (type === 'project') {
      state.timeBlocks.forEach(block=>{if(block.projectId===id)block.projectId='';});
      for (const task of state.tasks.filter(item => item.projectId === id)) {
        const before = task.projectId;
        const beforePhase = task.phaseId;
        task.projectId = '';
        task.phaseId = '';
        task.updatedAt = nowISO();
        recordTaskHistory('updated',task,{projectId:{from:before,to:''},phaseId:{from:beforePhase,to:''}});
      }
    }
    if (type === 'plan') {
      // A plan is only a label: deleting it must never delete the work filed
      // under it, so every record keeps its identity and loses the stale label.
      for (const collection of ['tasks','projects','events','notes','timeBlocks','domains']) {
        for (const record of state[collection] || []) {
          if (record.planId !== id) continue;
          record.planId = '';
          record.planPhaseId = '';
          record.updatedAt = nowISO();
        }
      }
    }
    if (type === 'domain') {
      for (const task of state.tasks.filter(item => item.area === id)) {
        const before = task.area;
        task.area = '';
        task.updatedAt = nowISO();
        recordTaskHistory('updated',task,{area:{from:before,to:''}});
      }
      patchViewState({ selectedDomain: state.domains.find(domain => domain.id !== id && (!viewState.selectedHubCategory || domainCategoryFor(domain) === viewState.selectedHubCategory))?.id || '' });
    }
    state[key] = state[key].filter(item => item.id !== id);
    persist();
    if ($('#modal').classList.contains('open')) closeModal();
    render();
    toast(`${labels[type]} حذف شد؛ ارتباط‌های وابسته نیز پاک‌سازی شدند.`);
  }

  function addReview() {
    const review = {
      id:makeId('review'), date:localISO(), dateLabel:jalaliDate(new Date()),
      wins:$('#reviewWins').value.trim(), blocks:$('#reviewBlocks').value.trim(),
      stop:$('#reviewStop').value.trim(), next:$('#reviewNext').value.trim(),
      createdAt:nowISO()
    };
    if (![review.wins,review.blocks,review.stop,review.next].some(Boolean)) { toast('برای ذخیره مرور، حداقل یک بخش را تکمیل کن.', 'error'); return; }
    state.reviews.unshift(review);
    patchViewState({ reviewDraftDirty: false });
    persist(); renderReviews(); renderHome();
    // Clearing after the render leaves a blank form for the next review; the guard
    // stops later renders from refilling it with the review just saved.
    ['reviewWins','reviewBlocks','reviewStop','reviewNext'].forEach(id => { const field = $('#'+id); if (field) field.value = ''; });
    patchViewState({ reviewDraftDirty: true });
    toast('مرور ذخیره شد');
  }

  function openReview(id) {
    const review = state.reviews.find(item => item.id === id && !item.domainId);
    if (!review) return;
    patchViewState({ reviewDraftDirty: false });
    $('#reviewWins').value = review.wins || '';
    $('#reviewBlocks').value = review.blocks || '';
    $('#reviewStop').value = review.stop || '';
    $('#reviewNext').value = review.next || '';
    toast('مرور قبلی بارگذاری شد');
  }

  function setTeamVisibility(id, checked) {
    if (checked) visibleTeams.add(id); else visibleTeams.delete(id);
    renderWeekCalendar(); renderMonthCalendar();
  }

  const timeAtPointer = (dayColumn, clientY) => Core.formatTime(View.timeAtPointer(
    dayColumn.getBoundingClientRect(), clientY,
    { startHour: WEEK_START_HOUR, endHour: WEEK_END_HOUR }
  ));

  function handleCalendarKeyDown(event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const dayColumn = event.target.closest('[data-week-date]');
    if (!dayColumn || event.target.closest('[data-week-event],[data-week-time-block],[data-edit-task]')) return;
    event.preventDefault();
    selectedDay = dayColumn.dataset.weekDate;
    eventDraftTime = '09:00';
    openModal('event');
  }

  function handleMonthKeyDown(event) {
    const button = event.target.closest('#calGrid [data-day]');
    if (!button) return;
    // The grid is RTL, so ArrowLeft moves forward in time.
    const steps = {ArrowLeft: 1, ArrowRight: -1, ArrowUp: -7, ArrowDown: 7};
    let target = null;
    if (event.key in steps) {
      const current = Core.fromISO(button.dataset.day);
      if (!current) return;
      target = localISO(Core.addDays(current, steps[event.key]));
    } else if (event.key === 'Home' || event.key === 'End') {
      const days = $$('#calGrid [data-day]').map(node => node.dataset.day);
      target = event.key === 'Home' ? days[0] : days[days.length - 1];
    } else return;
    event.preventDefault();
    if (!target) return;
    selectedDay = target;
    renderMonthCalendar();
    /** @type {HTMLElement | null} */ (document.querySelector(`#calGrid [data-day="${target}"]`))?.focus();
  }

  function handleCalendarClick(event) {
    const eventButton = event.target.closest('[data-week-event]');
    if (eventButton) { openModal('event', eventButton.dataset.weekEvent); return; }
    const timeBlockButton=event.target.closest('[data-week-time-block]');
    if(timeBlockButton){openModal('timeBlock',timeBlockButton.dataset.weekTimeBlock);return;}
    const taskButton = event.target.closest('[data-edit-task]');
    if (taskButton) return; // Let the global task editor handle the click; do not open a new event.
    const dayColumn = event.target.closest('[data-week-date]');
    if (dayColumn) {
      selectedDay = dayColumn.dataset.weekDate;
      eventDraftTime = timeAtPointer(dayColumn, event.clientY);
      openModal('event');
    }
  }

  function handleDragStart(event) {
    const button = event.target.closest('[data-week-event]');
    if (!button || button.draggable === false || !event.dataTransfer) return;
    event.dataTransfer.setData('text/plain', button.dataset.weekEvent);
    event.dataTransfer.effectAllowed = 'move';
  }

  function handleDrop(event) {
    const column = event.target.closest('[data-week-date]');
    if (!column || !event.dataTransfer) return;
    event.preventDefault();
    const id = event.dataTransfer.getData('text/plain');
    const item = state.events.find(current => current.id === id);
    if (!item) return;
    item.date = column.dataset.weekDate;
    selectedDay = item.date;
    item.time = timeAtPointer(column, event.clientY);
    item.updatedAt = nowISO();
    persist(); renderWeekCalendar(); renderMonthCalendar(); toast('زمان رویداد جابه‌جا شد');
  }

  function openSearch() {
    searchReturnFocus = document.activeElement;
    $('#searchOverlay').hidden = false;
    $('#searchOverlay').classList.add('open');
    $('#searchInput').value = '';
    $('#searchResults').innerHTML = empty('عبارت جست‌وجو را وارد کن');
    setTimeout(() => $('#searchInput').focus(), 30);
  }

  function closeSearch() {
    $('#searchOverlay').classList.remove('open');
    $('#searchOverlay').hidden = true;
    if (searchReturnFocus?.isConnected) searchReturnFocus.focus();
  }

  function runSearch(query) {
    const { term, results } = Search.searchWorkspace(state, query, {
      labelDate: value => jalaliDate(Core.fromISO(value) || new Date())
    });
    if (!term) { $('#searchResults').innerHTML = empty('عبارت جست‌وجو را وارد کن'); return; }
    $('#searchResults').innerHTML = results.length ? results.map(item => `<button type="button" class="search-result" data-search-type="${item.type}" data-search-id="${escapeHTML(item.id)}"><span><b>${escapeHTML(item.title)}</b><small>${escapeHTML(item.meta)}</small></span><i aria-hidden="true">›</i></button>`).join('') : empty('نتیجه‌ای پیدا نشد');
  }

  function openSearchResult(type, id) {
    closeSearch();
    if (type === 'domain') { patchViewState({ selectedDomain: id }); navigate('domains'); return; }
    if (type === 'exam') { navigate('exam'); return; }
    if (type === 'task') openModal('task',id);
    if (type === 'project') openModal('project',id);
    if (type === 'event') { navigate('calendar'); openModal('event',id); }
    if (type === 'note') { navigate('review'); openModal('note',id); }
    if (type === 'plan') { navigate('plans'); openModal('plan',id); }
  }

  function exportRecoveryData() {
    const snapshots = [];
    try {
      const quarantined = Store.get('recovery');
      const current = localStore.readRaw();
      if (quarantined) snapshots.push({source:'quarantine',raw:quarantined});
      if (current && current !== quarantined && storageRecoveryBlocked) snapshots.push({source:'workspace',raw:current});
    } catch (error) {
      console.error('K18OS: recovery export could not read local storage.', error);
    }
    if (!snapshots.length) {
      toast('دادهٔ قرنطینه‌شده‌ای برای خروجی وجود ندارد.', 'info');
      return;
    }
    const payload = {app:'K18OS_RECOVERY',version:1,exportedAt:nowISO(),snapshots};
    const blob = new Blob([JSON.stringify(payload,null,2)], {type:'application/json;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = `K18OS-recovery-${localISO()}.json`;
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast('خروجی بازیابی اضطراری آماده شد');
  }

  function refreshRecoveryNotice() {
    const card = $('#recoveryCard');
    if (!card) return;
    let available = storageRecoveryAvailable || storageRecoveryBlocked;
    try { available = available || Boolean(Store.get('recovery')); } catch {}
    card.hidden = !available;
  }

  function exportData() {
    try {
      const payload = Data.createBackup(cloudSnapshot());
      const blob = new Blob([JSON.stringify(payload,null,2)], {type:'application/json;charset=utf-8'});
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `K18OS-backup-${localISO()}.json`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      toast('فایل پشتیبان آماده شد');
    } catch (error) {
      console.error('K18OS: backup export failed.', error);
      toast(error?.message || 'ساخت فایل پشتیبان ناموفق بود.', 'error');
    }
  }

  async function importData(file) {
    if (!file) return;
    try {
      if (Number(file.size) > Data.MAX_BACKUP_BYTES) throw new Error('Backup file exceeds the 5 MiB safety limit');
      const raw = Data.parseBackup(await file.text());
      const accepted = await askConfirm({title:'بازیابی پشتیبان',message:'اطلاعات فعلی با محتوای این فایل پشتیبان جایگزین شود؟ نسخهٔ فعلی روی همین دستگاه بازنویسی می‌شود.',confirmLabel:'جایگزین کن',danger:false});
      if (!accepted) return;
      const importedLocalData = raw.__k18osLocalData && typeof raw.__k18osLocalData === 'object' ? raw.__k18osLocalData : null;
      delete raw.__k18osLocalData;
      let nextState = Data.normalizeWorkspace(raw, defaultState);
      try {
        const tombstones = importedLocalData && typeof importedLocalData[Store.KEYS.tombstones] === 'string'
          ? JSON.parse(importedLocalData[Store.KEYS.tombstones]) : [];
        nextState = Data.applyDeletionTombstones(nextState, tombstones);
      } catch (tombstoneError) {
        console.warn('K18OS: backup deletion tombstones could not be applied.', tombstoneError);
      }
      const previousState = state;
      const wasRecoveryBlocked = storageRecoveryBlocked;
      state = nextState;
      storageRecoveryBlocked = false;
      if (!persist(false)) {
        storageRecoveryBlocked = wasRecoveryBlocked;
        state = previousState;
        throw new Error('K18OS_LOCAL_PERSIST_FAILED');
      }
      if (importedLocalData) {
        for (const key of CLOUD_LOCAL_KEYS) {
          try {
            if (Object.prototype.hasOwnProperty.call(importedLocalData, key)) Store.setRaw(key, importedLocalData[key]);
            else Store.removeRaw(key);
          } catch (storageError) { console.warn('K18OS: imported local preference could not be restored.', storageError); }
        }
        window.K18SettingsUI?.reloadFromStorage?.();
        window.K18NotificationsUI?.reloadFromStorage?.();
        if (cloudReady) queueCloudSync();
      } else {
        try { Store.remove('tombstones'); } catch (storageError) { console.warn('K18OS: stale deletion tombstones could not be cleared after backup restore.', storageError); }
      }
      visibleTeams = new Set(state.teams.map(team => team.id));
      navigate('home'); toast('پشتیبان بازیابی شد');
    } catch (error) {
      console.error(error);
      toast(error?.message === 'K18OS_LOCAL_PERSIST_FAILED' ? 'ذخیره‌سازی محلی ناموفق بود؛ اطلاعات قبلی حفظ شد.' : 'فایل پشتیبان معتبر یا قابل‌خواندن نیست.', 'error');
    } finally {
      $('#importFile').value = '';
    }
  }

  async function resetWorkspace() {
    if (storageRecoveryBlocked) {
      toast('به‌دلیل وجود دادهٔ آسیب‌دیده، بازنشانی تا زمان خروجی گرفتن یا بازیابی پشتیبان معتبر مسدود است.', 'error');
      return;
    }
    const accepted = await askConfirm({title:'پاک‌کردن همهٔ داده‌ها',message:'همه اطلاعات ذخیره‌شدهٔ K18OS روی این مرورگر پاک شود؟ قبل از ادامه خروجی پشتیبان بگیر؛ این کار قابل بازگشت نیست.',confirmLabel:'همه را پاک کن'});
    if (!accepted) return;
    try {
      clearTimeout(mirrorTimer);
      await mirror?.clear();
      localStore.clear();
      LEGACY_KEYS.forEach(key => Store.removeRaw(key));
      CLOUD_LOCAL_KEYS.forEach(key => Store.removeRaw(key));
      window.K18SettingsUI?.reloadFromStorage?.();
      window.K18NotificationsUI?.reloadFromStorage?.();
    } catch (error) { console.warn(error); }
    state = safeClone(defaultState);
    visibleTeams = new Set(state.teams.map(team => team.id));
    persist(); navigate('home'); toast('فضای کاری بازنشانی شد');
  }

  function bind() {
    bindNavigation();
    bindCreateAndDialogs();
    bindFiltersAndPanels();
    bindFormDelegation();
    bindCalendarAndReview();
    bindDataAndSearch();
    bindDelegatedClicks();
    bindGlobalKeys();
    bindInstallAndLens();
    bindFormControls();
  }

  // Destination changes: the rail, the shortcuts and the hub tabs.
  function bindNavigation() {
    $$('[data-view]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.view)));
    $$('[data-go]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.go)));
    $$('[data-hub-nav]').forEach(button => button.addEventListener('click', () => {
      navigate('domains', { hubCategory: button.dataset.hubNav });
    }));

  }

  // Create buttons and the dialog controls that open, cancel and confirm.
  function bindCreateAndDialogs() {
    ['newTask','newTask2','quickBtn'].forEach(id => { const element = $('#'+id); if (element) element.addEventListener('click', () => openModal('task')); });
    $('#newProject').addEventListener('click', () => openModal('project'));
    $('#newPlan')?.addEventListener('click', () => openModal('plan'));
    $('#newDomain')?.addEventListener('click', () => openModal('domain', null, null, { hubCategory: viewState.selectedHubCategory || undefined }));
    $('#hubNewProject')?.addEventListener('click', () => openHubScopedForm('project'));
    $('#hubNewTask')?.addEventListener('click', () => openHubScopedForm('task'));
    $('#domainContext')?.addEventListener('click', event => { const button=event.target.closest('[data-domain-template]'); if(!button)return; const id=button.dataset.domainTemplate; const existing=state.domains.find(item=>item.taxonomyId===id||item.id===id); if(existing){patchViewState({selectedDomain:existing.id,selectedHubCategory:''});renderDomains();return;} const template=Data.DOMAIN_REGISTRY.find(item=>item.id===id); if(template)openModal('domain',null,template); });
    $('#saveExamConfig').addEventListener('click', saveExamConfig);
    $('#examCountdownCta')?.addEventListener('click', () => { $('#examDate').focus(); $('#examDate').scrollIntoView({block:'center',behavior:'smooth'}); });
    $('#addExamSubject').addEventListener('click', addExamSubject);
    $('#studyLogForm').addEventListener('submit', addStudyLog);
    $('#saveExamNotes').addEventListener('click', () => { state.exam=state.exam||{}; state.exam.notes=$('#examNotes').value; persist(); toast('یادداشت کنکور ذخیره شد'); });
    $('#studyDate').value=localISO();
    $('#calendarAddEvent').addEventListener('click', () => openModal('event'));
    $('#calendarAddTimeBlock').addEventListener('click', () => openModal('timeBlock'));
    $('#addDeadline').addEventListener('click', () => openModal('event'));

    $('#closeModal').addEventListener('click', closeModal);
    $('#cancelModal').addEventListener('click', closeModal);
    $('#confirmAccept').addEventListener('click', () => settleConfirm(true));
    $('#confirmCancel').addEventListener('click', () => settleConfirm(false));
    $('#confirmDialog').addEventListener('click', event => { if (event.target.id === 'confirmDialog') settleConfirm(false); });
    $('#homeCheckinAction')?.addEventListener('click', () => {
      if (window.K18NotificationsUI?.open) window.K18NotificationsUI.open('checkin');
      else toast('مرکز اعلان هنوز آماده نیست؛ صفحه را دوباره باز کن.', 'error');
    });
    $('#entityForm').addEventListener('submit', saveForm);
    $('#modal').addEventListener('click', event => { if (event.target.id === 'modal') closeModal(); });

  }

  // List filters, the home range switch and the dashboard details panel.
  function bindFiltersAndPanels() {
    $('#taskFilters').addEventListener('click', event => {
      const button = event.target.closest('[data-filter]'); if (!button) return;
      patchViewState({ taskFilter: button.dataset.filter, taskDateFilter: '' });
      $$('#taskFilters .filter').forEach(item => item.classList.toggle('active', item === button));
      if ($('#taskDateFilter')) $('#taskDateFilter').value = '';
      renderTasks();
    });
    $('#taskSearch').addEventListener('input', event => { patchViewState({ taskSearch: event.target.value }); renderTasks(); });
    $('#taskStatusFilter').addEventListener('change', event => { patchViewState({ taskStatusFilter: event.target.value }); renderTasks(); });
    $('#taskAreaFilter').addEventListener('change', event => { patchViewState({ taskAreaFilter: event.target.value }); renderTasks(); });
    $('#taskSort').addEventListener('change', event => { patchViewState({ taskSort: event.target.value }); renderTasks(); });
    $('#taskDueFilter').addEventListener('change', event => { patchViewState({ taskDueFilter: event.target.value, taskDateFilter: '' }); if ($('#taskDateFilter')) $('#taskDateFilter').value = ''; renderTasks(); });
    $('#taskDateMode').addEventListener('change', event => { patchViewState({ taskDateMode: event.target.value }); renderTasks(); });
    $('#taskDateFilter').addEventListener('change', event => { patchViewState({ taskDateFilter: event.target.value, taskDueFilter: 'all' }); $('#taskDueFilter').value='all'; renderTasks(); });
    $('#homeRangeControls').addEventListener('click', event => {
      const button = event.target.closest('[data-home-range]');
      if (!button) return;
      patchViewState({ homeRangeDays: [7,30,90].includes(Number(button.dataset.homeRange)) ? Number(button.dataset.homeRange) : 30 });
      renderHome();
    });
    // The analytical dashboard lives inside a collapsed <details>. Charts measured
    // while it was closed would keep a zero width, so every open re-measures once.
    $('#homeMore')?.addEventListener('toggle', event => {
      if (!event.target.open) return;
      requestAnimationFrame(() => {
        renderProjectTreemap();
        renderActivityHeatmap();
        drawMatrixHeatmap();
        renderSankeyChart();
      });
    });
  }

  // Events that bubble from a rendered field to the document.
  function bindFormDelegation() {
    document.addEventListener('submit', event => {
      const submitter = /** @type {HTMLFormElement} */ (event.target);
      const phaseForm = /** @type {HTMLElement | null} */ (submitter.closest('[data-add-project-phase]'));
      const deliverableForm = /** @type {HTMLElement | null} */ (submitter.closest('[data-add-project-deliverable]'));
      const criteriaForm = /** @type {HTMLElement | null} */ (submitter.closest('[data-set-deliverable-criteria]'));
      if (!phaseForm && !deliverableForm && !criteriaForm) return;
      event.preventDefault();
      const form = /** @type {HTMLElement} */ (phaseForm || deliverableForm || criteriaForm);
      const project = state.projects.find(item => item.id === form.dataset.projectId);
      if (!project) { toast('پروژه پیدا نشد.', 'error'); return; }
      try {
        const values = Object.fromEntries(new FormData(submitter).entries());
        const next = phaseForm
          ? window.K18ProjectEngine.addPhase(project,{id:makeId('phase'),...values})
          : deliverableForm
            ? window.K18ProjectEngine.addDeliverable(project,deliverableForm.dataset.phaseId,{id:makeId('deliverable'),...values})
            : window.K18ProjectEngine.setDeliverableAcceptanceCriteria(project,criteriaForm.dataset.phaseId,criteriaForm.dataset.deliverableId,values.acceptanceCriteria);
        Object.assign(project,next,{updatedAt:nowISO()});
        persist(); renderProjects(); renderHome(); toast(phaseForm?'فاز اضافه شد.':deliverableForm?'خروجی با معیار پذیرش اضافه شد.':'معیار پذیرش ثبت شد.');
      } catch(error) { toast(error.message || 'ثبت مورد انجام نشد.','error'); }
    });
    document.addEventListener('change', event => {
      const target = /** @type {HTMLInputElement} */ (event.target);
      const projectId = target.dataset.projectId;
      const project = projectId ? state.projects.find(item=>item.id===projectId) : null;
      if (!project) return;
      try {
        let next = null;
        if (target.matches('[data-project-phase-status]')) next = window.K18ProjectEngine.setPhaseStatus(project,target.dataset.phaseId,target.value);
        else if (target.matches('[data-project-deliverable]')) next = window.K18ProjectEngine.setDeliverableStatus(project,target.dataset.phaseId,target.dataset.deliverableId,target.checked?'done':'todo');
        else if (target.matches('[data-project-phase-deps]')) next = window.K18ProjectEngine.setDependencies(project,target.dataset.phaseId,[.../** @type {HTMLSelectElement} */ (/** @type {unknown} */ (target)).selectedOptions].map(option=>option.value));
        else return;
        Object.assign(project,next,{updatedAt:nowISO()});
        persist(); renderProjects(); renderHome(); toast('ساختار پروژه به‌روزرسانی شد.');
      } catch(error) { toast(error.message || 'تغییر انجام نشد.','error'); renderProjects(); }
    });
  }

  // Calendar navigation, drag and drop, teams and the review form.
  function bindCalendarAndReview() {
    $('#projectFilters').addEventListener('click', event => {
      const button = event.target.closest('[data-pfilter]'); if (!button) return;
      patchViewState({ projectFilter: button.dataset.pfilter });
      $$('#projectFilters .filter').forEach(item => item.classList.toggle('active', item === button));
      renderProjects();
    });

    $('#showWeekView').addEventListener('click', () => setCalendarMode('week'));
    $('#showMonthView').addEventListener('click', () => setCalendarMode('month'));
    $('#prevWeek').addEventListener('click', () => { patchViewState({ weekAnchor: Core.addDays(viewState.weekAnchor,-7) }); renderWeekCalendar(); });
    $('#nextWeek').addEventListener('click', () => { patchViewState({ weekAnchor: Core.addDays(viewState.weekAnchor,7) }); renderWeekCalendar(); });
    $('#weekToday').addEventListener('click', () => { patchViewState({ weekAnchor: new Date() }); renderWeekCalendar(); });
    $('#prevMonth').addEventListener('click', () => { patchViewState({ calDate: Core.addDays(Core.jalaliMonthDays(viewState.calDate).first,-1) }); renderMonthCalendar(); });
    $('#nextMonth').addEventListener('click', () => { patchViewState({ calDate: Core.addDays(Core.jalaliMonthDays(viewState.calDate).first,40) }); renderMonthCalendar(); });
    $('#weekGrid').addEventListener('click', handleCalendarClick);
    $('#weekGrid').addEventListener('keydown', handleCalendarKeyDown);
    $('#calGrid')?.addEventListener('keydown', handleMonthKeyDown);
    $('#weekGrid').addEventListener('dragstart', handleDragStart);
    $('#weekGrid').addEventListener('dragover', event => { if (event.target.closest('[data-week-date]')) event.preventDefault(); });
    $('#weekGrid').addEventListener('drop', handleDrop);
    $('#teamFilters').addEventListener('change', event => {
      const checkbox = event.target.closest('[data-team-check]'); if (!checkbox) return;
      setTeamVisibility(checkbox.dataset.teamCheck, checkbox.checked);
    });

    $('#saveReview').addEventListener('click', addReview);
    ['reviewWins','reviewBlocks','reviewStop','reviewNext'].forEach(id => {
      $('#'+id)?.addEventListener('input', () => { patchViewState({ reviewDraftDirty: true }); });
    });
  }

  // Notes, backup, restore, reset and the search dialog.
  function bindDataAndSearch() {
    $('#addNote').addEventListener('click', () => openModal('note'));
    $('#noteSearch').addEventListener('input', event => renderNotes(event.target.value));

    $('#exportData').addEventListener('click', exportData);
    $('#exportRecoveryData')?.addEventListener('click', exportRecoveryData);
    $('#importFile').addEventListener('change', event => importData(event.target.files?.[0]));
    refreshRecoveryNotice();
    $('#resetData').addEventListener('click', resetWorkspace);
    $('#searchBtn').addEventListener('click', openSearch);
    $('#searchClose').addEventListener('click', closeSearch);
    $('#searchInput').addEventListener('input', event => runSearch(event.target.value));
    $('#searchOverlay').addEventListener('click', event => { if (event.target.id === 'searchOverlay') closeSearch(); });

  }

  // One router for clicks on rendered rows, cards and cells.
  function bindDelegatedClicks() {
    document.body.addEventListener('click', async event => {
      for (const route of CLICK_ROUTES) if (await route(event)) return;
    });
  }

  // One function per subject; order matters, and the first route that claims
  // the click stops the rest. Each block is a closest() lookup plus an action.
  const CLICK_ROUTES = [
    routeHomeAndLegends,
    routeTasksAndSubjects,
    routePlans,
    routeRecordActions
  ];

  // Dashboard drills, hub tabs and the chart legends.
  async function routeHomeAndLegends(event) {
    const homeDrill = event.target.closest('[data-home-drill]');
    if (homeDrill) { openHomeDrill(homeDrill.dataset.homeDrill,homeDrill.dataset.value || ''); return true; }
    const hubCategoryButton = event.target.closest('[data-hub-category]');
    if (hubCategoryButton) {
      navigate('domains', { hubCategory: hubCategoryButton.dataset.hubCategory });
      return true;
    }
    const allDomainsButton = event.target.closest('[data-domain-all], [data-hub-all-domains]');
    if (allDomainsButton) {
      resetSelection();
      navigate('domains');
      return true;
    }
    const heatLegend = event.target.closest('[data-heat-legend]');
    if (heatLegend) { toast('این نمودار یک طیف تک‌رنگ دارد؛ برای حفظ معنای شدت، سری رنگی قابل‌حذف نیست.', 'info'); return true; }
    const matrixLegend = event.target.closest('[data-matrix-legend]');
    if (matrixLegend) { toast('ماتریس یک سری فعالیت تک‌رنگ دارد و برای حفظ مقیاس شدت مخفی نمی‌شود.', 'info'); return true; }
    const moveButton = event.target.closest('[data-task-move]');
    if (moveButton) {
      const direction = moveButton.dataset.taskMove === 'up' ? 'up' : 'down';
      const taskId = moveButton.dataset.taskId || '';
      if (Execution.reorderWithinLane(state.tasks, taskId, direction)) {
        persist(false);
        render();
        const restored = /** @type {HTMLElement | null} */ (document.querySelector(`[data-task-move="${direction}"][data-task-id="${CSS.escape(taskId)}"]`));
        restored?.focus({ preventScroll: true });
      }
      return true;
    }
    const treemapLegend = event.target.closest('[data-treemap-legend]');
    if (treemapLegend) {
      toggleTreemapArea(treemapLegend.dataset.treemapLegend);
      return true;
    }
    const sankeyLegend = event.target.closest('[data-sankey-legend]');
    if (sankeyLegend) {
      toggleSankeySeries(sankeyLegend.dataset.sankeyLegend);
      return true;
    }
    return false;
  }

  // Exam subjects and the task board: complete, move, edit, delete.
  async function routeTasksAndSubjects(event) {
    const removeSubject=event.target.closest('[data-remove-subject]');
    if(removeSubject){state.exam.subjects=(state.exam.subjects||[]).filter(s=>s.id!==removeSubject.dataset.removeSubject);persist();renderExam();return true;}
    const editSubject=event.target.closest('[data-edit-subject]');
    if(editSubject){openModal('subject',editSubject.dataset.editSubject);return true;}
    const complete = event.target.closest('[data-complete]');
    if (complete) {
      const task = state.tasks.find(item => item.id === complete.dataset.complete);
      if (!task) return true;
      if (task.done) {
        const before = safeClone(task);
        task.done = false;
        task.lane = task.previousLane || 'inbox';
        task.status = task.previousStatus || 'todo';
        task.completedAt = null;
        delete task.previousLane;
        delete task.previousStatus;
        task.updatedAt = nowISO();
        recordTaskHistory('reopened',task,Execution.diffTask(before,task));
      } else {
        const before = safeClone(task);
        task.previousLane = task.lane;
        task.previousStatus = task.status || 'todo';
        task.done = true;
        task.status = 'done';
        task.lane = 'done';
        task.completedAt = localISO();
        task.updatedAt = nowISO();
        recordTaskHistory('completed',task,{...Execution.diffTask(before,task),completedAt:{from:'',to:task.completedAt}});
        if (task.repeat && task.repeat !== 'none' && task.due) {
          let nextDue = Execution.nextOccurrenceDate(task.due,task.repeat);
          let attempts = 0;
          while (nextDue && nextDue <= localISO() && attempts < 366) {
            nextDue = Execution.nextOccurrenceDate(nextDue,task.repeat);
            attempts++;
          }
          const withinEnd = nextDue && nextDue > localISO() && (!task.repeatUntil || nextDue <= task.repeatUntil);
          if (withinEnd) {
            const requestedLane = task.previousLane || 'inbox';
            const capacity = Execution.canMoveToLane(state.tasks,requestedLane);
            const nextLane = capacity.allowed ? requestedLane : 'inbox';
            const nextTask = Execution.normalizeTask({
              ...safeClone(task),
              id:makeId('task'),
              lane:nextLane,
              status:'todo',
              done:false,
              due:nextDue,
              completedAt:null,
              createdAt:nowISO(),
              updatedAt:nowISO(),
              previousLane:undefined,
              previousStatus:undefined
            });
            delete nextTask.previousLane;
            delete nextTask.previousStatus;
            state.tasks.unshift(nextTask);
            recordTaskHistory('recurrence_created',nextTask,{sourceTaskId:{from:'',to:task.id},due:{from:'',to:nextDue},lane:{from:'',to:nextLane}});
          }
        }
      }
      persist(); render(); return true;
    }
    return false;
  }

  // Master plans, their phases and the plan cards.
  async function routePlans(event) {
    const planNewTask = event.target.closest('[data-plan-new-task]');
    if (planNewTask) { openModal('task', null, null, { planId: planNewTask.dataset.plan }); return true; }
    const planNewProject = event.target.closest('[data-plan-new-project]');
    if (planNewProject) { openModal('project', null, null, { planId: planNewProject.dataset.plan }); return true; }
    const planEdit = event.target.closest('[data-plan-edit]');
    if (planEdit) { openModal('plan', planEdit.dataset.plan); return true; }
    const planAddPhase = event.target.closest('[data-plan-add-phase]');
    if (planAddPhase) { openModal('planPhase', null, null, { planId: planAddPhase.dataset.plan }); return true; }
    const planEditPhase = event.target.closest('[data-plan-edit-phase]');
    if (planEditPhase) { openModal('planPhase', planEditPhase.dataset.phase, null, { planId: planEditPhase.dataset.plan }); return true; }
    const planMovePhase = event.target.closest('[data-plan-phase-move]');
    if (planMovePhase) {
      const plan = planById(planMovePhase.dataset.plan);
      if (!plan) return true;
      try {
        Object.assign(plan, PlanEngine.movePhase(plan, planMovePhase.dataset.phase, planMovePhase.dataset.planPhaseMove));
        persist(); render();
      } catch (error) { toast(error.message || 'جابه‌جایی فاز انجام نشد.', 'error'); }
      return true;
    }
    const planPhaseStatus = event.target.closest('[data-plan-phase-status]');
    if (planPhaseStatus) {
      const plan = planById(planPhaseStatus.dataset.plan);
      if (!plan) return true;
      try {
        Object.assign(plan, PlanEngine.setPhaseStatus(plan, planPhaseStatus.dataset.phase, planPhaseStatus.dataset.planPhaseStatus));
        persist(); render();
      } catch (error) { toast(error.message || 'تغییر وضعیت فاز انجام نشد.', 'error'); }
      return true;
    }
    const planDeletePhase = event.target.closest('[data-plan-delete-phase]');
    if (planDeletePhase) {
      const plan = planById(planDeletePhase.dataset.plan);
      const phaseId = planDeletePhase.dataset.phase;
      const phase = plan ? (plan.phases || []).find(item => item.id === phaseId) : null;
      if (!plan || !phase) return true;
      const accepted = await askConfirm({
        title: 'حذف فاز',
        message: `فاز «${phase.title}» حذف شود؟ کارها و پروژه‌های زیر آن حذف نمی‌شوند و فقط برچسب فازشان پاک می‌شود.`,
        confirmLabel: 'حذف فاز'
      });
      if (!accepted) return true;
      // A phase lives inside the plan row, so its deletion needs its own
      // tombstone; otherwise the other device's older plan snapshot would
      // resurrect the phase on the next merge.
      if (!recordDeletionTombstone('planPhases', { id: plan.id + ':' + phaseId })) return true;
      for (const collection of ['tasks','projects','events','notes','timeBlocks','domains']) {
        for (const record of state[collection] || []) {
          if (record.planId === plan.id && record.planPhaseId === phaseId) record.planPhaseId = '';
        }
      }
      plan.phases = (plan.phases || []).filter(item => item.id !== phaseId).map((item, index) => ({ ...item, order: index }));
      plan.updatedAt = nowISO();
      persist(); render();
      if ($('#modal').classList.contains('open')) closeModal();
      return true;
    }
    return false;
  }

  // Edit, delete and open actions for every other record type.
  async function routeRecordActions(event) {
    const planCardDelete = event.target.closest('[data-plan-delete]');
    if (planCardDelete) { deleteItem('plan', planCardDelete.dataset.plan); return true; }
    const planDelete = event.target.closest('[data-delete-plan]');
    if (planDelete) { deleteItem('plan', planDelete.dataset.plan); return true; }
    const editTask = event.target.closest('[data-edit-task]');
    if (editTask) { openModal('task',editTask.dataset.editTask); return true; }      const deleteTask = event.target.closest('[data-delete-task]');
    if (deleteTask) { deleteItem('task',deleteTask.dataset.deleteTask); return true; }
    const editProject = event.target.closest('[data-edit-project]');
    if (editProject) { openModal('project',editProject.dataset.editProject); return true; }
    const deleteProject = event.target.closest('[data-delete-project]');
    if (deleteProject) { deleteItem('project',deleteProject.dataset.deleteProject); return true; }
    const editEvent = event.target.closest('[data-edit-event]');
    if (editEvent) { openModal('event',editEvent.dataset.editEvent); return true; }
    const deleteEvent = event.target.closest('[data-delete-event]');
    if (deleteEvent) { deleteItem('event',deleteEvent.dataset.deleteEvent); return true; }
    const editTimeBlock = event.target.closest('[data-edit-time-block]');
    if (editTimeBlock) { openModal('timeBlock',editTimeBlock.dataset.editTimeBlock); return true; }
    const deleteTimeBlock = event.target.closest('[data-delete-time-block]');
    if (deleteTimeBlock) { deleteItem('timeBlock',deleteTimeBlock.dataset.deleteTimeBlock); return true; }
    const editNote = event.target.closest('[data-edit-note]');
    if (editNote) { openModal('note',editNote.dataset.editNote); return true; }
    const deleteNote = event.target.closest('[data-delete-note]');
    if (deleteNote) { deleteItem('note',deleteNote.dataset.deleteNote); return true; }
    const deleteDomain = event.target.closest('[data-delete-domain]');
    if (deleteDomain) { deleteItem('domain',deleteDomain.dataset.deleteDomain); return true; }
    const editDomain = event.target.closest('[data-edit-domain]');
    if (editDomain) { openModal('domain',editDomain.dataset.editDomain); return true; }
    const addDomain = event.target.closest('[data-add-domain]');
    if (addDomain) { openModal('domain', null, null, { hubCategory: viewState.selectedHubCategory || undefined }); return true; }
    const domainButton = event.target.closest('[data-domain]');
    if (domainButton) { patchViewState({ selectedDomain: domainButton.dataset.domain }); renderDomains(); return true; }
    const dayButton = event.target.closest('[data-day]');
    if (dayButton) { selectedDay = dayButton.dataset.day; renderMonthCalendar(); return true; }
    const reviewButton = event.target.closest('[data-review]');
    if (reviewButton) { openReview(reviewButton.dataset.review); return true; }
    const searchResult = event.target.closest('[data-search-type]');
    if (searchResult) { openSearchResult(searchResult.dataset.searchType,searchResult.dataset.searchId); return true; }
    return false;
  }

  // Document-level keys: dialogs, search and the treemap cursor.
  function bindGlobalKeys() {
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        if ($('#confirmDialog').classList.contains('open')) { event.preventDefault(); settleConfirm(false); return; }
        // An open option list swallows Escape first: it must close the list and
        // keep the dialog (and the user's unsaved work) open.
        if ($('#formFields .select-field.is-open')) return;
        if ($('#modal').classList.contains('open')) closeModal();
        if ($('#searchOverlay').classList.contains('open')) closeSearch();
      }
      if (event.key === 'Tab' && $('#confirmDialog').classList.contains('open')) {
        const focusable = [$('#confirmAccept'), $('#confirmCancel')];
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        return;
      }
      if (event.key === 'Tab' && $('#modal').classList.contains('open')) {
        const focusable = $$('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])', $('#modal'));
        if (!focusable.length) return;
        const first = focusable[0], last = focusable[focusable.length-1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    });
  }

  // Install prompt and the mobile lens re-measure.
  function bindInstallAndLens() {

    // PWA install prompt is optional; normal browser use remains available.
    let installPrompt = null;
    window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); installPrompt = event; $('#installApp').hidden = false; });
    $('#installApp').addEventListener('click', async () => {
      if (!installPrompt) { toast('برای نصب، نسخه میزبانی‌شده روی HTTPS یا localhost را باز کن.', 'info'); return; }
      installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null; $('#installApp').hidden = true;
    });
    // Keep the mobile glass lens glued to the active destination through rotation,
    // keyboard resize and font-size changes. A width change is not a tab change:
    // the glass is placed instantly so it cannot be caught mid-flight sliding
    // across the bar (and, on a slow device, briefly past the capsule rim). A
    // height-only change — a phone URL bar collapsing — keeps the normal travel.
    let lastLensNavWidth = document.getElementById('mobileNav')?.clientWidth || 0;
    const placeLensNow = () => {
      const nav = document.getElementById('mobileNav');
      if (!nav) return;
      const width = nav.clientWidth;
      const widthChanged = width !== lastLensNavWidth;
      lastLensNavWidth = width;
      if (!widthChanged) { syncMobileNavLens(); return; }
      nav.classList.remove('lens-animated');
      syncMobileNavLens();
      requestAnimationFrame(() => requestAnimationFrame(() => nav.classList.add('lens-animated')));
    };
    window.addEventListener('resize', placeLensNow, {passive:true});
    window.visualViewport?.addEventListener('resize', placeLensNow, {passive:true});
  }

  // The charts live in views.js; the shell hands over its live state and takes
  // back the eight entry points the rest of this file calls.
  const Views = window.K18Views;
  if (!Views) throw new Error('K18OS views must load before the app');
  Views.init({
    get state() { return state; },
    get activeView() { return activeView; },
    Core, $, fa, escapeHTML, chartColor, activityLevel, domainById, empty, localISO, faDigits,
    fullJalaliDate, knownHoliday, openModal, toast
  });
  const {
    renderProjectTreemap, toggleTreemapArea,
    renderActivityHeatmap, drawMatrixHeatmap, renderSankeyChart, toggleSankeySeries
  } = Views;

  bind();
  // render() used to run here and navigate('home') rendered the same view a
  // second time: every dashboard chart, the heatmap and the Sankey were built
  // twice on every cold boot. navigate() already sets the view and renders.
  navigate('home');
  // Only a boot that found nothing in the synchronous store ever waits for the
  // mirror, and what it finds still has to pass the validation every imported
  // backup passes before it is adopted. The recovered copy is written back so the
  // next boot is synchronous again.
  if (mirror && !localHadStoredState && !storageRecoveryBlocked) mirror.read().then(entry => {
    if (!entry || localHadStoredState || hasUserData(state)) return;
    const recovered = Data.normalizeWorkspace(entry.state, defaultState);
    if (!hasUserData(recovered)) return;
    state = recovered;
    resetSelection();
    visibleTeams = new Set(state.teams.map(team => team.id));
    try { localStore.write(state); localHadStoredState = true; } catch { /* the mirror keeps the only copy */ }
    render();
    toast('فضای کاری از نسخهٔ پشتیبان مرورگر بازیابی شد.', 'info');
  });
  requestAnimationFrame(() => { syncMobileNavLens(); });
  // Offline support is started after the first paint is done. Registering the
  // worker inside boot made it download the whole precache list (fonts, icons,
  // every script) while the boot scripts were still arriving and the shell was
  // still painting, on the slowest link the app supports. The cache is not an
  // emergency service, so it can wait for an idle slot.
  const startOfflineSupport = () => {
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    const updateNotice = document.createElement('button');
    updateNotice.type = 'button';
    updateNotice.className = 'pwa-update-notice';
    updateNotice.textContent = 'نسخهٔ جدید آماده است · بروزرسانی';
    updateNotice.hidden = true;
    updateNotice.setAttribute('aria-label', 'اعمال نسخهٔ جدید K18OS');
    document.body.appendChild(updateNotice);
    let waitingWorker = null;
    let approvedUpdate = false;
    updateNotice.addEventListener('click', async () => {
      if (!waitingWorker) return;
      const accepted = await askConfirm({title:'بروزرسانی نسخه',message:'پیش از بروزرسانی، فرم یا ویرایش ذخیره‌نشده را ذخیره کن. نسخهٔ جدید بارگذاری شود؟',confirmLabel:'بارگذاری کن',danger:false});
      if (!accepted) return;
      approvedUpdate = true;
      waitingWorker.postMessage({ type: 'K18OS_SKIP_WAITING' });
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (approvedUpdate) location.reload();
    });
    navigator.serviceWorker.register('./sw.js').then(registration => {
      const offerUpdate = worker => {
        if (!worker || !navigator.serviceWorker.controller) return;
        waitingWorker = worker;
        updateNotice.hidden = false;
      };
      offerUpdate(registration.waiting);
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        installing?.addEventListener('statechange', () => {
          if (installing.state === 'installed') offerUpdate(registration.waiting || installing);
        });
      });
      window.addEventListener('focus', () => registration.update().catch(() => {}));
    }).catch(error => console.warn('K18OS offline cache unavailable:', error));
  }
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(startOfflineSupport, { timeout: 2500 });
  else setTimeout(startOfflineSupport, 1200);
  // Reading the cloud copy is a network round trip plus a merge of both states;
  // none of it can change what the first screen shows, so it waits for an idle
  // slot instead of competing with the boot scripts and the first paint.
  if (typeof requestIdleCallback === 'function') requestIdleCallback(syncCloudState, { timeout: 3000 });
  else setTimeout(syncCloudState, 1200);
  window.addEventListener('k18os:localdatachange', () => { if (cloudReady) queueCloudSync(); });
  // `toggle` does not bubble, so listen in the capture phase to remember which
  // project sections are open before the next render replaces the DOM.
  document.addEventListener('toggle', event => {
    const details = /** @type {HTMLDetailsElement | null} */ (event.target instanceof Element ? event.target.closest('[data-project-details]') : null);
    if (!details) return;
    if (details.open) openProjectPhases.add(details.dataset.projectDetails);
    else openProjectPhases.delete(details.dataset.projectDetails);
  }, true);
  window.addEventListener('online', syncCloudState);
  window.addEventListener('offline', renderSyncProvenance);
  window.addEventListener('focus', syncCloudState);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncCloudState(); });
  // This event only fires in *other* tabs, so it is the one reliable signal that
  // the file on disk moved. Keep the newest raw snapshot and merge it on the next
  // save; without this, the last tab to act silently deletes the other's edits.
  window.addEventListener('storage', event => {
    if (event.key === STORAGE_KEY && event.newValue) externalWorkspaceRaw = event.newValue;
  });
  $('#syncNow')?.addEventListener('click', () => { syncCloudState(); toast('درخواست همگام‌سازی ارسال شد.', 'info'); });

  // Replace every native select popup with the app's own combobox before the
  // first paint of the dashboard surfaces that hold them.
  installNativeSelectUpgrades();

  // A tiny diagnostic surface used by the included automated smoke tests.
  window.K18OS = {
    getState: () => safeClone(state),
    getCalendarMode: () => viewState.calendarViewMode,
    navigate,
    openModal,
    setCalendarMode,
    render
  };
  if (window.K18Splash) window.K18Splash.finish();
  else document.body.classList.remove('app-booting');
  // The perf gate measures usable-app time, not the splash's brand dwell.
  window.__k18osReady = true;

})();
