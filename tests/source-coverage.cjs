'use strict';
// Turns a Chrome precise-coverage entry into a line number, and measures how much
// of a module the journey actually executed.
//
// Why not `node --experimental-test-coverage` or c8: the app runs in jsdom via
// vm.Script, and V8 then attributes every module to an anonymous script, so the
// report collapses to one row. The browser is the only place that can say "line
// 812 of app.js ran", and the source-mode page in tests/csp-server.cjs is what
// gives each module its own URL.

function lineOfFactory(source) {
  const lineStarts = [0];
  for (let index = 0; index < source.length; index += 1) if (source[index] === '\n') lineStarts.push(index + 1);
  return offset => {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (lineStarts[mid] <= offset) low = mid; else high = mid - 1;
    }
    return low + 1;
  };
}

// A line counts as measurable when it holds code: blank lines, whole-line comments
// and block-comment bodies are excluded, so a well-commented module is not
// punished for the prose that documents it.
function isMeasurable(text) {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('//')) return false;
  if (trimmed.startsWith('/*') || trimmed.startsWith('*')) return false;
  return true;
}

function measureFile(entry, source) {
  const lineOf = lineOfFactory(source);
  const lines = source.split('\n');
  const executed = new Map();
  for (const fn of entry.functions) {
    // Ranges nest: an inner range with count 0 is a branch that never ran, and it
    // must win over its enclosing function body.
    for (const range of [...fn.ranges].sort((a, b) => a.startOffset - b.startOffset)) {
      const from = lineOf(range.startOffset);
      const to = Math.max(from, lineOf(range.endOffset));
      for (let line = from; line <= to; line += 1) executed.set(line, range.count > 0);
    }
  }
  let measurable = 0;
  let covered = 0;
  lines.forEach((text, index) => {
    if (!isMeasurable(text)) return;
    measurable += 1;
    if (executed.get(index + 1)) covered += 1;
  });
  return {
    percent: measurable ? Math.round((covered / measurable) * 1000) / 10 : 0,
    covered,
    measurable
  };
}

module.exports = { measureFile, lineOfFactory, isMeasurable };
