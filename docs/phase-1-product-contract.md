# K18OS — Phase 1: Product Contract & Acceptance Criteria

Status: completed against the audited repository baseline. Scope: single-owner, Persian-first personal operating system; first release is responsive Web App/PWA, not native APK.

## Product contract and primary jobs

K18OS is the operational workspace for turning commitments into executable work and reviewing outcomes. It combines daily execution, projects, time, learning and life-domain records without fabricating progress. It is local-first and single-owner; cloud persistence is a sync transport, not a multi-user account system.

Primary user jobs: start the day from NOW/deadlines/risks; capture and triage work; connect projects to phases, milestones and deliverables; plan using the Jalali calendar; review life domains without fake scores; export and restore complete backups.

## Navigation contract

The mobile bottom navigation has exactly five destinations, in order:
1. Home — daily command center and analytical summary.
2. Execution — inbox, NOW, NEXT, SOMEDAY and completed work.
3. Hub — secondary modules and life domains.
4. Calendar — Jalali calendar, events and task deadlines.
5. Settings — theme, notifications, data controls, install and diagnostics.

Projects, Domains, Reviews/Notes and Exam preparation remain reachable through Hub/contextual links. They do not become extra bottom-nav items.

## Twelve life-domain taxonomy

These stable IDs formalize the twelve legacy areas in the repository's migration map. Registry metadata must never create default personal records or imply a review has occurred.

| ID | Domain | Boundary | Hub group |
|---|---|---|---|
| career | مسیر حرفه‌ای و شغل | professional identity, employment, income and career growth | career |
| ai | مهندسی هوش مصنوعی | ML, AI systems, architecture, implementation and deployment | technology |
| products | محصولات و کسب‌وکارها | product discovery, users, delivery, teams and operations | career |
| education | دانشگاه و پژوهش | university study, papers, conferences and academic output | education |
| legal | امور حقوقی و اداری | official records, claims, correspondence and deadlines | legal |
| health | سلامت و آمادگی جسمانی | wellbeing, activity, sleep and recovery | health |
| finance | مالی و دارایی | income, expenses, obligations, savings and assets | finance |
| relationships | روابط و خانواده | close relationships, family, communication and boundaries | relationships |
| personal | زندگی شخصی و ذهن | personal direction, values, habits and decisions | life |
| network | شبکه و حضور دیجیتال | professional presence, publishing, communities and networking | relationships |
| learning | یادگیری و گواهی‌ها | structured skill development, courses and evidence | education |
| operations | زندگی روزمره و عملیات | recurring personal logistics, errands and maintenance | life |

Hub grouping is navigation convenience; the twelve IDs remain independently addressable. Existing user-created records and custom domains are preserved.

## Home KPI dictionary

All metrics derive from persisted workspace data. Each KPI exposes source and period. Missing data is Unknown/—, not an invented zero or percentage.

| KPI | Source | Formula | Empty interpretation |
|---|---|---|---|
| NOW count | tasks | open tasks with lane=now | zero means no current focus items |
| Inbox count | tasks | open tasks with lane=inbox | zero means no untriaged items |
| Completed today | tasks.completedAt | done=true and completedAt equals local ISO date | zero means no completion recorded today |
| Active projects | projects.status | status=active | zero means no active project records |
| Tracked domains | domains.status/priority/notes | count records with a non-empty user-entered field | no records means unknown/unreviewed |
| Notes and reviews | notes + reviews | count(notes)+count(reviews) | zero means no record exists |

Never calculate project completion percentage until deliverables/milestones and their acceptance states are persisted and traceable. Never show time allocation without actual time-block/event duration data. Ratios disclose numerator, denominator, period and source; zero denominator renders —. Charts link to their source records.

## Execution contract

- NOW: at most 3 incomplete tasks.
- NEXT: at most 5 incomplete tasks.
- SOMEDAY and inbox are not constrained by these caps.
- Completion moves a task to done and records completedAt; reopening restores previous lane when available.
- Import normalization preserves every task and deterministically demotes overflow: NOW overflow to NEXT while capacity remains, then SOMEDAY; NEXT overflow to SOMEDAY.
- The UI must explain rejected/demoted moves; never silently delete or hide tasks.

## State and settings contract

Empty: explain what is absent and provide a relevant create action. Loading: only for a real pending async operation, with timeout/recovery. Error: identify failed operation, preserve local data and provide retry/export guidance. Offline: local CRUD remains available; cloud sync is pending/unavailable and retries after reconnect. Permission: browser notification permission is separate from in-app preference. Success is confirmed only after the operation succeeds.

Settings cover theme, notification-category preferences, browser permission, local/cloud status, JSON export/import, reset confirmation, PWA installation and app/schema version. True closed-app background push is outside first-release guarantees. Import validates app identity, schema, required collections, duplicate IDs and size before confirmation. Invalid/future backups cannot mutate live state.

## MVP boundary

MVP: local-first execution, project records, Jalali calendar/events, life-domain records, notes/reviews, real Home metrics, settings/theme, validated backup/restore, PWA installability and recovery. Post-MVP: native APK, multi-user accounts, complex backend/microservices, autonomous AI mutation, guaranteed closed-app push and conflict-free sync beyond the current single-owner snapshot model.

## Acceptance criteria

- [x] Five bottom-nav destinations defined and aligned with the existing shell.
- [x] Twelve stable domain IDs defined without seeding personal records.
- [x] Home KPI sources, formulas and empty-state semantics specified.
- [x] NOW/NEXT caps and deterministic overflow behavior specified and covered by core tests.
- [x] Empty/loading/error/offline/permission and success semantics specified.
- [x] Version-aware import validation and confirmation-before-replacement specified and implemented.
- [x] MVP and post-MVP boundaries explicit.

Phase 1 gate: passed by the product contract, KPI dictionary, twelve-domain registry and automated acceptance checks in this change.
