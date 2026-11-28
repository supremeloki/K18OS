'use strict';
const CACHE_NAME = 'k18os-v6-0-0-release-3';
const APP_SHELL = [
  './', './index.html', './styles.css', './design-system.css', './orb-loader.js', './time-engine.js', './core.js', './execution-engine.js', './project-engine.js', './data-layer.js', './life-domain-engine.js', './charts.js', './app.js', './notifications.js', './settings.js',
  './manifest.webmanifest', './icon.svg', './icon-192.webp', './icon-512.webp'
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
});
self.addEventListener('message', event => {
  if (event.data?.type === 'K18OS_SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (new URL(req.url).pathname.startsWith('/api/')) return;
  event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res && res.ok) { const copy=res.clone(); caches.open(CACHE_NAME).then(cache=>cache.put(req,copy)); }
    return res;
  }).catch(() => req.mode === 'navigate' ? caches.match('./index.html') : Response.error())));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list => {
    for (const client of list) if ('focus' in client) return client.focus();
    return self.clients.openWindow('./index.html');
  }));
});
