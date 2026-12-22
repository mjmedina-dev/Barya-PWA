/* Tapping a Barya reminder opens Barya where the reminder points (?open=…), reusing an open window when there is one. */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => w.url.startsWith(self.registration.scope));
      if (open) {
        open.postMessage({ type: 'barya-open', url });
        return open.focus();
      }
      return self.clients.openWindow(url);
    })
  );
});
