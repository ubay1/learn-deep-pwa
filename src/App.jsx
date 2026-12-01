import { useRegisterSW } from "virtual:pwa-register/react";
import "./App.css";
import { useEffect, useState } from "react";

const PUSH_SERVER = "http://localhost:3001";

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function CmsPage({ onBack }) {
  const [title, setTitle] = useState("Fitur Baru Tersedia!");
  const [body, setBody] = useState("Klik untuk langsung menuju fitur baru.");
  const [url, setUrl] = useState("/fitur-baru");
  const [subCount, setSubCount] = useState(0);
  const [status, setStatus] = useState("");

  useEffect(() => {
    fetch(`${PUSH_SERVER}/subscriptions`)
      .then((res) => res.json())
      .then((json) => setSubCount(json.count ?? 0))
      .catch(() => setStatus("Server Elysia belum aktif (port 3001)"));
  }, []);

  async function handleSendPush(e) {
    e.preventDefault();
    setStatus("Mengirim...");
    try {
      const res = await fetch(`${PUSH_SERVER}/send-push`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, body, url }),
      });
      const json = await res.json();
      setSubCount(json.remaining ?? subCount);
      setStatus(`Terkirim: ${json.sent}, Gagal: ${json.failed}`);
    } catch {
      setStatus("Gagal terhubung ke Elysia server (localhost:3001)");
    }
  }

  return (
    <div style={{ maxWidth: "420px", margin: "1rem auto", textAlign: "left" }}>
      <h2>CMS Push Notification</h2>
      <p style={{ fontSize: "0.9rem", opacity: 0.8 }}>
        Total browser terdaftar (subscribed): <strong>{subCount}</strong>
      </p>
      <form
        onSubmit={handleSendPush}
        style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}
      >
        <label>
          Judul Notifikasi
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            style={{ width: "100%", padding: "0.5rem", marginTop: "0.25rem" }}
            required
          />
        </label>
        <label>
          Isi Pesan
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={3}
            style={{ width: "100%", padding: "0.5rem", marginTop: "0.25rem" }}
            required
          />
        </label>
        <label>
          URL Tujuan saat diklik
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            style={{ width: "100%", padding: "0.5rem", marginTop: "0.25rem" }}
            required
          />
        </label>
        <button
          type="submit"
          style={{
            padding: "0.6rem 1rem",
            borderRadius: "0.5rem",
            border: "none",
            background: "#3b82f6",
            color: "#ffffff",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Kirim Notifikasi ke Semua User
        </button>
      </form>
      {status && (
        <p style={{ marginTop: "0.75rem", fontSize: "0.9rem" }}>{status}</p>
      )}
      <button
        type="button"
        onClick={onBack}
        style={{ marginTop: "1rem", padding: "0.4rem 0.8rem" }}
      >
        ← Kembali ke Home
      </button>
    </div>
  );
}

function SettingsPage({ onBack }) {
  const [enabled, setEnabled] = useState(false);
  const [tags, setTags] = useState([]);
  const [status, setStatus] = useState("");

  useEffect(() => {
    let ignore = false;
    navigator.serviceWorker?.ready
      .then(async (reg) => {
        if (!("periodicSync" in reg)) {
          if (!ignore) setStatus("Browser tidak mendukung Periodic Sync.");
          return;
        }
        const currentTags = await reg.periodicSync.getTags();
        if (!ignore) {
          setTags(currentTags);
          setEnabled(currentTags.includes("update-users"));
        }
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, []);

  async function handleToggle() {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (!("periodicSync" in reg)) {
        setStatus("Browser tidak mendukung Periodic Sync.");
        return;
      }

      if (enabled) {
        await reg.periodicSync.unregister("update-users");
        setStatus(
          "OFF: Jadwal 'update-users' dihapus (tidak memicu event di sw.js).",
        );
      } else {
        await reg.periodicSync.register("update-users", {
          minInterval: 12 * 60 * 60 * 1000,
        });
        setStatus("ON: Jadwal 'update-users' didaftarkan ke browser.");
      }

      const updatedTags = await reg.periodicSync.getTags();
      setTags(updatedTags);
      setEnabled(updatedTags.includes("update-users"));
    } catch (err) {
      setStatus(`Gagal mengubah Periodic Sync: ${err.message}`);
    }
  }

  return (
    <div style={{ maxWidth: "420px", margin: "1rem auto", textAlign: "left" }}>
      <h2>Pengaturan PWA (/settings)</h2>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0.75rem 1rem",
          borderRadius: "0.75rem",
          border: "1px solid #374151",
          marginTop: "0.75rem",
        }}
      >
        <div>
          <strong>Auto-update konten berkala</strong>
          <div style={{ fontSize: "0.8rem", opacity: 0.75 }}>
            Tag: <code>update-users</code> (min. 12 jam)
          </div>
        </div>
        <button
          type="button"
          onClick={handleToggle}
          style={{
            padding: "0.45rem 0.9rem",
            borderRadius: "9999px",
            border: "none",
            fontWeight: 700,
            cursor: "pointer",
            background: enabled ? "#16a34a" : "#6b7280",
            color: "#ffffff",
          }}
        >
          {enabled ? "ON" : "OFF"}
        </button>
      </div>
      <p style={{ fontSize: "0.85rem", marginTop: "0.75rem" }}>
        Tag aktif di browser: <code>{JSON.stringify(tags)}</code>
      </p>
      {status && <p style={{ fontSize: "0.85rem" }}>{status}</p>}
      <button
        type="button"
        onClick={onBack}
        style={{ marginTop: "1rem", padding: "0.4rem 0.8rem" }}
      >
        ← Kembali ke Home
      </button>
    </div>
  );
}

function SyncNotesSection() {
  const [noteText, setNoteText] = useState("");
  const [notes, setNotes] = useState([]);
  const [syncStatus, setSyncStatus] = useState("");
  const [periodicStatus, setPeriodicStatus] = useState("");

  async function registerPeriodicSync() {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (!("periodicSync" in reg)) {
        setPeriodicStatus(
          "Browser ini tidak mendukung Periodic Sync (khusus Chrome/Edge).",
        );
        return;
      }
      await reg.periodicSync.register("update-users", {
        minInterval: 12 * 60 * 60 * 1000, // minimal tiap 12 jam
      });
      setPeriodicStatus(
        "Periodic Sync terdaftar! (Tag: update-users). Bisa dites lewat tombol Periodic sync di DevTools.",
      );
    } catch (err) {
      setPeriodicStatus(
        `Gagal daftar Periodic Sync: ${err.message} (biasanya butuh PWA ter-install, tapi tombol Periodic sync di DevTools tetap bisa dites langsung).`,
      );
    }
  }

  async function loadNotes() {
    try {
      const res = await fetch(`${PUSH_SERVER}/notes`);
      const json = await res.json();
      setNotes(json.notes ?? []);
    } catch {
      // Abaikan jika offline
    }
  }

  useEffect(() => {
    fetch(`${PUSH_SERVER}/notes`)
      .then((res) => res.json())
      .then((json) => setNotes(json.notes ?? []))
      .catch(() => {});
  }, []);

  async function handleSendNote(e) {
    e.preventDefault();
    if (!noteText.trim()) return;
    const text = noteText.trim();
    setNoteText("");
    setSyncStatus("Mengirim...");
    try {
      const res = await fetch(`${PUSH_SERVER}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSyncStatus("Terkirim langsung ke server!");
      await loadNotes();
    } catch {
      setSyncStatus(
        "Offline! Masuk antrean Background Sync (akan terkirim otomatis saat online).",
      );
    }
  }

  return (
    <div style={{ marginTop: "1rem", textAlign: "left" }}>
      <h3>Tes Background Sync (POST /notes)</h3>
      <form onSubmit={handleSendNote} style={{ display: "flex", gap: "0.5rem" }}>
        <input
          type="text"
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
          placeholder="Tulis catatan (coba saat offline)..."
          style={{ flex: 1, padding: "0.4rem 0.6rem" }}
        />
        <button type="submit">Kirim</button>
        <button type="button" onClick={loadNotes}>
          Muat Ulang
        </button>
      </form>
      {syncStatus && (
        <p style={{ fontSize: "0.85rem", margin: "0.4rem 0" }}>{syncStatus}</p>
      )}
      <div style={{ marginTop: "0.5rem" }}>
        <button type="button" onClick={registerPeriodicSync}>
          Daftar Periodic Sync (update-users)
        </button>
        {periodicStatus && (
          <p style={{ fontSize: "0.85rem", margin: "0.4rem 0" }}>
            {periodicStatus}
          </p>
        )}
      </div>
      <ul>
        {notes.map((n) => (
          <li key={n.id}>
            {n.text} <small style={{ opacity: 0.6 }}>({n.createdAt})</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

function App() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  const [pathname, setPathname] = useState(window.location.pathname);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [notifPermission, setNotifPermission] = useState(
    "Notification" in window ? Notification.permission : "unsupported",
  );
  const [pushStatus, setPushStatus] = useState("");
  const [installPrompt, setInstallPrompt] = useState(null);
  const [data, setData] = useState([]);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const handleAppInstalled = () => {
      setInstallPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt,
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  async function handleInstallApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }

  function navigate(path) {
    window.history.pushState({}, "", path);
    setPathname(path);
  }

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  async function requestNotifPermission() {
    if (!("Notification" in window)) return;
    const permission = await Notification.requestPermission();
    setNotifPermission(permission);
  }

  async function subscribePush() {
    try {
      if (!("Notification" in window) || !("serviceWorker" in navigator)) {
        setPushStatus("Browser tidak mendukung Web Push");
        return;
      }

      let permission = Notification.permission;
      if (permission !== "granted") {
        permission = await Notification.requestPermission();
        setNotifPermission(permission);
      }
      if (permission !== "granted") {
        setPushStatus("Izin notifikasi ditolak");
        return;
      }

      setPushStatus("Mendaftarkan...");
      const keyRes = await fetch(`${PUSH_SERVER}/vapid-public-key`);
      const { publicKey } = await keyRes.json();

      const reg = await navigator.serviceWorker.ready;
      const existingSub = await reg.pushManager.getSubscription();
      const subscription =
        existingSub ||
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        }));

      const subRes = await fetch(`${PUSH_SERVER}/subscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription),
      });
      const subJson = await subRes.json();
      setPushStatus(`Terdaftar! (Total subscriber: ${subJson.count})`);
    } catch (err) {
      setPushStatus(`Gagal subscribe: ${err.message}`);
    }
  }

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  async function handleUpdate() {
    navigator.serviceWorker?.addEventListener(
      "controllerchange",
      () => window.location.reload(),
      { once: true },
    );
    await updateServiceWorker(true);
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg?.waiting) {
      reg.waiting.postMessage({ type: "SKIP_WAITING" });
    }
  }

  const [dog, setDog] = useState(null);
  const [dogError, setDogError] = useState(null);

  async function fetchDogUrl() {
    const res = await fetch("https://dog.ceo/api/breeds/image/random");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    return json.message;
  }

  async function getDataDog() {
    setDogError(null);
    try {
      const url = await fetchDogUrl();
      setDog(url);
    } catch {
      setDog(null);
      setDogError("Gagal ambil gambar (offline / cache kedaluwarsa)");
    }
  }

  useEffect(() => {
    let ignore = false;
    fetchDogUrl()
      .then((url) => {
        if (!ignore) {
          setDogError(null);
          setDog(url);
        }
      })
      .catch(() => {
        if (!ignore) {
          setDog(null);
          setDogError("Gagal ambil gambar (offline / cache kedaluwarsa)");
        }
      });
    return () => {
      ignore = true;
    };
  }, []);

  const [usersError, setUsersError] = useState(null);

  async function fetchUsers() {
    const res = await fetch("/users.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function getData() {
    setUsersError(null);
    try {
      const users = await fetchUsers();
      setData(users);
    } catch {
      setData([]);
      setUsersError("Gagal ambil users (offline / belum ada di cache)");
    }
  }

  useEffect(() => {
    let ignore = false;
    fetchUsers()
      .then((users) => {
        if (!ignore) {
          setUsersError(null);
          setData(users);
        }
      })
      .catch(() => {
        if (!ignore) {
          setData([]);
          setUsersError("Gagal ambil users (offline / belum ada di cache)");
        }
      });
    return () => {
      ignore = true;
    };
  }, []);

  return (
    <>
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "0.4rem",
          padding: "0.25rem 0.65rem",
          marginBottom: "0.75rem",
          borderRadius: "9999px",
          fontSize: "0.85rem",
          fontWeight: 600,
          width: "auto",
          background: isOnline ? "#dcfce7" : "#fee2e2",
          color: isOnline ? "#166534" : "#991b1b",
        }}
      >
        <span>{isOnline ? "● Online" : "● Offline"}</span>
      </div>
      <button
        type="button"
        onClick={requestNotifPermission}
        style={{
          marginLeft: "0.5rem",
          padding: "0.25rem 0.65rem",
          borderRadius: "9999px",
          border: "none",
          fontSize: "0.85rem",
          fontWeight: 600,
          cursor: "pointer",
          background: notifPermission === "granted" ? "#dbeafe" : "#fef3c7",
          color: notifPermission === "granted" ? "#1e40af" : "#92400e",
        }}
      >
        Notifikasi: {notifPermission}
      </button>
      <button
        type="button"
        onClick={subscribePush}
        style={{
          marginLeft: "0.5rem",
          padding: "0.25rem 0.65rem",
          borderRadius: "9999px",
          border: "none",
          fontSize: "0.85rem",
          fontWeight: 600,
          cursor: "pointer",
          background: "#ede9fe",
          color: "#5b21b6",
        }}
      >
        Subscribe Push
      </button>
      {installPrompt && (
        <button
          type="button"
          onClick={handleInstallApp}
          style={{
            marginLeft: "0.5rem",
            padding: "0.25rem 0.65rem",
            borderRadius: "9999px",
            border: "none",
            fontSize: "0.85rem",
            fontWeight: 600,
            cursor: "pointer",
            background: "#0ea5e9",
            color: "#ffffff",
          }}
        >
          ⬇ Install Aplikasi
        </button>
      )}
      <div style={{ margin: "0.5rem 0", display: "flex", gap: "0.5rem", justifyContent: "center" }}>
        <button type="button" onClick={() => navigate("/")}>
          Home
        </button>
        <button type="button" onClick={() => navigate("/cms")}>
          /cms
        </button>
        <button type="button" onClick={() => navigate("/fitur-baru")}>
          /fitur-baru
        </button>
        <button type="button" onClick={() => navigate("/settings")}>
          /settings
        </button>
      </div>
      {pushStatus && (
        <p style={{ fontSize: "0.85rem", margin: "0.25rem 0" }}>{pushStatus}</p>
      )}
      {pathname === "/cms" ? (
        <CmsPage onBack={() => navigate("/")} />
      ) : pathname === "/settings" ? (
        <SettingsPage onBack={() => navigate("/")} />
      ) : pathname === "/fitur-baru" ? (
        <div style={{ margin: "2rem auto" }}>
          <h2>Halaman Fitur Baru 🎉</h2>
          <p>Kamu berhasil diarahkan ke fitur baru!</p>
          <button type="button" onClick={() => navigate("/")}>
            ← Kembali ke Home
          </button>
        </div>
      ) : (
        <>
      {needRefresh && (
        <div
          style={{
            position: "fixed",
            bottom: "1rem",
            right: "1rem",
            zIndex: 1000,
            display: "flex",
            alignItems: "center",
            gap: "0.75rem",
            padding: "0.75rem 1rem",
            borderRadius: "0.75rem",
            background: "#111827",
            color: "#ffffff",
            boxShadow: "0 10px 25px rgba(0, 0, 0, 0.25)",
          }}
        >
          <span>Ada versi baru tersedia ya!</span>
          <button
            type="button"
            onClick={handleUpdate}
            // onClick={() => updateServiceWorker(true)}
            style={{
              padding: "0.4rem 0.85rem",
              borderRadius: "0.5rem",
              border: "none",
              background: "#3b82f6",
              color: "#ffffff",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Update Sekarang
          </button>
        </div>
      )}
      Belajar PWA V2 button
      <img
        src="/service-worker-workflow-pwa.webp"
        alt="icon"
        width={100}
        height={100}
      />
      <img src="/pwa-workflow.webp" alt="icon" width={100} height={100} />
      <img
        src="/pwa-offline-hardreload.webp"
        alt="icon"
        width={100}
        height={100}
      />
      <button
        type="button"
        onClick={() => getData()}
        style={{
          padding: "0.4rem 0.85rem",
          borderRadius: "0.5rem",
          border: "none",
          background: "#3b82f6",
          color: "#ffffff",
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        Get Datas
      </button>
      {usersError && (
        <p style={{ color: "#ef4444", fontSize: "0.85rem" }}>{usersError}</p>
      )}
      {data.length > 0 &&
        data.map((item) => (
          <div key={item.id}>
            <p>{item.name}</p>
          </div>
        ))}
      <hr />
      <button
        type="button"
        onClick={() => getDataDog()}
        style={{
          padding: "0.4rem 0.85rem",
          borderRadius: "0.5rem",
          border: "none",
          background: "#3b82f6",
          color: "#ffffff",
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        Get Data Dog
      </button>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: "0.5rem",
          marginTop: "0.75rem",
        }}
      >
        {dogError && (
          <span style={{ color: "#ef4444", fontSize: "0.85rem" }}>
            {dogError}
          </span>
        )}
        {dog && (
          <>
            <img
              src={dog}
              alt="dog"
              width={120}
              height={120}
              style={{ objectFit: "cover", borderRadius: "0.5rem" }}
            />
            <small style={{ opacity: 0.75, wordBreak: "break-all" }}>
              {dog}
            </small>
          </>
        )}
      </div>
      <hr />
      <SyncNotesSection />
        </>
      )}
    </>
  );
}

export default App;
