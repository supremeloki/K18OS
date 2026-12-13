'use strict';

// Stamp the artifact's cache namespace with a fingerprint of the bytes it ships.
//
// Why this is a separate, final step: a service worker only updates when the
// browser sees a changed sw.js, so CACHE_NAME has to be a function of the
// payload. The first attempt derived it inside bundle.cjs, which sees the
// pre-minified sources: those still carry the checkout's line endings, so the
// same commit produced release-2103640760 on Windows and release-564181783 on
// the Linux builder, and `verify-deploy` reported sw.js DIFF while every other
// file matched. Hashing the finished artifact instead makes the name identical
// wherever the same bytes are produced, which is the property the deploy gate
// needs.
//
// What it does: read kernel.js, index.html, styles.css and design-system.css
// from the artifact, hash their bytes, and replace the trailing number of
// CACHE_NAME in sw.js. Everything else in sw.js is left alone.
//
// Usage: node tools/cache-name.cjs [directory]   (default: public)

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const CACHE_NAME_PATTERN = /CACHE_NAME\s*=\s*(['"])([^'"]+)\1/;
// The payload this name describes. Fonts and icons are release assets that do
// not change between content builds; the four files here are the code the cache
// exists to serve.
const STAMPED_FILES = ['kernel.js', 'index.html', 'styles.css', 'design-system.css'];

function cacheNameFor(cacheName, seed) {
  if (!/-\d+$/.test(cacheName)) {
    throw new Error('cache-name: CACHE_NAME "' + cacheName + '" must end in a numeric release suffix');
  }
  if (typeof seed !== 'string' || !seed.length) {
    throw new Error('cache-name: the cache name needs the shipped bytes as a seed');
  }
  const print = crypto.createHash('sha256').update(seed).digest('hex').slice(0, 8);
  return cacheName.replace(/-\d+$/, '') + '-' + String(parseInt(print, 16));
}

function shippedSeed(directory) {
  return STAMPED_FILES.map(name => {
    const file = path.join(directory, name);
    if (!fs.existsSync(file)) throw new Error('cache-name: the artifact is missing ' + name);
    // Line endings are a property of the checkout, not of the app: index.html
    // survives minification with CRLF on Windows and LF on the Linux builder, and
    // the two artifacts are otherwise byte-identical. Hashing the raw bytes made
    // one commit produce two names (release-11101530 here, release-1267754262 on
    // the builder). tools/verify-deploy.cjs already compares files the same way.
    return fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  }).join('\n');
}

function stamp(directory) {
  const swPath = path.join(directory, 'sw.js');
  if (!fs.existsSync(swPath)) throw new Error('cache-name: no sw.js in ' + directory);
  const sw = fs.readFileSync(swPath, 'utf8');
  const match = CACHE_NAME_PATTERN.exec(sw);
  if (!match) throw new Error('cache-name: sw.js has no CACHE_NAME');
  const quote = match[1];
  const name = cacheNameFor(match[2], shippedSeed(directory));
  const next = sw.replace(CACHE_NAME_PATTERN, 'CACHE_NAME = ' + quote + name + quote);
  fs.writeFileSync(swPath, next, 'utf8');
  return name;
}

function main() {
  const directory = path.resolve(process.argv[2] || 'public');
  console.log('cache-name: ' + stamp(directory));
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { CACHE_NAME_PATTERN, STAMPED_FILES, cacheNameFor, shippedSeed, stamp };
