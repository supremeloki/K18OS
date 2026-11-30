# K18OS — Phase 2: UX Information Architecture & Visual System

Status: screen inventory, interaction model, visual tokens and responsive specification completed against the current canonical UI and Phase 1 contract.

## App Shell and information architecture

Root shell: global header (view title, search, notification center and local/cloud status), persistent desktop sidebar, one active view, contextual back path and fixed five-item mobile navigation. Hub is the directory for secondary modules.

Mobile bottom navigation (fixed order): Home, Execution, Hub, Calendar, Settings. No sixth destination is permitted.

## Screen inventory and primary paths

| Screen | Entry path | Main content | Primary actions | Empty/error behavior |
|---|---|---|---|---|
| Home / Command Center | first launch / Home | date, NOW, completed today, inbox, focus ratio, active projects, open tasks, tracked domains, notes/reviews, health rows, task/project donuts, upcoming commitments, domain priorities and activity visualizations | open execution, project, calendar or domain record | no-data labels; no synthetic charts |
| Execution | bottom nav | inbox, NOW, NEXT, SOMEDAY, done and task details | create/edit/triage/complete/reopen/delete | explain queue caps and validation |
| Hub | bottom nav | categorized directory of secondary modules | open Projects, Domains, Exam, Reviews/Notes | empty category explanation |
| Projects | Hub/context link | project list, filters, status and next action | create/edit/status/delete; open related tasks | status-specific empty state |
| Domains | Hub/context link | twelve-domain registry and user-entered records | select domain, record status/priority/notes and next action | unreviewed is Unknown, not zero |
| Calendar / Time | bottom nav | Jalali month/week, event agenda, deadlines, teams | create/edit/delete event, navigate date/week | no event/task for selected date |
| Exam / Learning | Hub/context link | target date, subjects and study logs | configure exam, add study log | no target/log state |
| Reviews & Notes | Hub/context link | weekly review, note CRUD and history | create/edit/search/archive | no review/note state |
| Settings | bottom nav | themes, notification controls, data, install, diagnostics | set preferences, export/import/reset | permission and storage availability |

All screens have a defined entry route, contextual return route, focus order, empty state and applicable error state. No orphan view or dead-end control.

## Home analytical composition

1. Today/focus: NOW queue and completed-today records.
2. Operational snapshot: inbox, open tasks, active projects, tracked domains and notes/reviews.
3. Flow analytics: open-task distribution by life domain (drill-down to Execution filtered by domain) and project-status distribution.
4. Near-term commitments: due tasks and future events, sorted by local date.
5. Domain priority: configured domains only, ordered high/medium/low.
6. Alert/attention surface (design contract; implementation belongs to the later Home/Notifications phases): unread critical notifications, overdue tasks, today's due items and project blockers/paused status. Each alert shows severity, source record, timestamp and one drill-down action; no fabricated alert counts.
7. System health: unassigned open tasks, paused projects, event count and note/review count.
8. Activity visualizations: 182-day task/study activity map, domain-task-project Sankey and matrix heatmap only when source records exist. Trends are historical aggregates, not forecasts or inferred progress.

Every visualization must have a text no-data state and a path back to its source records. The current focus ratio is explicitly a snapshot indicator, not a completion KPI. Skeletons are allowed only while a real asynchronous operation is pending; static empty/loading placeholders are prohibited.

## Responsive specification

- Document direction: Persian RTL; prefer logical CSS properties over left/right declarations.
- Desktop: persistent sidebar; readable capped content width; two-column analytical panels only when content density supports them.
- Compact desktop/tablet: existing 1100px breakpoint; progressively collapse sidebar/content widths.
- Mobile: existing 760px breakpoint; hide sidebar; fixed five-item navigation above safe-area inset; bottom content padding prevents obstruction; no horizontal scrolling.
- Mobile inputs: minimum 16px font; primary touch targets at least 44px (mobile nav controls are 48px).
- Landscape/short height: modal content scrolls within viewport; actions remain reachable.
- Safe-area: use env(safe-area-inset-bottom) for fixed navigation and content clearance.
- RTL: icon placement, field alignment, navigation and chart labels must preserve reading order.

## Visual system tokens

Canonical turquoise-dark theme values are sourced from the existing CSS. The semantic spacing/radius/elevation/state scales below are now defined in design-system.css.

### Color and typography

| Token | Value |
|---|---|
| background | #080d10 |
| surface | #10191d |
| surface-2 | #142126 |
| surface-3 | #1b2b31 |
| border | #263b42 |
| text | #e8f4f5 |
| muted | #91a8ad |
| dim | #627b81 |
| accent | #25d7d0 |
| accent-strong | #12b9b4 |
| accent-soft | #123638 |
| danger | #e58b8b |
| warning | #e7b477 |
| Persian UI | Vazirmatn |
| Latin brand/technical labels | Sora |

Theme variants: turquoise, midnight, lime and light. Components consume semantic variables so theme switching remains coherent.

### Spacing, radius, elevation and interaction states

| Family | Tokens |
|---|---|
| spacing | space-1 4px; space-2 8px; space-3 12px; space-4 16px; space-5 20px; space-6 24px; space-8 32px |
| radius | radius-sm 9px; radius-md 14px; radius-lg 16px |
| elevation | elevation-1 0 6px 20px #0003; elevation-2 0 10px 28px #0003; elevation-3 0 18px 50px #0005 |
| focus | visible 2px accent outline with offset |
| disabled | state-disabled-opacity .48; disabled controls remain readable and non-interactive |
| hover/active | semantic border/background feedback; active press scale only where motion is permitted |
| error/warning/success | text + icon/shape + semantic color; never color alone |

## Component inventory

App shell: sidebar, topbar, content container, mobile nav, toast, modal and overlay. Icon system: the existing inline SVG symbol sprite in index.html is the single source of UI icons; reuse symbol IDs and do not mix icon fonts/libraries. Navigation: active/current, hover, focus-visible and disabled. Data surfaces: KPI/stat, project, task, domain, note, review and analytics cards. Visualization: donut, legend, tooltip/drill-down, activity map, heatmap, Sankey and no-data text. Forms: field, label, helper, validation, submit/cancel and destructive confirmation. Calendar: month cell, week column, event, deadline, team filter and overlap lane. Notifications: category, read/unread, resolve/dismiss, permission, quiet-hours and daily check-in. Feedback: empty/loading/recoverable error/offline/sync-pending.

## Accessibility and motion

Use semantic headings/landmarks/labels, visible keyboard focus, logical RTL tab order, Escape close, focus restoration and modal focus containment. Never rely on color alone. Respect reduced-motion and reduced-transparency preferences. Urgent errors use role=alert; routine status uses polite live regions. Avoid tiny mobile metadata and low contrast.

## Design acceptance checklist

- [x] All nine primary/secondary screens and entry/return paths are inventoried.
- [x] Exactly five mobile nav destinations and Hub secondary routing are specified.
- [x] Home hierarchy matches actual data sources and charts; alert/attention surface is specified with source and drill-down behavior.
- [x] RTL, typography, colors, spacing, radius, elevation and interaction states are defined.
- [x] 1100px/760px breakpoints, safe-area, landscape and no-horizontal-scroll rules are defined.
- [x] Touch targets, mobile input size, keyboard and modal behavior are defined.
- [x] Empty/loading/error/offline/permission/no-data states are specified.
- [x] Reduced-motion, focus and contrast requirements are specified.

Phase 2 gate: passed as the design/IA specification. Hands-on Android device acceptance remains Phase 12, not claimed here.
