# K18OS — Personal Operating System

**Release:** 6.1.6.0 · Persian RTL · Mobile-first · Installable PWA

K18OS is a local-first personal operating system with private cross-device cloud sync for daily execution, study, projects and life tracking.

## App structure
- **خانه:** analytical dashboard with selectable 7/30/90-day ranges, real task history, completion trends, project milestones, workload/flow charts and source drill-downs.
- **پروژه‌ها:** فازها، milestoneها، خروجی‌های قابل تحویل، وابستگی‌های بدون چرخه، ریسک/مانع/تصمیم و پیشرفت محاسبه‌شده فقط از خروجی‌های تکمیل‌شده.
- **اجرا:** inbox, NOW (maximum 3 active items), NEXT (maximum 5 active items), SOMEDAY and completed work; status, recurrence, tags, history, search, filters and sorting.
- **هاب:** ten core domains, with direct desktop shortcuts and a complete mobile directory.
- **مسترپلن:** یک فاز از زندگی را زیر یک پلن نام‌گذاری می‌کند؛ کارها، پروژه‌ها، رویدادها و یادداشت‌ها برچسب پلن و فاز می‌گیرند، بدون اینکه هویت مستقلشان از دست برود.
- **تقویم:** 24-hour Jalali weekly planner, detailed seven-day agenda, recurring weekly events and task deadlines.
- **تنظیمات:** theme selection, JSON backup/restore, PWA installation guidance and seven independent notification categories.
- **پروژه‌ها و منابع:** links to repositories, demos, articles, papers, authors, publication year and abstracts.
- **UX:** responsive web patterns informed by Apple HIG, readable Persian typography, keyboard access, and reduced-motion/transparency preferences. The dedicated `source-snapshot/design-system.css` keeps this layer isolated from legacy component styles.

## Android installation
This is a real web PWA, not an APK or a standalone HTML file. After successful HTTPS deployment, open the site in Chrome on Android and choose **Install app** or **Add to Home screen**. The manifest and service worker are deployed beside the app with same-origin relative paths.

## CI and deployment

The Vercel native build pipeline is the active build-time verification path for Git-triggered deployments. `vercel.json` keeps dependency installation separate from the build and runs `bash vercel-build.sh` as the build command.

The build script runs the canonical source checks (`npm run check`) and automated tests (`npm test`) in `source-snapshot`, type-checks every application module with `tsc --checkJs` (`npm run typecheck`), validates the API entry point, copies the verified PWA files into `public/`, and checks the resulting deployment artifact. A deployment reaches **READY** only after this build command succeeds. The verified build currently reports **308 tests passed, 0 failed**.

The toolchain needs **Node >= 22.19.0**, pinned once in `.nvmrc`. That is not cosmetic: `jsdom` reaches `undici@8`, which binds `zlib.createZstdDecompress` while the module loads, so an older runtime fails every jsdom test on import. The CI workflow reads its version from `.nvmrc` and a test fails if any workflow pins a second version.

GitHub Actions remains a separate workflow; its status is not represented as successful by a green Vercel deployment. A Vercel Preview marked READY proves that this commit passed the Vercel build pipeline, but it is not a Production release and does not by itself prove that GitHub branch-protection checks are configured. Verify the exact commit and preview before any separately approved Production promotion.

This project is on Vercel Hobby and its GitHub repository is public for source review. Under Vercel's current Hobby collaboration rules, Git deployments are accepted only when Vercel can associate the commit author with the owner of the Hobby team. Keep commits authored by the GitHub identity connected to the Vercel account that owns this project. Never promote a deployment to Production until the approved commit and its build verification have been confirmed.

## Cloud sync setup
Local-first use needs no configuration. Cloud sync needs one deployment secret, set once by the owner:

1. Generate a key of at least 24 characters, for example `openssl rand -base64 36`.
2. In the Vercel project, open **Settings › Environment Variables**, add `K18OS_SYNC_KEY` with that value for **All Environments**, and save.
3. Redeploy, because a deployment reads its environment at build/invocation time.
4. On each device, open **تنظیمات › ذخیره‌سازی**, paste the key and press **ذخیرهٔ کلید**. The key is written only to that browser's `localStorage` and sent as an `X-K18OS-Key` header.

Without the variable the endpoint answers `503` instead of exposing the workspace. A wrong key answers `401`.

**Rotating or losing the key.** Changing `K18OS_SYNC_KEY` takes effect after the next deployment; the stored workspace is not re-encrypted or deleted, but every device must paste the new key again. If a device lost its key, do not wipe the browser: set a new value, redeploy, then enter it in Settings › Storage and run **تست اتصال**. A deployment without the variable serves nobody, so removing it is a safe way to close cloud sync immediately.

## Data, privacy and notifications
- Tasks, projects, events, reviews, notes, exam progress, notification history/preferences, daily check-ins and theme preferences are cached locally and synchronized through a private Vercel Blob store.
- The static app shell is public so it can load without a Vercel login. The `/api/state` endpoint is protected by a deployment sync key (`K18OS_SYNC_KEY`), entered once per device in Settings › Storage; requests without the key receive `401`, and a deployment without a configured key fails closed with `503`.
- Writes use ETag preconditions to detect concurrent changes. Local-first writes continue while offline and are retried on reconnect/focus. JSON backup/restore remains available as an independent backup path.
- The server-side private Blob API enforces a 2 MiB payload cap and validates the workspace schema. Do not treat the sync key as a multi-user identity model; this deployment is intentionally single-owner.
- The seven-category notification engine evaluates actual local task, calendar, study and review data while the app is open. Daily Check-in defaults to 20:30 and is configurable.
- Browser notifications require explicit permission. True background push while the app is fully closed is **not implemented**; it requires a push service and backend.
- Notification history, preferences and daily check-ins are stored locally in this browser.
- The deployed site is publicly reachable and deliberately kept out of search indexes with `X-Robots-Tag: noindex, nofollow, noarchive`; only the sync endpoint is key-protected. Treat the UI as private-by-obscurity, not as a hardened secret store, and keep highly sensitive material out of it.

## Verify locally
```bash
npm run verify          # lint + typecheck + source checks + 308 Node tests
node tests/csp-server.cjs &   # serves public/ with the vercel.json header set
K18OS_BASE_URL=http://127.0.0.1:4175 node tests/browser-acceptance.cjs
```

`tests/csp-server.cjs` serves the built artifact with the same headers `vercel.json` declares, and promotes the report-only policy to an enforcing one, so the browser suite proves that enforcement causes no refused script, console error or failed request. The suite also fails on any unexpected console error or failed request, audits the plans view (WCAG, five themes, stored XSS), and reproduces a 409 write conflict to prove the client merges instead of dropping the local edit.

## Product and data contracts
- Phase 1 product contract: docs/phase-1-product-contract.md
- Phase 2 UX information architecture and visual system: docs/phase-2-ux-ia-design-system.md
- Phase 3 core architecture and data foundation: docs/phase-3-core-data-foundation.md
