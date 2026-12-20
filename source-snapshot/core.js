/* K18OS Core — dependency-free date, calendar and data helpers. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.K18Core = api;
})(/** @type {any} */ (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
  const jalaliFormatter = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', {
    year: 'numeric', month: 'numeric', day: 'numeric'
  });

  function localISO(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function fromISO(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    if (!match) return null;
    const [, year, month, day] = match.map(Number);
    const date = new Date(year, month - 1, day, 12, 0, 0, 0);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
  }

  function addDays(date, count) {
    const result = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
    result.setDate(result.getDate() + count);
    return result;
  }

  function jalaliParts(date) {
    const parts = Object.fromEntries(jalaliFormatter.formatToParts(date).map(p => [p.type, p.value]));
    return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) };
  }

  function jalaliMonthDays(anchor) {
    const current = jalaliParts(anchor);
    let first = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate(), 12);
    for (let i = 0; i < 32; i++) {
      const previous = addDays(first, -1);
      const p = jalaliParts(previous);
      if (p.year !== current.year || p.month !== current.month) break;
      first = previous;
    }
    const days = [];
    for (let i = 0; i < 32; i++) {
      const date = addDays(first, i);
      const p = jalaliParts(date);
      if (p.year !== current.year || p.month !== current.month) break;
      days.push({ date, iso: localISO(date), ...p });
    }
    return { year: current.year, month: current.month, first, days };
  }

  function saturdayWeek(anchor) {
    const date = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate(), 12);
    const offset = (date.getDay() + 1) % 7;
    const first = addDays(date, -offset);
    return Array.from({ length: 7 }, (_, index) => addDays(first, index));
  }

  function parseTime(value) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || ''));
    if (!match) return 9 * 60;
    const hour = Math.max(0, Math.min(23, Number(match[1])));
    const minute = Math.max(0, Math.min(59, Number(match[2])));
    return hour * 60 + minute;
  }

  function formatTime(minutes) {
    const total = Math.max(0, Math.min(1439, Math.round(Number(minutes) || 0)));
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  function faDigits(value) {
    return String(value ?? '').replace(/\d/g, digit => PERSIAN_DIGITS[Number(digit)]);
  }

  // Assigns side-by-side lanes to intersecting events; events outside the visible
  // time range remain in the data model and are not silently discarded.
  function layoutOverlappingEvents(events) {
    const sorted = events.map(event => ({ ...event, _start: parseTime(event.time), _end: parseTime(event.time) + Math.max(15, Number(event.duration) || 60) }))
      .sort((a, b) => a._start - b._start || a._end - b._end);
    const result = [];
    let cursor = 0;
    while (cursor < sorted.length) {
      const cluster = [sorted[cursor]];
      let clusterEnd = sorted[cursor]._end;
      let next = cursor + 1;
      while (next < sorted.length && sorted[next]._start < clusterEnd) {
        cluster.push(sorted[next]);
        clusterEnd = Math.max(clusterEnd, sorted[next]._end);
        next++;
      }
      const laneEnds = [];
      for (const event of cluster) {
        let lane = laneEnds.findIndex(end => end <= event._start);
        if (lane === -1) lane = laneEnds.length;
        laneEnds[lane] = event._end;
        result.push({ ...event, lane, laneCount: 0 });
      }
      const count = Math.max(1, laneEnds.length);
      for (let i = result.length - cluster.length; i < result.length; i++) result[i].laneCount = count;
      cursor = next;
    }
    return result;
  }

  function normaliseTask(task) {
    const source = task && typeof task === 'object' ? task : {};
    const requestedLane = ['inbox', 'now', 'next', 'someday', 'done'].includes(source.lane) ? source.lane : 'inbox';
    const done = Boolean(source.done || requestedLane === 'done' || source.status === 'done');
    const lane = done ? 'done' : requestedLane;
    const statuses = ['todo', 'in_progress', 'blocked', 'done'];
    const status = done ? 'done' : statuses.includes(source.status) ? source.status : 'todo';
    const tagsSource = Array.isArray(source.tags) ? source.tags : String(source.tags || '').split(/[,،;|\n]+/);
    const tags = [];
    const seenTags = new Set();
    for (const value of tagsSource) {
      const tag = String(value || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      const key = tag.toLocaleLowerCase('fa');
      if (!tag || seenTags.has(key) || tags.length >= 12) continue;
      seenTags.add(key); tags.push(tag);
    }
    const recurrences = ['none', 'daily', 'weekly', 'monthly'];
    // Manual priority is an explicit rank the owner sets inside a lane. It is not
    // a capacity rule: any number of tasks may sit in NOW, NEXT or SOMEDAY and the
    // owner decides the order. A missing rank stays null so legacy records fall
    // back to their last-change time until the first manual move freezes the list.
    const rank = Number(source.order);
    return {
      ...source,
      id: String(source.id || ''),
      title: String(source.title || '').trim(),
      lane,
      done,
      status,
      order: Number.isInteger(rank) && rank >= 0 ? rank : null,
      priority: ['بالا', 'متوسط', 'پایین'].includes(source.priority) ? source.priority : 'متوسط',
      due: fromISO(source.due) ? source.due : '',
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(source.time || '')) ? source.time : '',
      area: String(source.area || ''),
      projectId: String(source.projectId || ''),
      tags,
      repeat: recurrences.includes(source.repeat) ? source.repeat : 'none',
      repeatUntil: fromISO(source.repeatUntil) && source.due && source.repeatUntil >= source.due ? source.repeatUntil : '',
      completedAt: source.completedAt || source.completed || null
    };
  }

  function validTimeZone(value) { try { return typeof value === 'string' && Boolean(value) && Boolean(new Intl.DateTimeFormat('en', { timeZone: value })); } catch { return false; } }
  function systemTimeZone() { try { const value = Intl.DateTimeFormat().resolvedOptions().timeZone; return validTimeZone(value) ? value : 'UTC'; } catch { return 'UTC'; } }

  function normaliseEvent(event, teams = []) {
    const validTeam = teams.some(team => team.id === event.teamId);
    const fallbackTeam = teams.find(team => team.id === 'personal')?.id || teams[0]?.id || 'personal';
    const duration = Math.max(15, Math.min(720, Number(event.duration) || 60));
    const date = fromISO(event.date) ? event.date : localISO();
    const requestedWeekly = event.repeat === 'weekly';
    const hasRepeatEnd = Boolean(String(event.repeatUntil || '').trim());
    const validRepeatEnd = hasRepeatEnd && Boolean(fromISO(event.repeatUntil)) && event.repeatUntil >= date;
    const repeat = requestedWeekly && (!hasRepeatEnd || validRepeatEnd) ? 'weekly' : 'none';
    const repeatUntil = repeat === 'weekly' && validRepeatEnd ? event.repeatUntil : '';
    return {
      ...event,
      id: String(event.id || ''),
      title: String(event.title || '').trim(),
      date,
      time: /^\d{2}:\d{2}$/.test(String(event.time || '')) && Number(event.time.slice(0, 2)) < 24 && Number(event.time.slice(3, 5)) < 60 ? event.time : '09:00',
      duration,
      repeat,
      repeatUntil,
      teamId: validTeam ? event.teamId : fallbackTeam,
      timeZone: validTimeZone(event.timeZone) ? event.timeZone : systemTimeZone(),
      dstDisambiguation: ['earlier','later'].includes(event.dstDisambiguation) ? event.dstDisambiguation : 'ask'
    };
  }

  function eventOccursOn(event, isoDate) {
    if (!event || !fromISO(event.date) || !fromISO(isoDate) || isoDate < event.date) return false;
    if (isoDate === event.date) return true;
    if (event.repeat !== 'weekly' || (event.repeatUntil && (!fromISO(event.repeatUntil) || isoDate > event.repeatUntil))) return false;
    const start = Date.parse(event.date + 'T00:00:00Z');
    const current = Date.parse(isoDate + 'T00:00:00Z');
    if (!Number.isFinite(start) || !Number.isFinite(current)) return false;
    const days = Math.round((current - start) / 86400000);
    return days > 0 && days % 7 === 0;
  }

  function normaliseState(raw, defaults) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const teams = Array.isArray(source.teams) && source.teams.length ? source.teams : defaults.teams.map(team => ({ ...team }));
    const merged = { ...defaults, ...source, teams };
    merged.tasks = (Array.isArray(source.tasks) ? source.tasks : []).map(normaliseTask).filter(task => task.title);
    // V6.1.6: the owner prioritises by hand. Imported workspaces keep every task in
    // the lane it was written to — nothing is silently demoted to NEXT or SOMEDAY
    // because a fixed capacity was full.
    merged.projects = Array.isArray(source.projects) ? source.projects : defaults.projects.map(project => ({ ...project }));
    merged.domains = Array.isArray(source.domains) ? source.domains : defaults.domains.map(domain => ({ ...domain }));
    merged.events = (Array.isArray(source.events) ? source.events : []).map(event => normaliseEvent(event, teams)).filter(event => event.title);
    merged.timeBlocks = Array.isArray(source.timeBlocks) ? source.timeBlocks : [];
    merged.reviews = Array.isArray(source.reviews) ? source.reviews : [];
    merged.domainEntries = Array.isArray(source.domainEntries) ? source.domainEntries : (Array.isArray(defaults.domainEntries) ? defaults.domainEntries : []);
    merged.notes = Array.isArray(source.notes) ? source.notes : [];
    merged.taskHistory = Array.isArray(source.taskHistory) ? source.taskHistory : [];
    // Master plans are additive: a workspace written by an older schema simply
    // has no plans and must not fail to load because of the missing collection.
    merged.plans = Array.isArray(source.plans) ? source.plans : (Array.isArray(defaults.plans) ? defaults.plans : []);
    return merged;
  }

  return {
    localISO, fromISO, addDays, jalaliParts, jalaliMonthDays, saturdayWeek,
    parseTime, formatTime, faDigits, layoutOverlappingEvents,
    normaliseTask, normaliseEvent, eventOccursOn, normaliseState, validTimeZone, systemTimeZone
  };
});
