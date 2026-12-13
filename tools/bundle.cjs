#!/usr/bin/env node
'use strict';

/*
 * K18OS build-time kernel bundler (no dependencies).
 *
 * Every deferred module in the shell used to cost the browser one request and
 * one connection round trip of its own. orb-loader.js is the boot-critical
 * splash and must start before anything else, so it keeps its own <script>
 * tag; every other application module is concatenated, in document order, into
 * one public/kernel.js:
 *
 *   <script src="orb-loader.js" defer></script>
 *   <script src="kernel.js" defer></script>
 *
 * Document order is the load-order contract the sources rely on (engines and
 * the data layer before app.js), so the bundler never sorts and never skips:
 * it walks the tags exactly as index.html wrote them. A missing or duplicated
 * module is a build error, not a silent drop.
 *
 * Module boundaries: each part is verified to end on a statement terminator and
 * the parts are joined with "\n;\n". The ";" is an empty statement, so the next
 * module can never be parsed as a continuation of the previous expression, and
 * the line break keeps a trailing "// ..." comment from swallowing it. The
 * joined result is parsed again before it is written.
 *
 * Directive prologues: a classic script's leading 'use strict' only applies to
 * that one script. In the middle of the kernel it would be an inert expression
 * and the module would silently become sloppy. A module that opens with a
 * strict directive is therefore wrapped in an arrow IIFE whose body keeps the
 * directive, which confines strict mode to exactly the module that declared it
 * (arrows have no this/arguments of their own, so the wrapper is transparent).
 * The wrapper is refused when the module also declares top-level bindings,
 * because wrapping would move them out of the global scope.
 *
 * The bundled sources are deleted from the artifact and sw.js is rewritten:
 * './kernel.js' takes the place of the first bundled module in the precache
 * list, and CACHE_NAME's trailing number is replaced by a fingerprint of the
 * bundled bytes, so a browser that still holds the previous shell cannot mix old
 * modules with the new bundle.
 *
 * Why a fingerprint and not "the previous number plus one": the artifact's
 * sw.js was byte-identical on every deploy (the source always says release-2, so
 * the build always wrote release-3). The browser compares the service worker
 * byte for byte, so with an unchanged file install never ran again, the precache
 * was never replaced, and every asset was served from the cache filled by the
 * previous deploy until the background refetch caught up. The number has to be a
 * function of the payload, not of the build count.
 *
 * Usage: node tools/bundle.cjs [directory]   (default: public)
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { tokenizeJS } = require('./minify.cjs');

const KERNEL_NAME = 'kernel.js';
// Scripts that keep their own tag: the splash orb must paint first, and the
// kernel cannot contain itself.
const STANDALONE_SCRIPTS = new Set(['orb-loader.js', KERNEL_NAME]);
const MODULE_SEPARATOR = '\n;\n';
const STRICT_WRAPPER_PREFIX = "(() => {\n'use strict';\n";
const STRICT_WRAPPER_SUFFIX = '\n})();';
const DIRECTIVE_LITERAL = /^(['"])(?:[^'"\\\n]|\\[\s\S])*\1\s*;/;
const STRICT_DIRECTIVE = /^(['"])use strict\1\s*;$/;
const DEFERRED_SCRIPT = /<script\s+src="([^"\s]+\.js)"\s+defer\s*><\/script>/g;
const SCRIPT_SRC = /<script\b[^>]*\bsrc="([^"]+)"[^>]*>/g;
const CACHE_NAME_PATTERN = /const CACHE_NAME = '([^']*)';/;
const APP_SHELL_PATTERN = /const APP_SHELL = \[([\s\S]*?)\];/;

function assertParsesJavaScript(file, code) {
  try {
    new vm.Script(code, { filename: file });
  } catch (error) {
    throw new Error('bundle: not valid JavaScript: ' + file + ': ' + error.message);
  }
}

// Every deferred <script src="....js" defer></script> in document order.
function deferredScripts(html) {
  const tags = [];
  DEFERRED_SCRIPT.lastIndex = 0;
  let match;
  while ((match = DEFERRED_SCRIPT.exec(html))) {
    tags.push({ src: match[1], start: match.index, end: DEFERRED_SCRIPT.lastIndex });
  }
  return tags;
}

// Every script the document loads by src, whatever its attribute order, so the
// artifact can be checked against the files that survived the bundle.
function scriptSources(html) {
  return [...html.matchAll(SCRIPT_SRC)].map(match => match[1]);
}

// True when the last significant token of the file terminates a statement, so
// the "\n;\n" separator can only ever be an empty statement between modules.
function isStatementTerminated(code) {
  const tokens = tokenizeJS(code);
  const last = tokens[tokens.length - 1];
  return Boolean(last) && last.type === 'punct' && (last.value === ';' || last.value === '}');
}

// Drop leading whitespace and comments so a directive prologue can be detected
// at the start of the module's statement list.
function skipLeadingTrivia(source) {
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    if (/\s/.test(char)) { index += 1; continue; }
    if (char === '/' && source[index + 1] === '/') {
      while (index < source.length && source[index] !== '\n') index += 1;
      continue;
    }
    if (char === '/' && source[index + 1] === '*') {
      const end = source.indexOf('*/', index + 2);
      if (end < 0) break;
      index = end + 2;
      continue;
    }
    break;
  }
  return source.slice(index);
}

function splitDirectivePrologue(code) {
  let rest = skipLeadingTrivia(code);
  const directives = [];
  let match;
  while ((match = DIRECTIVE_LITERAL.exec(rest))) {
    directives.push(match[0]);
    rest = rest.slice(match[0].length);
  }
  return { directives, rest };
}

// A wrapped module's bindings would stop being script-scoped, so a module that
// needs the wrapper may only consist of top-level expressions at that level.
function hasTopLevelDeclarations(code) {
  const tokens = tokenizeJS(code);
  const declarations = new Set(['var', 'let', 'const', 'function', 'class']);
  let depth = 0;
  let statementStart = true;
  for (const token of tokens) {
    if (token.type === 'punct') {
      if (token.value === ')' || token.value === ']' || token.value === '}') depth -= 1;
      else if (token.value === '{' || token.value === '(' || token.value === '[') depth += 1;
      statementStart = token.value === ';' || token.value === '}';
      continue;
    }
    if (depth === 0 && statementStart && token.type === 'name' && declarations.has(token.value)) return true;
    statementStart = false;
  }
  return false;
}

// Keep a module's leading 'use strict' meaningful: re-emit it as the directive
// prologue of an arrow IIFE that contains exactly that module.
function keepModuleStrict(name, code) {
  const { directives, rest } = splitDirectivePrologue(code);
  if (!directives.length || !directives.some(directive => STRICT_DIRECTIVE.test(directive.trim()))) {
    return code;
  }
  const body = rest.replace(/^\s+/, '').replace(/\s+$/, '');
  if (!body) return code;
  if (hasTopLevelDeclarations(body)) {
    throw new Error(
      'bundle: ' + name + ' opens with "use strict" and declares top-level bindings; wrapping it would ' +
      'change those bindings from script-scoped to function-scoped. Give it its own tag or move the ' +
      'declarations into its IIFE.'
    );
  }
  return STRICT_WRAPPER_PREFIX + body + STRICT_WRAPPER_SUFFIX;
}

function readModule(directory, source) {
  if (source !== path.basename(source)) {
    throw new Error('bundle: unsupported script path ' + source + ' (only flat filenames are bundled)');
  }
  const file = path.join(directory, source);
  if (!fs.existsSync(file)) throw new Error('bundle: missing script ' + source + ' in ' + directory);
  const code = fs.readFileSync(file, 'utf8');
  if (!isStatementTerminated(code)) {
    throw new Error(
      'bundle: ' + source + ' must end on a statement terminator (; or }) so the module separator ' +
      'cannot change behaviour'
    );
  }
  assertParsesJavaScript(source, code);
  return { name: source, code };
}

function buildKernel(directory, sources) {
  if (!sources.length) throw new Error('bundle: nothing to bundle');
  if (new Set(sources).size !== sources.length) {
    throw new Error('bundle: a script is referenced twice in index.html: ' + sources.join(', '));
  }
  const modules = sources.map(source => readModule(directory, source));
  const kernel = modules
    .map(module => keepModuleStrict(module.name, module.code).replace(/\s+$/, ''))
    .join(MODULE_SEPARATOR) + '\n';
  assertParsesJavaScript(KERNEL_NAME, kernel);
  return { kernel, modules };
}

function rewriteIndex(html, tags) {
  const bundled = tags.filter(tag => !STANDALONE_SCRIPTS.has(tag.src));
  const standalone = tags.filter(tag => STANDALONE_SCRIPTS.has(tag.src));
  if (!bundled.length) return { html, bundled, kernelInserted: false };

  const first = bundled[0];
  const last = bundled[bundled.length - 1];
  // The single kernel tag takes the position of the first bundled tag, so a
  // standalone tag may never sit inside the span that is being collapsed.
  for (const tag of standalone) {
    if (tag.start > first.start && tag.start < last.end) {
      throw new Error('bundle: ' + tag.src + ' sits between bundled scripts and cannot keep its own tag');
    }
  }
  // Only whitespace may separate the bundled tags: anything else in the span
  // (an inline script, a tag with a different attribute order) would be
  // silently swallowed by the rewrite.
  for (let index = 0; index < bundled.length; index += 1) {
    const previousEnd = index === 0 ? first.start : bundled[index - 1].end;
    if (!/^\s*$/.test(html.slice(previousEnd, bundled[index].start))) {
      throw new Error('bundle: unexpected content between deferred scripts; cannot collapse them into one tag');
    }
  }

  let nextHtml = html.slice(0, first.start) + '<script src="' + KERNEL_NAME + '" defer></script>' + html.slice(last.end);
  // A deferred script at the end of the body is only discovered after the parser
  // has walked the whole document, so the bundle used to queue behind both
  // render-blocking stylesheets. The preload hint in the head starts the same
  // download in parallel with the CSS; it requests the exact URL the tag below
  // uses, so the browser reuses it instead of fetching twice.
  if (!/<link[^>]+rel="preload"[^>]+href="kernel\.js"/.test(nextHtml)) {
    const preload =
      '<link rel="preload" href="kernel.js" as="script">' +
      '<link rel="preload" href="orb-loader.js" as="script">';
    nextHtml = nextHtml.replace('</head>', preload + '</head>');
    if (nextHtml === html) throw new Error('bundle: index.html has no </head> to place the preload hints');
  }
  const nextTags = deferredScripts(nextHtml);
  const kernelTags = nextTags.filter(tag => tag.src === KERNEL_NAME);
  if (kernelTags.length !== 1) throw new Error('bundle: index.html must end up with exactly one kernel script tag');
  for (const tag of bundled) {
    if (nextTags.some(item => item.src === tag.src)) {
      throw new Error('bundle: ' + tag.src + ' is still referenced by index.html after bundling');
    }
  }
  const survivingStandalone = new Set(nextTags.map(tag => tag.src));
  for (const name of STANDALONE_SCRIPTS) {
    if (tags.some(tag => tag.src === name) && !survivingStandalone.has(name)) {
      throw new Error('bundle: ' + name + ' lost its own script tag');
    }
  }
  return { html: nextHtml, bundled, kernelInserted: true };
}

// The artifact cache name must change whenever a precached byte can change,
// otherwise the browser never fires install again and the shell is served from
// the cache the previous deploy filled. The release prefix stays a human label;
// the trailing number becomes a fingerprint of the bytes this build wrote.
function cacheNameFor(cacheName, seed) {
  if (!/-\d+$/.test(cacheName)) {
    throw new Error('bundle: CACHE_NAME "' + cacheName + '" must end in a numeric release suffix');
  }
  if (typeof seed !== 'string' || !seed.length) {
    throw new Error('bundle: the cache name needs the bundled bytes as a seed');
  }
  const print = crypto.createHash('sha256').update(seed).digest('hex').slice(0, 8);
  return cacheName.replace(/-\d+$/, '') + '-' + String(parseInt(print, 16));
}

function rewriteServiceWorker(sw, bundledNames, seed) {
  const cacheName = CACHE_NAME_PATTERN.exec(sw)?.[1];
  if (!cacheName) throw new Error('bundle: sw.js has no CACHE_NAME');
  const shell = APP_SHELL_PATTERN.exec(sw)?.[1];
  if (!shell) throw new Error('bundle: sw.js has no APP_SHELL list');
  const nextCacheName = cacheNameFor(cacheName, seed);

  const entries = [...shell.matchAll(/'([^']+)'/g)].map(match => match[1]);
  const bundled = new Set(bundledNames);
  const next = [];
  let inserted = false;
  for (const entry of entries) {
    if (bundled.has(entry.replace(/^\.\//, ''))) {
      if (!inserted) {
        next.push('./' + KERNEL_NAME);
        inserted = true;
      }
      continue;
    }
    next.push(entry);
  }
  if (!inserted) throw new Error('bundle: sw.js precaches none of the bundled scripts: ' + [...bundled].join(', '));

  const updated = sw
    .replace(CACHE_NAME_PATTERN, "const CACHE_NAME = '" + nextCacheName + "';")
    .replace(APP_SHELL_PATTERN, 'const APP_SHELL = [\n  ' + next.map(entry => "'" + entry + "'").join(', ') + '\n];');
  return { sw: updated, cacheName: nextCacheName, entries: next };
}

function assertShellIsComplete(directory, entries) {
  const missing = [];
  for (const entry of entries) {
    if (entry === './') continue;
    const file = path.join(directory, entry.replace(/^\.\//, ''));
    if (!fs.existsSync(file)) missing.push(entry);
  }
  if (missing.length) throw new Error('bundle: sw.js precaches files that do not exist: ' + missing.join(', '));
  if (!entries.includes('./' + KERNEL_NAME)) throw new Error('bundle: sw.js does not precache ./' + KERNEL_NAME);
}

function bundle(directory) {
  const indexPath = path.join(directory, 'index.html');
  const html = fs.readFileSync(indexPath, 'utf8');
  const tags = deferredScripts(html);
  const { html: nextHtml, bundled, kernelInserted } = rewriteIndex(html, tags);

  if (!kernelInserted) {
    console.log('bundle: no deferred application scripts left to bundle in ' + indexPath);
    return { sources: [], removed: [], kernelBytes: 0, cacheName: null };
  }

  const sources = bundled.map(tag => tag.src);
  const { kernel } = buildKernel(directory, sources);

  fs.writeFileSync(indexPath, nextHtml, 'utf8');
  fs.writeFileSync(path.join(directory, KERNEL_NAME), kernel, 'utf8');

  const removed = [];
  for (const source of sources) {
    const file = path.join(directory, source);
    fs.rmSync(file, { force: true });
    removed.push(source);
  }

  // Safety net: after the deletion, every script the artifact still loads must
  // exist on disk.
  for (const source of scriptSources(nextHtml)) {
    if (!fs.existsSync(path.join(directory, source))) {
      throw new Error('bundle: index.html still loads a script that was not bundled: ' + source);
    }
  }

  const swPath = path.join(directory, 'sw.js');
  // Everything precached that this build can change goes into the fingerprint:
  // the kernel, the rewritten document and the two stylesheets. Fonts and icons
  // are release assets, not build output.
  const seed = [kernel, nextHtml, ...['styles.css', 'design-system.css'].map(name => {
    const file = path.join(directory, name);
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  })].join('\n');
  const { sw, cacheName, entries } = rewriteServiceWorker(fs.readFileSync(swPath, 'utf8'), sources, seed);
  assertShellIsComplete(directory, entries);
  fs.writeFileSync(swPath, sw, 'utf8');

  const kernelBytes = Buffer.byteLength(kernel, 'utf8');
  console.log('bundle: kernel.js <- ' + sources.join(', '));
  console.log(
    'bundle: ' + sources.length + ' deferred scripts -> 1 request (' + kernelBytes + ' B), ' +
    'removed ' + removed.length + ' artifact files, precache entries ' + entries.length + ', cache ' + cacheName
  );
  return { sources, removed, kernelBytes, cacheName };
}

function main() {
  const directory = path.resolve(process.argv[2] || 'public');
  if (!fs.existsSync(path.join(directory, 'index.html'))) {
    console.error('bundle: no index.html in ' + directory);
    process.exitCode = 1;
    return;
  }
  bundle(directory);
}

if (require.main === module) main();

module.exports = {
  KERNEL_NAME,
  STANDALONE_SCRIPTS,
  MODULE_SEPARATOR,
  STRICT_WRAPPER_PREFIX,
  STRICT_WRAPPER_SUFFIX,
  bundle,
  buildKernel,
  cacheNameFor,
  deferredScripts,
  hasTopLevelDeclarations,
  isStatementTerminated,
  keepModuleStrict,
  rewriteIndex,
  rewriteServiceWorker,
  scriptSources,
  splitDirectivePrologue
};
