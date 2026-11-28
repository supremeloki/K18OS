# Phase 8 — Time Engine, Calendar & Jalali Support

Status: implementation updated; final acceptance remains BLOCKED by GitHub Actions runner allocation. Do not mark Phase 8 complete until official CI and browser acceptance pass.

## Scope and implementation

- Keep the existing calendar UI and local-first event model; no rewrite of the calendar.
- Add a dependency-free time-engine.js module for IANA timezone validation, wall-clock-to-instant resolution, Jalali/Gregorian conversion, calendar-day arithmetic, recurrence evaluation and absolute-time overlap detection.
- Every new event stores its IANA timeZone and DST fold policy. Existing events are normalized to the device timezone without changing their date/time fields.
- A DST gap is rejected. A repeated wall time is explicitly reported as ambiguous; the user must select the earlier or later occurrence. It is never silently shifted.
- Calendar event details expose the stored timezone. Cross-zone conflict detection compares instants, not clock strings.
- Reminders remain local/in-app and browser notifications remain permission-gated. Background delivery while the browser is closed is not claimed.

## Acceptance matrix

| Requirement | Evidence/test |
|---|---|
| Strict ISO date/time validation | time-engine.test.cjs invalid date/time cases |
| IANA zone validation | valid/invalid zone tests |
| Wall time to instant | named-zone exact conversion test |
| DST spring gap | nonexistent local time test |
| DST autumn fold | both possible instants test |
| Jalali conversion | Gregorian/Jalali round-trip and Esfand boundary test |
| Weekly recurrence | exact seven-day and repeat-until test |
| Timezone-aware conflict | cross-zone absolute instant overlap test |
| DST-safe date arithmetic | date-only day arithmetic across DST |
| Existing event compatibility | core normalization test for legacy/default timezone |
| Invalid imported timezone | workspace validation test |
| Desktop TimeBlock create/edit/delete and persistence | `tests/browser-acceptance.cjs` Phase 8 CRUD flow |
| Monthly calendar marker and day detail | `tests/browser-acceptance.cjs` month-view assertion |
| Mobile TimeBlock form fit | `tests/browser-acceptance.cjs` 390px touch viewport assertion |

## Supplemental verification — 2026-11-23

- Executed the repository's 8 synchronous unit-test files against the source tree in a JavaScript test harness: 103/103 assertions passed. This is supplemental evidence, not a substitute for the official `node --test` run.
- Executed the PWA static acceptance test file with a filesystem shim backed by the fetched repository files: 36/36 tests passed.
- Parsed all 12 JavaScript files listed by the source package check plus `tests/browser-acceptance.cjs`: 13/13 syntax checks passed.
- The three commits between the earlier harness-tested source snapshot (`eaee86000ee921b00824b11aa153ab816def064e`) and the current head (`e64580a1647c19839f8bd391b7000fff3c1b9811`) changed only `docs/phase-9-life-domains-review.md`; the tested source/test tree is unchanged. The official npm command has still not run successfully on the current head.
- Browser acceptance was extended for TimeBlock create/edit/delete, persistence after reload, monthly marker/day details and mobile form bounds. This suite has not run successfully in Chromium.

## Current CI allocation blocker — 2026-11-23

- Current PR head at investigation: `e64580a1647c19839f8bd391b7000fff3c1b9811`.
- Workflow: [K18OS CI — Verify](https://github.com/supremeloki/K18OS/actions/workflows/deploy.yml), run [#231](https://github.com/supremeloki/K18OS/actions/runs/45223148813), job name: `Verify canonical source and interactions`.
- Attempt 1 job `137862477985` and retry attempt 2 job `137867547074` both completed as failure with label `ubuntu-latest`, `runner_id: 0`, empty runner name and zero steps. Each attempt failed before checkout, install, `npm run verify`, build or Chromium could begin.
- Job steps were fetched and confirmed empty. GitHub's job-log download returned 404 BlobNotFound; there is no step log to diagnose.
- The same pre-step allocation symptom was already observed on `ubuntu-latest`, a temporary `ubuntu-22.04` label and a temporary `ubuntu-slim` label. The workflow is restored to `ubuntu-latest`.
- The connected GitHub integration cannot read this private repository's Actions billing/permissions/runner settings. Therefore the account/repository-level cause remains unknown; it is not appropriate to claim this is a product-test failure or to guess a quota cause.
- A public GitHub status check showed no broad active incident at the time of review, but that does not rule out a repository/account-specific runner restriction.
- Required external recovery: inspect the repository's Actions access/policy and the owner's billing/spending/usage restrictions in GitHub; if no restriction is present, provide GitHub Support with run ID `45223148813`, both job IDs above and their UTC timestamps.

## Known boundary

The UI stores each event's own timezone and labels it. The calendar does not silently reinterpret historical wall times when the user's global timezone preference changes. Cross-zone conflicts use absolute instants. Native Android background alarms and guaranteed push delivery are outside this web/PWA phase.

## TimeBlock completion update

- Schema v7 adds a first-class `timeBlocks` collection with stable IDs, absolute ISO intervals, IANA timezone, category, optional task/project references and explicit actual-minute provenance.
- Calendar UI supports create/edit/delete, weekly and monthly visibility, overlap warnings and actual-only allocation summaries.
- Actual minutes are never inferred from planned duration. Empty actual-minute fields remain unrecorded.
- The service worker precaches both time-engine.js and life-domain-engine.js under a new cache version; production artifact checks cover both.
- CI acceptance must verify schema migration from v6, invalid references, DST ambiguity handling, conflict detection and offline shell assets.

## Gate decision

**Phase 8 is not DONE / not 100%.** Implementation and supplemental checks are present, but official `npm run verify`, production-artifact validation and Chromium desktop/mobile acceptance have not executed successfully because GitHub Actions has not assigned a runner. Do not merge PR #11 while its Phase 9 and Phase 10 acceptance gates also remain open.
