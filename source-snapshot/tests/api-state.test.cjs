const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// The endpoint is a Vercel function, so the module is exercised through its real
// Web Fetch export: no mocks around the limiter, only the storage client is never
// reached because every request below is rejected before the Blob call.
const API_URL = pathToFileURL(path.resolve(__dirname, '../../api/state.js')).href;
const SYNC_KEY = 'k18os-test-sync-key-0123456789';

// A Vercel build machine exports the project's own blob credentials, and then an
// authenticated GET would reach live storage (404 instead of the expected 503).
// These tests are about the auth gate, so they clear storage for the whole file.
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.BLOB_STORE_ID;

function requestFrom(address, key = '', method = 'GET') {
  const headers = { 'x-forwarded-for': address };
  if (key) headers['x-k18os-key'] = key;
  return new Request('https://k18os.example/api/state', { method, headers });
}

test('an unconfigured sync key fails closed and never reaches storage', async () => {
  delete process.env.K18OS_SYNC_KEY;
  const { default: api } = await import(API_URL);
  const response = await api.fetch(requestFrom('203.0.113.1', SYNC_KEY));
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /not configured/i);
});

test('a wrong sync key gets 401 with a challenge, then the per-address failure budget runs out', async () => {
  process.env.K18OS_SYNC_KEY = SYNC_KEY;
  const { default: api } = await import(API_URL);
  const address = '203.0.113.10';

  for (let attempt = 1; attempt <= 10; attempt += 1) {
    const response = await api.fetch(requestFrom(address, 'wrong-key-' + attempt));
    assert.equal(response.status, 401, 'attempt ' + attempt + ' must stay a plain 401');
    assert.equal(response.headers.get('www-authenticate'), 'K18OS-Key');
    assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0');
  }

  const blocked = await api.fetch(requestFrom(address, 'wrong-key-final'));
  assert.equal(blocked.status, 429, 'the eleventh failed attempt must be throttled');
  const retryAfter = Number(blocked.headers.get('retry-after'));
  assert.ok(Number.isInteger(retryAfter) && retryAfter > 0, 'a throttle response must tell the caller when to retry');
});

test('rate limiting is per client address, so one guessing device cannot lock out another', async () => {
  process.env.K18OS_SYNC_KEY = SYNC_KEY;
  const { default: api } = await import(API_URL);

  for (let attempt = 0; attempt < 10; attempt += 1) {
    await api.fetch(requestFrom('203.0.113.20', 'guess-' + attempt));
  }
  assert.equal((await api.fetch(requestFrom('203.0.113.20', 'guess-over'))).status, 429);

  const other = await api.fetch(requestFrom('203.0.113.21', 'guess-other'));
  assert.equal(other.status, 401, 'a fresh address keeps its own failure budget');
});

test('the bearer form of the key is accepted like the explicit header', async () => {
  process.env.K18OS_SYNC_KEY = SYNC_KEY;
  const { default: api } = await import(API_URL);
  const request = new Request('https://k18os.example/api/state', {
    method: 'GET',
    headers: { 'x-forwarded-for': '203.0.113.30', authorization: 'Bearer ' + SYNC_KEY }
  });
  // Storage is intentionally unconfigured in tests, so the expected outcome is the
  // handler's own 503, not an auth rejection or a throttle.
  const reported = console.error;
  console.error = () => {};
  let response;
  try {
    response = await api.fetch(request);
  } finally {
    console.error = reported;
  }
  assert.equal(response.status, 503);
});
