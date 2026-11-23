import { get, put } from '@vercel/blob';

const STATE_PATH = 'k18os/workspace-state.json';
const MAX_BYTES = 2 * 1024 * 1024;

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
  if (state.domainEntries !== undefined && !Array.isArray(state.domainEntries)) return false;
  return typeof state.updatedAt === 'string' && Number.isFinite(Date.parse(state.updatedAt));
}

async function handler(request) {
  if (request.method !== 'GET' && request.method !== 'PUT') {
    return json({ error: 'Method not allowed' }, 405, { Allow: 'GET, PUT' });
  }
  if (request.method === 'PUT') {
    const origin = request.headers.get('origin');
    if (origin && new URL(origin).host !== new URL(request.url).host) {
      return json({ error: 'Cross-origin writes are not allowed' }, 403);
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
      return json({ state }, 200, { ETag: blob.blob.etag });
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

    const ifMatch = request.headers.get('if-match');
    const ifNoneMatch = request.headers.get('if-none-match');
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
      return json({ ok: true, etag: blob.etag }, 200, { ETag: blob.etag });
    } catch (error) {
      if (
        error?.name === 'BlobPreconditionFailedError' ||
        error?.name === 'BlobAlreadyExistsError' ||
        error?.status === 409 ||
        error?.statusCode === 409 ||
        error?.status === 412 ||
        error?.statusCode === 412
      ) {
        return json({ error: 'Workspace changed on another device; reload before writing' }, 409);
      }
      throw error;
    }
  } catch (error) {
    if (error?.name === 'BlobNotFoundError' || error?.status === 404) {
      return json({ state: null }, 404);
    }
    console.error('K18OS cloud state API error at ' + stage + ':', error);
    return json({ error: 'Cloud storage is temporarily unavailable' }, 503);
  }
}

export default { fetch: handler };
