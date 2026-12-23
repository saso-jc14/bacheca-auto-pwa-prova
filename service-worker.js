/*
 * BACHECA AUTO PROVA - Service Worker PWA + Firebase Cloud Messaging
 * Repository: saso-jc14/bacheca-auto-pwa-prova
 * Scope: /bacheca-auto-pwa-prova/
 *
 * v3: aggiornamento cache e strategia network-first per le pagine HTML.
 * Le richieste POST verso Apps Script non vengono intercettate da questo worker.
 */
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js");

const CACHE_NAME = "bacheca-auto-prova-pwa-v3";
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
    return url.origin === self.location.origin ? url.href : base;
  } catch (e) {
    return base;
  }
}

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(key =>
          key !== CACHE_NAME &&
          key.startsWith("bacheca-auto-prova-pwa-")
        )
        .map(key => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

/*
 * Navigazioni HTML: network-first, così index.html viene aggiornato da GitHub.
 * Se il dispositivo è offline, viene usata la copia in cache.
 * Asset statici: cache-first con aggiornamento in background.
 * Le richieste POST (incluso il deposito del Token su Apps Script) non vengono
 * gestite qui: il worker intercetta soltanto richieste GET dello stesso host.
 */
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isNavigation =
    request.mode === "navigate" ||
    url.pathname.endsWith("/index.html") ||
    url.pathname.endsWith("/");

  if (isNavigation) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request, { cache: "no-store" });
        if (response && response.ok) {
          // Memorizza la pagina solo sotto l'URL pulito: non conserva query
          // con returnUrl, baPushTicket o altri parametri temporanei.
          const cleanIndexUrl = new URL("./index.html", self.registration.scope).href;
          await cache.put(cleanIndexUrl, response.clone());
        }
        return response;
      } catch (error) {
        const cleanIndexUrl = new URL("./index.html", self.registration.scope).href;
        const cleanRootUrl = new URL("./", self.registration.scope).href;
        const cached = await cache.match(cleanIndexUrl) ||
          await cache.match(cleanRootUrl);
        if (cached) return cached;
        throw error;
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) {
      event.waitUntil(fetch(request).then(response => {
        if (response && response.ok) return cache.put(request, response.clone());
      }).catch(() => {}));
      return cached;
    }
    const response = await fetch(request);
    if (response && response.ok) await cache.put(request, response.clone());
    return response;
  })());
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

  if (
    data.actionsEnabled === "true" &&
    data.movementId &&
    data.actionKey &&
    (data.notificationType === "departure" || data.notificationType === "return")
  ) {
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
  if (data.movementId && data.actionKey) {
    target.searchParams.set("baAction", event.action || "APRI");
    target.searchParams.set("baMovementId", String(data.movementId));
    target.searchParams.set("baActionKey", String(data.actionKey));
    if (data.notificationType) {
      target.searchParams.set("baNotificationType", String(data.notificationType));
    }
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
