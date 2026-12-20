'use strict';
// The design ramp is a ratchet, not a comment. Both stylesheets used to mix
// tokens with one-off pixel literals (27 distinct radii across the pair, 40
// distinct font-size literals in design-system.css alone), so the same visual
// value could drift in one file without anyone noticing. These assertions make
// a raw literal fail the build, and they make sure every var(--r-*/--fs-*)
// reference resolves to a declaration in the pair.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const FILES = ['styles.css', 'design-system.css'];
const css = Object.fromEntries(FILES.map(name => [name, fs.readFileSync(path.join(ROOT, name), 'utf8')]));
const all = FILES.map(name => css[name]).join('\n');

function declarations(source, property) {
  const out = [];
  const re = new RegExp('(?:^|[;{\\s])' + property + ':\\s*([^;}]+)', 'g');
  let match;
  while ((match = re.exec(source))) out.push(match[1].trim());
  return out;
}

test('every border-radius reads from the radius ramp or is a percentage shape', () => {
  const raw = [];
  for (const file of FILES) {
    for (const value of declarations(css[file], 'border-radius')) {
      const parts = value.split(/[\s/]+/).filter(Boolean);
      for (const part of parts) {
        const ok = part.startsWith('var(--r-') || part === 'inherit' || /^\d+(\.\d+)?%$/.test(part);
        if (!ok) raw.push(file + ': border-radius:' + value);
      }
    }
  }
  assert.deepEqual(raw, [], 'raw border-radius values must move onto the ramp');
});

test('every font-size reads from the type ramp, resets to 0, or is a fluid clamp()', () => {
  const raw = [];
  for (const file of FILES) {
    for (const value of declarations(css[file], 'font-size')) {
      const ok = value.startsWith('var(--fs-') || value === '0' || value.startsWith('clamp(');
      if (!ok) raw.push(file + ': font-size:' + value);
    }
  }
  assert.deepEqual(raw, [], 'raw font-size values must move onto the ramp');
});

test('every --r-* and --fs-* reference resolves to a token declared in the stylesheets', () => {
  const declared = new Set([...all.matchAll(/(--(?:r|fs)-[a-z0-9-]+)\s*:/g)].map(m => m[1]));
  const referenced = new Set([...all.matchAll(/var\((--(?:r|fs)-[a-z0-9-]+)\)/g)].map(m => m[1]));
  const missing = [...referenced].filter(name => !declared.has(name)).sort();
  assert.deepEqual(missing, [], 'tokens referenced but never declared: ' + missing.join(', '));
  // The ramp is small on purpose: a new one-off step has to be a deliberate edit
  // to this list, not an accidental literal in a rule.
  assert.ok(declared.size <= 60, 'the ramp grew past 60 tokens (' + declared.size + ')');
});

test('the core ramp values are stable', () => {
  const value = name => {
    const match = all.match(new RegExp(name.replace(/[-]/g, '\\-') + '\\s*:\\s*([^;}]+)'));
    return match ? match[1].trim() : null;
  };
  assert.equal(value('--r-xs'), '6px');
  assert.equal(value('--r-2'), '10px');
  assert.equal(value('--r-3'), '12px');
  assert.equal(value('--r-4'), '16px');
  assert.equal(value('--r-pill'), '999px');
  assert.equal(value('--r-circle'), '50%');
  assert.equal(value('--fs-caption'), '11px');
  assert.equal(value('--fs-meta'), '12px');
  assert.equal(value('--fs-body'), '13px');
  assert.equal(value('--fs-title'), '15px');
  assert.equal(value('--fs-section'), '17px');
  assert.equal(value('--fs-page'), '24px');
  assert.equal(value('--fs-metric'), '28px');
});
