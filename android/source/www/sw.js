// Service worker: lets the app install on phones, work offline, and show alarm notifications.
const CACHE = 'studybuddy-v18';
const LIBS = 'studybuddy-libs-v1';   // Supabase, PDF and OCR readers from the CDN, kept for offline use
const FILES = ['./', './index.html', './admin.html', './alarm.html', './styles.css', './app.js', './admin.js', './data.js', './ui.js', './alarm.js', './config.js',
  './schools.js', './importer.js', './brain.js', './drafts.js', './tutorial.js', './updates.js', './extras.js',
  './v2-store.js', './v2-planner.js', './v2-learn.js', './v2-world.js', './icon.svg', './icon-192.png', './icon-512.png', './manifest.json'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).catch(() => { }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== LIBS).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Network first (so updates show up), cache only as an offline backup.
// Only good, normal responses are saved — never login pages, errors or redirects —
// otherwise a "please log in" page could get stuck in the cache and loop.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // libraries from the CDN: versioned files that never change → cache first, so they load offline
  if (e.request.method === 'GET' && (url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'unpkg.com') && !url.search) {
    e.respondWith(caches.open(LIBS).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => {
      if (r.ok && r.status === 200) c.put(e.request, r.clone());
      return r;
    }))));
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/.netlify/')) return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok && r.status === 200 && r.type === 'basic' && !r.redirected) {
        const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy));
      }
      return r;
    }).catch(() => caches.match(e.request).then(m => m || caches.match('./index.html')))
  );
});

// Tapping the alarm notification opens the app
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => {
    const open = list.find(c => 'focus' in c);
    return open ? open.focus() : self.clients.openWindow('./index.html#home');
  }));
});
