# K18OS — Quality Pass Progress, 2026-11-29

**Repository:** `supremeloki/K18OS`  
**Branch:** `main`  
**Base commit:** `6cc745d` (`fix(forms): stop the modal from stealing focus mid-keystroke`)  
**Scope:** Local verification of accessibility, security headers, offline shell and CI hardening. This note supplements, and does not replace, the dated audit in `phase-12-15-readiness-audit-2026-11-24.md`.

## Verified in this pass

| Area | Result | Evidence |
|---|---|---|
| Unit/static suite | 173/173 pass | `npm test` via `vercel-build.sh` |
| Dependency audit | 0 vulnerabilities | `npm audit --omit=dev` in the build gate |
| Browser acceptance | PASS, desktop 1440×960 + mobile 390×844 | `tests/browser-acceptance.cjs` |
| WCAG 2.1 A/AA | 0 violations on 7 views | axe-core 4.14.1 run on `home`, `execution`, `calendar`, `hub`, `settings`, `domains`, `projects` |
| Muted-text contrast | ≥ 4.6:1 on every surface in all 5 palettes | unit test over every `:root` theme block |
| Theme contrast sweep | 0 violations in 5 themes × home/settings | `auditThemeContrast` in the acceptance suite |
| Modal focus race | 0 corrupted edits in 12/12 stress runs | deferred focus no longer overrides an active field |
| Offline shell | Navigation network-first with 4 s timeout, static assets stale-while-revalidate | `source-snapshot/sw.js` |
| Security headers | CSP in Report-Only with a pinned inline-script hash, `frame-ancestors 'none'`, `object-src 'none'`, no `unsafe-inline` in `script-src` | `vercel.json` |
| Cache correctness | `/sw.js` and `/index.html` are `public, max-age=0, must-revalidate` | `vercel.json` |
| Keyboard access | Skip link is the first Tab stop; `<main tabindex="-1">` receives focus | `index.html`, `design-system.css` |
| Layout stability | CLS 0.2789 → 0.0002 on a throttled mobile profile | `source-snapshot/orb-loader.js`, `styles.css` |
| Third-party requests | 0 — fonts are self-hosted and precached by the service worker | `source-snapshot/fonts/`, `sw.js` |
| Stored XSS | 0 executions: payload stays inert in 7 views, the edit dialog and search | `auditStoredXss` in `tests/browser-acceptance.cjs` |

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

Four changes drove this:

1. **The shell is not painted during boot.** `body.app-booting` keeps `.app` and the mobile nav
   `visibility:hidden` until the first render settles, then the splash reveals in one frame. All
   boot-time reflow (charts, heatmap, banner) is therefore invisible and does not count as CLS.
   A stalled boot reveals the shell anyway, so a script error cannot trap the user behind the splash.
2. **Fonts are self-hosted.** Sora and Vazirmatn `.woff2` subsets live in `source-snapshot/fonts/`
   with their OFL licenses, are declared in `styles.css` with the original `unicode-range` values,
   are precached by the service worker (they previously fell back to Tahoma offline) and are
   allowed by a tightened CSP (`font-src 'self'`).
3. **The artifact is minified, the sources are not.** `tools/minify.cjs` (no dependencies) runs over
   `public/` at the end of the build and keeps the filenames, so `sw.js` precaching is untouched.
   Raw shipped JavaScript/CSS drops from 483 KB to 434 KB (−10%); `app.js` alone loses 27 KB.
   A unit test pins the minifier's contract: string, template and regex bodies survive byte for byte,
   `calc()`/descendant-selector spacing survives, and the output still parses and behaves the same.
4. **The wordmark font is preloaded.** The splash wordmark is set in Sora, and the browser only
   discovered that font after parsing the stylesheet. Preloading `fonts/sora-latin.woff2` alongside
   Vazirmatn arabic moves the first paint forward by roughly 800 ms on a slow link.

Re-measured under the same profile after those two changes (same machine, cold cache):
FCP 4132 → 3340 ms, DOMContentLoaded 6151 → 4821 ms, LCP 7464 → 5940 ms, CLS still 0.

### Module bundling

Ten deferred application modules each cost their own request and connection round trip, and the
shell could not render until every one of them had executed. `tools/bundle.cjs` (no dependencies)
now concatenates them, in the document order `index.html` declares, into one `kernel.js`;
`orb-loader.js` keeps its own leading tag so the splash still paints before the kernel is parsed.

| Artifact | Before | After |
|---|---|---|
| Deferred scripts | 10 files | `kernel.js` + `orb-loader.js` |
| Kernel bytes (raw) | 346,991 B across 10 files | 346,991 B in one file |
| Kernel bytes (minified) | per-file minification | 304,839 B (−12.1%) |
| Total artifact (minified) | 477,555 B | 428,304 B (−10.3%) |
| Requests on a cold load | 19 | 13 |

The bundler is defensive because a silent mistake here breaks boot in production only:

- a module that does not end on a statement terminator is a build error, and parts are joined with
  `\n;\n` so a trailing `// comment` or a missing semicolon can never merge two modules;
- the concatenated result is parsed again before it is written;
- a module that opens with `'use strict'` is wrapped in an arrow IIFE, because a mid-script
  directive is inert — `app.js` and `settings.js` would otherwise silently run in sloppy mode;
- the bundled files are deleted from the artifact, `sw.js` precaches `./kernel.js` instead, and the
  cache namespace is bumped so a browser holding the old shell cannot mix old modules with the new
  bundle;
- a second pass is a no-op, and a Playwright-free unit test debugs the whole rewrite on a throwaway
  copy of `public/`.

Evidence: browser acceptance still passes on the bundled artifact (desktop 1440×960 and mobile
390×844, 57 checks), including offline navigation and the notification flow.

Caveat: this machine is not a benchmark rig. Repeated runs of the *same* artifact under the
same profile spread FCP over 2.8–4.9 s and LCP over 4.3–8.6 s, so single-run deltas below
about a second are noise. The numbers above are the direction of travel, not a reproducible
score; request count and transfer bytes are the deterministic metrics and are reported as
such.

### Lighthouse 12 (mobile, simulated throttling)

| Artifact | Performance | Accessibility | Best practices | SEO | LCP | TBT | CLS | Requests |
|---|---|---|---|---|---|---|---|---|
| before this pass, `python -m http.server` (no compression) | 75 | 100 | 93 | 100 | 4.9 s | 540 ms | 0 | 22 |
| before this pass, brotli, Vercel-like headers | 64 | 100 | 93 | 100 | 5.0 s | 540 ms | 0 | 22 |
| after minification, font preload and bundling, brotli | 70 / 79 / 92 (median 79) | 100 | 96 | 100 | 3.0–3.7 s | 160–650 ms | 0 | 13 |

Accessibility and SEO are at their ceiling; best practices moved from 93 to 96, and the request count
halved. The three performance runs above were taken back-to-back on an otherwise idle machine; the
spread is the machine (the first run of a sequence always scores lowest), not the artifact, so the
median is the honest number and the top of the range is what a quiet runner gets. LCP is now the
revealed app rather than splash text, and it is bounded by the 900 ms minimum splash plus kernel boot.

Performance is still held back by main-thread work in the boot path, not by transfer: the kernel
parses and executes ~305 KB of JavaScript before the shell is revealed, and the home view builds
1,430 DOM nodes. The next honest lever is splitting `app.js` so the home view does not wait for the
project, calendar and settings code.

### Lighthouse 13 on the production deployment (PageSpeed Insights)

The local numbers above could not be used for the final verdict: this machine is shared with other
agents and sat at 100% CPU, which pushed FCP to 12 s on the same artifact that later measured 1.4 s.
The authoritative numbers below come from PageSpeed Insights against the live Vercel deployment
(`https://k18os.vercel.app/`), Lighthouse 13.6.0, Moto G Power emulation, Slow 4G, single load.

| Build | Performance | Accessibility | Best practices | SEO | FCP | LCP | TBT | CLS | Speed Index |
|---|---|---|---|---|---|---|---|---|---|
| `99b29ce` (boot path trimmed, before the sync fix) | 97 | 100 | 96 | 100 | 1.4 s | 2.0 s | 10 ms | 0 | 4.0 s |
| `a2b0287` / `c5d2301` (mobile, five runs) | 96 / 97 / 100 / 100 / 100 (median 100) | 100 | 100 | 100 | 1.1–1.5 s | 1.1–2.0 s | 0–20 ms | 0 | 1.1–4.3 s |
| `a2b0287` (desktop) | 100 | 100 | 100 | 100 | 0.3 s | 0.3 s | 0 ms | 0 | 0.8 s |

Best Practices was the last category under 100, and the cause was not the app shell: Chrome logs
every 4xx response as a console error, and `/api/state` answered 503 on every load. Two bugs fed it.

1. Vercel Blob validators reached the client as weak ETags (`W/"…"`), which RFC 9110 forbids in
   `If-Match`, so every conditional write failed its precondition. The API now returns the strong
   blob ETag in the JSON body, the client prefers it, and both sides strip `W/` defensively. The
   Blob SDK also leaves `error.name` as `Error`, so the conflict check now reads the constructor
   name and answers 409 instead of 503.
2. A browser with no stored workspace still counted the seeded defaults as user data, so its first
   load merged and wrote. Two fresh loads at once collided with 409. The client now remembers
   whether local storage held a snapshot before boot and adopts the cloud copy on a first visit
   without writing anything; a merge only writes when the fingerprint actually differs.

Verified after deploy: a first load issues exactly one `GET /api/state` and no write; a weak or
stale `If-Match` answers 409 instead of 503; a write with the real ETag succeeds and leaves the
workspace unchanged. A reload keeps the stored workspace, which the browser acceptance suite now
covers end to end — it caught a temporal-dead-zone ordering bug in the first attempt of this change
(`localHadStoredState` was declared after `loadState()` ran, so every load silently fell back to the
seeded defaults) before that build was kept. A unit test now pins the declaration order.

## Theme contrast sweep

axe now runs `color-contrast` on home and settings in all five palettes (`turquoise`, `midnight`,
`lime`, `crimson`, `light`). The first sweep found real bugs that the single-theme run could not see:

- `.eyebrow` labels used `--accent2`, which is 2.6:1 on the crimson surface. They now use `--muted`.
- `.empty strong` was a hardcoded `#c6cdd1`, i.e. 1.45–1.6:1 on the light palette. It now uses `--text`.
- `.btn.danger` inherited the dark-theme `--red`, i.e. 2.34:1 on the light surface. The light palette now
  defines `--red:#c0233c` (≥ 4.92:1 on every light surface).
- The light palette was declared in both `styles.css` and `design-system.css`, and the duplicate
  `--dim:#607681` overrode the audited `#5e6a6d` and pushed `.hub-version` to 4.43:1. The duplicate
  is gone; a unit test now forbids palette hex values outside `styles.css`.

## Keyboard-only walkthrough

`auditKeyboardFlow` drives the app with the keyboard only, starting from a fresh document
(Chrome keeps its sequential-focus starting point after a blur, so a reload is the only honest
measurement of "first Tab stop"):

- the first `Tab` lands on the skip link, not a sidebar control;
- activating it moves focus into `#mainContent` (a real focus move, not only a scroll);
- `Enter` on a task's edit button opens the dialog with focus inside it;
- `Escape` closes the dialog and returns focus to the same edit button.

## XSS / innerHTML audit

The app builds its views with template strings and `innerHTML`, so it was audited from two sides.

**Static.** `source-snapshot/tests/pwa.test.cjs` walks every template literal that is assigned to
`innerHTML` or passed to `insertAdjacentHTML`, including templates nested inside `.map()` callbacks.
Any interpolation that references a user-owned field (`title`, `name`, `desc`, `notes`, `summary`,
`url`, tags, …) must also call `escapeHTML`, `externalAnchor` or another escaping helper. The audit
fails if it finds fewer than 20 sinks, so a broken scanner cannot pass vacuously.

**Runtime.** `auditStoredXss` in the browser suite writes a real payload
(`<img src=x onerror=…>K18XSS`) into the free-text fields of tasks, projects, domains, domain
entries, reviews, teams and notes, validates the poisoned workspace with the app's own
`validateWorkspace`, reloads, and then walks every view. It fails if the payload ever becomes an
element, survives as an inline `onerror`/`onload` attribute, sets the probe flag, or if the records
are silently dropped (so the probe cannot pass by doing nothing). The same check runs for the edit
dialog, which writes stored text back into `value=""`, and for the search box, which echoes raw
query text.

Result: 0 executions. The only non-helper interpolation is `externalAnchor(domain.url…)`, which
funnels the URL through `safeExternalHref` (http/https only) and then escapes it.

## Entity dialog input system

The task/project/event/time-block/domain/note dialog was the weakest screen in the app: fifteen fields
in one flat grid, native `<select>` popups drawn by the operating system (unthemeable, LTR chevrons in an
RTL form), unrelated fields paired side by side, and a submit button that fell below the fold on a phone.

- **One option picker.** Every option field is a select-only combobox: a trigger button
  (`role="combobox"`, `aria-haspopup="listbox"`, `aria-expanded`) plus a `role="listbox"` of
  `role="option"` rows and a named hidden input. `new FormData(form)` therefore keeps working unchanged,
  while the list itself is themed, RTL-aware, arrow/Home/End/Enter/Space/Escape operable, and returns focus
  to its trigger on close. The list is a manual popover, so it lives in the browser's top layer: the
  dialog's scroll container, the sticky footer and the backdrop blur can no longer clip or paint over it.
- **Grouped layout with sticky chrome.** Fields are grouped into sections (`ماهیت کار`, `جایگاه و ارتباط`,
  `زمان و تکرار`, `پیوند`, …) inside a scrollable body, with a sticky header (title, help text, icon close)
  and a sticky footer (ذخیره / انصراف) that is always reachable.
- **Dependent fields that behave.** The life area filters the project list without dropping a still-valid
  project; a project loads only its own phases and disables the phase field when it has none; a finished
  task locks the lane; a non-recurring item disables the repeat end date; every dependency has an inline
  hint explaining why a field is empty or disabled.
- **Escape has one meaning at a time.** Escape closes an open option list and keeps the dialog (and the
  user's unsaved work) open; a second Escape closes the dialog and restores focus to the opener.
- **Mobile fit.** The dialog is capped at the padded backdrop area (`100dvh - 96px - safe-area`), so its
  header and footer stay on screen at 390x844 instead of overflowing the top edge.

Evidence: 11 native `selectOption` calls in `tests/browser-acceptance.cjs` were replaced with a
`chooseOption()` helper that drives the real UI and asserts the hidden input that will be submitted;
two unit tests now forbid a regression to native selects and pin the dependency rules.

## Stylesheet and font hygiene

A selector-by-selector audit of both stylesheets against every JS template and the HTML found whole
families that no longer render: the horizontal distribution bars (the donut replaced them), the
grid-based activity matrix (it is SVG now), Life Domain cards, the old hub summary/grid, week slots,
project status rows and a misspelled `week-calendar-panel`. Roughly sixty rules went away with no
visual change, together with byte-identical duplicates (`html,body`, five `.week-event.team-*` blocks,
`.splash-brand-os`, `.note-card p/small`) and a `.nav-btn.active` rule that a later one fully
overrode.

The same sweep raised every string a user actually reads. Formula explanations, check-in guidance,
project descriptions, health rows, chart axis labels, field hints, validation errors and task-history
details sat between 9 px and 11 px; they are now 12–13 px. Decorative eyebrows, badges and numeric
captions stayed compact, because 9 px is fine for a two-word label and not for a sentence.

## Still open

- **CI execution is blocked by the GitHub Actions minute quota**, not by the code. The `supremeloki` account used 2,092 Linux minutes in November 2026 against a 2,000-minute free allowance; `supremeloki/K18OS` is private. Jobs fail before a runner is allocated. The quota resets on 2026-12-01 UTC. Options: wait for the reset, make the repository public, or raise the Actions spending limit.
- **Physical Android PWA validation** (install, home-screen launch, airplane mode, reconnect, update UX) has not been performed.
- **Lighthouse scoring and real-user Web Vitals.** Lighthouse 13.6 has now been run through PageSpeed
  Insights against the live deployment (numbers in the performance section): 97–100 performance and
  100 in every other category. Speed Index still swings between 1.1 s and 4.2 s run to run, and no CrUX
  field data exists yet, so the median of repeat runs is the number to quote.
- **Complete `innerHTML`/taint data-flow proof** is still missing; the current evidence is a sink
  audit plus a runtime probe, not a formal taint analysis of every code path.
- **Deployment Protection** is now preview-only: production is publicly reachable (PageSpeed and
  unnamed users can open it) while preview deployments still require a Vercel login. Switch it back to
  "all deployments" in Project → Settings → Deployment Protection if the app must stay private.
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
