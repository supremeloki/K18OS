#!/usr/bin/env node
'use strict';

/*
 * K18OS build-time minifier (no dependencies).
 *
 * The canonical sources in source-snapshot/ stay readable: they are what the
 * test suite reads and what reviewers debug. Only the deployable artifact in
 * public/ is minified, and the output keeps the source filenames because
 * sw.js precaches the app shell by name.
 *
 * The JavaScript path is a tokenizer, not a chain of regex replacements, so
 * string bodies, template literals, regex literals, comments and numeric
 * formats are never rewritten. Whitespace is only dropped when the two
 * neighbouring tokens cannot merge, and a line break is preserved wherever
 * automatic semicolon insertion (or a restricted production such as
 * `return`/`throw`/`break`/`continue`/`yield`) could make it significant.
 *
 * The CSS path likewise walks strings, url(...) tokens and comments before it
 * touches whitespace. It only removes whitespace that can never be meaningful:
 * around `{`, `}`, `;`, `,`, after a declaration colon, and the last `;` of a
 * block. Whitespace inside calc()/min()/max()/clamp() and descendant
 * selectors is kept, because it is part of the value there.
 *
 * Usage: node tools/minify.cjs [directory]   (default: public)
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const KEYWORDS_BEFORE_REGEX = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void',
  'throw', 'case', 'do', 'else', 'yield', 'await'
]);

// Names that cannot end an expression, so nothing after a line break following
// them can be a new statement.
const KEYWORDS_WITHOUT_VALUE = new Set([
  'return', 'throw', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete',
  'void', 'case', 'do', 'else', 'export', 'import', 'extends', 'var', 'let',
  'const', 'function', 'class', 'if', 'for', 'while', 'switch', 'try',
  'catch', 'finally', 'with', 'break', 'continue', 'yield', 'await', 'async',
  'default'
]);

// A line break directly after one of these is a semicolon (restricted productions).
const RESTRICTED_LINE_BREAK = new Set(['return', 'throw', 'break', 'continue', 'yield']);

const PUNCTUATORS = [
  '>>>=', '...', '===', '!==', '**=', '<<=', '>>=', '&&=', '||=', '??=', '>>>',
  '?.', '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '++', '--', '+=', '-=',
  '*=', '/=', '%=', '&=', '|=', '^=', '**', '<<', '>>',
  '{', '}', '(', ')', '[', ']', ';', ',', '<', '>', '+', '-', '*', '/', '%',
  '&', '|', '^', '!', '~', '?', ':', '=', '.', '#', '@'
];
const PUNCT_BY_LENGTH = [...PUNCTUATORS].sort((a, b) => b.length - a.length);

const isIdStartCode = code =>
  (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95 || code === 36 || code > 127;
const isIdPartCode = code => isIdStartCode(code) || (code >= 48 && code <= 57);
const isDigitCode = code => code >= 48 && code <= 57;
// \s covers the ECMAScript whitespace set (tabs, line terminators, NBSP, the
// Unicode space separators); U+FEFF is whitespace in source text as well.
const WHITESPACE = /[\s\uFEFF]/;

function skipStringBody(src, index) {
  // index points at the opening quote.
  const quote = src[index];
  let i = index + 1;
  while (i < src.length) {
    const char = src[i];
    if (char === '\\') { i += 2; continue; }
    if (char === quote) return i + 1;
    i++;
  }
  throw new Error('unterminated string literal at offset ' + index);
}

function skipRegexBody(src, index) {
  // index points at the opening slash.
  let i = index + 1;
  let inClass = false;
  while (i < src.length) {
    const char = src[i];
    if (char === '\\') { i += 2; continue; }
    if (char === '[') { inClass = true; i++; continue; }
    if (char === ']') { inClass = false; i++; continue; }
    if (char === '/' && !inClass) {
      i++;
      while (i < src.length && isIdPartCode(src.charCodeAt(i))) i++; // flags
      return i;
    }
    if (char === '\n' || char === '\r') throw new Error('unterminated regex literal at offset ' + index);
    i++;
  }
  throw new Error('unterminated regex literal at offset ' + index);
}

function skipTemplate(src, index) {
  // index points at the opening backtick. Returns the offset just past the
  // closing backtick, keeping the whole literal (and its ${...} code) verbatim.
  let i = index + 1;
  while (i < src.length) {
    const char = src[i];
    if (char === '\\') { i += 2; continue; }
    if (char === '`') return i + 1;
    if (char === '$' && src[i + 1] === '{') { i = skipTemplateExpression(src, i + 2); continue; }
    i++;
  }
  throw new Error('unterminated template literal at offset ' + index);
}

function skipTemplateExpression(src, index) {
  // index points just after `${`. Returns the offset just after the matching `}`.
  let depth = 0;
  let i = index;
  let previous = '';
  while (i < src.length) {
    const char = src[i];
    if (char === '\\') { i += 2; continue; }
    if (char === '"' || char === "'") { i = skipStringBody(src, i); previous = 'str'; continue; }
    if (char === '`') { i = skipTemplate(src, i); previous = 'str'; continue; }
    if (char === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (char === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end < 0 ? src.length : end + 2;
      continue;
    }
    if (char === '/' && previous !== 'value') { i = skipRegexBody(src, i); previous = 'value'; continue; }
    if (char === '{') { depth++; i++; previous = '{'; continue; }
    if (char === '}') {
      if (depth === 0) return i + 1;
      depth--; i++; previous = '}'; continue;
    }
    if (!WHITESPACE.test(src[i])) previous = isIdPartCode(src.charCodeAt(i)) || char === ')' || char === ']' ? 'value' : char;
    i++;
  }
  throw new Error('unterminated template expression at offset ' + index);
}

function tokenizeJS(src) {
  const tokens = [];
  const parenStack = [];
  const length = src.length;
  let i = 0;
  let newlineBefore = false;
  let pendingSpace = false;

  const last = () => tokens[tokens.length - 1];

  function regexAllowed() {
    const token = last();
    if (!token) return true;
    if (token.type === 'punct') {
      if (token.value === ')') return token.closesControl === true;
      return !(token.value === ']' || token.value === '}' || token.value === '++' || token.value === '--');
    }
    if (token.type === 'name') return KEYWORDS_BEFORE_REGEX.has(token.value);
    return false;
  }

  while (i < length) {
    const code = src.charCodeAt(i);
    const char = src[i];

    if (WHITESPACE.test(char)) {
      if (char === '\n' || char === '\r' || char === '\u2028' || char === '\u2029') newlineBefore = true;
      pendingSpace = true;
      i++;
      continue;
    }

    if (char === '/' && src[i + 1] === '/') {
      while (i < length && src[i] !== '\n' && src[i] !== '\r') i++;
      newlineBefore = true;
      continue;
    }

    if (char === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end < 0 ? length : end + 2;
      if (/[\r\n]/.test(src.slice(i, stop))) newlineBefore = true;
      pendingSpace = true;
      i = stop;
      continue;
    }

    if (char === '"' || char === "'") {
      const end = skipStringBody(src, i);
      tokens.push({ type: 'string', value: src.slice(i, end), newlineBefore });
      i = end;
      newlineBefore = false; pendingSpace = false;
      continue;
    }

    if (char === '`') {
      const end = skipTemplate(src, i);
      tokens.push({ type: 'template', value: src.slice(i, end), newlineBefore });
      i = end;
      newlineBefore = false; pendingSpace = false;
      continue;
    }

    if (char === '/' && regexAllowed()) {
      const end = skipRegexBody(src, i);
      tokens.push({ type: 'regex', value: src.slice(i, end), newlineBefore });
      i = end;
      newlineBefore = false; pendingSpace = false;
      continue;
    }

    if (isDigitCode(code) || (char === '.' && isDigitCode(src.charCodeAt(i + 1)))) {
      let j = i;
      if (src[j] === '0' && /[xXbBoO]/.test(src[j + 1] || '')) {
        j += 2;
        while (j < length && /[0-9a-fA-F_]/.test(src[j])) j++;
      } else {
        while (j < length && (isDigitCode(src.charCodeAt(j)) || src[j] === '_')) j++;
        if (src[j] === '.') {
          j++;
          while (j < length && (isDigitCode(src.charCodeAt(j)) || src[j] === '_')) j++;
        }
        if (src[j] === 'e' || src[j] === 'E') {
          j++;
          if (src[j] === '+' || src[j] === '-') j++;
          while (j < length && isDigitCode(src.charCodeAt(j))) j++;
        }
      }
      if (src[j] === 'n') j++;
      tokens.push({ type: 'number', value: src.slice(i, j), newlineBefore });
      i = j;
      newlineBefore = false; pendingSpace = false;
      continue;
    }

    if (isIdStartCode(code) || (char === '\\' && src[i + 1] === 'u')) {
      let j = i + 1;
      while (j < length) {
        const part = src.charCodeAt(j);
        if (isIdPartCode(part)) { j++; continue; }
        if (src[j] === '\\' && src[j + 1] === 'u') {
          j += 2;
          if (src[j] === '{') { while (j < length && src[j] !== '}') j++; j++; }
          else j += 4;
          continue;
        }
        break;
      }
      tokens.push({ type: 'name', value: src.slice(i, j), newlineBefore });
      i = j;
      newlineBefore = false; pendingSpace = false;
      continue;
    }

    let punct = null;
    for (const candidate of PUNCT_BY_LENGTH) {
      if (src.startsWith(candidate, i)) { punct = candidate; break; }
    }
    if (!punct) {
      // Unknown single character: keep it as its own token rather than guessing.
      punct = char;
    }
    const token = { type: 'punct', value: punct, newlineBefore };
    if (punct === '(') {
      const before = last();
      parenStack.push(before && before.type === 'name' && (before.value === 'if' || before.value === 'while' || before.value === 'for' || before.value === 'with'));
    } else if (punct === ')') {
      token.closesControl = parenStack.pop() === true;
    }
    tokens.push(token);
    i += punct.length;
    newlineBefore = false; pendingSpace = false;
  }

  return tokens;
}

const WORD_CHAR = /[A-Za-z0-9_$]/;

function needsSpace(previous, next) {
  const a = previous.value;
  const b = next.value;
  if (!a || !b) return false;
  const lastChar = a[a.length - 1];
  const firstChar = b[0];

  // Two identifier/number characters would merge into one token.
  if ((WORD_CHAR.test(lastChar) || lastChar.charCodeAt(0) > 127) &&
      (WORD_CHAR.test(firstChar) || firstChar === '\\' || firstChar.charCodeAt(0) > 127)) return true;

  if (previous.type === 'number' && firstChar === '.') return true;
  if ((lastChar === '+' || lastChar === '-') && (firstChar === '+' || firstChar === '-')) return true;
  if (lastChar === '/' && (firstChar === '/' || firstChar === '*')) return true;
  if (lastChar === '<' && b.startsWith('!')) return true;
  if (a.endsWith('--') && firstChar === '>') return true;
  if (lastChar === '?' && firstChar === '.') return true;
  return false;
}

function canEndStatement(token) {
  if (token.type === 'punct') return token.value === ')' || token.value === ']' || token.value === '}' || token.value === '++' || token.value === '--';
  if (token.type === 'name') return !KEYWORDS_WITHOUT_VALUE.has(token.value);
  return true; // string, template, regex, number
}

function canStartStatement(token) {
  if (token.type === 'punct') {
    switch (token.value) {
      case '{': case '(': case '[': case '!': case '~':
      case '+': case '-': case '++': case '--': case '/':
        return true;
      default:
        return false;
    }
  }
  return true; // name, number, string, template, regex
}

function keepsLineBreak(previous, next) {
  if (previous.type === 'name' && RESTRICTED_LINE_BREAK.has(previous.value)) return true;
  return canEndStatement(previous) && canStartStatement(next);
}

function minifyJS(source) {
  const tokens = tokenizeJS(source);
  let output = '';
  let previous = null;
  for (const token of tokens) {
    if (previous) {
      if (token.newlineBefore && keepsLineBreak(previous, token)) output += '\n';
      else if (needsSpace(previous, token)) output += ' ';
    }
    output += token.value;
    previous = token;
  }
  return output;
}

function skipCSSString(src, index) {
  const quote = src[index];
  let i = index + 1;
  while (i < src.length) {
    const char = src[i];
    if (char === '\\') { i += 2; continue; }
    if (char === quote) return i + 1;
    i++;
  }
  throw new Error('unterminated CSS string at offset ' + index);
}

function skipCSSUrl(src, index) {
  // index points at the `u` of `url(`. Copied verbatim so font paths keep
  // their exact spelling.
  let i = src.indexOf('(', index) + 1;
  let depth = 1;
  while (i < src.length) {
    const char = src[i];
    if (char === '\\') { i += 2; continue; }
    if (char === '"' || char === "'") { i = skipCSSString(src, i); continue; }
    if (char === '(') depth++;
    else if (char === ')') { depth--; if (depth === 0) return i + 1; }
    i++;
  }
  throw new Error('unterminated url() at offset ' + index);
}

function minifyCSS(source) {
  let output = '';
  let i = 0;
  let pendingSpace = false;
  const length = source.length;

  while (i < length) {
    const char = source[i];

    if (char === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end < 0 ? length : end + 2;
      pendingSpace = true;
      continue;
    }

    if (char === ' ' || char === '\t' || char === '\n' || char === '\r' || char === '\f') {
      pendingSpace = true;
      i++;
      continue;
    }

    if (char === '"' || char === "'") {
      const end = skipCSSString(source, i);
      output += source.slice(i, end);
      i = end;
      pendingSpace = false;
      continue;
    }

    if ((char === 'u' || char === 'U') && /^url\(/i.test(source.slice(i, i + 4))) {
      const end = skipCSSUrl(source, i);
      output += source.slice(i, end);
      i = end;
      pendingSpace = false;
      continue;
    }

    if (pendingSpace) {
      const previousChar = output[output.length - 1] || '';
      const insideValue = previousChar === '{' || previousChar === '}' || previousChar === ';' || previousChar === ',' || previousChar === ':';
      const beforePunctuation = char === '{' || char === '}' || char === ';' || char === ',';
      const emptyValue = previousChar === ':' && (char === ';' || char === '}');
      if (emptyValue) output += ' ';
      else if (!insideValue && !beforePunctuation) output += ' ';
      pendingSpace = false;
    }

    if (char === '}' && output.endsWith(';')) output = output.slice(0, -1);
    output += char;
    i++;
  }

  return output;
}

function assertParsesJavaScript(file, code) {
  try {
    new vm.Script(code, { filename: file });
  } catch (error) {
    throw new Error('minified output is not valid JavaScript: ' + file + ': ' + error.message);
  }
}

function formatBytes(bytes) {
  return String(bytes).padStart(8) + ' B';
}

function minifyFile(file) {
  const source = fs.readFileSync(file, 'utf8');
  const extension = path.extname(file).toLowerCase();
  let output;
  if (extension === '.js') {
    output = minifyJS(source);
    assertParsesJavaScript(file, output);
  } else if (extension === '.css') {
    output = minifyCSS(source);
  } else {
    return null;
  }
  const before = Buffer.byteLength(source, 'utf8');
  const after = Buffer.byteLength(output, 'utf8');
  if (after < before) fs.writeFileSync(file, output, 'utf8');
  return { file, before, after: Math.min(before, after), changed: after < before };
}

// orb-loader.js is the boot-critical splash module and it carries the upstream
// ThinkingOrbs attribution header. The build gate also pins its literal
// `MIN_VISIBLE_MS = 900` constant, so it ships verbatim by design.
const SKIP = new Set(['orb-loader.js']);

function main() {
  const directory = path.resolve(process.argv[2] || 'public');
  const files = fs.readdirSync(directory).filter(name => {
    const lower = name.toLowerCase();
    return (lower.endsWith('.js') || lower.endsWith('.css')) && !SKIP.has(name);
  }).sort();

  if (!files.length) {
    console.error('minify: no JavaScript or CSS found in ' + directory);
    process.exitCode = 1;
    return;
  }

  let totalBefore = 0;
  let totalAfter = 0;
  for (const name of files) {
    const result = minifyFile(path.join(directory, name));
    if (!result) continue;
    totalBefore += result.before;
    totalAfter += result.after;
    const saved = result.before - result.after;
    const percent = result.before ? ((saved / result.before) * 100).toFixed(1) : '0.0';
    console.log(
      path.basename(result.file).padEnd(24) +
      formatBytes(result.before) + ' ->' + formatBytes(result.after) +
      '  saved ' + String(saved).padStart(7) + ' B (' + percent + '%)'
    );
  }
  const saved = totalBefore - totalAfter;
  console.log('-'.repeat(78));
  console.log('total'.padEnd(24) + formatBytes(totalBefore) + ' ->' + formatBytes(totalAfter) +
    '  saved ' + String(saved).padStart(7) + ' B (' + (totalBefore ? ((saved / totalBefore) * 100).toFixed(1) : '0.0') + '%)');
}

if (require.main === module) main();

// tokenizeJS is exported for tools/bundle.cjs, which shares this lexer to prove
// that every concatenated module ends on a statement terminator.
module.exports = { minifyJS, minifyCSS, tokenizeJS };
