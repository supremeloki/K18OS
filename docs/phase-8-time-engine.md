# Phase 8 — Time Engine, Calendar & Jalali Support

Status: implementation updated; final acceptance remains pending the new CI run and production artifact checks.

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

## Known boundary

The UI stores each event's own timezone and labels it. The calendar does not silently reinterpret historical wall times when the user's global timezone preference changes. Cross-zone conflicts use absolute instants. Native Android background alarms and guaranteed push delivery are outside this web/PWA phase.


## TimeBlock completion update

- Schema v7 adds a first-class `timeBlocks` collection with stable IDs, absolute ISO intervals, IANA timezone, category, optional task/project references and explicit actual-minute provenance.
- Calendar UI supports create/edit/delete, weekly and monthly visibility, overlap warnings and actual-only allocation summaries.
- Actual minutes are never inferred from planned duration. Empty actual-minute fields remain unrecorded.
- The service worker precaches both time-engine.js and life-domain-engine.js under a new cache version; production artifact checks cover both.
- CI acceptance must verify schema migration from v6, invalid references, DST ambiguity handling, conflict detection and offline shell assets.
