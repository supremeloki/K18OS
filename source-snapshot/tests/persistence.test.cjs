'use strict';
// The mirror is the only thing standing between "the browser cleared localStorage"
// and "the workspace is gone", so its failure modes matter more than its happy
// path. These tests drive it through a fake key/value adapter and a fake
// IndexedDB: no browser, no quota, no timing.
const test = require('node:test');
const assert = require('node:assert/strict');
const Persistence = require('../persistence.js');
const { fakeIndexedDb } = require('./fake-indexeddb.cjs');

function fakeAdapter(seed = {}) {
  const data = new Map(Object.entries(seed));
  const calls = [];
  return {
    calls,
    data,
    get(key) { calls.push(['get', key]); return Promise.resolve(data.get(key)); },
    put(key, value) { calls.push(['put', key]); data.set(key, value); return Promise.resolve(); },
    delete(key) { calls.push(['delete', key]); data.delete(key); return Promise.resolve(); }
  };
}

test('a written snapshot comes back as the state, and the record keeps its time', async () => {
  const adapter = fakeAdapter();
  const mirror = Persistence.createMirror(adapter);
  const snapshot = { tasks: [{ id: 't1' }], schemaVersion: 9 };

  assert.equal(await mirror.write(snapshot), true);
  assert.deepEqual(await mirror.read(), { state: snapshot });
  assert.deepEqual(adapter.calls.map(call => call[0]), ['put', 'get']);
  const record = adapter.data.get('snapshot');
  assert.equal(typeof record.savedAt, 'string', 'the record carries a timestamp for whoever inspects it');
  assert.ok(record.savedAt.includes('T'), 'the timestamp is ISO-8601');
});

test('a missing, empty, broken or non-object record is no record at all', async () => {
  const cases = [
    [{}, 'no record'],
    [{ snapshot: { text: '' } }, 'empty text'],
    [{ snapshot: { text: '{not json' } }, 'truncated write'],
    [{ snapshot: { text: '[1,2,3]' } }, 'an array is not a workspace'],
    [{ snapshot: { text: 'null' } }, 'null is not a workspace'],
    [{ snapshot: { text: '"text"' } }, 'a string is not a workspace']
  ];
  for (const [seed, label] of cases) {
    const mirror = Persistence.createMirror(fakeAdapter(seed));
    assert.equal(await mirror.read(), null, label);
  }
});

test('a failed write is reported, never thrown, and remembered', async () => {
  const adapter = fakeAdapter();
  adapter.put = () => Promise.reject(new Error('QuotaExceededError'));
  const mirror = Persistence.createMirror(adapter);

  assert.equal(await mirror.write({ tasks: [] }), false);
  assert.match(mirror.lastError, /QuotaExceededError/, 'the reason stays readable');
  // A later success clears the stale error so a status line stops lying.
  adapter.put = () => Promise.resolve();
  assert.equal(await mirror.write({ tasks: [] }), true);
  assert.equal(mirror.lastError, '');
});

test('only an object can be mirrored, and a runaway payload is refused', async () => {
  const mirror = Persistence.createMirror(fakeAdapter(), { maxBytes: 40 });
  assert.equal(await mirror.write(null), false);
  assert.equal(await mirror.write('{"tasks":[]}'), false, 'a string is not a workspace');
  assert.equal(await mirror.write({ tasks: [{ id: 'x'.repeat(80) }] }), false, 'over the limit');
  assert.match(mirror.lastError, /too large/);
  assert.equal(await mirror.write({ tasks: [] }), true);
});

test('a browser without IndexedDB keeps working with the mirror disabled', async () => {
  const mirror = Persistence.createMirror(Persistence.createIndexedDbAdapter(undefined));
  assert.equal(await mirror.write({ tasks: [] }), false);
  assert.match(mirror.lastError, /no adapter/);
  assert.equal(await mirror.read(), null);
  assert.equal(await mirror.clear(), false);
});

test('an adapter that rejects is reported instead of breaking the save path', async () => {
  const mirror = Persistence.createMirror({ get: () => Promise.reject(new Error('blocked')), put: () => Promise.reject(new Error('blocked')), delete: () => Promise.reject(new Error('blocked')) });
  assert.equal(await mirror.write({ tasks: [] }), false);
  assert.match(mirror.lastError, /blocked/);
  assert.equal(await mirror.read(), null);
  assert.match(mirror.lastError, /blocked/);
  assert.equal(await mirror.clear(), false);
});

test('the IndexedDB adapter opens the store once and reuses it', async () => {
  const { factory, stores, state } = fakeIndexedDb();
  const mirror = Persistence.createMirror(Persistence.createIndexedDbAdapter(factory));

  assert.equal(await mirror.write({ tasks: [{ id: 'a' }] }), true);
  assert.equal(state.opens, 1, 'one open per session, not one per write');
  assert.equal(state.name, 'k18os');
  assert.equal(state.version, 1);
  assert.ok(stores.get('workspace').has('snapshot'), 'the upgrade created the store and the write landed');

  assert.deepEqual(await mirror.read(), { state: { tasks: [{ id: 'a' }] } });
  assert.equal(state.opens, 1, 'reading reuses the same handle');

  assert.equal(await mirror.clear(), true);
  assert.equal(stores.get('workspace').size, 0, 'clear removes the record, not the store');
});

test('a failed open is not memoised: the next write tries again', async () => {
  const { factory, state } = fakeIndexedDb({ failures: 1 });
  const mirror = Persistence.createMirror(Persistence.createIndexedDbAdapter(factory));

  assert.equal(await mirror.write({ tasks: [] }), false, 'the first open fails');
  assert.match(mirror.lastError, /open failed/);
  assert.equal(await mirror.write({ tasks: [] }), true, 'the second open succeeds');
  assert.equal(state.opens, 2);
});

test('an open blocked by another tab is reported, and the next call retries', async () => {
  const { factory, state } = fakeIndexedDb({ blocked: 1 });
  const mirror = Persistence.createMirror(Persistence.createIndexedDbAdapter(factory));

  assert.equal(await mirror.read(), null);
  assert.match(mirror.lastError, /blocked/);
  assert.equal(state.opens, 1);
  assert.equal(await mirror.write({ tasks: [] }), true, 'the blocked open did not poison the handle');
  assert.equal(state.opens, 2);
});
