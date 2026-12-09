import { get, put } from '@vercel/blob';
import { createHash, timingSafeEqual } from 'node:crypto';
import { createFailureBudget } from './failure-budget.js';

const STATE_PATH = 'k18os/workspace-state.json';
const MAX_BYTES = 2 * 1024 * 1024;
const SYNC_KEY_HEADER = 'x-k18os-key';
const MIN_KEY_LENGTH = 24;
// A single device syncs on focus/online plus a manual button, so 60 authenticated
// requests per minute is generous for the owner and useless for a key-guessing loop.
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 60;
const RATE_MAX_FAILURES = 10;
const RATE_BUCKET_LIMIT = 512;
const rateBuckets = new Map();
// Distributed budget: 150 failed keys per minute across every instance and every
// address. A legitimate owner mistypes a key once or twice; a guessing loop that
// hops instances is stopped by the shared counter instead of resetting with each
// cold start.
const GLOBAL_FAILURE_LIMIT = 150;

function clientAddress(request) {
  const forwarded = String(request.headers.get('x-forwarded-for') || '');
  const first = forwarded.split(',')[0].trim();
  return first || String(request.headers.get('x-real-ip') || '').trim() || 'unknown';
}

function takeRateToken(bucketKey, limit, now = Date.now()) {
  let bucket = rateBuckets.get(bucketKey);
  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + RATE_WINDOW_MS };
    rateBuckets.set(bucketKey, bucket);
  }
  bucket.count += 1;
  return {
    allowed: bucket.count <= limit,
    retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
  };
}

// Keep the in-memory table bounded on a warm instance; a cold start simply resets it.
function pruneRateBuckets(now = Date.now()) {
  if (rateBuckets.size < RATE_BUCKET_LIMIT) return;
  for (const [key, bucket] of rateBuckets) {
    if (now >= bucket.resetAt) rateBuckets.delete(key);
  }
}

function rateLimited(retryAfter) {
  return json({ error: 'Too many requests; slow down and try again' }, 429, { 'Retry-After': String(retryAfter) });
}

// The public deployment is readable by anyone who knows the URL, so the data
// endpoint carries its own authentication. The key never reaches the client
// bundle; it lives in the deployment's environment variables and is entered
// once per device in Settings.
function hashKey(value) {
  return createHash('sha256').update(String(value ?? ''), 'utf8').digest();
}

function keyMatches(supplied, configured) {
  if (typeof supplied !== 'string' || typeof configured !== 'string') return false;
  const left = hashKey(supplied);
  const right = hashKey(configured);
  return left.length === right.length && timingSafeEqual(left, right);
}

function configuredSyncKey() {
  const key = String(process.env.K18OS_SYNC_KEY || '').trim();
  return key.length >= MIN_KEY_LENGTH ? key : '';
}

function suppliedSyncKey(request) {
  const header = request.headers.get(SYNC_KEY_HEADER);
  if (header && header.trim()) return header.trim();
  const authorization = request.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
  return match ? match[1].trim() : '';
}

// A CDN or proxy may downgrade our validator to a weak ETag (W/"..."), and RFC 9110
// forbids weak validators in If-Match. Always compare with the strong form.
function strongValidator(value) {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.startsWith('W/') ? trimmed.slice(2) : trimmed;
}

function isPreconditionConflict(error) {
  const name = error?.constructor?.name || error?.name;
  const status = error?.status ?? error?.statusCode;
  return (
    name === 'BlobPreconditionFailedError' ||
    name === 'BlobAlreadyExistsError' ||
    status === 409 ||
    status === 412
  );
}

function preconditionConflict() {
  return json({ error: 'Workspace changed on another device; reload before writing' }, 409);
}

// The shared failure counter reuses the workspace store, so a deployment needs no
// extra service or environment variable. Without blob credentials the app already
// fails closed, and the budget simply reports "unknown" instead of throwing.
const blobConfigured = Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const globalFailureBudget = blobConfigured
  ? createFailureBudget({
    limit: GLOBAL_FAILURE_LIMIT,
    read: async path => {
      const blob = await get(path, { access: 'private', useCache: false });
      if (!blob) return null;
      return {
        value: JSON.parse(await new Response(blob.stream).text()),
        etag: strongValidator(blob.blob.etag)
      };
    },
    write: async (path, value, etag) => {
      try {
        await put(path, JSON.stringify(value), {
          access: 'private',
          contentType: 'application/json',
          cacheControlMaxAge: 0,
          allowOverwrite: Boolean(etag),
          ...(etag ? { ifMatch: etag } : {})
        });
      } catch (error) {
        if (isPreconditionConflict(error)) {
          const conflict = new Error('failure budget changed');
          conflict.precondition = true;
          throw conflict;
        }
        throw error;
      }
    },
    onError: error => console.warn('K18OS shared failure budget unavailable:', error?.message || error)
  })
  : { count: async () => null };

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
      'Vary': 'Cookie',
      ...headers
    }
  });
}

function validState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return false;
  for (const key of ['tasks', 'projects', 'domains', 'events', 'reviews', 'notes', 'teams']) {
    if (!Array.isArray(state[key])) return false;
  }
  // Keep schema-v5 through v7 snapshots readable for client-side additive migration.
  if (state.taskHistory !== undefined && !Array.isArray(state.taskHistory)) return false;
  if (Number(state.schemaVersion || 0) >= 7 && !Array.isArray(state.timeBlocks)) return false;
  if (state.timeBlocks !== undefined && !Array.isArray(state.timeBlocks)) return false;
  if (Number(state.schemaVersion || 0) >= 8 && !Array.isArray(state.domainEntries)) return false;
  if (Number(state.schemaVersion || 0) >= 9 && !Array.isArray(state.plans)) return false;
  if (state.plans !== undefined && !Array.isArray(state.plans)) return false;
  return typeof state.updatedAt === 'string' && Number.isFinite(Date.parse(state.updatedAt));
}

async function handler(request) {
  const configuredKey = configuredSyncKey();
  if (!configuredKey) {
    // Fail closed: never serve the workspace just because the environment was
    // misconfigured. A deploy without the key must be fixed, not opened.
    return json({ error: 'Sync API is not configured' }, 503);
  }
  const now = Date.now();
  pruneRateBuckets(now);
  const budget = takeRateToken('request:' + clientAddress(request), RATE_MAX_REQUESTS, now);
  if (!budget.allowed) return rateLimited(budget.retryAfter);
  if (!keyMatches(suppliedSyncKey(request), configuredKey)) {
    // Guessing a 24+ character key is only viable at volume, so failed attempts have
    // a much tighter budget than ordinary sync requests from the same address.
    const failures = takeRateToken('failure:' + clientAddress(request), RATE_MAX_FAILURES, now);
    if (!failures.allowed) return rateLimited(failures.retryAfter);
    // A shared budget catches a guesser that rotates addresses before any single
    // one reaches its own limit. It is best-effort: an unavailable store returns
    // null and the per-address budget above still holds.
    const global = await globalFailureBudget.count();
    if (global && !global.allowed) return rateLimited(global.retryAfter);
    return json({ error: 'A valid sync key is required' }, 401, { 'WWW-Authenticate': 'K18OS-Key' });
  }
  if (request.method !== 'GET' && request.method !== 'PUT') {
    return json({ error: 'Method not allowed' }, 405, { Allow: 'GET, PUT' });
  }
  if (request.method === 'PUT') {
    const origin = request.headers.get('origin');
    if (origin) {
      let crossOrigin = true;
      try {
        crossOrigin = new URL(origin).host !== new URL(request.url).host;
      } catch {
        // An unparseable Origin is never a same-origin browser write.
        crossOrigin = true;
      }
      if (crossOrigin) return json({ error: 'Cross-origin writes are not allowed' }, 403);
    }
  }

  let stage = 'module-load';
  try {
    if (request.method === 'GET') {
      stage = 'blob-get';
      const blob = await get(STATE_PATH, { access: 'private', useCache: false });
      if (!blob) return json({ state: null }, 404);

      stage = 'blob-stream';
      const raw = await new Response(blob.stream).text();
      let state;
      try {
        state = JSON.parse(raw);
      } catch {
        return json({ error: 'Stored workspace data is invalid' }, 500);
      }
      if (!validState(state)) return json({ error: 'Stored workspace schema is invalid' }, 500);
      const etag = strongValidator(blob.blob.etag);
      return json({ state, etag }, 200, { ETag: etag });
    }

    stage = 'request-body';
    const declaredSize = Number(request.headers.get('content-length') || 0);
    if (declaredSize > MAX_BYTES) return json({ error: 'Workspace payload is too large' }, 413);

    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BYTES) {
      return json({ error: 'Workspace payload is too large' }, 413);
    }

    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      return json({ error: 'Invalid JSON' }, 400);
    }
    if (!validState(payload?.state)) return json({ error: 'Invalid workspace schema' }, 400);

    const ifMatch = strongValidator(request.headers.get('if-match'));
    const ifNoneMatch = strongValidator(request.headers.get('if-none-match'));
    if (ifMatch && ifNoneMatch) return json({ error: 'Conflicting write preconditions' }, 400);
    if (!ifMatch && ifNoneMatch !== '*') {
      return json({ error: 'A write precondition is required' }, 428);
    }

    const options = {
      access: 'private',
      contentType: 'application/json; charset=utf-8',
      cacheControlMaxAge: 60,
      allowOverwrite: Boolean(ifMatch)
    };
    if (ifMatch) options.ifMatch = ifMatch;

    try {
      const blob = await put(STATE_PATH, JSON.stringify(payload.state), options);
      const etag = strongValidator(blob.etag);
      return json({ ok: true, etag }, 200, { ETag: etag });
    } catch (error) {
      if (isPreconditionConflict(error)) return preconditionConflict();
      throw error;
    }
  } catch (error) {
    if ((error?.constructor?.name || error?.name) === 'BlobNotFoundError' || error?.status === 404) {
      return json({ state: null }, 404);
    }
    if (isPreconditionConflict(error)) return preconditionConflict();
    console.error('K18OS cloud state API error at ' + stage + ':', error);
    return json({ error: 'Cloud storage is temporarily unavailable' }, 503);
  }
}

export default { fetch: handler };
