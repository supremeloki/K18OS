#!/usr/bin/env bash
set -euo pipefail

test -s source-snapshot/index.html
test -s source-snapshot/manifest.webmanifest
test -s source-snapshot/sw.js

(
  cd source-snapshot
  npm run verify
)
# JavaScript type checking: tsc reads the JSDoc annotations and the ambient
# globals declaration (types/k18os-globals.d.ts). The service worker is checked
# with the WebWorker lib in its own project.
npm run typecheck

# Audit the exact installed production dependency tree before packaging. The JSON
# form matters: `npm audit` exits non-zero both for a real advisory and for an
# unreachable registry, and only the first one may stop a release.
audit_json=$(mktemp)
npm audit --omit=dev --json > "$audit_json" 2>/dev/null || true
node -e '
  const fs = require("fs");
  let report = null;
  try { report = JSON.parse(fs.readFileSync(process.argv[1], "utf8")); } catch { report = null; }
  if (!report || !report.metadata) {
    console.error("build: npm audit did not return a report (registry/audit endpoint unreachable); advisory gate skipped");
    process.exit(0);
  }
  const counts = report.metadata.vulnerabilities || {};
  const blocking = (counts.high || 0) + (counts.critical || 0);
  console.log("build: production advisories — critical " + (counts.critical || 0) + ", high " + (counts.high || 0) + ", moderate " + (counts.moderate || 0) + ", low " + (counts.low || 0));
  if (blocking > 0) {
    console.error("build: " + blocking + " high/critical advisories in the production dependency tree");
    process.exit(1);
  }
' "$audit_json"
rm -f "$audit_json"
node --check tests/browser-acceptance.cjs

# Build into a directory that cannot contain leftovers. Copying into an existing
# public/ used to keep every deleted asset: a removed font stayed in the shipped
# artifact and kept counting against its budget, so the gate could never see the
# win. public/ is generated output (gitignored), never a source.
rm -rf public
mkdir -p public
cp source-snapshot/index.html \
   source-snapshot/styles.css \
   source-snapshot/design-system.css \
   source-snapshot/orb-loader.js \
   source-snapshot/time-engine.js \
   source-snapshot/core.js \
   source-snapshot/execution-engine.js \
   source-snapshot/project-engine.js \
   source-snapshot/plan-engine.js \
   source-snapshot/data-layer.js \
   source-snapshot/storage.js \
   source-snapshot/persistence.js \
   source-snapshot/life-domain-engine.js \
   source-snapshot/charts.js \
   source-snapshot/glass-fold.js \
   source-snapshot/app-runtime.js \
   source-snapshot/view-logic.js \
   source-snapshot/workspace-search.js \
   source-snapshot/app-forms.js \
   source-snapshot/app-modal-sections.js \
   source-snapshot/views.js \
   source-snapshot/views-app.js \
   source-snapshot/app.js \
   source-snapshot/settings.js \
   source-snapshot/notifications.js \
   source-snapshot/manifest.webmanifest \
   source-snapshot/sw.js \
   source-snapshot/icon.svg \
   source-snapshot/icon-180.png \
   source-snapshot/icon-192.webp \
   source-snapshot/icon-512.webp \
   source-snapshot/mk18-badge.webp \
   public/

# Self-hosted webfonts: one local, cacheable origin instead of a third-party CSS chain.
mkdir -p public/fonts
cp source-snapshot/fonts/*.woff2 source-snapshot/fonts/OFL-*.txt public/fonts/

# Collapse the deferred application modules into one kernel.js so first load
# stops paying a request (and a connection round trip) per module. Only the
# artifact is rewritten: the canonical sources keep their individual files and
# their document order. orb-loader.js stays separate so the splash paints first.
node tools/bundle.cjs public

# Shrink the bytes the browser downloads. Only the artifact is minified: the
# canonical sources stay readable for review and for the test suite.
node tools/minify.cjs public
# A real optimizer on top of whitespace removal: constants folded, locals renamed.
# It degrades to a logged no-op when the optional devDependency is absent.
node tools/compress.cjs public
# Name the cache after the bytes that actually ship. This has to run last of the
# artifact rewriters: a service worker only updates when its own file changes, so
# the name must be a fingerprint of the final payload, not of the build count.
node tools/cache-name.cjs public
# The readable budget table runs before the syntax checks so an overrun is the
# first thing the log shows.
node tools/budget.cjs public
node --check public/kernel.js
node --check public/sw.js
# The cache name must have been stamped from the final bytes. A build that ships
# the source label means the stamp step was skipped or ran too early, and every
# installed client would keep the previous shell.
grep -q 'CACHE_NAME *= *"k18os-v6-1-6-0-release-[0-9]' public/sw.js
if grep -q 'CACHE_NAME *= *"k18os-v6-1-6-0-release-2"' public/sw.js; then
  echo 'the artifact still carries the source cache name; run tools/cache-name.cjs after compression' >&2
  exit 1
fi

# Verify the exact production artifact, not only the canonical source tree.
test -s public/index.html
test -s public/design-system.css
test -s public/orb-loader.js
test -s public/kernel.js
test -s api/state.js
test -s api/failure-budget.js
test -s package.json
node --check api/state.js
node --check api/failure-budget.js
grep -q 'createFailureBudget' api/state.js
grep -q 'globalFailureBudget' api/state.js
grep -q '"type": "module"' package.json
grep -q 'export default { fetch: handler };' api/state.js
grep -q 'K18OS V6.1.6.0' public/index.html
grep -q 'id="appSplash"' public/index.html
grep -q 'id="bootEmblem"' public/index.html
grep -q 'id="bootSkip"' public/index.html
grep -q 'mk18-badge.webp' public/index.html
grep -q 'orb-loader.js' public/index.html
grep -q 'src="kernel.js" defer></script>' public/index.html
test "$(grep -o 'src="kernel.js"' public/index.html | wc -l | tr -d ' ')" = 1
test ! -e public/app.js
test ! -e public/views.js
test ! -e public/views-app.js
test ! -e public/execution-engine.js
test ! -e public/project-engine.js
test ! -e public/plan-engine.js
test ! -e public/data-layer.js
test ! -e public/storage.js
test ! -e public/time-engine.js
test ! -e public/life-domain-engine.js
grep -q "\./kernel\.js" public/sw.js
# The one storage seam must be inside the kernel, not left as a stray file.
grep -q 'K18Storage' public/kernel.js
# The workspace view layer must ship inside the kernel too: a build that drops
# views-app.js boots a shell with no renders.
grep -q 'K18AppViews' public/kernel.js
# The animated glass backdrop must be part of the kernel, and the mobile bar must
# ship its travelling lens, otherwise the released look silently regresses.
grep -q 'glass-fold-canvas' public/kernel.js
grep -q 'mobile-nav-lens' public/kernel.js
grep -q 'treemap-tile' public/kernel.js
grep -q 'treemap-svg' public/design-system.css
grep -q 'apple-touch-icon' public/index.html
test -s public/icon-180.png
test -s public/mk18-badge.webp
test -s public/icon.svg
grep -q 'mergeExternalSnapshot' public/kernel.js
# The durable mirror must ship inside the kernel; without it a cleared
# localStorage is still the end of the workspace.
grep -q 'K18Persistence' public/kernel.js
grep -q 'createIndexedDbAdapter' public/kernel.js
grep -Eq 'font-size:(16px|var\(--fs-16\))' public/design-system.css
grep -q 'mobile-nav-lens{position:absolute' public/design-system.css
grep -q -- 'width:var(--lens-w,58px)' public/design-system.css
grep -q 'mobile-nav-lens__band{' public/design-system.css
grep -q 'mobile-nav-lens__glint{' public/design-system.css
grep -q -- '--nav-shell-top' public/design-system.css
grep -q -- 'var(--nav-lens)' public/design-system.css
grep -q ':root\[data-theme="light"\]' public/design-system.css
grep -q -- '--lens-x' public/kernel.js
grep -q -- '--lens-w' public/kernel.js
grep -q 'data:image/webp;base64' public/icon.svg
test -s public/icon-192.webp
grep -q 'startWhenReady' public/kernel.js
# The sync endpoint must keep its brute-force budget, and a plan merge must stay
# phase-level, otherwise a device silently loses a phase it added offline.
grep -q 'RATE_MAX_FAILURES' api/state.js
grep -q 'Retry-After' api/state.js
grep -q 'mergePlanPhases' public/kernel.js
grep -q 'planPhases' public/kernel.js
# Keep the payload win: the optimized kernel and the whole artifact have a hard
# ceiling, so a change that ships 60KB of extra bytes fails here instead of on
# someone's phone.
test "$(wc -c < public/kernel.js | tr -d ' ')" -le 333000
artifact_bytes=$(find public -type f -printf '%s\n' | awk '{ total += $1 } END { print total }')
test "$artifact_bytes" -le 802500
# The splash controller compresses with the rest of the artifact, so the gate
# pins what survives mangling: the session key it writes, the leave class the
# stylesheet animates, and the exit control the contract names.
node --check public/orb-loader.js
grep -q 'k18os-boot-seen' public/orb-loader.js
grep -q 'boot-screen--leaving' public/orb-loader.js
grep -q 'splashRecovery' public/orb-loader.js
test -s public/fonts/vazirmatn-arabic.woff2
test -s public/fonts/sora-latin.woff2
# The maker's mark is set in Paladins and the face ships with the artifact, so the
# splash never falls back to Sora on a device that has not installed it.
test -s public/fonts/paladins-latin.woff2
# latin-ext covered U+0100-U+02BA, which no string in the source uses; the 34KB it
# cost was pure dead weight in both the artifact and the precache.
if grep -q 'latin-ext' public/styles.css public/sw.js; then
  echo 'the artifact must not ship or precache the dead latin-ext subsets' >&2
  exit 1
fi
grep -q "url(fonts/paladins-latin.woff2)" public/styles.css
grep -q "b-maker{font-family:'Paladins'" public/styles.css
# The splash wordmark is Archivo 600, subset and self-hosted.
grep -q "url(fonts/archivo-600.woff2)" public/styles.css
test -s public/fonts/archivo-600.woff2
# The boot screen carries the brand: the rail names the three real steps, and no
# separate status log ships beside it.
if grep -q 'boot-stage-row' public/index.html; then
  echo 'the splash must not print a technical stage caption' >&2
  exit 1
fi
grep -q 'class="b-rail"' public/index.html
# In-app marks stay square; only the splash emblem is a circle.
if grep -Eq 'topbar \.avatar img\{[^}]*border-radius:(50%|var\(--r-circle\))' public/design-system.css; then
  echo 'the header logo must keep the square tile, not a circle' >&2
  exit 1
fi
grep -q "url(fonts/vazirmatn-arabic.woff2)" public/styles.css
if grep -rq 'fonts\.googleapis\.com\|fonts\.gstatic\.com' public/index.html public/styles.css; then
  echo 'third-party font origin leaked into the artifact' >&2
  exit 1
fi
