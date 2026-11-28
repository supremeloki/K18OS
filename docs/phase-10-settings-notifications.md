# Phase 10 — Settings, Notifications & User Controls

Status: BLOCKED — implementation and acceptance coverage are committed, but the phase is not DONE. The latest GitHub Actions job failed before runner allocation (runner_id=0, zero steps); therefore no current-head test execution can be claimed.

## Settings

- Preserve the existing four themes and versioned settings store.
- Persist the default IANA timezone in the settings document; older settings normalize to the current device timezone.
- Validate timezone identifiers before persistence.
- Expose a diagnostics panel for local-storage write access, online/offline state, browser notification permission, Service Worker control, active timezone and browser storage estimate.
- Diagnostics do not transmit personal data.

## Notifications

- Preserve the seven independent categories: critical, reminders, daily, insights, progress, reviews and strategic.
- Add a master enable/disable switch and persist the weekly review weekday.
- Keep category enablement and priority independent.
- Preserve daily check-in time, quiet hours, in-app/browser channel preferences and deduplication.
- Browser permission remains browser-owned; a preference toggle cannot grant permission.
- Browser delivery is attempted only in secure contexts with granted permission. In-app notifications remain independent of browser permission.
- Cross-timezone event conflicts use Phase 8's instant-based engine.

## Data controls and recovery

The existing Settings flows remain the canonical data controls: versioned JSON export, validated import with confirmation, cloud/local status, and destructive workspace reset with confirmation. Import validation occurs before replacing the current workspace; failed validation must leave the current workspace untouched.

## Acceptance matrix

| Requirement | Evidence/test |
|---|---|
| Theme persistence | browser E2E verifies selection, save-status feedback and reload persistence |
| Timezone persistence | browser E2E verifies valid IANA selection, invalid-value rejection and reload persistence |
| Invalid timezone rejection | settings validation test |
| Master notification toggle | engine preference persistence test |
| Weekly review weekday | settings normalization and persistence test |
| Seven category controls | existing category and priority tests |
| Quiet hours | existing overnight quiet-hours test |
| Permission separation | browser E2E grants permission through an explicit user action, verifies browser channel persistence and sends a test notification |
| Deduplication and read/resolve/dismiss | existing notification engine tests |
| Diagnostics | browser E2E verifies local storage, network, secure-context, Notification API and permission diagnostics |
| About/version | browser E2E verifies application identity/version panel |
| Export/import/reset | browser E2E exercises export, import cancellation, reset cancellation, confirmed reset, confirmed restore and post-restore persistence |


## Acceptance execution status

- The expanded real-browser acceptance flow is committed in `tests/browser-acceptance.cjs` and is part of the repository's `K18OS CI — Verify` workflow.
- The latest CI job on the current Phase 8–10 PR head did not allocate a runner: `runner_id=0`, zero steps, and no test logs. This is an execution blocker, not a passing test result.
- The latest Vercel status check reports that Git author `supremeloki` does not have access to the linked Vercel project. Preview deployment is therefore unavailable for this PR; no production deployment was attempted.
- The current app exposes Persian RTL/Jalali only. A selectable language/date-format setting is not implemented because no alternative supported format is exposed in this release.
- Phase 10 must remain BLOCKED until the full CI workflow executes on the latest PR head and passes. The authored test suite is not evidence of a successful run.

## Explicit limitations

This PWA does not promise guaranteed background notifications when the browser is closed. Notification permission, secure-context support and Service Worker state are shown separately. Cloud sync health remains separate from local settings persistence.


## Acceptance hardening

- Diagnostics report both the configured IANA timezone and the device timezone separately.
- About displays the current application build label.
- Browser notification permission is still browser-owned; HTTPS, API support and granted permission are required for system notifications. In-app notifications remain separate.
- Export/import/reset continue to use the existing guarded flows; the v7 migration adds an empty TimeBlock collection for v6 backups; schema v8 adds an empty DomainEntry collection when migrating v7 workspaces.
