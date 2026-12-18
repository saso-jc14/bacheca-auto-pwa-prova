/*
 * BACHECA AUTO PROVA - Service Worker PWA + Firebase Cloud Messaging
 * Repository: saso-jc14/bacheca-auto-pwa-prova
 * Scope: /bacheca-auto-pwa-prova/
 *
 * Questo worker è separato da quello della PWA originale:
 * usa una cache autonoma e gestisce notifiche/azioni per Bacheca Auto PROVA.
 */
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js");

const CACHE_NAME = "bacheca-auto-prova-pwa-v1";
const FILES = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAnqu4zI6tUaqB7WxMPgNJ--SXKmOJfWYA",
  authDomain: "bacheca-auto-prova.firebaseapp.com",
  projectId: "bacheca-auto-prova",
  storageBucket: "bacheca-auto-prova.firebasestorage.app",
  messagingSenderId: "418057047264",
  appId: "1:418057047264:web:1c1e9ff856571c2f1d9485"
};

if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
const messaging = firebase.messaging();

function testoValido(valore, predefinito) {
  return typeof valore === "string" && valore.trim() ? valore.trim() : predefinito;
}

function urlDestinazione(data) {
  const base = self.registration.scope;
  const richiesta = data && (data.url || data.link);
  if (!richiesta) return base;

  try {
    const url = new URL(richiesta, base);
    // Le notifiche di questa PWA possono aprire soltanto pagine dello stesso host.
    return url.origin === self.location.origin ? url.href : base;
  } catch (e) {
    return base;
  }
}

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(FILES))
  );
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys
        // Elimina esclusivamente vecchie cache appartenenti alla PWA PROVA.
        // Non toccare mai le cache della PWA di produzione né cache generiche.
        .filter(key => key !== CACHE_NAME && key.startsWith("bacheca-auto-prova-pwa-"))
        .map(key => caches.delete(key))
    ))
  );
  self.clients.claim();
});

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin && event.request.method === "GET") {
    event.respondWith(
      caches.match(event.request).then(cached => cached || fetch(event.request))
    );
  }
});

messaging.onBackgroundMessage(function(payload) {
  const data = payload && payload.data ? payload.data : {};
  const notification = payload && payload.notification ? payload.notification : {};

  const title = testoValido(notification.title || data.title, "Bacheca Auto PROVA");
  const body = testoValido(
    notification.body || data.body || data.message,
    "Hai una nuova notifica."
  );

  const options = {
    body: body,
    icon: "./icons/icon-192.png",
    badge: "./icons/icon-192.png",
    data: { ...data, url: urlDestinazione(data) },
    tag: testoValido(data.tag, "bacheca-auto-prova-notifica"),
    renotify: false,
    silent: data.sound === "none"
  };

  if (data.sound === "vibrate") options.vibrate = [200, 100, 200];

  if (data.actionsEnabled === "true" && data.movementId && data.actionKey &&
      (data.notificationType === "departure" || data.notificationType === "return")) {
    options.actions = [
      { action: "CONFERMA", title: "Conferma" },
      { action: "RINVIA", title: "Rinvia 10 minuti" }
    ];
  }

  return self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", function(event) {
  event.notification.close();

  const data = event.notification.data || {};
  const target = new URL(urlDestinazione(data));

  const requestedAction = String(event.action || "").toUpperCase();
  const validAction = requestedAction === "CONFERMA" || requestedAction === "RINVIA";
  const validType = data.notificationType === "departure" || data.notificationType === "return";
  // Trasmette un'azione soltanto quando il click proviene da un pulsante
  // operativo e tutti i dati di identificazione/autorizzazione sono presenti.
  // Il semplice tocco sul corpo della notifica apre la Bacheca senza eseguire azioni.
  if (validAction && data.movementId && data.actionKey && validType) {
    target.searchParams.set("baAction", requestedAction);
    target.searchParams.set("baMovementId", String(data.movementId));
    target.searchParams.set("baActionKey", String(data.actionKey));
    target.searchParams.set("baNotificationType", String(data.notificationType));
  }

  const destination = target.href;

  event.waitUntil((async function() {
    const windows = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true
    });

    for (const client of windows) {
      let clientUrl;
      try {
        clientUrl = new URL(client.url);
      } catch (e) {
        continue;
      }

      // Riutilizza soltanto una finestra appartenente alla nuova PWA.
      if (
        clientUrl.origin === self.location.origin &&
        clientUrl.pathname.startsWith(new URL(self.registration.scope).pathname) &&
        "focus" in client
      ) {
        if (client.url !== destination && "navigate" in client) {
          await client.navigate(destination);
        }
        return client.focus();
      }
    }

    return self.clients.openWindow(destination);
  })());
});
