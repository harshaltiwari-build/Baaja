// Keeps a copy of the app itself so it opens without internet. Music and search always need the network.
const CACHE = 'baaja-34';
const SHELL = ['/', '/app.css', '/phone.css', '/wave.svg', '/moods.svg', '/manifest.webmanifest', '/icons/icon-192.png',
  ...['account', 'antakshari', 'app', 'cards', 'google', 'install', 'kit', 'library', 'listen', 'lyrics', 'merge', 'mine', 'mini', 'nav', 'nowplaying', 'pages', 'phoneicons', 'player', 'playlists', 'proto', 'romanize', 'settings', 'share', 'shazam', 'shortcuts', 'similar', 'store', 'sync', 'takeout', 'timers', 'together', 'ui', 'versions'].map((name) => `/${name}.js`)];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || /^\/(api|auth)\//.test(url.pathname)) return;
  const key = e.request.mode === 'navigate' ? '/' : e.request;
  // Network first, so an update shows on the next open instead of an old copy.
  e.respondWith(
    fetch(e.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy)));
        }
        return response;
      })
      .catch(async () => (await caches.match(key)) ?? Response.error()),
  );
});
