# K18OS — Phase 2: UX Information Architecture & Visual System

Status: completed as a screen, navigation, visual-token and responsive specification against the canonical UI and Phase 1 contract.

## Information architecture

Root shell: global header (view title, search, notifications, local/cloud status), one active main view, persistent desktop sidebar, and five-item mobile navigation. Hub is the directory for secondary modules.

Screen inventory:
1. Home / Command Center — date, focus queue, inbox, active projects, system health and data-backed analytics.
2. Execution — inbox, NOW, NEXT, SOMEDAY and completed work; task CRUD/completion.
3. Hub — searchable/category directory and contextual routes.
4. Projects — list, filters, create/edit and project entry points.
5. Domains — twelve taxonomy domains, user-record state, detail and next action.
6. Calendar — Jalali month/week, events, recurrence, task deadlines and team filters.
7. Exam — graduate-exam configuration, subjects, study logs and notes.
8. Reviews & Notes — weekly review, note CRUD, search and history.
9. Settings — theme, notification preferences/permission, backup/restore, cloud status, install and reset.

Every screen needs a purpose, entry point, contextual return path, empty state, error treatment where applicable and keyboard/touch focus treatment. No orphan view or dead-end control.

## Layout and responsive rules

- Persian RTL at document level; prefer logical CSS properties over left/right declarations.
- Desktop: sidebar anchors workspace; content width is capped; analytics use two columns only when density supports it.
- Tablet: progressively collapse sidebar/content widths; avoid fixed-width charts/forms.
- Mobile (<=760px): hide sidebar; keep five-item nav above safe-area inset; reserve bottom content padding; avoid horizontal scrolling.
- Existing breakpoints: 1100px compact desktop/tablet transition, 760px mobile transition. New components use these unless a measured defect justifies a recorded change.
- Touch targets: minimum 44 CSS px; mobile text inputs at least 16px.
- Short-height/landscape: dialogs scroll within viewport; fixed nav must not obscure modal actions.

## Visual tokens

Canonical turquoise-dark theme:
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
| Persian typography | Vazirmatn |
| Latin brand/technical labels | Sora |

Existing theme variants: turquoise, midnight, lime and light. Components consume semantic CSS variables, not theme-specific hard-coded colors.

## Component and interaction inventory

App shell: sidebar, topbar, content, mobile nav, toast, modal, overlay. Data surfaces: KPI/stat, project, task, domain, note, review and analytics cards. Visualizations: chart, legend, tooltip/drill-down, no-data state and text alternative. Forms: labels, validation, helper text, submit/cancel and destructive confirmation. Calendar: month cell, week column, event, deadline, team filter and overlap lane. Notifications: category filter, read/unread, resolve/dismiss, permission and quiet hours. Feedback: empty, loading, recoverable error, offline and sync-pending. Touch/keyboard: focus-visible, 44px targets, Escape close, focus restoration and modal focus containment.

## Home hierarchy

1. Today and primary focus: NOW queue and due commitments.
2. Operational snapshot: inbox, completed today, active projects and tracked domains.
3. Workload/flow analytics: persisted records only, with period/source context.
4. Project and execution status: drill-down to source records.
5. System health: unassigned work, paused projects, events and review backlog.

Charts without source records render no-data states. Static percentages, fabricated trend arrows and fake heatmap activity are prohibited.

## Accessibility and motion

Use semantic headings/landmarks/labels, visible keyboard focus and logical RTL tab order. Never rely on color alone. Respect reduced-motion/transparency preferences. Use role=alert for urgent errors and polite live regions for status. Avoid tiny mobile metadata and low contrast.

## Design acceptance checklist

- [x] Nine primary/secondary screens inventoried and mapped into IA.
- [x] Exactly five mobile nav destinations defined; secondary modules remain in Hub/contextual routes.
- [x] RTL, typography, semantic tokens and theme variants documented from current CSS.
- [x] Existing 1100px/760px breakpoints, safe-area and no-horizontal-scroll requirements specified.
- [x] Touch target and mobile input minimums specified.
- [x] Empty/loading/error/offline/permission states specified.
- [x] Home analytics hierarchy and no-data treatment specified.
- [x] Keyboard focus, dialog and reduced-motion behavior specified.

Phase 2 gate: passed as a design specification. Android screenshots and hands-on device validation remain later release acceptance requirements.
