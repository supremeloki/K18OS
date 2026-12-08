#!/usr/bin/env bash
set -euo pipefail

test -s source-snapshot/index.html
test -s source-snapshot/manifest.webmanifest
test -s source-snapshot/sw.js

(
  cd source-snapshot
  npm run verify
)

# Audit the exact installed production dependency tree before packaging.
npm audit --omit=dev
node --check tests/browser-acceptance.cjs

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
   source-snapshot/life-domain-engine.js \
   source-snapshot/charts.js \
   source-snapshot/glass-fold.js \
   source-snapshot/app.js \
   source-snapshot/settings.js \
   source-snapshot/notifications.js \
   source-snapshot/manifest.webmanifest \
   source-snapshot/sw.js \
   source-snapshot/icon.svg \
   source-snapshot/icon-180.png \
   source-snapshot/icon-192.webp \
   source-snapshot/icon-512.webp \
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
node --check public/kernel.js
node --check public/sw.js

# Verify the exact production artifact, not only the canonical source tree.
test -s public/index.html
test -s public/design-system.css
test -s public/orb-loader.js
test -s public/kernel.js
test -s api/state.js
test -s package.json
node --check api/state.js
grep -q '"type": "module"' package.json
grep -q 'export default { fetch: handler };' api/state.js
grep -q 'K18OS V6.1.6.0' public/index.html
grep -q 'id="appSplash"' public/index.html
grep -q 'id="thinkingOrb"' public/index.html
grep -q 'orb-loader.js' public/index.html
grep -q 'src="kernel.js" defer></script>' public/index.html
test "$(grep -o 'src="kernel.js"' public/index.html | wc -l | tr -d ' ')" = 1
test ! -e public/app.js
test ! -e public/execution-engine.js
test ! -e public/project-engine.js
test ! -e public/plan-engine.js
test ! -e public/data-layer.js
test ! -e public/time-engine.js
test ! -e public/life-domain-engine.js
grep -q "\./kernel\.js" public/sw.js
# The animated glass backdrop must be part of the kernel, and the mobile bar must
# ship its travelling lens, otherwise the released look silently regresses.
grep -q 'glass-fold-canvas' public/kernel.js
grep -q 'mobile-nav-lens' public/kernel.js
grep -q 'treemap-tile' public/kernel.js
grep -q 'treemap-svg' public/design-system.css
grep -q 'apple-touch-icon' public/index.html
test -s public/icon-180.png
grep -q 'mergeExternalSnapshot' public/kernel.js
grep -q 'font-size:16px' public/design-system.css
grep -q 'mobile-nav-lens{position:absolute' public/design-system.css
grep -q -- 'width:var(--lens-w,58px)' public/design-system.css
grep -q 'mobile-nav-lens__band{' public/design-system.css
grep -q 'mobile-nav-lens__glint{' public/design-system.css
grep -q 'background:#0a0d0e!important' public/design-system.css
grep -q 'opacity:.62' public/design-system.css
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
test "$(wc -c < public/kernel.js | tr -d ' ')" -le 340000
artifact_bytes=$(find public -type f -printf '%s\n' | awk '{ total += $1 } END { print total }')
test "$artifact_bytes" -le 850000
grep -q 'MIN_VISIBLE_MS = 250' public/orb-loader.js
test -s public/fonts/vazirmatn-arabic.woff2
test -s public/fonts/sora-latin.woff2
grep -q "url(fonts/vazirmatn-arabic.woff2)" public/styles.css
if grep -rq 'fonts\.googleapis\.com\|fonts\.gstatic\.com' public/index.html public/styles.css; then
  echo 'third-party font origin leaked into the artifact' >&2
  exit 1
fi
