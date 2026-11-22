# K18OS

Personal Operating System — Persian RTL, mobile-first installable PWA.

## Deploy
This repository is configured for GitHub Pages via GitHub Actions. Pushes to `main` run the deployment workflow. In repository Settings → Pages, set **Build and deployment** source to **GitHub Actions** if it is not already selected.

## Current scope
- Five-section navigation: Home, Hub, Master's entrance exam, Projects, Settings.
- Responsive dark/turquoise UI with Vazirmatn.
- Local task persistence in the current browser.
- PWA manifest and service worker for installation/offline app shell.

## Important limitations
This is the initial web release shell, not yet the complete multi-module K18OS platform. Tasks are stored locally per browser/device; there is no account, cloud sync, database, or background push service. Browser notification permission is only a basic test. Do not store sensitive personal information in this prototype.
