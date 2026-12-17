importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyAnqu4zI6tUaqB7WxMPgNJ--SXKmOJfWYA",
  authDomain: "bacheca-auto-prova.firebaseapp.com",
  projectId: "bacheca-auto-prova",
  storageBucket: "bacheca-auto-prova.firebasestorage.app",
  messagingSenderId: "418057047264",
  appId: "1:418057047264:web:1c1e9ff856571c2f1d9485"
});

const messaging = firebase.messaging();

const TEST_PAGE_URL =
  "https://saso-jc14.github.io/bacheca-auto-pwa-prova/test-fcm.html";

messaging.onBackgroundMessage(function(payload) {
  const data = payload.data || {};
  const notification = payload.notification || {};

  const title = notification.title || data.title || "Bacheca Auto";
  const body = notification.body || data.body || "Hai una nuova notifica.";

  const options = {
    body: body,
    icon: "https://saso-jc14.github.io/bacheca-auto-pwa-prova/icons/icon-192.png",
    badge: "https://saso-jc14.github.io/bacheca-auto-pwa-prova/icons/icon-192.png",
    data: {
      url: data.url || TEST_PAGE_URL
    }
  };

  return self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", function(event) {
  event.notification.close();

  const targetUrl =
    (event.notification.data && event.notification.data.url) || TEST_PAGE_URL;

  event.waitUntil((async function() {
    const windowClients = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true
    });

    for (const client of windowClients) {
      let clientUrl;
      try {
        clientUrl = new URL(client.url);
      } catch (e) {
        continue;
      }

      if (
        clientUrl.origin === new URL(targetUrl).origin &&
        clientUrl.pathname.endsWith("/test-fcm.html")
      ) {
        if (typeof client.navigate === "function") {
          await client.navigate(targetUrl);
        }
        return client.focus();
      }
    }

    return self.clients.openWindow(targetUrl);
  })());
});
