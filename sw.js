// 市場の情報アプリ：通知の受け取りと、画面の部品の保存（電波が弱いときのため）
const CACHE = 'kmi-shell-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];
const OWNER = 'GenseiTachibana';
const REPO = 'kamon-market-info';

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

// ---- 鍵の読み出し（アプリ画面が保存したもの） ----
function idbGet(key) {
  return new Promise((resolve) => {
    const open = indexedDB.open('kmi', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => resolve(null);
    open.onsuccess = () => {
      try {
        const tx = open.result.transaction('kv', 'readonly');
        const req = tx.objectStore('kv').get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (_) { resolve(null); }
    };
  });
}

function encPath(p) { return p.split('/').map(encodeURIComponent).join('/'); }

// 「毎朝の記録」のいちばん新しい行から、通知の文面を作る
async function buildMessage() {
  const fallback = { body: '今朝の市場の情報が届きました', count: 0 };
  const token = await idbGet('token');
  if (!token) return fallback;
  const headers = { Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28' };
  const tree = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/git/trees/main`, {
    headers: { ...headers, Accept: 'application/vnd.github+json' }, cache: 'no-store'
  }).then((r) => r.json());
  const logs = (tree.tree || []).map((t) => t.path).filter((p) => /_毎朝の記録\.md$/.test(p)).sort();
  if (!logs.length) return fallback;
  const text = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/contents/${encPath(logs[logs.length - 1])}`, {
    headers: { ...headers, Accept: 'application/vnd.github.raw+json' }, cache: 'no-store'
  }).then((r) => r.text());
  const line = text.split('\n').find((l) => /^- \d{4}-\d{2}-\d{2}/.test(l));
  if (!line) return fallback;
  if (line.includes('特筆なし')) return { body: '今日は特筆なし', count: 0 };
  const names = [...line.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1].replace(/^\d{4}-\d{2}-\d{2}_/, ''));
  if (!names.length) return fallback;
  return { body: names.join('／'), count: names.length };
}

self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let msg = { body: '今朝の市場の情報が届きました', count: 0 };
    try { msg = await buildMessage(); } catch (_) {}
    try { if (msg.count && self.navigator.setAppBadge) await self.navigator.setAppBadge(msg.count); } catch (_) {}
    await self.registration.showNotification('今朝の市場の情報', {
      body: msg.body,
      icon: 'icon-192.png',
      tag: 'kmi-morning',
      data: { url: './' }
    });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if ('focus' in c) { c.navigate && c.navigate('./'); return c.focus(); } }
    return self.clients.openWindow('./');
  })());
});
