# K18OS — Personal Operating System

**Release:** 5.1.0 · Persian RTL · Mobile-first · Installable PWA

K18OS is a local-first personal operating system for daily execution, study, projects and life tracking.

## App structure
- **خانه:** analytical dashboard, Jalali activity heatmap, workload/flow charts and task/project summaries.
- **اجرا:** inbox, NOW (maximum 3 active items), NEXT (maximum 5 active items), SOMEDAY and completed work.
- **هاب:** projects, life domains, weekly review and the **کنکور کارشناسی ارشد** workspace.
- **تقویم:** Jalali month/week views, events and task deadlines.
- **تنظیمات:** theme selection, JSON backup/restore, PWA installation guidance and seven independent notification categories.
- **Notification Center:** critical, reminders, daily check-in, insights, progress, reviews and strategic alerts; with priorities, filters, read/resolved states and quiet hours.

## Android installation
This is a real web PWA, not an APK or a standalone HTML file. After successful HTTPS deployment, open the site in Chrome on Android and choose **Install app** or **Add to Home screen**. The manifest and service worker are deployed beside the app with same-origin relative paths.

## CI and deployment

GitHub Actions verifies the canonical source and runs the automated test suite. Vercel builds and deploys the static PWA from the private repository on commits to `main`. A successful CI run alone is not proof of a successful production deployment; verify both CI and the Vercel deployment status.

## Data, privacy and notifications
- Tasks, projects, events and settings are stored in this browser's local storage. They are not sent to this repository or a cloud database.
- There is no account system, cloud sync, server database or server-side encryption in this release. Use Settings → JSON backup/restore to move data between devices.
- The seven-category notification engine evaluates actual local task, calendar, study and review data while the app is open. Daily Check-in defaults to 20:30 and is configurable.
- Browser notifications require explicit permission. True background push while the app is fully closed is **not implemented**; it requires a push service and backend.
- Notification history, preferences and daily check-ins are stored locally in this browser.
- A deployed static site may be publicly reachable even when its source repository is private. Do not enter highly sensitive information unless site access control has been configured.

## Verify locally
```bash
npm run verify
```
