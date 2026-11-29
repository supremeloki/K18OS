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
| Layout stability | CLS 0.2789 → 0.0002 on a throttled mobile profile | `source-snapshot/orb-loader.js`, `styles.css` |
| Third-party requests | 0 — fonts are self-hosted and precached by the service worker | `source-snapshot/fonts/`, `sw.js` |

## Changes made in the accessibility batch

- The form dialog's 40 ms default-focus timer is now cancellable and skipped when focus is already inside the form. Previously it could move the caret from the description to the title mid-keystroke and merge both strings.
- Calendar view switching uses `aria-pressed` instead of a tablist with no tabpanels. The week grid is a labelled group, and heatmap cells no longer claim `gridcell` without a row parent.
- The activity heatmap is exposed as a labelled image backed by its existing screen-reader data table and live status text.
- Decorative hub cards and theme cards use their visible Persian and English text as the accessible name, so speech input and screen readers agree on the label.
- The notification bell's accessible name now includes the visible unread badge count and stays in sync from one helper.
- Muted (`--dim`) tokens were raised to keep at least 4.5:1 contrast against `--bg`, `--surface`, `--surface2` and `--surface3` in turquoise, midnight, lime, crimson and light themes.
- Browser acceptance now runs axe-core on every primary view and fails on any WCAG A/AA violation.
- CI installs from the lockfile, caches the Playwright browser, caps the job at 20 minutes and cancels superseded runs.

## Performance baseline (2026-11-29)

Measured with Playwright + Edge against the local build, mobile viewport 390×844, DPR 3,
CDP CPU throttling ×4 and a 1.6 Mbit/s link with 150 ms RTT. `python -m http.server` does not
compress, so transfer sizes below are uncompressed; Vercel serves brotli, which is roughly
3–4× smaller for the JS and CSS.

| Metric | Before this pass | After |
|---|---|---|
| Cumulative Layout Shift | 0.2789 (poor) | 0.0002 (good) |
| First Contentful Paint | 2.28 s | 2.88 s (bounded by the 900 ms minimum splash) |
| Largest Contentful Paint | 2.60 s | 4.1–4.3 s |
| Long-task time | 12.6 s total | 0.73–0.82 s total |
| JS heap | 3.8 MB | 4.0 MB |
| Requests / transfer | 17 / 452 KB (fonts invisible: no `Timing-Allow-Origin`) | 19 / 566 KB (fonts counted honestly) |
| Third-party origins | 2 (`fonts.googleapis.com`, `fonts.gstatic.com`) | 0 |

Two changes drove this:

1. **The shell is not painted during boot.** `body.app-booting` keeps `.app` and the mobile nav
   `visibility:hidden` until the first render settles, then the splash reveals in one frame. All
   boot-time reflow (charts, heatmap, banner) is therefore invisible and does not count as CLS.
   A stalled boot reveals the shell anyway, so a script error cannot trap the user behind the splash.
2. **Fonts are self-hosted.** Sora and Vazirmatn `.woff2` subsets live in `source-snapshot/fonts/`
   with their OFL licenses, are declared in `styles.css` with the original `unicode-range` values,
   are precached by the service worker (they previously fell back to Tahoma offline) and are
   allowed by a tightened CSP (`font-src 'self'`).

The LCP number moved up because the largest paint is now the revealed app instead of splash text;
it is bounded by the 900 ms minimum splash plus app boot. Shrinking it further requires
code-splitting `app.js` (185 KB), which is the largest single remaining cost.

## Still open

- **CI execution is blocked by the GitHub Actions minute quota**, not by the code. The `supremeloki` account used 2,092 Linux minutes in November 2026 against a 2,000-minute free allowance; `supremeloki/K18OS` is private. Jobs fail before a runner is allocated. The quota resets on 2026-12-01 UTC. Options: wait for the reset, make the repository public, or raise the Actions spending limit.
- **Physical Android PWA validation** (install, home-screen launch, airplane mode, reconnect, update UX) has not been performed.
- **Lighthouse scoring and real-user Web Vitals** are still missing; the lab baseline above covers
  CLS, FCP, LCP, long tasks, heap, request count and transfer size, but no Lighthouse audit or CrUX
  field data was collected.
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
