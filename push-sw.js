/* Shared push handler, imported by every app's service worker. */
async function eid(endpoint) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(d)).slice(0, 12).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
}
self.addEventListener('push', function (e) {
  e.waitUntil((async function () {
    var items = [];
    try {
      var sub = await self.registration.pushManager.getSubscription();
      if (sub) items = (await (await fetch('/api/push/peek?e=' + await eid(sub.endpoint), { cache: 'no-store' })).json()).items || [];
    } catch (err) {}
    if (!items.length) items = [{ id: 'generic', title: 'Haroon Labs', body: 'You have a reminder.', url: self.registration.scope }];
    await Promise.all(items.map(function (it) {
      return self.registration.showNotification(it.title, { body: it.body, tag: it.id, icon: '/icons/lab-192.png', badge: '/icons/lab-192.png', data: { url: it.url || self.registration.scope } });
    }));
  })());
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = new URL((e.notification.data && e.notification.data.url) || self.registration.scope, self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) if (list[i].url.indexOf(self.registration.scope) === 0 && 'focus' in list[i]) return list[i].focus();
    return self.clients.openWindow(url);
  }));
});
