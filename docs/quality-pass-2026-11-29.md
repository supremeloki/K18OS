# K18OS — Quality Pass Progress, 2026-11-29

**Repository:** `supremeloki/K18OS`  
**Branch:** `main`  
**Base commit:** `6cc745d` (`fix(forms): stop the modal from stealing focus mid-keystroke`)  
**Scope:** Local verification of accessibility, security headers, offline shell and CI hardening. This note supplements, and does not replace, the dated audit in `phase-12-15-readiness-audit-2026-11-24.md`.

## Verified in this pass

| Area | Result | Evidence |
|---|---|---|
| Unit/static suite | 167/167 pass | `npm test` via `vercel-build.sh` |
| Dependency audit | 0 vulnerabilities | `npm audit --omit=dev` in the build gate |
| Browser acceptance | PASS, desktop 1440×960 + mobile 390×844 | `tests/browser-acceptance.cjs` |
| WCAG 2.1 A/AA | 0 violations on 7 views | axe-core 4.14.1 run on `home`, `execution`, `calendar`, `hub`, `settings`, `domains`, `projects` |
| Muted-text contrast | ≥ 4.6:1 on every surface in all 5 palettes | unit test over every `:root` theme block |
| Modal focus race | 0 corrupted edits in 12/12 stress runs | deferred focus no longer overrides an active field |
| Offline shell | Navigation network-first with 4 s timeout, static assets stale-while-revalidate | `source-snapshot/sw.js` |
| Security headers | CSP in Report-Only with a pinned inline-script hash, `frame-ancestors 'none'`, `object-src 'none'`, no `unsafe-inline` in `script-src` | `vercel.json` |
| Cache correctness | `/sw.js` and `/index.html` are `public, max-age=0, must-revalidate` | `vercel.json` |
| Keyboard access | Skip link is the first Tab stop; `<main tabindex="-1">` receives focus | `index.html`, `design-system.css` |

## Changes made in the accessibility batch

- The form dialog's 40 ms default-focus timer is now cancellable and skipped when focus is already inside the form. Previously it could move the caret from the description to the title mid-keystroke and merge both strings.
- Calendar view switching uses `aria-pressed` instead of a tablist with no tabpanels. The week grid is a labelled group, and heatmap cells no longer claim `gridcell` without a row parent.
- The activity heatmap is exposed as a labelled image backed by its existing screen-reader data table and live status text.
- Decorative hub cards and theme cards use their visible Persian and English text as the accessible name, so speech input and screen readers agree on the label.
- The notification bell's accessible name now includes the visible unread badge count and stays in sync from one helper.
- Muted (`--dim`) tokens were raised to keep at least 4.5:1 contrast against `--bg`, `--surface`, `--surface2` and `--surface3` in turquoise, midnight, lime, crimson and light themes.
- Browser acceptance now runs axe-core on every primary view and fails on any WCAG A/AA violation.
- CI installs from the lockfile, caches the Playwright browser, caps the job at 20 minutes and cancels superseded runs.

## Still open

- **CI execution is blocked by the GitHub Actions minute quota**, not by the code. The `supremeloki` account used 2,092 Linux minutes in November 2026 against a 2,000-minute free allowance; `supremeloki/K18OS` is private. Jobs fail before a runner is allocated. The quota resets on 2026-12-01 UTC. Options: wait for the reset, make the repository public, or raise the Actions spending limit.
- **Physical Android PWA validation** (install, home-screen launch, airplane mode, reconnect, update UX) has not been performed.
- **Lighthouse/Web Vitals and low-end startup timings** have not been captured.
- **Complete `innerHTML`/taint audit** is still pending; current evidence covers known sinks, URL validation and escaping tests, not a full data-flow proof.
- Browser acceptance was run locally with Microsoft Edge because the Playwright Chromium CDN download is blocked on this network.

## Reproduce locally

```bash
bash vercel-build.sh                      # unit/static suite + build gate
python -m http.server 4179 --bind 127.0.0.1 -d public
K18OS_BASE_URL=http://127.0.0.1:4179 \
K18OS_BROWSER_CHANNEL=msedge \
PLAYWRIGHT_MODULE=/path/to/playwright \
node tests/browser-acceptance.cjs
```

The acceptance run writes screenshots to `artifacts/browser/`.
