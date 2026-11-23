# K18OS — Personal Operating System

**Release:** 5.7.1 · Persian RTL · Mobile-first · Installable PWA

K18OS is a local-first personal operating system with private cross-device cloud sync for daily execution, study, projects and life tracking.

## App structure
- **خانه:** analytical dashboard with selectable 7/30/90-day ranges, real task history, completion trends, project milestones, workload/flow charts and source drill-downs.
- **پروژه‌ها:** فازها، milestoneها، خروجی‌های قابل تحویل، وابستگی‌های بدون چرخه، ریسک/مانع/تصمیم و پیشرفت محاسبه‌شده فقط از خروجی‌های تکمیل‌شده.\n- **اجرا:** inbox, NOW (maximum 3 active items), NEXT (maximum 5 active items), SOMEDAY and completed work; status, recurrence, tags, history, search, filters and sorting.
- **هاب:** ten core domains, with direct desktop shortcuts and a complete mobile directory.
- **تقویم:** 24-hour Jalali weekly planner, detailed seven-day agenda, recurring weekly events and task deadlines.
- **تنظیمات:** theme selection, JSON backup/restore, PWA installation guidance and seven independent notification categories.
- **پروژه‌ها و منابع:** links to repositories, demos, articles, papers, authors, publication year and abstracts.
- **UX:** responsive web patterns informed by Apple HIG, readable Persian typography, keyboard access, and reduced-motion/transparency preferences. The dedicated `source-snapshot/design-system.css` keeps this layer isolated from legacy component styles.

## Android installation
This is a real web PWA, not an APK or a standalone HTML file. After successful HTTPS deployment, open the site in Chrome on Android and choose **Install app** or **Add to Home screen**. The manifest and service worker are deployed beside the app with same-origin relative paths.

## CI and deployment

GitHub Actions verifies the canonical source and runs the automated test suite. A successful CI run alone is not proof of a successful production deployment; verify both CI and the Vercel deployment status.

This project is on Vercel Hobby and uses a private GitHub repository. Under Vercel's current Hobby collaboration rules, Git deployments are accepted only when Vercel can associate the commit author with the owner of the Hobby team. Keep commits authored by the GitHub identity connected to the Vercel account that owns this project. If a Git-triggered deployment is blocked by this author check, the existing Vercel project can still be deployed manually from its connected Git source; this fallback does not replace the required CI checks. Never promote a deployment to Production until the approved commit and required tests have been verified.

## Data, privacy and notifications
- Tasks, projects, events, reviews, notes, exam progress, notification history/preferences, daily check-ins and theme preferences are cached locally and synchronized through a private Vercel Blob store.
- The production app is protected by Vercel SSO. Only an authenticated account with access to the private Vercel team can reach the app/API; anonymous API requests are redirected to the Vercel login wall.
- Writes use ETag preconditions to detect concurrent changes. Local-first writes continue while offline and are retried on reconnect/focus. JSON backup/restore remains available as an independent backup path.
- The server-side private Blob API enforces a 2 MiB payload cap and validates the workspace schema. Do not treat SSO as a substitute for a dedicated multi-user identity model; this deployment is intentionally single-owner.
- The seven-category notification engine evaluates actual local task, calendar, study and review data while the app is open. Daily Check-in defaults to 20:30 and is configurable.
- Browser notifications require explicit permission. True background push while the app is fully closed is **not implemented**; it requires a push service and backend.
- Notification history, preferences and daily check-ins are stored locally in this browser.
- A deployed static site may be publicly reachable even when its source repository is private. Do not enter highly sensitive information unless site access control has been configured.

## Verify locally
```bash
npm run verify
```

## Product and data contracts
- Phase 1 product contract: docs/phase-1-product-contract.md
- Phase 2 UX information architecture and visual system: docs/phase-2-ux-ia-design-system.md
- Phase 3 core architecture and data foundation: docs/phase-3-core-data-foundation.md
