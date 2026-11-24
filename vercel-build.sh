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
   source-snapshot/data-layer.js \
   source-snapshot/life-domain-engine.js \
   source-snapshot/charts.js \
   source-snapshot/app.js \
   source-snapshot/settings.js \
   source-snapshot/notifications.js \
   source-snapshot/manifest.webmanifest \
   source-snapshot/sw.js \
   source-snapshot/icon.svg \
   source-snapshot/icon-192.webp \
   source-snapshot/icon-512.webp \
   public/

# Verify the exact production artifact, not only the canonical source tree.
test -s public/index.html
test -s public/design-system.css
test -s public/orb-loader.js
test -s public/execution-engine.js
test -s public/project-engine.js
test -s public/data-layer.js
test -s public/time-engine.js
test -s public/life-domain-engine.js
test -s api/state.js
test -s package.json
node --check api/state.js
grep -q '"type": "module"' package.json
grep -q 'export default { fetch: handler };' api/state.js
grep -q 'K18OS V6.0.0' public/index.html
grep -q 'id="appSplash"' public/index.html
grep -q 'id="thinkingOrb"' public/index.html
grep -q 'orb-loader.js' public/index.html
grep -q 'MIN_VISIBLE_MS = 10000' public/orb-loader.js
