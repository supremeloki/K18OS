'use strict';
// A scripted IndexedDB: a directory of stores behind the three events the
// persistence adapter actually uses (onupgradeneeded, onsuccess, oncomplete).
// jsdom ships no IndexedDB, so without this the durable mirror could only be
// tested in a real browser -- and the paths that matter (a failed open, an open
// that never answers, a store that must be created on upgrade) are the ones a
// manual test never reaches.
//
// Requests complete on a microtask, the way a real transaction completes after
// the calling stack unwinds. Nothing here pretends to implement the IndexedDB
// spec: it implements the four calls the adapter makes.
function fakeIndexedDb(options = {}) {
  // A seed is a plain object of store name -> entries, so a test can write the
  // equivalent of "this browser already has a mirror" before the app boots.
  const stores = new Map(Object.entries(options.seed || {}).map(([name, entries]) => ([
    name, entries instanceof Map ? entries : new Map(entries)
  ])));
  const state = {
    opens: 0,
    closes: 0,
    failures: options.failures || 0,
    blocked: options.blocked || 0,
    silent: Boolean(options.silent),
    name: '',
    version: 0
  };
  const factory = {
    open(name, version) {
      state.opens += 1;
      state.name = name;
      state.version = version;
      const request = { result: null, error: null };
      const db = {
        objectStoreNames: { contains: storeName => stores.has(storeName) },
        createObjectStore(storeName) { stores.set(storeName, new Map()); },
        transaction(storeName) {
          if (!stores.has(storeName)) throw new Error('NotFoundError: ' + storeName);
          const map = stores.get(storeName);
          const transaction = { error: null, objectStore: () => ({
            get(key) {
              const result = { result: undefined, onsuccess: null };
              queueMicrotask(() => {
                result.result = map.get(key);
                result.onsuccess?.();
                transaction.oncomplete?.();
              });
              return result;
            },
            put(value, key) {
              queueMicrotask(() => { map.set(key, value); transaction.oncomplete?.(); });
              return { onsuccess: null };
            },
            delete(key) {
              queueMicrotask(() => { map.delete(key); transaction.oncomplete?.(); });
              return {};
            }
          }) };
          return transaction;
        },
        close() { state.closes += 1; }
      };
      if (state.silent) return request;
      queueMicrotask(() => {
        request.result = db;
        if (state.blocked > 0) {
          state.blocked -= 1;
          request.onblocked?.();
          return;
        }
        if (state.failures > 0) {
          state.failures -= 1;
          request.error = new Error('open failed');
          request.onerror?.();
          return;
        }
        request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    }
  };
  return { factory, stores, state };
}

// The record the mirror writes, ready to be handed to fakeIndexedDb({ seed }).
function mirrorSeed(workspace, savedAt = '2026-01-01T00:00:00.000Z') {
  return { workspace: [['snapshot', { text: JSON.stringify(workspace), savedAt }]] };
}

module.exports = { fakeIndexedDb, mirrorSeed };
