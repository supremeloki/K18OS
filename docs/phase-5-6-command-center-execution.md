# K18OS — Phases 5–6: Command Center & Execution Engine

Status: implementation integrated in the canonical `source-snapshot/` application. Automated CI acceptance is pending on the pull request for this branch. This document does not claim production deployment or physical Android acceptance.

## Phase 5 — Command Center & Analytics

### Implemented
- Home supports 7-, 30- and 90-day analysis windows. The selected window is passed into the pure `Data.calculateHomeMetrics` calculation.
- Period KPIs use task history and valid legacy timestamps with duplicate suppression: tasks created in the selected period, tasks completed in the selected period, and currently overdue still-open tasks.
- Daily completion trend uses real completion events and supports date-specific drill-down to the execution list.
- Project milestone progress counts only explicitly stored project phases and their `done` status. Projects without defined phases are excluded.
- Workload and project-status distributions, upcoming commitments, configured life-domain priorities, activity heatmap, domain/task/project Sankey and matrix visualizations use persisted workspace data.
- Home visualizations expose source-record drill-downs for task lanes, project statuses, tasks, events, domains and project milestones.
- KPI formulas and source records are documented in the Home UI.
- Time allocation is explicitly marked unavailable because the application does not yet record time-tracking data. No duration is inferred or fabricated.

### Phase 5 acceptance
- [x] Period selector updates the calculated date window.
- [x] Period creation/completion metrics use history with legacy fallback and duplicate protection.
- [x] Completion trend is daily and date-drillable.
- [x] Milestone progress is based only on persisted project phases.
- [x] Overdue count excludes completed tasks.
- [x] Time allocation remains unavailable until real time-tracking records exist.
- [x] Analytics links navigate to source entities or filtered views.

## Phase 6 — Execution Engine

### Implemented
- Dedicated `execution-engine.js` owns task normalization, queue capacity checks, recurrence date calculation, task diffs, filtering, sorting and history labels.
- Task records support lane, status, priority, due date/time, life-domain and project links, tags, external URL, description and recurrence (daily/weekly/monthly).
- NOW is capped at 3 active tasks; NEXT is capped at 5. Capacity is checked on save and on recurrence creation.
- Task operations include create, edit, move, status change, complete, reopen and delete.
- Completion history records timestamp/date and field changes. Reopening records a separate event.
- Recurring tasks create the next valid occurrence on completion, respecting the configured end date and moving to Inbox if the source lane has no capacity.
- Execution view supports text search across task metadata and related project/domain names, lane/status/due/date filters and deterministic sorting.
- Task detail form exposes recent history. Deleting projects/domains clears affected task references and records those changes.
- Workspace schema v6 stores task history. Older workspace migrations initialize history without inventing historical events.
- The engine is loaded before `app.js`, copied into the production artifact, included in the service-worker app shell and syntax-checked by the package verification script.

### Phase 6 acceptance
- [x] Execution Engine is a separate pure module with unit tests.
- [x] NOW/NEXT capacity rules are enforced.
- [x] Task create/edit/delete and status transitions are wired to persisted state.
- [x] Completion/reopen/delete/change history is persisted.
- [x] Recurrence produces the next occurrence only when valid and within the end date.
- [x] Search, filters and sorting are connected to the engine.
- [x] Schema v6 migration and validation cover task history.
- [x] Runtime, offline cache and production build include the execution engine.
- [ ] GitHub Actions CI for the final PR head must pass before declaring the phases verified.
- [ ] Production Vercel deployment and live acceptance remain separate release gates.
- [ ] Physical Android installation/acceptance remains separate from browser automation.

## Verification boundary
Implementation and source-level acceptance are recorded above. Final CI must validate syntax, unit tests, source regressions and the exact production artifact before the phases are formally closed. No Vercel settings or deployments are changed by this work.
