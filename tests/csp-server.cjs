// Serves the built artifact with the exact header set declared in vercel.json
// (including the now-enforcing CSP). The browser acceptance suite therefore
// proves the shipped policy: any refused script, style, font, image or worker
// shows up as a console error and fails the run.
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
  GLOBAL_HEADERS[header.key] = header.value;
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
// Vercel compresses the static artifact with gzip/brotli. Copying the header set
// but shipping raw bytes made every local performance number look worse than the
// site users actually load, so the lab now compresses the same way the edge does.
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg', '.txt']);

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
  // The shipped artifact is one minified line, so Chrome's coverage report can
  // only say "the bundle ran". Serving the canonical sources as separate files
  // (same order, same CSP, same routes) lets the audit attribute coverage to a
  // real module and a real line. Test-only: this route is never deployed.
  if (url.pathname === '/source.html') {
    const sourceRoot = path.resolve(__dirname, '..', 'source-snapshot');
    const html = fs.readFileSync(path.join(sourceRoot, 'index.html'), 'utf8')
      .replace(/(src|href)="(?!https?:|\/\/|\/|#|data:)([^"]+)"/g, (_, attribute, value) => attribute + '="/' + value + '"')
      .replace(/<script src="\/([^"/]+\.js)"/g, '<script src="/__tests/src/$1"');
    return send(response, 200, html, { 'Content-Type': 'text/html; charset=utf-8' });
  }
  if (url.pathname.startsWith('/__tests/src/')) {
    const name = path.basename(url.pathname);
    if (!/^[a-z][a-z0-9-]*\.js$/.test(name)) {
      return send(response, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    const file = path.resolve(__dirname, '..', 'source-snapshot', name);
    if (!fs.existsSync(file)) {
      return send(response, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    return send(response, 200, fs.readFileSync(file), { 'Content-Type': 'text/javascript; charset=utf-8' });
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
  const ext = path.extname(file);
  const body = fs.readFileSync(file);
  const extra = { 'Content-Type': TYPES[ext] || 'application/octet-stream' };
  if (name === 'sw.js') Object.assign(extra, SW_HEADERS);
  if (name === 'index.html') Object.assign(extra, INDEX_HEADERS);
  if (COMPRESSIBLE.has(ext) && body.length > 1024 && /\bgzip\b/.test(String(request.headers['accept-encoding'] || ''))) {
    extra['Content-Encoding'] = 'gzip';
    extra.Vary = 'Accept-Encoding';
    return send(response, 200, require('node:zlib').gzipSync(body, { level: 9 }), extra);
  }
  send(response, 200, body, extra);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('csp-server listening on http://127.0.0.1:' + PORT + ' (Content-Security-Policy enforced)');
});
