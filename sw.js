// Service worker: deixa o jogo instalável como app e abre mais rápido.
// Sempre tenta a rede primeiro (para receber atualizações) e usa a cópia guardada só sem internet.
var CACHE = 'fronteira-rubra-v4';
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  var mine = u.origin === location.origin, cdn = u.hostname === 'cdn.jsdelivr.net' || u.hostname === 'unpkg.com' || (u.hostname === 'www.gstatic.com' && u.pathname.indexOf('/firebasejs/') === 0);
  if (!mine && !cdn) return; // contas, banco de dados e salas online passam direto
  e.respondWith(fetch(r).then(function (res) {
    if (res && (res.ok || res.type === 'opaque')) { var cp = res.clone(); caches.open(CACHE).then(function (c) { c.put(r, cp); }); }
    return res;
  }).catch(function () { return caches.match(r).then(function (m) { return m || caches.match('./'); }); }));
});
