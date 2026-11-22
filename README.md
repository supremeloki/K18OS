# K18OS — Personal Operating System

**Release:** 4.6.1 · Persian RTL · Mobile-first · Installable PWA

K18OS is a local-first personal operating system for daily execution, study, projects and life tracking.

## App structure
- **خانه:** analytical dashboard, Jalali activity heatmap, workload/flow charts and task/project summaries.
- **اجرا:** inbox, NOW (maximum 3 active items), NEXT (maximum 5 active items), SOMEDAY and completed work.
- **هاب:** projects, life domains, weekly review and the **کنکور کارشناسی ارشد** workspace.
- **تقویم:** Jalali month/week views, events and task deadlines.
- **تنظیمات:** theme selection, JSON backup/restore, PWA installation guidance and browser notification preferences.

## Android installation
This is a real web PWA, not an APK or a standalone HTML file. After successful HTTPS deployment, open the site in Chrome on Android and choose **Install app** or **Add to Home screen**. The manifest and service worker are deployed beside the app with same-origin relative paths.

## GitHub Pages deployment
The GitHub Actions workflow restores the complete source from ordered, hash-verified repository chunks, runs the automated tests, reads the Pages configuration, builds the production folder and deploys it.

**One-time prerequisite:** a repository administrator must open **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**. The workflow cannot create a Pages site itself because the Actions `GITHUB_TOKEN` does not have the required repository-administration permission. For a private repository, GitHub Pages is available only on Pro, Team or Enterprise plans; GitHub Free supports Pages for public repositories. See [GitHub Pages availability](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages).

## Alternative hosting
A `vercel.json` build configuration is included. It reconstructs the same verified source archive into a static PWA output folder, allowing deployment from this private repository through a connected Vercel account without making the GitHub source public.

## Data, privacy and notifications
- Tasks, projects, events and settings are stored in this browser's local storage. They are not sent to this repository or a cloud database.
- There is no account system, cloud sync, server database or server-side encryption in this release. Use Settings → JSON backup/restore to move data between devices.
- Due-date checks and browser notifications work while the app is open and permission has been granted. True background push while the app is fully closed is **not implemented**; it requires a push service and backend.
- A deployed static site may be publicly reachable even when its source repository is private. Do not enter highly sensitive information unless site access control has been configured.

## Verify locally
```bash
npm run verify
```
