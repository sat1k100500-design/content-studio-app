// Minimal push-only service worker: no fetch handler, no caching.
// iOS revokes push permission if a push event completes without showNotification().

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    if (event.data) data = event.data.json();
  } catch {
    try {
      const txt = event.data && event.data.text();
      if (txt) data = { body: txt };
    } catch { /* malformed payload — fall back to generic text */ }
  }
  const n = Number.isInteger(data?.n) && data.n > 0 ? data.n : null;
  const title = typeof data?.title === 'string' && data.title.trim() ? data.title.trim() : 'Студия контента';
  const body = typeof data?.body === 'string' && data.body.trim() ? data.body.trim() : 'Есть обновление по задаче';

  const tasks = [
    self.registration.showNotification(title, {
      body,
      icon: './icon-180.png',
      badge: './icon-180.png',
      tag: n ? `task-${n}` : 'studio',
      renotify: true,
      data: { n },
    }),
  ];
  if (self.navigator && typeof self.navigator.setAppBadge === 'function') {
    tasks.push(self.navigator.setAppBadge(1).catch(() => {}));
  }
  event.waitUntil(Promise.all(tasks));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const n = event.notification.data && event.notification.data.n;
  const hash = n ? `#/t/${n}` : '#/';
  const targetUrl = new URL(`./${hash}`, self.registration.scope).href;

  event.waitUntil((async () => {
    if (self.navigator && typeof self.navigator.clearAppBadge === 'function') {
      try { await self.navigator.clearAppBadge(); } catch { /* ignore */ }
    }
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of list) {
      if (client.url.startsWith(self.registration.scope)) {
        if ('focus' in client) await client.focus();
        try {
          if ('navigate' in client) await client.navigate(targetUrl);
        } catch { /* iOS Safari may ignore hash-only navigate; postMessage handles it */ }
        client.postMessage({ type: 'cs:nav', hash });
        return;
      }
    }
    await self.clients.openWindow(targetUrl);
  })());
});
