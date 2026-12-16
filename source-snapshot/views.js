'use strict';
// Home visualisations: the portfolio treemap, the activity heatmap, the matrix
// and the Sankey. This block was the last third of app.js and the most
// expensive part of the home render; it keeps its own chart state (the cursor,
// the hidden areas, the models) so the shell only asks for a render.
//
// Two shell values change at runtime: the workspace (a cloud sync replaces the
// object) and the active view. Both are read through host accessors on every
// use, so a render after a reload never paints a stale snapshot. Everything
// else is captured once in init(); those helpers are stateless.
(() => {
  let host = null;
  let Core, $, fa, escapeHTML, chartColor, activityLevel, domainById, empty, localISO, faDigits, fullJalaliDate, knownHoliday, openModal, toast;

  function init(next) {
    host = next;
    ({ Core, $, fa, escapeHTML, chartColor, activityLevel, domainById, empty, localISO, faDigits, fullJalaliDate, knownHoliday, openModal, toast } = next);
    heatmapActiveDate = localISO();
  }

  // Chart state, owned here: nothing outside this module writes these.
  let heatmapCalendarModel = null;
  let heatmapActiveDate = '';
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
      if (host.activeView === 'home') renderHomeVisualizations(homeVisualsDate);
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
    const index = host.state.domains.findIndex(domain => domain.id === area);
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
    if (!host) return;
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (host.activeView !== 'home' || treemapActiveCell < 0) return;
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
    const counts = host.state.domains.map(domain => ({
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
    const activeTasks = host.state.tasks.filter(task => visibleDomains.includes(String(task.area || 'unassigned')));
    const activeProjects = host.state.projects.filter(project => visibleDomains.includes(String(project.area || 'unassigned')));
    const activeDomainRecords = host.state.domains.filter(domain => visibleDomains.includes(String(domain.id)));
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
    const activityMap = window.K18Charts.buildActivityMap(host.state.tasks, host.state.exam?.studyLogs || []);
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
    sankeyFullModel = window.K18Charts.buildSankeyModel({domains:host.state.domains,tasks:host.state.tasks,projects:host.state.projects});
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
          if (host.activeView === 'home') { renderActivityHeatmap(); drawMatrixHeatmap(); renderSankeyChart(); }
        }, {passive:true});
        homeChartResizeObserver = {fallback:true};
      }
      return;
    }
    homeChartResizeObserver = new ResizeObserver(entries => {
      if (host.activeView !== 'home') return;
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

  // The home render used to build the portfolio inline; the shell now hands it
  // the two lists and the module keeps the rank, the hidden-area prune and the
  // two renders together, so no caller can update one without the other.
  function renderProjectPortfolio(projects, tasks) {
    treemapPortfolio = window.K18Charts.buildProjectPortfolio(projects, tasks);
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
  }

  function toggleTreemapArea(key) {
    const area = key === '__none__' ? '' : key;
    const hidden = treemapHiddenAreas.has(area);
    if (!hidden && treemapVisibleItems().length <= 1) {
      toast('حداقل یک حوزه باید در نقشه باقی بماند.', 'info');
      return;
    }
    if (hidden) treemapHiddenAreas.delete(area); else treemapHiddenAreas.add(area);
    treemapActiveCell = -1;
    renderTreemapLegend();
    renderProjectTreemap();
  }

  function toggleSankeySeries(id) {
    const visible = sankeyFullModel?.series.filter(series => !sankeyHiddenDomains.has(series.id)).length || 0;
    const isVisible = !sankeyHiddenDomains.has(id);
    if (isVisible && visible <= 1) {
      toast('حداقل یک حوزه باید در نمودار باقی بماند.', 'info');
      return;
    }
    if (isVisible) sankeyHiddenDomains.add(id); else sankeyHiddenDomains.delete(id);
    sankeyActiveLink = -1;
    renderSankeyLegend();
    renderSankeyChart();
  }

  // Only the entry points the shell calls leave this module; every helper and
  // every piece of chart state stays private, so the surface a caller can break
  // is nine names instead of twenty-four.
  window.K18Views = Object.freeze({
    init,
    scheduleHomeVisualizations,
    renderProjectPortfolio,
    renderProjectTreemap,
    toggleTreemapArea,
    renderActivityHeatmap,
    drawMatrixHeatmap,
    renderSankeyChart,
    toggleSankeySeries
  });
})();
