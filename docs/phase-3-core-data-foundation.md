# K18OS — Phase 3: Core Architecture & Data Foundation

Status: implementation and automated verification completed. GitHub Actions run 131 passed on runtime/test commit f83adbf7e086370410031d481c386b3f0bdff842: 55 tests passed, 0 failed, including production build/artifact assertions. This phase is complete at the code/CI gate; Vercel Preview authorization and production release remain separate.

## Existing architecture retained

- Runtime: Vanilla JavaScript, HTML and CSS; Node.js 22 build/test.
- Routing: internal view switching in app.js with nine view IDs; no router framework is introduced.
- State: one in-memory workspace state in app.js; Core.normaliseState is the canonical task/event/state normalization helper.
- Core: date/Jalali, task/event normalization and queue overflow rules in core.js.
- Data: schema validation/migration, repository adapters, settings schema, backup envelope and Home calculations in data-layer.js.
- UI: app.js consumes normalized state and pure Home metrics; charts.js owns visualization models/layout.
- Local workspace: localStorage adapter, local-first writes.
- Settings: separate versioned settings document (k18os.settings.v1), with legacy theme/notification keys retained for compatibility.
- Cloud: Vercel Function + private Blob snapshot with ETag preconditions; cloud is a transport layer, not a multi-user database.
- PWA: service worker caches data-layer.js with the canonical app shell.

## Workspace schema v5

All workspace records are JSON-compatible. Stable IDs are required for tasks, projects, phases, events, domains and teams. Unknown optional fields are preserved by normalization.

### Task

Required: id, title, lane, done. Lane is one of inbox/now/next/someday/done. Optional: completedAt, previousLane, due (local ISO date), time (HH:mm), priority, area/domain, projectId, url, createdAt, updatedAt. Core normalizes invalid lanes and records completion state; queue repair preserves all tasks and demotes overflow deterministically.

### Project and Phase

Project required: id, name, status. Status: active/paused/idea/done. Optional: kind, area, desc, stack, next, repositoryUrl, demoUrl, url, deliverables, phases, timestamps.

Phase required: id, title, status, order. Status: planned/active/blocked/done. Optional: startDate, endDate, dependencies (stable phase IDs) and deliverables. Missing legacy phase status/order/dependency/deliverable arrays migrate to planned/index/empty arrays. Project progress is not calculated until deliverables and acceptance states are persisted and traceable.

### Event / TimeBlock

Required: id, title, date (valid local YYYY-MM-DD), time (HH:mm), duration (15–720 minutes), teamId. Optional: repeat (none/weekly), repeatUntil, taskId, projectId and timestamps. Core validates Jalali/ISO date boundaries and recurrence; date values remain local-calendar values and are not silently shifted through UTC.

### Domain Entry

Required: id and name. Optional: taxonomy id/category, desc, scope, status, priority, notes, createdAt and updatedAt. The twelve-domain registry is metadata; user records are never seeded. Missing fields are Unknown, not a zero score.

### Settings schema v1

Separate from the workspace schema and persisted under k18os.settings.v1. Fields: schemaVersion, theme (turquoise/midnight/lime/light), notifications.enabled, categories (seven category booleans), priorities (0–100), dailyCheckinTime (HH:mm), weeklyReviewDay (0–6), quietHours (enabled/start/end), and channels (inApp/browser). Existing legacy keys remain readable during migration and cloud sync. Browser permission itself is browser-owned and is not represented as a granted app preference.

## Repository/data access and migration

- app.js uses one localStore adapter for primary workspace read/write/clear; cloud hydration also writes through it.
- settings.js uses createSettingsStore; notification preferences are normalized against the same Settings schema and mirrored to the versioned settings document.
- v0–v4 workspace migration to v5 is additive and idempotent. Existing project status defaults to idea only when missing; optional phase metadata receives safe defaults. No user records are seeded or dropped by migration.
- Backup import validates JSON, app identity, envelope and workspace schema versions, required collections, collection types, stable IDs, entity fields, duplicate IDs and 5 MiB size before state mutation.
- Future schemas and malformed payloads fail closed.
- Local write errors preserve the current in-memory data and trigger safe export/recovery guidance.
- Cloud hydration is normalized before use; failed cloud writes do not roll back successful local writes.

## Calculation and UI boundaries

Data.calculateHomeMetrics is a pure function. It owns the source-derived counts, focus-ratio formula, task/project distributions, upcoming commitments, domain priority ordering and system-health counts. app.js renders those values; it does not independently recalculate Home KPIs. charts.js remains responsible for visualization models and geometry, not inventing data.

## Error, logging and empty-state behavior

- Storage operations return/throw explicit errors; persist() catches write failures and provides export guidance.
- Cloud errors are logged and update local/cloud status without discarding local records.
- Runtime exceptions are logged without exposing private payloads in user-facing UI.
- Empty states use the shared empty() renderer and remain tied to actual record counts.
- Invalid import never changes current state; destructive reset/replacement requires confirmation.

## Automated verification

The test suite covers twelve-domain registry/group mapping, no-seed guarantee, v4→v5 migration, project phase normalization, future-schema rejection, strict entity validation, settings normalization/storage, Home metric formulas, backup envelope/duplicate detection, local persistence across adapter recreation and malformed workspace rejection. Existing core, notification, PWA and source-regression tests remain active.

## Phase 3 exit gate

- [x] Existing state management and internal routing documented and retained.
- [x] Versioned schemas defined for Task, Project, Phase, Event/TimeBlock, Domain Entry and Settings.
- [x] Repository/data access layer owns workspace and settings persistence.
- [x] Additive migration and strict validation are implemented.
- [x] Home calculation logic is separated from UI rendering.
- [x] Storage/cloud error behavior and shared empty states are defined.
- [x] Unit tests cover models, calculations, migration and persistence.
- [x] Full production build/test verification passed on runtime/test commit f83adbf7e086370410031d481c386b3f0bdff842 (run 131; 55/55 tests).

Production Vercel deployment, live cloud API health, browser E2E and Android device acceptance remain separate release gates.
