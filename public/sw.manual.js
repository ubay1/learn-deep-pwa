// Nama-nama "laci" cache yang dipisah berdasarkan fungsinya:
const SHELL_CACHE = "dongeng-shell-v1"; // untuk kerangka utama aplikasi
const MEDIA_CACHE = "dongeng-media-v1"; // untuk file media (gambar, audio)
const API_CACHE = "dongeng-api-v1"; // disiapkan untuk cache API (saat ini belum dipakai di fetch, tapi sudah didaftarkan sebagai cache yang valid).
// Akhiran -v1 berguna untuk versioning; jika nanti ada perubahan besar, tinggal ubah jadi -v2 agar cache lama otomatis terhapus saat activate.

// Batas maksimal jumlah file media yang boleh disimpan di MEDIA_CACHE (maksimal 60 item) agar penyimpanan browser pengguna tidak penuh.
const MAX_MEDIA_ENTRIES = 60;

// Daftar file inti yang wajib langsung diunduh dan disimpan di awal saat Service Worker pertama kali dipasang.
const PRECACHE_ASSETS = ["/", "/index.html", "/manifest.json"];

// Berjalan satu kali saat Service Worker baru pertama kali didaftarkan atau saat ada pembaruan kode di sw.js
self.addEventListener("install", (event) => {
  console.log("[SW] 1. INSTALL berjalan");
  // Memberi tahu browser agar menunggu proses di dalamnya selesai sebelum menganggap fase install beres.
  event.waitUntil(
    // Membuka laci dongeng-shell-v1, lalu mengunduh semua file di PRECACHE_ASSETS dan menyimpannya ke cache. Jika satu saja gagal diunduh, proses install akan gagal.
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE_ASSETS)),
  );

  // Dinonaktifkan sementara agar SW baru masuk status `waiting` dulu
  // sampai user klik tombol Update di UI (lewat event `message` SKIP_WAITING).
  // self.skipWaiting();
});

// Berjalan setelah install berhasil dan Service Worker resmi mengambil alih:
self.addEventListener("activate", (event) => {
  console.log("[SW] 2. ACTIVATE berjalan");
  // Membuat daftar (Set) berisi nama-nama cache yang masih resmi dipakai.
  const validCaches = new Set([SHELL_CACHE, MEDIA_CACHE, API_CACHE]);
  event.waitUntil(
    // prettier-ignore
    // Mengambil semua nama cache yang saat ini tersimpan di browser.
    caches.keys().then((keys) =>
        Promise.all(
          // Menyaring nama cache yang tidak ada di validCaches (misalnya sisa versi lama seperti dongeng-shell-v0), lalu menghapusnya satu per satu dengan Promise.all.
          keys.filter((key) => !validCaches.has(key)).map((oldKey) => caches.delete(oldKey))
        ),
      )
      // Membuat Service Worker yang baru aktif ini langsung mengontrol semua tab halaman yang sedang terbuka saat itu juga (tanpa harus refresh halaman dulu).
      .then(() => self.clients.claim()),
  );
});

// Penjaga Lalu Lintas Request
// jalan setelah activate
// Setiap kali aplikasi melakukan request (buka halaman, load JS/CSS, ambil gambar/audio), event ini akan mencegatnya:
self.addEventListener("fetch", (event) => {
  console.log("[SW] 3. FETCH:", event.request.url);

  const { request } = event;
  // Hanya proses request GET. Request seperti POST, PUT, DELETE dilewatkan saja (tidak di-cache).
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Abaikan request ke domain luar (hanya tangani request ke domain sendiri).
  if (url.origin !== self.location.origin) return;

  // 1. Ketika pengguna membuka atau me-refresh URL halaman, gunakan networkFirst dengan SHELL_CACHE.
  // request permintaan halaman HTML
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, SHELL_CACHE));
    return;
  }

  // 2. Jika path berawalan /assets/ atau berekstensi .js, .css, .woff, .woff2, .svg, .png, .ico, gunakan cacheFirst di SHELL_CACHE.
  if (
    url.pathname.startsWith("/assets/") ||
    /\.(js|css|woff2?|svg|png|ico)$/i.test(url.pathname)
  ) {
    event.respondWith(cacheFirst(request, SHELL_CACHE));
    return;
  }

  // 3. Jika file berekstensi .webp, .mp3, .ogg, .wav, gunakan cacheFirst di MEDIA_CACHE dengan batas MAX_MEDIA_ENTRIES (60 file).
  if (/\.(webp|mp3|ogg|wav)$/i.test(url.pathname)) {
    event.respondWith(cacheFirst(request, MEDIA_CACHE, MAX_MEDIA_ENTRIES));
  }
});

// Mendengarkan pesan yang dikirim dari kode aplikasi web (misalnya via navigator.serviceWorker.controller.postMessage(...)).
self.addEventListener("message", (event) => {
  console.log("[SW] 4. MESSAGE", event.data);
  // Jika menerima pesan { type: "SKIP_WAITING" }, Service Worker akan memanggil self.skipWaiting() untuk langsung aktif. (Cocok dipakai jika nanti ada tombol "Update tersedia, klik untuk muat ulang" di UI).
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

// Strategi Cache First (Cari di cache dulu)
// Fungsi pembantu (helper) untuk aset yang jarang berubah (JS, CSS, gambar, audio):
async function cacheFirst(request, cacheName, maxEntries = null) {
  // Buka cache dan cek apakah request sudah pernah disimpan. Jika ada (cached), langsung kembalikan dari cache tanpa perlu internet.
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  // Jika belum ada di cache, barulah ambil dari jaringan (internet/server).
  const response = await fetch(request);

  // Mengecek apakah respons layak disimpan:
  /*
   * response.ok: status HTTP sukses (200–299), sehingga error seperti 404 atau 500 tidak ikut tersimpan di cache.
   * response.status !== 206: menolak status 206 Partial Content (biasanya dari streaming audio/video terpotong), karena Cache API tidak mendukung penyimpanan respons parsial.
   * response.type === "opaque": mengizinkan respons opaque (respons dari domain lain/CORS yang tidak bisa dibaca statusnya, meskipun di event fetch bawah saat ini domain lain masih di-skip).
   */
  const isCacheable =
    (response.ok && response.status !== 206) || response.type === "opaque";

  // Jika valid, simpan salinannya ke cache (response.clone() wajib dipakai karena objek Response hanya bisa dibaca satu kali—satu untuk disimpan ke cache, satu lagi untuk dikembalikan ke browser). Jika maxEntries diisi, panggil trimCache untuk menjaga jumlah item.
  if (isCacheable) {
    await cache.put(request, response.clone());
    if (maxEntries) {
      await trimCache(cacheName, maxEntries);
    }
  }

  return response;
}

// Strategi Network First (Ambil dari internet dulu)
// Cocok untuk halaman HTML agar pengguna selalu mendapat versi terbaru saat online:
async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  // Coba ambil dari internet terlebih dahulu. Jika berhasil dan response.ok, perbarui salinannya di cache (cache.put), lalu kembalikan responsnya.
  try {
    const response = await fetch(request);
    if (response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    /*
      Jika internet mati / gagal fetch:
      - Cari request yang cocok di cache (cached).
      - Jika tidak ketemu (misalnya pengguna membuka rute SPA seperti /cerita/1 yang belum pernah di-cache secara spesifik), fallback ke "/index.html" atau "/" agar aplikasi React/SPA tetap bisa terbuka.
    */
    const cached = await cache.match(request);
    // Fallback ke '/' atau '/index.html' untuk SPA route (misal /cerita/1)
    return (
      cached || (await cache.match("/index.html")) || (await cache.match("/"))
    );
  }
}

// Membatasi Ukuran Cache
async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  // Mengambil daftar semua item yang ada di MEDIA_CACHE sesuai urutan
  const keys = await cache.keys();

  // Selama jumlah item masih lebih dari batas (60), ambil item paling lama/pertama masuk dengan keys.shift(), lalu hapus dari cache menggunakan cache.delete(oldestRequest) sampai jumlahnya kembali maksimal 60.
  while (keys.length > maxEntries) {
    const oldestRequest = keys.shift();
    if (oldestRequest) {
      await cache.delete(oldestRequest);
    }
  }
}

/**
 * Ringkasan Alur Kerja Service Worker (PWA)
 *
 * 1. Kunjungan Pertama Kali
 *    - Browser membaca konfigurasi awal (nama cache & daftar PRECACHE_ASSETS).
 *    - Event `install` jalan: file inti diunduh ke cache, lalu `skipWaiting()` dipanggil.
 *    - Event `activate` jalan: `clients.claim()` membuat SW langsung mengontrol halaman di kunjungan pertama, tanpa ini semua assets masih lewat networkFirst lalu dikunjungan berikutnya baru cacheFirst.
 *    - Event `fetch` jalan: setiap request mulai dicegat oleh Service Worker.
 *
 * 2. Kunjungan Berikutnya (`sw.js` TIDAK Berubah)
 *    - `install` dan `activate` tidak dijalankan lagi.
 *    - Browser langsung membangunkan Service Worker di event `fetch` setiap kali ada request.
 *
 * 3. Kunjungan Berikutnya (`sw.js` BERUBAH)
 *    - Alurnya mengulang `install` → `activate` → `fetch`, dengan perbedaan kecil:
 *      • Saat halaman baru dibuka, SW lama masih melayani sebentar di depan layar.
 *      • Di belakang layar, SW baru menjalankan `install`.
 *      • Karena ada `self.skipWaiting()`, SW baru langsung menggantikan SW lama,
 *        masuk ke `activate` (menghapus cache lama jika versi namanya diganti),
 *        lalu mengambil alih event `fetch`.
 *
 * 4. File Aplikasi Berubah (Tanpa Mengubah `sw.js`)
 *    - `install` dan `activate` TIDAK jalan ulang; pembaruan ditangani di event `fetch`:
 *      • HTML (`networkFirst`): selalu cek server dulu saat online, jadi langsung dapat versi terbaru.
 *      • JS / CSS hasil build Vite (`cacheFirst`): aman, karena Vite membuat nama file
 *        dengan hash baru setiap kali kode berubah (misal `index-a1b2.js` → `index-c3d4.js`).
 *      • Gambar / Audio bernama sama (`cacheFirst`): TIDAK otomatis berubah jika hanya
 *        menimpa isi file dengan nama yang sama. Agar berubah, ganti nama filenya atau
 *        naikkan versi cache di `sw.js` (misal `dongeng-media-v1` → `dongeng-media-v2`).
 */
