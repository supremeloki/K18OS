# Phase 10 — Settings, Notifications & User Controls

Status: implementation prepared; acceptance is pending CI and browser verification.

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
| Theme persistence | existing settings UI and settings store |
| Timezone persistence | settings normalization and reload tests |
| Invalid timezone rejection | settings validation test |
| Master notification toggle | engine preference persistence test |
| Weekly review weekday | settings normalization and persistence test |
| Seven category controls | existing category and priority tests |
| Quiet hours | existing overnight quiet-hours test |
| Permission separation | browser permission flow in Settings UI |
| Deduplication and read/resolve/dismiss | existing notification engine tests |
| Diagnostics | browser capability panel and responsive CI browser checks |
| Export/import/reset | existing backup validation and app confirmation flows |

## Explicit limitations

This PWA does not promise guaranteed background notifications when the browser is closed. Notification permission, secure-context support and Service Worker state are shown separately. Cloud sync health remains separate from local settings persistence.
