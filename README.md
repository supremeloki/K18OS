# K18OS — Personal Operating System

**Release:** 4.5.1 · Persian RTL · Mobile-first · Installable PWA

K18OS is a local-first personal operating system designed for daily execution and life/project tracking.

## App structure
- **خانه:** analytical dashboard, Jalali activity heatmap, workload/flow charts and project/task summaries.
- **اجرا:** inbox, NOW (maximum 3 active items), NEXT (maximum 5 active items), SOMEDAY and completed work.
- **هاب:** projects, life domains, weekly review and the **کنکور کارشناسی ارشد** workspace.
- **تقویم:** Jalali month/week views, events and task deadlines.
- **تنظیمات:** theme selection, JSON backup/restore, PWA install guidance and browser notification preferences.

## Android installation
This is a real web PWA, not an APK or a standalone HTML file. After successful GitHub Pages deployment, open the HTTPS site in Chrome on Android, then use **Install app** or **Add to Home screen** from Chrome's menu. The manifest and service worker are deployed beside the app with same-origin relative paths.

## Deployment
A push to `main` runs the GitHub Actions workflow:
1. Restore the source archive from verified, ordered chunks.
2. Run JavaScript syntax checks and automated tests.
3. Build the production Pages folder.
4. Configure Pages, upload the site artifact and deploy.

The workflow uses `enablement: true` to attempt to enable Pages automatically. Pages availability for a private repository depends on the GitHub plan and repository settings.

## Data, privacy and notification scope
- Tasks, projects, events and settings are stored in this browser's local storage. They are not sent to this repository or a cloud database.
- There is no account system, cloud sync, server database, or server-side encryption in this release. Use Settings → JSON backup/restore to move data between devices.
- Due-date checks and browser notifications work while the app is open and permission has been granted. True background push while the app is fully closed is **not implemented**; it requires a push service and backend.
- A deployed Pages site may be publicly reachable even when its source repository is private. Do not enter highly sensitive information unless site access control has been explicitly configured.

## Verify locally
```bash
npm run verify
```
