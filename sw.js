// Keep caches scoped to this installation, including when hosted in a subfolder.
const prefix = 'sonomorph:' + self.registration.scope + ':';
const version = prefix + 'v6';
const shell = [
  './assets/typography/StuDisplay.ttf','./assets/typography/RethinkSans-Regular.woff2','./assets/typography/RethinkSans-Bold.woff2',
  './','./index.html','./studio.css','./manifest.webmanifest','./assets/mark.svg','./assets/icon-192.png','./assets/icon-512.png',
  './src/app.js','./src/renderer.js','./src/geometry.js','./src/export.js','./src/offline-export.js','./src/webm.js','./src/audio.js','./src/analysis.js','./src/analysis-worker.js'];
const assets = new Set(shell.map(path => new URL(path,self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache => cache.addAll(shell)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(prefix) && key !== version).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = ''; url.hash = '';
  if (!assets.has(url.href)) return;
  event.respondWith(caches.open(version).then(async cache => (await cache.match(url.href)) || fetch(event.request)));
});
