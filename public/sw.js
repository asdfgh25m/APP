self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  const payload = event.data;
  if (!payload || payload.type !== 'SHOW_RAIN_NOTIFICATION') {
    return;
  }

  const { title, body, tag, data } = payload.payload || {};
  if (!title) return;

  event.waitUntil(
    self.registration.showNotification(title, {
      body: body || '',
      icon: '/icon.svg',
      badge: '/icon.svg',
      tag: tag || 'rainpulse-sensor-threshold',
      renotify: true,
      requireInteraction: false,
      vibrate: [200, 100, 200],
      data: data || { page: 'alerts' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetPage = event.notification?.data?.page || 'alerts';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'NAVIGATE_PAGE', page: targetPage });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('/');
      }
      return undefined;
    })
  );
});
