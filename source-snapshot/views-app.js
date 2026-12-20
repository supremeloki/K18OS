'use strict';
// The app's workspace view layer: renderers, cards, filters, the task dialog,
// the confirmation dialog and the form controls. It used to be the middle of
// app.js; it lives here so the shell owns only state, persistence and boot.
(() => {
  // Stateless engines and helpers are already global when this module loads:
  // reading them once here keeps init() down to the shell values that change.
  const Core = window.K18Core, Data = window.K18Data, Execution = window.K18Execution;
  const PlanEngine = window.K18Plans, Time = window.K18Time, Store = window.K18Storage, View = window.K18View;
  const { $, $$, fa, escapeHTML, jalaliDate, makeId, empty, nowISO } = window.K18Shell;
  const { selectField, selectNodes, selectValueOf, jalaliDateHint, field, setFieldDisabled,
    setFieldHint, setSelectOptions, closeSelect, closeAllSelects, positionSelectMenu,
    openSelect, moveSelectFocus, commitSelectOption } = window.K18UI.forms;
  const faDigits = Core.faDigits, localISO = Core.localISO;
  const chartColor = View.chartColor, externalAnchor = View.externalAnchor;
  let host = null;
  let persist, toast, navigate, taskHistoryMarkup, taskHistoryFor, renderWeeklyAgenda, safeClone;
  let HUB_CATEGORIES, LEGACY_DOMAIN_CATEGORIES, DEFAULT_TEAMS;

  // Week-grid geometry for the calendar renderer.
  const WEEK_START_HOUR = 0;
  const WEEK_END_HOUR = 24;
  const SLOT_HEIGHT = 44;

  // View state the shell does not need: the active filters, the selected domain
  // and hub, and the calendar mode and range.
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
  let selectedDomain = '';
  let selectedHubCategory = '';
  let reviewDraftDirty = false;
  let calDate = new Date();
  let weekAnchor = new Date();
  let calendarViewMode = 'week';
  let modalReturnFocus = null;
  let modalFocusTimer = 0;

  function init(next) {
    host = next;
    ({ persist, toast, navigate, taskHistoryMarkup, taskHistoryFor, renderWeeklyAgenda, safeClone,
      HUB_CATEGORIES, LEGACY_DOMAIN_CATEGORIES, DEFAULT_TEAMS } = next);
    // The dialog bodies read these through the module, not a capture: init is the
    // first moment the shell values exist, so the wiring happens here.
    ModalSections.init({
      getState: () => host.state,
      getPlanPhasePlanId: () => host.planPhasePlanId,
      getSelectedDay: () => host.selectedDay,
      getEventDraftTime: () => host.eventDraftTime,
      getSelectedHubCategory: () => selectedHubCategory,
      domainCategoryFor,
      HUB_CATEGORIES,
      taskHistoryMarkup
    });
    selectedDomain = next.state.domains[0]?.id || 'career';
    modalReturnFocus = null;
    modalFocusTimer = 0;
  }

  function teamById(id) {
    const state = host.state;
    return state.teams.find(team => team.id === id) || state.teams[0] || DEFAULT_TEAMS[0];
  }

  function domainById(id) {
    const state = host.state;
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
    const state = host.state;
    return hub ? state.domains.filter(domain => domainCategoryFor(domain) === hub.id) : state.domains;
  }

  function projectCard(project) {
    const state = host.state;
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
      <details class="project-engine-details" data-project-details="${escapeHTML(project.id)}"${host.openProjectPhases.has(project.id) ? ' open' : ''}><summary>فازها، زمان‌بندی، خروجی‌ها و وابستگی‌ها (${fa(phases.length)})</summary><div class="project-bottlenecks">${bottlenecks.map(item=>`<p><b>گلوگاه:</b> ${escapeHTML(phases.find(phase=>phase.id===item.phaseId)?.title||'فاز')} — ${escapeHTML(item.message)}</p>`).join('')}</div>
        <div class="project-phase-list">${phaseMarkup || '<small>هنوز فازی برای این پروژه تعریف نشده.</small>'}</div>
        <form class="project-inline-form project-phase-form" data-add-project-phase data-project-id="${escapeHTML(project.id)}"><input name="title" required maxlength="180" placeholder="عنوان فاز جدید"><input name="startDate" type="date" aria-label="تاریخ شروع فاز"><input name="endDate" type="date" aria-label="تاریخ پایان فاز"><input name="blocker" maxlength="240" placeholder="مانع فعلی (اختیاری)"><input name="risk" maxlength="240" placeholder="ریسک (اختیاری)"><button type="submit" class="btn primary small">افزودن فاز</button></form>
      </details>
      ${governance.length?`<details class="project-engine-details"><summary>ریسک‌ها و تصمیم‌های ثبت‌شده</summary><div class="project-governance-list">${governance.map(([label,value])=>`<p><b>${label}:</b> ${escapeHTML(value)}</p>`).join('')}</div></details>`:''}
    </article>`;
  }
  function taskCard(task) {
    const state = host.state;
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

  function todayCheckinEntry(today = localISO()) {
    try {
      const list = JSON.parse(Store.get('checkins') || '[]');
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
    const state = host.state;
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
    const state = host.state;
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
    window.K18Views.renderProjectPortfolio(state.projects, state.tasks);
    const upcoming = metrics.upcoming;
    $('#upcomingAnalytics').innerHTML=upcoming.length?upcoming.map(item=>`<button type="button" class="upcoming-row" data-home-drill="${item.source==='task'?'task':'event'}" data-value="${escapeHTML(item.id)}"><span class="upcoming-date">${escapeHTML(jalaliDate(Core.fromISO(item.date)||new Date()))}</span><span class="upcoming-title">${escapeHTML(item.title)}</span><small>${escapeHTML(item.kind)}</small></button>`).join(''):empty('تعهد زمان‌دار ثبت نشده','موعدها پس از ثبت کار یا رویداد نمایش داده می‌شوند.');
    const configured = metrics.configuredDomains;
    $('#domainAnalytics').innerHTML=configured.length?configured.slice(0,6).map(domain=>`<button type="button" class="domain-priority-row" data-home-drill="domain" data-value="${escapeHTML(domain.id)}"><span>${escapeHTML(domain.name)}</span><i class="priority-dot ${domain.priority==='بالا'?'high':domain.priority==='متوسط'?'medium':'low'}"></i><small>${escapeHTML(domain.priority||domain.status||'بدون اولویت')}</small></button>`).join(''):empty('حوزه‌ای پیکربندی نشده','حوزه‌ها فقط بعد از ثبت خودت وارد تحلیل می‌شوند.');
    window.K18Views.scheduleHomeVisualizations(today);
  }



  function openHomeDrill(type,value) {
    const state = host.state;
    if (type === 'task-category') {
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

  function fullJalaliDate(date) {
    return window.K18Charts.formatJalaliDate(date);
  }

  const knownHoliday = date => View.holidayFor(Core.jalaliParts(date));



  function renderExam() {
    const state = host.state;
    const exam = state.exam || (state.exam={target:'',track:'',date:'',rank:'',notes:'',subjects:[],studyLogs:[]});
    $('#examTarget').value=exam.target||''; $('#examTrack').value=exam.track||'';
    $('#examDate').value=exam.date||''; $('#examRank').value=exam.rank||'';
    $('#examNotes').value=exam.notes||'';
    const remaining=exam.date?Math.ceil((new Date(`${exam.date}T12:00:00`).getTime()-new Date(`${localISO()}T12:00:00`).getTime())/86400000):null;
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
    const state = host.state;
    state.exam={...(state.exam||{}),target:$('#examTarget').value.trim(),track:$('#examTrack').value.trim(),date:$('#examDate').value,rank:$('#examRank').value};
    persist();renderExam();toast('هدف کنکور ذخیره شد');
  }
  function addExamSubject() {
    openModal('subject');
  }
  function addStudyLog(event) {
    const state = host.state;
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
    const state = host.state;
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
    const state = host.state;
    let projects = state.projects;
    if (projectFilter !== 'all') projects = projects.filter(project => project.status === projectFilter);
    $('#projectBoard').innerHTML = projects.length ? projects.map(projectCard).join('') : empty('پروژه‌ای در این وضعیت نیست');
  }

  const PLAN_STATUS_LABELS = { active:'فعال', paused:'متوقف', done:'تمام‌شده', archived:'بایگانی' };
  const PLAN_PHASE_STATUS_LABELS = { planned:'برنامه‌ریزی‌شده', active:'در جریان', blocked:'مسدود', done:'انجام‌شده' };

  function planById(id) {
    const state = host.state;
    return (Array.isArray(state.plans) ? state.plans : []).find(plan => plan.id === id) || null;
  }

  function planStatusChip(status) {
    const key = PLAN_STATUS_LABELS[status] ? status : 'active';
    return `<span class="plan-chip plan-chip--${escapeHTML(key)}">${escapeHTML(PLAN_STATUS_LABELS[key])}</span>`;
  }

  function renderPlans() {
    const state = host.state;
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
    const state = host.state;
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
    const state = host.state;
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
    const state = host.state;
    const month = Core.jalaliMonthDays(calDate);
    $('#calTitle').textContent = getJalaliMonthLabel(month.first);
    const headers = ['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'];
    let cells = headers.map(label => `<div class="cal-day">${label}</div>`).join('');
    const offset = (month.first.getDay() + 1) % 7;
    for (let i = 0; i < offset; i++) cells += '<div class="cal-date muted" aria-hidden="true"></div>';
    const today = localISO();
    month.days.forEach(item => {
      const hasEvents = state.events.some(event => Core.eventOccursOn(event, item.iso) && host.visibleTeams.has(event.teamId));
      const hasTasks = state.tasks.some(task => task.due === item.iso && !task.done);
      const hasTimeBlocks = state.timeBlocks.some(block=>{try{const p=Time.getZonedParts(block.startAt,block.timeZone);return [p.year,String(p.month).padStart(2,'0'),String(p.day).padStart(2,'0')].join('-')===item.iso;}catch{return false;}});
      cells += `<button type="button" class="cal-date ${item.iso === today ? 'today' : ''} ${item.iso === host.selectedDay ? 'selected' : ''}" data-day="${item.iso}" aria-label="${faDigits(item.day)} ${getJalaliMonthLabel(item.date)}" aria-pressed="${String(item.iso === host.selectedDay)}">${fa(item.day)}${hasEvents || hasTasks || hasTimeBlocks ? '<i class="cal-marker"></i>' : ''}</button>`;
    });
    $('#calGrid').innerHTML = cells;
    renderDayEvents();
  }

  function renderDayEvents() {
    const state = host.state;
    const date = Core.fromISO(host.selectedDay) || new Date();
    $('#selectedDateTitle').textContent = jalaliDate(date);
    const events = state.events.filter(event => Core.eventOccursOn(event, host.selectedDay) && host.visibleTeams.has(event.teamId));
    const tasks = state.tasks.filter(task => task.due === host.selectedDay && !task.done);
    const timeBlocks=state.timeBlocks.filter(block=>{try{const p=Time.getZonedParts(block.startAt,block.timeZone);return [p.year,String(p.month).padStart(2,'0'),String(p.day).padStart(2,'0')].join('-')===host.selectedDay;}catch{return false;}});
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

  const eventPosition = event => View.eventPosition(event, {
    parseTime: Core.parseTime,
    slotHeight: SLOT_HEIGHT,
    startHour: WEEK_START_HOUR,
    endHour: WEEK_END_HOUR
  });

  function renderWeekCalendar() {
    const state = host.state;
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
      const events = state.events.filter(event => Core.eventOccursOn(event, date) && host.visibleTeams.has(event.teamId));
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
    $('#teamFilters').innerHTML = state.teams.map(team => `<label class="team-filter"><input type="checkbox" data-team-check="${escapeHTML(team.id)}" ${host.visibleTeams.has(team.id) ? 'checked' : ''}><i class="team-dot ${escapeHTML(team.color)}"></i><span>${escapeHTML(team.name)}</span></label>`).join('');
    $('#teamFilterCount').textContent = `${fa(host.visibleTeams.size)} فعال`;
    $('#weekEventCount').textContent = fa(visibleEvents.length);
    $('#weekTaskCount').textContent = fa(visibleTasks.length);
    $('#weekTeamCount').textContent = fa(new Set(visibleEvents.map(event => event.teamId)).size);
    renderWeeklyAgenda(days);
    renderTimeAllocationSummary(days);
    renderCalendarConflicts(days);
    renderUpcomingOccasions();
  }

  function renderTimeAllocationSummary(days){
    const state = host.state;
    const start=localISO(days[0]),end=localISO(days[6]),zone=Data.normalizeSettings({}).timeZone;
    const rows=Time.aggregateTimeAllocation(state.timeBlocks,start,end,zone);
    const target=$('#timeAllocationSummary');if(!target)return;
    target.innerHTML=rows.length?rows.map(row=>'<div class="week-summary-row"><span>'+escapeHTML(row.category)+' · '+fa(row.count)+' ثبت</span><b>'+fa(row.minutes)+' دقیقه</b></div>').join(''):'<div class="muted">هنوز دقیقه واقعی ثبت نشده است؛ زمان برنامه‌ریزی‌شده به‌عنوان زمان انجام‌شده محاسبه نمی‌شود.</div>';
  }
  function renderCalendarConflicts(days){
    const state = host.state;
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
    const state = host.state;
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
    const state = host.state;
    const entry={id:makeId('domain-entry'),domainId,recordedAt:$('#domainEntryRecordedAt').value,sourceType:$('#domainEntrySourceType').value,valueType:$('#domainEntryValueType').value,
      value:$('#domainEntryValue').value.trim(),unit:$('#domainEntryUnit').value.trim(),note:$('#domainEntryNote').value.trim(),
      evidenceUri:$('#domainEntryEvidence').value.trim(),createdAt:nowISO()};
    const candidate={...state,domainEntries:[entry,...state.domainEntries]};
    const validation=Data.validateWorkspace(candidate);
    if(!validation.valid){toast(validation.errors.filter(error=>error.includes('domainEntries')).join('؛ ')||'دادهٔ حوزه معتبر نیست.','error');return;}
    state.domainEntries.unshift(entry);
    if(!persist()){state.domainEntries.shift();return;}
    renderDomains();renderHome();toast('دادهٔ حوزه ثبت شد');
  }
  function saveDomainReview(domainId) {
    const state = host.state;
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
    const state = host.state;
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
    const state = host.state;
    HUB_CATEGORIES.forEach(category => {
      const element = document.querySelector(`[data-hub-category-count="${category.id}"]`);
      if (!element) return;
      const count = state.domains.filter(domain => domainCategoryFor(domain) === category.id).length;
      element.textContent = count ? `${fa(count)} حوزهٔ ثبت‌شده` : 'هنوز حوزه‌ای ثبت نشده';
    });
  }

  function render() {
    if (host.activeView === 'home') renderHome();
    if (host.activeView === 'execution') renderTasks();
    if (host.activeView === 'hub') renderHub();
    if (host.activeView === 'projects') renderProjects();
    if (host.activeView === 'plans') renderPlans();
    if (host.activeView === 'domains') renderDomains();
    if (host.activeView === 'calendar') {
      renderWeekCalendar(); renderMonthCalendar(); setCalendarMode(calendarViewMode);
    }
    if (host.activeView === 'exam') renderExam();
    if (host.activeView === 'review') renderReviews();
  }



  let formSyncing = false;

  function projectOptions(area, keepId = '') {
    const state = host.state;
    const projects = state.projects.filter(project => !area || project.area === area);
    const keep = keepId && !projects.some(project => project.id === keepId)
      ? state.projects.find(project => project.id === keepId)
      : null;
    return [['', 'بدون پروژه'], ...(keep ? [keep, ...projects] : projects).map(project => [project.id, project.name])];
  }

  function refreshProjectOptions({ dropMismatch = false } = {}) {
    const state = host.state;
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
    const state = host.state;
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
      if (changed === 'area' && host.formType === 'task') {
        refreshProjectOptions({ dropMismatch: true });
        refreshPhaseOptions();
      } else if (changed === 'projectId' && host.formType === 'task') {
        refreshPhaseOptions();
      } else if (changed === 'planId') {
        refreshPlanPhaseOptions();
      } else if (changed === 'repeat') {
        refreshRepeatFields();
      } else if (changed === 'status' && host.formType === 'task') {
        refreshLaneField();
      }
    } finally {
      formSyncing = false;
    }
  }

  function syncInitialFormState() {
    if (host.formType === 'task') {
      refreshProjectOptions();
      refreshPhaseOptions();
      refreshLaneField();
    }
    if (['task','project','event','note'].includes(host.formType)) refreshPlanPhaseOptions();
    refreshRepeatFields();
  }

  function bindFormControls() {
    document.addEventListener('click', event => {
      const target = /** @type {Element} */ (event.target);
      const trigger = target.closest('[data-select-trigger]');
      if (trigger) {
        const fieldEl = trigger.closest('.select-field');
        if (fieldEl.classList.contains('is-open')) closeSelect(fieldEl, true);
        else openSelect(fieldEl);
        return;
      }
      const option = target.closest('.select-field .select-menu [role="option"]');
      if (option) {
        commitSelectOption(option);
        return;
      }
      if (!target.closest('.select-field')) closeAllSelects();
    });

    document.addEventListener('keydown', event => {
      const target = /** @type {Element} */ (event.target);
      const fieldEl = target.closest?.('.select-field');
      if (!fieldEl) return;
      const trigger = fieldEl.querySelector('.select-trigger');
      const open = fieldEl.classList.contains('is-open');
      if (target === trigger) {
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
      const target = /** @type {HTMLInputElement} */ (event.target);
      const name = target?.getAttribute?.('name');
      if (target?.type === 'hidden' && selectField(name)) syncFormDependencies(name);
    }, true);

    // A native date picker shows the browser's own format; the Persian equivalent under
    // the field is the only place the user can confirm which Jalali day they picked.
    document.addEventListener('input', event => {
      const target = /** @type {HTMLInputElement} */ (event.target);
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

  // The dialog bodies are static markup; they live in app-modal-sections.js and
  // read the live workspace through the getters this module hands them at init.
  const ModalSections = window.K18ModalSections;
  if (!ModalSections) throw new Error('K18OS modal sections must load before the app');
  const { MODAL_SECTIONS, modalDangerZone } = ModalSections;

  function openModal(type, id = null, template = null, context = null) {
    const state = host.state;
    host.formType = type;
    host.editId = id;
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
    if (isPlanPhase) host.planPhasePlanId = context?.planId || '';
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

    // One row per record type: the dialog is a table of section builders, so a
    // new type adds a builder instead of a thirteenth branch here.
    const modalContext = {
      object, id, hub, hubScopedDomains, areaOptions, pickArea,
      planOptions, initialPlanId, planField, planPhaseOptions, planPhaseField, template,
      isTask, isProject, isEvent, isTimeBlock, isNote, isDomain, isPlan, isPlanPhase
    };
    const buildSections = MODAL_SECTIONS[type];
    if (buildSections) html += buildSections(modalContext);

    html += modalDangerZone(modalContext);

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
  // How the shell reads and changes view state it does not own.
  const viewState = {
    get taskFilter() { return taskFilter; },
    get taskStatusFilter() { return taskStatusFilter; },
    get taskSort() { return taskSort; },
    get taskSearch() { return taskSearch; },
    get taskDueFilter() { return taskDueFilter; },
    get taskDateFilter() { return taskDateFilter; },
    get taskDateMode() { return taskDateMode; },
    get taskAreaFilter() { return taskAreaFilter; },
    get homeRangeDays() { return homeRangeDays; },
    get projectFilter() { return projectFilter; },
    get selectedDomain() { return selectedDomain; },
    get selectedHubCategory() { return selectedHubCategory; },
    get calendarViewMode() { return calendarViewMode; },
    get reviewDraftDirty() { return reviewDraftDirty; },
    get calDate() { return calDate; },
    get weekAnchor() { return weekAnchor; }
  };
  const setters = {
    taskFilter: value => { taskFilter = value; },
    taskStatusFilter: value => { taskStatusFilter = value; },
    taskSort: value => { taskSort = value; },
    taskSearch: value => { taskSearch = value; },
    taskDueFilter: value => { taskDueFilter = value; },
    taskDateFilter: value => { taskDateFilter = value; },
    taskDateMode: value => { taskDateMode = value; },
    taskAreaFilter: value => { taskAreaFilter = value; },
    homeRangeDays: value => { homeRangeDays = value; },
    projectFilter: value => { projectFilter = value; },
    selectedDomain: value => { selectedDomain = value; },
    selectedHubCategory: value => { selectedHubCategory = value; },
    calendarViewMode: value => { calendarViewMode = value; },
    calDate: value => { calDate = value; },
    weekAnchor: value => { weekAnchor = value; },
    reviewDraftDirty: value => { reviewDraftDirty = value; }
  };
  function patchViewState(patch) {
    for (const [key, value] of Object.entries(patch)) {
      if (!setters[key]) throw new Error('K18OS views: unknown view-state key ' + key);
      setters[key](value);
    }
  }
  // Walking into a hub is one action, not two assignments that can disagree.
  function enterHub(hubCategory) {
    selectedHubCategory = hubCategory || '';
    selectedDomain = host.state.domains.find(domain => domainCategoryFor(domain) === selectedHubCategory)?.id || '';
  }
  // After a deletion the selected domain may be gone; pick the next visible one.
  function resetSelection() {
    selectedDomain = host.state.domains[0]?.id || '';
    selectedHubCategory = '';
  }

  window.K18AppViews = Object.freeze({
    init,
    viewState,
    patchViewState,
    enterHub,
    resetSelection,
    teamById, domainById, domainCategoryFor, activeHubCategory,
    render, renderHome, renderTasks, renderProjects, renderDomains, renderReviews, renderNotes,
    renderWeekCalendar, renderMonthCalendar, setCalendarMode,
    renderExam, saveExamConfig, addExamSubject, addStudyLog,
    openModal, closeModal, askConfirm, settleConfirm, bindFormControls,
    openHubScopedForm, openHomeDrill, planById,
    fullJalaliDate, knownHoliday, getJalaliMonthLabel
  });
})();
