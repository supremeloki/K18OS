# K18OS — Phase 1: Product Contract & Acceptance Criteria

Status: product contract, user flows, domain dictionary, KPI dictionary and acceptance criteria completed against the audited repository and approved roadmap.

## Product contract

K18OS is a single-owner, Persian-first Personal Operating System for work, projects, learning, time and life commitments. The first release is a responsive Web App/PWA installable on Android; a native APK is not part of the first-release commitment. Local-first storage is the source of truth for immediate work; cloud snapshot sync is a separate transport and must never be reported healthy without live evidence.

Primary user jobs:
- Start the day with current focus, due commitments, inbox and risks.
- Capture work quickly, triage it, schedule it and record completion.
- Manage projects through status, phase, dependency, deliverable and next action.
- Plan university/learning and review actual study activity.
- Review life domains without invented scores.
- Run weekly review and turn decisions into next actions.
- Protect data with validated export, import and recovery.

## Persona and usage boundaries

Primary persona: one owner using the same workspace on Android and desktop, Persian RTL first, with work, study, personal projects and daily life in one operational view. There is no team-account, role-based access or multi-user collaboration promise in this release. Calendar teams are grouping labels, not user accounts.

## User flows

1. **Day start:** Home → inspect NOW (max 3), due commitments, inbox and health rows → open Execution or Calendar → update a task/event → return to Home and verify derived metrics.
2. **Capture to completion:** Execution → create task → enter title, area, lane, optional due/time/priority/link → validation enforces NOW/NEXT limits → complete task → completedAt is recorded → Home and notification engine reflect the change.
3. **Project lifecycle:** Hub/Projects → create project with name, status, area, description and next action → add tasks linked to it → define phases/deliverables when available → update phase/status → progress may be reported only from accepted deliverables.
4. **Weekly review:** Hub → Reviews/Notes → compare planned work with completed records → record decisions and unresolved risks → convert each accepted decision into a task with an owner/date.
5. **Recovery:** Settings → export JSON → keep the file outside browser storage → choose import → validate app/schema/collections/IDs/size → confirm replacement → normalize/migrate → persist locally → verify records after reload. Invalid input must leave the current workspace untouched.

## Product-level Data Dictionary

| Entity | Required fields | Optional fields | Owner / source |
|---|---|---|---|
| Task | id, title, lane, done | completedAt, previousLane, due, time, priority, area, projectId, url, timestamps | Execution; local workspace |
| Project | id, name, status | kind, area, desc, stack, next, repository/demo URLs, deliverables, phases | Projects; local workspace |
| Phase | id, title, status, order | startDate, endDate, dependencies, deliverables | nested under Project; no inferred progress |
| Event / TimeBlock | id, title, date, time, duration, teamId | repeat, repeatUntil, taskId, projectId | Calendar/Time; local date and time |
| Domain Entry | id, name | desc, scope, status, priority, notes, taxonomy id | Domains; user-entered record only |
| Settings | schemaVersion, theme, notifications | categories, priorities, check-in time, weekly review day, quiet hours, channels | Settings; separate versioned local document |

Unknown optional fields remain absent/Unknown; the app must not manufacture values. Browser permission is browser-owned and is not equivalent to the app's browser-notification channel preference.

## Capability input/output/error contracts

| Capability | Input | Output | Failure behavior | Acceptance |
|---|---|---|---|---|
| Execution | task title, lane, optional area/due/time/priority | persisted task and queue position | reject or explain cap/validation error; preserve record | NOW<=3, NEXT<=5; completion timestamp recorded |
| Projects | name, status, area, next action and optional deliverables | project record and linked next action | invalid status/required field reported; no fake progress | project appears in correct status and can be reopened |
| Calendar | local date, time, duration, recurrence, team | event/time block and agenda slot | invalid date/time/repeat rejected or normalized visibly | reload preserves date; overlap is visible, not dropped |
| Domains | selected taxonomy/custom domain and user-entered fields | domain record and priority view | missing data remains Unknown; no fabricated score | record appears only after user saves it |
| Notifications | source event/task, category, preference and browser permission | deduplicated in-app notification; optional browser notification | denied permission disables browser channel without disabling local records | dedupe and quiet-hours behavior covered by tests |
| Reviews/Notes | text, date, decision and follow-up | saved review/note and actionable tasks | invalid/empty submission is explained; draft is not reported saved | record remains after reload |
| Settings/Data | theme/preferences or backup file | versioned preference or validated restore | unsupported schema, blocked storage or invalid file fails safely | no mutation before validation/confirmation; restart preserves data |

## Five-destination navigation contract

The mobile bottom navigation has exactly five destinations, in order:
1. Home — Command Center and analytics.
2. Execution — inbox, NOW, NEXT, SOMEDAY and done.
3. Hub — directory for secondary modules.
4. Calendar — Jalali calendar, events and task deadlines.
5. Settings — theme, notification controls, data controls, install and diagnostics.

Projects, Domains, Exam, Reviews/Notes and secondary modules remain reachable through Hub or contextual links, never as extra bottom-nav items.

## Twelve Life Domains — canonical dictionary

The stable IDs and Persian names below are taken from the repository's twelve legacy domain definitions. The group column follows the current ten-category Hub mapping; groups do not merge or rename domain IDs. Registry entries are metadata only and never seed user records.

| ID | Name | Hub group | Scope | User inputs | Expected outputs |
|---|---|---|---|---|---|
| career | مسیر حرفه‌ای و شغل | career | هویت حرفه‌ای، درآمد، فرصت‌ها و رشد شغلی | نقش، مهارت، فرصت، رزومه/نمونه‌کار، موعد | اقدام بعدی شغلی، شواهد دستاورد، تصمیم و پیگیری |
| ai | مهندسی هوش مصنوعی | technology | مهارت، معماری، پیاده‌سازی و انتشار محصول هوشمند | مسئله، داده، معیار، معماری، نتیجه آزمایش، استقرار | تصمیم فنی، آزمایش تکرارپذیر، تحویل ارزیابی‌پذیر، ریسک بعدی |
| products | محصولات و کسب‌وکارها | career | محصول، مشتری، تیم، تحویل و عملیات | کاربر/مسئله، فرضیه، نیازمندی، مسئول، تحویل‌دادنی، بازخورد | تصمیم محصولی، فاز بعد، شواهد پذیرش/انتشار، مانع |
| education | دانشگاه و پژوهش | education | تحصیل، مبانی، مقاله، کنفرانس و گواهی | درس، نیم‌سال، تکلیف، منبع، مقاله، مهلت | برنامه مطالعه/تحویل، وضعیت درس، خروجی پژوهشی |
| legal | امور حقوقی و اداری | legal | ثبت مدارک، موعدها، مکاتبات و اقدامات رسمی | موضوع، مرجع، سند، شماره پیگیری، مهلت، پاسخ | اقدام بعدی، مدارک ناقص، تاریخچه پیگیری مستند |
| health | سلامت و آمادگی جسمانی | health | سلامت عمومی، آمادگی، انرژی و پیگیری حرفه‌ای | فعالیت، خواب، تغذیه، ریکاوری، اندازه‌گیری، توصیه متخصص | روند داده‌محور، برنامه فعالیت/ریکاوری، سؤال برای متخصص؛ نه تشخیص خودکار |
| finance | مالی و دارایی | finance | جریان نقدی، بدهی، بودجه و دارایی | مبلغ/واحد، تاریخ، درآمد/هزینه/بدهی، سررسید، سند | جریان نقدی، تعهد و سررسید، انحراف بودجه و تصمیم |
| relationships | روابط و خانواده | relationships | کیفیت ارتباط، گفت‌وگو، تعهد و زمان مشترک | تعامل، توافق، موضوع پیگیری، زمان و یادداشت غیرحساس داوطلبانه | گفت‌وگو/پیگیری بعدی، تعهد روشن، مرز یا تصمیم؛ بدون امتیاز خودکار |
| personal | زندگی شخصی و ذهن | life | جهت زندگی، آرامش، عادت‌ها و تصمیم‌های فردی | هدف، ارزش، تصمیم، عادت، مانع و تاریخ مرور | تصمیم روشن، اقدام بعدی، عادت قابل پیگیری |
| network | شبکه و حضور دیجیتال | relationships | اعتبار حرفه‌ای، انتشار، ارتباط و جامعه | پلتفرم، پروفایل، محتوا، ارتباط، بازخورد | به‌روزرسانی حضور، محتوای منتشرشده، پیگیری حرفه‌ای |
| learning | یادگیری و گواهی‌ها | skills | برنامه یادگیری، ارزیابی مهارت و شواهد توانمندی | مهارت هدف، دوره، منبع، تمرین، زمان، ارزیابی | شواهد مهارت، برنامه تمرین بعدی، گواهی/خروجی قابل راستی‌آزمایی |
| operations | زندگی روزمره و عملیات | life | کارهای کوچک، تکرارشونده و تعهدهای روزانه | کار، قرار، تکرار، موعد، وضعیت انجام | چک‌لیست تکمیل‌شده، یادآور/time block، اقدام بعدی |

Every domain record must distinguish user-entered facts from inference. Empty domain means Unknown/unreviewed, not a zero score. Health and relationship records must not become diagnostic or automated judgments.

## Home KPI dictionary — actual source and formula

The Home currently renders the following metrics and charts. Their calculations now live in the pure Data.calculateHomeMetrics function; the UI only formats and renders the result.

| KPI / visualization | Source | Formula | Interpretation / empty rule |
|---|---|---|---|
| NOW | tasks.lane/done | count(open task where lane=now) | current focus; hard cap 3 |
| Completed today | tasks.done/completedAt | count(done=true and completedAt=local today) | completed records today; zero is real zero |
| Inbox | tasks.lane/done | count(open task where lane=inbox) | untriaged records |
| Open tasks | tasks.done | count(task where done=false) | all unfinished tasks |
| Focus ratio | tasks.completedAt + tasks.lane | doneToday / (doneToday + openNow) × 100; null if denominator=0 | existing snapshot indicator only; not planned-task completion or productivity |
| Active projects | projects.status | count(status=active) | active project records |
| Tracked domains | domains.status/priority/notes | count(domain with at least one non-empty user-entered field) | no record means Unknown/unreviewed |
| Notes/reviews | notes + reviews | count(notes)+count(reviews) | recorded items |
| Task category distribution | tasks.area + domains.id | count(task) grouped by its life domain, completed tasks included so a slice matches its drill-down list; tasks with no area (or a deleted domain) under «بدون حوزه» | donut; drill-down opens Execution filtered by that domain; no tasks → no-data state |
| Queue distribution | tasks.lane/done | counts across inbox/NOW/NEXT/SOMEDAY/done (kept in metrics for the sidebar and tests, no longer the Home donut) | lane counts; no tasks → zeros |
| Project distribution | projects.status | counts across active/paused/idea/done | donut; no projects → no-data state |
| Upcoming commitments | tasks.due + events.date | next 4 open tasks with due>=today + next 4 events with date>=today; merge, sort by date, show first 5 | overdue tasks are handled by Notifications, not silently mixed here |
| Domain priority | domains.status/priority/notes | configured domains sorted high/medium/low, show first 6 | no configured domains → empty state |
| System health | tasks.area + projects.status + events + notes/reviews | unassigned open tasks; paused projects; total events; notes+reviews | counts only; not an overall health score |

Charts and derived ratios must expose source and period. A zero denominator renders —. Activity/heatmap/Sankey visualizations must use tasks, exam study logs, domains and projects actually stored. No sample data, fake trend arrows, fake percentages or inferred project completion are allowed.

## Execution contract

- NOW: maximum 3 incomplete tasks.
- NEXT: maximum 5 incomplete tasks.
- Inbox and SOMEDAY are not limited by these caps.
- Completion records completedAt; reopening restores previous lane when available.
- Migration preserves all tasks and deterministically demotes overflow: NOW overflow to NEXT while capacity remains, then SOMEDAY; NEXT overflow to SOMEDAY.
- No operation may silently drop a task to satisfy a queue cap.

## Empty, loading, error, offline and permission states

- Empty: explain what is absent and provide the relevant create/capture action. No placeholder data or fabricated KPI.
- Loading: only for a real async operation; always have timeout/retry or cancellation behavior.
- Error: identify the operation at a safe level, preserve local data, log technical detail without exposing private payloads, and provide retry/export guidance.
- Offline: local CRUD remains available; cloud sync is visibly pending/unavailable and retries after reconnect.
- Permission: browser notification permission is separate from in-app preference; denied/unsupported/insecure-context states are explicit.
- Success: confirm only after the host/storage/network operation actually succeeds.

## Settings, notifications and MVP boundary

Settings include theme (turquoise/midnight/lime/light), notification categories/priorities, daily check-in time, weekly review day, quiet hours, in-app/browser channels, storage/sync status, JSON export/import, reset confirmation, PWA install and version/diagnostics. Browser permission is owned by the browser, not an app boolean. Closed-app push is not promised.

MVP: local-first execution, projects, Jalali calendar/events, domains, reviews/notes, data-backed Home, theme/notifications, validated JSON backup/restore, PWA and recovery. Post-MVP: native APK, multi-user accounts, complex backend/microservices, autonomous AI mutation, guaranteed closed-app push and conflict-free multi-device sync beyond the current snapshot model.

## Acceptance criteria

- [x] Persona, primary jobs and five core user flows are defined.
- [x] Five bottom-nav destinations and Hub routing are defined.
- [x] Twelve canonical domain IDs/names/scopes/inputs/outputs match the legacy taxonomy and Hub groups.
- [x] Each visible Home KPI/chart has a data source, formula and empty-state rule.
- [x] NOW/NEXT limits and deterministic overflow are defined and core-tested.
- [x] Empty/loading/error/offline/permission states and success semantics are explicit.
- [x] Theme/notification/settings behavior and MVP/post-MVP boundary are defined.
- [x] Data dictionary and import/export acceptance rules are defined.

Phase 1 gate: passed.
