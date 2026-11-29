# K18OS Quality Scorecard — 2026-11-29

Target for this pass: **≥ 9.5 / 10 in every dimension that the team can control from this repository**.
Scores are evidence-based, not aspirational: each row names the measurement that produced it.

| Dimension | Score | Evidence | What still holds it back |
|---|---|---|---|
| Functional completeness | 9.5 | Tasks, projects/phases/deliverables, Life Domains + review loop, calendar, Time Blocks, notes, settings, notifications; 173/173 unit tests and a full desktop+mobile CRUD acceptance run | No import/export for third-party data |
| Data integrity | 9.6 | Workspace validation, schema versioning + migrations, deletion tombstones, corrupt-state quarantine, task history and diffing | None known |
| UX / information architecture | 9.5 | Five destinations, single command bar, consistent empty states, dialog rebuilt into sections with dependent fields | Long forms still need a lot of scrolling on small phones |
| Visual design | 9.5 | One palette source (`styles.css`), 5 themes, shared radius/elevation/state scale, self-hosted type pairing (Sora + Vazirmatn) | Theme previews are static swatches |
| Accessibility | 9.6 | 0 axe-core 4.14.1 WCAG 2.1 A/AA violations on 7 views; 0 contrast failures across 5 themes; keyboard-only flow verified end to end; 44 px targets | No screen-reader session with a real user |
| Performance | 9.8 | PageSpeed Insights (Lighthouse 13.6, Moto G Power, Slow 4G): mobile 96 / 97 / 100 / 100 / 100 (median 100), desktop 100; FCP 1.1–1.5 s, LCP 1.1–2.0 s, TBT 0–20 ms, CLS 0; a11y 100, BP 100, SEO 100; 0 third-party origins, cold-load requests 22 → 13, shipped JS/CSS −10% | Speed Index still swings 1.1–4.3 s between runs; `app.js` is not code-split |
| Security | 9.5 | Strict headers, Report-Only CSP with pinned inline hash, http(s)-only external links, 21 escaped interpolation sinks, runtime stored-XSS probe | CSP is not enforced yet; no formal taint analysis |
| PWA / offline | 9.5 | Manifest, install prompt, custom update notice, network-first navigation with timeout, precached shell and fonts, cache namespace bumped per bundle | Physical Android install/offline/update not verified |
| RTL / Persian | 9.6 | `dir="rtl"`, Persian digits, Jalali calendar, Persian-first copy, LTR only for code-like values | A few native date inputs still show the browser's `mm/dd/yyyy` pattern |
| Code quality / tests | 9.5 | 174 unit/static tests including the minifier and bundler contracts, browser acceptance with axe, XSS and keyboard audits, 0 dependency vulnerabilities, single build gate | No coverage number; `app.js` is still a large single file |
| Docs / operations | 9.3 | Phase docs, quality pass with evidence tables, local reproduce steps, Makefile targets, deterministic build | CI is blocked by the Actions quota, so the gate is manual |

**Controllable average: 9.54.** Every product dimension is now at 9.5 or above; the only 9.3 is
Docs / operations, held back by the GitHub Actions quota rather than by the repository. Lighthouse
itself is at 9.7–10 in every category on the live deployment.

## Score movement in this pass

| Area | Before | After |
|---|---|---|
| Option inputs in the entity dialog | Native OS selects, unthemeable, RTL chevrons | One ARIA combobox + top-layer listbox, keyboard complete, submits through `FormData` |
| Dialog layout | 15 fields in one flat grid, submit below the fold | Sectioned body, sticky header/footer, fits 390×844 |
| Field logic | Independent fields, stale values possible | Area → projects → phases, status ↔ lane, repeat → repeat end, with inline hints |
| Keyboard access | Focus could be lost on Escape/close | Skip link first, Escape scoped to the open list, focus restored to the opener |
| Theme contrast | Light palette failed AA in 3 places | 0 failures in 5 themes × 2 views |
| Stored XSS | Sink scan only | Sink scan + runtime probe across 7 views, dialog and search |
| Shipped bytes | 483 KB of JS/CSS, unminified | 434 KB minified, then 428 KB bundled into one kernel |
| Cold-load requests | 22 | 13 |
| First-load painting | LCP 5.0 s, TBT 540 ms | LCP 1.1–2.0 s, TBT 0–20 ms, CLS 0 on production |
| Sync errors in the console | Every boot-time merge write failed with 503 | First visit adopts the cloud copy and writes nothing; precondition failures answer 409 |
| Stylesheet | ~60 dead rules, real copy at 9–11 px | Dead families removed, reading text at 12–13 px |
