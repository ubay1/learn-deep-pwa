import { BackgroundSyncPlugin } from "workbox-background-sync";
import { CacheableResponsePlugin } from "workbox-cacheable-response";
import { clientsClaim, setCacheNameDetails } from "workbox-core";
import { ExpirationPlugin } from "workbox-expiration";
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import {
  CacheFirst,
  NetworkFirst,
  NetworkOnly,
  StaleWhileRevalidate,
} from "workbox-strategies";

clientsClaim();
setCacheNameDetails({ prefix: "shell" });

// Agar tombol "Update Sekarang" (registerType: "prompt") tetap bekerja
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

// Daftar file hash hasil `vite build` disuntikkan otomatis ke `self.__WB_MANIFEST`
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Fallback navigasi SPA
registerRoute(new NavigationRoute(createHandlerBoundToURL("index.html")));

// 1. Gambar (.webp, .jpg, .jpeg) -> CacheFirst
registerRoute(
  ({ url }) => /\.(?:webp|jpg|jpeg)$/i.test(url.pathname),
  new CacheFirst({
    cacheName: "media-gambar-v1",
    plugins: [
      new ExpirationPlugin({
        maxAgeSeconds: 60 * 60 * 24 * 30,
        maxEntries: 60,
      }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
);

// 2. Audio (.mp3, .ogg, .wav) -> CacheFirst
registerRoute(
  ({ url }) => /\.(?:mp3|ogg|wav)$/i.test(url.pathname),
  new CacheFirst({
    cacheName: "media-audio-v1",
    plugins: [
      new ExpirationPlugin({
        maxEntries: 15,
        maxAgeSeconds: 60 * 60 * 24 * 30,
      }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
);

// 3. /users.json & jsonplaceholder -> StaleWhileRevalidate
registerRoute(
  ({ url }) =>
    url.pathname === "/users.json" ||
    url.origin === "https://jsonplaceholder.typicode.com",
  new StaleWhileRevalidate({
    cacheName: "api-v1",
    plugins: [
      new ExpirationPlugin({
        maxEntries: 50,
        maxAgeSeconds: 60 * 60 * 24,
      }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
);

// 4. dog.ceo -> NetworkFirst
registerRoute(
  ({ url }) => url.origin === "https://dog.ceo",
  new NetworkFirst({
    cacheName: "api-dog-v1",
    plugins: [
      new ExpirationPlugin({
        maxEntries: 50,
        maxAgeSeconds: 60 * 60 * 24,
      }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
);

// 4b. Background Sync: antrekan POST /notes saat offline, kirim otomatis saat online
const notesBgSync = new BackgroundSyncPlugin("notes-queue", {
  maxRetentionTime: 24 * 60, // simpan antrean maksimal 24 jam (dalam menit)
});

registerRoute(
  ({ url }) =>
    url.origin === "http://localhost:3001" && url.pathname === "/notes",
  new NetworkOnly({
    plugins: [notesBgSync],
  }),
  "POST",
);

self.addEventListener("sync", (event) => {
  console.log("[SW] SYNC terpanggil dengan tag:", event.tag);
});

// 4c. Periodic Background Sync: perbarui cache /users.json secara berkala di belakang layar
self.addEventListener("periodicsync", (event) => {
  console.log("[SW] PERIODIC SYNC terpanggil dengan tag:", event.tag);
  if (event.tag === "update-users" || event.tag === "test-tag-from-devtools") {
    event.waitUntil(
      (async () => {
        const res = await fetch("/users.json");
        if (res.ok) {
          const cache = await caches.open("api-v1");
          await cache.put("/users.json", res);
          console.log("[SW] Cache /users.json diperbarui oleh Periodic Sync!");
        }
      })(),
    );
  }
});

// 5. Event PUSH (bisa dites dari Elysia backend maupun tombol "Push" di Chrome DevTools)
self.addEventListener("push", (event) => {
  let title = "Notifikasi PWA";
  let body = "Ada pesan baru!";
  let url = "/";

  if (event.data) {
    try {
      const json = event.data.json();
      title = json.title ?? title;
      body = json.body ?? json.a ?? JSON.stringify(json);
      url = json.url ?? url;
    } catch {
      body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      data: { url },
    }),
  );
});

// 6. Saat notifikasi diklik -> arahkan ke URL tujuan (kompatibel lintas browser)
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl = event.notification.data?.url || "/";
  const fullUrl = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    (async () => {
      // Jalankan update check di belakang layar agar tidak memblokir user-gesture klik notif
      self.registration.update().catch(() => {});

      const clientList = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      // Jika sudah ada tab di URL tujuan, langsung fokuskan
      for (const client of clientList) {
        if (client.url === fullUrl && "focus" in client) {
          return client.focus();
        }
      }

      // Jika ada tab aplikasi yang terbuka, coba navigate ke fullUrl;
      // jika browser tidak mendukung / gagal (Safari/Firefox), fallback ke openWindow
      for (const client of clientList) {
        if ("navigate" in client) {
          try {
            const navigated = await client.navigate(fullUrl);
            if (navigated && "focus" in navigated) {
              return navigated.focus();
            }
          } catch {
            // Lanjut ke openWindow di bawah
          }
        }
      }

      return self.clients.openWindow(fullUrl);
    })(),
  );
});
