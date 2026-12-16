// Named byte budgets for the shipped artifact.
//
// vercel-build.sh already refuses a kernel over 333KB and an artifact over 802KB.
// This gate is the readable version of the same promise: every budget has a name,
// a number and a reason, it prints the whole table on every build, and any single
// overrun fails the release with the file responsible.
//
// The ceilings are the measured size plus ~1% headroom, not round numbers, which
// makes the table a ratchet: a regression over about one percent fails the build
// and names the file, and the ceiling comes down whenever the measurement does. A
// ceiling well above the measurement cannot catch a 20KB regression; it stops
// being a gate and becomes a description of the current build.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DIRECTORY = path.resolve(process.argv[2] || 'public');

const BUDGETS = [
  { name: 'kernel', files: ['kernel.js'], max: 333_000, why: 'the one deferred script a cold boot must parse; measured 329,263 B after the splash work moved no kernel code, and the ceiling keeps the measured + ~1% rule with 3.7 KB of headroom' },
  { name: 'styles', files: ['styles.css', 'design-system.css'], max: 173_100, why: 'render-blocking CSS on a phone; measured 171,416 B on both hosts because the builder writes LF. The signal splash replaced the old 45-rule boot screen with a 57-rule one (ring field, twelve emblem strips, rail, plate, exit hints) and it is the one new render-blocking cost in this release, so the ceiling follows the same measured + ~1% rule instead of hiding the growth' },
  { name: 'shell', files: ['index.html'], max: 75_100, why: 'the document itself, before any asset; the deploy host measured 73,912 B and a Windows checkout 74,391 B, the same bytes with CRLF, of which 8,693 B is the new splash markup that replaced 2,769 B of the old one' },
  { name: 'fonts', files: ['fonts/*.woff2'], max: 111_900, why: 'self-hosted faces; measured 110,784 B. Dead latin-ext subsets stay removed, and the new wordmark face is a 39-glyph subset (6,216 B -> 2,392 B) rather than the 34 KB variable original' },
  { name: 'artifact', files: ['**/*'], max: 802_500, why: 'everything the edge stores for this release; the deploy host measured 793,924 B and a Windows checkout counts 795 B more because its text assets keep CRLF, so the measured number is printed only when the budget tool runs. Counted so a new file cannot slip into the deploy unnoticed: the splash added ~21 KB of source, dropped the 10,720 B boot-emblem raster, and the build recovered 6,025 B by finally compressing orb-loader.js' }
];

function matches(file, pattern) {
  if (pattern === '**/*') return true;
  if (!pattern.includes('*')) return path.basename(file) === pattern;
  const regex = new RegExp('^' + pattern.split('*').map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
  return regex.test(file) || regex.test(path.basename(file));
}

function walk(directory) {
  const out = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function main() {
  if (!fs.existsSync(DIRECTORY)) {
    console.error('budget: no artifact directory at ' + DIRECTORY);
    process.exitCode = 1;
    return;
  }
  const files = walk(DIRECTORY);
  const rows = [];
  let failed = false;
  for (const budget of BUDGETS) {
    const selected = files.filter(file => {
      const relative = path.relative(DIRECTORY, file).split(path.sep).join('/');
      return budget.files.some(pattern => matches(relative, pattern));
    });
    const bytes = selected.reduce((total, file) => total + fs.statSync(file).size, 0);
    const over = bytes > budget.max;
    if (over) failed = true;
    rows.push({ name: budget.name, bytes, max: budget.max, over, files: selected.length, why: budget.why });
  }
  const width = Math.max(...rows.map(row => row.name.length));
  for (const row of rows) {
    const pct = row.max ? ((row.bytes / row.max) * 100).toFixed(1) : '0.0';
    console.log(
      'budget: ' + row.name.padEnd(width) + ' ' + String(row.bytes).padStart(8) + ' B / ' +
      String(row.max).padStart(8) + ' B  ' + String(pct).padStart(5) + '%  ' +
      (row.over ? 'OVER' : 'ok') + '   (' + row.why + ')'
    );
  }
  // The report belongs to the build log, not the deployed payload: writing it
  // into public/ would ship a file nobody requests and count it in its own budget.
  const reportPath = path.resolve('artifacts', 'budget.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(
    reportPath,
    JSON.stringify({ measuredAt: new Date().toISOString(), rows }, null, 2) + '\n',
    'utf8'
  );
  if (failed) {
    console.error('budget: a named payload budget is over; trim the change instead of raising the ceiling');
    process.exitCode = 1;
  }
}

main();
