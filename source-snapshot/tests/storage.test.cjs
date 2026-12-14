const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// storage.js is a browser module: it publishes window.K18Storage and reads the
// global localStorage at call time. Both are provided here so every degradation
// path can be exercised without a DOM.
const modulePath = path.join(__dirname, '..', 'storage.js');
function load() {
  globalThis.window = globalThis.window || {};
  delete require.cache[require.resolve(modulePath)];
  require(modulePath);
  return globalThis.window.K18Storage;
}

function memory() {
  const map = new Map();
  return {
    map,
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: key => { map.delete(key); }
  };
}

function withBackend(backend, run) {
  const previous = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', { value: backend, configurable: true, writable: true });
  try { return run(load()); }
  finally {
    if (previous === undefined) delete globalThis.localStorage;
    else Object.defineProperty(globalThis, 'localStorage', { value: previous, configurable: true, writable: true });
  }
}

test('the key registry is frozen, unique and namespaced', () => {
  const Store = load();
  assert.ok(Object.isFrozen(Store.KEYS));
  const values = Object.values(Store.KEYS);
  assert.equal(new Set(values).size, values.length, 'two names must never share a key');
  for (const key of values) assert.match(key, /^k18os[.-]/, key + ' is outside the app namespace');
  assert.equal(Store.KEYS.state, 'k18os.v4');
  assert.equal(Store.KEYS.schemaVersion, 'k18os.storage-version.v1');
});

test('every cloud-mirrored key is a registered key', () => {
  const Store = load();
  const registered = new Set(Object.values(Store.KEYS));
  for (const key of Store.CLOUD_MIRRORED_KEYS) assert.ok(registered.has(key), key + ' is not registered');
});

test('the seam stores bytes verbatim and can remove them', () => withBackend(memory(), Store => {
  const value = JSON.stringify([{ date: '2026-12-14', areas: ['study'] }]);
  assert.equal(Store.set('checkins', value), true);
  assert.equal(Store.get('checkins'), value, 'the seam must not re-serialise what it was handed');
  assert.equal(Store.remove('checkins'), true);
  assert.equal(Store.get('checkins'), null);
}));

test('a missing backend degrades to null and false', () => withBackend(undefined, Store => {
  assert.equal(Store.get('state'), null);
  assert.equal(Store.set('state', 'x'), false);
  assert.equal(Store.remove('state'), false);
}));

test('a backend that throws is a condition, not a crash', () => withBackend({
  getItem() { throw new Error('denied'); },
  setItem() { throw new Error('quota'); },
  removeItem() { throw new Error('denied'); }
}, Store => {
  assert.equal(Store.get('state'), null);
  assert.equal(Store.set('state', 'x'), false);
  assert.equal(Store.remove('state'), false);
  const adapter = Store.asBackend();
  assert.equal(adapter.getItem('state'), null);
  assert.equal(adapter.setItem('state', 'x'), undefined);
  assert.equal(adapter.removeItem('state'), undefined);
}));

test('only registered keys can be read or written by full name', () => withBackend(memory(), Store => {
  assert.throws(() => Store.raw('k18os.unregistered'), /unregistered key/);
  assert.throws(() => Store.setRaw('k18os.unregistered', 'x'), /unregistered key/);
  assert.throws(() => Store.removeRaw('k18os.unregistered'), /unregistered key/);
  assert.equal(Store.setRaw(Store.KEYS.recovery, 'raw'), true);
  assert.equal(Store.raw(Store.KEYS.recovery), 'raw');
  assert.equal(Store.removeRaw(Store.KEYS.recovery), true);
  assert.equal(Store.raw(Store.KEYS.recovery), null);
}));

test('an unknown key name is a silent miss, never a crash', () => withBackend(memory(), Store => {
  assert.equal(Store.get('nope'), null);
  assert.equal(Store.set('nope', 'x'), false);
}));

test('migrate records the shape and reports what it inherited', () => withBackend(memory(), Store => {
  assert.deepEqual(Store.migrate(), { from: 0, to: 1 });
  assert.equal(Store.get('schemaVersion'), '1');
  assert.deepEqual(Store.migrate(), { from: 1, to: 1 });
}));
