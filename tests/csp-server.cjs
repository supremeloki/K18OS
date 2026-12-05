// Serves the built artifact with the exact header set declared in vercel.json,
// except that the report-only CSP is promoted to an enforcing one. The browser
// acceptance suite therefore proves enforcement before production turns it on:
// any refused script, style, font, image or worker shows up as a console error
// and fails the run.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', 'public');
const PORT = Number(process.env.K18OS_CSP_PORT || 4175);

const config = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'vercel.json'), 'utf8'));
const globalEntry = config.headers.find(entry => entry.source === '/(.*)');
if (!globalEntry) throw new Error('vercel.json is missing the global header block');

const GLOBAL_HEADERS = {};
for (const header of globalEntry.headers) {
  const key = header.key === 'Content-Security-Policy-Report-Only' ? 'Content-Security-Policy' : header.key;
  GLOBAL_HEADERS[key] = header.value;
}
const SW_HEADERS = Object.fromEntries(
  (config.headers.find(entry => entry.source === '/sw.js')?.headers || []).map(header => [header.key, header.value])
);
const INDEX_HEADERS = Object.fromEntries(
  (config.headers.find(entry => entry.source === '/index.html')?.headers || []).map(header => [header.key, header.value])
);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

function send(response, status, body, headers = {}) {
  response.writeHead(status, { ...GLOBAL_HEADERS, ...headers });
  response.end(body);
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  if (url.pathname === '/__tests/axe.min.js') {
    const axe = path.resolve(__dirname, '..', 'node_modules', 'axe-core', 'axe.min.js');
    if (!fs.existsSync(axe)) {
      return send(response, 404, 'axe-core is not installed', { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    return send(response, 200, fs.readFileSync(axe), { 'Content-Type': 'text/javascript; charset=utf-8' });
  }
  if (url.pathname.startsWith('/api/')) {
    return send(response, 503, JSON.stringify({ error: 'Sync API is not configured' }), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store, max-age=0' });
  }
  const relative = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
  const file = path.resolve(ROOT, relative);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return send(response, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
  }
  const name = path.basename(file);
  const extra = { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' };
  if (name === 'sw.js') Object.assign(extra, SW_HEADERS);
  if (name === 'index.html') Object.assign(extra, INDEX_HEADERS);
  send(response, 200, fs.readFileSync(file), extra);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('csp-server listening on http://127.0.0.1:' + PORT + ' (Content-Security-Policy enforced)');
});
