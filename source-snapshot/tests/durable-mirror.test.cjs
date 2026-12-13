'use strict';
// The promise of the durable mirror, tested where it has to hold: in the running
// shell. localStorage is the synchronous source of truth, so these tests ask the
// questions a user would: what happens when the browser threw the store away, and
// what happens when it threw it away *and* the app is opened for the first time.
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, createStorage } = require('./dom-harness.cjs');
const { fakeIndexedDb, mirrorSeed } = require('./fake-indexeddb.cjs');

const STORAGE_KEY = 'k18os.v4';

// One valid workspace, taken from a real boot rather than hand-written: the
// recovery path runs the same normalisation as an imported backup, so a made-up
// fixture would test the fixture instead of the app.
async function captureWorkspace(extra = {}) {
  const app = boot();
  try {
    await app.flush(4);
    const stored = JSON.parse(app.storage.getItem(STORAGE_KEY));
    return { ...stored, ...extra };
  } finally {
    app.teardown();
  }
}

const note = (id, text) => ({
  id, text, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z'
});

test('a workspace survives the loss of localStorage', async () => {
  const workspace = await captureWorkspace({ notes: [note('note-recovered', 'یادداشت بازیابی')] });
  const { factory, state } = fakeIndexedDb({ seed: mirrorSeed(workspace) });

  // A profile after the browser cleared its script-writable storage: nothing in
  // localStorage, one record in the mirror.
  const app = boot({ indexedDB: factory, storage: createStorage() });
  try {
    await app.flush(8);

    const recovered = app.window.K18OS.getState();
    assert.equal(recovered.notes.map(item => item.id).join(','), 'note-recovered',
      'the note from the mirror must reach the running state');
    assert.ok(app.storage.getItem(STORAGE_KEY), 'the recovered copy must be written back to localStorage');
    assert.equal(JSON.parse(app.storage.getItem(STORAGE_KEY)).notes.map(item => item.id).join(','), 'note-recovered',
      'the next boot must be synchronous again');
    assert.deepEqual(app.errors, [], 'recovery must not log an error');
    assert.equal(state.opens, 1, 'recovery opens the mirror once, not per call');
  } finally {
    app.teardown();
  }
});

test('a mirror with nothing but defaults is not counted as data', async () => {
  const empty = await captureWorkspace();
  const { factory } = fakeIndexedDb({ seed: mirrorSeed(empty) });

  const app = boot({ indexedDB: factory, storage: createStorage() });
  try {
    await app.flush(8);
    assert.equal(app.storage.getItem(STORAGE_KEY), null,
      'an empty mirror must not create a stored workspace');
    assert.equal(app.window.K18OS.getState().notes.length, 0);
    assert.deepEqual(app.errors, []);
  } finally {
    app.teardown();
  }
});

test('a normal boot never opens the mirror at all', async () => {
  const workspace = await captureWorkspace({ notes: [note('note-old', 'قدیمی')] });
  const { factory, state } = fakeIndexedDb({ seed: mirrorSeed(workspace) });
  const storage = createStorage({ [STORAGE_KEY]: JSON.stringify(workspace) });

  const app = boot({ indexedDB: factory, storage });
  try {
    await app.flush(6);
    assert.equal(state.opens, 0, 'a synchronous load must not touch IndexedDB');
    assert.equal(app.window.K18OS.getState().notes.map(item => item.id).join(','), 'note-old');
    assert.deepEqual(app.errors, []);
  } finally {
    app.teardown();
  }
});

test('a snapshot from the mirror still has to validate', async () => {
  const { factory } = fakeIndexedDb({
    seed: { workspace: [['snapshot', { text: '{"notes":"not-an-array"}', savedAt: '2026-01-01T00:00:00.000Z' }]] }
  });

  const app = boot({ indexedDB: factory, storage: createStorage() });
  try {
    await app.flush(8);
    // Normalisation repairs the shape instead of adopting it: the state is a
    // workspace, notes is an array, and nothing from the bad record survives.
    const recovered = app.window.K18OS.getState();
    assert.ok(Array.isArray(recovered.notes));
    assert.equal(recovered.notes.length, 0);
    assert.equal(app.storage.getItem(STORAGE_KEY), null, 'an adopted-but-empty record is not written back');
  } finally {
    app.teardown();
  }
});
