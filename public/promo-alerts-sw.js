self.addEventListener("push", (event) => {
  const fallback = {
    data: {
      url: "/",
    },
    notification: {
      body: "Tem promo fitness nova esperando por voce.",
      icon: "/favicon/favicon.svg",
      tag: "promo-alert",
      title: "Promo nova no Promos Treino",
    },
  };

  const payload = event.data ? event.data.json() : fallback;
  const notification = payload.notification || fallback.notification;
  const data = {
    url: payload.fcmOptions?.link || payload.data?.url || fallback.data.url,
  };

  event.waitUntil(
    self.registration.showNotification(notification.title || fallback.notification.title, {
      body: notification.body || fallback.notification.body,
      data,
      icon: notification.icon || "/favicon/favicon.svg",
      image: notification.image,
      tag: notification.tag || payload.data?.promoId || "promo-alert",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const targetUrl = new URL(event.notification.data?.url || "/", self.location.origin).toString();

  event.waitUntil(
    self.clients.matchAll({ includeUncontrolled: true, type: "window" }).then((clients) => {
      const openClient = clients.find((client) => client.url === targetUrl);

      if (openClient) {
        return openClient.focus();
      }

      return self.clients.openWindow(targetUrl);
    }),
  );
});
