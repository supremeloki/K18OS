#!/usr/bin/env node
'use strict';

/*
 * Second build-stage compressor for the deployable artifact.
 *
 * The canonical sources stay readable; tools/minify.cjs already removes
 * whitespace without touching semantics. That pass cannot fold constants,
 * inline single-use helpers or rename locals, so this stage runs terser over
 * every shipped module and keeps function and class names, because the build
 * gates and the service worker assert on exported/literal names.
 *
 * terser is an optional devDependency: when a machine has not installed it,
 * this stage logs that it is skipping instead of failing an otherwise valid
 * build. The artifact is still produced by the dependency-free minifier.
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// orb-loader.js compresses with the rest: it is the script the splash must parse
// before it can paint, and the build gate now pins the session key it writes
// (`k18os-boot-seen`) rather than a source-level constant that mangling folds
// away. The canonical source keeps the header and the readable constant.
const SKIP = new Set();

function formatBytes(bytes) {
  return String(bytes).padStart(8) + ' B';
}

async function main() {
  const directory = path.resolve(process.argv[2] || 'public');
  let terser;
  try {
    ({ minify: terser } = require('terser'));
  } catch {
    // A release artifact must carry the optimizer's savings; a silent fallback
    // would ship the 20% heavier kernel the size gate is there to prevent.
    console.error('compress: terser is missing; install devDependencies before building the release artifact');
    process.exitCode = 1;
    return;
  }

  const files = fs.readdirSync(directory)
    .filter(name => name.toLowerCase().endsWith('.js') && !SKIP.has(name))
    .sort();
  if (!files.length) {
    console.error('compress: no JavaScript found in ' + directory);
    process.exitCode = 1;
    return;
  }

  let before = 0;
  let after = 0;
  for (const name of files) {
    const file = path.join(directory, name);
    const source = fs.readFileSync(file, 'utf8');
    const result = await terser(source, {
      ecma: 2022,
      module: false,
      keep_fnames: true,
      keep_classnames: true,
      compress: { passes: 2, unsafe: false },
      mangle: true,
      format: { comments: false, ascii_only: false }
    });
    if (typeof result.code !== 'string' || !result.code.length) {
      throw new Error('compress: terser produced no output for ' + name);
    }
    try {
      new vm.Script(result.code, { filename: file });
    } catch (error) {
      throw new Error('compress: compressed output is not valid JavaScript: ' + name + ': ' + error.message);
    }
    const bytesBefore = Buffer.byteLength(source, 'utf8');
    const bytesAfter = Buffer.byteLength(result.code, 'utf8');
    before += bytesBefore;
    after += bytesAfter;
    if (bytesAfter < bytesBefore) fs.writeFileSync(file, result.code, 'utf8');
    console.log(
      name.padEnd(24) + formatBytes(bytesBefore) + ' ->' + formatBytes(Math.min(bytesBefore, bytesAfter)) +
      '  saved ' + String(Math.max(0, bytesBefore - bytesAfter)).padStart(7) + ' B'
    );
  }
  console.log('-'.repeat(78));
  console.log('total'.padEnd(24) + formatBytes(before) + ' ->' + formatBytes(after) +
    '  saved ' + String(Math.max(0, before - after)).padStart(7) + ' B');
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
