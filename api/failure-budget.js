// A failure counter that is shared by every serverless instance.
//
// The in-memory limiter in api/state.js protects one warm instance; a key-guessing
// loop can be spread across addresses and instances, so each instance would see a
// fraction of the attempts and none of them would trip. This counter keeps one
// fixed-window number in the same private Blob store the workspace already uses,
// and increments it with an ETag precondition so two instances cannot overwrite
// each other's increment.
//
// The counter is an additional gate, never the only gate: if the store is slow or
// unreachable the caller keeps its per-address budget and the request is still
// authenticated against the real key.

const DEFAULT_PREFIX = 'k18os/rate/failures';
const DEFAULT_RETRIES = 3;

function windowStart(now, windowMs) {
  return Math.floor(now / windowMs) * windowMs;
}

export function bucketPath(prefix, start) {
  return prefix + '-' + start + '.json';
}

export function createFailureBudget({
  read,
  write,
  limit = 120,
  windowMs = 60_000,
  prefix = DEFAULT_PREFIX,
  now = Date.now,
  retries = DEFAULT_RETRIES,
  onError = () => {}
} = {}) {
  if (typeof read !== 'function' || typeof write !== 'function') {
    throw new TypeError('createFailureBudget needs read(path) and write(path, value, etag)');
  }
  return {
    async count() {
      const at = now();
      const start = windowStart(at, windowMs);
      const path = bucketPath(prefix, start);
      for (let attempt = 0; attempt < retries; attempt += 1) {
        let current = null;
        try {
          current = await read(path);
        } catch (error) {
          onError(error);
          return null;
        }
        // A bucket from an older window is reused only after its window has
        // passed, so a clock-skewed instance cannot reset a live counter.
        const stored = current && current.value && Number(current.value.start) === start
          ? Number(current.value.count) || 0
          : 0;
        const next = stored + 1;
        try {
          await write(path, { start, count: next }, current ? current.etag : null);
          return {
            allowed: next <= limit,
            count: next,
            retryAfter: Math.max(1, Math.ceil((start + windowMs - at) / 1000))
          };
        } catch (error) {
          // A precondition failure means another instance incremented between the
          // read and the write; re-read and retry instead of losing that attempt.
          if (error?.precondition) continue;
          onError(error);
          return null;
        }
      }
      // Every retry lost the race. The per-address budget still applies, so this
      // returns "unknown" rather than failing the request or the release.
      return null;
    }
  };
}
