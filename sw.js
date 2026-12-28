const CACHE_NAME = 'palcolab-static-v11';
const CDN_CACHE_NAME = 'palcolab-cdn-v2';
const STATIC_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './firebase-client.js',
  './firebase-applet-config.json',
  './data/acervo.json',
  './app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

function ehRecursoCdnCacheavel(url) {
  if (url.origin === 'https://www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    return true;
  }
  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    return true;
  }
  return false;
}

self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      return cache.addAll(STATIC_ASSETS);
    }).then(function() {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys
          .filter(function(key) { return key !== CACHE_NAME && key !== CDN_CACHE_NAME; })
          .map(function(key) { return caches.delete(key); })
      );
    }).then(function() {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function(event) {
  const req = event.request;

  // Nunca intercepta nem faz cache de requisições POST (ou qualquer método diferente de GET)
  if (req.method !== 'GET') {
    return;
  }

  const url = new URL(req.url);

  // Cache-first com revalidação para SDK Firebase e fontes (garante boot offline)
  if (ehRecursoCdnCacheavel(url)) {
    event.respondWith(
      caches.open(CDN_CACHE_NAME).then(function(cache) {
        return cache.match(req).then(function(cached) {
          const networkFetch = fetch(req).then(function(networkResponse) {
            if (networkResponse && (networkResponse.status === 200 || networkResponse.type === 'opaque')) {
              cache.put(req, networkResponse.clone());
            }
            return networkResponse;
          }).catch(function() {
            return cached;
          });
          return cached || networkFetch;
        });
      })
    );
    return;
  }

  // Faz cache apenas de arquivos estáticos da mesma origem e nunca de /api/
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then(function(networkResponse) {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then(function(cache) {
            cache.put(req, clone);
          });
        }
        return networkResponse;
      })
      .catch(function() {
        return caches.match(req).then(function(cached) {
          return cached || caches.match('./index.html');
        });
      })
  );
});
