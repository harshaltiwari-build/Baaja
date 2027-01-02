// Keeps a complete copy of the app on the device and opens it from there, so it never waits on a blank screen for a
// server that is asleep or out of reach. Music and search always need the network.
const VERSION = '__VERSION__'; // the server fills this in from the files themselves, so every change is a new version
const CACHE = `baaja-${VERSION}`;
const SHELL = ['/', '/app.css', '/phone.css', '/wave.svg', '/moods.svg', '/manifest.webmanifest', '/icons/icon-192.png',
  ...['account', 'antakshari', 'app', 'boot', 'cards', 'google', 'install', 'kit', 'library', 'listen', 'lyrics', 'merge', 'mine', 'mini', 'nav', 'nowplaying', 'pages', 'phoneicons', 'player', 'playlists', 'proto', 'releases', 'romanize', 'send', 'settings', 'share', 'shazam', 'shortcuts', 'similar', 'store', 'sync', 'takeout', 'timers', 'together', 'ui', 'variety', 'versions'].map((name) => `/${name}.js`)];

// A host that is starting up answers with a page of its own, and an update can be half way: only this version's files count.
const save = async () => {
  const files = await Promise.all(SHELL.map(async (path) => [path, await fetch(path, { cache: 'reload' })]));
  if (!files.every(([, response]) => response.ok && response.headers.get('X-Baaja') === VERSION)) throw new Error('This version is not ready yet');
  const cache = await caches.open(CACHE);
  await Promise.all(files.map(([path, response]) => cache.put(path, response)));
};

self.addEventListener('install', (e) => e.waitUntil(save()));

// The page asks for the new version once it has loaded completely, so one page never mixes two versions.
self.addEventListener('message', (e) => { if (e.data === 'use') self.skipWaiting(); });

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || /^\/(api|auth)\//.test(url.pathname)) return;
  const key = e.request.mode === 'navigate' ? '/' : url.pathname;
  e.respondWith(caches.open(CACHE).then((cache) => cache.match(key)).then((saved) => saved ?? fetch(e.request)));
});
