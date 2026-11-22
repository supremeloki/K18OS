#!/usr/bin/env bash
set -euo pipefail

test -s source-snapshot/index.html
test -s source-snapshot/manifest.webmanifest
test -s source-snapshot/sw.js

(
  cd source-snapshot
  npm run verify
)

mkdir -p public
cp source-snapshot/index.html \
   source-snapshot/styles.css \
   source-snapshot/orb-loader.js \
   source-snapshot/core.js \
   source-snapshot/charts.js \
   source-snapshot/app.js \
   source-snapshot/settings.js \
   source-snapshot/manifest.webmanifest \
   source-snapshot/sw.js \
   source-snapshot/icon.svg \
   source-snapshot/icon-192.webp \
   source-snapshot/icon-512.webp \
   public/
