# K18OS — Phase 12–15 Readiness Audit

**Date:** 2026-11-24  
**Repository:** `supremeloki/K18OS`  
**Branch:** `feat/phases-8-10-completion`  
**Audited HEAD:** `c300fd4caf5d270dfb6a6eec01d1f6b157af2423`  
**Scope:** Source/configuration inspection only; no production mutation, merge, or deployment.

> This is an evidence report, not a completion declaration. Phase 11 is still IN PROGRESS and its acceptance gate remains open. Phases 12–15 can be advanced only where their dependencies and evidence permit.

## Executive status

| Phase | Status | Work completed in this pass | Gate still missing |
|---|---|---|---|
| 12 — PWA, Offline & Android Device Validation | IN PROGRESS | Manifest, app-shell assets, service-worker strategy, registration and existing browser acceptance coverage inspected | Real Android install/launch/offline/update validation; current-head browser run; update UX verification |
| 13 — Security, Accessibility & Performance | IN PROGRESS | API boundary, import/URL handling, dynamic HTML sinks, semantic navigation and focus styles sampled | Full taint/XSS audit, dependency vulnerability scan, security headers/CSP, keyboard/contrast audit, Lighthouse/Web Vitals and low-end-device measurements |
| 14 — CI/CD, Deployment & Domain Verification | BLOCKED | Workflow, build script, Vercel configuration and latest status checks inspected | Successful GitHub runner allocation, fresh Vercel build/preview, Production release approval, domain/runtime smoke and rollback drill |
| 15 — Release Acceptance & Operations | BLOCKED | Release acceptance evidence gaps and operational checklist identified | All upstream gates, current-SHA CI, Production smoke, Android device sign-off, no P0/P1, release artifact and rollback proof |

## Phase 12 — PWA, Offline & Android

### Verified from source at audited HEAD

- `source-snapshot/manifest.webmanifest` exists and declares Persian RTL, `display: standalone`, `scope: ./`, `start_url: ./index.html`, `orientation: any`, and 192/512 WebP icons plus SVG.
- `source-snapshot/sw.js` uses a versioned cache name `k18os-v6-0-0-release`, precaches the application shell, excludes `/api/` from the cache, removes older caches on activation, and falls back to cached `index.html` for failed navigations.
- The service worker is registered from `source-snapshot/app.js`; the app includes an optional install prompt and Settings diagnostics for secure context, online state, storage estimate and Service Worker control.
- Existing static PWA tests assert the manifest, icons, app-shell assets and offline-related wiring. Existing Playwright acceptance covers desktop and a 390px mobile viewport.

### Gaps / risks

- No current-head Playwright run is evidenced: GitHub Actions did not allocate a runner.
- No physical Android installation, home-screen launch, airplane-mode, reconnect, orientation, keyboard, or update test was performed in this pass.
- The worker calls `skipWaiting()` and `clients.claim()` and deletes old caches on activation. The page has no explicit `controllerchange` / waiting-worker update UX in the inspected registration code. An already-open tab may continue running its old in-memory page until it is refreshed; this behavior needs deliberate acceptance.
- A remote HTTP URL is attempted by the registration guard, although browsers only allow Service Workers in secure contexts (with localhost exceptions); the registration failure is caught and logged. This is not proof of installability on an arbitrary HTTP origin.

### Required validation

1. On a physical Android device, install from HTTPS and launch from the home screen.
2. Confirm first load, refresh, close/reopen, offline navigation, offline data entry, reconnect and cloud-sync recovery.
3. Publish a new cache version while the app is open; verify that update behavior is understandable and does not silently discard user work.
4. Verify touch targets, safe areas, keyboard visibility, scroll, portrait/landscape and no horizontal overflow.
5. Capture device model, Android/browser version, tested SHA, screenshots and pass/fail evidence.

## Phase 13 — Security, Accessibility & Performance

### Verified from source at audited HEAD

- `api/state.js` accepts only GET and PUT, limits request bodies to 2 MiB, validates workspace structure, uses private Blob access, requires conditional write preconditions, rejects conflicting preconditions, checks cross-origin PUTs when an Origin header is present, and returns private/no-store responses with `X-Content-Type-Options: nosniff`.
- User-provided resource URLs pass through `safeExternalHref`, which permits only HTTP(S); generated external links use `rel="noopener noreferrer"`.
- The app contains an `escapeHTML` helper and many dynamic render paths escape user-controlled titles, labels and IDs before assigning HTML. However, the app has many `innerHTML` sinks, so this sampling is not a complete XSS/taint audit.
- Main navigation uses labels, `aria-current` and `aria-controls`; styles include visible focus indicators; modal keyboard handling includes Escape and a basic Tab focus loop.

### Findings / work not yet performed

- The inspected `vercel.json` has no global security-header rules. The static app therefore has no repository-configured CSP, Referrer-Policy, frame restriction, or Permissions-Policy visible in this configuration.
- A strict CSP cannot safely be added as a blind one-line change: the HTML currently uses inline script/style and loads Google Fonts. CSP should be introduced in report-only mode after inventorying inline hashes/nonces and external origins, then enforced after browser regression.
- No dependency audit result, CSP report, complete XSS review, keyboard-only audit, contrast measurement, Lighthouse report, Web Vitals baseline, bundle-size baseline or low-end-device startup measurement was available.
- No claim is made that all dynamic HTML sinks are safe or that accessibility/performance gates pass.

### Next security/performance actions

1. Run dependency audit against the exact lockfile and classify exploitable findings.
2. Trace every dynamic `innerHTML` sink to its data source; replace unsafe sinks with DOM/text APIs or prove context-correct escaping.
3. Add tested security headers in deployment config. Roll out CSP as Report-Only first; do not break Google Fonts or existing inline code.
4. Run keyboard-only, focus-order, accessible-name and contrast checks on primary workflows.
5. Capture Lighthouse/Web Vitals, transfer sizes and startup/interaction timings on a defined mobile profile.

## Phase 14 — CI/CD, Deployment & Domain

### Verified from source and GitHub

- `.github/workflows/deploy.yml` runs on pushes to `main`, pull requests to `main`, and manual dispatch; it uses Node 22, `npm run verify`, source/build checks, Playwright Chromium desktop/mobile acceptance and screenshot artifact upload.
- `vercel-build.sh` runs the canonical source verification before copying the app shell to `public/`, then checks key deployment artifacts and API syntax.
- `vercel.json` uses `bash vercel-build.sh` as the build command, outputs `public`, and configures the API function in `fra1`.
- The exact audited HEAD has GitHub Actions run [#247](https://github.com/supremeloki/K18OS/actions/runs/45265950886), job `138012974547`. The job is failed and its step list is null/empty: no checkout, install, test, build or browser step ran. This is an infrastructure execution failure, not a product-test result.
- The combined commit status for the audited SHA reports Vercel failure. PR #11 comments report Vercel's `api-deployments-free-per-day` limit (more than 100 deployments in a day; retry after one day). No fresh Preview or Production deployment is evidenced for this audited HEAD.
- PR #11 is open and unmerged. No Production promotion was made.

### Gate blockers

- The current GitHub integration does not expose account/repository Actions billing, runner policy or runner restrictions; the root cause of runner allocation remains unknown.
- Vercel's daily deployment cap prevents a fresh build/deployment for the audited SHA. Do not infer that the quota has reset.
- Domain registration/verification from earlier records is not a substitute for checking the current alias target and Production runtime.
- No rollback drill has been executed.

### Required release sequence

1. Restore GitHub runner allocation; rerun the workflow on the exact target SHA and inspect every step and artifact.
2. After Vercel quota recovery, build a Preview for that same SHA and verify READY + build logs.
3. Confirm the `k18os.vercel.app` alias points to the approved deployment.
4. Obtain explicit release approval before Production promotion.
5. Run Production GET/PUT/GET with safe test data and ETag conflict checks; verify runtime logs and error behavior.
6. Execute and document rollback to the previous known-good deployment.

## Phase 15 — Release Acceptance & Operations

No release acceptance is granted by this audit. The following evidence is still required:

- Exact release SHA and successful CI run on that SHA.
- Successful Vercel build and READY Production deployment for that SHA.
- Correct `k18os.vercel.app` alias and successful Production smoke.
- Cloud persistence GET/PUT/GET, ETag conflict and recovery validation without overwriting unknown historical data.
- Physical Android PWA install and end-to-end use sign-off.
- End-to-end coverage for task, project, calendar/time block, domain review/entry, settings, backup/restore and offline/reconnect flows.
- No open P0/P1; documented known limitations; release notes and installation guide.
- Runtime/error-log review, backup ownership/cadence, dependency update cadence, bug triage process and a proven rollback procedure.

## Execution decision

- Keep Phase 11 open until its own current-head tests and recovery acceptance pass.
- Do not merge PR #11, deploy Production, rotate or recreate the existing Blob store, or change Vercel billing/visibility as part of this audit.
- Phase 12 and 13 source-level work can continue independently, but their device/security/performance gates remain open.
- Phase 14 is blocked by GitHub runner allocation and Vercel deployment quota.
- Phase 15 remains blocked until Phases 11–14 have acceptable evidence.

**Evidence boundary:** This document records source inspection and tool-returned GitHub status only. No physical device, local npm test run, successful current-head CI, fresh Vercel build, Production runtime or rollback execution is claimed.
