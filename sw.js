// 市場の情報アプリ：通知の受け取りと、画面の部品の保存（電波が弱いときのため）
const CACHE = 'kmi-shell-v2';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 画面の部品は「まずネット、だめなら保存分」
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html')))
  );
});

// 通知：文面は送り手（毎朝のクラウド）が暗号化して同封してくるので、受け取ったらすぐに出す
self.addEventListener('push', (e) => {
  let msg = null;
  try { if (e.data) msg = e.data.json(); } catch (_) {}
  if (!msg) msg = { title: '今朝の市場の情報', body: '今朝の市場の情報が届きました', count: 0 };
  const show = self.registration.showNotification(msg.title || '今朝の市場の情報', {
    body: msg.body || '',
    icon: 'icon-192.png',
    tag: 'kmi-morning',
    data: { url: './' }
  });
  let badge = Promise.resolve();
  try { if (msg.count && self.navigator.setAppBadge) badge = self.navigator.setAppBadge(msg.count).catch(() => {}); } catch (_) {}
  e.waitUntil(Promise.all([show, badge]));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if ('focus' in c) { c.navigate && c.navigate('./'); return c.focus(); } }
    return self.clients.openWindow('./');
  })());
});
