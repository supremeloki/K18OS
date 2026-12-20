/* K18OS Master Plan — a life phase as a labelled container.
 *
 * A plan is deliberately independent from projects and domains: it is the
 * label a phase of life is filed under, and every record keeps its own
 * identity. Records point at a plan with planId (and optionally planPhaseId),
 * so removing a plan never deletes the work that belonged to it.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.K18Plans = api;
})(/** @type {any} */ (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  const PLAN_STATUSES = ['active', 'paused', 'done', 'archived'];
  const PHASE_STATUSES = ['planned', 'active', 'blocked', 'done'];
  const MAX_PHASES = 24;
  const MAX_TITLE = 120;
  const MAX_TEXT = 2000;

  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const text = value => String(value ?? '').trim();
  const validDate = value => {
    if (!value) return true;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
    if (!match) return false;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
    return date.getFullYear() === Number(match[1]) && date.getMonth() === Number(match[2]) - 1 && date.getDate() === Number(match[3]);
  };

  function normalizePhase(phase, index) {
    const source = isRecord(phase) ? phase : {};
    return {
      ...source,
      id: text(source.id) || 'phase-' + (index + 1),
      title: text(source.title),
      outcome: text(source.outcome),
      status: PHASE_STATUSES.includes(source.status) ? source.status : 'planned',
      order: Number.isInteger(source.order) ? source.order : index,
      startDate: validDate(source.startDate) ? text(source.startDate) : '',
      endDate: validDate(source.endDate) ? text(source.endDate) : ''
    };
  }

  function normalizePlan(plan, index = 0) {
    const source = isRecord(plan) ? plan : {};
    const phases = (Array.isArray(source.phases) ? source.phases : [])
      .slice(0, MAX_PHASES)
      .map(normalizePhase)
      .sort((a, b) => a.order - b.order)
      .map((phase, order) => ({ ...phase, order }));
    return {
      ...source,
      id: text(source.id) || 'plan-' + (index + 1),
      title: text(source.title),
      vision: text(source.vision),
      status: PLAN_STATUSES.includes(source.status) ? source.status : 'active',
      startDate: validDate(source.startDate) ? text(source.startDate) : '',
      endDate: validDate(source.endDate) ? text(source.endDate) : '',
      phases,
      createdAt: text(source.createdAt),
      updatedAt: text(source.updatedAt)
    };
  }

  function validatePlan(plan) {
    const normalized = normalizePlan(plan);
    const source = isRecord(plan) ? plan : {};
    const errors = [];
    if (!normalized.id) errors.push('شناسهٔ پلن لازم است.');
    if (!normalized.title) errors.push('عنوان پلن لازم است.');
    if (normalized.title.length > MAX_TITLE) errors.push('عنوان پلن بیش از حد بلند است.');
    if (normalized.vision.length > MAX_TEXT) errors.push('شرح پلن بیش از حد بلند است.');
    // Normalisation drops unparseable dates, so validation must inspect the raw
    // input too; otherwise a typo would be silently erased instead of reported.
    if (source.startDate && !validDate(source.startDate)) errors.push('تاریخ شروع پلن معتبر نیست.');
    if (source.endDate && !validDate(source.endDate)) errors.push('تاریخ پایان پلن معتبر نیست.');
    if (normalized.startDate && normalized.endDate && normalized.endDate < normalized.startDate) errors.push('پایان پلن نباید قبل از شروع آن باشد.');
    const ids = new Set();
    for (const phase of normalized.phases) {
      if (!phase.title) errors.push('هر فاز به یک عنوان نیاز دارد.');
      if (ids.has(phase.id)) errors.push('شناسهٔ فاز تکراری است: ' + phase.id);
      ids.add(phase.id);
      if (phase.startDate && !validDate(phase.startDate)) errors.push('تاریخ شروع فاز «' + phase.title + '» معتبر نیست.');
      if (phase.endDate && !validDate(phase.endDate)) errors.push('تاریخ پایان فاز «' + phase.title + '» معتبر نیست.');
      if (phase.startDate && phase.endDate && phase.endDate < phase.startDate) errors.push('پایان فاز «' + phase.title + '» قبل از شروع آن است.');
    }
    const rawPhases = Array.isArray(source.phases) ? source.phases : [];
    rawPhases.forEach((phase, index) => {
      const raw = isRecord(phase) ? phase : {};
      const label = text(raw.title) || ('#' + (index + 1));
      if (raw.startDate && !validDate(raw.startDate)) errors.push('تاریخ شروع فاز «' + label + '» معتبر نیست.');
      if (raw.endDate && !validDate(raw.endDate)) errors.push('تاریخ پایان فاز «' + label + '» معتبر نیست.');
    });
    return { valid: errors.length === 0, errors, plan: normalized };
  }

  function addPhase(plan, input) {
    const normalized = normalizePlan(plan);
    if (normalized.phases.length >= MAX_PHASES) throw new Error('حداکثر ' + MAX_PHASES + ' فاز برای یک پلن مجاز است.');
    const source = isRecord(input) ? input : {};
    const title = text(source.title);
    if (!title) throw new Error('عنوان فاز لازم است.');
    const phase = normalizePhase({
      ...source,
      id: text(source.id) || 'phase-' + Date.now().toString(36) + '-' + (normalized.phases.length + 1),
      title,
      order: normalized.phases.length
    }, normalized.phases.length);
    const result = validatePlan({ ...normalized, phases: normalized.phases.concat(phase) });
    if (!result.valid) throw new Error(result.errors.join('؛ '));
    return result.plan;
  }

  function setPhaseStatus(plan, phaseId, status) {
    if (!PHASE_STATUSES.includes(status)) throw new Error('وضعیت فاز نامعتبر است.');
    const normalized = normalizePlan(plan);
    const phase = normalized.phases.find(item => item.id === phaseId);
    if (!phase) throw new Error('فاز پیدا نشد.');
    phase.status = status;
    const result = validatePlan(normalized);
    if (!result.valid) throw new Error(result.errors.join('؛ '));
    return result.plan;
  }

  // A phase list is a sequence the owner controls, so reordering must be an
  // explicit operation that renumbers `order` for every phase afterwards.
  function movePhase(plan, phaseId, direction) {
    const step = direction === 'up' ? -1 : direction === 'down' ? 1 : 0;
    if (!step) throw new Error('جهت جابه‌جایی فاز نامعتبر است.');
    const normalized = normalizePlan(plan);
    const index = normalized.phases.findIndex(item => item.id === phaseId);
    if (index < 0) throw new Error('فاز پیدا نشد.');
    const target = index + step;
    if (target < 0 || target >= normalized.phases.length) return normalized;
    const phases = normalized.phases.slice();
    [phases[index], phases[target]] = [phases[target], phases[index]];
    const result = validatePlan({ ...normalized, phases: phases.map((item, order) => ({ ...item, order })) });
    if (!result.valid) throw new Error(result.errors.join('؛ '));
    return result.plan;
  }

  function removePhase(plan, phaseId) {
    const normalized = normalizePlan(plan);
    return validatePlan({ ...normalized, phases: normalized.phases.filter(item => item.id !== phaseId).map((item, index) => ({ ...item, order: index })) }).plan;
  }

  function linkedItems(workspace, planId) {
    const id = text(planId);
    const pick = key => (Array.isArray(workspace?.[key]) ? workspace[key] : []).filter(item => item && item.planId === id);
    return {
      tasks: pick('tasks'),
      projects: pick('projects'),
      domains: pick('domains'),
      events: pick('events'),
      notes: pick('notes'),
      timeBlocks: pick('timeBlocks')
    };
  }

  function phaseItemCounts(workspace, plan) {
    const counts = new Map();
    for (const phase of normalizePlan(plan).phases) counts.set(phase.id, 0);
    const items = linkedItems(workspace, plan?.id);
    for (const item of [...items.tasks, ...items.projects]) {
      if (item.planPhaseId && counts.has(item.planPhaseId)) counts.set(item.planPhaseId, (counts.get(item.planPhaseId) || 0) + 1);
    }
    return counts;
  }

  function planProgress(workspace, plan) {
    const normalized = normalizePlan(plan);
    const items = linkedItems(workspace, normalized.id);
    if (items.tasks.length) {
      const completed = items.tasks.filter(task => task.done === true || task.status === 'done').length;
      return { value: Math.round(completed / items.tasks.length * 100), completed, total: items.tasks.length, label: completed + ' از ' + items.tasks.length + ' کار', basis: 'tasks' };
    }
    if (normalized.phases.length) {
      const completed = normalized.phases.filter(phase => phase.status === 'done').length;
      return { value: Math.round(completed / normalized.phases.length * 100), completed, total: normalized.phases.length, label: completed + ' از ' + normalized.phases.length + ' فاز', basis: 'phases' };
    }
    if (items.projects.length) {
      let total = 0;
      let completed = 0;
      for (const project of items.projects) {
        for (const phase of Array.isArray(project.phases) ? project.phases : []) {
          for (const deliverable of Array.isArray(phase.deliverables) ? phase.deliverables : []) {
            total += 1;
            if (deliverable.status === 'done') completed += 1;
          }
        }
      }
      if (total) return { value: Math.round(completed / total * 100), completed, total, label: completed + ' از ' + total + ' خروجی', basis: 'deliverables' };
    }
    return { value: null, completed: 0, total: 0, label: 'کاری ثبت نشده', basis: 'none' };
  }

  function currentPhase(plan) {
    const phases = normalizePlan(plan).phases;
    return phases.find(phase => phase.status === 'active') || phases.find(phase => phase.status === 'planned') || phases[phases.length - 1] || null;
  }

  function activePlan(plans) {
    const list = Array.isArray(plans) ? plans.map(plan => normalizePlan(plan)) : [];
    return list.find(plan => plan.status === 'active') || list[0] || null;
  }

  return {
    PLAN_STATUSES,
    PHASE_STATUSES,
    MAX_PHASES,
    normalizePhase,
    normalizePlan,
    validatePlan,
    addPhase,
    setPhaseStatus,
    movePhase,
    removePhase,
    linkedItems,
    phaseItemCounts,
    planProgress,
    currentPhase,
    activePlan
  };
});
