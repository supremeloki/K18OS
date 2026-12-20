/* K18OS Charts — dependency-free, responsive SVG chart models. */
(function (root, factory) {
  const api = factory(root.K18Core);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.K18Charts = api;
  // The UMD factory is the module scope: its budget is the file-level max-lines
  // ratchet, so a per-function ceiling would only restate it.
  // eslint-disable-next-line max-lines-per-function
})(/** @type {any} */ (typeof globalThis !== 'undefined' ? globalThis : this), function (Core) {
  'use strict';

  const TASK_STATES = [
    ['inbox', 'ورودی'], ['now', 'NOW'], ['next', 'NEXT'],
    ['someday', 'SOMEDAY'], ['done', 'انجام‌شده']
  ];
  const PROJECT_STATES = [
    ['active', 'فعال'], ['paused', 'متوقف'], ['idea', 'ایده'], ['done', 'تمام‌شده']
  ];

  function buildActivityMap(tasks = [], studyLogs = []) {
    const activity = new Map();
    const add = (date, area, amount = 1, kind = 'task') => {
      if (!Core?.fromISO?.(date)) return;
      const value = Math.max(0, Number(amount) || 0);
      if (!value) return;
      const current = activity.get(date) || { total: 0, byDomain: Object.create(null), byKind: Object.create(null) };
      current.total += value;
      if (area) current.byDomain[area] = (current.byDomain[area] || 0) + value;
      current.byKind[kind] = (current.byKind[kind] || 0) + value;
      activity.set(date, current);
    };

    for (const task of tasks) {
      if (!task?.done) continue;
      const date = task.completedAt || task.completed || task.updatedAt?.slice?.(0, 10);
      if (date) add(date, task.area || 'unassigned', 1, 'task');
    }
    for (const log of studyLogs) {
      const minutes = Math.max(0, Number(log?.minutes) || 0);
      if (log?.date && minutes) add(log.date, 'education', Math.max(1, Math.ceil(minutes / 60)), 'study');
    }
    return activity;
  }


  function formatJalaliDate(date) {
    const parts = Core.jalaliParts(date);
    const faDigits = Core.faDigits;
    const weekday = new Intl.DateTimeFormat('fa-IR', { weekday: 'long' }).format(date);
    const month = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: 'long' }).format(date);
    return `${weekday} ${faDigits(parts.day)} ${month} ${faDigits(parts.year)}`;
  }

  function buildHeatmapCalendar(anchor = new Date(), days = 182, activity = new Map()) {
    const safeDays = Math.max(7, Math.min(366, Math.trunc(Number(days) || 182)));
    const end = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate(), 12);
    const start = Core.addDays(end, -(safeDays - 1));
    const offset = (start.getDay() + 1) % 7; // Saturday is row zero.
    const firstSaturday = Core.addDays(start, -offset);
    const weeks = Math.ceil((offset + safeDays) / 7);
    const cells = [];
    for (let index = 0; index < weeks * 7; index++) {
      const date = Core.addDays(firstSaturday, index);
      const iso = Core.localISO(date);
      const inRange = date >= start && date <= end;
      const record = inRange ? (activity.get(iso) || { total: 0, byDomain: {}, byKind: {} }) : null;
      cells.push({
        date, iso, inRange, week: Math.floor(index / 7), row: (date.getDay() + 1) % 7,
        value: record?.total || 0, byDomain: record?.byDomain || {}, byKind: record?.byKind || {}
      });
    }
    return { start, end, firstSaturday, offset, weeks, cells, days: safeDays };
  }

  function buildSankeyModel({ domains = [], tasks = [], projects = [] } = {}) {
    const domainMap = new Map(domains.map(domain => [String(domain.id), String(domain.name || 'بدون نام')]));
    const groups = new Map();
    const domainOrder = [];
    const ensureGroup = (areaId) => {
      const id = String(areaId || 'unassigned');
      if (!groups.has(id)) {
        groups.set(id, { id, name: domainMap.get(id) || (id === 'unassigned' ? 'بدون حوزه' : id), tasks: [], projects: [] });
        domainOrder.push(id);
      }
      return groups.get(id);
    };

    for (const task of tasks) {
      const lane = task?.done ? 'done' : (TASK_STATES.some(([key]) => key === task?.lane) ? task.lane : 'inbox');
      ensureGroup(task?.area).tasks.push({ id: String(task.id || ''), lane });
    }
    for (const project of projects) {
      const status = PROJECT_STATES.some(([key]) => key === project?.status) ? project.status : 'idea';
      ensureGroup(project?.area).projects.push({ id: String(project.id || ''), status });
    }

    const nodes = [];
    const links = [];
    const domainNodes = [];
    const middleNodes = [];
    const outcomeNodes = new Map();
    const seriesById = new Map();

    const taskTotals = Object.fromEntries(TASK_STATES.map(([key]) => [key, 0]));
    const projectTotals = Object.fromEntries(PROJECT_STATES.map(([key]) => [key, 0]));
    for (const group of groups.values()) {
      for (const task of group.tasks) taskTotals[task.lane]++;
      for (const project of group.projects) projectTotals[project.status]++;
    }

    for (const [key, label] of TASK_STATES) {
      if (!taskTotals[key]) continue;
      const node = { id: `task-status:${key}`, label, type: 'outcome', value: taskTotals[key], depth: 2, kind: 'task' };
      nodes.push(node); outcomeNodes.set(`task:${key}`, node);
    }
    for (const [key, label] of PROJECT_STATES) {
      if (!projectTotals[key]) continue;
      const node = { id: `project-status:${key}`, label, type: 'outcome', value: projectTotals[key], depth: 2, kind: 'project' };
      nodes.push(node); outcomeNodes.set(`project:${key}`, node);
    }

    for (const group of groups.values()) {
      const total = group.tasks.length + group.projects.length;
      if (!total) continue;
      const source = { id: `domain:${group.id}`, label: group.name, type: 'source', value: total, depth: 0, seriesId: group.id };
      nodes.push(source); domainNodes.push(source); seriesById.set(group.id, group.name);

      for (const kind of ['tasks', 'projects']) {
        const items = group[kind];
        if (!items.length) continue;
        const node = {
          id: `${kind}:${group.id}`, label: `${kind === 'tasks' ? 'کارها' : 'پروژه‌ها'} · ${group.name}`,
          type: 'middle', value: items.length, depth: 1, seriesId: group.id, kind
        };
        nodes.push(node); middleNodes.push(node);
        links.push({ id: `${source.id}->${node.id}`, source: source.id, target: node.id, value: items.length, seriesId: group.id });
        const statusCounts = new Map();
        for (const item of items) {
          const status = kind === 'tasks' ? item.lane : item.status;
          statusCounts.set(status, (statusCounts.get(status) || 0) + 1);
        }
        for (const [status, value] of statusCounts) {
          const target = outcomeNodes.get(`${kind === 'tasks' ? 'task' : 'project'}:${status}`);
          if (target && value > 0) links.push({ id: `${node.id}->${target.id}`, source: node.id, target: target.id, value, seriesId: group.id });
        }
      }
    }

    const maxDepth = nodes.reduce((max, node) => Math.max(max, node.depth), 0);
    nodes.forEach(node => { node.column = maxDepth - node.depth; });
    const total = domainNodes.reduce((sum, node) => sum + node.value, 0);
    return {
      nodes, links, domains: domainNodes, middle: middleNodes,
      outcomes: nodes.filter(node => node.type === 'outcome'),
      series: [...seriesById].map(([id, label]) => ({ id, label })), total,
      columns: maxDepth + 1
    };
  }

  function layoutSankey(model, width, options = {}) {    const w = Math.max(1, Math.round(Number(width) || 300));
    const nodeWidth = Math.max(10, Math.min(14, w * 0.025));
    const labelMargin = w < 460 ? 58 : 105;
    const horizontalSpan = Math.max(30, (w - labelMargin * 2 - nodeWidth) / 2);
    const maxCount = Math.max(1, ...Array.from({ length: model.columns || 1 }, (_, column) => model.nodes.filter(node => node.column === column).length));
    const height = Math.max(Number(options.minHeight) || 300, maxCount * 34 + 22);
    const outerPad = 10;
    const nodeGap = 7;
    const total = Math.max(1, model.total);
    const scale = Math.max(Number.EPSILON, (height - outerPad * 2 - nodeGap * Math.max(0, maxCount - 1)) / total);
    const nodes = model.nodes.map(node => ({ ...node }));

    for (let column = 0; column < model.columns; column++) {
      const stack = nodes.filter(node => node.column === column).sort((a, b) => a.id.localeCompare(b.id, 'fa'));
      const used = stack.reduce((sum, node) => sum + node.value * scale, 0) + Math.max(0, stack.length - 1) * nodeGap;
      let y = Math.max(outerPad, (height - used) / 2);
      for (const node of stack) {
        node.x = labelMargin + column * horizontalSpan;
        node.y = y;
        node.height = node.value * scale;
        node.width = nodeWidth;
        node.outOffset = 0;
        node.inOffset = 0;
        y += node.height + nodeGap;
      }
    }

    const byId = new Map(nodes.map(node => [node.id, node]));
    const links = model.links.map(link => ({ ...link })).sort((a, b) => {
      const sourceA = byId.get(a.source), sourceB = byId.get(b.source);
      const targetA = byId.get(a.target), targetB = byId.get(b.target);
      return (sourceA?.y || 0) - (sourceB?.y || 0) || (targetA?.y || 0) - (targetB?.y || 0);
    });
    for (const link of links) {
      link.sourceNode = byId.get(link.source);
      link.targetNode = byId.get(link.target);
    }

    const sourceGroups = new Map();
    for (const link of links) {
      if (!sourceGroups.has(link.source)) sourceGroups.set(link.source, []);
      sourceGroups.get(link.source).push(link);
    }
    for (const [id, group] of sourceGroups) {
      group.sort((a, b) => a.targetNode.y - b.targetNode.y);
      const node = byId.get(id);
      for (const link of group) {
        link.sy = node.y + node.outOffset + link.value * scale / 2;
        node.outOffset += link.value * scale;
      }
    }

    const targetGroups = new Map();
    for (const link of links) {
      if (!targetGroups.has(link.target)) targetGroups.set(link.target, []);
      targetGroups.get(link.target).push(link);
    }
    for (const [id, group] of targetGroups) {
      group.sort((a, b) => a.sourceNode.y - b.sourceNode.y);
      const node = byId.get(id);
      for (const link of group) {
        link.ty = node.y + node.inOffset + link.value * scale / 2;
        node.inOffset += link.value * scale;
      }
    }

    for (const link of links) {
      const x1 = link.sourceNode.x;
      const x2 = link.targetNode.x + nodeWidth;
      const dx = Math.max(16, x1 - x2);
      link.path = `M ${x1} ${link.sy} C ${x1 - dx * 0.46} ${link.sy}, ${x2 + dx * 0.46} ${link.ty}, ${x2} ${link.ty}`;
      link.strokeWidth = link.value * scale;
    }
    return { width: w, height, nodeWidth, nodes, links, scale };
  }

  // ---------------------------------------------------------------------------
  // Project portfolio + squarified treemap (Bruls, Huizing, van Wijk 2000).
  //
  // The treemap answers "how is my portfolio actually composed?" — not "how many
  // projects have each status". Area is open work (open tasks + open phases), so a
  // project that carries real weight gets a real tile. A portfolio with no open
  // work falls back to one equal unit per project and says so.
  // ---------------------------------------------------------------------------
  function buildProjectPortfolio(projects = [], tasks = []) {
    const list = Array.isArray(projects) ? projects.filter(project => project && project.id) : [];
    const taskList = Array.isArray(tasks) ? tasks : [];
    const items = list.map(project => {
      const openTasks = taskList.filter(task => !task.done && task.projectId === project.id).length;
      const phases = Array.isArray(project.phases) ? project.phases : [];
      const openPhases = phases.filter(phase => phase && phase.status !== 'done').length;
      return {
        id: String(project.id),
        label: String(project.name || 'پروژهٔ بی‌نام'),
        area: String(project.area || ''),
        status: String(project.status || ''),
        openTasks,
        openPhases,
        totalPhases: phases.length,
        weight: openTasks + openPhases
      };
    });
    const withWork = items.filter(item => item.weight > 0);
    const basis = withWork.length ? 'open-work' : 'count';
    const source = basis === 'open-work' ? withWork : items;
    return {
      basis,
      total: source.reduce((sum, item) => sum + Math.max(1, item.weight), 0),
      items: source
        .map(item => ({ ...item, value: Math.max(1, item.weight) }))
        .sort((a, b) => b.value - a.value || String(a.label).localeCompare(String(b.label), 'fa'))
    };
  }

  function worstAspect(row, side) {
    let sum = 0, max = 0, min = Infinity;
    for (const item of row) {
      const area = Math.max(Number.EPSILON, item.area);
      sum += area;
      if (area > max) max = area;
      if (area < min) min = area;
    }
    if (!sum || !min || !side) return Infinity;
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
  }

  // Lay one row of already-scaled areas into the current free rectangle.
  // When the rectangle is wider than tall the row becomes a vertical column on
  // the left; otherwise it becomes a horizontal strip on top. Returns the rect
  // that is left for the next row.
  function placeRow(row, rect, out) {
    const rowArea = row.reduce((sum, item) => sum + item.area, 0);
    if (!rowArea) return rect;
    if (rect.w <= 0 || rect.h <= 0) {
      for (const item of row) out.push({ ...item, x: rect.x, y: rect.y, w: 0, h: 0 });
      return rect;
    }
    if (rect.w >= rect.h) {
      const thickness = rowArea / rect.h;
      let y = rect.y;
      for (const item of row) {
        const height = (item.area / rowArea) * rect.h;
        out.push({ ...item, x: rect.x, y, w: thickness, h: height });
        y += height;
      }
      return { x: rect.x + thickness, y: rect.y, w: Math.max(0, rect.w - thickness), h: rect.h };
    }
    const thickness = rowArea / rect.w;
    let x = rect.x;
    for (const item of row) {
      const width = (item.area / rowArea) * rect.w;
      out.push({ ...item, x, y: rect.y, w: width, h: thickness });
      x += width;
    }
    return { x: rect.x, y: rect.y + thickness, w: rect.w, h: Math.max(0, rect.h - thickness) };
  }

  // Pure geometry: items in, pixel rectangles out. The caller supplies the real
  // measured width, so the SVG never depends on a viewBox and never stretches.
  function layoutTreemap(items = [], width = 0, height = 0) {
    const w = Math.max(1, Math.round(Number(width) || 0));
    const h = Math.max(1, Math.round(Number(height) || 0));
    const source = (Array.isArray(items) ? items : [])
      .filter(item => item && Number(item.value) > 0)
      .map(item => ({ ...item, value: Number(item.value) }))
      .sort((a, b) => b.value - a.value || String(a.label || '').localeCompare(String(b.label || ''), 'fa'));
    if (!source.length) return { width: w, height: h, total: 0, cells: [] };
    const total = source.reduce((sum, item) => sum + item.value, 0);
    const scale = (w * h) / total;
    const scaled = source.map(item => ({ ...item, area: item.value * scale }));
    const cells = [];
    let rect = { x: 0, y: 0, w, h };
    let row = [];
    for (const item of scaled) {
      if (!row.length) { row.push(item); continue; }
      const side = Math.min(rect.w, rect.h);
      if (worstAspect(row, side) >= worstAspect([...row, item], side)) {
        row.push(item);
      } else {
        rect = placeRow(row, rect, cells);
        row = [item];
      }
    }
    if (row.length) placeRow(row, rect, cells);

    // Mirror horizontally: the largest tile starts at the top-right and every row
    // advances right-to-left, which is the reading direction of the interface.
    for (const cell of cells) {
      cell.x = w - cell.x - cell.w;
      cell.share = total ? cell.value / total : 0;
      cell.percent = Math.round(cell.share * 100);
    }
    return { width: w, height: h, total, cells };
  }

  return {
    buildActivityMap, buildHeatmapCalendar, buildSankeyModel, layoutSankey,
    buildProjectPortfolio, layoutTreemap, formatJalaliDate, TASK_STATES, PROJECT_STATES
  };
});
