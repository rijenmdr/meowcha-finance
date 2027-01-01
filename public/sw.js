// Only static, non-private files are cached. Pages, server-action calls and
// data are never stored, because they hold the business's finances.
const VERSION = "v3";
const STATIC_CACHE = `meowcha-static-${VERSION}`;
const OFFLINE_URL = "/offline.html";
const NOTIFICATION_ICON = "/icons/icon-192.png";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.addAll([OFFLINE_URL, NOTIFICATION_ICON])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== STATIC_CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let payload;
  try {
    payload = event.data.json();
  } catch {
    return;
  }
  const title = typeof payload.title === "string" ? payload.title : "Meowcha Finance";
  const options = {
    body: typeof payload.body === "string" ? payload.body : "",
    icon: NOTIFICATION_ICON,
    badge: NOTIFICATION_ICON,
    tag: typeof payload.tag === "string" ? payload.tag : undefined,
    data: {
      link: typeof payload.link === "string" ? payload.link : "/notifications",
      notificationId: typeof payload.id === "string" ? payload.id : null,
    },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

function notificationUrl(data) {
  const url = new URL(typeof data.link === "string" ? data.link : "/notifications", self.location.origin);
  if (typeof data.notificationId === "string" && data.notificationId) {
    url.searchParams.set("notification", data.notificationId);
  }
  return url.href;
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = notificationUrl(event.notification.data || {});
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const client = windows.find((candidate) => {
        try {
          return new URL(candidate.url).origin === self.location.origin;
        } catch {
          return false;
        }
      });
      if (client) {
        const focused = (await client.focus()) || client;
        if ("navigate" in focused) {
          try {
            await focused.navigate(url);
            return;
          } catch {
            // Fall through to opening a new window.
          }
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // A page load with no network gets the offline screen instead of the browser's error.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  // Hashed build assets never change, so cache-first is safe.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});
