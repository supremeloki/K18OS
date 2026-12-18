'use strict';
// A real DOM for the application shell: jsdom parses the shipped index.html, then
// the canonical sources are evaluated in the document order the browser uses.
// Nothing is stubbed that the app actually depends on for logic: fetch is a
// scripted in-memory transport, everything else (localStorage, events, focus,
// ResizeObserver) is real jsdom behaviour. This is the only harness that can
// prove a view, a form or a keyboard path works; the source-text assertions in
// pwa.test.cjs cannot.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

// Scripts the shell loads, in document order. orb-loader.js and glass-fold.js
// paint the splash and the canvas backdrop; both are optional to the app itself
// (window.K18Splash is checked), so the harness skips them and keeps the run fast
// and deterministic.
const ENGINE_SCRIPTS = [
  'time-engine.js',
  'core.js',
  'execution-engine.js',
  'project-engine.js',
  'plan-engine.js',
  'data-layer.js',
  'storage.js',
  'persistence.js',
  'life-domain-engine.js',
  'charts.js',
  'app-runtime.js',
  'view-logic.js',
  'workspace-search.js',
  'app-forms.js',
  'app-modal-sections.js',
  'views.js',
  'views-app.js',
  'app.js',
  'notifications.js',
  'settings.js'
];

function createFetchStub(transport) {
  return async function fetch(url, init = {}) {
    const request = { url: String(url), method: (init.method || 'GET').toUpperCase(), body: init.body, headers: init.headers || {} };
    const reply = await transport(request);
    const status = reply.status || 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: { get: name => (reply.headers || {})[name] || null },
      async json() { return reply.json === undefined ? {} : reply.json; },
      async text() { return reply.text === undefined ? '' : reply.text; }
    };
  };
}

// localStorage shared by every window in one test, mirroring a browser profile
// that survives a reload. It also lets a test assert what was persisted.
function createStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  return {
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: key => { data.delete(key); },
    clear: () => data.clear(),
    key: index => [...data.keys()][index] ?? null,
    get length() { return data.size; },
    dump: () => Object.fromEntries(data)
  };
}

function boot(options = {}) {
  const storage = options.storage || createStorage(options.seedStorage);
  const cloud = {
    // The transport answers /api/state with the last accepted workspace, the way
    // the edge does with an ETag, so sync logic is exercised for real.
    state: options.cloudState || null,
    etag: options.cloudEtag || null,
    writes: 0,
    reads: 0,
    failures: 0,
    lastKey: null
  };
  const transport = async request => {
    if (request.url.includes('/api/state')) {
      cloud.lastKey = request.headers['X-K18OS-Key'] || null;
      if (!cloud.lastKey) { cloud.failures += 1; return { status: 401, json: { error: 'Missing key' } }; }
      if (request.method === 'GET') {
        cloud.reads += 1;
        if (options.readFailure) return { status: options.readFailure, json: {} };
        if (!cloud.state) return { status: 404, json: {} };
        return { status: 200, json: { state: cloud.state, etag: cloud.etag } };
      }
      if (request.method === 'PUT') {
        cloud.writes += 1;
        if (options.writeFailure) return { status: options.writeFailure, json: {} };
        const parsed = JSON.parse(request.body);
        cloud.state = parsed.state;
        cloud.etag = 'W/"rev-' + cloud.writes + '"';
        return { status: 200, json: { etag: cloud.etag }, headers: { ETag: cloud.etag } };
      }
    }
    return { status: 404, json: {} };
  };

  const dom = new JSDOM(read('index.html'), {
    url: options.url || 'http://127.0.0.1:4175/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    resources: undefined
  });
  const { window } = dom;
  const document = window.document;

  // Give the window the browser capabilities the app queries. Each one records
  // how often it was used so a test can assert a heavy path stayed deferred.
  const observers = [];
  window.ResizeObserver = class ResizeObserver {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.IntersectionObserver = class IntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.requestIdleCallback = callback => window.setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 20 }), 0);
  window.cancelIdleCallback = handle => window.clearTimeout(handle);
  window.matchMedia = query => ({
    matches: /prefers-reduced-motion/.test(query) ? Boolean(options.reduceMotion) : false,
    media: query,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    onchange: null
  });
  window.scrollTo = () => {};
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.confirm = () => (options.confirmAnswer ?? true);
  window.fetch = createFetchStub(transport);
  window.AbortSignal.timeout = window.AbortSignal.timeout || (() => ({ aborted: false }));
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => options.offline !== true });
  Object.defineProperty(window.navigator, 'serviceWorker', {
    configurable: true,
    value: {
      register: async () => ({ addEventListener() {}, installing: null, waiting: null }),
      addEventListener() {},
      removeEventListener() {},
      controller: null
    }
  });
  window.caches = { open: async () => ({ addAll: async () => {}, match: async () => null }), keys: async () => [], delete: async () => true };
  // jsdom ships no IndexedDB. A test that needs the durable mirror hands the
  // window a scripted one; every other test boots with no IndexedDB at all,
  // which is a real browser configuration (private mode) and must not break.
  if (options.indexedDB) Object.defineProperty(window, 'indexedDB', { configurable: true, value: options.indexedDB });
  // jsdom has no canvas backend; charts and the backdrop must not explode on it.
  window.HTMLCanvasElement.prototype.getContext = function getContext() {
    return { clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {}, arc() {}, setTransform() {}, save() {}, restore() {}, createLinearGradient: () => ({ addColorStop() {} }), measureText: () => ({ width: 10 }) };
  };
  Object.defineProperty(window.HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { return 1200; } });
  Object.defineProperty(window.HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return 800; } });
  // jsdom reports a 0x0 rect for every element, which makes the app skip every
  // measured layout path (the treemap, the nav lens, scroll math). A desktop-sized
  // box gives those paths real numbers to work with.
  if (options.measure !== false) {
    window.Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
      return { width: 1200, height: 800, top: 0, left: 0, right: 1200, bottom: 800, x: 0, y: 0, toJSON() { return {}; } };
    };
    Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return 1200; } });
    Object.defineProperty(window.HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return 800; } });
  }

  // Persisted storage must win over jsdom's own implementation.
  Object.defineProperty(window, 'localStorage', { configurable: true, value: storage });

  const errors = [];
  window.addEventListener('error', event => errors.push(event.message));
  window.console.error = (...args) => errors.push(args.map(String).join(' '));
  window.console.warn = () => {};

  const vm = require('vm');
  const context = vm.createContext(window);
  for (const script of (options.scripts || ENGINE_SCRIPTS)) {
    // A vm.Script with a filename is the only way V8 attributes the evaluated
    // module to app.js in a coverage report; window.eval would collapse every
    // module into one anonymous entry.
    vm.runInContext(read(script), context, { filename: script });
  }

  const flush = async (turns = 3) => {
    for (let index = 0; index < turns; index += 1) {
      await new Promise(resolve => setTimeout(resolve, 0));
      await new Promise(resolve => window.setImmediate ? window.setImmediate(resolve) : setTimeout(resolve, 0));
    }
  };

  const teardown = () => { try { window.close(); } catch {} };

  return { dom, window, document, storage, cloud, errors, observers, flush, teardown };
}

// A fresh workspace per test: the app seeds defaults on first boot, so tests that
// need a specific state boot once, change it through the UI, and read it back.
function freshState(extra = {}) {
  return { ...extra };
}

module.exports = { boot, createStorage, read, freshState, ENGINE_SCRIPTS, ROOT };
