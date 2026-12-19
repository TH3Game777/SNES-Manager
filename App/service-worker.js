const CACHE_NAME = 'snesmanager-shell-v48-2-0-pre-2';
const SHELL = ['/', '/index.html', '/styles.css', '/console-art.js', '/app.js', '/studio.css', '/studio.js', '/coleccion.js', '/vitrina.js', '/vitrina.css', '/impresion.js', '/descubrir.js', '/ficha.js', '/jugando.js', '/repetidos.js', '/trofeos.js','/manifest.webmanifest', '/icons/playroom-192.png', '/icons/playroom-512.png', '/icons/apple-touch-icon.png', '/console-art/famicon.png', '/console-art/NES.png', '/console-art/SNES.png', '/console-art/N64.png', '/console-art/ps1.png', '/console-art/PS2-Fat.png', '/console-art/GameCube.png', '/console-art/Xbox.png', '/console-art/NintendoWii.png', '/console-art/Xbox360.png', '/console-art/PS3%20superslim.png', '/console-art/NintendoWiiU.png', '/console-art/PS4Dorada.png', '/console-art/Gameboy%20Advance.png', '/console-art/PS%20VIta.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => (key.startsWith('playroom-shell-') || key.startsWith('snesmanager-shell-')) && key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(response => { const copy=response.clone(); caches.open(CACHE_NAME).then(cache=>cache.put('/index.html',copy)); return response; }).catch(() => caches.match('/index.html')));
    return;
  }
  if (SHELL.includes(url.pathname)) event.respondWith(fetch(request).then(response => { const copy=response.clone(); caches.open(CACHE_NAME).then(cache=>cache.put(url.pathname,copy)); return response; }).catch(() => caches.match(url.pathname)));
});
