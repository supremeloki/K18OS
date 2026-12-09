'use strict';

(() => {
  const Core = window.K18Core;
  const Data = window.K18Data;
  const Time = window.K18Time;
  const Execution = window.K18Execution;
  const PlanEngine = window.K18Plans;
  if (!Execution) throw new Error('K18OS Execution Engine must load before the app');
  if (!PlanEngine) throw new Error('K18OS Plan Engine must load before the app');
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const fa = value => new Intl.NumberFormat('fa-IR').format(Number(value) || 0);
  const faDigits = Core.faDigits;
  const localISO = Core.localISO;
  const STORAGE_KEY = 'k18os.v4';
  const RECOVERY_KEY = 'k18os.recovery.raw.v1';
  const TOMBSTONE_KEY = 'k18os.deleted-records.v1';
  // Set when another tab writes the workspace; the next persist folds that
  // snapshot in before saving instead of overwriting it (see persist).
  let externalWorkspaceRaw = null;
  const CLOUD_KEY_STORAGE = 'k18os.cloud-key.v1';
  const CLOUD_KEY_MIN_LENGTH = 24;
  const PROVENANCE_KEY = 'k18os.last-cloud-write.v1';
  let pendingCloudEdits = 0;
  let storageRecoveryBlocked = false;
  let storageRecoveryAvailable = false;
  const localStore = Data.createLocalStore({
    getItem: key => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
    removeItem: key => localStorage.removeItem(key)
  }, STORAGE_KEY);
  const LEGACY_KEYS = ['k18os.v3'];
  const WEEK_START_HOUR = 0;
  const WEEK_END_HOUR = 24;
  const SLOT_HEIGHT = 44;
  const WEEK_HOURS = WEEK_END_HOUR - WEEK_START_HOUR;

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
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
  };

  function safeClone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function preserveCorruptState(raw, error) {
    if (typeof raw !== 'string' || !raw) return;
    try {
      const existing = localStorage.getItem(RECOVERY_KEY);
      if (existing === null) {
        localStorage.setItem(RECOVERY_KEY, raw);
        storageRecoveryAvailable = localStorage.getItem(RECOVERY_KEY) === raw;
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
    let raw = null;
    try {
      raw = localStore.readRaw();
      let migrated = false;
      if (!raw) {
        for (const key of LEGACY_KEYS) {
          raw = localStorage.getItem(key);
          if (raw) { migrated = true; break; }
        }
      }
      if (!raw) return safeClone(defaultState);
      localHadStoredState = true;
      const parsed = JSON.parse(raw);
      let result = Data.normalizeWorkspace(parsed, defaultState);
      try {
        const tombstones = JSON.parse(localStorage.getItem('k18os.deleted-records.v1') || '[]');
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
  let taskFilter = 'all';
  let taskStatusFilter = 'all';
  let taskSort = 'manual';
  let taskSearch = '';
  let taskDueFilter = 'all';
  let taskDateFilter = '';
  let taskDateMode = 'completed';
  let taskAreaFilter = 'all';
  let homeRangeDays = 30;
  let projectFilter = 'all';
  let selectedDomain = state.domains[0]?.id || 'career';
  let selectedHubCategory = '';
  let reviewDraftDirty = false;
  let calDate = new Date();
  let selectedDay = localISO();
  let weekAnchor = new Date();
  let calendarViewMode = 'week';
  let formType = null;
  let editId = null;
  let planPhasePlanId = '';
  let eventDraftTime = '';
  let modalReturnFocus = null;
  let modalFocusTimer = 0;
  let searchReturnFocus = null;
  let visibleTeams = new Set(state.teams.map(team => team.id));
  let toastTimer = null;
  let heatmapCalendarModel = null;
  let heatmapActiveDate = localISO();
  let sankeyFullModel = null;
  let sankeyHiddenDomains = new Set();
  let sankeyActiveLink = -1;
  let treemapPortfolio = null;
  let treemapAreaRank = new Map();
  let treemapHiddenAreas = new Set();
  let treemapActiveCell = -1;
  let treemapHoverCell = -1;
  let matrixHeatmapModel = null;
  let matrixActiveIndex = -1;
  let homeChartResizeObserver = null;
  // The projects view re-renders after every inline save, which would close the
  // <details> section the user is working in. Keep the open sections by project id.
  let openProjectPhases = new Set();

  function makeId(prefix = 'id') {
    if (window.crypto?.randomUUID) return `${prefix}-${crypto.randomUUID()}`;
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function escapeHTML(value = '') {
    return String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  }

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
      at: new Date().toISOString(),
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


  function safeExternalHref(value = '') {
    const raw = String(value || '').trim();
    if (!raw) return '';
    try {
      const parsed = new URL(raw);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : '';
    } catch { return ''; }
  }

  function externalAnchor(value, label) {
    const href = safeExternalHref(value);
    if (!href) return '';
    return '<a class="resource-link" href="' + escapeHTML(href) + '" target="_blank" rel="noopener noreferrer">' + escapeHTML(label) + '</a>';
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

  function jalaliDate(date) {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {year:'numeric', month:'long', day:'numeric'}).format(date);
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
      localStorage.setItem(PROVENANCE_KEY, JSON.stringify({ by, at: new Date().toISOString() }));
    } catch {}
    renderSyncProvenance();
  }

  function renderSyncProvenance() {
    const node = $('#syncProvenance');
    if (!node) return;
    let record = null;
    try { record = JSON.parse(localStorage.getItem(PROVENANCE_KEY) || 'null'); } catch {}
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
    const status = $('#storageStatus'), info = $('#cloudSyncDetail');
    if (status) status.textContent = message;
    if (info) info.textContent = detail;
  }

  // The workspace endpoint is authenticated with a per-deployment sync key.
  // It is stored only in this browser and sent as a header, never in the URL.
  function cloudSyncKey() {
    try { return (localStorage.getItem(CLOUD_KEY_STORAGE) || '').trim(); } catch { return ''; }
  }

  function storeCloudSyncKey(value) {
    const key = String(value || '').trim();
    try {
      if (key) localStorage.setItem(CLOUD_KEY_STORAGE, key);
      else localStorage.removeItem(CLOUD_KEY_STORAGE);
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


  const CLOUD_LOCAL_KEYS = ['k18os.notifications.v1','k18os.notification-preferences.v1','k18os.daily-checkins.v1','k18os.deleted-records.v1','k18os-theme','k18os-theme-updated','k18os.settings.v1'];

  function cloudSnapshot() {
    const snapshot = safeClone(state);
    snapshot.__k18osLocalData = {};
    for (const key of CLOUD_LOCAL_KEYS) {
      try { const value = localStorage.getItem(key); if (value !== null) snapshot.__k18osLocalData[key] = value; } catch {}
    }
    return snapshot;
  }

  function applyCloudState(remote) {
    if (!remote || typeof remote !== 'object') return false;
    const incoming = safeClone(remote);
    const localData = incoming.__k18osLocalData || {};
    delete incoming.__k18osLocalData;
    for (const key of CLOUD_LOCAL_KEYS) {
      try { if (Object.prototype.hasOwnProperty.call(localData, key)) localStorage.setItem(key, localData[key]); } catch {}
    }
    const syncedTheme = localData['k18os-theme'];
    if (syncedTheme && ['turquoise','midnight','lime','light'].includes(syncedTheme)) {
      document.documentElement.dataset.theme = syncedTheme;
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.content = syncedTheme === 'light' ? '#f3f7f7' : syncedTheme === 'midnight' ? '#090e16' : syncedTheme === 'lime' ? '#0b100d' : '#080d10';
    }
    state = Data.normalizeWorkspace(incoming, defaultState);
    try { state = Data.applyDeletionTombstones(state, JSON.parse(localData['k18os.deleted-records.v1'] || '[]')); }
    catch (tombstoneError) { console.warn('K18OS: cloud deletion tombstones could not be applied.', tombstoneError); }
    selectedDomain = state.domains[0]?.id || '';
    visibleTeams = new Set(state.teams.map(team => team.id));
    if (!storageRecoveryBlocked) {
      try { localStore.write(state); localHadStoredState = true; }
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

  function strongEtag(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    const strong = trimmed.startsWith('W/') ? trimmed.slice(2) : trimmed;
    return strong || null;
  }

  // A merge that only bumps updatedAt must not turn every page load into a cloud write.
  function snapshotFingerprint(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return '';
    const rest = { ...snapshot };
    delete rest.updatedAt;
    return JSON.stringify(rest);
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
      if (mergedHasNewData) merged.updatedAt = new Date().toISOString();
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
      } else if (!hasUserData(localSnapshot) || !localHadStoredState) {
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
    state.updatedAt = new Date().toISOString();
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
          try { tombstones = JSON.parse(localStorage.getItem(TOMBSTONE_KEY) || '[]'); } catch {}
          state = Data.mergeExternalSnapshot(state, pending, { fallback: defaultState, tombstones });
        } catch (mergeError) {
          console.warn('K18OS: could not merge a snapshot from another tab.', mergeError);
        }
      }
      localStore.write(state);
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
      selectedHubCategory = options.hubCategory || '';
      selectedDomain = state.domains.find(item => domainCategoryFor(item) === selectedHubCategory)?.id || '';
    } else {
      selectedHubCategory = '';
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

  function empty(message, sub = '') {
    return `<div class="empty"><strong>${escapeHTML(message)}</strong>${sub ? `<span>${escapeHTML(sub)}</span>` : ''}</div>`;
  }

  function teamById(id) {
    return state.teams.find(team => team.id === id) || state.teams[0] || DEFAULT_TEAMS[0];
  }

  function domainById(id) {
    return state.domains.find(domain => domain.id === id);
  }

  function domainCategoryFor(domain) {
    if (HUB_CATEGORIES.some(category => category.id === domain?.category)) return domain.category;
    return LEGACY_DOMAIN_CATEGORIES[domain?.id] || '';
  }

  function activeHubCategory() {
    return HUB_CATEGORIES.find(category => category.id === selectedHubCategory) || null;
  }

  function hubCategoryById(id) {
    return HUB_CATEGORIES.find(category => category.id === id) || null;
  }

  function domainsInHub(hub) {
    return hub ? state.domains.filter(domain => domainCategoryFor(domain) === hub.id) : state.domains;
  }

  function projectCard(project) {
    const status = {active:['فعال',''],paused:['متوقف','orange'],idea:['ایده','blue'],done:['تمام‌شده','']}[project.status] || ['نامشخص',''];
    const domain = domainById(project.area);
    const engine = window.K18ProjectEngine;
    const normalized = engine ? engine.normalizeProject(project) : project;
    const progress = engine ? engine.calculateProgress(normalized) : {value:null,label:'خروجی ثبت نشده'};
    const phases = Array.isArray(normalized.phases) ? normalized.phases : [];
    const phaseStatus = {planned:'برنامه‌ریزی‌شده',active:'در حال اجرا',blocked:'مسدود',done:'تکمیل‌شده'};
    const bottlenecks = engine ? engine.getBottlenecks(normalized) : [];
    const phaseMarkup = phases.map(phase => {
      const dependencies = phases.filter(item => item.id !== phase.id).map(item => `<option value="${escapeHTML(item.id)}" ${(phase.dependencies||[]).includes(item.id)?'selected':''}>${escapeHTML(item.title)}</option>`).join('');
      const linkedTasks = state.tasks.filter(task=>task.projectId===project.id&&task.phaseId===phase.id).map(task=>`<button type="button" class="link-btn" data-edit-task="${escapeHTML(task.id)}">${escapeHTML(task.title)}</button>`).join('');
      const deliverables = (phase.deliverables||[]).map(item => `<div class="project-deliverable-row"><label class="project-deliverable"><input type="checkbox" data-project-deliverable data-project-id="${escapeHTML(project.id)}" data-phase-id="${escapeHTML(phase.id)}" data-deliverable-id="${escapeHTML(item.id)}" ${item.status==='done'?'checked':''} ${item.acceptanceCriteria?'':'disabled title="برای فعال‌شدن تیک، اول معیار پذیرش را ثبت کن."'}><span>${escapeHTML(item.title)}</span></label><small>معیار پذیرش: ${item.acceptanceCriteria ? escapeHTML(item.acceptanceCriteria) : 'ثبت نشده؛ برای فعال‌شدن تیک، اول معیار را ثبت کن.'}</small>${!item.acceptanceCriteria?`<form class="project-inline-form" data-set-deliverable-criteria data-project-id="${escapeHTML(project.id)}" data-phase-id="${escapeHTML(phase.id)}" data-deliverable-id="${escapeHTML(item.id)}"><input name="acceptanceCriteria" required maxlength="500" placeholder="معیار پذیرش قابل سنجش"><button type="submit" class="btn ghost small">ثبت معیار</button></form>`:''}</div>`).join('');
      return `<section class="project-phase-item">
        <div class="project-phase-head"><b>${escapeHTML(phase.title)}</b><select aria-label="وضعیت فاز ${escapeHTML(phase.title)}" data-project-phase-status data-project-id="${escapeHTML(project.id)}" data-phase-id="${escapeHTML(phase.id)}">${Object.entries(phaseStatus).map(([value,label])=>`<option value="${value}" ${phase.status===value?'selected':''}>${label}</option>`).join('')}</select></div>
        <label class="project-phase-dependencies">وابستگی به فازهای قبلی <select multiple data-project-phase-deps data-project-id="${escapeHTML(project.id)}" data-phase-id="${escapeHTML(phase.id)}" aria-label="وابستگی‌های ${escapeHTML(phase.title)}">${dependencies}</select></label>
        <div class="project-phase-dates">${phase.startDate||phase.endDate?`<small>بازه: ${escapeHTML(phase.startDate||'—')} تا ${escapeHTML(phase.endDate||'—')}</small>`:'<small>زمان‌بندی تعیین نشده</small>'}</div>${phase.blocker?`<p class="project-phase-alert"><b>مانع:</b> ${escapeHTML(phase.blocker)}</p>`:''}${phase.risk?`<p class="project-phase-alert"><b>ریسک:</b> ${escapeHTML(phase.risk)}</p>`:''}<div class="project-deliverables">${deliverables || '<small>برای این فاز خروجی ثبت نشده.</small>'}</div><div class="project-phase-tasks"><b>کارهای متصل به فاز</b>${linkedTasks||'<small>کاری به این فاز متصل نشده.</small>'}</div>
        <form class="project-inline-form project-deliverable-form" data-add-project-deliverable data-project-id="${escapeHTML(project.id)}" data-phase-id="${escapeHTML(phase.id)}"><input name="title" required maxlength="180" placeholder="خروجی قابل تحویل جدید" aria-label="خروجی جدید برای ${escapeHTML(phase.title)}"><input name="acceptanceCriteria" required maxlength="500" placeholder="معیار پذیرش قابل سنجش"><button type="submit" class="btn ghost small">افزودن خروجی</button></form>
      </section>`;
    }).join('');
    const governance = [project.blocker&&['مانع',project.blocker],project.risk&&['ریسک',project.risk],project.decision&&['تصمیم',project.decision],project.scopeChange&&['تغییر دامنه',project.scopeChange]].filter(Boolean);
    return `<article class="project-card">
      <div class="project-top"><div><h3>${escapeHTML(project.name)}</h3><p>${escapeHTML(project.kind || 'پروژه')}</p></div><span class="pill ${status[1]}">${status[0]}</span></div>
      ${project.goal?`<p class="project-goal"><b>هدف:</b> ${escapeHTML(project.goal)}</p>`:''}
      <p class="project-description">${escapeHTML(project.desc || 'بدون توضیح')}</p>
      <div class="project-progress-summary"><div><span>پیشرفت خروجی‌ها</span>${progress.value===null?'':'<b>'+fa(progress.value)+'٪</b>'}</div><small>${escapeHTML(progress.label)}</small>${progress.value===null?'':`<div class="progress"><span style="width:${progress.value}%"></span></div>`}</div>
      <div class="project-tags">${String(project.stack || '').split('·').filter(Boolean).slice(0,5).map(item => `<span class="tag">${escapeHTML(item.trim())}</span>`).join('')}</div>
      <div class="resource-links project-resource-links">${[externalAnchor(project.repositoryUrl,'مخزن کد'),externalAnchor(project.demoUrl,'نسخهٔ اجرا'),externalAnchor(project.url,'وب‌سایت')].filter(Boolean).join('')}</div>
      <div class="project-foot"><span>حوزه: ${escapeHTML(domain?.name || 'تعریف‌نشده')} · اولویت: ${escapeHTML(({critical:'بحرانی',high:'بالا',normal:'معمولی',low:'پایین'})[project.priority]||'معمولی')}</span><span class="project-actions"><button class="link-btn" type="button" data-edit-project="${escapeHTML(project.id)}">ویرایش</button><button class="link-btn danger-link" type="button" data-delete-project="${escapeHTML(project.id)}">حذف</button></span></div>
      <div class="project-next">اقدام بعدی: ${escapeHTML(project.next || 'تعریف نشده')}</div>
      <details class="project-engine-details" data-project-details="${escapeHTML(project.id)}"${openProjectPhases.has(project.id) ? ' open' : ''}><summary>فازها، زمان‌بندی، خروجی‌ها و وابستگی‌ها (${fa(phases.length)})</summary><div class="project-bottlenecks">${bottlenecks.map(item=>`<p><b>گلوگاه:</b> ${escapeHTML(phases.find(phase=>phase.id===item.phaseId)?.title||'فاز')} — ${escapeHTML(item.message)}</p>`).join('')}</div>
        <div class="project-phase-list">${phaseMarkup || '<small>هنوز فازی برای این پروژه تعریف نشده.</small>'}</div>
        <form class="project-inline-form project-phase-form" data-add-project-phase data-project-id="${escapeHTML(project.id)}"><input name="title" required maxlength="180" placeholder="عنوان فاز جدید"><input name="startDate" type="date" aria-label="تاریخ شروع فاز"><input name="endDate" type="date" aria-label="تاریخ پایان فاز"><input name="blocker" maxlength="240" placeholder="مانع فعلی (اختیاری)"><input name="risk" maxlength="240" placeholder="ریسک (اختیاری)"><button type="submit" class="btn primary small">افزودن فاز</button></form>
      </details>
      ${governance.length?`<details class="project-engine-details"><summary>ریسک‌ها و تصمیم‌های ثبت‌شده</summary><div class="project-governance-list">${governance.map(([label,value])=>`<p><b>${label}:</b> ${escapeHTML(value)}</p>`).join('')}</div></details>`:''}
    </article>`;
  }
  function taskCard(task) {
    const domain = domainById(task.area);
    const project = state.projects.find(item => item.id === task.projectId);
    const phase = project?.phases?.find(item => item.id === task.phaseId);
    const statusLabels = {todo:'برای انجام',in_progress:'در حال انجام',blocked:'مسدود',done:'انجام‌شده'};
    const tags = (task.tags || []).map(tag => '<span class="task-tag">' + escapeHTML(tag) + '</span>').join('');
    // Manual priority: every open lane is an ordered list the owner controls.
    // The rank shown is the real position in that list, and the arrows only move
    // one step, so an edge never wraps around silently.
    const laneList = task.done ? [] : Execution.sortLaneTasks(state.tasks, task.lane);
    const laneIndex = laneList.findIndex(item => item.id === task.id);
    const rank = laneIndex >= 0 ? laneIndex + 1 : 0;
    const reorder = !task.done && laneIndex >= 0
      ? `<button class="mini-icon task-move" type="button" data-task-move="up" data-task-id="${escapeHTML(task.id)}" aria-label="بالا بردن اولویت «${escapeHTML(task.title)}»" title="اولویت بالاتر" ${laneIndex === 0 ? 'disabled' : ''}><span aria-hidden="true">▲</span></button><button class="mini-icon task-move" type="button" data-task-move="down" data-task-id="${escapeHTML(task.id)}" aria-label="پایین بردن اولویت «${escapeHTML(task.title)}»" title="اولویت پایین‌تر" ${laneIndex === laneList.length - 1 ? 'disabled' : ''}><span aria-hidden="true">▼</span></button>`
      : '';
    return `<article class="task-row" data-task-id="${escapeHTML(task.id)}">
      <button class="check ${task.done ? 'done' : ''}" type="button" data-complete="${escapeHTML(task.id)}" aria-label="${task.done ? 'بازگرداندن کار به صف' : 'علامت‌زدن کار به‌عنوان انجام‌شده'}" aria-pressed="${String(task.done)}">${task.done ? '<svg><use href="#i-check"></use></svg>' : ''}</button>
      <div class="task-main"><div class="task-title ${task.done ? 'completed' : ''}">${escapeHTML(task.title)}</div>
        <div class="task-meta"><span>${escapeHTML(domain?.name || 'بدون حوزه')}</span>${project ? `<span>پروژه: ${escapeHTML(project.name)}</span>` : ''}${phase ? `<span>فاز: ${escapeHTML(phase.title)}</span>` : ''}${task.due ? `<span>موعد: ${escapeHTML(jalaliDate(Core.fromISO(task.due) || new Date()))}</span>` : ''}${task.time ? `<span>${escapeHTML(faDigits(task.time))}</span>` : ''}<span>${({inbox:'ورودی',now:'NOW',next:'NEXT',someday:'SOMEDAY',done:'انجام‌شده'})[task.lane] || 'ورودی'}</span>${rank ? `<span class="task-rank">اولویت #${fa(rank)}</span>` : ''}<span class="task-status task-status--${escapeHTML(task.status || 'todo')}">${statusLabels[task.status] || 'برای انجام'}</span>${task.priority ? `<span>اولویت: ${escapeHTML(task.priority)}</span>` : ''}${task.repeat && task.repeat !== 'none' ? '<span>تکرارشونده</span>' : ''}</div>
        ${tags ? '<div class="task-tags">' + tags + '</div>' : ''}
        ${externalAnchor(task.url,'بازکردن منبع')}
      </div>
      <div class="task-actions">${reorder}<button class="mini-icon" type="button" data-edit-task="${escapeHTML(task.id)}" aria-label="ویرایش ${escapeHTML(task.title)}">ویرایش</button><button class="mini-icon danger-link" type="button" data-delete-task="${escapeHTML(task.id)}" aria-label="حذف ${escapeHTML(task.title)}">حذف</button></div>
    </article>`;
  }

  const CHECKIN_KEY = 'k18os.daily-checkins.v1';
  function todayCheckinEntry(today = localISO()) {
    try {
      const list = JSON.parse(localStorage.getItem(CHECKIN_KEY) || '[]');
      return Array.isArray(list) ? list.find(entry => entry?.date === today) || null : null;
    } catch { return null; }
  }
  // The check-in form lives in the notification centre; this card is the home entry
  // point so the daily ritual is not hidden behind the bell.
  function renderHomeCheckin(today) {
    const summary = $('#homeCheckinSummary');
    if (!summary) return;
    const entry = todayCheckinEntry(today);
    const panel = summary.closest('.checkin-home');
    const action = $('#homeCheckinAction');
    if (entry) {
      const areaLabels = {work:'کار و اجرا',study:'مطالعه',health:'سلامت',finance:'مالی'};
      const parts = (Array.isArray(entry.areas) ? entry.areas : []).map(area => areaLabels[area] || area).filter(Boolean);
      summary.textContent = [String(entry.summary || '').trim(), parts.length ? `حوزه‌ها: ${parts.join('، ')}` : ''].filter(Boolean).join(' · ') || 'امروز ثبت شده است.';
      if (action) action.textContent = 'ویرایش وضعیت';
      panel?.classList.add('is-done');
    } else {
      summary.textContent = 'امروز هنوز ثبت نشده. یک دقیقه وقت بگذار تا مرور هفتگی داده داشته باشد.';
      if (action) action.textContent = 'ثبت وضعیت';
      panel?.classList.remove('is-done');
    }
  }

  function renderHome() {
    const today = localISO();
    const rangeStart = localISO(Core.addDays(Core.fromISO(today) || new Date(), -(homeRangeDays - 1)));
    const metrics = Data.calculateHomeMetrics(state, today, {start:rangeStart,end:today});
    const {openTasks:open,nowTasks,inboxTasks:inbox,doneToday,activeProjects,focusPercent:focus} = metrics;
    renderHomeCheckin(today);

    $('#todayDate').textContent = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {weekday:'long', year:'numeric', month:'long', day:'numeric'}).format(new Date());
    $('#nowMetric').textContent = fa(nowTasks.length);
    $('#doneMetric').textContent = fa(doneToday);
    $('#inboxMetric').textContent = fa(inbox.length);
    $('#statTasks').textContent = fa(open.length);
    $('#homeOverdueMetric').textContent = fa(metrics.overdueTaskCount);
    $('#homeOverduePulse')?.classList.toggle('is-alert', metrics.overdueTaskCount > 0);
    $('#focusPercent').textContent = focus === null ? '—' : `${fa(focus)}٪`;
    $('#focusDial')?.style.setProperty('--focus', String(focus || 0));
    $('#focusBar').style.width = `${focus || 0}%`;
    const focusDetail = $('#focusDetail');
    if (focusDetail) focusDetail.textContent = focus === null
      ? 'هنوز اولویتی برای امروز ثبت نشده'
      : `${fa(doneToday)} تکمیل امروز · ${fa(nowTasks.length)} باز در NOW`;
    const nextUp = metrics.upcoming && metrics.upcoming[0];
    const nextNode = $('#homeNextUp');
    if (nextNode) {
      nextNode.hidden = !nextUp;
      if (nextUp) {
        $('#homeNextUpTitle').textContent = nextUp.title;
        $('#homeNextUpDate').textContent = jalaliDate(Core.fromISO(nextUp.date) || new Date());
      }
    }
    $('#homeNow').innerHTML = nowTasks.length ? nowTasks.map(taskCard).join('') : empty('هنوز اولویتی برای امروز انتخاب نشده', 'از میز اجرا هر تعداد کاری که می‌خواهی به NOW بیاور؛ ترتیب را خودت با ▲▼ تعیین می‌کنی.');
    $('#homeInbox').innerHTML = inbox.length ? inbox.slice(0,4).map(task => `<div class="inbox-item"><span>${escapeHTML(task.title)}</span><small>${escapeHTML(domainById(task.area)?.name || 'عمومی')}</small></div>`).join('') : empty('ورودی بررسی‌نشده‌ای نداری', 'ذهن آزادتر، تصمیم دقیق‌تر.');
    $('#inboxCount').textContent = `${fa(inbox.length)} مورد`;
    $('#homeProjects').innerHTML = activeProjects.length ? activeProjects.slice(0,4).map(projectCard).join('') : empty('پروژه فعالی نیست', 'از هاب یا صفحهٔ پروژه‌ها اولین پروژه را بساز تا پیشرفتش اینجا دیده شود.');
    $('#systemHealth').innerHTML = `
      <div class="health-row"><span>پروژه‌های فعال</span><b id="statProjects">${fa(activeProjects.length)}</b></div>
      <div class="health-row"><span>حوزه‌های پیکربندی‌شده</span><b id="statDomains">${fa(metrics.trackedDomains.length)}</b></div>
      <div class="health-row"><span>یادداشت‌ها و مرورها</span><b id="statNotes">${fa(metrics.notesReviewsCount)}</b></div>
      <div class="health-row"><span>کارهای بدون حوزه</span><b>${fa(metrics.health.unassignedOpenTasks)}</b></div>
      <div class="health-row${metrics.overdueTaskCount ? ' is-alert' : ''}"><span>موعدهای عقب‌افتاده</span><b>${fa(metrics.overdueTaskCount)}</b></div>
      <div class="health-row"><span>پروژه‌های متوقف</span><b>${fa(metrics.health.pausedProjects)}</b></div>
      <div class="health-row"><span>رویدادهای ثبت‌شده</span><b>${fa(metrics.health.totalEvents)}</b></div>`;
    $$('#homeRangeControls [data-home-range]').forEach(button => {
      const active = Number(button.dataset.homeRange) === homeRangeDays;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed',String(active));
    });
    const rangeNode = $('#homeRangeLabel');
    if (rangeNode) rangeNode.textContent = `${jalaliDate(Core.fromISO(metrics.period.start))} تا ${jalaliDate(Core.fromISO(metrics.period.end))}`;
    const computed = $('#homeComputedAt');
    if (computed) computed.textContent = `محاسبه‌شده در ${new Intl.DateTimeFormat('fa-IR',{dateStyle:'medium',timeStyle:'short'}).format(new Date())}`;
    renderHomeAnalytics(today, metrics);
    renderHomePeriod(metrics);
  }

  function renderHomePeriod(metrics) {
    $('#homePeriodCreated').textContent = fa(metrics.period.createdCount);
    $('#homePeriodCompleted').textContent = fa(metrics.period.completedCount);
    $('#homePeriodOverdue').textContent = fa(metrics.overdueTaskCount);
    $('#homePeriodOverdue')?.closest('.period-metric')?.classList.toggle('is-alert', metrics.overdueTaskCount > 0);
    $('#homePeriodActivity').textContent = metrics.period.hasActivity
      ? `${fa(metrics.period.completedCount)} تکمیل در ${fa(homeRangeDays)} روز`
      : 'بدون فعالیت در بازه';
    const trend = metrics.period.completionTrend || [];
    const max = Math.max(1,...trend.map(item=>item.value));
    $('#homeCompletionTrend').innerHTML = trend.length && metrics.period.hasActivity
      ? '<div class="completion-bars">' + trend.map(item => {
          const height = item.value ? Math.max(8,Math.round(item.value/max*92)) : 0;
          const label = jalaliDate(Core.fromISO(item.date));
          return '<button class="completion-bar' + (item.value ? '' : ' is-empty') + '" type="button" data-home-drill="completion-date" data-value="' + item.date + '" aria-label="' + escapeHTML(label + '، ' + item.value + ' تکمیل') + '" title="' + escapeHTML(label + ' · ' + fa(item.value)) + '"><i style="height:' + height + '%"></i><small>' + escapeHTML(label.split(' ')[0]) + '</small></button>';
        }).join('') + '</div>'
      : empty('روندی برای نمایش وجود ندارد','با ثبت تکمیل کارها، روند روزانه در این بخش شکل می‌گیرد.');
    const milestone = metrics.milestones;
    $('#homeMilestoneProgress').innerHTML = milestone.projects.length
      ? milestone.projects.map(project => '<button type="button" class="milestone-row" data-home-drill="project" data-value="' + escapeHTML(project.id) + '"><span><b>' + escapeHTML(project.name) + '</b><small>' + fa(project.completed) + ' از ' + fa(project.total) + ' مرحله</small></span><strong>' + fa(project.percent) + '٪</strong><i class="milestone-track"><em style="width:' + project.percent + '%"></em></i></button>').join('')
      : empty('مرحلهٔ ثبت‌شده‌ای وجود ندارد','فقط milestoneهایی نمایش داده می‌شوند که در پروژه واقعاً تعریف شده باشند.');
    const time = $('#homeTimeAllocation');
    if (time) time.textContent = metrics.timeAllocation === null
      ? 'بدون رکورد زمان'
      : fa(metrics.timeAllocation) + ' دقیقه ثبت‌شده';
    const timeValue = $('#homePeriodTime');
    if (timeValue) timeValue.textContent = metrics.timeAllocation === null ? '—' : fa(metrics.timeAllocation);
  }

  function renderDonut(target,segments,emptyMessage,drillType,centerLabel='مورد واقعی') {
    const total=segments.reduce((sum,item)=>sum+item.value,0);
    let cursor=0;
    const active=segments.filter(item=>item.value>0);
    const gradient=total ? `conic-gradient(${active.map(item=>{const start=cursor;cursor+=item.value/total*100;return `${item.color} ${start.toFixed(2)}% ${cursor.toFixed(2)}%`;}).join(', ')})` : 'var(--surface2)';
    const legend='<div class="donut-legend-head" aria-hidden="true"><span>دسته</span><span>تعداد</span><span>سهم</span></div>'+segments.map(item=>{
      const pct=total?Math.round(item.value/total*100):null;
      const share=total?Math.round(item.value/total*100):0;
      const content = `<span class="donut-legend-name"><i style="--legend-color:${item.color}"></i>${escapeHTML(item.label)}</span><b>${fa(item.value)}</b><small>${pct===null?'—':fa(pct)+'٪'}</small><i class="donut-legend-bar" aria-hidden="true"><em style="width:${share}%"></em></i>`;
      return drillType
        ? `<button type="button" class="donut-legend-row donut-legend-action" style="--legend-color:${item.color}" data-home-drill="${drillType}" data-value="${escapeHTML(item.id || '')}">${content}</button>`
        : `<div class="donut-legend-row" style="--legend-color:${item.color}">${content}</div>`;
    }).join('');
    const node=document.getElementById(target);
    if(!node)return;
    node.innerHTML=`<div class="donut-layout">
      <div class="donut-ring ${total?'':'is-empty'}" style="background:${gradient}" role="img" aria-label="${total?'مجموع '+fa(total)+' '+escapeHTML(centerLabel):'داده‌ای ثبت نشده'}">
       <div class="donut-center"><b>${fa(total)}</b><small>${escapeHTML(centerLabel)}</small></div>
      </div><div class="donut-legend">${legend}</div>
     </div><p class="donut-footnote">${total?'محاسبه از داده‌های ذخیره‌شده روی همین دستگاه':escapeHTML(emptyMessage)}</p>`;
  }

  function renderHomeAnalytics(today, metrics) {
    // The task donut answers "where does my open work live", not "in which queue".
    // Colour stays tied to the domain record (not to the slice order) so a domain keeps
    // the same colour after its share changes.
    const domainIndex=new Map(state.domains.map((domain,index)=>[domain.id,index]));
    const categories=(metrics.taskCategoryDistribution||[]).map(item=>({
      id:item.id,
      label:item.label,
      color:item.id?chartColor(domainIndex.get(item.id)??0):'var(--muted)',
      value:item.value
    }));
    renderDonut('taskDistribution',categories,
      'هنوز کاری ثبت نشده؛ نمودار بعد از ثبت اولین کار شکل می‌گیرد.','task-category','کار ثبت‌شده');
    // V6.1.6: the portfolio is a treemap, not a second status donut. Area is the
    // real open workload so the eye lands on the project that actually carries it.
    treemapPortfolio = window.K18Charts.buildProjectPortfolio(state.projects, state.tasks);
    // Distinct areas get distinct colour tokens: a domain record wins, and any
    // area without one is ranked by the sorted set so two areas never collide.
    treemapAreaRank = new Map(
      [...new Set(treemapPortfolio.items.map(item => item.area || ''))].sort()
        .map((area, index) => [area, index])
    );
    const liveAreas = new Set(treemapPortfolio.items.map(item => item.area || '').filter(Boolean));
    treemapHiddenAreas = new Set([...treemapHiddenAreas].filter(area => liveAreas.has(area)));
    renderTreemapLegend();
    renderProjectTreemap();
    const upcoming = metrics.upcoming;
    $('#upcomingAnalytics').innerHTML=upcoming.length?upcoming.map(item=>`<button type="button" class="upcoming-row" data-home-drill="${item.source==='task'?'task':'event'}" data-value="${escapeHTML(item.id)}"><span class="upcoming-date">${escapeHTML(jalaliDate(Core.fromISO(item.date)||new Date()))}</span><span class="upcoming-title">${escapeHTML(item.title)}</span><small>${escapeHTML(item.kind)}</small></button>`).join(''):empty('تعهد زمان‌دار ثبت نشده','موعدها پس از ثبت کار یا رویداد نمایش داده می‌شوند.');
    const configured = metrics.configuredDomains;
    $('#domainAnalytics').innerHTML=configured.length?configured.slice(0,6).map(domain=>`<button type="button" class="domain-priority-row" data-home-drill="domain" data-value="${escapeHTML(domain.id)}"><span>${escapeHTML(domain.name)}</span><i class="priority-dot ${domain.priority==='بالا'?'high':domain.priority==='متوسط'?'medium':'low'}"></i><small>${escapeHTML(domain.priority||domain.status||'بدون اولویت')}</small></button>`).join(''):empty('حوزه‌ای پیکربندی نشده','حوزه‌ها فقط بعد از ثبت خودت وارد تحلیل می‌شوند.');
    scheduleHomeVisualizations(today);
  }

  // The Sankey, the heatmap and the matrix are the most expensive part of the
  // home render, and the first screen does not wait for them: the hero text, the
  // counters and the task list are already final when this is called. Building
  // them synchronously delayed the splash reveal (and therefore LCP) by the whole
  // cost of three SVG builds on every boot. They now run in the first idle slot,
  // and their containers reserve their height in CSS, so nothing shifts.
  let homeVisualsPending = false;
  let homeVisualsDate = '';
  function scheduleHomeVisualizations(today) {
    homeVisualsDate = today;
    if (homeVisualsPending) return;
    homeVisualsPending = true;
    const run = () => {
      homeVisualsPending = false;
      if (activeView === 'home') renderHomeVisualizations(homeVisualsDate);
    };
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 800 });
    else window.setTimeout(run, 80);
  }

  // ---------------------------------------------------------------------------
  // Portfolio treemap: squarified geometry from K18Charts, renderer + keyboard
  // here. The chart is measured in real pixels (no viewBox), labels disappear when
  // the tile cannot hold them, and the legend filters areas without ever leaving
  // the chart empty. A screen-reader table mirrors every tile.
  // ---------------------------------------------------------------------------
  let treemapLayout = null;

  function treemapAreaKey(area) { return area || '__none__'; }
  function treemapAreaLabel(area) { return area ? (domainById(area)?.name || area) : 'بدون حوزه'; }
  function treemapAreaColor(area) {
    if (!area) return 'var(--muted)';
    const index = state.domains.findIndex(domain => domain.id === area);
    if (index >= 0) return chartColor(index);
    // An area with no domain record still needs a stable, distinct colour.
    return chartColor(treemapAreaRank.get(area) ?? 0);
  }
  function treemapVisibleItems() {
    if (!treemapPortfolio) return [];
    return treemapPortfolio.items.filter(item => !treemapHiddenAreas.has(item.area));
  }

  function renderTreemapLegend() {
    const legend = $('#projectTreemapLegend');
    if (!legend || !treemapPortfolio) return;
    const areas = [...new Set(treemapPortfolio.items.map(item => item.area))];
    if (!areas.length) { legend.innerHTML = ''; return; }
    const visibleCount = areas.filter(area => !treemapHiddenAreas.has(area)).length;
    legend.innerHTML = areas.map(area => {
      const visible = !treemapHiddenAreas.has(area);
      const onlyOne = visible && visibleCount <= 1;
      const count = treemapPortfolio.items.filter(item => item.area === area).length;
      return `<button type="button" data-treemap-legend="${escapeHTML(treemapAreaKey(area))}" aria-pressed="${String(visible)}" ${onlyOne ? 'disabled' : ''} style="--legend-color:${treemapAreaColor(area)}"><i></i>${escapeHTML(treemapAreaLabel(area))}<small>${fa(count)}</small></button>`;
    }).join('');
  }

  // Escape must clear the treemap cursor even when the key lands on <body>: a
  // ResizeObserver rewrite detaches the focused SVG for one task, so a keystroke
  // arriving in that gap would otherwise be swallowed and the cursor restored by
  // the next render. The document-level handler is the fallback, not the primary:
  // the SVG keeps its own listener so arrows, Home/End and Enter stay scoped to it.
  function clearTreemapActiveFromDocument(event) {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (activeView !== 'home' || treemapActiveCell < 0) return;
    if ($('#modal').classList.contains('open') || $('#searchOverlay').classList.contains('open')) return;
    if ($('#formFields .select-field.is-open')) return;
    setTreemapActive(-1);
  }
  document.addEventListener('keydown', clearTreemapActiveFromDocument);

  function setTreemapActive(index) {
    const svg = $('#projectTreemapSvg');
    const cells = svg ? [...svg.querySelectorAll('[data-treemap-cell]')] : [];
    // The cursor state must never depend on the DOM surviving: a re-render detaches
    // the SVG for one task, and an Escape landing in that gap would otherwise be
    // dropped, leaving the next render free to restore the old selection.
    const total = cells.length || (treemapLayout?.cells?.length || 0);
    if (index < -1 || index >= total) index = -1;
    treemapActiveCell = index;
    if (!svg || !cells.length) return;
    cells.forEach((cell, position) => {
      const active = position === index;
      cell.classList.toggle('is-active', active);
      cell.setAttribute('aria-selected', String(active));
    });
    if (index >= 0) {
      svg.setAttribute('aria-activedescendant', cells[index].id);
      const model = treemapLayout.cells[index];
      const share = fa(Math.round(model.share * 100));
      $('#projectTreemapStatus').textContent = `${model.label} · ${fa(model.value)} ${treemapPortfolio?.basis === 'count' ? 'واحد' : 'کار باز'} · ${share}٪ از سبد`;
    } else {
      svg.removeAttribute('aria-activedescendant');
      $('#projectTreemapStatus').textContent = 'برای مرور خانه‌ها از کلیدهای جهت‌نما استفاده کن؛ Enter پروژه را باز می‌کند و Escape انتخاب را پاک می‌کند.';
    }
  }

  function handleTreemapKeydown(event) {
    if (!treemapLayout) return;
    const cells = treemapLayout.cells;
    if (!cells.length) return;
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Escape', 'Enter', ' '];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Escape') { setTreemapActive(-1); return; }
    if (event.key === 'Enter' || event.key === ' ') {
      const active = cells[treemapActiveCell];
      if (active) openModal('project', active.id);
      return;
    }
    if (event.key === 'Home') { setTreemapActive(0); return; }
    if (event.key === 'End') { setTreemapActive(cells.length - 1); return; }
    const current = treemapActiveCell >= 0 ? cells[treemapActiveCell] : null;
    if (event.key === 'ArrowLeft') { setTreemapActive(current ? Math.min(cells.length - 1, treemapActiveCell + 1) : 0); return; }
    if (event.key === 'ArrowRight') { setTreemapActive(current ? Math.max(0, treemapActiveCell - 1) : 0); return; }
    if (!current) { setTreemapActive(0); return; }
    // Up/down: nearest tile whose band sits above/below the active tile centre.
    const cy = current.y + current.h / 2;
    let best = -1, bestDistance = Infinity;
    cells.forEach((cell, position) => {
      if (position === treemapActiveCell) return;
      const cellY = cell.y + cell.h / 2;
      const above = event.key === 'ArrowUp' ? cellY < cy - 1 : cellY > cy + 1;
      if (!above) return;
      const overlap = Math.max(0, Math.min(current.x + current.w, cell.x + cell.w) - Math.max(current.x, cell.x));
      const distance = Math.abs(cellY - cy) - overlap * 0.15;
      if (distance < bestDistance) { bestDistance = distance; best = position; }
    });
    if (best >= 0) setTreemapActive(best);
  }

  function renderProjectTreemap() {
    const container = $('#projectDistribution');
    if (!container) return;
    const width = Math.round(container.getBoundingClientRect().width || container.clientWidth || 0);
    if (width < 80) return;
    const items = treemapVisibleItems();
    const basis = $('#projectTreemapBasis');
    if (basis) {
      basis.textContent = treemapPortfolio?.basis === 'count'
        ? 'مساحت برابر؛ هیچ پروژه‌ای کار باز ندارد'
        : 'مساحت = کار باز + فاز باز؛ رنگ = حوزه';
    }
    if (!items.length) {
      treemapLayout = null;
      container.innerHTML = empty('پروژه‌ای برای نمایش نیست', 'با ثبت پروژه، ترکیب سبد در این نقشه ساخته می‌شود.');
      const status = $('#projectTreemapStatus');
      if (status) status.textContent = 'داده‌ای برای نمایش وجود ندارد.';
      return;
    }
    const height = Math.round(Math.max(200, Math.min(320, width * 0.42)));
    const layout = window.K18Charts.layoutTreemap(items.map(item => ({
      ...item,
      value: item.value
    })), width, height);
    treemapLayout = layout;
    const unitLabel = treemapPortfolio?.basis === 'count' ? 'واحد' : 'کار باز';
    const cellMarkup = layout.cells.map((cell, index) => {
      const color = treemapAreaColor(cell.area);
      const pad = 3;
      const x = Math.round(cell.x) + pad;
      const y = Math.round(cell.y) + pad;
      const w = Math.max(0, Math.round(cell.w) - pad * 2);
      const h = Math.max(0, Math.round(cell.h) - pad * 2);
      const showName = w >= 58 && h >= 34;
      const showValue = w >= 78 && h >= 56;
      const maxChars = Math.max(2, Math.floor((w - 26) / 6.9));
      const name = cell.label.length > maxChars ? cell.label.slice(0, Math.max(1, maxChars - 1)) + '…' : cell.label;
      const label = `${cell.label}، ${fa(cell.value)} ${unitLabel}، ${fa(Math.round(cell.share * 100))}٪ از سبد`;
      const plateW = Math.min(w - 12, Math.max(52, Math.round(Math.min(maxChars, name.length) * 6.9) + 22));
      const plateH = showValue ? 46 : 28;
      return `<g class="treemap-cell${treemapActiveCell === index ? ' is-active' : ''}" id="treemap-cell-${index}" data-treemap-cell="${index}" data-project-id="${escapeHTML(cell.id)}" role="option" aria-selected="${treemapActiveCell === index}" aria-label="${escapeHTML(label)}">
        <rect class="treemap-tile" x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${color}" fill-opacity="0.68"></rect>
        <rect class="treemap-sheen" x="${x}" y="${y}" width="${w}" height="${h}" rx="10"></rect>
        ${showName ? `<rect class="treemap-label-plate" x="${x + w - plateW - 8}" y="${y + 8}" width="${plateW}" height="${plateH}" rx="8" style="--tile:${color}"></rect>
        <text class="treemap-label" x="${x + w - 16}" y="${y + 24}" text-anchor="start" direction="rtl">${escapeHTML(name)}</text>` : ''}
        ${showValue ? `<text class="treemap-value" x="${x + w - 16}" y="${y + 43}" text-anchor="start" direction="rtl">${escapeHTML(`${fa(cell.value)} ${unitLabel}`)}</text>` : ''}
        <title>${escapeHTML(label)}</title>
      </g>`;
    }).join('');
    const table = `<table class="sr-only"><caption>ترکیب سبد پروژه‌ها</caption><thead><tr><th scope="col">پروژه</th><th scope="col">حوزه</th><th scope="col">${unitLabel}</th><th scope="col">سهم</th></tr></thead><tbody>${layout.cells.map(cell => `<tr><td>${escapeHTML(cell.label)}</td><td>${escapeHTML(treemapAreaLabel(cell.area))}</td><td>${fa(cell.value)}</td><td>${fa(Math.round(cell.share * 100))}٪</td></tr>`).join('')}</tbody></table>`;
    const defs = `<defs><linearGradient id="treemapSheen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.16"/><stop offset="0.44" stop-color="#ffffff" stop-opacity="0.02"/><stop offset="1" stop-color="#000000" stop-opacity="0.22"/></linearGradient></defs>`;
    // A ResizeObserver re-render must not steal the keyboard cursor: whatever the
    // rewrite (fresh layout on any width change), the focused map stays focused.
    const hadFocus = document.activeElement?.id === 'projectTreemapSvg';
    // The fresh SVG starts with no hovered tile, so the next real movement is
    // never swallowed by a stale index carried over from the previous markup.
    treemapHoverCell = -1;
    container.innerHTML = `<svg id="projectTreemapSvg" class="treemap-svg" xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" style="width:${layout.width}px;max-width:100%;height:${layout.height}px" role="listbox" aria-label="نقشهٔ درختی ترکیب سبد پروژه‌ها" tabindex="0" aria-describedby="projectTreemapStatus"${treemapActiveCell >= 0 && treemapActiveCell < layout.cells.length ? ` aria-activedescendant="treemap-cell-${treemapActiveCell}"` : ''}>${defs}${cellMarkup}</svg>${table}`;
    const svg = $('#projectTreemapSvg');
    if (hadFocus && svg) svg.focus({ preventScroll: true });
    svg.addEventListener('keydown', handleTreemapKeydown);
    // Hover follows real pointer movement, not entry: a re-render swaps the SVG
    // under a resting mouse and the browser replays pointerover into the new tile,
    // which would silently undo an Escape that had just cleared the cursor. Only a
    // pointermove proves the hand moved, so it is the only thing allowed to set it.
    svg.addEventListener('pointermove', event => {
      const cell = event.target.closest?.('[data-treemap-cell]');
      const index = cell ? Number(cell.dataset.treemapCell) : -1;
      if (index === treemapHoverCell) return;
      treemapHoverCell = index;
      if (index >= 0) setTreemapActive(index);
      else if (treemapActiveCell >= 0) setTreemapActive(-1);
    }, { passive: true });
    svg.addEventListener('pointerleave', () => {
      treemapHoverCell = -1;
      if (treemapActiveCell >= 0) setTreemapActive(-1);
    });
    svg.addEventListener('click', event => {
      const cell = event.target.closest?.('[data-treemap-cell]');
      if (!cell) return;
      const id = cell.dataset.projectId;
      if (id) openModal('project', id);
    });
    const active = layout.cells[treemapActiveCell];
    const status = $('#projectTreemapStatus');
    if (status) status.textContent = active
      ? `${active.label} · ${fa(active.value)} ${unitLabel} · ${fa(Math.round(active.share * 100))}٪ از سبد`
      : 'برای مرور خانه‌ها از کلیدهای جهت‌نما استفاده کن؛ Enter پروژه را باز می‌کند و Escape انتخاب را پاک می‌کند.';
  }

  function openHomeDrill(type,value) {    if (type === 'task-category') {
      taskAreaFilter = value || '__none__';
      taskFilter = 'all'; taskStatusFilter = 'all'; taskDueFilter = 'all'; taskDateFilter = ''; taskSearch = '';
      navigate('execution'); renderTasks(); return;
    }
    if (type === 'task-lane') {
      taskFilter = value === 'done' ? 'done' : value;
      taskStatusFilter = 'all'; taskDueFilter = 'all'; taskDateFilter = ''; taskSearch = '';
      navigate('execution'); renderTasks(); return;
    }
    if (type === 'project-status') {
      projectFilter = value;
      navigate('projects'); renderProjects(); return;
    }
    if (type === 'task') {
      if (state.tasks.some(item=>item.id===value)) openModal('task',value);
      return;
    }
    if (type === 'event') {
      if (state.events.some(item=>item.id===value)) { navigate('calendar'); openModal('event',value); }
      return;
    }
    if (type === 'domain') {
      selectedHubCategory = '';
      selectedDomain = value;
      navigate('domains');
      return;
    }
    if (type === 'completion-date') {
      taskFilter='all'; taskStatusFilter='all'; taskDueFilter='all';
      taskDateMode='completed'; taskDateFilter=value; taskSearch=''; navigate('execution'); renderTasks();
    }
    if (type === 'overdue') {
      taskFilter='all'; taskDueFilter='overdue'; taskDateFilter=''; taskSearch='';
      navigate('execution'); renderTasks();
    }
    if (type === 'project') {
      if (state.projects.some(item=>item.id===value)) openModal('project',value);
    }
  }

  function chartColor(index = 0) {
    const token = (Math.max(0, Number(index) || 0) % 6) + 1;
    return `var(--chart-${token}, var(--accent))`;
  }

  function fullJalaliDate(date) {
    return window.K18Charts.formatJalaliDate(date);
  }

  function knownHoliday(date) {
    const parts = Core.jalaliParts(date);
    const known = [
      {month:1,day:1,title:'نوروز'},
      {month:1,day:13,title:'روز طبیعت'},
      {month:11,day:22,title:'پیروزی انقلاب اسلامی'},
      {month:12,day:29,title:'روز ملی‌شدن صنعت نفت'}
    ];
    return known.find(item => item.month === parts.month && item.day === parts.day)?.title || '';
  }

  function activityLevel(value, maximum) {
    if (!value) return 0;
    return Math.max(1, Math.min(5, Math.ceil((value / Math.max(1, maximum)) * 5)));
  }

  function renderHeatmapLegend() {
    const legend = $('#heatmapLegend');
    const steps = [
      ['خیلی کم', 0.16], ['کم', 0.30], ['متوسط', 0.48], ['زیاد', 0.70], ['خیلی زیاد', 1]
    ];
    legend.innerHTML = `<button type="button" data-heat-legend="activity" aria-pressed="true" style="--legend-color:var(--chart-1,var(--accent))"><i></i>فعالیت ثبت‌شده</button>${steps.map(([label, opacity]) => `<span class="chart-legend-step" style="--legend-color:var(--chart-1,var(--accent));opacity:${opacity}"><i></i>${label}</span>`).join('')}<span class="chart-legend-step" style="--legend-color:var(--destructive,var(--red))"><i></i>مناسبت</span>`;
  }

  function renderActivityHeatmap() {
    const container = $('#activityHeatmapPlot');
    if (!container || !heatmapCalendarModel) return;
    const width = Math.round(container.getBoundingClientRect().width || container.clientWidth || 0);
    if (width < 80) return;
    const model = heatmapCalendarModel;
    const maxValue = Math.max(1, ...model.cells.filter(cell => cell.inRange).map(cell => cell.value));
    const margin = 8;
    const gap = 3;
    const cellSize = Math.max(3, Math.min(26, Math.floor((width - margin * 2 - (model.weeks - 1) * gap) / model.weeks)));
    const top = 26;
    const height = top + 7 * cellSize + 6 * gap + 8;
    const opacity = [0, 0.16, 0.30, 0.48, 0.70, 1];
    const monthLabels = new Map();
    for (const cell of model.cells) {
      if (!cell.inRange) continue;
      const parts = Core.jalaliParts(cell.date);
      if (parts.day === 1) monthLabels.set(cell.week, new Intl.DateTimeFormat('fa-IR-u-ca-persian', {month:'short'}).format(cell.date));
    }
    const monthMarkup = [...monthLabels.entries()].map(([week, label]) => {
      const x = width - margin - cellSize - week * (cellSize + gap) + cellSize;
      return `<text x="${x}" y="15" direction="rtl" text-anchor="start">${escapeHTML(label)}</text>`;
    }).join('');
    const cellsMarkup = model.cells.map(cell => {
      const x = width - margin - cellSize - cell.week * (cellSize + gap);
      const y = top + cell.row * (cellSize + gap);
      const holiday = cell.inRange ? knownHoliday(cell.date) : '';
      const active = cell.iso === heatmapActiveDate;
      const level = cell.inRange ? activityLevel(cell.value, maxValue) : 0;
      const fill = cell.inRange ? (level ? 'var(--chart-1, var(--accent))' : 'var(--surface2)') : 'transparent';
      const title = cell.inRange ? `${fullJalaliDate(cell.date)} · ${fa(cell.value)} واحد فعالیت${holiday ? ` · ${holiday}` : ''}` : '';
      const stroke = holiday ? 'var(--destructive, var(--red))' : (active ? 'var(--text)' : 'transparent');
      const strokeWidth = holiday || active ? 1.5 : 0;
      return `<rect class="heat-cell${holiday ? ' is-holiday' : ''}${active ? ' is-active' : ''}${!cell.inRange ? ' is-outside' : ''}" data-heat-date="${cell.iso}" data-level="${level}" aria-hidden="true" x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="2.5" fill="${fill}" fill-opacity="${level ? opacity[level] : 0.55}" stroke="${stroke}" stroke-width="${strokeWidth}"><title>${escapeHTML(title)}</title></rect>`;
    }).join('');
    const cells = model.cells.filter(cell => cell.inRange);
    const table = `<table class="sr-only"><caption>جدول تقویم فعالیت روزانه</caption><thead><tr><th scope="col">تاریخ شمسی</th><th scope="col">تعداد فعالیت</th><th scope="col">مناسبت</th></tr></thead><tbody>${cells.map(cell => `<tr><th scope="row">${escapeHTML(fullJalaliDate(cell.date))}</th><td>${fa(cell.value)}</td><td>${escapeHTML(knownHoliday(cell.date) || '—')}</td></tr>`).join('')}</tbody></table>`;
    container.innerHTML = `<svg id="activityHeatmapSvg" xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" style="width:${width}px;height:${height}px;max-width:100%" role="img" aria-label="تقویم حرارتی فعالیت در ${fa(model.days)} روز اخیر" tabindex="0" aria-describedby="heatmapStatus">${monthMarkup}${cellsMarkup}</svg>${table}`;
    const selected = cells.find(cell => cell.iso === heatmapActiveDate);
    if (selected) $('#heatmapStatus').textContent = `${fullJalaliDate(selected.date)} · ${fa(selected.value)} واحد فعالیت${knownHoliday(selected.date) ? ` · ${knownHoliday(selected.date)}` : ''}`;
    else $('#heatmapStatus').textContent = 'انتخاب روز پاک شد؛ برای مرور روزها از کلیدهای جهت‌نما استفاده کن.';
    const svg = $('#activityHeatmapSvg');
    svg.addEventListener('keydown', handleHeatmapKeydown);
    svg.addEventListener('click', event => {
      const cellElement = event.target.closest?.('[data-heat-date]');
      if (!cellElement || !cellElement.dataset.heatDate || cellElement.classList.contains('is-outside')) return;
      heatmapActiveDate = cellElement.dataset.heatDate;
      renderActivityHeatmap();
      $('#activityHeatmapSvg')?.focus();
    });
    svg.addEventListener('pointerover', event => {
      const cellElement = event.target.closest?.('[data-heat-date]');
      if (!cellElement || !cellElement.dataset.heatDate || cellElement.classList.contains('is-outside')) return;
      const cell = cells.find(item => item.iso === cellElement.dataset.heatDate);
      if (cell) $('#heatmapStatus').textContent = `${fullJalaliDate(cell.date)} · ${fa(cell.value)} واحد فعالیت${knownHoliday(cell.date) ? ` · ${knownHoliday(cell.date)}` : ''}`;
    });
  }

  function handleHeatmapKeydown(event) {
    const keys = ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','Escape'];
    if (!keys.includes(event.key) || !heatmapCalendarModel) return;
    event.preventDefault();
    const start = heatmapCalendarModel.start;
    const end = heatmapCalendarModel.end;
    let current = heatmapActiveDate ? Core.fromISO(heatmapActiveDate) : null;
    if (event.key === 'Escape') {
      heatmapActiveDate = null;
    } else {
      if (!current) current = end;
      if (event.key === 'Home') current = start;
      else if (event.key === 'End') current = end;
      else {
        const delta = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : event.key === 'ArrowLeft' ? 7 : -7;
        current = Core.addDays(current, delta);
      }
      if (current < start) current = start;
      if (current > end) current = end;
      heatmapActiveDate = localISO(current);
    }
    renderActivityHeatmap();
    $('#activityHeatmapSvg')?.focus();
  }

  function renderMatrixLegend() {
    const legend = $('#matrixLegend');
    if (!legend) return;
    legend.innerHTML = '<button type="button" data-matrix-legend="activity" aria-pressed="true" style="--legend-color:var(--chart-1,var(--accent))"><i></i>فعالیت به تفکیک حوزه</button><span class="chart-legend-step"><i style="background:var(--surface2);border:1px solid var(--line)"></i>بدون فعالیت</span>';
  }

  function renderMatrixHeatmap(activityMap) {
    const end = new Date();
    const days = Array.from({length:7}, (_, index) => Core.addDays(end, index - 6));
    const shortWeekdays = ['ش','ی','د','س','چ','پ','ج'];
    const counts = state.domains.map(domain => ({
      domain,
      total: days.reduce((sum, date) => sum + (activityMap.get(localISO(date))?.byDomain?.[domain.id] || 0), 0)
    })).filter(item => item.total > 0);
    const priorityWeight = {بالا:0,متوسط:1,پایین:2};
    counts.sort((a,b) => b.total - a.total || (priorityWeight[a.domain.priority] ?? 3) - (priorityWeight[b.domain.priority] ?? 3));
    const rows = counts.slice(0,8);
    if (!rows.length) {
      matrixHeatmapModel = null;
      $('#activityMatrixPlot').innerHTML = empty('هنوز فعالیت حوزه‌ای ثبت نشده');
      $('#matrixStatus').textContent = 'داده‌ای برای نمایش وجود ندارد.';
      return;
    }
    const columnHeaders = days.map(date => {
      const day = Core.jalaliParts(date).day;
      const weekday = (date.getDay() + 1) % 7;
      return {date, day, label:shortWeekdays[weekday]};
    });
    const values = rows.map(row => days.map(date => activityMap.get(localISO(date))?.byDomain?.[row.domain.id] || 0));
    const max = Math.max(1, ...values.flat());
    matrixHeatmapModel = {rows, columns:columnHeaders, values, max};
    if (matrixActiveIndex >= rows.length * columnHeaders.length) matrixActiveIndex = -1;
    drawMatrixHeatmap();
  }

  function drawMatrixHeatmap() {
    const container = $('#activityMatrixPlot');
    if (!container || !matrixHeatmapModel) return;
    const width = Math.round(container.getBoundingClientRect().width || container.clientWidth || 0);
    if (width < 100) return;
    const {rows, columns, values, max} = matrixHeatmapModel;
    const margin = 8;
    const labelWidth = Math.min(138, Math.max(88, Math.round(width * 0.27)));
    const gap = 4;
    const cellWidth = Math.max(6, (width - labelWidth - margin * 2 - 6 * gap) / 7);
    const cellHeight = 24;
    const headerHeight = 34;
    const rowGap = 5;
    const height = headerHeight + rows.length * cellHeight + Math.max(0, rows.length - 1) * rowGap + 8;
    const opacity = [0,0.13,0.28,0.45,0.70,1];
    const headers = columns.map((col,index) => {
      const x = width - margin - cellWidth - index * (cellWidth + gap) + cellWidth / 2;
      return `<g><text x="${x}" y="13" direction="rtl" text-anchor="middle">${col.label}</text><text x="${x}" y="26" direction="rtl" text-anchor="middle">${faDigits(col.day)}</text></g>`;
    }).join('');
    const cells = rows.map((row,rowIndex) => {
      const y = headerHeight + rowIndex * (cellHeight + rowGap);
      const labelX = labelWidth + 1;
      const label = `<text x="${labelX}" y="${y + cellHeight/2 + 3}" direction="rtl" text-anchor="start" class="matrix-row-label">${escapeHTML(row.domain.name.length > 23 ? row.domain.name.slice(0,22)+'…' : row.domain.name)}</text>`;
      const cellMarkup = columns.map((col,colIndex) => {
        const value = values[rowIndex][colIndex];
        const level = activityLevel(value,max);
        const x = width - margin - cellWidth - colIndex * (cellWidth + gap);
        const index = rowIndex * columns.length + colIndex;
        const active = index === matrixActiveIndex;
        const labelText = `${row.domain.name} · ${fullJalaliDate(col.date)} · ${fa(value)} فعالیت`;
        const fill = level ? 'var(--chart-1, var(--accent))' : 'var(--surface2)';
        const textColor = level >= 3 ? 'var(--bg)' : 'var(--text)';
        return `<g class="matrix-svg-cell${active?' is-active':''}" data-matrix-index="${index}" role="gridcell" aria-label="${escapeHTML(labelText)}"><rect x="${x}" y="${y}" width="${cellWidth}" height="${cellHeight}" rx="4" fill="${fill}" fill-opacity="${opacity[level]}" stroke="${active?'var(--text)':'var(--line)'}" stroke-width="${active?1.5:0.5}"/><text x="${x+cellWidth/2}" y="${y+cellHeight/2+3}" direction="rtl" text-anchor="middle" fill="${textColor}">${value ? fa(value) : '—'}</text><title>${escapeHTML(labelText)}</title></g>`;
      }).join('');
      return `<g role="row">${label}${cellMarkup}</g>`;
    }).join('');
    const table = `<table class="sr-only"><caption>ماتریس شدت فعالیت در هفت روز اخیر</caption><thead><tr><th scope="col">حوزه</th>${columns.map(col => `<th scope="col">${escapeHTML(fullJalaliDate(col.date))}</th>`).join('')}</tr></thead><tbody>${rows.map((row,rowIndex) => `<tr><th scope="row">${escapeHTML(row.domain.name)}</th>${columns.map((col,colIndex) => `<td>${fa(values[rowIndex][colIndex])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    container.innerHTML = `<svg id="matrixHeatmapSvg" xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" style="width:${width}px;height:${height}px;max-width:100%" role="grid" aria-label="ماتریس حوزه‌ها در هفت روز اخیر" tabindex="0" aria-describedby="matrixStatus">${headers}${cells}</svg>${table}`;
    if (matrixActiveIndex >= 0) {
      const rowIndex = Math.floor(matrixActiveIndex / columns.length);
      const colIndex = matrixActiveIndex % columns.length;
      const value = values[rowIndex]?.[colIndex] || 0;
      $('#matrixStatus').textContent = `${rows[rowIndex].domain.name} · ${fullJalaliDate(columns[colIndex].date)} · ${fa(value)} فعالیت`;
    } else {
      $('#matrixStatus').textContent = 'برای مرور خانه‌ها از کلیدهای چپ و راست استفاده کن.';
    }
    const svg = $('#matrixHeatmapSvg');
    svg.addEventListener('keydown', handleMatrixKeydown);
    svg.addEventListener('pointerover', event => {
      const cell = event.target.closest?.('[data-matrix-index]');
      if (!cell) return;
      setMatrixActiveIndex(Number(cell.dataset.matrixIndex));
    });
    svg.addEventListener('click', event => {
      const cell = event.target.closest?.('[data-matrix-index]');
      if (!cell) return;
      setMatrixActiveIndex(Number(cell.dataset.matrixIndex));
      $('#matrixHeatmapSvg')?.focus();
    });
  }

  function setMatrixActiveIndex(index) {
    if (!matrixHeatmapModel) return;
    const count = matrixHeatmapModel.rows.length * matrixHeatmapModel.columns.length;
    matrixActiveIndex = index < 0 || index >= count ? -1 : index;
    const svg = $('#matrixHeatmapSvg');
    if (!svg) return;
    svg.querySelectorAll('[data-matrix-index]').forEach(cell => cell.classList.toggle('is-active', Number(cell.dataset.matrixIndex) === matrixActiveIndex));
    if (matrixActiveIndex >= 0) {
      const columns = matrixHeatmapModel.columns.length;
      const rowIndex = Math.floor(matrixActiveIndex / columns);
      const colIndex = matrixActiveIndex % columns;
      const value = matrixHeatmapModel.values[rowIndex][colIndex];
      $('#matrixStatus').textContent = `${matrixHeatmapModel.rows[rowIndex].domain.name} · ${fullJalaliDate(matrixHeatmapModel.columns[colIndex].date)} · ${fa(value)} فعالیت`;
    } else $('#matrixStatus').textContent = 'برجسته‌سازی پاک شد.';
  }

  function handleMatrixKeydown(event) {
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','Escape'].includes(event.key) || !matrixHeatmapModel) return;
    event.preventDefault();
    const count = matrixHeatmapModel.rows.length * matrixHeatmapModel.columns.length;
    if (event.key === 'Escape') setMatrixActiveIndex(-1);
    else if (event.key === 'Home') setMatrixActiveIndex(0);
    else if (event.key === 'End') setMatrixActiveIndex(count - 1);
    else {
      const current = matrixActiveIndex < 0 ? 0 : matrixActiveIndex;
      const delta = event.key === 'ArrowLeft' ? 1 : event.key === 'ArrowRight' ? -1 : event.key === 'ArrowDown' ? matrixHeatmapModel.columns.length : -matrixHeatmapModel.columns.length;
      setMatrixActiveIndex(Math.max(0, Math.min(count - 1, current + delta)));
    }
  }

  function renderSankeyLegend() {
    const legend = $('#sankeyLegend');
    if (!legend || !sankeyFullModel) return;
    const available = sankeyFullModel.series;
    const visibleCount = available.filter(series => !sankeyHiddenDomains.has(series.id)).length;
    legend.innerHTML = available.map((series, index) => {
      const visible = !sankeyHiddenDomains.has(series.id);
      const onlyOne = visible && visibleCount <= 1;
      return `<button type="button" data-sankey-legend="${escapeHTML(series.id)}" aria-pressed="${String(visible)}" ${onlyOne ? 'disabled' : ''} style="--legend-color:${chartColor(index)}"><i></i>${escapeHTML(series.label)}</button>`;
    }).join('') || '<span class="chart-subtitle">هنوز جریانی برای نمایش وجود ندارد.</span>';
  }

  function renderSankeyChart() {
    const container = $('#sankeyPlot');
    if (!container || !sankeyFullModel) return;
    const width = Math.round(container.getBoundingClientRect().width || container.clientWidth || 0);
    if (width < 100) return;
    const visibleDomains = sankeyFullModel.series.filter(series => !sankeyHiddenDomains.has(series.id)).map(series => series.id);
    const activeTasks = state.tasks.filter(task => visibleDomains.includes(String(task.area || 'unassigned')));
    const activeProjects = state.projects.filter(project => visibleDomains.includes(String(project.area || 'unassigned')));
    const activeDomainRecords = state.domains.filter(domain => visibleDomains.includes(String(domain.id)));
    const model = window.K18Charts.buildSankeyModel({domains:activeDomainRecords,tasks:activeTasks,projects:activeProjects});
    const layout = window.K18Charts.layoutSankey(model, width, {minHeight:300});
    if (!model.total || !layout.links.length) {
      container.innerHTML = empty('جریان قابل‌نمایشی وجود ندارد','برای دیدن جریان، کار یا پروژه ثبت کن.');
      $('#sankeyStatus').textContent = 'داده‌ای برای جریان وجود ندارد.';
      return;
    }
    const colorIndex = new Map(sankeyFullModel.series.map((series,index) => [series.id,index]));
    const sourceById = new Map(layout.nodes.map(node => [node.id,node]));
    const linkMarkup = layout.links.map((link,index) => {
      const sourceNode = sourceById.get(link.source);
      const seriesId = link.seriesId || sourceNode?.seriesId || '';
      const seriesIndex = colorIndex.get(seriesId) ?? 0;
      const color = chartColor(seriesIndex);
      const isActive = index === sankeyActiveLink;
      const sourceLabel = sourceNode?.label || link.source;
      const targetLabel = sourceById.get(link.target)?.label || link.target;
      const title = `${sourceLabel} ← ${targetLabel} · ${fa(link.value)} مورد`;
      return `<path class="sankey-link${isActive?' is-active':''}${sankeyActiveLink>=0&&!isActive?' is-muted':''}" data-sankey-link="${index}" d="${link.path}" style="--link-color:${color};--link-width:${link.strokeWidth}px" stroke="${color}"><title>${escapeHTML(title)}</title></path>`;
    }).join('');
    const nodeMarkup = layout.nodes.map(node => {
      const seriesIndex = colorIndex.get(node.seriesId) ?? 0;
      const color = chartColor(seriesIndex);
      const y = node.y;
      const centerY = y + node.height / 2;
      const labelX = node.x + node.width + 6;
      const label = node.label.length > 22 ? `${node.label.slice(0,21)}…` : node.label;
      const title = `${node.label} · ${fa(node.value)} مورد`;
      return `<g><rect class="sankey-node ${node.type}" x="${node.x}" y="${y}" width="${node.width}" height="${node.height}" rx="3" style="--node-color:${color}"/><text class="sankey-node-label" x="${labelX}" y="${centerY+3}" direction="rtl" text-anchor="start">${escapeHTML(label)}</text><title>${escapeHTML(title)}</title></g>`;
    }).join('');
    const table = `<table class="sr-only"><caption>جدول جریان کار و پروژه‌ها</caption><thead><tr><th scope="col">مبدأ</th><th scope="col">مقصد</th><th scope="col">تعداد</th></tr></thead><tbody>${layout.links.map(link => `<tr><td>${escapeHTML(sourceById.get(link.source)?.label || link.source)}</td><td>${escapeHTML(sourceById.get(link.target)?.label || link.target)}</td><td>${fa(link.value)}</td></tr>`).join('')}</tbody></table>`;
    container.innerHTML = `<svg id="sankeySvg" xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" style="width:${layout.width}px;height:${layout.height}px;max-width:100%" role="group" aria-label="نمودار جریان حوزه‌ها به وضعیت کارها و پروژه‌ها" tabindex="0" aria-describedby="sankeyStatus">${linkMarkup}${nodeMarkup}</svg>${table}`;
    const svg = $('#sankeySvg');
    svg.addEventListener('keydown', handleSankeyKeydown);
    svg.addEventListener('pointerover', event => {
      const path = event.target.closest?.('[data-sankey-link]');
      if (!path) return;
      setSankeyActiveLink(Number(path.dataset.sankeyLink), false);
    });
    svg.addEventListener('pointerout', event => {
      if (event.relatedTarget && svg.contains(event.relatedTarget)) return;
      if (sankeyActiveLink >= 0) setSankeyActiveLink(-1, false);
    });
    svg.addEventListener('click', event => {
      const path = event.target.closest?.('[data-sankey-link]');
      if (path) { setSankeyActiveLink(Number(path.dataset.sankeyLink), false); svg.focus(); }
    });
    const active = layout.links[sankeyActiveLink];
    if (active) {
      const sourceNode = sourceById.get(active.source), targetNode = sourceById.get(active.target);
      $('#sankeyStatus').textContent = `جریان فعال: ${sourceNode?.label || ''} ← ${targetNode?.label || ''} · ${fa(active.value)} مورد`;
    } else {
      $('#sankeyStatus').textContent = `مجموع موارد در جریان: ${fa(model.total)} · برای برجسته‌کردن مسیر از کلیدهای جهت‌نما استفاده کن.`;
    }
  }

  function setSankeyActiveLink(index, rerender = true) {
    const svg = $('#sankeySvg');
    if (!svg) return;
    const links = [...svg.querySelectorAll('[data-sankey-link]')];
    if (index < -1 || index >= links.length) index = -1;
    sankeyActiveLink = index;
    links.forEach((path,i) => {
      path.classList.toggle('is-active', i === index);
      path.classList.toggle('is-muted', index >= 0 && i !== index);
    });
    if (index >= 0) {
      const path = links[index];
      const title = path.querySelector('title')?.textContent || '';
      $('#sankeyStatus').textContent = `جریان فعال: ${title}`;
    } else {
      $('#sankeyStatus').textContent = 'برجسته‌سازی پاک شد.';
    }
  }

  function handleSankeyKeydown(event) {
    const keys = ['ArrowLeft','ArrowRight','Home','End','Escape'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const svg = $('#sankeySvg');
    const links = svg ? [...svg.querySelectorAll('[data-sankey-link]')] : [];
    if (!links.length) return;
    if (event.key === 'Escape') setSankeyActiveLink(-1, false);
    else if (event.key === 'Home') setSankeyActiveLink(0, false);
    else if (event.key === 'End') setSankeyActiveLink(links.length - 1, false);
    else {
      const next = sankeyActiveLink < 0 ? 0 : (sankeyActiveLink + (event.key === 'ArrowLeft' ? 1 : -1) + links.length) % links.length;
      setSankeyActiveLink(next, false);
    }
  }

  function renderHomeVisualizations(today) {
    const activityMap = window.K18Charts.buildActivityMap(state.tasks, state.exam?.studyLogs || []);
    if (!activityMap.size) {
      heatmapCalendarModel = null;
      $('#heatmapLegend').innerHTML = '';
      $('#activityHeatmapPlot').innerHTML = empty('هنوز فعالیتی ثبت نشده','پس از تکمیل کار یا ثبت مطالعه، این نمودار از داده واقعی ساخته می‌شود.');
      $('#heatmapStatus').textContent = 'داده‌ای برای نمایش وجود ندارد.';
    }
    if (activityMap.size) {
      heatmapCalendarModel = window.K18Charts.buildHeatmapCalendar(Core.fromISO(today) || new Date(), 182, activityMap);
      if (!heatmapActiveDate || !Core.fromISO(heatmapActiveDate) || heatmapActiveDate < localISO(heatmapCalendarModel.start) || heatmapActiveDate > localISO(heatmapCalendarModel.end)) {
        heatmapActiveDate = localISO(heatmapCalendarModel.end);
      }
      $('#heatmapRangeLabel').textContent = `${fa(182)} روز اخیر`;
      renderHeatmapLegend();
      renderActivityHeatmap();
    }
    renderMatrixLegend();
    renderMatrixHeatmap(activityMap);
    sankeyFullModel = window.K18Charts.buildSankeyModel({domains:state.domains,tasks:state.tasks,projects:state.projects});
    sankeyActiveLink = -1;
    const liveIds = new Set(sankeyFullModel.series.map(series => series.id));
    sankeyHiddenDomains = new Set([...sankeyHiddenDomains].filter(id => liveIds.has(id)));
    renderSankeyLegend();
    renderSankeyChart();
    ensureHomeChartObservers();
  }

  function ensureHomeChartObservers() {
    if (homeChartResizeObserver || !window.ResizeObserver) {
      if (!window.ResizeObserver && !homeChartResizeObserver) {
        window.addEventListener('resize', () => {
          if (activeView === 'home') { renderActivityHeatmap(); drawMatrixHeatmap(); renderSankeyChart(); }
        }, {passive:true});
        homeChartResizeObserver = {fallback:true};
      }
      return;
    }
    homeChartResizeObserver = new ResizeObserver(entries => {
      if (activeView !== 'home') return;
      for (const entry of entries) {
        if (entry.target.id === 'activityHeatmapPlot') renderActivityHeatmap();
        if (entry.target.id === 'sankeyPlot') renderSankeyChart();
        if (entry.target.id === 'activityMatrixPlot') drawMatrixHeatmap();
        if (entry.target.id === 'projectDistribution' && (!treemapLayout || Math.abs(entry.contentRect.width - treemapLayout.width) > 1)) renderProjectTreemap();
      }
    });
    homeChartResizeObserver.observe($('#activityHeatmapPlot'));
    homeChartResizeObserver.observe($('#sankeyPlot'));
    homeChartResizeObserver.observe($('#activityMatrixPlot'));
    homeChartResizeObserver.observe($('#projectDistribution'));
  }

  function renderExam() {
    const exam = state.exam || (state.exam={target:'',track:'',date:'',rank:'',notes:'',subjects:[],studyLogs:[]});
    $('#examTarget').value=exam.target||''; $('#examTrack').value=exam.track||'';
    $('#examDate').value=exam.date||''; $('#examRank').value=exam.rank||'';
    $('#examNotes').value=exam.notes||'';
    const remaining=exam.date?Math.ceil((new Date(`${exam.date}T12:00:00`)-new Date(`${localISO()}T12:00:00`))/86400000):null;
    const countdown=$('#examCountdown');
    countdown.classList.toggle('is-unset',remaining===null);
    countdown.textContent=remaining===null?'تعیین نشده':fa(Math.max(0,remaining));
    const examHint=$('#examDateHint');
    if(examHint) examHint.textContent=exam.date?`معادل شمسی: ${jalaliDate(new Date(`${exam.date}T12:00:00`))}`:'تاریخ را میلادی وارد کن؛ معادل شمسی خودکار نمایش داده می‌شود.';
    $('#examCountdownCta').hidden=remaining!==null;
    $('#examTargetSummary').textContent=exam.target?`${exam.target}${exam.track?' · '+exam.track:''}`:'هنوز هدف آزمون تنظیم نشده';
    const logs=exam.studyLogs||[], subjects=exam.subjects||[];
    const totalMinutes=logs.reduce((sum,x)=>sum+(Number(x.minutes)||0),0);
    const todayMinutes=logs.filter(x=>x.date===localISO()).reduce((sum,x)=>sum+(Number(x.minutes)||0),0);
    const avg=logs.length?Math.round(totalMinutes/logs.length):0;
    // A 30-minute total used to print «۰ ساعت»; keep the minutes whenever they are
    // the whole story, and only mention hours once there is at least one.
    const formatMinutes=minutes=>{
      const total=Math.max(0,Math.round(Number(minutes)||0));
      const hours=Math.floor(total/60),rest=total%60;
      return hours?`${fa(hours)} ساعت${rest?` و ${fa(rest)} دقیقه`:''}`:`${fa(rest)} دقیقه`;
    };
    $('#examStats').innerHTML=[
      ['کل مطالعه',formatMinutes(totalMinutes)],
      ['مطالعه امروز',formatMinutes(todayMinutes)],
      ['درس‌های تعریف‌شده',fa(subjects.length)],
      ['میانگین هر جلسه',`${fa(avg)} دقیقه`]
    ].map(([label,value])=>`<div class="exam-stat panel"><small>${label}</small><strong>${value}</strong></div>`).join('');
    $('#examSubjects').innerHTML=subjects.length?subjects.map((s,i)=>`<div class="exam-subject-row"><div><b>${escapeHTML(s.name)}</b><small>ضریب ${fa(s.coefficient||1)} · ${fa(logs.filter(l=>l.subjectId===s.id).reduce((n,l)=>n+(+l.minutes||0),0))} دقیقه مطالعه</small></div><span class="exam-subject-actions"><button class="mini-icon" type="button" data-edit-subject="${escapeHTML(s.id)}" aria-label="ویرایش ${escapeHTML(s.name)}">ویرایش</button><button class="mini-icon danger-link" type="button" data-remove-subject="${escapeHTML(s.id)}">حذف</button></span></div>`).join(''):empty('هنوز درسی تعریف نشده','درس‌ها و ضرایب را مطابق دفترچه آزمون وارد کن.');
    // Rebuilding the options resets the browser choice to the first item; keep the
    // subject the person already picked so a second log is not filed under another lesson.
    const previousSubject=$('#studySubject').value;
    $('#studySubject').innerHTML=subjects.length?subjects.map(s=>`<option value="${escapeHTML(s.id)}">${escapeHTML(s.name)}</option>`).join(''):'<option value="">ابتدا درس اضافه کن</option>';
    if(subjects.some(s=>s.id===previousSubject))$('#studySubject').value=previousSubject;
    $('#studyLogList').innerHTML=logs.slice().sort((a,b)=>b.date.localeCompare(a.date)).slice(0,6).map(l=>`<div class="study-log-row"><span>${escapeHTML(subjects.find(s=>s.id===l.subjectId)?.name||'درس حذف‌شده')}</span><b>${fa(l.minutes)} دقیقه</b><small>${escapeHTML(jalaliDate(Core.fromISO(l.date)||new Date()))}</small></div>`).join('')||empty('هنوز جلسه‌ای ثبت نشده');
  }

  function saveExamConfig() {
    state.exam={...(state.exam||{}),target:$('#examTarget').value.trim(),track:$('#examTrack').value.trim(),date:$('#examDate').value,rank:$('#examRank').value};
    persist();renderExam();toast('هدف کنکور ذخیره شد');
  }
  function addExamSubject() {
    openModal('subject');
  }
  function addStudyLog(event) {
    event.preventDefault();
    const subjectId=$('#studySubject').value;
    const minutes=Number($('#studyMinutes').value);
    if(!subjectId){toast('ابتدا یک درس تعریف کن.','error');return;}
    // A blank or out-of-range value must be reported, not silently turned into a
    // one-minute session that skews the study totals.
    if(!Number.isInteger(minutes)||minutes<1||minutes>1440){toast('مدت مطالعه باید عدد صحیح بین ۱ تا ۱۴۴۰ دقیقه باشد.','error');return;}
    const date=$('#studyDate').value||localISO();
    state.exam.studyLogs=state.exam.studyLogs||[];
    state.exam.studyLogs.push({id:makeId('study'),subjectId,minutes,date});
    persist();renderExam();toast('جلسه مطالعه ثبت شد');
  }

  function renderTasks() {
    $('#taskSearch').value = taskSearch;
    $('#taskStatusFilter').value = taskStatusFilter;
    $('#taskSort').value = taskSort;
    $('#taskDueFilter').value = taskDueFilter;
    $('#taskDateMode').value = taskDateMode;
    $('#taskDateFilter').value = taskDateFilter;
    const areaSelect = $('#taskAreaFilter');
    if (areaSelect) {
      const signature = state.domains.map(domain => domain.id + ':' + domain.name).join('|');
      if (areaSelect.dataset.signature !== signature) {
        areaSelect.innerHTML = [
          '<option value="all">همهٔ حوزه‌ها</option>',
          ...state.domains.map(domain => `<option value="${escapeHTML(domain.id)}">${escapeHTML(domain.name)}</option>`),
          '<option value="__none__">بدون حوزه</option>'
        ].join('');
        areaSelect.dataset.signature = signature;
      }
      if (!Array.from(areaSelect.options).some(option => option.value === taskAreaFilter)) taskAreaFilter = 'all';
      areaSelect.value = taskAreaFilter;
    }
    $$('#taskFilters [data-filter]').forEach(button => button.classList.toggle('active',button.dataset.filter === taskFilter));
    let tasks = Execution.filterTasks(state.tasks, {
      lane: taskFilter,
      status: taskStatusFilter,
      query: taskSearch,
      sort: taskSort,
      projects: state.projects,
      domains: state.domains
    });
    if (taskAreaFilter === '__none__') tasks = tasks.filter(task => !task.area || !state.domains.some(domain => domain.id === task.area));
    else if (taskAreaFilter !== 'all') tasks = tasks.filter(task => task.area === taskAreaFilter);
    const today = localISO();
    if (taskDueFilter === 'overdue') tasks = tasks.filter(task => !task.done && task.due && task.due < today);
    else if (taskDueFilter === 'upcoming') tasks = tasks.filter(task => !task.done && task.due && task.due >= today);
    else if (taskDueFilter === 'none') tasks = tasks.filter(task => !task.due);
    if (taskDateFilter) {
      tasks = tasks.filter(task => {
        if (taskDateMode === 'created') {
          const created = task.createdAt ? localISO(new Date(task.createdAt)) : '';
          return created === taskDateFilter;
        }
        return task.completedAt === taskDateFilter || taskHistoryFor(task.id).some(item => item.action === 'completed' && item.date === taskDateFilter);
      });
    }
    $('#taskCount').textContent = `${fa(tasks.length)} مورد`;
    const groups = [['inbox','ورودی‌ها'],['now','NOW — تمرکز'],['next','NEXT — صف بعدی'],['someday','SOMEDAY — بعداً'],['done','انجام‌شده']];
    if (taskFilter === 'all') {
      $('#taskBoard').innerHTML = groups.map(([key, label]) => {
        // Each open lane is an ordered list the owner controls with ▲▼; DONE keeps
        // its reverse-chronological history so the newest completion is on top.
        const items = key === 'done'
          ? tasks.filter(task => task.done).slice().sort((a, b) => String(b.completedAt || b.updatedAt || '').localeCompare(String(a.completedAt || a.updatedAt || '')))
          : Execution.sortLaneTasks(tasks, key);
        const hint = key === 'done' ? '' : '<small class="task-group-hint">ترتیب دستی · آزاد</small>';
        return `<section class="panel task-group" data-task-group="${key}"><div class="panel-head"><h2>${label}</h2><div class="task-group-meta"><small>${fa(items.length)} مورد</small>${hint}</div></div><div class="task-list">${items.length ? items.map(taskCard).join('') : empty('موردی ثبت نشده')}</div></section>`;
      }).join('');
    } else {
      $('#taskBoard').innerHTML = `<section class="panel"><div class="task-list">${tasks.length ? tasks.map(taskCard).join('') : empty('چیزی در این بخش نیست')}</div></section>`;
    }
  }

  function renderProjects() {
    let projects = state.projects;
    if (projectFilter !== 'all') projects = projects.filter(project => project.status === projectFilter);
    $('#projectBoard').innerHTML = projects.length ? projects.map(projectCard).join('') : empty('پروژه‌ای در این وضعیت نیست');
  }

  const PLAN_STATUS_LABELS = { active:'فعال', paused:'متوقف', done:'تمام‌شده', archived:'بایگانی' };
  const PLAN_PHASE_STATUS_LABELS = { planned:'برنامه‌ریزی‌شده', active:'در جریان', blocked:'مسدود', done:'انجام‌شده' };

  function planById(id) {
    return (Array.isArray(state.plans) ? state.plans : []).find(plan => plan.id === id) || null;
  }

  function planStatusChip(status) {
    const key = PLAN_STATUS_LABELS[status] ? status : 'active';
    return `<span class="plan-chip plan-chip--${escapeHTML(key)}">${escapeHTML(PLAN_STATUS_LABELS[key])}</span>`;
  }

  function renderPlans() {
    const plans = (Array.isArray(state.plans) ? state.plans : []).map((plan, index) => PlanEngine.normalizePlan(plan, index));
    const summary = $('#planSummary');
    if (summary) {
      const active = PlanEngine.activePlan(plans);
      const linkedTaskCount = plans.reduce((total, plan) => total + PlanEngine.linkedItems(state, plan.id).tasks.filter(task => !task.done).length, 0);
      const phaseCount = plans.reduce((total, plan) => total + plan.phases.length, 0);
      summary.innerHTML = [
        `<div class="plan-summary-cell"><small>پلن‌های ثبت‌شده</small><b>${fa(plans.length)}</b></div>`,
        `<div class="plan-summary-cell"><small>پلن فعال</small><b>${active ? escapeHTML(active.title) : '—'}</b></div>`,
        `<div class="plan-summary-cell"><small>فازها</small><b>${fa(phaseCount)}</b></div>`,
        `<div class="plan-summary-cell"><small>کارهای باز زیر پلن‌ها</small><b>${fa(linkedTaskCount)}</b></div>`
      ].join('');
    }
    const board = $('#planBoard');
    if (!board) return;
    board.innerHTML = plans.length ? plans.map(planCard).join('') : empty('هنوز مسترپلنی نساخته‌ای', 'یک فاز از زندگی را نام‌گذاری کن و کارها و پروژه‌هایش را زیر همان پلن بیاور.');
  }

  function planDateRange(values) {
    const dates = (Array.isArray(values) ? values : []).filter(Boolean);
    const display = dates.map(value => {
      const parsed = Core.fromISO(value);
      return parsed ? jalaliDate(parsed) : value;
    });
    return { iso: dates.join(' → '), display: display.join(' → ') };
  }

  function planCard(plan) {
    const progress = PlanEngine.planProgress(state, plan);
    const linked = PlanEngine.linkedItems(state, plan.id);
    const phaseCounts = PlanEngine.phaseItemCounts(state, plan);
    const current = PlanEngine.currentPhase(plan);
    const dateRange = planDateRange([plan.startDate, plan.endDate]);
    const progressValue = progress.value === null ? 0 : progress.value;
    const phases = plan.phases.map((phase, phaseIndex) => {
      const count = phaseCounts.get(phase.id) || 0;
      const range = planDateRange([phase.startDate, phase.endDate]);
      return `<li class="plan-phase" data-phase-status="${escapeHTML(phase.status)}">
        <div class="plan-phase-head">
          <span class="plan-phase-dot" aria-hidden="true"></span>
          <b>${escapeHTML(phase.title)}</b>
          <span class="plan-phase-status">${escapeHTML(PLAN_PHASE_STATUS_LABELS[phase.status] || phase.status)}</span>
        </div>
        ${phase.outcome ? `<p class="plan-phase-outcome">${escapeHTML(phase.outcome)}</p>` : ''}
        <div class="plan-phase-meta">${range.display ? `<span>${escapeHTML(range.display)}</span>` : ''}<span>${fa(count)} مورد</span></div>
        <div class="plan-phase-actions">
          ${phase.status === 'active' ? '' : `<button type="button" class="btn ghost small" data-plan-phase-status="active" data-plan="${escapeHTML(plan.id)}" data-phase="${escapeHTML(phase.id)}">فعال</button>`}
          ${phase.status === 'done' ? '' : `<button type="button" class="btn ghost small" data-plan-phase-status="done" data-plan="${escapeHTML(plan.id)}" data-phase="${escapeHTML(phase.id)}">انجام شد</button>`}
          ${phaseIndex === 0 ? '' : `<button type="button" class="btn ghost small icon-only" data-plan-phase-move="up" data-plan="${escapeHTML(plan.id)}" data-phase="${escapeHTML(phase.id)}" aria-label="جابه‌جایی فاز «${escapeHTML(phase.title)}» به بالا" title="به بالا"><span aria-hidden="true">▲</span></button>`}
          ${phaseIndex === plan.phases.length - 1 ? '' : `<button type="button" class="btn ghost small icon-only" data-plan-phase-move="down" data-plan="${escapeHTML(plan.id)}" data-phase="${escapeHTML(phase.id)}" aria-label="جابه‌جایی فاز «${escapeHTML(phase.title)}» به پایین" title="به پایین"><span aria-hidden="true">▼</span></button>`}
          <button type="button" class="btn ghost small" data-plan-edit-phase="1" data-plan="${escapeHTML(plan.id)}" data-phase="${escapeHTML(phase.id)}">ویرایش</button>
          <button type="button" class="btn ghost small danger-text" data-plan-delete-phase="1" data-plan="${escapeHTML(plan.id)}" data-phase="${escapeHTML(phase.id)}">حذف</button>
        </div>
      </li>`;
    }).join('');

    return `<article class="plan-card" data-plan-card="${escapeHTML(plan.id)}">
      <header class="plan-card-head">
        <div>
          <div class="plan-card-kicker">${planStatusChip(plan.status)}${current ? `<span class="plan-current">فاز جاری: ${escapeHTML(current.title)}</span>` : ''}</div>
          <h2>${escapeHTML(plan.title)}</h2>
          ${plan.vision ? `<p>${escapeHTML(plan.vision)}</p>` : ''}
          ${dateRange.length ? `<small class="plan-dates">${escapeHTML(dateRange.join(' → '))}</small>` : ''}
        </div>
        <div class="plan-progress" role="img" aria-label="پیشرفت پلن ${progressValue} درصد">
          <span class="plan-progress-value">${progress.value === null ? '—' : fa(progress.value) + '٪'}</span>
          <span class="plan-progress-bar"><i style="width:${progressValue}%"></i></span>
          <small>${escapeHTML(progress.label)}</small>
        </div>
      </header>
      <div class="plan-linked">
        <span><b>${fa(linked.tasks.length)}</b> کار</span>
        <span><b>${fa(linked.projects.length)}</b> پروژه</span>
        <span><b>${fa(linked.events.length)}</b> رویداد</span>
        <span><b>${fa(linked.notes.length)}</b> یادداشت</span>
      </div>
      ${plan.phases.length ? `<ul class="plan-phases">${phases}</ul>` : '<p class="plan-empty-phases">هنوز فازی تعریف نشده؛ پلن را به فازهای کوچک‌تر بشکن.</p>'}
      <footer class="plan-card-actions">
        <button type="button" class="btn primary small" data-plan-new-task="1" data-plan="${escapeHTML(plan.id)}">+ کار زیر این پلن</button>
        <button type="button" class="btn ghost small" data-plan-new-project="1" data-plan="${escapeHTML(plan.id)}">+ پروژه زیر این پلن</button>
        <button type="button" class="btn ghost small" data-plan-add-phase="1" data-plan="${escapeHTML(plan.id)}">+ فاز</button>
        <button type="button" class="btn ghost small" data-plan-edit="1" data-plan="${escapeHTML(plan.id)}">ویرایش</button>
        <button type="button" class="btn ghost small danger-text" data-plan-delete="1" data-plan="${escapeHTML(plan.id)}">حذف</button>
      </footer>
    </article>`;
  }

  function openHubScopedForm(type) {
    const hub = activeHubCategory();
    if (!hub) return;
    const scopedDomains = domainsInHub(hub);
    if (!scopedDomains.length) {
      toast('این هاب هنوز حوزه‌ای ندارد؛ اول یک حوزه در همین هاب بساز.', 'error');
      openModal('domain', null, null, { hubCategory: hub.id });
      return;
    }
    openModal(type, null, { area: scopedDomains.length === 1 ? scopedDomains[0].id : '' }, { hubCategory: hub.id });
  }

  function renderDomains() {
    const category = activeHubCategory();
    const visibleDomains = category
      ? state.domains.filter(item => domainCategoryFor(item) === category.id)
      : state.domains;
    const domain = visibleDomains.find(item => item.id === selectedDomain) || visibleDomains[0] || null;
    selectedDomain = domain?.id || '';

    // A hub is a workspace, not a filter chip: the page title, its description and
    // every add action on it must belong to the hub the user walked into.
    const hubOrder = category ? String(HUB_CATEGORIES.indexOf(category) + 1).padStart(2, '0') : '';
    const eyebrowNode = $('#domainsEyebrow');
    const titleNode = $('#domainsTitle');
    const subtitleNode = $('#domainsSubtitle');
    if (eyebrowNode) eyebrowNode.textContent = category ? `هاب ${faDigits(hubOrder)} / ${category.title}` : 'حوزه‌های شخصی';
    if (titleNode) titleNode.textContent = category ? category.title : 'حوزه‌های شخصی';
    if (subtitleNode) subtitleNode.textContent = category
      ? `${category.description}؛ هر چیزی که از این صفحه اضافه کنی به همین هاب وصل می‌شود.`
      : 'فقط حوزه‌هایی که خودت ثبت می‌کنی در این فهرست و تحلیل‌ها دیده می‌شوند.';
    const addDomainButton = $('#newDomain');
    if (addDomainButton) addDomainButton.textContent = category ? 'افزودن حوزه به این هاب' : 'افزودن حوزه';
    for (const id of ['hubNewProject','hubNewTask']) {
      const node = $('#' + id);
      if (node) node.hidden = !category;
    }

    const context = $('#domainContext');
    if (context) {
      context.hidden = false;
      context.innerHTML = category
        ? `<div class="domain-context-copy"><strong>${escapeHTML(category.title)}</strong><small>فقط حوزه‌هایی که در این دسته ثبت کرده‌ای نمایش داده می‌شوند.</small></div><button type="button" class="btn ghost small" data-domain-all>نمایش همهٔ حوزه‌ها</button>`
        : `<div class="domain-context-copy"><strong>همهٔ حوزه‌های ثبت‌شده</strong><small>حوزه‌های دسته‌بندی‌شده و موارد قدیمیِ بدون دسته در این فهرست دیده می‌شوند.</small></div>`;
    }

    const registry = window.K18LifeDomains?.REGISTRY || Data.DOMAIN_REGISTRY || [];
    const overview = window.K18LifeDomains?.buildOverview(state.domains,state.reviews,localISO()) || [];
    const visibleRegistry = registry.filter(item => !category || domainCategoryFor({id:item.id}) === category.id);
    const cards = visibleRegistry.map(item => {
      const status = overview.find(row => row.id === item.id);
      const existing = state.domains.find(row => row.taxonomyId === item.id || row.id === item.id);
      const weeklyLabel = status?.weeklyLastReviewDate ? escapeHTML(status.weeklyLastReviewDate) + (status.weeklyReviewDue ? ' · سررسید' : ' · به‌موقع') : 'ثبت نشده';
      const monthlyLabel = status?.monthlyLastReviewDate ? escapeHTML(status.monthlyLastReviewDate) + (status.monthlyReviewDue ? ' · سررسید' : ' · به‌موقع') : 'ثبت نشده';
      const entryDomainId = existing ? (existing.taxonomyId || existing.id) : item.id;
      const latestEntry = window.K18LifeDomains?.getLatestDomainEntry(state.domainEntries,entryDomainId) || null;
      const latestEntryLabel = latestEntry ? escapeHTML(domainEntrySourceLabel(latestEntry.sourceType)) + ' · ' + escapeHTML(formatDomainEntryValue(latestEntry)) + ' · ' + escapeHTML(latestEntry.recordedAt) : 'داده ثبت نشده';
      return '<button type="button" class="domain-registry-item" data-domain-template="' + escapeHTML(item.id) + '"><b>' + escapeHTML(item.name) + '</b><small>' + escapeHTML(item.scope) + '</small><span>' + (existing ? 'حوزه تعریف‌شده' : 'حوزه ساخته‌نشده') + ' · آخرین داده: ' + latestEntryLabel + ' · هفتگی: ' + weeklyLabel + ' · ماهانه: ' + monthlyLabel + '</span></button>';
    }).join('');
    if (context) context.insertAdjacentHTML('beforeend','<div class="domain-registry"><div class="domain-registry-head"><b>' + fa(visibleRegistry.length) + ' حوزهٔ مرجع' + (category ? ' در این هاب' : '') + '</b><small>تعریف حوزه با داده واقعی یکی نیست؛ تا وقتی خودت ثبت نکنی وضعیت نامعلوم می‌ماند.</small></div><div class="domain-registry-grid">' + cards + '</div></div>');

    const domainList = $('#domainList');
    if (!domain) {
      domainList.innerHTML = '';
      domainList.hidden = true;
      $('#domainDetail').innerHTML = `<div class="domain-empty"><div class="eyebrow">حوزهٔ شخصی / حالت خالی</div><h2>${escapeHTML(category?.title || 'معماری حوزه‌های شخصی')}</h2><p>${category ? 'این هاب هنوز حوزه‌ای ندارد. با «افزودن حوزه به این هاب» اولین حوزه را بساز؛ کار و پروژهٔ این هاب بعد از آن قابل ثبت است.' : 'هیچ حوزه‌ای از قبل به‌صورت نمونه ساخته نشده است؛ حوزه‌های مرجع بالا فقط قالب پیشنهادی‌اند.'}</p><button class="btn primary" type="button" data-add-domain>${category ? 'افزودن حوزه به این هاب' : 'افزودن حوزه'}</button></div>`;
      return;
    }

    domainList.hidden = false;
    domainList.innerHTML = visibleDomains.map(item => {
      const identity=item.taxonomyId||item.id;
      const latest=window.K18LifeDomains?.getLatestDomainEntry(state.domainEntries,identity)||null;
      const meta=latest?('آخرین داده: '+domainEntrySourceLabel(latest.sourceType)+' · '+formatDomainEntryValue(latest)+' · '+latest.recordedAt):'داده ثبت نشده';
      return `<button type="button" class="area-select ${item.id===domain.id?'active':''}" data-domain="${escapeHTML(item.id)}"><span>${escapeHTML(item.name)}<small>${escapeHTML(meta)}</small></span><span aria-hidden="true">›</span></button>`;
    }).join('');
    $('#domainDetail').innerHTML = `
      <div class="eyebrow">${escapeHTML(category?.title || 'حوزهٔ شخصی')}</div><h2>${escapeHTML(domain.name)}</h2><p>${escapeHTML(domain.desc||'توضیحی ثبت نشده است.')}</p>
      <div class="resource-links">${externalAnchor(domain.url,'بازکردن وب‌سایت / مرجع حوزه')}</div>
      <div class="area-info"><div class="info-box"><small>دامنه مسئولیت</small><b>${escapeHTML(domain.scope||'ثبت نشده')}</b></div>
      <div class="info-box"><small>وضعیت فعلی</small><b>${escapeHTML(domain.status||'ثبت نشده')}</b></div>
      <div class="info-box"><small>اولویت</small><b>${escapeHTML(domain.priority||'تعیین نشده')}</b></div>
      <div class="info-box"><small>پروژه‌های مرتبط</small><b>${fa(state.projects.filter(project=>project.area===domain.id).length)}</b></div></div>
      <div class="domain-edit-grid"><div class="field"><label for="domainStatus">وضعیت فعلی</label><input id="domainStatus" value="${escapeHTML(domain.status||'')}" maxlength="90" placeholder="وضعیت واقعی"></div>
      <div class="field"><label for="domainPriority">اولویت</label><select id="domainPriority"><option value="" ${!domain.priority?'selected':''}>تعیین نشده</option><option value="بالا" ${domain.priority==='بالا'?'selected':''}>بالا</option><option value="متوسط" ${domain.priority==='متوسط'?'selected':''}>متوسط</option><option value="پایین" ${domain.priority==='پایین'?'selected':''}>پایین</option></select></div></div>
      <h3 class="section-title">یادداشت و زمینه</h3><textarea class="notes" id="domainNotes" placeholder="یادداشت شخصی این حوزه...">${escapeHTML(domain.notes||'')}</textarea>
      <div class="domain-save-row"><button class="btn primary small" id="saveDomain" type="button">ذخیره تغییرات</button><button class="btn ghost small" type="button" data-edit-domain="${escapeHTML(domain.id)}">ویرایش عنوان و شرح</button><button class="btn danger small" type="button" data-delete-domain="${escapeHTML(domain.id)}">حذف حوزه</button></div>
      <h3 class="section-title">پروژه‌های مرتبط</h3><div class="project-grid">${state.projects.filter(project=>project.area===domain.id).map(projectCard).join('')||empty('پروژه‌ای متصل نیست')}</div>`;
    const reviewDomainId = domain.taxonomyId || domain.id;
    const domainReviews = window.K18LifeDomains?.getDomainHistory(state.reviews,reviewDomainId) || [];
    const reviewField = (label,value) => value ? '<p><b>' + label + ':</b> ' + escapeHTML(value) + '</p>' : '';
    const reviewHistory = domainReviews.length ? domainReviews.map(item => '<article><b>' + (item.period==='monthly'?'مرور ماهانه':'مرور هفتگی') + ' · ' + escapeHTML(item.date) + '</b>' +
      reviewField('دستاورد / واقعیت',item.wins) + reviewField('مانع / ریسک',item.blocks) + reviewField('تصمیم',item.decision) +
      reviewField('اقدام بعدی',item.nextAction) + reviewField('شواهد',item.evidence) + '</article>').join('') : empty('هنوز مروری برای این حوزه ثبت نشده');
    const domainEntries = window.K18LifeDomains?.getDomainEntryHistory(state.domainEntries,reviewDomainId) || [];
    const entryHistory = domainEntries.length ? domainEntries.map(item => '<article><b>' + escapeHTML(item.recordedAt) + ' · ' + escapeHTML(domainEntrySourceLabel(item.sourceType)) + ' · ' + escapeHTML(domainEntryTypeLabel(item.valueType)) + '</b><p>' + escapeHTML(formatDomainEntryValue(item)) + '</p>' +
      (item.note ? '<p>' + escapeHTML(item.note) + '</p>' : '') +
      (item.evidenceUri ? '<p><a href="' + escapeHTML(item.evidenceUri) + '" target="_blank" rel="noopener noreferrer">بازکردن شاهد</a></p>' : '') + '</article>').join('') : empty('برای این حوزه هنوز داده‌ای ثبت نشده است.');
    $('#domainDetail').insertAdjacentHTML('beforeend',
      '<section class="domain-entry-panel"><h3 class="section-title">ثبت دادهٔ واقعی حوزه</h3><p class="domain-review-note">هر ورودی با تاریخ و نوع مشخص ذخیره می‌شود؛ مقدار ثبت‌نشده حدس زده نمی‌شود و امتیاز خودکار نداریم.</p>' +
      '<div class="domain-entry-form"><label>تاریخ ثبت<input id="domainEntryRecordedAt" type="date" value="' + escapeHTML(localISO()) + '" required></label>' +
      '<label>ماهیت داده<select id="domainEntrySourceType"><option value="objective_metric">شاخص عینی</option><option value="self_assessment">خودارزیابی کیفی</option><option value="qualitative_observation">مشاهده کیفی</option></select></label>' +
      '<label>نوع مقدار<select id="domainEntryValueType"><option value="text">متن</option><option value="number">عدد</option><option value="date">تاریخ</option><option value="boolean">بله / خیر</option><option value="duration">مدت</option><option value="currency">مبلغ</option><option value="percentage">درصد</option></select></label>' +
      '<label>مقدار<input id="domainEntryValue" type="text" maxlength="2000" placeholder="برای بله/خیر true یا false؛ تاریخ به‌صورت YYYY-MM-DD" required></label><label>واحد (برای دادهٔ عددی الزامی)<input id="domainEntryUnit" type="text" maxlength="40"></label>' +
      '<label class="full">یادداشت<textarea id="domainEntryNote" maxlength="2000"></textarea></label><label class="full">لینک شاهد / سند<input id="domainEntryEvidence" type="url" maxlength="2048" placeholder="https://..."></label>' +
      '<button type="button" class="btn primary small" id="saveDomainEntry">ثبت داده</button></div><div class="domain-entry-history">' + entryHistory + '</div></section>' +
      '<section class="domain-review-panel"><h3 class="section-title">مرور دوره‌ای این حوزه</h3><p class="domain-review-note">هیچ امتیاز خودکاری ساخته نمی‌شود؛ فقط شواهد، موانع و تصمیم واقعی ثبت می‌شود.</p><div class="domain-review-form"><label>چرخه<select id="domainReviewPeriod"><option value="weekly">هفتگی</option><option value="monthly">ماهانه</option></select></label><label>دستاورد / واقعیت<textarea id="domainReviewWins" maxlength="2000"></textarea></label><label>مانع / ریسک<textarea id="domainReviewBlocks" maxlength="2000"></textarea></label><label>تصمیم<textarea id="domainReviewDecision" maxlength="2000"></textarea></label><label>اقدام بعدی<textarea id="domainReviewNext" maxlength="2000"></textarea></label><label>شواهد قابل ارجاع<textarea id="domainReviewEvidence" maxlength="2000"></textarea></label><button type="button" class="btn primary small" id="saveDomainReview">ثبت مرور واقعی</button></div><div class="domain-review-history">' + reviewHistory + '</div></section>');
    $('#domainEntrySourceType').addEventListener('change',event=>{
      const qualitative=event.target.value!=='objective_metric',typeSelect=$('#domainEntryValueType');
      if(qualitative){typeSelect.value='text';Array.from(typeSelect.options).forEach(option=>{option.disabled=option.value!=='text';});}
      else Array.from(typeSelect.options).forEach(option=>{option.disabled=false;});
    });
    $('#saveDomainEntry').addEventListener('click',()=>saveDomainEntry(reviewDomainId));
    $('#saveDomainReview').addEventListener('click',()=>saveDomainReview(reviewDomainId));
    $('#saveDomain').onclick = () => {
      domain.notes = $('#domainNotes').value;
      domain.status = $('#domainStatus').value.trim();
      domain.priority = $('#domainPriority').value;
      persist(); renderDomains(); renderHome(); renderHub(); toast('تغییرات حوزه ذخیره شد');
    };
  }

  function getJalaliMonthLabel(date) {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {month:'long', year:'numeric'}).format(date);
  }

  function renderMonthCalendar() {
    const month = Core.jalaliMonthDays(calDate);
    $('#calTitle').textContent = getJalaliMonthLabel(month.first);
    const headers = ['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'];
    let cells = headers.map(label => `<div class="cal-day">${label}</div>`).join('');
    const offset = (month.first.getDay() + 1) % 7;
    for (let i = 0; i < offset; i++) cells += '<div class="cal-date muted" aria-hidden="true"></div>';
    const today = localISO();
    month.days.forEach(item => {
      const hasEvents = state.events.some(event => eventOccursOn(event, item.iso) && visibleTeams.has(event.teamId));
      const hasTasks = state.tasks.some(task => task.due === item.iso && !task.done);
      const hasTimeBlocks = state.timeBlocks.some(block=>{try{const p=Time.getZonedParts(block.startAt,block.timeZone);return [p.year,String(p.month).padStart(2,'0'),String(p.day).padStart(2,'0')].join('-')===item.iso;}catch{return false;}});
      cells += `<button type="button" class="cal-date ${item.iso === today ? 'today' : ''} ${item.iso === selectedDay ? 'selected' : ''}" data-day="${item.iso}" aria-label="${faDigits(item.day)} ${getJalaliMonthLabel(item.date)}" aria-pressed="${String(item.iso === selectedDay)}">${fa(item.day)}${hasEvents || hasTasks || hasTimeBlocks ? '<i class="cal-marker"></i>' : ''}</button>`;
    });
    $('#calGrid').innerHTML = cells;
    renderDayEvents();
  }

  function renderDayEvents() {
    const date = Core.fromISO(selectedDay) || new Date();
    $('#selectedDateTitle').textContent = jalaliDate(date);
    const events = state.events.filter(event => eventOccursOn(event, selectedDay) && visibleTeams.has(event.teamId));
    const tasks = state.tasks.filter(task => task.due === selectedDay && !task.done);
    const timeBlocks=state.timeBlocks.filter(block=>{try{const p=Time.getZonedParts(block.startAt,block.timeZone);return [p.year,String(p.month).padStart(2,'0'),String(p.day).padStart(2,'0')].join('-')===selectedDay;}catch{return false;}});
    const eventHTML = events.sort((a,b) => Core.parseTime(a.time) - Core.parseTime(b.time)).map(event => {
      const team = teamById(event.teamId);
      return `<div class="event"><button class="event-edit" type="button" data-edit-event="${escapeHTML(event.id)}"><b>${escapeHTML(event.title)}</b></button><small>${escapeHTML(faDigits(event.time))} · ${escapeHTML(team.name)} · ${fa(event.duration)} دقیقه · ${escapeHTML(event.timeZone || 'منطقه زمانی دستگاه')}${event.repeat === 'weekly' ? ' · هر هفته' : ''}</small>${event.location ? `<small>${escapeHTML(event.location)}</small>` : ''}${event.description ? `<p>${escapeHTML(event.description)}</p>` : ''}${externalAnchor(event.url,'بازکردن لینک')}</div>`;
    }).join('');
    const timeBlockHTML=timeBlocks.map(block=>{const p=Time.getZonedParts(block.startAt,block.timeZone),e=Time.getZonedParts(block.endAt,block.timeZone),start=String(p.hour).padStart(2,'0')+':'+String(p.minute).padStart(2,'0'),end=String(e.hour).padStart(2,'0')+':'+String(e.minute).padStart(2,'0');return `<div class="event time-block-event"><button class="event-edit" type="button" data-edit-time-block="${escapeHTML(block.id)}"><b>${escapeHTML(block.title)}</b></button><small>${escapeHTML(faDigits(start))}–${escapeHTML(faDigits(end))} · Time Block · ${escapeHTML(block.category)} · ${escapeHTML(block.timeZone)}</small><small>${block.actualMinutesRecorded?'زمان واقعی: '+fa(block.actualMinutes)+' دقیقه':'زمان واقعی ثبت نشده'}</small></div>`;}).join('');
    const taskHTML = tasks.map(task => `<div class="event task-event"><button class="event-edit" type="button" data-edit-task="${escapeHTML(task.id)}"><b>${escapeHTML(task.title)}</b></button><small>موعد کار · ${escapeHTML(task.lane.toUpperCase())}</small></div>`).join('');
    $('#dayEvents').innerHTML = eventHTML + timeBlockHTML + taskHTML || empty('برای این روز چیزی ثبت نشده');
  }

  function getOccasions() {
    const known = [
      {month:1,day:1,title:'نوروز',detail:'آغاز سال نو خورشیدی'},
      {month:1,day:13,title:'روز طبیعت',detail:'سیزده‌بدر'},
      {month:11,day:22,title:'پیروزی انقلاب اسلامی',detail:'مناسبت تقویم رسمی'},
      {month:12,day:29,title:'روز ملی‌شدن صنعت نفت',detail:'مناسبت تقویم رسمی'}
    ];
    const today = new Date();
    const results = [];
    for (let offset = 0; offset <= 420; offset++) {
      const date = Core.addDays(today, offset);
      const parts = Core.jalaliParts(date);
      const match = known.find(item => item.month === parts.month && item.day === parts.day);
      if (match) results.push({...match, date, iso:localISO(date), year:parts.year});
      if (results.length >= 4) break;
    }
    return results;
  }

  function renderUpcomingOccasions() {
    const upcoming = getOccasions();
    $('#upcomingOccasions').innerHTML = upcoming.length ? upcoming.map(item => `<div class="occasion-item"><div class="occasion-date">${escapeHTML(new Intl.DateTimeFormat('fa-IR-u-ca-persian',{day:'numeric',month:'short'}).format(item.date))}</div><div><b>${escapeHTML(item.title)}</b><small>${escapeHTML(item.detail)}</small></div></div>`).join('') : empty('مناسبت پیش‌رویی در بازهٔ نمایش نیست');
  }

  function eventPosition(event) {
    const startMinutes = Core.parseTime(event.time);
    const duration = Math.max(15, Number(event.duration) || 60);
    const visibleStart = WEEK_START_HOUR * 60;
    const visibleEnd = WEEK_END_HOUR * 60;
    const clippedStart = Math.max(startMinutes, visibleStart);
    const clippedEnd = Math.min(startMinutes + duration, visibleEnd);
    if (clippedEnd <= clippedStart) return null;
    return {top:(clippedStart - visibleStart) / 60 * SLOT_HEIGHT, height:Math.max(22, (clippedEnd - clippedStart) / 60 * SLOT_HEIGHT)};
  }

  function renderWeekCalendar() {
    const days = Core.saturdayWeek(weekAnchor);
    const end = days[6];
    const rangeLabel = `${jalaliDate(days[0])} تا ${jalaliDate(end)}`;
    $('#weekRange').textContent = rangeLabel;
    let markup = '<div class="week-corner">ساعت</div>';
    days.forEach(day => {
      const date = localISO(day);
      const parts = Core.jalaliParts(day);
      const weekday = new Intl.DateTimeFormat('fa-IR', {weekday:'short'}).format(day);
      markup += `<div class="week-day-head ${date === localISO() ? 'today' : ''}"><span>${weekday}</span><b>${fa(parts.day)}</b></div>`;
    });
    markup += '<div class="week-time-axis">';
    for (let hour = WEEK_START_HOUR; hour < WEEK_END_HOUR; hour++) {
      markup += `<div class="week-hour-label" style="top:${(hour-WEEK_START_HOUR)*SLOT_HEIGHT}px">${fa(hour)}:۰۰</div>`;
    }
    markup += '</div>';

    let visibleEvents = [];
    let visibleTasks = [];
    days.forEach(day => {
      const date = localISO(day);
      const events = state.events.filter(event => eventOccursOn(event, date) && visibleTeams.has(event.teamId));
      const tasks = state.tasks.filter(task => task.due === date && !task.done);
      visibleEvents = visibleEvents.concat(events);
      visibleTasks = visibleTasks.concat(tasks);
      const laidOut = Core.layoutOverlappingEvents(events);
      let dayMarkup = `<div class="week-day-column ${date === localISO() ? 'today' : ''}" data-week-date="${date}" role="group" tabindex="0" aria-label="${jalaliDate(day)}؛ برای افزودن رویداد، Enter را بزن">`;
      for (const event of laidOut) {
        const pos = eventPosition(event);
        if (!pos) continue;
        const team = teamById(event.teamId);
        const width = 100 / event.laneCount;
        const inlineStart = event.lane * width;
        dayMarkup += `<button type="button" class="week-event team-${escapeHTML(team.color)}" draggable="${event.repeat === 'weekly' ? 'false' : 'true'}" data-week-event="${escapeHTML(event.id)}" style="top:${pos.top+2}px;height:${pos.height-4}px;inset-inline-start:${inlineStart}%;width:${width}%" aria-label="${escapeHTML(event.title)}؛ ${escapeHTML(faDigits(event.time))}؛ ${escapeHTML(team.name)}"><strong>${escapeHTML(event.title)}</strong><small>${escapeHTML(faDigits(event.time))} · ${escapeHTML(team.name)} · ${escapeHTML(event.timeZone || 'منطقه زمانی دستگاه')}</small></button>`;
      }
      const blocks=state.timeBlocks.filter(block=>{try{const p=Time.getZonedParts(block.startAt,block.timeZone);return [p.year,String(p.month).padStart(2,'0'),String(p.day).padStart(2,'0')].join('-')===date;}catch{return false;}});
      blocks.forEach(block=>{const start=Time.getZonedParts(block.startAt,block.timeZone),end=Time.getZonedParts(block.endAt,block.timeZone),startMinutes=start.hour*60+start.minute,endDate=[end.year,String(end.month).padStart(2,'0'),String(end.day).padStart(2,'0')].join('-'),endMinutes=endDate===date?end.hour*60+end.minute:1440,top=(startMinutes/60)*SLOT_HEIGHT,height=Math.max(14,((Math.max(startMinutes+15,Math.min(1440,endMinutes))-startMinutes)/60)*SLOT_HEIGHT);dayMarkup+=`<button type="button" class="week-time-block" data-week-time-block="${escapeHTML(block.id)}" style="top:${top+2}px;height:${height-4}px" aria-label="Time Block: ${escapeHTML(block.title)}"><strong>${escapeHTML(block.title)}</strong><small>${escapeHTML(faDigits(String(start.hour).padStart(2,'0')+':'+String(start.minute).padStart(2,'0')))}</small></button>`;});
      tasks.forEach(task => {
        const dueMinutes = Core.parseTime(task.time || '09:00');
        if (dueMinutes >= WEEK_START_HOUR*60 && dueMinutes < WEEK_END_HOUR*60) {
          const top = (dueMinutes - WEEK_START_HOUR*60) / 60 * SLOT_HEIGHT;
          dayMarkup += `<button type="button" class="week-task-deadline" data-edit-task="${escapeHTML(task.id)}" style="top:${top}px" aria-label="موعد کار: ${escapeHTML(task.title)}">موعد: ${escapeHTML(task.title)}</button>`;
        }
      });
      dayMarkup += '</div>';
      markup += dayMarkup;
    });
    $('#weekGrid').innerHTML = markup;
    $('#weekGrid').setAttribute('aria-label', 'شبکه هفته');
    $('#teamFilters').innerHTML = state.teams.map(team => `<label class="team-filter"><input type="checkbox" data-team-check="${escapeHTML(team.id)}" ${visibleTeams.has(team.id) ? 'checked' : ''}><i class="team-dot ${escapeHTML(team.color)}"></i><span>${escapeHTML(team.name)}</span></label>`).join('');
    $('#teamFilterCount').textContent = `${fa(visibleTeams.size)} فعال`;
    $('#weekEventCount').textContent = fa(visibleEvents.length);
    $('#weekTaskCount').textContent = fa(visibleTasks.length);
    $('#weekTeamCount').textContent = fa(new Set(visibleEvents.map(event => event.teamId)).size);
    renderWeeklyAgenda(days);
    renderTimeAllocationSummary(days);
    renderCalendarConflicts(days);
    renderUpcomingOccasions();
  }

  function renderTimeAllocationSummary(days){
    const start=localISO(days[0]),end=localISO(days[6]),zone=Data.normalizeSettings({}).timeZone;
    const rows=Time.aggregateTimeAllocation(state.timeBlocks,start,end,zone);
    const target=$('#timeAllocationSummary');if(!target)return;
    target.innerHTML=rows.length?rows.map(row=>'<div class="week-summary-row"><span>'+escapeHTML(row.category)+' · '+fa(row.count)+' ثبت</span><b>'+fa(row.minutes)+' دقیقه</b></div>').join(''):'<div class="muted">هنوز دقیقه واقعی ثبت نشده است؛ زمان برنامه‌ریزی‌شده به‌عنوان زمان انجام‌شده محاسبه نمی‌شود.</div>';
  }
  function renderCalendarConflicts(days){
    const target=$('#calendarConflictSummary');if(!target)return;
    const records=[...state.events,...state.timeBlocks],byId=new Map(records.map(item=>[item.id,item]));
    const conflicts=Time.findConflicts(records).filter(item=>{const instant=Date.parse(item.startsAt);return instant>=days[0].getTime()-86400000&&instant<=days[6].getTime()+2*86400000;});
    target.hidden=!conflicts.length;
    target.innerHTML=conflicts.length?'<b>تداخل زمانی شناسایی شد</b><ul>'+conflicts.map(item=>'<li>'+escapeHTML(byId.get(item.firstId)?.title||item.firstId)+' با '+escapeHTML(byId.get(item.secondId)?.title||item.secondId)+' · '+escapeHTML(item.startsAt)+'</li>').join('')+'</ul>':'';
  }

  function setCalendarMode(mode) {
    calendarViewMode = mode === 'month' ? 'month' : 'week';
    const isWeek = calendarViewMode === 'week';
    $('#weekCalendarView').hidden = !isWeek;
    $('#monthCalendarView').hidden = isWeek;
    $('#showWeekView').classList.toggle('active', isWeek);
    $('#showMonthView').classList.toggle('active', !isWeek);
    $('#showWeekView').setAttribute('aria-pressed', String(isWeek));
    $('#showMonthView').setAttribute('aria-pressed', String(!isWeek));
  }

  function renderReviews() {
    const generalReviews = state.reviews.filter(review => !review.domainId);
    const latest = generalReviews[0];
    // Re-rendering used to overwrite whatever the person had typed. Only prefill from
    // the latest saved review while the form is untouched.
    if (!reviewDraftDirty) {
      $('#reviewWins').value = latest?.wins || '';
      $('#reviewBlocks').value = latest?.blocks || '';
      $('#reviewStop').value = latest?.stop || '';
      $('#reviewNext').value = latest?.next || '';
    }
    $('#reviewHistory').innerHTML = generalReviews.length ? generalReviews.map(review => `<button type="button" class="review-history-item" data-review="${escapeHTML(review.id)}"><span><b>${escapeHTML(review.dateLabel || review.date || '')}</b><small>${escapeHTML((review.next || review.wins || 'مرور هفتگی').slice(0,100))}</small></span><i aria-hidden="true">›</i></button>`).join('') : empty('هنوز مروری ذخیره نشده');
    renderNotes();
  }

  function domainEntryTypeLabel(type){return ({text:'متن',number:'عدد',date:'تاریخ',boolean:'بله / خیر',duration:'مدت',currency:'مبلغ',percentage:'درصد'})[type]||'داده';}
  function domainEntrySourceLabel(type){return ({objective_metric:'شاخص عینی',self_assessment:'خودارزیابی کیفی',qualitative_observation:'مشاهده کیفی'})[type]||'داده';}
  function formatDomainEntryValue(entry){
    const value=entry.valueType==='boolean'?(entry.value==='true'?'بله':'خیر'):String(entry.value??'');
    return [value,entry.unit].filter(Boolean).join(' ');
  }
  function saveDomainEntry(domainId){
    const entry={id:makeId('domain-entry'),domainId,recordedAt:$('#domainEntryRecordedAt').value,sourceType:$('#domainEntrySourceType').value,valueType:$('#domainEntryValueType').value,
      value:$('#domainEntryValue').value.trim(),unit:$('#domainEntryUnit').value.trim(),note:$('#domainEntryNote').value.trim(),
      evidenceUri:$('#domainEntryEvidence').value.trim(),createdAt:new Date().toISOString()};
    const candidate={...state,domainEntries:[entry,...state.domainEntries]};
    const validation=Data.validateWorkspace(candidate);
    if(!validation.valid){toast(validation.errors.filter(error=>error.includes('domainEntries')).join('؛ ')||'دادهٔ حوزه معتبر نیست.','error');return;}
    state.domainEntries.unshift(entry);
    if(!persist()){state.domainEntries.shift();return;}
    renderDomains();renderHome();toast('دادهٔ حوزه ثبت شد');
  }
  function saveDomainReview(domainId) {
    try {
      const review = window.K18LifeDomains.createReview({id:makeId('domain-review'),domainId,period:$('#domainReviewPeriod').value,date:localISO(),wins:$('#domainReviewWins').value,blocks:$('#domainReviewBlocks').value,decision:$('#domainReviewDecision').value,nextAction:$('#domainReviewNext').value,evidence:$('#domainReviewEvidence').value},new Date());
      const existing=state.reviews.find(item=>item.domainId===review.domainId&&item.period===review.period&&item.date===review.date);
      const previous=existing?safeClone(existing):null;
      if(existing)Object.assign(existing,{...review,id:existing.id,createdAt:existing.createdAt});else state.reviews.unshift(review);
      if(!persist()){if(existing)Object.assign(existing,previous);else state.reviews.shift();return;}
      renderDomains(); renderHome(); toast(existing?'مرور همین دوره به‌روزرسانی شد':'مرور حوزه ثبت شد');
    } catch(error) { toast(error.message || 'ثبت مرور ناموفق بود.','error'); }
  }
  function renderNotes(query = '') {
    const normalQuery = query.trim().toLocaleLowerCase('fa');
    const notes = state.notes.filter(note => !normalQuery || `${note.title} ${note.content} ${note.tags || ''} ${note.url || ''} ${note.authors || ''}`.toLocaleLowerCase('fa').includes(normalQuery));
    const labels = {note:'یادداشت',article:'مقاله',paper:'مقالهٔ علمی',book:'کتاب',course:'دوره',document:'سند'};
    $('#notesList').innerHTML = notes.length ? notes.map(note => {
      const typeLabel = labels[note.resourceType] || 'یادداشت';
      const meta = [note.authors, note.year, domainById(note.area)?.name, note.tags, note.updatedLabel || note.createdLabel].filter(Boolean).map(escapeHTML).join(' · ');
      return `<article class="note-card"><div class="note-card-content"><div class="note-card-heading"><h3>${escapeHTML(note.title)}</h3><span class="pill">${escapeHTML(typeLabel)}</span></div><p>${escapeHTML((note.content || '').slice(0,210))}${String(note.content || '').length > 210 ? '…' : ''}</p><small>${meta}</small><div class="resource-links">${externalAnchor(note.url,'بازکردن منبع اصلی')}</div></div><div class="note-actions"><button type="button" class="mini-icon" data-edit-note="${escapeHTML(note.id)}">ویرایش</button><button type="button" class="mini-icon danger-link" data-delete-note="${escapeHTML(note.id)}">حذف</button></div></article>`;
    }).join('') : empty('منبع یا یادداشتی پیدا نشد');
  }

  function renderHub() {
    HUB_CATEGORIES.forEach(category => {
      const element = document.querySelector(`[data-hub-category-count="${category.id}"]`);
      if (!element) return;
      const count = state.domains.filter(domain => domainCategoryFor(domain) === category.id).length;
      element.textContent = count ? `${fa(count)} حوزهٔ ثبت‌شده` : 'هنوز حوزه‌ای ثبت نشده';
    });
  }

  function render() {
    if (activeView === 'home') renderHome();
    if (activeView === 'execution') renderTasks();
    if (activeView === 'hub') renderHub();
    if (activeView === 'projects') renderProjects();
    if (activeView === 'plans') renderPlans();
    if (activeView === 'domains') renderDomains();
    if (activeView === 'calendar') {
      renderWeekCalendar(); renderMonthCalendar(); setCalendarMode(calendarViewMode);
    }
    if (activeView === 'exam') renderExam();
    if (activeView === 'review') renderReviews();
  }

  // --- Form controls -------------------------------------------------------
  // Native <select> popups are drawn by the operating system, ignore the theme and
  // look different on every browser. Forms use a select-only combobox
  // (button + listbox + hidden input) instead: one look everywhere, fully
  // keyboard operable, and still submitted through FormData.
  function selectMarkup(label, name, value, options, full, required, hint) {
    const list = Array.isArray(options) && options.length ? options : [['', '—']];
    const selected = list.find(option => String(option[0]) === String(value)) || list[0];
    const items = list.map(([optionValue, optionLabel]) => `<li role="option" tabindex="-1" data-value="${escapeHTML(optionValue)}" data-label="${escapeHTML(optionLabel)}" aria-selected="${String(optionValue) === String(selected[0])}"><span>${escapeHTML(optionLabel)}</span><svg class="select-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 13 4 4 10-10"/></svg></li>`).join('');
    return `<div class="field select-field${full ? ' full' : ''}" data-field="${escapeHTML(name)}">
      <label id="label-${name}" for="trigger-${name}">${label}${required ? ' <span class="field-required" aria-hidden="true">*</span>' : ''}</label>
      <div class="select-shell">
        <button type="button" class="select-trigger" id="trigger-${name}" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="list-${name}" aria-labelledby="label-${name}" data-select-trigger="${escapeHTML(name)}">
          <span class="select-value">${escapeHTML(selected[1])}</span>
          <svg class="select-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
        </button>
        <ul class="select-menu" id="list-${name}" role="listbox" aria-labelledby="label-${name}" popover="manual" hidden>${items}</ul>
        <input type="hidden" name="${escapeHTML(name)}" value="${escapeHTML(selected[0])}"${required ? ' data-required="true"' : ''}>
      </div>
      ${hint ? `<small class="field-hint" data-hint="${escapeHTML(name)}">${hint}</small>` : ''}
    </div>`;
  }

  function formSection(title, body) {
    return `<section class="form-section"><h3 class="form-section-title">${title}</h3><div class="form-section-grid">${body}</div></section>`;
  }

  function jalaliDateHint(value) {
    if (!value) return 'تاریخ میلادی را وارد کن؛ معادل شمسی خودکار نمایش داده می‌شود.';
    const parsed = Core.fromISO(value);
    if (!parsed) return 'تاریخ معتبر نیست؛ قالب باید YYYY-MM-DD باشد.';
    try { return 'معادل شمسی: ' + jalaliDate(parsed); } catch { return ''; }
  }

  function field(label, name, value = '', type = 'text', options = null, full = false, required = false, hint = '', placeholder = '') {
    if (type === 'select') return selectMarkup(label, name, value, options, full, required, hint);
    const placeholderAttr = placeholder ? ` placeholder="${escapeHTML(placeholder)}"` : '';
    const requiredAttr = required ? ' required' : '';
    let control, extra = '';
    if (type === 'textarea') {
      control = `<textarea id="${name}" name="${name}"${requiredAttr}${placeholderAttr}>${escapeHTML(value || '')}</textarea>`;
    } else if (type === 'date') {
      control = `<input id="${name}" name="${name}" type="date" dir="ltr" lang="en-CA" value="${escapeHTML(value || '')}"${requiredAttr}>`;
      extra = `<small class="field-hint date-hint" data-date-hint="${escapeHTML(name)}">${jalaliDateHint(value)}</small>`;
    } else if (type === 'time') {
      control = `<input id="${name}" name="${name}" type="time" dir="ltr" value="${escapeHTML(value || '')}"${requiredAttr}>`;
    } else if (type === 'number') {
      control = `<input id="${name}" name="${name}" type="number" inputmode="numeric" dir="ltr" value="${escapeHTML(value || '')}"${requiredAttr}${placeholderAttr}>`;
    } else if (type === 'url') {
      control = `<input id="${name}" name="${name}" type="url" dir="ltr" inputmode="url" maxlength="2048" value="${escapeHTML(value || '')}"${requiredAttr}${placeholderAttr}>`;
    } else {
      control = `<input id="${name}" name="${name}" type="${type}" value="${escapeHTML(value || '')}"${requiredAttr}${placeholderAttr}${type === 'text' ? ' maxlength="180"' : ''}>`;
    }
    return `<div class="field${full ? ' full' : ''}" data-field="${escapeHTML(name)}"><label for="${name}">${label}${required ? ' <span class="field-required" aria-hidden="true">*</span>' : ''}</label>${control}${extra}${hint ? `<small class="field-hint" data-hint="${escapeHTML(name)}">${hint}</small>` : ''}</div>`;
  }

  const formField = name => $('#formFields .field[data-field="' + name + '"]');
  const selectField = name => $('#formFields .select-field[data-field="' + name + '"]');
  const selectNodes = fieldEl => [...fieldEl.querySelectorAll('.select-menu [role="option"]')];
  const selectValueOf = name => selectField(name)?.querySelector('input[type="hidden"]')?.value ?? '';

  function setFieldDisabled(name, disabled) {
    const fieldEl = formField(name);
    if (!fieldEl) return;
    fieldEl.classList.toggle('is-disabled', Boolean(disabled));
    // Hidden inputs keep their value on purpose: they are the submitted value, and the
    // dependent option was already cleared when it stopped being valid.
    for (const control of fieldEl.querySelectorAll('input:not([type="hidden"]), textarea, button.select-trigger')) {
      control.disabled = Boolean(disabled);
    }
  }

  function setFieldHint(name, text) {
    const hint = $('#formFields [data-hint="' + name + '"]');
    if (hint) hint.textContent = text;
  }

  function setSelectValue(name, value, options = {}) {
    const fieldEl = selectField(name);
    if (!fieldEl) return;
    const nodes = selectNodes(fieldEl);
    const match = nodes.find(node => node.dataset.value === String(value));
    if (!match) return;
    const input = fieldEl.querySelector('input[type="hidden"]');
    const changed = input.value !== match.dataset.value;
    input.value = match.dataset.value;
    fieldEl.querySelector('.select-value').textContent = match.dataset.label;
    for (const node of nodes) node.setAttribute('aria-selected', String(node === match));
    if (changed && !options.silent) input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function setSelectOptions(name, options, preferred) {
    const fieldEl = selectField(name);
    if (!fieldEl) return;
    const list = Array.isArray(options) && options.length ? options : [['', '—']];
    const current = preferred === undefined ? selectValueOf(name) : String(preferred ?? '');
    fieldEl.querySelector('.select-menu').innerHTML = list.map(([optionValue, optionLabel]) => `<li role="option" tabindex="-1" data-value="${escapeHTML(optionValue)}" data-label="${escapeHTML(optionLabel)}"><span>${escapeHTML(optionLabel)}</span><svg class="select-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 13 4 4 10-10"/></svg></li>`).join('');
    const target = list.some(([optionValue]) => String(optionValue) === current) ? current : list[0][0];
    setSelectValue(name, target, { silent: true });
  }

  function closeSelect(fieldEl, restoreFocus = false) {
    fieldEl.classList.remove('is-open');
    fieldEl.querySelector('.select-trigger').setAttribute('aria-expanded', 'false');
    const menu = fieldEl.querySelector('.select-menu');
    // The list is a manual popover: it lives in the browser's top layer so no
    // scrolling parent or backdrop filter can clip it, and is taken out of the
    // top layer before the field hides it again.
    if (menu.matches?.(':popover-open')) menu.hidePopover();
    menu.hidden = true;
    if (restoreFocus) fieldEl.querySelector('.select-trigger').focus();
  }

  function closeAllSelects(except) {
    for (const fieldEl of $$('#formFields .select-field.is-open')) {
      if (fieldEl !== except) closeSelect(fieldEl);
    }
  }

  function positionSelectMenu(fieldEl) {
    const trigger = fieldEl.querySelector('.select-trigger');
    const menu = fieldEl.querySelector('.select-menu');
    const rect = trigger.getBoundingClientRect();
    const width = Math.min(rect.width, window.innerWidth - 16);
    menu.style.width = width + 'px';
    menu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + 'px';
    menu.style.right = 'auto';
    const below = window.innerHeight - rect.bottom;
    const openUp = below < 240 && rect.top > below;
    menu.style.top = openUp ? 'auto' : (rect.bottom + 6) + 'px';
    menu.style.bottom = openUp ? (window.innerHeight - rect.top + 6) + 'px' : 'auto';
  }

  function openSelect(fieldEl, position = 'selected') {
    closeAllSelects(fieldEl);
    fieldEl.classList.add('is-open');
    fieldEl.querySelector('.select-trigger').setAttribute('aria-expanded', 'true');
    const menu = fieldEl.querySelector('.select-menu');
    menu.hidden = false;
    // showPopover() puts the list in the top layer: it cannot be clipped by the
    // dialog's scroll container and always paints above the sticky footer.
    if (typeof menu.showPopover === 'function' && !menu.matches(':popover-open')) {
      try { menu.showPopover(); } catch { /* fall back to plain fixed positioning */ }
    }
    positionSelectMenu(fieldEl);
    const nodes = selectNodes(fieldEl);
    const target = position === 'last'
      ? nodes[nodes.length - 1]
      : (nodes.find(node => node.getAttribute('aria-selected') === 'true') || nodes[0]);
    target?.focus();
    target?.scrollIntoView({ block: 'nearest' });
  }

  function moveSelectFocus(fieldEl, delta) {
    const nodes = selectNodes(fieldEl);
    if (!nodes.length) return;
    const index = nodes.indexOf(document.activeElement);
    const next = index === -1 ? (delta > 0 ? 0 : nodes.length - 1) : (index + delta + nodes.length) % nodes.length;
    nodes[next].focus();
    nodes[next].scrollIntoView({ block: 'nearest' });
  }

  function commitSelectOption(option) {
    const fieldEl = option.closest('.select-field');
    const name = fieldEl.dataset.field;
    closeSelect(fieldEl);
    setSelectValue(name, option.dataset.value);
    fieldEl.querySelector('.select-trigger').focus();
  }

  // --- Native select upgrade -----------------------------------------------
  // The app shipped two kinds of selection UI: the combobox above, and about
  // twenty native <select> elements (filter bar, study log, settings, project
  // phases, time pickers). The native ones open an OS popup that ignores the
  // theme, uses a different font and radius on every platform, and breaks the
  // one-scale rule the rest of the UI follows. Instead of rewriting every call
  // site, each native <select> is kept as the value source (so .value, .options
  // and change listeners behave exactly as before) and gets the same button +
  // listbox UI as the forms. A MutationObserver upgrades selects that views
  // render later, so dynamically built panels are covered too.
  const nativeSelectValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  let nativeSelectSeq = 0;

  function nativeSelectLabel(select) {
    const explicit = (select.getAttribute('aria-label') || '').trim();
    if (explicit) return explicit;
    const labels = select.labels ? [...select.labels] : [];
    const label = labels.find(item => item.textContent.trim()) || select.closest('label');
    if (label) {
      // A wrapper label's textContent also contains every option string, so read
      // the caption span first, then the label's own text nodes.
      const caption = label.querySelector(':scope > span');
      if (caption && caption.textContent.trim()) return caption.textContent.trim();
      const direct = [...label.childNodes]
        .filter(node => node.nodeType === 3)
        .map(node => node.textContent)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (direct) return direct;
      const clone = label.cloneNode(true);
      clone.querySelectorAll('select,.ui-select,input,textarea,button').forEach(node => node.remove());
      const text = clone.textContent.replace(/\s+/g, ' ').trim();
      if (text) return text;
    }
    return (select.getAttribute('title') || '').trim();
  }

  function nativeSelectOptionNodes(select) {
    return [...select.options].map((option, index) => {
      const value = option.value;
      return `<li role="option" tabindex="-1" data-value="${escapeHTML(value)}" data-index="${index}" aria-selected="${String(option.selected)}"${option.disabled ? ' aria-disabled="true"' : ''}><span>${escapeHTML(option.label || option.textContent)}</span><svg class="select-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 13 4 4 10-10"/></svg></li>`;
    }).join('');
  }

  function syncNativeSelect(select) {
    const state = select._uiSelect;
    if (!state) return;
    const selected = select.options[select.selectedIndex];
    state.value.textContent = selected ? (selected.label || selected.textContent) : '—';
    state.trigger.disabled = select.disabled;
    if (!select.disabled) state.trigger.removeAttribute('disabled');
    state.menu.innerHTML = nativeSelectOptionNodes(select);
  }

  function closeNativeSelect(state, restoreFocus = false) {
    state.root.classList.remove('is-open');
    state.trigger.setAttribute('aria-expanded', 'false');
    if (state.menu.matches?.(':popover-open')) state.menu.hidePopover();
    state.menu.hidden = true;
    state.menu.style.removeProperty('top');
    state.menu.style.removeProperty('bottom');
    if (restoreFocus) state.trigger.focus();
  }

  function closeOtherNativeSelects(except) {
    for (const open of $$('.ui-select.is-open')) {
      if (open !== except) closeNativeSelect(open._uiSelect);
    }
  }

  function positionNativeMenu(state) {
    const rect = state.trigger.getBoundingClientRect();
    const width = Math.min(Math.max(rect.width, 180), window.innerWidth - 16);
    state.menu.style.width = width + 'px';
    state.menu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + 'px';
    state.menu.style.right = 'auto';
    const below = window.innerHeight - rect.bottom;
    const openUp = below < 260 && rect.top > below;
    state.menu.style.top = openUp ? 'auto' : (rect.bottom + 6) + 'px';
    state.menu.style.bottom = openUp ? (window.innerHeight - rect.top + 6) + 'px' : 'auto';
  }

  function openNativeSelect(state, focus = 'selected') {
    closeOtherNativeSelects(state.root);
    syncNativeSelect(state.select);
    state.root.classList.add('is-open');
    state.trigger.setAttribute('aria-expanded', 'true');
    state.menu.hidden = false;
    if (typeof state.menu.showPopover === 'function' && !state.menu.matches(':popover-open')) {
      try { state.menu.showPopover(); } catch { /* plain fixed fallback */ }
    }
    positionNativeMenu(state);
    const options = [...state.menu.querySelectorAll('[role="option"]:not([aria-disabled="true"])')];
    const selected = options.find(node => node.getAttribute('aria-selected') === 'true');
    const target = focus === 'last' ? options[options.length - 1] : (selected || options[0]);
    target?.focus();
    target?.scrollIntoView({ block: 'nearest' });
  }

  function commitNativeSelect(state, node) {
    const index = Number(node.dataset.index);
    closeNativeSelect(state);
    if (!Number.isInteger(index)) return;
    const option = state.select.options[index];
    if (!option || option.disabled) return;
    const changed = state.select.selectedIndex !== index;
    state.select.selectedIndex = index;
    syncNativeSelect(state);
    state.trigger.focus();
    if (changed) state.select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function upgradeNativeSelect(select) {
    if (select._uiSelect) return;
    if (select.multiple || select.hidden || select.hasAttribute('aria-hidden')) return;
    if (select.closest('.select-field') || select.closest('.ui-select')) return;
    const id = select.id || ('native-select-' + (++nativeSelectSeq));
    const caption = nativeSelectLabel(select);
    const root = document.createElement('span');
    root.className = 'ui-select';
    root.innerHTML = `<button type="button" class="select-trigger" id="ui-trigger-${id}" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="ui-menu-${id}"${caption ? ` aria-label="${escapeHTML(caption)}"` : ''}><span class="select-value">—</span><svg class="select-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><ul class="select-menu" id="ui-menu-${id}" role="listbox"${caption ? ` aria-label="${escapeHTML(caption)}"` : ''} popover="manual" hidden></ul>`;
    select.parentNode.insertBefore(root, select.nextSibling);
    select.classList.add('ui-select-native');
    select.setAttribute('aria-hidden', 'true');
    select.tabIndex = -1;
    if (!select.id) select.id = id;
    // Every associated label (wrapper or `<label for>`) must point at the visible
    // control; left on the hidden select, clicking the caption would do nothing.
    for (const associated of (select.labels ? [...select.labels] : [])) {
      associated.htmlFor = 'ui-trigger-' + id;
    }

    const state = {
      select,
      root,
      trigger: root.querySelector('.select-trigger'),
      value: root.querySelector('.select-value'),
      menu: root.querySelector('.select-menu')
    };
    select._uiSelect = state;
    root._uiSelect = state;

    // Programmatic `select.value = x` must refresh the button, otherwise views
    // that restore a filter would show the old label over the new value.
    Object.defineProperty(select, 'value', {
      configurable: true,
      enumerable: true,
      get() { return nativeSelectValue.get.call(this); },
      set(next) { nativeSelectValue.set.call(this, next); syncNativeSelect(this); }
    });

    // Option lists are rebuilt in place by the views (study subjects, project
    // phases, priority levels). Rebuild the listbox for any such change.
    const observer = new MutationObserver(() => syncNativeSelect(select));
    observer.observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'label', 'selected', 'value'] });
    root.addEventListener('click', event => {
      if (event.target.closest('[role="option"]')) return;
      if (state.root.classList.contains('is-open')) closeNativeSelect(state, true);
      else openNativeSelect(state);
    });
    state.menu.addEventListener('click', event => {
      const node = event.target.closest('[role="option"]');
      if (!node) return;
      // Several selects sit inside a <label>. The label forwards a click on any
      // descendant to the labelled control, so picking an option would bounce a
      // second click onto the trigger and reopen the list we just closed.
      event.preventDefault();
      commitNativeSelect(state, node);
    });
    state.menu.addEventListener('keydown', event => {
      const nodes = [...state.menu.querySelectorAll('[role="option"]:not([aria-disabled="true"])')];
      const index = nodes.indexOf(document.activeElement);
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        const next = index === -1 ? (step > 0 ? 0 : nodes.length - 1) : (index + step + nodes.length) % nodes.length;
        nodes[next]?.focus();
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        nodes[event.key === 'Home' ? 0 : nodes.length - 1]?.focus();
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (document.activeElement.matches?.('[role="option"]')) commitNativeSelect(state, document.activeElement);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        closeNativeSelect(state, true);
      } else if (event.key === 'Tab') {
        closeNativeSelect(state);
      }
    });
    state.trigger.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openNativeSelect(state, event.key === 'ArrowUp' ? 'last' : 'selected');
      } else if (event.key === 'Escape') {
        closeNativeSelect(state, true);
      }
    });
    syncNativeSelect(select);
  }

  function upgradeNativeSelects(scope = document) {
    for (const select of scope.querySelectorAll('select')) upgradeNativeSelect(select);
  }

  function installNativeSelectUpgrades() {
    upgradeNativeSelects(document);
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.tagName === 'SELECT') upgradeNativeSelect(node);
          else if (node.querySelectorAll) upgradeNativeSelects(node);
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('click', event => {
      for (const open of $$('.ui-select.is-open')) {
        if (!open.contains(event.target)) closeNativeSelect(open._uiSelect);
      }
    }, true);
    let frame = 0;
    const reposition = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        for (const open of $$('.ui-select.is-open')) positionNativeMenu(open._uiSelect);
      });
    };
    window.addEventListener('resize', reposition, { passive: true });
    document.addEventListener('scroll', reposition, { passive: true, capture: true });
  }

  let formSyncing = false;

  function projectOptions(area, keepId = '') {
    const projects = state.projects.filter(project => !area || project.area === area);
    const keep = keepId && !projects.some(project => project.id === keepId)
      ? state.projects.find(project => project.id === keepId)
      : null;
    return [['', 'بدون پروژه'], ...(keep ? [keep, ...projects] : projects).map(project => [project.id, project.name])];
  }

  function refreshProjectOptions({ dropMismatch = false } = {}) {
    if (!selectField('projectId')) return;
    const area = selectValueOf('area');
    const current = selectValueOf('projectId');
    const project = state.projects.find(item => item.id === current);
    const mismatch = Boolean(project && area && project.area !== area);
    const keep = dropMismatch && mismatch ? '' : current;
    setSelectOptions('projectId', projectOptions(area, keep), keep);
    setFieldHint('projectId', !state.projects.length
      ? 'هنوز پروژه‌ای نساخته‌ای؛ اول از صفحهٔ پروژه‌ها یکی بساز.'
      : area && !state.projects.some(item => item.area === area)
        ? 'برای این حوزه پروژه‌ای ثبت نشده؛ می‌توانی بدون پروژه ذخیره کنی.'
        : 'فقط پروژه‌های همین حوزه فهرست می‌شوند.');
    return mismatch && dropMismatch;
  }

  function refreshPhaseOptions() {
    const projectId = selectValueOf('projectId');
    const project = state.projects.find(item => item.id === projectId);
    const phases = project?.phases || [];
    const current = selectValueOf('phaseId');
    setSelectOptions('phaseId',
      [['', 'بدون فاز'], ...phases.map(phase => [phase.id, phase.title])],
      phases.some(phase => phase.id === current) ? current : '');
    setFieldDisabled('phaseId', !phases.length);
    setFieldHint('phaseId', phases.length
      ? 'فازهای همین پروژه.'
      : project
        ? 'این پروژه هنوز فازی ندارد؛ از صفحهٔ پروژه‌ها اضافه کن.'
        : 'اول پروژه را انتخاب کن تا فازهایش بیاید.');
  }

  function refreshPlanPhaseOptions() {
    if (!selectField('planId')) return;
    const planId = selectValueOf('planId');
    const plan = planById(planId);
    const phases = plan?.phases || [];
    const current = selectValueOf('planPhaseId');
    setSelectOptions('planPhaseId',
      [['', 'بدون فاز'], ...phases.map(phase => [phase.id, phase.title])],
      phases.some(phase => phase.id === current) ? current : '');
    setFieldDisabled('planPhaseId', !phases.length);
    setFieldHint('planPhaseId', phases.length ? 'فازهای همین پلن.' : plan ? 'این پلن هنوز فازی ندارد؛ از صفحهٔ مسترپلن اضافه کن.' : 'اول پلن را انتخاب کن تا فازهایش بیاید.');
  }

  function refreshRepeatFields() {
    if (!selectField('repeat')) return;
    const recurring = selectValueOf('repeat') !== 'none';
    setFieldDisabled('repeatUntil', !recurring);
    setFieldHint('repeatUntil', recurring
      ? 'تاریخ پایان تکرار؛ خالی بگذار تا بی‌پایان تکرار شود.'
      : 'برای تعیین پایان، اول تکرار را روشن کن.');
  }

  function refreshLaneField() {
    if (!selectField('lane')) return;
    const done = selectValueOf('status') === 'done';
    setFieldDisabled('lane', done);
    setFieldHint('lane', done
      ? 'کار انجام‌شده در ستون «انجام‌شده» می‌ماند.'
      : 'ظرفیت NOW و NEXT آزاد است؛ تعداد را خودت تعیین می‌کنی و ترتیب را با ▲▼ می‌چینی.');
  }

  function syncFormDependencies(changed) {
    if (formSyncing) return;
    formSyncing = true;
    try {
      if (changed === 'area' && formType === 'task') {
        refreshProjectOptions({ dropMismatch: true });
        refreshPhaseOptions();
      } else if (changed === 'projectId' && formType === 'task') {
        refreshPhaseOptions();
      } else if (changed === 'planId') {
        refreshPlanPhaseOptions();
      } else if (changed === 'repeat') {
        refreshRepeatFields();
      } else if (changed === 'status' && formType === 'task') {
        refreshLaneField();
      }
    } finally {
      formSyncing = false;
    }
  }

  function syncInitialFormState() {
    if (formType === 'task') {
      refreshProjectOptions();
      refreshPhaseOptions();
      refreshLaneField();
    }
    if (['task','project','event','note'].includes(formType)) refreshPlanPhaseOptions();
    refreshRepeatFields();
  }

  function bindFormControls() {
    document.addEventListener('click', event => {
      const trigger = event.target.closest('[data-select-trigger]');
      if (trigger) {
        const fieldEl = trigger.closest('.select-field');
        if (fieldEl.classList.contains('is-open')) closeSelect(fieldEl, true);
        else openSelect(fieldEl);
        return;
      }
      const option = event.target.closest('.select-field .select-menu [role="option"]');
      if (option) {
        commitSelectOption(option);
        return;
      }
      if (!event.target.closest('.select-field')) closeAllSelects();
    });

    document.addEventListener('keydown', event => {
      const fieldEl = event.target.closest?.('.select-field');
      if (!fieldEl) return;
      const trigger = fieldEl.querySelector('.select-trigger');
      const open = fieldEl.classList.contains('is-open');
      if (event.target === trigger) {
        if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
          event.preventDefault();
          if (open) moveSelectFocus(fieldEl, event.key === 'ArrowUp' ? -1 : 1);
          else openSelect(fieldEl, event.key === 'ArrowUp' ? 'last' : 'selected');
        } else if (event.key === 'Escape' && open) {
          event.preventDefault();
          closeSelect(fieldEl, true);
        } else if (event.key === 'Tab' && open) {
          closeSelect(fieldEl);
        }
        return;
      }
      if (!open) return;
      if (event.key === 'ArrowDown') { event.preventDefault(); moveSelectFocus(fieldEl, 1); }
      else if (event.key === 'ArrowUp') { event.preventDefault(); moveSelectFocus(fieldEl, -1); }
      else if (event.key === 'Home') { event.preventDefault(); selectNodes(fieldEl)[0]?.focus(); }
      else if (event.key === 'End') { event.preventDefault(); const nodes = selectNodes(fieldEl); nodes[nodes.length - 1]?.focus(); }
      else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (document.activeElement?.getAttribute('role') === 'option') commitSelectOption(document.activeElement);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        closeSelect(fieldEl, true);
      } else if (event.key === 'Tab') {
        closeSelect(fieldEl);
      }
    });

    document.addEventListener('change', event => {
      const name = event.target?.getAttribute?.('name');
      if (event.target?.type === 'hidden' && selectField(name)) syncFormDependencies(name);
    }, true);

    // A native date picker shows the browser's own format; the Persian equivalent under
    // the field is the only place the user can confirm which Jalali day they picked.
    document.addEventListener('input', event => {
      const target = event.target;
      if (target?.type !== 'date' || !target.name) return;
      const hint = $('#formFields [data-date-hint="' + target.name + '"]');
      if (!hint) return;
      hint.textContent = jalaliDateHint(target.value);
      target.closest('.field')?.classList.toggle('is-invalid', Boolean(target.value) && !Core.fromISO(target.value));
    });

    // Keep the popup attached to its trigger when the dialog scrolls or the
    // viewport changes, instead of letting it drift away from the field.
    const repositionOpenSelect = () => {
      const fieldEl = $('#formFields .select-field.is-open');
      if (fieldEl) positionSelectMenu(fieldEl);
    };
    window.addEventListener('scroll', repositionOpenSelect, true);
    window.addEventListener('resize', repositionOpenSelect);
  }

  function openModal(type, id = null, template = null, context = null) {
    formType = type;
    editId = id;
    // `context.hubCategory` binds a creation dialog to the hub the user came from:
    // the area list is limited to that hub and a new domain cannot be filed elsewhere.
    const hub = !id && context?.hubCategory ? hubCategoryById(context.hubCategory) : null;
    const hubScopedDomains = hub ? domainsInHub(hub) : state.domains;
    const areaOptions = [['','بدون حوزه'], ...hubScopedDomains.map(domain => [domain.id, domain.name])];
    const pickArea = () => {
      if (hub && hubScopedDomains.length === 1) return hubScopedDomains[0].id;
      return '';
    };
    modalReturnFocus = document.activeElement;
    const list = type === 'task' ? state.tasks : type === 'project' ? state.projects : type === 'event' ? state.events : type === 'timeBlock' ? state.timeBlocks : type === 'domain' ? state.domains : type === 'subject' ? (state.exam?.subjects || []) : type === 'plan' ? (state.plans || []) : type === 'planPhase' ? (planById(context?.planId)?.phases || []) : state.notes;
    const object = template || (id ? list.find(item => item.id === id) : {});
    if (id && !object) { toast('آیتم انتخابی پیدا نشد.', 'error'); return; }
    const isTask = type === 'task';
    const isProject = type === 'project';
    const isEvent = type === 'event';
    const isTimeBlock = type === 'timeBlock';
    const isNote = type === 'note';
    const isDomain = type === 'domain';
    const isPlan = type === 'plan';
    const isPlanPhase = type === 'planPhase';
    if (isPlanPhase) planPhasePlanId = context?.planId || '';
    const headings = {task:id?'ویرایش کار':'کار تازه',project:id?'ویرایش پروژه':'پروژهٔ تازه',event:id?'ویرایش رویداد':'رویداد تازه',timeBlock:id?'ویرایش Time Block':'Time Block تازه',note:id?'ویرایش منبع':'منبع تازه',domain:id?'ویرایش حوزه':'حوزهٔ تازه',subject:id?'ویرایش درس':'درس تازه',plan:id?'ویرایش مسترپلن':'مسترپلن تازه',planPhase:id?'ویرایش فاز':'فاز تازه'};
    const helpTexts = {
      task: 'فقط عنوان لازم است؛ بقیه را هر وقت خواستی کامل کن.',
      project: 'نام و حوزه را مشخص کن؛ بقیه در طول کار جا می‌افتد.',
      event: 'زمان‌ها به وقت محلی همین دستگاه ثبت می‌شوند.',
      timeBlock: 'بازهٔ زمانی واقعی را ثبت کن تا گزارش‌ها دقیق شوند.',
      note: 'منبع یا یادداشتت را با دسته‌بندی روشن ذخیره کن.',
      domain: 'حوزهای که می‌خواهی در آن رشد کنی را تعریف کن.',
      subject: 'نام درس و ضریبش را مطابق دفترچهٔ آزمون ثبت کن.',
      plan: 'یک فاز از زندگی را نام‌گذاری کن؛ بعد کارها و پروژه‌ها را زیر همین پلن بیاور.',
      planPhase: 'فاز، بخش قابل‌اجرای پلن است؛ خروجی روشن و بازهٔ زمانی مشخص داشته باشد.'
    };
    $('#modalTitle').textContent = headings[type] || 'آیتم تازه';
    $('#modalHelp').textContent = hub
      ? `این مورد به هاب «${hub.title}» اضافه می‌شود؛ فهرست‌های همین صفحه هم فقط چیزهای همین هاب را نشان می‌دهند.`
      : (helpTexts[type] || 'فیلدهای موردنیاز را کامل کن و ذخیره را بزن.');
    let html = '';
    const planOptions = [['','بدون پلن'], ...(Array.isArray(state.plans) ? state.plans : []).map(plan => [plan.id, plan.title])];
    const initialPlanId = object.planId || context?.planId || '';
    const planField = value => field('مسترپلن','planId',value,'select',planOptions,false,false,'این رکورد زیر کدام پلن زندگی دیده شود؟');
    const planPhaseOptions = planId => [['','بدون فاز'], ...((planById(planId)?.phases) || []).map(phase => [phase.id, phase.title])];
    const planPhaseField = (planId, value) => field('فاز پلن','planPhaseId',value,'select',planPhaseOptions(planId),false,false,'فازهای همان پلن انتخاب‌شده.');

    if (isTask) {
      html += formSection('ماهیت کار',
        field('عنوان کار','title',object.title,'text',null,true,true) +
        field('توضیح','description',object.description,'textarea',null,true));
      html += formSection('جایگاه و ارتباط',
        field('حوزهٔ زندگی','area',object.area || pickArea(),'select',areaOptions,false,false,hub ? (hubScopedDomains.length ? `فقط حوزه‌های هاب «${hub.title}».` : `این هاب هنوز حوزه‌ای ندارد؛ اول از صفحهٔ هاب یک حوزه بساز.`) : 'کار را به یکی از حوزه‌های زندگی وصل کن.') +
        field('پروژهٔ مرتبط','projectId',object.projectId || '','select',[['','بدون پروژه'],...state.projects.map(project => [project.id,project.name])],false,false,'با انتخاب حوزه، فهرست پروژه‌ها فیلتر می‌شود.') +
        field('فاز','phaseId',object.phaseId || '','select',[['','بدون فاز'],...(state.projects.find(project => project.id === object.projectId)?.phases || []).map(phase => [phase.id,phase.title])],false,false,'اول پروژه را انتخاب کن تا فازهایش بیاید.') +
        planField(initialPlanId) +
        planPhaseField(initialPlanId, object.planPhaseId || '') +
        field('اولویت','priority',object.priority || 'متوسط','select',[['بالا','بالا'],['متوسط','متوسط'],['پایین','پایین']],false,false,'اولویت اجرا در صفحهٔ امروز.') +
        field('برچسب‌ها','tags',Array.isArray(object.tags)?object.tags.join('، '):object.tags || '','text',null,true,false,'با ویرگول جدا کن: تیم، مشتری، پیگیری'));
      html += formSection('زمان و تکرار',
        field('جایگاه در صف','lane',object.done ? (object.previousLane || 'inbox') : (object.lane || 'inbox'),'select',[['inbox','ورودی'],['now','NOW'],['next','NEXT'],['someday','SOMEDAY']],false,false,'ستون صف؛ با وضعیت «انجام‌شده» هماهنگ می‌شود.') +
        field('وضعیت اجرا','status',object.status || (object.done?'done':'todo'),'select',[['todo','برای انجام'],['in_progress','در حال انجام'],['blocked','مسدود'],['done','انجام‌شده']],false,false,'با انتخاب «انجام‌شده» کار از صف فعال خارج می‌شود.') +
        field('موعد (میلادی)','due',object.due || '','date',null,false,false,'برای کار تکرارشونده، این تاریخ شروع تکرار است.') +
        field('ساعت','time',object.time || '','time',null,false,false,'اختیاری؛ فقط اگر ساعت مشخصی مدنظر داری.') +
        field('تکرار','repeat',object.repeat || 'none','select',[['none','بدون تکرار'],['daily','روزانه'],['weekly','هفتگی'],['monthly','ماهانه']],false,false,'کار تکرارشونده بعد از اتمام دوباره ساخته می‌شود.') +
        field('تکرار تا تاریخ (میلادی)','repeatUntil',object.repeatUntil || '','date',null,false,false,'تاریخ پایان تکرار؛ خالی بگذار تا بی‌پایان تکرار شود.') +
        '<div class="field full"><small id="taskCapacityHint" class="field-hint">ظرفیت NOW و NEXT آزاد است؛ تعداد کارها را خودت تعیین می‌کنی و ترتیب اجرا را در میز اجرا با ▲▼ می‌چینی.</small></div>');
      html += formSection('پیوند',
        field('لینک مرتبط','url',object.url,'url',null,true,false,'فقط نشانی http یا https پذیرفته می‌شود.'));
    } else if (isProject) {
      html += formSection('شناسنامهٔ پروژه',
        field('نام پروژه','name',object.name,'text',null,true,true) +
        field('نوع','kind',object.kind || 'محصول','text') +
        field('وضعیت','status',object.status || 'idea','select',[['active','فعال'],['paused','متوقف'],['idea','ایده'],['done','تمام‌شده']]) +
        field('حوزه','area',object.area || pickArea(),'select',areaOptions,false,false,hub ? (hubScopedDomains.length ? `فقط حوزه‌های هاب «${hub.title}».` : `این هاب هنوز حوزه‌ای ندارد؛ اول یک حوزه بساز.`) : 'مشخص کن این پروژه به کدام حوزهٔ زندگی وصل است.') +
        planField(initialPlanId) +
        planPhaseField(initialPlanId, object.planPhaseId || '') +
        field('توضیح','desc',object.desc,'textarea',null,true));
      html += formSection('اجرا و اولویت',
        field('اولویت','priority',object.priority || 'normal','select',[['critical','بحرانی'],['high','بالا'],['normal','معمولی'],['low','پایین']]) +
        field('قدم بعدی','next',object.next,'text',null,true) +
        field('هدف این فصل','goal',object.goal,'textarea',null,true) +
        field('مانع فعلی','blocker',object.blocker,'textarea',null,true) +
        field('ریسک','risk',object.risk,'textarea',null,true));
      html += formSection('تصمیم‌ها',
        field('آخرین تصمیم','decision',object.decision,'textarea',null,true) +
        field('تغییر محدوده / Scope Change','scopeChange',object.scopeChange,'textarea',null,true));
      html += formSection('پیوندها',
        field('تکنولوژی‌ها / استک','stack',object.stack,'text',null,true) +
        field('مخزن / GitHub','repositoryUrl',object.repositoryUrl,'url',null,true) +
        field('دمو / نسخهٔ زنده','demoUrl',object.demoUrl,'url',null,true) +
        field('مستندات پروژه','url',object.url,'url',null,true));
    } else if (isEvent) {
      const teamId = object.teamId || 'work';
      const pills = state.teams.map(team => `<label class="team-pill"><input type="radio" name="teamId" value="${escapeHTML(team.id)}" ${teamId === team.id ? 'checked' : ''} required><span><i class="team-dot ${escapeHTML(team.color)}"></i>${escapeHTML(team.name)}</span></label>`).join('');
      html += formSection('جزئیات رویداد',
        field('عنوان رویداد','title',object.title,'text',null,true,true) +
        field('تاریخ (میلادی)','date',object.date || selectedDay,'date',null,false,true) +
        field('ساعت شروع','time',object.time || eventDraftTime || '09:00','time',null,false,true) +
        field('مدت (دقیقه)','duration',String(object.duration || 60),'number',null,false,true) +
        field('مکان / لینک جلسه','location',object.location,'text',null,true) +
        planField(initialPlanId) +
        field('توضیح','description',object.description,'textarea',null,true));
      html += formSection('تکرار',
        field('تکرار','repeat',object.repeat || 'none','select',[['none','بدون تکرار'],['weekly','هر هفته']],false,false,'رویداد تکرارشونده در تقویم هفتگی تکرار می‌شود.') +
        field('تکرار تا تاریخ (میلادی)','repeatUntil',object.repeatUntil || '','date',null,false,false,'تاریخ پایان تکرار؛ خالی بگذار تا بی‌پایان تکرار شود.'));
      html += formSection('حضور و تنظیمات زمانی',
        `<div class="field full"><span class="field-label" id="teamLabel">تیم / افراد</span><div class="team-pills" role="radiogroup" aria-labelledby="teamLabel">${pills}</div></div>` +
        field('منطقهٔ زمانی (IANA)','timeZone',object.timeZone || Data.normalizeSettings({}).timeZone,'text',null,true,true,'مثال: Asia/Tehran') +
        field('رفتار ساعت تابستانی','dstDisambiguation',object.dstDisambiguation || 'ask','select',[['ask','از من بپرس اگر مبهم بود'],['earlier','وقوع زودتر'],['later','وقوع دیرتر']],true) +
        field('پیوند رویداد','url',object.url,'url',null,true));
    } else if (isTimeBlock) {
      const zone=object.timeZone||Data.normalizeSettings({}).timeZone;
      let startDate=selectedDay||localISO(),startTime='09:00',endDate=selectedDay||localISO(),endTime='10:00';
      try{if(object.startAt){const p=Time.getZonedParts(object.startAt,zone);startDate=[p.year,String(p.month).padStart(2,'0'),String(p.day).padStart(2,'0')].join('-');startTime=String(p.hour).padStart(2,'0')+':'+String(p.minute).padStart(2,'0');}if(object.endAt){const p=Time.getZonedParts(object.endAt,zone);endDate=[p.year,String(p.month).padStart(2,'0'),String(p.day).padStart(2,'0')].join('-');endTime=String(p.hour).padStart(2,'0')+':'+String(p.minute).padStart(2,'0');}}catch{}
      html += formSection('بازهٔ زمانی',
        field('عنوان Time Block','title',object.title,'text',null,true,true) +
        field('تاریخ شروع (میلادی)','date',startDate,'date',null,false,true) +
        field('ساعت شروع','startTime',startTime,'time',null,false,true) +
        field('تاریخ پایان (میلادی)','endDate',endDate,'date',null,false,true) +
        field('ساعت پایان','endTime',endTime,'time',null,false,true) +
        field('دقیقهٔ واقعی','actualMinutes',object.actualMinutesRecorded?String(object.actualMinutes):'','number',null,false,false,'اختیاری؛ تا وقتی پر نشود، این بلوک در گزارش‌ها «بدون زمان واقعی» حساب می‌شود.'));
      html += formSection('ارتباط',
        field('دسته','category',object.category||'work','select',[['work','کار'],['study','مطالعه'],['health','سلامت'],['project','پروژه'],['personal','شخصی'],['other','دیگر']]) +
        field('کار مرتبط','taskId',object.taskId||'','select',[['','بدون کار'],...state.tasks.map(item=>[item.id,item.title])],true) +
        field('پروژهٔ مرتبط','projectId',object.projectId||'','select',[['','بدون پروژه'],...state.projects.map(item=>[item.id,item.name])],true));
      html += formSection('تنظیمات زمانی',
        field('منطقهٔ زمانی (IANA)','timeZone',zone,'text',null,true,true) +
        field('رفتار ساعت تابستانی','dstDisambiguation',object.dstDisambiguation||'ask','select',[['ask','از من بپرس اگر مبهم بود'],['earlier','وقوع زودتر'],['later','وقوع دیرتر']],true));
      html += formSection('یادداشت',
        field('یادداشت','notes',object.notes||'','textarea',null,true));
    } else if (isDomain) {
      const categoryValue = object.category || domainCategoryFor(object) || (template ? domainCategoryFor({id:template.id}) : '') || hub?.id || (id ? '' : selectedHubCategory);
      const registryOptions = (hub ? Data.DOMAIN_REGISTRY.filter(item => domainCategoryFor({id:item.id}) === hub.id) : Data.DOMAIN_REGISTRY).map(item => [item.id,item.name]);
      const taxonomyValue = object.taxonomyId || (Data.DOMAIN_REGISTRY.some(item=>item.id===object.id)?object.id:'');
      html += formSection('شناسنامهٔ حوزه',
        field('نام حوزه','name',object.name,'text',null,true,true, 'نامی که خودت این حوزه را با آن می‌شناسی.','مثلاً مالی شخصی') +
        field('حوزهٔ مرجع', 'taxonomyId', taxonomyValue, 'select', [['','بدون مرجع'],...registryOptions], true, false,
          hub ? `فقط حوزه‌های مرجع همین هاب فهرست شده‌اند.` : 'اختیاری؛ اگر این حوزه معادل یکی از حوزه‌های مرجع است، همان را انتخاب کن.') +
        (hub
          ? `<div class="field" data-field="category"><span class="field-label">دستهٔ هاب</span><div class="field-static"><b>${escapeHTML(hub.title)}</b><small>این حوزه به همین هاب وصل می‌شود و از این‌جا تغییر نمی‌کند.</small></div><input type="hidden" name="category" value="${escapeHTML(hub.id)}"></div>`
          : field('دستهٔ هاب','category',categoryValue,'select',[['','بدون دسته'],...HUB_CATEGORIES.map(item=>[item.id,item.title])],false,false,'دسته‌ای که این حوزه در هاب مرکزی زیر آن دیده می‌شود.')) +
        field('اولویت','priority',object.priority || '','select',[['','بدون اولویت'],['بالا','بالا'],['متوسط','متوسط'],['پایین','پایین']]) +
        field('توضیح کوتاه','desc',object.desc,'text',null,true,false,'یک جملهٔ روشن؛ این حوزه دقیقاً چه چیزی را پوشش می‌دهد؟','مثلاً جریان نقدی، بدهی و بودجهٔ شخصی') +
        field('محدودهٔ کار','scope',object.scope,'text',null,true,false,'مرز کار را مشخص کن تا همه‌چیز داخل این حوزه نریزد.','مثلاً درآمد، هزینه و پس‌انداز') +
        field('وضعیت','status',object.status,'text',null,true,false,'وضعیت واقعی همین امروز؛ عدد و درصد خودکار ساخته نمی‌شود.','مثلاً در حال بازسازی'));
      html += formSection('پیوند و یادداشت',
        field('پیوند مرتبط','url',object.url,'url',null,true) +
        field('یادداشت','notes',object.notes,'textarea',null,true));
    } else if (type === 'subject') {
      html += formSection('درس و ضریب',
        field('نام درس','name',object.name,'text',null,true,true) +
        field('ضریب','coefficient',String(object.coefficient || 1),'number',null,false,true,'ضریب درس در آزمون؛ عدد ۱ یا بیشتر.'));
    } else if (isNote) {
      html += formSection('منبع',
        field('عنوان منبع / یادداشت','title',object.title,'text',null,true,true) +
        field('نوع منبع','resourceType',object.resourceType || 'note','select',[['note','یادداشت'],['article','مقاله'],['paper','مقالهٔ علمی'],['book','کتاب'],['course','دوره'],['document','سند']]) +
        field('سال','year',object.year,'number') +
        field('نویسنده / منبع','authors',object.authors,'text',null,true) +
        field('لینک / DOI','url',object.url,'url',null,true));
      html += formSection('دسته‌بندی',
        field('حوزهٔ زندگی','area',object.area || pickArea(),'select',areaOptions,false,false,hub ? `فقط حوزه‌های هاب «${hub.title}».` : '') +
        planField(initialPlanId) +
        field('برچسب‌ها','tags',object.tags,'text',null,true,false,'با ویرگول جدا کن.'));
      html += formSection('متن',
        field('خلاصه / یادداشت','content',object.content,'textarea',null,true,true));
    } else if (isPlan) {
      html += formSection('ماهیت پلن',
        field('عنوان مسترپلن','title',object.title,'text',null,true,true,'مثلاً «سال ساختن» یا «فاز مهاجرت».') +
        field('چشم‌انداز','vision',object.vision,'textarea',null,true,false,'این فاز از زندگی چه چیزی را باید ثابت کند؟') +
        field('وضعیت','status',object.status || 'active','select',[['active','فعال'],['paused','متوقف'],['done','تمام‌شده'],['archived','بایگانی']]));
      html += formSection('بازهٔ زمانی',
        field('شروع (میلادی)','startDate',object.startDate || '','date') +
        field('پایان (میلادی)','endDate',object.endDate || '','date'));
    } else if (isPlanPhase) {
      html += formSection('فاز پلن',
        field('عنوان فاز','title',object.title,'text',null,true,true,'مثلاً «تثبیت درآمد» یا «آماده‌سازی پرونده».') +
        field('خروجی این فاز','outcome',object.outcome,'textarea',null,true,false,'در پایان این فاز چه چیزی قابل‌مشاهده است؟') +
        field('وضعیت','status',object.status || 'planned','select',[['planned','برنامه‌ریزی‌شده'],['active','در جریان'],['blocked','مسدود'],['done','انجام‌شده']]));
      html += formSection('بازهٔ زمانی',
        field('شروع (میلادی)','startDate',object.startDate || '','date') +
        field('پایان (میلادی)','endDate',object.endDate || '','date'));
    }

    if (id && isEvent) html += `<div class="form-danger-zone"><button type="button" class="btn danger" data-delete-event="${escapeHTML(id)}">حذف رویداد</button></div>`;
    if (id && isTimeBlock) html += `<div class="form-danger-zone"><button type="button" class="btn danger" data-delete-time-block="${escapeHTML(id)}">حذف Time Block</button></div>`;
    if (id && isTask) {
      html += `<div class="form-danger-zone"><button type="button" class="btn danger" data-delete-task="${escapeHTML(id)}">حذف کار</button></div>`;
      html += '<section class="field full task-history-panel"><b>تاریخچهٔ تغییرها</b>' + taskHistoryMarkup(id) + '</section>';
    }
    if (id && isProject) html += `<div class="form-danger-zone"><button type="button" class="btn danger" data-delete-project="${escapeHTML(id)}">حذف پروژه</button></div>`;
    if (id && isNote) html += `<div class="form-danger-zone"><button type="button" class="btn danger" data-delete-note="${escapeHTML(id)}">حذف منبع</button></div>`;
    if (id && isDomain) html += `<div class="form-danger-zone"><button type="button" class="btn danger" data-delete-domain="${escapeHTML(id)}">حذف حوزه</button></div>`;
    if (id && isPlan) html += `<div class="form-danger-zone"><button type="button" class="btn danger" data-delete-plan="${escapeHTML(id)}">حذف مسترپلن</button></div>`;
    if (id && isPlanPhase) html += `<div class="form-danger-zone"><button type="button" class="btn danger" data-plan-delete-phase="1" data-plan="${escapeHTML(planPhasePlanId)}" data-phase="${escapeHTML(id)}">حذف فاز</button></div>`;

    const formFields = $('#formFields');
    formFields.innerHTML = html;
    syncInitialFormState();
    $('#modal').classList.add('open');
    $('#modal').setAttribute('aria-hidden','false');
    document.body.classList.add('modal-open');
    // Defer the default focus until the dialog transition settles, but never steal focus from
    // someone who already started typing in the form: the old timer moved the caret back to
    // the title field mid-keystroke and merged the note into the task title.
    clearTimeout(modalFocusTimer);
    modalFocusTimer = setTimeout(() => {
      if (!formFields.isConnected || !$('#modal').classList.contains('open')) return;
      const active = document.activeElement;
      if (active && active !== document.body && formFields.contains(active)) return;
      formFields.querySelector('input:not([type=radio]), textarea')?.focus();
    }, 40);
  }

  function closeModal() {
    clearTimeout(modalFocusTimer);
    $('#modal').classList.remove('open');
    $('#modal').setAttribute('aria-hidden','true');
    document.body.classList.remove('modal-open');
    if (modalReturnFocus?.isConnected) modalReturnFocus.focus();
    modalReturnFocus = null;
  }

  // Native confirm() blocks the page, ignores the app's theme, and cannot be read by
  // a screen reader in the same way as an in-page dialog. This keeps one promise-based
  // confirmation surface for every destructive action.
  let confirmResolve = null;
  let confirmReturnFocus = null;
  function askConfirm({title = 'تأیید', message = '', confirmLabel = 'تأیید', cancelLabel = 'انصراف', danger = true} = {}) {
    const overlay = $('#confirmDialog');
    if (!overlay) return Promise.resolve(false);
    if (confirmResolve) { const pending = confirmResolve; confirmResolve = null; pending(false); }
    confirmReturnFocus = document.activeElement;
    $('#confirmTitle').textContent = title;
    $('#confirmMessage').textContent = message;
    const accept = $('#confirmAccept');
    accept.textContent = confirmLabel;
    accept.className = `btn ${danger ? 'danger' : 'primary'}`;
    $('#confirmCancel').textContent = cancelLabel;
    overlay.classList.add('open');
    overlay.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    accept.focus();
    return new Promise(resolve => { confirmResolve = resolve; });
  }
  function settleConfirm(result) {
    const overlay = $('#confirmDialog');
    if (!overlay || !confirmResolve) return;
    overlay.classList.remove('open');
    overlay.setAttribute('aria-hidden', 'true');
    if (!$('#modal')?.classList.contains('open')) document.body.classList.remove('modal-open');
    const resolve = confirmResolve;
    confirmResolve = null;
    if (confirmReturnFocus?.isConnected) confirmReturnFocus.focus();
    confirmReturnFocus = null;
    resolve(result);
  }

  function saveForm(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    const now = new Date().toISOString();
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
    if (formType === 'event') {
      if (!form.querySelector('input[name="teamId"]:checked')) { toast('تیم رویداد را انتخاب کن.', 'error'); return; }
      if (!Core.fromISO(data.date)) { toast('تاریخ رویداد معتبر نیست.', 'error'); return; }
      if (!/^\d{2}:\d{2}$/.test(String(data.time || ''))) { toast('ساعت شروع را کامل وارد کن.', 'error'); return; }
      const duration = Number(data.duration);
      if (!Number.isFinite(duration) || duration < 15 || duration > 720 || duration % 15 !== 0) {
        toast('مدت رویداد باید مضربی از ۱۵ دقیقه، بین ۱۵ تا ۷۲۰ باشد.', 'error'); return;
      }
      data.duration = duration;
    }
    if (formType === 'event') {
      data.repeat = data.repeat === 'weekly' ? 'weekly' : 'none';
      if (data.repeat === 'weekly' && data.repeatUntil && data.repeatUntil < data.date) {
        toast('تاریخ پایان تکرار نمی‌تواند قبل از شروع رویداد باشد.', 'error'); return;
      }
      if (data.repeat !== 'weekly') data.repeatUntil = '';
      const zone = String(data.timeZone || Data.normalizeSettings({}).timeZone).trim();
      if (!window.K18Time?.validTimeZone?.(zone)) { toast('منطقه زمانی معتبر نیست؛ از شناسه IANA مانند Asia/Tehran استفاده کن.', 'error'); return; }
      const wall = window.K18Time.resolveZonedDateTime(data.date, data.time, zone);
      if (wall.status === 'nonexistent') { toast('این ساعت به‌دلیل تغییر ساعت فصلی در منطقه زمانی انتخاب‌شده وجود ندارد؛ ساعت دیگری انتخاب کن.', 'error'); return; }
      if (wall.status === 'ambiguous' && !['earlier','later'].includes(data.dstDisambiguation)) { toast('این ساعت دو بار رخ می‌دهد؛ زمان اول یا دوم را در گزینه مربوط انتخاب کن.', 'error'); return; }
      data.timeZone = zone;
      data.dstDisambiguation = ['earlier','later'].includes(data.dstDisambiguation) ? data.dstDisambiguation : 'ask';
    }

    if (formType === 'timeBlock') {
      const zone=String(data.timeZone||Data.normalizeSettings({}).timeZone).trim();
      if(!Time.validTimeZone(zone)){toast('منطقه زمانی معتبر نیست.','error');return;}
      if(!Core.fromISO(data.date)||!Core.fromISO(data.endDate)){toast('تاریخ شروع و پایان معتبر نیست.','error');return;}
      const policy=['earlier','later'].includes(data.dstDisambiguation)?data.dstDisambiguation:'ask';
      const resolve=(date,time,label)=>{const wall=Time.resolveZonedDateTime(date,time,zone);if(wall.status==='nonexistent')throw new Error('ساعت '+label+' به‌دلیل تغییر ساعت فصلی وجود ندارد.');if(wall.status==='ambiguous'&&policy==='ask')throw new Error('ساعت '+label+' مبهم است؛ زمان اول یا دوم را انتخاب کن.');if(!wall.instants.length)throw new Error('زمان '+label+' قابل تبدیل نیست.');return wall.instants[policy==='later'?wall.instants.length-1:0];};
      let startAt,endAt;try{startAt=resolve(data.date,data.startTime,'شروع');endAt=resolve(data.endDate,data.endTime,'پایان');}catch(error){toast(error.message,'error');return;}
      const actualRaw=String(data.actualMinutes??'').trim();
      const actualMinutesRecorded=actualRaw!=='';
      const actualMinutes=actualMinutesRecorded?Number(actualRaw):null;
      if(actualMinutesRecorded&&(!Number.isInteger(actualMinutes)||actualMinutes<0||actualMinutes>1440)){toast('دقیقه واقعی باید عدد صحیح بین صفر تا ۱۴۴۰ باشد.','error');return;}
      if(data.taskId&&!state.tasks.some(item=>item.id===data.taskId)){toast('کار مرتبط دیگر وجود ندارد.','error');return;}
      if(data.projectId&&!state.projects.some(item=>item.id===data.projectId)){toast('پروژه مرتبط دیگر وجود ندارد.','error');return;}
      const existing=editId?state.timeBlocks.find(item=>item.id===editId):null;
      if(editId&&!existing){toast('Time Block موردنظر پیدا نشد.','error');return;}
      let normalized;try{normalized=Time.normalizeTimeBlock({id:existing?.id||makeId('time-block'),title:data.title,startAt,endAt,timeZone:zone,category:data.category,taskId:data.taskId,projectId:data.projectId,actualMinutesRecorded,actualMinutes,notes:data.notes,createdAt:existing?.createdAt||now,updatedAt:now});}catch(error){toast(error.message,'error');return;}
      if(existing)Object.assign(existing,normalized);else state.timeBlocks.unshift(normalized);
    }

    if (formType === 'task') {
      const existing = editId ? state.tasks.find(task => task.id === editId) : null;
      if (editId && !existing) { toast('این کار دیگر وجود ندارد؛ فهرست را تازه کن.', 'error'); return; }
      const lane = data.status === 'done' ? 'done' : data.lane;
      const recurrence = ['none','daily','weekly','monthly'].includes(data.repeat) ? data.repeat : 'none';
      if (recurrence !== 'none' && !Core.fromISO(data.due)) { toast('برای کار تکرارشونده باید موعد شروع مشخص باشد.', 'error'); return; }
      if (data.repeatUntil && (recurrence === 'none' || !Core.fromISO(data.repeatUntil) || data.repeatUntil < data.due)) {
        toast('تاریخ پایان تکرار باید برابر یا بعد از موعد شروع باشد.', 'error'); return;
      }
      if (data.area && !state.domains.some(item => item.id === data.area)) { toast('حوزهٔ انتخاب‌شده دیگر وجود ندارد.', 'error'); return; }
      if (data.projectId && !state.projects.some(item => item.id === data.projectId)) { toast('پروژهٔ انتخاب‌شده دیگر وجود ندارد.', 'error'); return; }
      if (data.phaseId && !state.projects.some(project=>project.id===data.projectId&&(project.phases||[]).some(phase=>phase.id===data.phaseId))) { toast('فاز انتخاب‌شده به پروژهٔ مرتبط تعلق ندارد.', 'error'); return; }
      if (data.status !== 'done') {
        // V6.1.6: lanes are not quotas. Keep the guard only to reject an unknown
        // lane, never to refuse a task because NOW or NEXT already has work.
        const laneCheck = Execution.canMoveToLane(state.tasks, lane, editId || '');
        if (!laneCheck.allowed) { toast(laneCheck.reason, 'error'); return; }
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
          return;
        }
      } else {
        state.tasks.unshift(normalized);
        recordTaskHistory('created', normalized, {lane:{from:'',to:normalized.lane},status:{from:'',to:normalized.status}});
        if (normalized.done) recordTaskHistory('completed', normalized, {status:{from:'todo',to:'done'}});
      }
    } else if (formType === 'project') {
      const existing = editId ? state.projects.find(project => project.id === editId) : null;
      const normalized = window.K18ProjectEngine.normalizeProject({
        ...(existing || {}), ...data, id:existing?.id || makeId('project'),
        phases:existing?.phases || [], updatedAt:now
      });
      const validation = window.K18ProjectEngine.validateProject(normalized);
      if (!validation.valid) { toast(validation.errors.join('؛ '), 'error'); return; }
      if (existing) Object.assign(existing, normalized);
      else state.projects.unshift(normalized);
    } else if (formType === 'event') {
      const existing = editId ? state.events.find(item => item.id === editId) : null;
      if (existing) Object.assign(existing, data, {updatedAt:now});
      else state.events.push({id:makeId('event'), ...data, createdAt:now});
    } else if (formType === 'domain') {
      const existing = editId ? state.domains.find(item => item.id === editId) : null;
      if (data.taxonomyId && !Data.DOMAIN_REGISTRY.some(item=>item.id===data.taxonomyId)) { toast('شناسه حوزه مادر معتبر نیست.', 'error'); return; }
      data.taxonomyId = data.taxonomyId || '';
      data.category = String(data.category || '').trim();
      if (data.category && !HUB_CATEGORIES.some(category => category.id === data.category)) { toast('دستهٔ هاب معتبر نیست.', 'error'); return; }
      for (const key of ['name','desc','scope','status','notes']) data[key] = String(data[key] || '').trim();
      if (!data.name) { toast('نام حوزه را کامل بنویس.', 'error'); return; }
      const duplicateName = state.domains.find(item => item.id !== existing?.id
        && domainCategoryFor(item) === data.category
        && item.name.trim().toLocaleLowerCase('fa') === data.name.toLocaleLowerCase('fa'));
      if (duplicateName) { toast('در همین هاب حوزه‌ای با همین نام هست؛ همان رکورد را ویرایش کن.', 'error'); return; }
      if (existing) {
        const duplicate=data.taxonomyId && state.domains.find(item=>item.id!==existing.id&&(item.taxonomyId===data.taxonomyId||item.id===data.taxonomyId));
        if(duplicate){toast('این حوزه مادر قبلاً ثبت شده است؛ همان رکورد را ویرایش کن.','error');return;}
        const oldIdentity=existing.taxonomyId||existing.id,nextIdentity=data.taxonomyId||existing.id;
        const oldKeys=new Set([existing.id,existing.taxonomyId].filter(Boolean));
        const hasHistory=state.reviews.some(item=>oldKeys.has(item.domainId))||state.domainEntries.some(item=>oldKeys.has(item.domainId));
        if(oldIdentity!==nextIdentity&&hasHistory){toast('شناسهٔ حوزه به سابقهٔ داده و مرور متصل است و قابل تغییر نیست.','error');return;}
        Object.assign(existing,data,{updatedAt:now});
      } else { const duplicate=data.taxonomyId && state.domains.find(item=>item.taxonomyId===data.taxonomyId || item.id===data.taxonomyId); if(duplicate){toast('این حوزه مادر قبلاً ثبت شده است؛ همان رکورد را ویرایش کن.','error');return;} const created={id:makeId('domain'),...data,createdAt:now}; state.domains.unshift(created); selectedDomain=created.id; }
    } else if (formType === 'subject') {
      const exam=state.exam||(state.exam={target:'',track:'',date:'',rank:'',notes:'',subjects:[],studyLogs:[]});
      exam.subjects=Array.isArray(exam.subjects)?exam.subjects:[];
      const name=String(data.name||'').trim();
      const coefficient=Math.round(Number(data.coefficient));
      if(!Number.isFinite(coefficient)||coefficient<1||coefficient>100){toast('ضریب درس باید عددی بین ۱ تا ۱۰۰ باشد.','error');return;}
      const existing=editId?exam.subjects.find(item=>item.id===editId):null;
      if(editId&&!existing){toast('این درس دیگر وجود ندارد؛ صفحه را تازه کن.','error');return;}
      const duplicate=exam.subjects.find(item=>item!==existing&&item.name.trim()===name);
      if(duplicate){toast('درسی با همین نام ثبت شده است؛ همان را ویرایش کن.','error');return;}
      if(existing)Object.assign(existing,{name,coefficient});
      else exam.subjects.push({id:makeId('subject'),name,coefficient});
    } else if (formType === 'note') {
      const existing = editId ? state.notes.find(item => item.id === editId) : null;
      if (existing) Object.assign(existing, data, {updatedAt:now, updatedLabel:jalaliDate(new Date())});
      else state.notes.unshift({id:makeId('note'), ...data, createdAt:now, createdLabel:jalaliDate(new Date()), updatedLabel:jalaliDate(new Date())});
    } else if (formType === 'plan') {
      const existing = editId ? planById(editId) : null;
      if (editId && !existing) { toast('این پلن دیگر وجود ندارد.', 'error'); return; }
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
      if (!validation.valid) { toast(validation.errors.join('؛ '), 'error'); return; }
      if (existing) Object.assign(existing, validation.plan);
      else state.plans.unshift(validation.plan);
    } else if (formType === 'planPhase') {
      const plan = planById(planPhasePlanId);
      if (!plan) { toast('پلن این فاز پیدا نشد.', 'error'); return; }
      plan.phases = Array.isArray(plan.phases) ? plan.phases : [];
      const existing = editId ? plan.phases.find(phase => phase.id === editId) : null;
      if (editId && !existing) { toast('این فاز دیگر وجود ندارد.', 'error'); return; }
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
      if (!validation.valid) { toast(validation.errors.join('؛ '), 'error'); return; }
      Object.assign(plan, validation.plan);
    }
    persist();
    closeModal();
    render();
    toast('ذخیره شد');
  }

  function recordDeletionTombstone(collection, record) {
    const allowed = new Set(['tasks','projects','events','timeBlocks','notes','domains','plans','planPhases']);
    if (!allowed.has(collection) || !record?.id) return false;
    try {
      const raw = localStorage.getItem('k18os.deleted-records.v1');
      const entries = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(entries)) throw new Error('Deletion tombstone store is malformed');
      const id = collection + ':' + String(record.id);
      const tombstone = {id,collection,recordId:String(record.id),deletedAt:new Date().toISOString()};
      const next = entries.filter(item => item?.id !== id);
      next.push(tombstone);
      if (next.length > 10000) throw new Error('Deletion tombstone safety limit reached');
      localStorage.setItem('k18os.deleted-records.v1',JSON.stringify(next));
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
        task.updatedAt = new Date().toISOString();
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
          record.updatedAt = new Date().toISOString();
        }
      }
    }
    if (type === 'domain') {
      for (const task of state.tasks.filter(item => item.area === id)) {
        const before = task.area;
        task.area = '';
        task.updatedAt = new Date().toISOString();
        recordTaskHistory('updated',task,{area:{from:before,to:''}});
      }
      selectedDomain = state.domains.find(domain => domain.id !== id && (!selectedHubCategory || domainCategoryFor(domain) === selectedHubCategory))?.id || '';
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
      createdAt:new Date().toISOString()
    };
    if (![review.wins,review.blocks,review.stop,review.next].some(Boolean)) { toast('برای ذخیره مرور، حداقل یک بخش را تکمیل کن.', 'error'); return; }
    state.reviews.unshift(review);
    reviewDraftDirty = false;
    persist(); renderReviews(); renderHome();
    // Clearing after the render leaves a blank form for the next review; the guard
    // stops later renders from refilling it with the review just saved.
    ['reviewWins','reviewBlocks','reviewStop','reviewNext'].forEach(id => { const field = $('#'+id); if (field) field.value = ''; });
    reviewDraftDirty = true;
    toast('مرور ذخیره شد');
  }

  function openReview(id) {
    const review = state.reviews.find(item => item.id === id && !item.domainId);
    if (!review) return;
    reviewDraftDirty = false;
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

  function timeAtPointer(dayColumn, clientY) {
    const rect = dayColumn.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(0.999, (clientY - rect.top) / rect.height));
    const rawMinutes = WEEK_START_HOUR * 60 + ratio * WEEK_HOURS * 60;
    const snapped = Math.max(WEEK_START_HOUR * 60, Math.min(WEEK_END_HOUR * 60 - 15, Math.round(rawMinutes / 15) * 15));
    return Core.formatTime(snapped);
  }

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
    document.querySelector(`#calGrid [data-day="${target}"]`)?.focus();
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
    item.updatedAt = new Date().toISOString();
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
    const term = query.trim().toLocaleLowerCase('fa');
    if (!term) { $('#searchResults').innerHTML = empty('عبارت جست‌وجو را وارد کن'); return; }
    const results = [];
    state.tasks.forEach(item => { if (`${item.title} ${item.description || ''}`.toLocaleLowerCase('fa').includes(term)) results.push({type:'task',id:item.id,title:item.title,meta:'کار'}); });
    state.projects.forEach(item => { if (`${item.name} ${item.desc || ''} ${item.stack || ''}`.toLocaleLowerCase('fa').includes(term)) results.push({type:'project',id:item.id,title:item.name,meta:'پروژه'}); });
    state.events.forEach(item => { if (`${item.title} ${item.description || ''}`.toLocaleLowerCase('fa').includes(term)) results.push({type:'event',id:item.id,title:item.title,meta:`رویداد · ${jalaliDate(Core.fromISO(item.date) || new Date())}`}); });
    state.notes.forEach(item => { if (`${item.title} ${item.content || ''} ${item.tags || ''}`.toLocaleLowerCase('fa').includes(term)) results.push({type:'note',id:item.id,title:item.title,meta:'یادداشت'}); });
    (state.exam?.subjects||[]).forEach(item => { if (item.name.toLocaleLowerCase('fa').includes(term)) results.push({type:'exam',id:item.id,title:item.name,meta:'درس کنکور ارشد'}); });
    state.domains.forEach(item => { if (`${item.name} ${item.desc || ''} ${item.notes || ''}`.toLocaleLowerCase('fa').includes(term)) results.push({type:'domain',id:item.id,title:item.name,meta:'حوزه زندگی'}); });
    (Array.isArray(state.plans) ? state.plans : []).forEach(item => { if (`${item.title} ${item.vision || ''}`.toLocaleLowerCase('fa').includes(term)) results.push({type:'plan',id:item.id,title:item.title,meta:'مسترپلن'}); });
    $('#searchResults').innerHTML = results.length ? results.slice(0,30).map(item => `<button type="button" class="search-result" data-search-type="${item.type}" data-search-id="${escapeHTML(item.id)}"><span><b>${escapeHTML(item.title)}</b><small>${escapeHTML(item.meta)}</small></span><i aria-hidden="true">›</i></button>`).join('') : empty('نتیجه‌ای پیدا نشد');
  }

  function openSearchResult(type, id) {
    closeSearch();
    if (type === 'domain') { selectedDomain = id; navigate('domains'); return; }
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
      const quarantined = localStorage.getItem(RECOVERY_KEY);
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
    const payload = {app:'K18OS_RECOVERY',version:1,exportedAt:new Date().toISOString(),snapshots};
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
    try { available = available || Boolean(localStorage.getItem(RECOVERY_KEY)); } catch {}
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
        const tombstones = importedLocalData && typeof importedLocalData['k18os.deleted-records.v1'] === 'string'
          ? JSON.parse(importedLocalData['k18os.deleted-records.v1']) : [];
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
            if (Object.prototype.hasOwnProperty.call(importedLocalData, key)) localStorage.setItem(key, importedLocalData[key]);
            else localStorage.removeItem(key);
          } catch (storageError) { console.warn('K18OS: imported local preference could not be restored.', storageError); }
        }
        window.K18SettingsUI?.reloadFromStorage?.();
        window.K18NotificationsUI?.reloadFromStorage?.();
        if (cloudReady) queueCloudSync();
      } else {
        try { localStorage.removeItem('k18os.deleted-records.v1'); } catch (storageError) { console.warn('K18OS: stale deletion tombstones could not be cleared after backup restore.', storageError); }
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
      localStore.clear();
      LEGACY_KEYS.forEach(key => localStorage.removeItem(key));
      CLOUD_LOCAL_KEYS.forEach(key => localStorage.removeItem(key));
      window.K18SettingsUI?.reloadFromStorage?.();
      window.K18NotificationsUI?.reloadFromStorage?.();
    } catch (error) { console.warn(error); }
    state = safeClone(defaultState);
    visibleTeams = new Set(state.teams.map(team => team.id));
    persist(); navigate('home'); toast('فضای کاری بازنشانی شد');
  }

  function bind() {
    $$('[data-view]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.view)));
    $$('[data-go]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.go)));
    $$('[data-hub-nav]').forEach(button => button.addEventListener('click', () => {
      navigate('domains', { hubCategory: button.dataset.hubNav });
    }));

    ['newTask','newTask2','quickBtn'].forEach(id => { const element = $('#'+id); if (element) element.addEventListener('click', () => openModal('task')); });
    $('#newProject').addEventListener('click', () => openModal('project'));
    $('#newPlan')?.addEventListener('click', () => openModal('plan'));
    $('#newDomain')?.addEventListener('click', () => openModal('domain', null, null, { hubCategory: selectedHubCategory || undefined }));
    $('#hubNewProject')?.addEventListener('click', () => openHubScopedForm('project'));
    $('#hubNewTask')?.addEventListener('click', () => openHubScopedForm('task'));
    $('#domainContext')?.addEventListener('click', event => { const button=event.target.closest('[data-domain-template]'); if(!button)return; const id=button.dataset.domainTemplate; const existing=state.domains.find(item=>item.taxonomyId===id||item.id===id); if(existing){selectedDomain=existing.id;selectedHubCategory='';renderDomains();return;} const template=Data.DOMAIN_REGISTRY.find(item=>item.id===id); if(template)openModal('domain',null,template); });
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

    $('#taskFilters').addEventListener('click', event => {
      const button = event.target.closest('[data-filter]'); if (!button) return;
      taskFilter = button.dataset.filter;
      taskDateFilter = '';
      $$('#taskFilters .filter').forEach(item => item.classList.toggle('active', item === button));
      if ($('#taskDateFilter')) $('#taskDateFilter').value = '';
      renderTasks();
    });
    $('#taskSearch').addEventListener('input', event => { taskSearch = event.target.value; renderTasks(); });
    $('#taskStatusFilter').addEventListener('change', event => { taskStatusFilter = event.target.value; renderTasks(); });
    $('#taskAreaFilter').addEventListener('change', event => { taskAreaFilter = event.target.value; renderTasks(); });
    $('#taskSort').addEventListener('change', event => { taskSort = event.target.value; renderTasks(); });
    $('#taskDueFilter').addEventListener('change', event => { taskDueFilter = event.target.value; taskDateFilter = ''; if ($('#taskDateFilter')) $('#taskDateFilter').value = ''; renderTasks(); });
    $('#taskDateMode').addEventListener('change', event => { taskDateMode = event.target.value; renderTasks(); });
    $('#taskDateFilter').addEventListener('change', event => { taskDateFilter = event.target.value; taskDueFilter = 'all'; $('#taskDueFilter').value='all'; renderTasks(); });
    $('#homeRangeControls').addEventListener('click', event => {
      const button = event.target.closest('[data-home-range]');
      if (!button) return;
      homeRangeDays = [7,30,90].includes(Number(button.dataset.homeRange)) ? Number(button.dataset.homeRange) : 30;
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
    document.addEventListener('submit', event => {
      const phaseForm = event.target.closest('[data-add-project-phase]');
      const deliverableForm = event.target.closest('[data-add-project-deliverable]');
      const criteriaForm = event.target.closest('[data-set-deliverable-criteria]');
      if (!phaseForm && !deliverableForm && !criteriaForm) return;
      event.preventDefault();
      const form = phaseForm || deliverableForm || criteriaForm;
      const project = state.projects.find(item => item.id === form.dataset.projectId);
      if (!project) { toast('پروژه پیدا نشد.', 'error'); return; }
      try {
        const values = Object.fromEntries(new FormData(event.target).entries());
        const next = phaseForm
          ? window.K18ProjectEngine.addPhase(project,{id:makeId('phase'),...values})
          : deliverableForm
            ? window.K18ProjectEngine.addDeliverable(project,deliverableForm.dataset.phaseId,{id:makeId('deliverable'),...values})
            : window.K18ProjectEngine.setDeliverableAcceptanceCriteria(project,criteriaForm.dataset.phaseId,criteriaForm.dataset.deliverableId,values.acceptanceCriteria);
        Object.assign(project,next,{updatedAt:new Date().toISOString()});
        persist(); renderProjects(); renderHome(); toast(phaseForm?'فاز اضافه شد.':deliverableForm?'خروجی با معیار پذیرش اضافه شد.':'معیار پذیرش ثبت شد.');
      } catch(error) { toast(error.message || 'ثبت مورد انجام نشد.','error'); }
    });
    document.addEventListener('change', event => {
      const target = event.target;
      const projectId = target.dataset.projectId;
      const project = projectId ? state.projects.find(item=>item.id===projectId) : null;
      if (!project) return;
      try {
        let next = null;
        if (target.matches('[data-project-phase-status]')) next = window.K18ProjectEngine.setPhaseStatus(project,target.dataset.phaseId,target.value);
        else if (target.matches('[data-project-deliverable]')) next = window.K18ProjectEngine.setDeliverableStatus(project,target.dataset.phaseId,target.dataset.deliverableId,target.checked?'done':'todo');
        else if (target.matches('[data-project-phase-deps]')) next = window.K18ProjectEngine.setDependencies(project,target.dataset.phaseId,[...target.selectedOptions].map(option=>option.value));
        else return;
        Object.assign(project,next,{updatedAt:new Date().toISOString()});
        persist(); renderProjects(); renderHome(); toast('ساختار پروژه به‌روزرسانی شد.');
      } catch(error) { toast(error.message || 'تغییر انجام نشد.','error'); renderProjects(); }
    });
    $('#projectFilters').addEventListener('click', event => {
      const button = event.target.closest('[data-pfilter]'); if (!button) return;
      projectFilter = button.dataset.pfilter;
      $$('#projectFilters .filter').forEach(item => item.classList.toggle('active', item === button));
      renderProjects();
    });

    $('#showWeekView').addEventListener('click', () => setCalendarMode('week'));
    $('#showMonthView').addEventListener('click', () => setCalendarMode('month'));
    $('#prevWeek').addEventListener('click', () => { weekAnchor = Core.addDays(weekAnchor,-7); renderWeekCalendar(); });
    $('#nextWeek').addEventListener('click', () => { weekAnchor = Core.addDays(weekAnchor,7); renderWeekCalendar(); });
    $('#weekToday').addEventListener('click', () => { weekAnchor = new Date(); renderWeekCalendar(); });
    $('#prevMonth').addEventListener('click', () => { calDate = Core.addDays(Core.jalaliMonthDays(calDate).first,-1); renderMonthCalendar(); });
    $('#nextMonth').addEventListener('click', () => { calDate = Core.addDays(Core.jalaliMonthDays(calDate).first,40); renderMonthCalendar(); });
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
      $('#'+id)?.addEventListener('input', () => { reviewDraftDirty = true; });
    });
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

    document.body.addEventListener('click', async event => {
      const homeDrill = event.target.closest('[data-home-drill]');
      if (homeDrill) { openHomeDrill(homeDrill.dataset.homeDrill,homeDrill.dataset.value || ''); return; }
      const hubCategoryButton = event.target.closest('[data-hub-category]');
      if (hubCategoryButton) {
        navigate('domains', { hubCategory: hubCategoryButton.dataset.hubCategory });
        return;
      }
      const allDomainsButton = event.target.closest('[data-domain-all], [data-hub-all-domains]');
      if (allDomainsButton) {
        selectedHubCategory = '';
        selectedDomain = state.domains[0]?.id || '';
        navigate('domains');
        return;
      }
      const heatLegend = event.target.closest('[data-heat-legend]');
      if (heatLegend) { toast('این نمودار یک طیف تک‌رنگ دارد؛ برای حفظ معنای شدت، سری رنگی قابل‌حذف نیست.', 'info'); return; }
      const matrixLegend = event.target.closest('[data-matrix-legend]');
      if (matrixLegend) { toast('ماتریس یک سری فعالیت تک‌رنگ دارد و برای حفظ مقیاس شدت مخفی نمی‌شود.', 'info'); return; }
      const moveButton = event.target.closest('[data-task-move]');
      if (moveButton) {
        const direction = moveButton.dataset.taskMove === 'up' ? 'up' : 'down';
        const taskId = moveButton.dataset.taskId || '';
        if (Execution.reorderWithinLane(state.tasks, taskId, direction)) {
          persist(false);
          render();
          const restored = document.querySelector(`[data-task-move="${direction}"][data-task-id="${CSS.escape(taskId)}"]`);
          restored?.focus({ preventScroll: true });
        }
        return;
      }
      const treemapLegend = event.target.closest('[data-treemap-legend]');
      if (treemapLegend) {
        const key = treemapLegend.dataset.treemapLegend;
        const area = key === '__none__' ? '' : key;
        const hidden = treemapHiddenAreas.has(area);
        const visibleCount = treemapVisibleItems().length;
        if (!hidden && visibleCount <= 1) { toast('حداقل یک حوزه باید در نقشه باقی بماند.', 'info'); return; }
        if (hidden) treemapHiddenAreas.delete(area); else treemapHiddenAreas.add(area);
        treemapActiveCell = -1;
        renderTreemapLegend();
        renderProjectTreemap();
        return;
      }
      const sankeyLegend = event.target.closest('[data-sankey-legend]');
      if (sankeyLegend) {
        const id = sankeyLegend.dataset.sankeyLegend;
        const visible = sankeyFullModel?.series.filter(series => !sankeyHiddenDomains.has(series.id)).length || 0;
        const isVisible = !sankeyHiddenDomains.has(id);
        if (isVisible && visible <= 1) { toast('حداقل یک حوزه باید در نمودار باقی بماند.', 'info'); return; }
        if (isVisible) sankeyHiddenDomains.add(id); else sankeyHiddenDomains.delete(id);
        sankeyActiveLink = -1;
        renderSankeyLegend(); renderSankeyChart();
        return;
      }
      const removeSubject=event.target.closest('[data-remove-subject]');
      if(removeSubject){state.exam.subjects=(state.exam.subjects||[]).filter(s=>s.id!==removeSubject.dataset.removeSubject);persist();renderExam();return;}
      const editSubject=event.target.closest('[data-edit-subject]');
      if(editSubject){openModal('subject',editSubject.dataset.editSubject);return;}
      const complete = event.target.closest('[data-complete]');
      if (complete) {
        const task = state.tasks.find(item => item.id === complete.dataset.complete);
        if (!task) return;
        if (task.done) {
          const before = safeClone(task);
          task.done = false;
          task.lane = task.previousLane || 'inbox';
          task.status = task.previousStatus || 'todo';
          task.completedAt = null;
          delete task.previousLane;
          delete task.previousStatus;
          task.updatedAt = new Date().toISOString();
          recordTaskHistory('reopened',task,Execution.diffTask(before,task));
        } else {
          const before = safeClone(task);
          task.previousLane = task.lane;
          task.previousStatus = task.status || 'todo';
          task.done = true;
          task.status = 'done';
          task.lane = 'done';
          task.completedAt = localISO();
          task.updatedAt = new Date().toISOString();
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
                createdAt:new Date().toISOString(),
                updatedAt:new Date().toISOString(),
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
        persist(); render(); return;
      }
      const planNewTask = event.target.closest('[data-plan-new-task]');
      if (planNewTask) { openModal('task', null, null, { planId: planNewTask.dataset.plan }); return; }
      const planNewProject = event.target.closest('[data-plan-new-project]');
      if (planNewProject) { openModal('project', null, null, { planId: planNewProject.dataset.plan }); return; }
      const planEdit = event.target.closest('[data-plan-edit]');
      if (planEdit) { openModal('plan', planEdit.dataset.plan); return; }
      const planAddPhase = event.target.closest('[data-plan-add-phase]');
      if (planAddPhase) { openModal('planPhase', null, null, { planId: planAddPhase.dataset.plan }); return; }
      const planEditPhase = event.target.closest('[data-plan-edit-phase]');
      if (planEditPhase) { openModal('planPhase', planEditPhase.dataset.phase, null, { planId: planEditPhase.dataset.plan }); return; }
      const planMovePhase = event.target.closest('[data-plan-phase-move]');
      if (planMovePhase) {
        const plan = planById(planMovePhase.dataset.plan);
        if (!plan) return;
        try {
          Object.assign(plan, PlanEngine.movePhase(plan, planMovePhase.dataset.phase, planMovePhase.dataset.planPhaseMove));
          persist(); render();
        } catch (error) { toast(error.message || 'جابه‌جایی فاز انجام نشد.', 'error'); }
        return;
      }
      const planPhaseStatus = event.target.closest('[data-plan-phase-status]');
      if (planPhaseStatus) {
        const plan = planById(planPhaseStatus.dataset.plan);
        if (!plan) return;
        try {
          Object.assign(plan, PlanEngine.setPhaseStatus(plan, planPhaseStatus.dataset.phase, planPhaseStatus.dataset.planPhaseStatus));
          persist(); render();
        } catch (error) { toast(error.message || 'تغییر وضعیت فاز انجام نشد.', 'error'); }
        return;
      }
      const planDeletePhase = event.target.closest('[data-plan-delete-phase]');
      if (planDeletePhase) {
        const plan = planById(planDeletePhase.dataset.plan);
        const phaseId = planDeletePhase.dataset.phase;
        const phase = plan ? (plan.phases || []).find(item => item.id === phaseId) : null;
        if (!plan || !phase) return;
        const accepted = await askConfirm({
          title: 'حذف فاز',
          message: `فاز «${phase.title}» حذف شود؟ کارها و پروژه‌های زیر آن حذف نمی‌شوند و فقط برچسب فازشان پاک می‌شود.`,
          confirmLabel: 'حذف فاز'
        });
        if (!accepted) return;
        // A phase lives inside the plan row, so its deletion needs its own
        // tombstone; otherwise the other device's older plan snapshot would
        // resurrect the phase on the next merge.
        if (!recordDeletionTombstone('planPhases', { id: plan.id + ':' + phaseId })) return;
        for (const collection of ['tasks','projects','events','notes','timeBlocks','domains']) {
          for (const record of state[collection] || []) {
            if (record.planId === plan.id && record.planPhaseId === phaseId) record.planPhaseId = '';
          }
        }
        plan.phases = (plan.phases || []).filter(item => item.id !== phaseId).map((item, index) => ({ ...item, order: index }));
        plan.updatedAt = new Date().toISOString();
        persist(); render();
        if ($('#modal').classList.contains('open')) closeModal();
        return;
      }
      const planCardDelete = event.target.closest('[data-plan-delete]');
      if (planCardDelete) { deleteItem('plan', planCardDelete.dataset.plan); return; }
      const planDelete = event.target.closest('[data-delete-plan]');
      if (planDelete) { deleteItem('plan', planDelete.dataset.plan); return; }
      const editTask = event.target.closest('[data-edit-task]');
      if (editTask) { openModal('task',editTask.dataset.editTask); return; }      const deleteTask = event.target.closest('[data-delete-task]');
      if (deleteTask) { deleteItem('task',deleteTask.dataset.deleteTask); return; }
      const editProject = event.target.closest('[data-edit-project]');
      if (editProject) { openModal('project',editProject.dataset.editProject); return; }
      const deleteProject = event.target.closest('[data-delete-project]');
      if (deleteProject) { deleteItem('project',deleteProject.dataset.deleteProject); return; }
      const editEvent = event.target.closest('[data-edit-event]');
      if (editEvent) { openModal('event',editEvent.dataset.editEvent); return; }
      const deleteEvent = event.target.closest('[data-delete-event]');
      if (deleteEvent) { deleteItem('event',deleteEvent.dataset.deleteEvent); return; }
      const editTimeBlock = event.target.closest('[data-edit-time-block]');
      if (editTimeBlock) { openModal('timeBlock',editTimeBlock.dataset.editTimeBlock); return; }
      const deleteTimeBlock = event.target.closest('[data-delete-time-block]');
      if (deleteTimeBlock) { deleteItem('timeBlock',deleteTimeBlock.dataset.deleteTimeBlock); return; }
      const editNote = event.target.closest('[data-edit-note]');
      if (editNote) { openModal('note',editNote.dataset.editNote); return; }
      const deleteNote = event.target.closest('[data-delete-note]');
      if (deleteNote) { deleteItem('note',deleteNote.dataset.deleteNote); return; }
      const deleteDomain = event.target.closest('[data-delete-domain]');
      if (deleteDomain) { deleteItem('domain',deleteDomain.dataset.deleteDomain); return; }
      const editDomain = event.target.closest('[data-edit-domain]');
      if (editDomain) { openModal('domain',editDomain.dataset.editDomain); return; }
      const addDomain = event.target.closest('[data-add-domain]');
      if (addDomain) { openModal('domain', null, null, { hubCategory: selectedHubCategory || undefined }); return; }
      const domainButton = event.target.closest('[data-domain]');
      if (domainButton) { selectedDomain = domainButton.dataset.domain; renderDomains(); return; }
      const dayButton = event.target.closest('[data-day]');
      if (dayButton) { selectedDay = dayButton.dataset.day; renderMonthCalendar(); return; }
      const reviewButton = event.target.closest('[data-review]');
      if (reviewButton) { openReview(reviewButton.dataset.review); return; }
      const searchResult = event.target.closest('[data-search-type]');
      if (searchResult) { openSearchResult(searchResult.dataset.searchType,searchResult.dataset.searchId); return; }
    });

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        if (confirmResolve) { event.preventDefault(); settleConfirm(false); return; }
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
    bindFormControls();
  }

  bind();
  // render() used to run here and navigate('home') rendered the same view a
  // second time: every dashboard chart, the heatmap and the Sankey were built
  // twice on every cold boot. navigate() already sets the view and renders.
  navigate('home');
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
    const details = event.target instanceof Element ? event.target.closest('[data-project-details]') : null;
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
    getCalendarMode: () => calendarViewMode,
    navigate,
    openModal,
    setCalendarMode,
    render
  };
  if (window.K18Splash) window.K18Splash.finish();
  else document.body.classList.remove('app-booting');
})();
