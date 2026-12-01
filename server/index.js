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

const app = new Elysia()
  .use(cors())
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
  .listen(3001);

console.log(
  `Elysia Push Server berjalan di http://localhost:${app.server?.port}`,
);
