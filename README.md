<p align="center">
  <img src="docs/brand/banner.svg" alt="K18OS - سیستم‌عامل شخصی">
</p>

<div align="center">

# K18OS

*A local-first, Persian RTL personal operating system for tasks, projects, plans, Jalali calendar, study and daily reviews, with optional key-protected cloud sync.*

[English](README.md) · [فارسی](README.fa.md)

![tests](https://img.shields.io/badge/tests-2-23D4D4?style=flat-square)
![version](https://img.shields.io/badge/version-6.1.6.0-23D4D4?style=flat-square)
![live](https://img.shields.io/badge/live-online-23D4D4?style=flat-square)
![license](https://img.shields.io/badge/license-MIT-8C9B9F?style=flat-square)

</div>

**Release 6.1.6.0** — K18OS keeps daily execution, projects, study and life tracking in one installable Persian web app that works offline from browser storage. Each device stores its own copy first, and an optional private Vercel Blob endpoint syncs workspace snapshots when a sync key is configured, so the app stays usable without a network or an account.

## 📊 Status

| | | |
|---|---|---|
| 📦 Version | `6.1.6.0`, the value in [`VERSION`](VERSION) | one number |
| 🧪 Tests | 2 tests in [`tests/test_readme.py`](tests/test_readme.py) for the README contract, all passing; the app suite adds 308 Node tests | `npm run verify` |
| 🐍 Runtime | Node.js `22.19.0` pinned in [`.nvmrc`](.nvmrc) for the build and app tests; Python 3 for the README contract | two toolchains |
| ⚡ Entry point | `npm run build` builds `public/`; `node tests/csp-server.cjs` serves it with production headers | one command |
| 📥 Input | Browser `localStorage` with an IndexedDB mirror, optional JSON backup, and optional cloud sync guarded by `K18OS_SYNC_KEY`; nothing is pre-seeded | local or key-protected cloud |

📌 **What is not claimed here:** background push while the app is closed, encryption at rest, multi-user accounts and native app-store packages are not implemented.

## 🌐 Live

[![k18os.vercel.app](docs/brand/live.svg)](https://k18os.vercel.app)

🌐 **Live** — [k18os.vercel.app](https://k18os.vercel.app) · production deployment on Vercel from `main`

## 🧭 What it is

<p align="center">
  <img src="docs/brand/about.jpg" alt="K18OS Command Center dashboard in Persian, right to left">
</p>

K18OS is a Persian-first, right-to-left web app for planning and running daily life. It combines an inbox and manual execution queues, projects with phases and deliverables, master plans, a 24-hour Jalali weekly planner, resources and notes, reviews, study tracking, and a notification center. It installs as a PWA from Chrome on Android over HTTPS, and the same static shell is deployed to Vercel.

The app refuses to invent data: new workspaces start without sample projects or seeded personal records, dashboard charts use saved records only, and project progress is calculated only from deliverables that are actually complete; otherwise it shows Unknown.

- 🧩 **Pieces** — [`source-snapshot/`](source-snapshot/) holds the canonical client modules, styles, service worker and tests; [`api/state.js`](api/state.js) is the cloud state endpoint; [`tools/`](tools/) builds, bundles, minifies and verifies the shipped artifact; [`docs/`](docs/) keeps product contracts and operations notes; [`palette/`](palette/) and [`docs/brand/`](docs/brand/) hold this page's format and assets.
- 🔁 **Loop** — the client loads local state, renders the workspace views, saves normalized snapshots to `localStorage` and an IndexedDB mirror, and queues `PUT /api/state` when a sync key is present; concurrent writes are merged with ETags and tombstones.
- 🚫 **Refusal** — the cloud endpoint fails closed with `503` when no key is configured, answers `401` to a wrong key, and never serves the state without authentication; the client never fabricates progress, activity or sample records.

## ⚙ How it works

`source-snapshot/app.js` owns workspace state; pure modules handle Jalali dates, queue ordering, project phases, plan links, validation, merging and chart math without touching the DOM. `persist()` writes to `localStorage` and mirrors the snapshot to IndexedDB every 800 ms after a successful save. When cloud sync is configured, `queueCloudSync()` sends the snapshot with `If-Match`; a `409` response triggers a merge in `data-layer.js` so both devices keep their edits instead of one overwriting the other.

| Step | File | What it decides |
|---|---|---|
| 1️⃣ | [`source-snapshot/orb-loader.js`](source-snapshot/orb-loader.js), [`index.html`](source-snapshot/index.html), [`design-system.css`](source-snapshot/design-system.css) | Boots the splash screen, loads self-hosted fonts, and registers the service worker for offline shell caching |
| 2️⃣ | [`app.js`](source-snapshot/app.js), [`data-layer.js`](source-snapshot/data-layer.js), [`storage.js`](source-snapshot/storage.js), [`persistence.js`](source-snapshot/persistence.js) | Owns state, validates and normalizes snapshots, writes local and IndexedDB copies, queues cloud sync and merges conflicts |
| 3️⃣ | [`views.js`](source-snapshot/views.js), [`views-app.js`](source-snapshot/views-app.js), [`time-engine.js`](source-snapshot/time-engine.js), [`project-engine.js`](source-snapshot/project-engine.js), [`plan-engine.js`](source-snapshot/plan-engine.js), [`execution-engine.js`](source-snapshot/execution-engine.js) | Renders the workspace views, Jalali calendar, manual NOW/NEXT/SOMEDAY queues, project phases and deliverables, and master-plan links from saved records |
| 4️⃣ | [`api/state.js`](api/state.js), [`vercel.json`](vercel.json), [`vercel-build.sh`](vercel-build.sh) | Protects `/api/state`, limits requests, builds and gates the artifact, and applies CSP, HSTS and `noindex` headers |

### Workspace views

- **خانه (Home):** an analytical dashboard with selectable 7/30/90-day ranges, real task history, completion trends, project milestones, workload and flow charts, a project-portfolio treemap and source drill-downs.
- **اجرا (Execute):** inbox, NOW, NEXT, SOMEDAY and completed work; queues have no fixed capacity and manual order is saved per item, with status, recurrence, tags, history, search, filters and sorting.
- **پروژه‌ها (Projects):** phases, milestones, deliverables, cycle-free dependencies, risks, blockers and decisions; progress comes only from completed deliverables.
- **مسترپلن (Master plan):** one life phase under one named plan; tasks, projects, events and notes carry the plan and phase labels without losing their own identity.
- **هاب (Hub), تقویم (Calendar), منابع (Resources), تنظیمات (Settings):** ten core life domains with desktop shortcuts and a mobile directory; a 24-hour Jalali weekly planner with recurring events and deadlines; searchable papers, articles and notes; theme, backup/restore, PWA install guidance and seven independent notification categories.

### Data and cloud sync

Local-first use needs no configuration. Data is cached locally, and the deployed static shell stays public while `/api/state` is protected by `K18OS_SYNC_KEY`:

1. Generate a key of at least 24 characters, for example `openssl rand -base64 36`.
2. In the Vercel project, open **Settings › Environment Variables**, add `K18OS_SYNC_KEY` for **All Environments**, and save.
3. Redeploy so the deployment picks up the new environment value.
4. On each device, open **تنظیمات › ذخیره‌سازی**, paste the key and press **ذخیرهٔ کلید**. The key is stored only in that browser's `localStorage` and sent as an `X-K18OS-Key` header.

The endpoint validates the workspace schema, caps payloads at 2 MiB, uses ETag preconditions, and applies a per-IP budget of 60 requests per minute and 10 failed attempts per minute, answering `429` with `Retry-After` when exceeded. Without `K18OS_SYNC_KEY` it answers `503`; a wrong key answers `401`, and cross-origin writes answer `403`. Rotating the key takes effect after the next deployment, and every device must save the new key again. The sync key is a single-owner gate, not a multi-user identity model.

### Privacy and notifications

The deployed site is deliberately kept out of search indexes with `X-Robots-Tag: noindex, nofollow, noarchive`; only the sync endpoint is key-protected, so treat the workspace as private-by-obscurity rather than a hardened secret store and keep highly sensitive material out of it. The notification engine evaluates real local task, calendar, study and review data while the app is open; daily check-in defaults to 20:30 and is configurable. Browser notifications require explicit permission, history and preferences stay in the browser, and true background push while the app is closed is not implemented.

## ⚡ Quickstart

Requires **Node.js 22.19.0** (the value in `.nvmrc`) and **Python 3** for the README contract.

```bash
npm ci
npm run verify
npm run build
node tests/csp-server.cjs
python3 -m unittest discover -s tests -t tests -v
```

`npm ci` installs the locked dependencies. `npm run verify` runs ESLint, TypeScript `--checkJs` over the client modules and service worker, syntax checks, and the 308 Node tests. `npm run build` runs the same `vercel-build.sh` as Vercel: it bundles `kernel.js`, minifies and compresses the artifact, enforces the byte budgets and verifies the result in `public/`. `node tests/csp-server.cjs` serves that output at `http://127.0.0.1:4175/` with the production header set and CSP enforced. The final command runs the README contract tests.

Open `http://127.0.0.1:4175/` for a first real run: the app boots with an empty workspace and saves data in the browser. To install on Android, deploy over HTTPS, open the site in Chrome and choose **Install app** or **Add to Home screen**. To enable cross-device sync, set `K18OS_SYNC_KEY` in Vercel, redeploy, and save the same key under **تنظیمات › ذخیره‌سازی** on each device.

## 🚫 Limits and non-claims

| Not claimed | Why it matters |
|---|---|
| ❌ Background push while the app is fully closed | Notifications are evaluated only while the app is open; true push needs a push service and backend. |
| ❌ Encryption at rest or a hardened secret store | Workspace JSON is stored in browser storage and the private Blob store without application-level encryption; keep highly sensitive material out and keep a JSON backup. |
| ❌ Multi-user accounts | This deployment is intentionally single-owner; `K18OS_SYNC_KEY` is one shared gate, not a per-user identity model. |
| ❌ Native APK or iOS package | The product is an installable PWA; Android Chrome installation is documented, while a native package and the iOS install path were not verified. |
| ❌ Real-device and screen-reader verification | Automated checks run Chromium layouts, axe audits, contrast and keyboard flows; a physical phone and a real screen-reader session are not part of CI. |
| ❌ Sync while the browser is closed | Offline writes continue locally and retry on reconnect or focus; a closed browser does not send cloud writes. |

## 🧪 Tests

```bash
npm run verify
python3 -m unittest discover -s tests -t tests -v
```

The application suite is **308 Node tests** (`node --test source-snapshot/tests/*.test.cjs`) plus ESLint and `tsc --checkJs` type checking; `npm run verify` runs all of them. The browser suites (`tests/browser-acceptance.cjs` with axe and responsive layouts, and `tests/perf-budget.cjs`) need Playwright and Chromium and run in CI rather than in `npm run verify`.

[`tests/test_readme.py`](tests/test_readme.py) holds the two Python contract tests that keep this page tied to the tree: the version matches [`VERSION`](VERSION), the Status test count matches the number of `TestCase` tests under `tests/test_*.py`, both language pages follow the section order in [`palette/tokens.json`](palette/tokens.json), shell blocks and the live line match between the pages, relative links and brand assets exist, badge values match, and banned words are absent. The second test proves a stale count is actually reported. That is why the badge and Status row say **2 tests**: it is the count defined by the Readme Palette contract, while the app's 308 Node tests are listed separately above.

GitHub Actions ([`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)) runs the README contract, `npm run verify`, the canonical build, browser acceptance, and the mobile performance budget on every push and pull request; on `main` it also waits for the deployment and compares the live origin with the built artifact byte for byte. The separate uptime workflow checks the production shell, CSP header, `/api/state` returning `401`, and key assets every 15 minutes.

## ⭐ Star history

[![Star History Chart](https://api.star-history.com/svg?repos=supremeloki/K18OS&type=Date)](https://star-history.com/#supremeloki/K18OS&Date)

## 📄 License

MIT; see [`LICENSE`](LICENSE).

<p align="center">
  <img src="docs/brand/hero.jpg" alt="MK18.Dev">
</p>

<p align="center">
  📮 <a href="mailto:mk18.dev@gmail.com">mk18.dev@gmail.com</a> · 🧰 part of the MK18.Dev shelf
</p>
