# K18OS — Phase 3: Core Architecture & Data Foundation

Status: implementation and automated verification completed. GitHub Actions run 124 passed on code commit 92971e8f441a95182cbbcf7282a4ad51b67b4a81. Runtime architecture retained: Vanilla JavaScript, browser localStorage, Vercel Function + private Blob snapshot, Node 22.

## Architecture boundaries

- App Shell: HTML, view switching, navigation, responsive behavior and modal lifecycle.
- Product modules: Home, Execution, Projects, Time, Domains, Hub, Reviews/Notes, Exam and Settings.
- Core domain helpers: Jalali/date utilities, task/event normalization and queue-limit normalization in core.js.
- Data foundation: versioned workspace schema, validation, additive migration, backup envelope and local storage adapter in data-layer.js.
- UI orchestration: app.js calls the data layer; it does not define a second persistence format.
- Cloud transport: api/state.js and private Vercel Blob remain remote snapshot transport with ETag preconditions, not a multi-user database.
- PWA: manifest and service worker cache the canonical app shell, including data-layer.js.

## Versioned workspace schema

Current schema version: 5. Migration v0–v4 to v5 is additive and idempotent; unknown future versions are rejected.

Workspace fields: schemaVersion; createdAt/updatedAt; tasks; projects; user-entered domains; events/time blocks; reviews; notes; teams; exam configuration/subjects/study logs; and allowlisted __k18osLocalData preferences/notification payloads.

Task: stable id, title, lane (inbox/now/next/someday/done), done, completedAt, optional due/time/priority/area/projectId and timestamps. Existing optional fields are preserved.

Project: stable id, name, status, area, description, optional repository/demo URLs, next action, deliverables and phases. Phase: stable id, title, status, order, optional start/end dates, dependency IDs and deliverables. Project progress cannot be calculated until deliverables/milestones and acceptance states are persisted and traceable.

Event/TimeBlock: stable id, title, date (YYYY-MM-DD), time (HH:mm), duration, recurrence/end date, teamId and optional task/project references. Date values remain local-calendar values; UTC conversion must not shift the selected date.

Domain Entry: stable id, taxonomy domainId or custom category, user-entered status/priority/notes and timestamps. Missing fields do not imply a score.

Settings: theme, notification preferences and quiet hours are app preferences; browser permission is controlled by the browser. Existing allowlisted local values continue through __k18osLocalData.

## Data access and migration

- UI reads/writes the primary workspace through the single localStore adapter in data-layer.js.
- Cloud hydration and import pass through normalizeWorkspace.
- Backup export emits app identity, schemaVersion, exportedAt and data.
- Import validates JSON, app identity, schema, required collections, collection types, duplicate IDs and file size before confirmation.
- Replacement requires explicit user confirmation; invalid input cannot mutate live state.
- Local storage remains source of truth offline; cloud sync may fail independently.
- v5 migration stamps schemaVersion without dropping user content; core normalization retains deterministic queue behavior.
- Future schema versions fail closed.

## Validation and error handling

Reject non-object workspaces, invalid/future schema versions, malformed collections and duplicate IDs in backup input. Preserve unknown user fields and optional future-compatible project phase data. Keep migration idempotent. Local write errors remain caught by persist() and surface recovery/export guidance. Cloud failure does not roll back local save. No secrets are included in fixtures/tests.

## Automated verification

Tests cover the twelve-domain registry, no-seed guarantee, v4-to-v5 migration, idempotency, future-version rejection, backup round-trip, wrong-app/malformed backup rejection, duplicate IDs, local adapter behavior and malformed collections. Existing core, notification and PWA tests remain in the suite.

## Phase 3 exit gate

- [x] Explicit schema version and migration tests.
- [x] Central workspace normalization.
- [x] Data layer owns primary local workspace read/write/clear.
- [x] Additive, idempotent v0–v4 migration preserving user records.
- [x] Future schemas and invalid imports fail closed.
- [x] Versioned export/import envelope and confirmation before replacement.
- [x] Data layer loaded in app shell and included in service-worker cache/build.
- [x] Full build verification passed in GitHub Actions run 124 (Verify canonical source and interactions).

Production cloud health, browser E2E and Android device acceptance are separate release gates.
