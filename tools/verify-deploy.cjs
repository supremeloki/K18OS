#!/usr/bin/env node
'use strict';

/*
 * Post-deploy gate: does the public origin actually serve this build?
 *
 * The scorecard found the one failure mode CI could not see: commit 038e688
 * passed every local gate, the GitHub webhook dropped it, and production kept
 * serving the previous release for ~90 minutes while the repository said the
 * work was done. Nothing compared the domain to HEAD.
 *
 * This tool builds nothing. It hashes the files in public/ (the artifact the same
 * script just produced), downloads the same paths from the live origin with a
 * cache-busting query, strips CR so a Windows checkout and a Linux edge compare
 * equal, and prints a table. With --wait it polls, because a deploy is a few
 * minutes behind the push, and fails after the deadline rather than hiding a
 * missed deploy behind a green run.
 *
 * Usage:
 *   node tools/verify-deploy.cjs                 # one comparison, exit 1 on diff
 *   node tools/verify-deploy.cjs --wait 600      # poll up to 600s for the deploy
 *   K18OS_ORIGIN=https://example.test node tools/verify-deploy.cjs
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ORIGIN = (process.env.K18OS_ORIGIN || 'https://k18os.vercel.app').replace(/\/+$/, '');
const DIRECTORY = path.resolve(process.env.K18OS_ARTIFACT || 'public');
const FILES = ['index.html', 'kernel.js', 'design-system.css', 'styles.css', 'sw.js'];
const POLL_MS = 20_000;

function argValue(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  const raw = process.argv[index + 1];
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function hash(bytes) {
  const body = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
  // A CRLF checkout and an LF edge must not read as a different release.
  const normalized = Buffer.from(body.toString('latin1').replace(/\r/g, ''), 'latin1');
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 12);
}

function readLocal(file) {
  const full = path.join(DIRECTORY, file);
  if (!fs.existsSync(full)) {
    throw new Error('no built artifact at ' + full + '; run the build first');
  }
  return fs.readFileSync(full);
}

async function fetchLive(file, attempt) {
  const url = ORIGIN + '/' + file + '?deploy-check=' + attempt;
  const response = await fetch(url, {
    redirect: 'follow',
    headers: { 'cache-control': 'no-cache', 'user-agent': 'k18os-deploy-gate' },
    signal: AbortSignal.timeout(30_000)
  });
  if (!response.ok) throw new Error(file + ' answered ' + response.status);
  return Buffer.from(await response.arrayBuffer());
}

async function headerChecks() {
  const out = [];
  const response = await fetch(ORIGIN + '/?deploy-check=' + Date.now(), {
    headers: { 'cache-control': 'no-cache', 'user-agent': 'k18os-deploy-gate' },
    signal: AbortSignal.timeout(30_000)
  });
  const csp = response.headers.get('content-security-policy') || '';
  out.push(['CSP', csp.includes("default-src") ? 'present' : 'MISSING']);
  const robots = (response.headers.get('x-robots-tag') || '').toLowerCase();
  out.push(['X-Robots-Tag', robots.includes('noindex') ? 'noindex' : 'MISSING']);
  const state = await fetch(ORIGIN + '/api/state?deploy-check=' + Date.now(), {
    headers: { 'user-agent': 'k18os-deploy-gate' },
    signal: AbortSignal.timeout(30_000)
  });
  out.push(['/api/state unauthenticated', state.status === 401 ? '401' : 'unexpected ' + state.status]);
  return out;
}

async function compareOnce(attempt) {
  const rows = [];
  let matched = 0;
  for (const file of FILES) {
    const local = readLocal(file);
    let liveHash = 'unreachable';
    try {
      liveHash = hash(await fetchLive(file, attempt));
    } catch (error) {
      liveHash = error.name === 'TimeoutError' ? 'timeout' : 'error';
    }
    const localHash = hash(local);
    const ok = localHash === liveHash;
    if (ok) matched += 1;
    rows.push({ file, local: localHash, live: liveHash, ok });
  }
  return { rows, matched, all: matched === FILES.length };
}

function print(rows) {
  const width = Math.max(...rows.map(row => row.file.length));
  for (const row of rows) {
    console.log(
      'deploy: ' + row.file.padEnd(width) + '  local ' + row.local + '  live ' +
      String(row.live).padEnd(12) + (row.ok ? ' MATCH' : ' DIFF')
    );
  }
}

async function main() {
  const waitSeconds = argValue('--wait', 0);
  const deadline = Date.now() + waitSeconds * 1000;
  let attempt = 0;
  let result = null;

  do {
    attempt += 1;
    result = await compareOnce(attempt);
    if (result.all) break;
    if (Date.now() + POLL_MS > deadline) break;
    console.log('deploy: attempt ' + attempt + ' does not match yet; the deploy is still in flight, waiting ' + POLL_MS / 1000 + 's');
    await new Promise(resolve => setTimeout(resolve, POLL_MS));
  } while (Date.now() < deadline);

  print(result.rows);
  console.log('deploy: ' + result.matched + '/' + FILES.length + ' files match ' + ORIGIN + ' after ' + attempt + ' attempt(s)');

  let headers = [];
  try {
    headers = await headerChecks();
  } catch (error) {
    headers = [['headers', 'unreachable: ' + error.message]];
  }
  for (const [name, value] of headers) console.log('deploy: ' + name.padEnd(28) + ' ' + value);

  const headersOk = headers.every(([, value]) => !/MISSING|unexpected|unreachable/.test(value));
  if (!result.all) {
    console.error('deploy: the origin does not serve this build; the release did not reach production');
    process.exitCode = 1;
  } else if (!headersOk) {
    console.error('deploy: content matches, but a production header or the state API guard regressed');
    process.exitCode = 1;
  }
}

main().catch(error => {
  console.error('deploy: ' + error.message);
  process.exitCode = 1;
});
