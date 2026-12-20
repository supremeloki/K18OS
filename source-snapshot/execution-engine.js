(function (root, factory) {
  const core = root.K18Core || (typeof module === 'object' && module.exports ? require('./core.js') : null);
  const api = factory(core);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.K18Execution = api;
})(/** @type {any} */ (typeof globalThis !== 'undefined' ? globalThis : this), function (Core) {
  'use strict';
  if (!Core || typeof Core.normaliseTask !== 'function') throw new Error('K18OS Core must load before Execution Engine');

  const LANES = Object.freeze(['inbox', 'now', 'next', 'someday']);
  const STATUSES = Object.freeze(['todo', 'in_progress', 'blocked', 'done']);
  const RECURRENCES = Object.freeze(['none', 'daily', 'weekly', 'monthly']);
  // V6.1.6: lanes are no longer capped. NOW/NEXT/SOMEDAY are places the owner
  // chooses, not quotas an import can enforce. Manual rank (task.order) decides
  // what comes first inside a lane.
  const PRIORITY_WEIGHT = Object.freeze({ 'بالا': 0, 'متوسط': 1, 'پایین': 2 });

  function normalizeTags(value) {
    const values = Array.isArray(value) ? value : String(value || '').split(/[,،;|\n]+/);
    const seen = new Set();
    return values.map(item => String(item || '').trim().replace(/\s+/g, ' ').slice(0, 40))
      .filter(item => {
        const key = item.toLocaleLowerCase('fa');
        if (!item || seen.has(key) || seen.size >= 12) return false;
        seen.add(key);
        return true;
      });
  }

  function normalizeTask(value) {
    const task = Core.normaliseTask(value || {});
    const done = Boolean(task.done || task.status === 'done');
    const status = done ? 'done' : STATUSES.includes(task.status) ? task.status : 'todo';
    const repeat = RECURRENCES.includes(task.repeat) ? task.repeat : 'none';
    const due = Core.fromISO(task.due) ? task.due : '';
    const repeatUntil = repeat !== 'none' && Core.fromISO(task.repeatUntil) && due && task.repeatUntil >= due ? task.repeatUntil : '';
    const rank = Number(task.order);
    return {
      ...task,
      lane: done ? 'done' : LANES.includes(task.lane) ? task.lane : 'inbox',
      done,
      status,
      order: Number.isInteger(rank) && rank >= 0 ? rank : null,
      priority: ['بالا', 'متوسط', 'پایین'].includes(task.priority) ? task.priority : 'متوسط',
      due,
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(task.time || '')) ? task.time : '',
      area: String(task.area || ''),
      projectId: String(task.projectId || ''),
      phaseId: String(task.phaseId || ''),
      tags: normalizeTags(task.tags),
      repeat,
      repeatUntil
    };
  }

  // A lane is an ordered list, not a fixed-size bucket. Rank is stable, and any
  // record without a rank yet falls back to its last-change time until the owner
  // moves it once (the move freezes explicit ranks for the whole lane).
  function compareLaneOrder(a, b) {
    const aRank = Number.isInteger(a?.order) ? a.order : null;
    const bRank = Number.isInteger(b?.order) ? b.order : null;
    if (aRank !== null && bRank !== null && aRank !== bRank) return aRank - bRank;
    if (aRank !== null && bRank === null) return -1;
    if (aRank === null && bRank !== null) return 1;
    return String(b?.updatedAt || b?.createdAt || '').localeCompare(String(a?.updatedAt || a?.createdAt || ''));
  }

  function sortLaneTasks(tasks, lane) {
    return (Array.isArray(tasks) ? tasks : [])
      .filter(task => !task.done && task.lane === lane)
      .slice()
      .sort(compareLaneOrder);
  }

  // Move one task one step up or down inside its own lane. Both tasks keep their
  // lane; only the explicit rank changes. Returns false when already at an edge,
  // so the UI can leave the arrow disabled instead of silently wrapping.
  function reorderWithinLane(tasks, taskId, direction) {
    const list = Array.isArray(tasks) ? tasks : [];
    const task = list.find(item => item.id === taskId && !item.done);
    if (!task || !LANES.includes(task.lane)) return false;
    const ordered = sortLaneTasks(list, task.lane);
    const index = ordered.findIndex(item => item.id === taskId);
    const target = index + (direction === 'up' ? -1 : direction === 'down' ? 1 : 0);
    if (index < 0 || target < 0 || target >= ordered.length) return false;
    ordered.forEach((item, position) => { item.order = position; });
    const rank = ordered[index].order;
    ordered[index].order = ordered[target].order;
    ordered[target].order = rank;
    task.updatedAt = new Date().toISOString();
    return true;
  }

  // V6.1.6 keeps the guard as a compatibility shim: a lane never rejects a task.
  // The old capacity reason is gone; callers may keep using the same shape.
  function canMoveToLane(tasks, targetLane, excludeId = '') {
    if (!LANES.includes(targetLane)) return { allowed: false, lane: targetLane, count: 0, limit: null, reason: 'جایگاه انتخاب‌شده معتبر نیست.' };
    const count = (Array.isArray(tasks) ? tasks : []).filter(task => !task.done && task.lane === targetLane && task.id !== excludeId).length;
    return { allowed: true, lane: targetLane, count, limit: null, reason: '' };
  }

  function nextOccurrenceDate(baseDate, recurrence) {
    const date = Core.fromISO(baseDate);
    if (!date || !RECURRENCES.includes(recurrence) || recurrence === 'none') return null;
    if (recurrence === 'daily') return Core.localISO(Core.addDays(date, 1));
    if (recurrence === 'weekly') return Core.localISO(Core.addDays(date, 7));
    const parts = String(baseDate).split('-').map(Number);
    const year = parts[0], month = parts[1], day = parts[2];
    if (!year || !month || !day) return null;
    const firstNextMonth = new Date(year, month, 1, 12);
    const lastDay = new Date(firstNextMonth.getFullYear(), firstNextMonth.getMonth() + 1, 0, 12).getDate();
    return Core.localISO(new Date(firstNextMonth.getFullYear(), firstNextMonth.getMonth(), Math.min(day, lastDay), 12));
  }

  function diffTask(previous, next) {
    const fields = ['title', 'description', 'lane', 'status', 'priority', 'due', 'time', 'area', 'projectId', 'phaseId', 'tags', 'repeat', 'repeatUntil', 'url'];
    const changes = {};
    for (const field of fields) {
      const before = previous?.[field] ?? (field === 'tags' ? [] : '');
      const after = next?.[field] ?? (field === 'tags' ? [] : '');
      if (JSON.stringify(before) !== JSON.stringify(after)) changes[field] = { from: before, to: after };
    }
    return changes;
  }

  function filterTasks(tasks, options = {}) {
    const lane = options.lane || 'all';
    const status = options.status || 'all';
    const query = String(options.query || '').trim().toLocaleLowerCase('fa');
    let result = (Array.isArray(tasks) ? tasks : []).filter(task => {
      const taskLane = task.done ? 'done' : task.lane;
      if (lane !== 'all' && taskLane !== lane) return false;
      if (status !== 'all' && (task.status || (task.done ? 'done' : 'todo')) !== status) return false;
      if (!query) return true;
      const project = (Array.isArray(options.projects) ? options.projects : []).find(item => item.id === task.projectId);
      const domain = (Array.isArray(options.domains) ? options.domains : []).find(item => item.id === task.area);
      const haystack = [
        task.title, task.description, task.priority, task.status, taskLane,
        ...(Array.isArray(task.tags) ? task.tags : []),
        project?.name || '', domain?.name || ''
      ].join(' ').toLocaleLowerCase('fa');
      return haystack.includes(query);
    });

    const sort = options.sort || 'updated_desc';
    const priority = task => PRIORITY_WEIGHT[task.priority] ?? 1;
    result = result.slice().sort((a, b) => {
      if (sort === 'manual') return compareLaneOrder(a, b);
      if (sort === 'due_asc') {
        const ad = a.due || '9999-12-31', bd = b.due || '9999-12-31';
        return ad.localeCompare(bd) || String(a.time || '').localeCompare(String(b.time || ''));
      }
      if (sort === 'priority_desc') return priority(a) - priority(b) || String(a.due || '9999').localeCompare(String(b.due || '9999'));
      if (sort === 'created_asc') return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
      if (sort === 'title_asc') return String(a.title || '').localeCompare(String(b.title || ''), 'fa');
      return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));
    });
    return result;
  }

  function historyLabel(action) {
    return ({
      created: 'ثبت کار',
      updated: 'ویرایش کار',
      moved: 'تغییر جایگاه',
      status_changed: 'تغییر وضعیت',
      completed: 'تکمیل کار',
      reopened: 'بازگشایی کار',
      deleted: 'حذف کار',
      recurrence_created: 'ساخت نوبت بعدی'
    })[action] || 'تغییر کار';
  }

  return Object.freeze({
    LANES, STATUSES, RECURRENCES, normalizeTags, normalizeTask,
    canMoveToLane, sortLaneTasks, reorderWithinLane, compareLaneOrder,
    nextOccurrenceDate, diffTask, filterTasks, historyLabel
  });
});
