/* Halib Compta : garde l'application sur le téléphone pour qu'elle s'ouvre sans internet. */
var V = 'hc-v69';
var FILES = ['./', 'index.html', 'chargement.html', 'logo-raouaa.png', 'offline.js', 'shell.js', 'shell.css', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'usine/', 'usine/manifest.webmanifest', 'usine/icon-192.png', 'usine/icon-512.png',
  'bureau/', 'bureau/manifest.webmanifest', 'bureau/icon-192.png', 'bureau/icon-512.png',
  'recap/', 'recap/manifest.webmanifest', 'recap/icon-192.png', 'recap/icon-512.png',
  'manque/', 'manque/manifest.webmanifest', 'manque/icon-192.png', 'manque/icon-512.png',
  'recherche/', 'recherche/manifest.webmanifest', 'recherche/icon-192.png',
  'labo/', 'labo/manifest.webmanifest', 'labo/icon-192.png', 'labo/icon-512.png',
  'tresorerie/', 'tresorerie/manifest.webmanifest', 'tresorerie/icon-192.png', 'tresorerie/icon-512.png'];
function key(url) { var u = new URL(url); u.search = ''; u.hash = ''; if (u.pathname.slice(-1) === '/') u.pathname += 'index.html'; return u.href; }
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) {
    return Promise.all(FILES.map(function (f) {
      return fetch(new Request(f, { cache: 'reload' })).then(function (r) { if (r.ok) return c.put(key(new URL(f, self.location).href), r); });
    }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== V; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Ouvre tout de suite la copie du téléphone, et met à jour la copie en arrière-plan quand internet est là
// (la nouvelle version s'affiche à l'ouverture suivante).
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  var k = key(req.url);
  e.respondWith(caches.open(V).then(function (c) {
    return c.match(k).then(function (hit) {
      var net = fetch(req.url, { cache: 'no-cache' }).then(function (r) { if (r && r.ok) c.put(k, r.clone()); return r; }).catch(function () { return hit; });
      if (hit) { e.waitUntil(net); return hit; }
      return net;
    });
  }));
});
