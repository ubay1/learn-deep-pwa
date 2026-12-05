import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cors } from "@elysiajs/cors";
import { Elysia } from "elysia";
import webpush from "web-push";

const VAPID_FILE = join(import.meta.dir, "vapid.json");
const SUBS_FILE = join(import.meta.dir, "subscriptions.json");

function loadOrCreateVapidKeys() {
  if (existsSync(VAPID_FILE)) {
    return JSON.parse(readFileSync(VAPID_FILE, "utf-8"));
  }
  const keys = webpush.generateVAPIDKeys();
  writeFileSync(VAPID_FILE, JSON.stringify(keys, null, 2));
  return keys;
}

function loadSubscriptions() {
  if (!existsSync(SUBS_FILE)) return [];
  return JSON.parse(readFileSync(SUBS_FILE, "utf-8"));
}

function saveSubscriptions(subs) {
  writeFileSync(SUBS_FILE, JSON.stringify(subs, null, 2));
}

const vapidKeys = loadOrCreateVapidKeys();
webpush.setVapidDetails(
  // diisi email admin/developer/support,  Fungsinya hanya sebagai kontak resmi (subject) untuk Push Service (Google, Apple, Mozilla) kalau ada masalah teknis atau penyalahgunaan pada server push-mu—dan wajib berformat valid agar tidak ditolak (terutama oleh APNs Safari).
  "mailto:ubay00804@gmail.com",
  vapidKeys.publicKey,
  vapidKeys.privateKey,
);

let subscriptions = loadSubscriptions();
const notes = [];
let publicHits = 0;
let noStoreHits = 0;
let privateHits = 0;
const cdnCache = new Map();
const fakeUsers = {
  budi: {
    id: 1,
    name: "Budi Santoso",
    saldo: "Rp10.000.000",
    rahasia: "PIN: 123456",
  },
  ani: {
    id: 2,
    name: "Ani Wijaya",
    saldo: "Rp250.000",
    rahasia: "PIN: 999888",
  },
};
let etagVersion = 1;
let menuPrice = 20000;
const products = [
  { id: 1, name: "Kopi Tubruk", price: 15000 },
  { id: 2, name: "Matcha Latte", price: 25000 },
];

const labHtml = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Lab HTTP Caching</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 720px; margin: 2rem auto; padding: 0 1rem; line-height: 1.5; }
    .card { border: 1px solid #ddd; border-radius: 10px; padding: 1rem; margin-bottom: 1rem; }
    button { padding: 0.6rem 1rem; font-size: 0.95rem; cursor: pointer; border-radius: 6px; border: 1px solid #333; background: #111; color: #fff; }
    button:hover { opacity: 0.9; }
    pre { background: #f6f8fa; padding: 0.75rem; border-radius: 6px; overflow-x: auto; }
    .tip { background: #fffbe6; border: 1px solid #ffe58f; padding: 0.75rem; border-radius: 8px; margin-bottom: 1rem; font-size: 0.9rem; }
  </style>
</head>
<body>
  <h1>Lab Praktik HTTP Caching</h1>
  <div class="tip">
    <strong>Tips:</strong> Buka <strong>DevTools → Network</strong>, pastikan centang <strong>"Disable cache" MATI</strong>, lalu klik tombol di bawah berkali-kali!
  </div>

  <div class="card">
    <h2>1. <code>Cache-Control: public, max-age=10</code></h2>
    <p>Disimpan browser selama <strong>10 detik</strong>. Klik berkali-kali dalam 10 detik: <code>serverHits</code> dan <code>generatedAt</code> tidak akan berubah!</p>
    <button onclick="hit('/cache/public-10s', 'out-public')">Fetch /cache/public-10s</button>
    <p>Total klik di browser: <strong id="out-public-clicks">0</strong></p>
    <pre id="out-public">Belum dicoba...</pre>
  </div>

  <div class="card">
    <h2>2. <code>Cache-Control: no-store</code></h2>
    <p>Tidak pernah disimpan. Setiap klik selalu masuk ke server dan <code>serverHits</code> selalu naik.</p>
    <button onclick="hit('/cache/no-store', 'out-nostore')">Fetch /cache/no-store</button>
    <p>Total klik di browser: <strong id="out-nostore-clicks">0</strong></p>
    <pre id="out-nostore">Belum dicoba...</pre>
  </div>

  <div class="card">
    <h2>3. <code>ETag</code> + <code>Cache-Control: no-cache</code> (304 Not Modified)</h2>
    <p>Browser simpan datanya, tapi <strong>selalu tanya server</strong> pakai header <code>If-None-Match</code>. Kalau versi masih sama, server balas <strong>304</strong> (tanpa kirim ulang body!).</p>
    <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
      <button onclick="hit('/cache/etag', 'out-etag')">Fetch /cache/etag</button>
      <button onclick="updateMenu()" style="background:#0f766e; border-color:#0f766e;">Ubah Harga di Server (+2.000)</button>
    </div>
    <p>Total klik di browser: <strong id="out-etag-clicks">0</strong></p>
    <pre id="out-etag">Belum dicoba...</pre>
  </div>

  <div class="card">
    <h2>4. Real Case: Auto ETag (SHA-256 dari isi data)</h2>
    <p>Tidak pakai versi manual <code>v1/v2</code>. Server otomatis menghitung hash dari isi <code>products</code>. Kalau data berubah, ETag ikut berubah otomatis!</p>
    <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
      <button onclick="hit('/cache/auto-etag', 'out-auto')">Fetch /cache/auto-etag</button>
      <button onclick="addProduct()" style="background:#7c3aed; border-color:#7c3aed;">Tambah Produk Baru (POST)</button>
    </div>
    <p>Total klik di browser: <strong id="out-auto-clicks">0</strong></p>
    <pre id="out-auto">Belum dicoba...</pre>
  </div>

  <div class="card">
    <h2>5. <code>Cache-Control: private, max-age=60</code></h2>
    <p>Disimpan <strong>khusus di browser user ini saja</strong> selama 60 detik (CDN / proxy dilarang ikut nyimpan). Cocok untuk data profil atau keranjang belanja.</p>
    <button onclick="hit('/cache/private-profile', 'out-private')">Fetch /cache/private-profile</button>
    <p>Total klik di browser: <strong id="out-private-clicks">0</strong></p>
    <pre id="out-private">Belum dicoba...</pre>
  </div>

  <div class="card">
    <h2>6. Simulasi CDN Bocor: <code>public</code> vs <code>private</code></h2>
    <p>Simulasi <strong>2 HP berbeda (Budi &amp; Ani)</strong> lewat 1 CDN yang sama. Lihat apa yang terjadi saat Budi login duluan lalu Ani membuka halaman yang sama!</p>
    <p><strong>A. Salah pakai <code>public, max-age=60</code> (Bocor!):</strong></p>
    <div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-bottom:0.75rem;">
      <button onclick="hitCdn('/cdn/public/profile', 'budi')" style="background:#b91c1c; border-color:#b91c1c;">HP Budi buka (public)</button>
      <button onclick="hitCdn('/cdn/public/profile', 'ani')" style="background:#dc2626; border-color:#dc2626;">HP Ani buka (public)</button>
    </div>
    <p><strong>B. Benar pakai <code>private, max-age=60</code> (Aman!):</strong></p>
    <div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-bottom:0.75rem;">
      <button onclick="hitCdn('/cdn/private/profile', 'budi')" style="background:#047857; border-color:#047857;">HP Budi buka (private)</button>
      <button onclick="hitCdn('/cdn/private/profile', 'ani')" style="background:#059669; border-color:#059669;">HP Ani buka (private)</button>
      <button onclick="resetCdn()" style="background:#4b5563; border-color:#4b5563;">Reset CDN Cache</button>
    </div>
    <pre id="out-cdn">Belum dicoba...</pre>
  </div>

  <div class="card">
    <h2>7. Real Case: Login → Get Profile (<code>private, max-age=30</code> + <code>Vary: Authorization</code>)</h2>
    <p>Simpan token di <code>localStorage</code>, lalu panggil <code>GET /api/me</code> pakai header <code>Authorization: Bearer ...</code>. Browser akan cache profil per token selama 30 detik!</p>
    <p>Status Login: <strong id="auth-status">Belum login</strong></p>
    <div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-bottom:0.75rem;">
      <button onclick="loginAs('budi')" style="background:#2563eb; border-color:#2563eb;">1. Login sebagai Budi</button>
      <button onclick="loginAs('ani')" style="background:#db2777; border-color:#db2777;">2. Login sebagai Ani</button>
      <button onclick="logout()" style="background:#4b5563; border-color:#4b5563;">Logout</button>
    </div>
    <button onclick="getProfile()">3. Get Profile (GET /api/me)</button>
    <pre id="out-me">Belum dicoba...</pre>
  </div>

  <script>
    const clicks = { 'out-public': 0, 'out-nostore': 0, 'out-etag': 0, 'out-auto': 0, 'out-private': 0 };
    async function hit(url, targetId) {
      clicks[targetId]++;
      document.getElementById(targetId + '-clicks').textContent = clicks[targetId];
      const res = await fetch(url);
      const data = await res.json();
      document.getElementById(targetId).textContent = JSON.stringify({
        clientTime: new Date().toLocaleTimeString(),
        responseHeaderCacheControl: res.headers.get("cache-control"),
        responseHeaderETag: res.headers.get("etag"),
        ...data
      }, null, 2);
    }
    async function updateMenu() {
      const res = await fetch('/cache/etag/update', { method: 'POST' });
      const data = await res.json();
      document.getElementById('out-etag').textContent = 'Server di-update! ' + JSON.stringify(data);
    }
    async function addProduct() {
      const res = await fetch('/cache/auto-etag/add', { method: 'POST' });
      const data = await res.json();
      document.getElementById('out-auto').textContent = 'Produk baru ditambahkan di DB! ' + JSON.stringify(data, null, 2);
    }
    async function hitCdn(url, user) {
      const res = await fetch(url, {
        headers: { 'x-user': user },
        cache: 'no-store' // bypass cache browser lokal agar simulasi 2 HP berbeda terlihat jelas
      });
      const data = await res.json();
      document.getElementById('out-cdn').textContent = JSON.stringify({
        yangRequestSekarang: user.toUpperCase(),
        ...data
      }, null, 2);
    }
    async function resetCdn() {
      await fetch('/cdn/reset', { method: 'POST' });
      document.getElementById('out-cdn').textContent = 'CDN Cache dikosongkan!';
    }
    let activeToken = localStorage.getItem('lab_token') || '';
    function renderAuth() {
      document.getElementById('auth-status').textContent = activeToken
        ? 'Login dengan token: ' + activeToken
        : 'Belum login';
    }
    renderAuth();
    async function loginAs(username) {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username })
      });
      const data = await res.json();
      activeToken = data.token;
      localStorage.setItem('lab_token', activeToken);
      renderAuth();
      document.getElementById('out-me').textContent = 'Login berhasil! ' + JSON.stringify(data, null, 2);
    }
    function logout() {
      activeToken = '';
      localStorage.removeItem('lab_token');
      renderAuth();
      document.getElementById('out-me').textContent = 'Sudah logout.';
    }
    async function getProfile() {
      const res = await fetch('/api/me', {
        headers: activeToken ? { Authorization: 'Bearer ' + activeToken } : {}
      });
      const data = await res.json();
      document.getElementById('out-me').textContent = JSON.stringify({
        status: res.status,
        clientTime: new Date().toLocaleTimeString(),
        responseHeaderCacheControl: res.headers.get('cache-control'),
        responseHeaderVary: res.headers.get('vary'),
        ...data
      }, null, 2);
    }
  </script>
</body>
</html>`;

const sseLabHtml = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>SSE Lab (EventSource vs ReadableStream)</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 780px; margin: 2rem auto; padding: 0 1rem; background: #111827; color: #f3f4f6; }
    .card { background: #1f2937; border: 1px solid #374151; border-radius: 10px; padding: 1.25rem; margin-bottom: 1.25rem; }
    button { background: #2563eb; color: white; border: none; padding: 0.6rem 1rem; border-radius: 6px; cursor: pointer; font-weight: 600; }
    button:hover { background: #1d4ed8; }
    input { padding: 0.6rem; border-radius: 6px; border: 1px solid #374151; background: #0f172a; color: #f3f4f6; width: 100%; box-sizing: border-box; margin-bottom: 0.75rem; }
    pre { background: #0f172a; padding: 0.75rem; border-radius: 6px; overflow-x: auto; font-size: 0.85rem; white-space: pre-wrap; }
    .bar-wrap { background: #0f172a; border-radius: 999px; height: 14px; overflow: hidden; margin: 0.75rem 0; border: 1px solid #374151; }
    .bar-fill { background: #10b981; height: 100%; width: 0%; transition: width 0.25s ease; }
    code { background: #374151; padding: 0.15rem 0.35rem; border-radius: 4px; }
  </style>
</head>
<body>
  <h1>⚡ SSE Lab: EventSource vs ReadableStream</h1>
  <p>Buka <strong>DevTools → Network</strong>. Untuk Card 1, klik request <code>/sse/progress</code> lalu buka tab <strong>EventStream</strong>!</p>

  <div class="card">
    <h2>1. <code>GET /sse/progress</code> pakai <code>EventSource</code></h2>
    <p>Simulasi proses export/upload di server. Koneksi tetap terbuka 1 arah (Server → Browser).</p>
    <div style="display:flex; gap:0.5rem;">
      <button onclick="startProgress()">Mulai Progress</button>
      <button onclick="stopProgress()" style="background:#dc2626;">Stop</button>
    </div>
    <div class="bar-wrap"><div id="progress-bar" class="bar-fill"></div></div>
    <pre id="out-progress">Belum dijalankan...</pre>
  </div>

  <div class="card">
    <h2>2. <code>POST /sse/ai-chat</code> pakai <code>fetch()</code> + <code>ReadableStream</code></h2>
    <p>Simulasi AI streaming yang butuh method <code>POST</code> (kirim body JSON) + header <code>Authorization</code>.</p>
    <input id="prompt-input" value="Jelaskan apa itu SSE secara singkat" />
    <button onclick="startAiStream()" style="background:#7c3aed;">Kirim Prompt (POST + ReadableStream)</button>
    <pre id="out-ai">Jawaban AI akan muncul kata per kata di sini...</pre>
  </div>

  <div class="card">
    <h2>3. Live Saham Real-Time (<code>GET /sse/stocks</code>)</h2>
    <p>Server terus-menerus mendorong perubahan harga saham setiap 1 detik lewat 1 koneksi SSE yang sama (pakai <code>id:</code> + <code>event: stock</code>).</p>
    <div style="display:flex; gap:0.5rem; margin-bottom:0.75rem;">
      <button onclick="startStocks()" style="background:#059669;">Mulai Live Saham</button>
      <button onclick="stopStocks()" style="background:#dc2626;">Stop</button>
    </div>
    <div id="stock-grid" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:0.75rem; margin-bottom:0.75rem;"></div>
    <pre id="out-stocks">Belum dijalankan...</pre>
  </div>

  <script>
    let evtSource = null;
    function startProgress() {
      stopProgress();
      const out = document.getElementById('out-progress');
      const bar = document.getElementById('progress-bar');
      out.textContent = 'Menyambung ke /sse/progress...\\n';
      bar.style.width = '0%';

      evtSource = new EventSource('/sse/progress');

      evtSource.addEventListener('progress', (e) => {
        const data = JSON.parse(e.data);
        bar.style.width = data.percent + '%';
        out.textContent += \`[\${data.time}] Progress: \${data.percent}% - \${data.step}\\n\`;
      });

      evtSource.addEventListener('done', (e) => {
        const data = JSON.parse(e.data);
        out.textContent += \`✅ SELESAI: \${data.message}\\n\`;
        evtSource.close(); // Wajib close kalau sudah selesai, biar tidak auto-reconnect!
      });

      evtSource.onerror = () => {
        out.textContent += '⚠️ Koneksi terputus / selesai.\\n';
      };
    }

    function stopProgress() {
      if (evtSource) {
        evtSource.close();
        evtSource = null;
      }
    }

    async function startAiStream() {
      const prompt = document.getElementById('prompt-input').value;
      const out = document.getElementById('out-ai');
      out.textContent = '';

      const res = await fetch('/sse/ai-chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer demo-token-123'
        },
        body: JSON.stringify({ prompt })
      });

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\\n\\n');
        buffer = events.pop() || '';

        for (const raw of events) {
          const line = raw.split('\\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          const payload = line.slice(6);
          if (payload === '[DONE]') return;
          const { token } = JSON.parse(payload);
          out.textContent += token;
        }
      }
    }

    let stockSource = null;
    function startStocks() {
      stopStocks();
      const out = document.getElementById('out-stocks');
      const grid = document.getElementById('stock-grid');
      out.textContent = 'Menyambung ke /sse/stocks...\\n';

      stockSource = new EventSource('/sse/stocks');
      stockSource.addEventListener('stock', (e) => {
        const { tick, time, stocks } = JSON.parse(e.data);
        grid.innerHTML = stocks.map((s) => {
          const color = s.change > 0 ? '#34d399' : s.change < 0 ? '#f87171' : '#9ca3af';
          const sign = s.change > 0 ? '+' : '';
          return \`
            <div style="background:#0f172a; border:1px solid #374151; border-radius:8px; padding:0.75rem;">
              <div style="font-weight:700; font-size:0.95rem;">\${s.symbol}</div>
              <div style="font-size:1.25rem; font-weight:800; margin:0.25rem 0;">Rp\${s.price.toLocaleString('id-ID')}</div>
              <div style="color:\${color}; font-size:0.85rem; font-weight:600;">\${sign}\${s.change} (\${sign}\${s.percent}%)</div>
            </div>
          \`;
        }).join('');
        out.textContent = \`[Tick #\${tick} @ \${time}] Data diterima via EventSource\\n\` + JSON.stringify(stocks, null, 2);
      });

      stockSource.onerror = () => {
        out.textContent += '\\n⚠️ Koneksi putus — EventSource otomatis mencoba nyambung lagi...';
      };
    }

    function stopStocks() {
      if (stockSource) {
        stockSource.close();
        stockSource = null;
      }
    }
  </script>
</body>
</html>`;

const app = new Elysia()
  .use(cors())
  .get("/lab", ({ set }) => {
    set.headers["content-type"] = "text/html; charset=utf-8";
    set.headers["cache-control"] = "no-store";
    return labHtml;
  })
  .get("/cache/public-10s", ({ set, request }) => {
    publicHits++;
    console.log(
      `[CACHE LAB] /cache/public-10s dipanggil server (ke-${publicHits})`,
    );
    // @elysiajs/cors mengirim "Vary: *" secara default, yang membuat browser dilarang memakai cache
    delete set.headers["vary"];
    set.headers["cache-control"] = "public, max-age=10";
    return {
      endpoint: "/cache/public-10s",
      rule: "public, max-age=10",
      browserSentCacheControl:
        request.headers.get("cache-control") || "(tidak ada)",
      serverHits: publicHits,
      generatedAt: new Date().toLocaleTimeString(),
    };
  })
  .get("/cache/no-store", ({ set }) => {
    noStoreHits++;
    console.log(
      `[CACHE LAB] /cache/no-store dipanggil server (ke-${noStoreHits})`,
    );
    set.headers["cache-control"] = "no-store";
    return {
      endpoint: "/cache/no-store",
      rule: "no-store",
      serverHits: noStoreHits,
      generatedAt: new Date().toLocaleTimeString(),
    };
  })
  .get("/cache/etag", ({ set, request }) => {
    delete set.headers["vary"];
    const currentEtag = `"v${etagVersion}"`;
    const clientEtag = request.headers.get("if-none-match");

    if (clientEtag === currentEtag) {
      console.log(
        `[CACHE LAB] /cache/etag -> 304 Not Modified (ETag cocok: ${currentEtag})`,
      );
      return new Response(null, {
        status: 304,
        headers: {
          "cache-control": "no-cache",
          etag: currentEtag,
        },
      });
    }

    console.log(
      `[CACHE LAB] /cache/etag -> 200 OK (kirim data penuh, ETag: ${currentEtag})`,
    );
    set.headers["cache-control"] = "no-cache";
    set.headers["etag"] = currentEtag;
    return {
      endpoint: "/cache/etag",
      menu: "Es Kopi Susu",
      harga: menuPrice,
      etag: currentEtag,
      generatedAt: new Date().toLocaleTimeString(),
    };
  })
  .post("/cache/etag/update", () => {
    etagVersion++;
    menuPrice += 2000;
    console.log(
      `[CACHE LAB] Harga di-update -> Rp${menuPrice} (ETag baru: "v${etagVersion}")`,
    );
    return {
      ok: true,
      menu: "Es Kopi Susu",
      hargaBaru: menuPrice,
      etagBaru: `"v${etagVersion}"`,
    };
  })
  .get("/cache/auto-etag", ({ set, request }) => {
    delete set.headers["vary"];

    // 1. Serialize data yang mau dikirim (jangan masukkan timestamp dinamis di sini!)
    const jsonBody = JSON.stringify({ products });

    // 2. Hitung hash otomatis dari isi datanya (real case: cukup 16 char pertama SHA-256)
    const hash = createHash("sha256")
      .update(jsonBody)
      .digest("hex")
      .slice(0, 16);
    const currentEtag = `"${hash}"`;

    // 3. Bandingkan dengan ETag yang dikirim browser
    if (request.headers.get("if-none-match") === currentEtag) {
      console.log(`[AUTO ETAG] 304 Not Modified (${currentEtag})`);
      return new Response(null, {
        status: 304,
        headers: {
          "cache-control": "no-cache",
          etag: currentEtag,
        },
      });
    }

    // 4. Kalau beda / belum punya, kirim data penuh + ETag hasil hash
    console.log(`[AUTO ETAG] 200 OK (kirim data penuh, ${currentEtag})`);
    set.headers["cache-control"] = "no-cache";
    set.headers["etag"] = currentEtag;
    set.headers["content-type"] = "application/json; charset=utf-8";
    return jsonBody;
  })
  .post("/cache/auto-etag/add", () => {
    const newItem = {
      id: products.length + 1,
      name: `Menu Spesial #${products.length + 1}`,
      price: 18000 + products.length * 1000,
    };
    products.push(newItem);
    console.log("[AUTO ETAG] Produk ditambah:", newItem.name);
    // Perhatikan: kita TIDAK menyentuh variabel ETag sama sekali di sini!
    return { ok: true, added: newItem, totalProducts: products.length };
  })
  .get("/cache/private-profile", ({ set }) => {
    privateHits++;
    console.log(
      `[CACHE LAB] /cache/private-profile dipanggil server (ke-${privateHits})`,
    );
    delete set.headers["vary"];
    // "private" -> hanya browser user ini yang boleh simpan, CDN/proxy DILARANG simpan
    set.headers["cache-control"] = "private, max-age=10";
    return {
      endpoint: "/cache/private-profile",
      rule: "private, max-age=10",
      user: {
        name: "Budi Santoso",
        email: "budi@example.com",
        plan: "Pro",
      },
      serverHits: privateHits,
      generatedAt: new Date().toLocaleTimeString(),
    };
  })
  .get("/cdn/public/profile", ({ set, request }) => {
    const who = request.headers.get("x-user") || "budi";
    const cacheKey = "/cdn/public/profile";
    const cached = cdnCache.get(cacheKey);

    set.headers["cache-control"] = "public, max-age=60";

    // Simulasi CDN: kalau ada di cache CDN dan belum expired (60s), langsung balikin!
    if (cached && Date.now() - cached.savedAt < 60_000) {
      console.log(`[MINI CDN] HIT! ${who} dikasih cache milik ${cached.owner}`);
      return {
        cdnStatus: `HIT dari CDN (disimpan saat ${cached.owner.toUpperCase()} request!)`,
        ...cached.payload,
      };
    }

    // Cache Miss -> minta ke Origin Backend
    const profile = fakeUsers[who] || fakeUsers.budi;
    const payload = {
      rule: "public, max-age=60",
      dataProfilYangDiterima: profile,
      generatedAt: new Date().toLocaleTimeString(),
    };
    // Karena header-nya "public", CDN menyimpan response ini untuk semua user!
    cdnCache.set(cacheKey, { owner: who, savedAt: Date.now(), payload });
    console.log(
      `[MINI CDN] MISS -> Origin kirim profil ${who}, disimpan di CDN (public)`,
    );
    return {
      cdnStatus: "MISS (diambil dari Origin Backend lalu DISIMPAN di CDN)",
      ...payload,
    };
  })
  .get("/cdn/private/profile", ({ set, request }) => {
    const who = request.headers.get("x-user") || "budi";
    set.headers["cache-control"] = "private, max-age=60";

    // Karena "private", CDN DILARANG menyimpan! Request selalu diteruskan ke Origin Backend.
    const profile = fakeUsers[who] || fakeUsers.budi;
    console.log(`[MINI CDN] BYPASS (private) -> Origin kirim profil ${who}`);
    return {
      cdnStatus:
        "BYPASS (aturan private: CDN dilarang simpan, aman ke Origin!)",
      rule: "private, max-age=60",
      dataProfilYangDiterima: profile,
      generatedAt: new Date().toLocaleTimeString(),
    };
  })
  .post("/cdn/reset", () => {
    cdnCache.clear();
    console.log("[MINI CDN] Cache dikosongkan");
    return { ok: true };
  })
  .post("/api/login", ({ body }) => {
    const username = body?.username === "ani" ? "ani" : "budi";
    const token = username === "ani" ? "token-ani-456" : "token-budi-123";
    console.log(`[AUTH] ${username} login -> ${token}`);
    return { ok: true, username, token };
  })
  .get("/api/me", ({ set, request }) => {
    const auth = request.headers.get("authorization") || "";
    const token = auth.replace("Bearer ", "").trim();

    if (token !== "token-budi-123" && token !== "token-ani-456") {
      set.status = 401;
      set.headers["cache-control"] = "no-store";
      return { ok: false, error: "Belum login! Silakan login dulu." };
    }

    const who = token === "token-ani-456" ? "ani" : "budi";
    privateHits++;
    console.log(
      `[API ME] Server dipanggil untuk ${who} (total hit: ${privateHits})`,
    );

    // PENTING:
    // 1. "private, max-age=30" -> hanya browser user yang boleh simpan 30 detik (CDN dilarang)
    // 2. "Vary: Authorization" -> browser memisahkan cache berdasarkan token Authorization-nya!
    set.headers["cache-control"] = "private, max-age=30";
    set.headers["vary"] = "Authorization";
    // delete set.headers["vary"];

    return {
      ok: true,
      profile: fakeUsers[who],
      serverHits: privateHits,
      generatedAt: new Date().toLocaleTimeString(),
    };
  })
  // pwa
  .get("/notes", () => ({ notes }))
  .post("/notes", ({ body }) => {
    const note = {
      id: Date.now(),
      text: body?.text || "Catatan kosong",
      createdAt: new Date().toLocaleTimeString(),
    };
    notes.push(note);
    console.log("[NOTES] Masuk ke server:", note.text);
    return { ok: true, note, total: notes.length };
  })
  .get("/vapid-public-key", () => ({
    publicKey: vapidKeys.publicKey,
  }))
  .get("/subscriptions", () => ({
    count: subscriptions.length,
    subscriptions,
  }))
  .post("/subscribe", ({ body }) => {
    if (!body?.endpoint) {
      return { ok: false, error: "Subscription tidak valid" };
    }
    const exists = subscriptions.some((s) => s.endpoint === body.endpoint);
    if (!exists) {
      subscriptions.push(body);
      saveSubscriptions(subscriptions);
    }
    return { ok: true, count: subscriptions.length };
  })
  .post("/send-push", async ({ body }) => {
    const payload = JSON.stringify({
      title: body?.title || "Update Baru!",
      body: body?.body || "Ada fitur baru yang bisa kamu coba.",
      url: body?.url || "/fitur-baru",
    });

    let sent = 0;
    let failed = 0;
    const activeSubs = [];

    for (const sub of subscriptions) {
      try {
        await webpush.sendNotification(sub, payload);
        console.log("[PUSH OK]", new URL(sub.endpoint).hostname);
        sent++;
        activeSubs.push(sub);
      } catch (err) {
        console.error(
          "[PUSH GAGAL]",
          new URL(sub.endpoint).hostname,
          err?.statusCode,
          err?.body || err?.message,
        );
        failed++;
        // Hapus subscription yang sudah expired/unsubscribed (404/410)
        if (err?.statusCode !== 404 && err?.statusCode !== 410) {
          activeSubs.push(sub);
        }
      }
    }

    subscriptions = activeSubs;
    saveSubscriptions(subscriptions);

    return { ok: true, sent, failed, remaining: subscriptions.length };
  })
  .get("/sse-lab", ({ set }) => {
    set.headers["content-type"] = "text/html; charset=utf-8";
    set.headers["cache-control"] = "no-store";
    return sseLabHtml;
  })
  .get("/sse/progress", ({ request }) => {
    const encoder = new TextEncoder();
    const steps = [
      { percent: 25, step: "Mengambil data dari database..." },
      { percent: 50, step: "Memproses laporan PDF..." },
      { percent: 75, step: "Mengompres file..." },
      { percent: 100, step: "Selesai!" },
    ];

    const stream = new ReadableStream({
      async start(controller) {
        for (const item of steps) {
          if (request.signal.aborted) break;
          const data = JSON.stringify({
            ...item,
            time: new Date().toLocaleTimeString(),
          });
          controller.enqueue(
            encoder.encode(`event: progress\ndata: ${data}\n\n`),
          );
          await new Promise((r) => setTimeout(r, 700));
        }

        if (!request.signal.aborted) {
          controller.enqueue(
            encoder.encode(
              `event: done\ndata: ${JSON.stringify({ message: "File siap diunduh!" })}\n\n`,
            ),
          );
        }
        controller.close();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  })
  .post("/sse/ai-chat", ({ body, request }) => {
    const encoder = new TextEncoder();
    const prompt = body?.prompt || "Apa itu SSE?";
    const reply = `Menjawab "${prompt}": SSE (Server-Sent Events) memungkinkan server mengirim teks secara bertahap lewat 1 koneksi HTTP yang tetap terbuka, persis seperti efek mengetik di AI chat!`;
    const tokens = reply.split(" ");

    const stream = new ReadableStream({
      async start(controller) {
        for (const word of tokens) {
          if (request.signal.aborted) break;
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ token: word + " " })}\n\n`),
          );
          await new Promise((r) => setTimeout(r, 90));
        }

        if (!request.signal.aborted) {
          controller.enqueue(encoder.encode(`data: [DONE]\n\n`));
        }
        controller.close();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  })
  .get("/sse/stocks", ({ request }) => {
    const encoder = new TextEncoder();
    const baseStocks = [
      { symbol: "BBCA", price: 10150, step: 25 },
      { symbol: "BBRI", price: 4850, step: 10 },
      { symbol: "TLKM", price: 2980, step: 10 },
      { symbol: "GOTO", price: 72, step: 1 },
    ];
    const current = baseStocks.map((s) => ({ ...s, change: 0, percent: "0.00" }));
    let tick = 0;
    let timer;

    const stream = new ReadableStream({
      start(controller) {
        const pushTick = () => {
          if (request.signal.aborted) {
            clearInterval(timer);
            return;
          }
          tick++;
          for (let i = 0; i < current.length; i++) {
            const deltaStep = Math.floor(Math.random() * 5) - 2; // -2..+2 tick
            const delta = deltaStep * baseStocks[i].step;
            current[i].price = Math.max(baseStocks[i].step, current[i].price + delta);
            current[i].change = current[i].price - baseStocks[i].price;
            current[i].percent = ((current[i].change / baseStocks[i].price) * 100).toFixed(2);
          }

          const payload = JSON.stringify({
            tick,
            time: new Date().toLocaleTimeString(),
            stocks: current.map(({ symbol, price, change, percent }) => ({
              symbol,
              price,
              change,
              percent,
            })),
          });
          controller.enqueue(
            encoder.encode(`id: ${tick}\nevent: stock\ndata: ${payload}\n\n`),
          );
        };

        pushTick();
        timer = setInterval(pushTick, 1000);

        request.signal.addEventListener("abort", () => {
          clearInterval(timer);
          try {
            controller.close();
          } catch {}
        });
      },
      cancel() {
        clearInterval(timer);
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  })
  .listen(3001);

console.log(
  `Elysia Push Server berjalan di http://localhost:${app.server?.port}`,
);
