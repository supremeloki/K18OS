const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const MODULE_URL = pathToFileURL(path.resolve(__dirname, '../../api/failure-budget.js')).href;

// A tiny ETag store: the same contract @vercel/blob exposes (read the current
// value with its validator, write only if the validator has not changed).
function createStore() {
  const entries = new Map();
  let revision = 0;
  return {
    entries,
    async read(key) {
      const entry = entries.get(key);
      if (!entry) return null;
      return { value: JSON.parse(JSON.stringify(entry.value)), etag: entry.etag };
    },
    async write(key, value, etag) {
      const entry = entries.get(key);
      if (etag === null) {
        if (entry) throw Object.assign(new Error('exists'), { precondition: true });
      } else if (!entry || entry.etag !== etag) {
        throw Object.assign(new Error('conflict'), { precondition: true });
      }
      revision += 1;
      entries.set(key, { value: { ...value }, etag: 'v' + revision });
      return 'v' + revision;
    }
  };
}

test('the shared budget blocks once the window total is reached', async () => {
  const { createFailureBudget } = await import(MODULE_URL);
  const store = createStore();
  let clock = 1_000_000;
  const budget = createFailureBudget({
    read: store.read,
    write: store.write,
    limit: 3,
    windowMs: 60_000,
    now: () => clock
  });
  assert.equal((await budget.count()).allowed, true);
  assert.equal((await budget.count()).allowed, true);
  assert.equal((await budget.count()).allowed, true);
  const blocked = await budget.count();
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.count, 4);
  assert.ok(blocked.retryAfter > 0 && blocked.retryAfter <= 60);
  // The next window starts clean instead of inheriting the old count.
  clock += 60_000;
  assert.equal((await budget.count()).allowed, true);
});

test('two instances share one counter, so rotating instances cannot reset the budget', async () => {
  const { createFailureBudget } = await import(MODULE_URL);
  const store = createStore();
  const clock = 1_000_000;
  const options = { read: store.read, write: store.write, limit: 4, windowMs: 60_000, now: () => clock };
  const instanceA = createFailureBudget(options);
  const instanceB = createFailureBudget(options);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    assert.equal((await (attempt % 2 ? instanceA : instanceB).count()).allowed, true, 'attempt ' + attempt);
  }
  assert.equal((await instanceA.count()).allowed, false, 'the fifth failure is over the shared limit');
});

test('a lost read-modify-write race is retried instead of dropping the attempt', async () => {
  const { createFailureBudget } = await import(MODULE_URL);
  const store = createStore();
  let conflicts = 1;
  const write = async (...args) => {
    if (conflicts > 0) {
      conflicts -= 1;
      throw Object.assign(new Error('raced'), { precondition: true });
    }
    return store.write(...args);
  };
  const budget = createFailureBudget({ read: store.read, write, limit: 10, windowMs: 60_000, now: () => 1_000_000 });
  const result = await budget.count();
  assert.equal(result.allowed, true);
  assert.equal(result.count, 1, 'the retry must not double-count the same failure');
});

test('an unreachable store reports unknown and never blocks the caller', async () => {
  const { createFailureBudget } = await import(MODULE_URL);
  const read = async () => { throw new Error('offline'); };
  const write = async () => {};
  const budget = createFailureBudget({ read, write, limit: 1, windowMs: 60_000 });
  assert.equal(await budget.count(), null);
});

test('the counter is scoped to a fixed window path, not a single mutable blob', async () => {
  const { createFailureBudget, bucketPath } = await import(MODULE_URL);
  assert.equal(bucketPath('k18os/rate/failures', 60_000), 'k18os/rate/failures-60000.json');
  const store = createStore();
  let clock = 60_000;
  const budget = createFailureBudget({ read: store.read, write: store.write, limit: 1, windowMs: 60_000, now: () => clock });
  await budget.count();
  clock = 120_000;
  await budget.count();
  assert.deepEqual([...store.entries.keys()].sort(), ['k18os/rate/failures-120000.json', 'k18os/rate/failures-60000.json']);
});
