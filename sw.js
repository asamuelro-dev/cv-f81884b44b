/* Service worker: funciona sin conexión y revisa convocatorias nuevas en segundo plano. */
const VERSION = "v5";
const SHELL = `shell-${VERSION}`;
const CFG = "cfg";
const ARCHIVOS = ["./", "index.html", "app.css", "app.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("shell-") && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Datos: primero red, si falla caché. App: primero caché, actualizando en segundo plano.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // Los datos los descarga y guarda la propia app (ver app.js): el SW no los toca.
  if (url.pathname.includes("/data/")) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((enCache) => {
      const red = fetch(e.request).then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(SHELL).then((c) => c.put(e.request, copia)); }
        return r;
      }).catch(() => enCache);
      return enCache || red;
    })
  );
});

// ---- configuración enviada por la app (alerta + ids ya vistos)
async function leerCfg() {
  const r = await (await caches.open(CFG)).match("cfg.json");
  return r ? r.json() : { alerta: null, vistos: [] };
}
async function guardarCfg(cfg) {
  await (await caches.open(CFG)).put("cfg.json", new Response(JSON.stringify(cfg), { headers: { "Content-Type": "application/json" } }));
}

self.addEventListener("message", (e) => {
  if (e.data?.tipo === "config") e.waitUntil(guardarCfg({ alerta: e.data.alerta, vistos: e.data.vistos }));
});

const sinAcentos = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
function cumpleAlerta(c, a) {
  if (!a) return false;
  if (!["Plazas", "Bolsa de trabajo"].includes(c.tipo)) return false;
  if (!a.bolsas && c.tipo === "Bolsa de trabajo") return false;
  if (a.prov && c.provincia !== a.prov) return false;
  if (a.grupos?.length && !(c.grupos || []).some((g) => a.grupos.includes(g))) return false;
  const pal = (a.palabras || "").split(",").map((s) => sinAcentos(s.trim())).filter(Boolean);
  if (pal.length) {
    const h = sinAcentos(`${c.titulo} ${c.plaza} ${c.organismo} ${c.municipio} ${c.resumen} ${(c.etiquetas || []).join(" ")}`);
    if (!pal.some((p) => h.includes(p))) return false;
  }
  return true;
}

async function revisar() {
  const cfg = await leerCfg();
  if (!cfg.alerta || !cfg.vistos?.length) return;
  const datos = await fetch("data/convocatorias.json", { cache: "no-cache" }).then((r) => r.json());
  const vistos = new Set(cfg.vistos);
  const nuevas = datos.filter((c) => !vistos.has(c.id) && cumpleAlerta(c, cfg.alerta));
  await guardarCfg({ ...cfg, vistos: datos.map((c) => c.id) });
  if (!nuevas.length) return;
  const sitio = (c) => (c.municipio || c.organismo).split("/")[0];
  if (nuevas.length === 1) {
    const c = nuevas[0];
    await self.registration.showNotification(`Nueva: ${sitio(c)}`, {
      body: `${c.plaza || c.titulo.slice(0, 100)}${c.plazo?.fin ? ` · hasta ${c.plazo.fin.split("-").reverse().join("/")}` : ""}`,
      icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: c.id, data: { id: c.id },
    });
  } else {
    await self.registration.showNotification(`${nuevas.length} convocatorias nuevas para ti`, {
      body: nuevas.slice(0, 4).map((c) => `• ${(c.plaza || c.titulo).slice(0, 50)} (${sitio(c)})`).join("\n"),
      icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: "varias",
    });
  }
}

self.addEventListener("periodicsync", (e) => {
  if (e.tag === "revisar-convocatorias") e.waitUntil(revisar());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const id = e.notification.data?.id;
  const destino = id ? `./#/c/${encodeURIComponent(id)}` : "./";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ws) => {
      const w = ws[0];
      if (w) { w.focus(); if (id) w.postMessage({ abrir: id }); return; }
      return self.clients.openWindow(destino);
    })
  );
});
