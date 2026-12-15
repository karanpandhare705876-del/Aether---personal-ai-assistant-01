// AERIS & AETHER Browser Notification Service Worker
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "AERIS Check-In",
    body: "You have a new check-in from AERIS.",
    tag: "aeris-proactive",
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = {
        title: String(parsed.title || payload.title),
        body: String(parsed.message || parsed.body || payload.body),
        tag: String(parsed.id || payload.tag),
      };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/assets/aether-logo.svg",
      badge: "/assets/aether-logo.svg",
      tag: payload.tag,
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow("/");
      }
      return undefined;
    })
  );
});
