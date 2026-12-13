'use strict';

// The durable mirror for the workspace.
//
// Why this file exists: the workspace lives in localStorage because the boot
// must be synchronous -- that is a real constraint and it stays. The cost is
// that localStorage is then the *only* copy, and browsers evict script-writable
// storage without asking (Safari clears it after seven idle days, every engine
// drops it under storage pressure, and a quota error at the wrong moment loses
// the write). The mirror keeps a second copy in IndexedDB behind the same write,
// so "localStorage was cleared" becomes a recoverable event instead of amnesia.
//
// What this is not: the source of truth. The boot never awaits it, a mirror
// failure is recorded in `lastError` and never thrown into a save path, and the
// cloud path keeps owning merges. The mirror is read only when the synchronous
// store had nothing to give, and the result still has to pass the same
// validation as any imported snapshot before it is used.
//
// Deliberately absent: open timeouts and a close() surface. Nothing awaits the
// mirror, so a hung open costs a pending promise, not a boot, and a page-lifetime
// handle has nothing to release -- two behaviours that only tests would ever use.
(() => {
  const root = globalThis;
  const DB_NAME = 'k18os';
  const DB_VERSION = 1;
  const STORE_NAME = 'workspace';
  const SNAPSHOT_KEY = 'snapshot';
  const MAX_BYTES = 5 * 1024 * 1024;

  const message = error => String((error && error.message) || error || 'unknown error');

  // One code path for "the browser has no IndexedDB": every call fails with the
  // same reason the caller would see from a real adapter that rejected.
  function missingAdapter() {
    const reject = () => Promise.reject(new Error('no adapter'));
    return { get: reject, put: reject, delete: reject };
  }

  /**
   * The mirror over any three-method key/value adapter. `write` says whether the
   * copy landed and `lastError` says why not; nothing here can throw into a save
   * path, because a mirror that rejects is a second way to lose data.
   */
  function createMirror(adapter, options = {}) {
    const store = adapter && typeof adapter.get === 'function' && typeof adapter.put === 'function'
      ? adapter
      : missingAdapter();
    const maxBytes = Number(options.maxBytes) || MAX_BYTES;
    let lastError = '';

    return Object.freeze({
      get lastError() { return lastError; },
      async write(value) {
        if (!value || typeof value !== 'object') { lastError = 'not a workspace'; return false; }
        let text;
        try { text = JSON.stringify(value); } catch (error) { lastError = message(error); return false; }
        // A payload this large is a bug, not a workspace: refuse it rather than
        // spend the user's quota on something the recovery path could not load.
        if (text.length > maxBytes) { lastError = 'snapshot too large'; return false; }
        try {
          await store.put(SNAPSHOT_KEY, { text, savedAt: new Date().toISOString() });
          lastError = '';
          return true;
        } catch (error) {
          lastError = message(error);
          return false;
        }
      },
      async read() {
        let entry;
        try { entry = await store.get(SNAPSHOT_KEY); } catch (error) { lastError = message(error); return null; }
        if (!entry || typeof entry.text !== 'string' || !entry.text) return null;
        try {
          const state = JSON.parse(entry.text);
          return state && typeof state === 'object' && !Array.isArray(state) ? { state } : null;
        } catch {
          // A half-written record is not a recovery source.
          lastError = 'not valid JSON';
          return null;
        }
      },
      async clear() {
        try { await store.delete(SNAPSHOT_KEY); lastError = ''; return true; }
        catch (error) { lastError = message(error); return false; }
      }
    });
  }

  /**
   * IndexedDB as the adapter above expects it, written against the four events it
   * actually uses, so a boot with IndexedDB disabled (some private modes) gets
   * `null` and the app keeps working on localStorage alone.
   */
  function createIndexedDbAdapter(factory, options = {}) {
    if (!factory || typeof factory.open !== 'function') return null;
    const dbName = String(options.dbName || DB_NAME);
    const storeName = String(options.storeName || STORE_NAME);
    let handle = null;
    let pending = null;

    const open = () => {
      if (handle) return Promise.resolve(handle);
      if (pending) return pending;
      pending = new Promise((resolve, reject) => {
        const request = factory.open(dbName, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (db && !db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName);
        };
        request.onsuccess = () => { handle = request.result; resolve(handle); };
        request.onerror = () => reject(request.error || new Error('indexeddb: open failed'));
        request.onblocked = () => reject(new Error('indexeddb: open blocked'));
      });
      // A failed open must not be memoised, or every later call inherits it.
      pending.catch(() => { pending = null; });
      return pending;
    };

    const run = (mode, action) => open().then(db => new Promise((resolve, reject) => {
      let transaction;
      try { transaction = db.transaction(storeName, mode); }
      catch (error) { reject(error); return; }
      let result;
      const request = action(transaction.objectStore(storeName));
      if (request) request.onsuccess = () => { result = request.result; };
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error || new Error('indexeddb: transaction failed'));
      transaction.onabort = () => reject(transaction.error || new Error('indexeddb: transaction aborted'));
    }));

    return Object.freeze({
      get: key => run('readonly', store => store.get(key)),
      put: (key, value) => run('readwrite', store => store.put(value, key)),
      delete: key => run('readwrite', store => store.delete(key))
    });
  }

  const api = Object.freeze({ DB_NAME, STORE_NAME, SNAPSHOT_KEY, MAX_BYTES, createMirror, createIndexedDbAdapter });

  if (typeof module === 'object' && module.exports) module.exports = api;
  root.K18Persistence = api;
})();
