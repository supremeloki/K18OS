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
| Performance | 9.2 | CLS 0, TBT 160–650 ms, 0 third-party origins, Lighthouse 70/79/92 (median 79), a11y 100, BP 96, SEO 100, LCP 5.0 s → 3.0–3.7 s, cold-load requests 22 → 13, shipped JS/CSS −10% | Boot still parses ~305 KB of kernel before the shell reveals; `app.js` is not code-split |
| Security | 9.5 | Strict headers, Report-Only CSP with pinned inline hash, http(s)-only external links, 21 escaped interpolation sinks, runtime stored-XSS probe | CSP is not enforced yet; no formal taint analysis |
| PWA / offline | 9.5 | Manifest, install prompt, custom update notice, network-first navigation with timeout, precached shell and fonts, cache namespace bumped per bundle | Physical Android install/offline/update not verified |
| RTL / Persian | 9.6 | `dir="rtl"`, Persian digits, Jalali calendar, Persian-first copy, LTR only for code-like values | A few native date inputs still show the browser's `mm/dd/yyyy` pattern |
| Code quality / tests | 9.5 | 173 unit/static tests including the minifier and bundler contracts, browser acceptance with axe, XSS and keyboard audits, 0 dependency vulnerabilities, single build gate | No coverage number; `app.js` is still a large single file |
| Docs / operations | 9.3 | Phase docs, quality pass with evidence tables, local reproduce steps, Makefile targets, deterministic build | CI is blocked by the Actions quota, so the gate is manual |

**Controllable average: 9.48.** The only row below 9.5 that the code can move is performance, and it
is tracked with a concrete next step (code-splitting `app.js`) in `docs/quality-pass-2026-11-29.md`.
Docs/operations is held back by the GitHub Actions quota, not by the repository.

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
| First-load painting | LCP 5.0 s, TBT 540 ms | LCP 3.0–3.7 s, TBT 160–650 ms, CLS 0 |
| Stylesheet | ~60 dead rules, real copy at 9–11 px | Dead families removed, reading text at 12–13 px |
