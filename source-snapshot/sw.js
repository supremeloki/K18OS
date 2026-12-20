'use strict';
// The canonical file is a classic script; the type checker reads it with the
// WebWorker lib. This alias is the ServiceWorkerGlobalScope the runtime sees.
/** @type {ServiceWorkerGlobalScope} */
const sw = /** @type {any} */ (self);
const CACHE_NAME = 'k18os-v6-1-6-0-release-2';
const APP_SHELL = [
  './', './index.html', './styles.css', './design-system.css', './orb-loader.js', './time-engine.js', './core.js', './execution-engine.js', './project-engine.js', './plan-engine.js', './data-layer.js', './storage.js', './life-domain-engine.js', './charts.js', './glass-fold.js', './app.js', './notifications.js', './settings.js',
  './manifest.webmanifest', './icon.svg', './icon-180.png', './icon-192.webp', './icon-512.webp', './mk18-badge.webp',
  './fonts/sora-latin.woff2', './fonts/vazirmatn-arabic.woff2', './fonts/vazirmatn-latin.woff2', './fonts/paladins-latin.woff2', './fonts/archivo-600.woff2'
];
const NAVIGATION_TIMEOUT_MS = 4000;

/** @param {Promise<any>} promise @param {number} ms */
function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('K18OS_NETWORK_TIMEOUT')), ms);
    promise.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
}

/** @param {Request} req */
async function cacheFirst(req) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(req);
  const network = fetch(req).then(response => {
    if (response && response.ok) cache.put(req, response.clone());
    return response;
  }).catch(() => cached || Response.error());
  // Stale-while-revalidate: return the cached copy instantly and refresh it in the background.
  return cached || network;
}

/** @param {Request} req */
async function networkFirstNavigation(req) {
  const cache = await caches.open(CACHE_NAME);
  const shell = (await cache.match('./index.html')) || (await cache.match('./'));
  try {
    const response = await withTimeout(fetch(req), NAVIGATION_TIMEOUT_MS);
    if (response && response.ok) {
      const copy = response.clone();
      cache.put('./index.html', copy);
    }
    return response;
  } catch {
    return shell || Response.error();
  }
}

sw.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
});
sw.addEventListener('message', event => {
  if (event.data?.type === 'K18OS_SKIP_WAITING') sw.skipWaiting();
});
sw.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => sw.clients.claim()));
});
sw.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(req));
    return;
  }
  event.respondWith(cacheFirst(req));
});
sw.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(sw.clients.matchAll({type:'window',includeUncontrolled:true}).then(list => {
    for (const client of list) if ('focus' in client) return client.focus();
    return sw.clients.openWindow('./index.html');
  }));
});
