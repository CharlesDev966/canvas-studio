// Retires the old offline service worker on browsers that still have it. It handles no requests.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('cloudie-')).map((k) => caches.delete(k))))
    .then(() => self.registration.unregister())
))
