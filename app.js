/* Oposiciones CV: PWA sin dependencias. */
"use strict";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const HOY = new Date(); HOY.setHours(0, 0, 0, 0);
const DIA = 86400000;

const LS = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};

let DATOS = [];
let META = {};
let favs = new Set(LS.get("favs", []));
let vistos = new Set(LS.get("vistos", []));
let primeraVisita = !localStorage.getItem("vistos");
let vistaPrevia = "lista";

// Todos los filtros son opcionales: vacío = cualquiera.
const VACIO = { q: "", prov: "", mun: "", tipo: "", grupo: "", estado: "", sector: "", fuente: "", orden: "relevancia" };
const CAMPOS = { q: "#q", prov: "#f-prov", mun: "#f-mun", tipo: "#f-tipo", grupo: "#f-grupo", estado: "#f-estado", sector: "#f-sector", fuente: "#f-fuente", orden: "#f-orden" };
const filtros = { ...VACIO, ...LS.get("filtros2", {}) };

// ---------------------------------------------------------------- utilidades
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sinAcentos = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const fecha = (iso) => iso ? new Date(iso + "T00:00:00") : null;
const fmt = (iso) => iso ? fecha(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" }) : "";

function estado(c) {
  const p = c.plazo || {};
  if (p.fin) {
    const dias = Math.round((fecha(p.fin) - HOY) / DIA);
    if (dias < 0) return { k: "cerrada", txt: "Plazo cerrado", dias };
    if (dias <= 3) return { k: "urgente", txt: dias === 0 ? "Cierra hoy" : `Quedan ${dias} día${dias > 1 ? "s" : ""}`, dias };
    return { k: "abierta", txt: `Abierta · quedan ${dias} días`, dias };
  }
  const antig = Math.round((HOY - fecha(c.fecha)) / DIA);
  if (p.desde === "BOE" || p.desde === "BOP") {
    if (antig > 120) return { k: "cerrada", txt: "Sin novedades", dias: -1 };
    return { k: "pendiente", txt: `Pendiente de ${p.desde}${p.dias ? ` · ${p.dias} días ${p.habiles === false ? "naturales" : "hábiles"}` : ""}`, dias: 999 };
  }
  if (antig > 45) return { k: "cerrada", txt: "Ver bases", dias: -1 };
  return { k: "sin", txt: "Plazo: ver bases", dias: 500 };
}

function titular(c) {
  if (c.plaza && c.plaza.length > 3) return c.plaza.charAt(0).toUpperCase() + c.plaza.slice(1);
  return c.titulo.replace(/^(RESOLUCI[OÓ]N|ANUNCIO|EDICTO|ORDEN)[^,]*,\s*/i, "").replace(/^(del|de la|de) [^,]+, /i, "");
}
const lugar = (c) => c.municipio ? `${c.municipio.split("/")[0]}` : c.organismo;

// Cada campo rellenado restringe; los vacíos no filtran nada.
function encaja(c, f) {
  const e = estado(c);
  if (f.estado === "abiertas" && !["abierta", "urgente", "pendiente", "sin"].includes(e.k)) return false;
  if (f.estado === "abierta" && !["abierta", "urgente"].includes(e.k)) return false;
  if (f.estado === "pendiente" && e.k !== "pendiente") return false;
  if (f.estado === "cerrada" && e.k !== "cerrada") return false;
  if (f.prov && c.provincia !== f.prov) return false;
  if (f.fuente && !c.fuentes.some((x) => x.boletin === f.fuente)) return false;
  if (f.tipo === "Otros" && ["Plazas", "Bolsa de trabajo", "Provisión de puestos", "Oferta de empleo (OEP)", "Trámite", "Corrección"].includes(c.tipo)) return false;
  if (f.tipo && f.tipo !== "Otros" && c.tipo !== f.tipo) return false;
  if (f.grupo && !(c.grupos || []).includes(f.grupo)) return false;
  if (f.sector && !(c.etiquetas || []).includes(f.sector)) return false;
  if (f.mun) {
    const h = sinAcentos(`${c.municipio} ${c.organismo}`);
    if (!h.includes(sinAcentos(f.mun.trim()))) return false;
  }
  if (f.q) {
    const h = sinAcentos(`${c.titulo} ${c.plaza} ${c.organismo} ${c.municipio} ${c.resumen} ${(c.etiquetas || []).join(" ")}`);
    if (!sinAcentos(f.q).split(/[\s,]+/).filter(Boolean).every((w) => h.includes(w))) return false;
  }
  return true;
}

const RANGO = { urgente: 0, abierta: 0, pendiente: 1, sin: 2, cerrada: 3 };

// ---------------------------------------------------------------- render
function tarjeta(c) {
  const e = estado(c);
  const fuentes = [...new Set(c.fuentes.map((f) => f.boletin))].join(" + ");
  const nuevo = !primeraVisita && !vistos.has(c.id);
  return `<li class="item e-${e.k}" data-id="${esc(c.id)}">
    <button class="fav ${favs.has(c.id) ? "on" : ""}" data-fav="${esc(c.id)}" aria-label="Guardar">${favs.has(c.id) ? "★" : "☆"}</button>
    <div class="cab">
      ${nuevo ? '<span class="badge nuevo">Nueva</span>' : ""}
      <span class="badge b-${e.k}">${esc(e.txt)}</span>
      <span class="badge">${esc(c.tipo)}</span>
      ${(c.grupos || []).map((g) => `<span class="badge">${esc(g)}</span>`).join("")}
    </div>
    <div class="plaza">${esc(titular(c))}</div>
    <div class="org">${esc(lugar(c))}${c.provincia && c.provincia !== "Comunitat Valenciana" ? ` · ${esc(c.provincia)}` : ""}</div>
    <div class="pie">
      ${c.plazas ? `<span>${c.plazas} plaza${c.plazas > 1 ? "s" : ""}</span>` : ""}
      ${c.sistema ? `<span>${esc(c.sistema.join(", "))}</span>` : ""}
      ${c.plazo?.fin ? `<span>Hasta ${fmt(c.plazo.fin)}</span>` : ""}
      <span>${esc(fuentes)} ${fmt(c.fecha)}</span>
    </div>
  </li>`;
}

function leerFormulario() {
  for (const [k, sel] of Object.entries(CAMPOS)) filtros[k] = $(sel).value.trim();
  LS.set("filtros2", filtros);
}

function ordenar(res) {
  const o = filtros.orden;
  if (o === "fecha") return res.sort((a, b) => b.fecha.localeCompare(a.fecha));
  if (o === "fin") return res.sort((a, b) => {
    const ea = estado(a), eb = estado(b);
    return (ea.dias < 0) - (eb.dias < 0) || ea.dias - eb.dias || b.fecha.localeCompare(a.fecha);
  });
  return res.sort((a, b) => {
    const ea = estado(a), eb = estado(b);
    return RANGO[ea.k] - RANGO[eb.k] || (RANGO[ea.k] === 0 ? ea.dias - eb.dias : 0) || b.fecha.localeCompare(a.fecha);
  });
}

function resumenFiltros() {
  const n = { q: "palabra", prov: "provincia", mun: "municipio", tipo: "tipo", grupo: "grupo", estado: "plazo", sector: "sector", fuente: "fuente" };
  const activos = Object.keys(n).filter((k) => filtros[k]);
  return activos.length ? activos.map((k) => {
    const sel = $(CAMPOS[k]);
    const txt = sel.tagName === "SELECT" ? sel.selectedOptions[0].textContent : filtros[k];
    return `<button type="button" class="chip on" data-quitar="${k}" title="Quitar">${esc(txt)} ✕</button>`;
  }).join("") : "";
}

function pintarLista() {
  const res = ordenar(DATOS.filter((c) => encaja(c, filtros)));
  const abiertas = res.filter((c) => ["abierta", "urgente"].includes(estado(c).k)).length;
  $("#contador").innerHTML = `<b>${res.length}</b> resultado${res.length === 1 ? "" : "s"}` +
    (abiertas ? ` · <span class="verde">${abiertas} con plazo abierto</span>` : "") +
    `<span class="activos">${resumenFiltros()}</span>`;
  $("#lista").innerHTML = res.length ? res.slice(0, 500).map(tarjeta).join("")
    : `<li class="vacio">No hay convocatorias que cumplan todo lo que has puesto.<br>Prueba a quitar algún campo.</li>`;
}

function buscar(ev) {
  ev?.preventDefault();
  $("#q").blur(); $("#f-mun").blur();
  leerFormulario();
  pintarLista();
  $(".barra-resultados").scrollIntoView({ behavior: "smooth", block: "start" });
}

function limpiar() {
  Object.assign(filtros, VACIO, { orden: filtros.orden });
  for (const [k, sel] of Object.entries(CAMPOS)) $(sel).value = filtros[k];
  LS.set("filtros2", filtros);
  pintarLista();
}

function rellenarMunicipios() {
  const nombres = [...new Set(DATOS.map((c) => c.municipio ? c.municipio.split("/")[0] : c.organismo))].sort((a, b) => a.localeCompare(b, "es"));
  $("#lista-mun").innerHTML = nombres.map((n) => `<option value="${esc(n)}">`).join("");
}

function pintarFavs() {
  const res = DATOS.filter((c) => favs.has(c.id)).sort((a, b) => estado(a).dias - estado(b).dias);
  $("#lista-favs").innerHTML = res.length ? res.map(tarjeta).join("") : `<li class="vacio">Aún no has guardado ninguna.</li>`;
}

function pintarDetalle(id) {
  const c = DATOS.find((x) => x.id === id);
  if (!c) { location.hash = ""; return; }
  const e = estado(c);
  const fila = (k, v) => v ? `<dt>${k}</dt><dd>${v}</dd>` : "";
  $("#vista-detalle").innerHTML = `<div class="detalle">
    <button class="volver" id="volver">‹ Volver</button>
    <div class="cab"><span class="badge b-${e.k}">${esc(e.txt)}</span> <span class="badge">${esc(c.tipo)}</span></div>
    <h2>${esc(titular(c))}</h2>
    <p class="org">${esc(c.organismo)}${c.provincia ? ` · ${esc(c.provincia)}` : ""}</p>
    ${c.plazo?.fin ? `<p class="plazo-grande">Fin de plazo: ${fmt(c.plazo.fin)}</p>` : ""}
    <dl class="datos">
      ${fila("Plazas", c.plazas)}
      ${fila("Grupo", esc((c.grupos || []).join(", ")))}
      ${fila("Sistema", esc((c.sistema || []).join(", ")))}
      ${fila("Turno", esc((c.turnos || []).join(", ")))}
      ${fila("Vínculo", esc(c.vinculo))}
      ${fila("Plazo", esc(c.plazo?.dias ? `${c.plazo.dias} días ${c.plazo.habiles === false ? "naturales" : "hábiles"} desde ${c.plazo.desde || "la publicación"}` : ""))}
      ${c.fuentes.map((f) => fila(esc(f.boletin), `<a href="${esc(f.url)}" target="_blank" rel="noopener">${fmt(f.fecha)}</a>${f.pdf ? ` · <a href="${esc(f.pdf)}" target="_blank" rel="noopener">PDF</a>` : ""}`)).join("")}
    </dl>
    <div class="acciones">
      <a class="boton" href="${esc(c.fuentes[c.fuentes.length - 1].url)}" target="_blank" rel="noopener">Ver anuncio oficial</a>
      <button class="boton secundario" data-fav="${esc(c.id)}">${favs.has(c.id) ? "★ Guardada" : "☆ Guardar"}</button>
      ${c.plazo?.fin ? `<button class="boton secundario" id="btn-ics">📅 Al calendario</button>` : ""}
      <button class="boton secundario" id="btn-compartir">Compartir</button>
    </div>
    <h3 style="margin-top:16px">Título oficial</h3>
    <p class="resumen">${esc(c.titulo)}</p>
    ${c.resumen ? `<h3>Extracto</h3><p class="resumen">${esc(c.resumen)}…</p>` : ""}
    ${c.plazo?.texto ? `<p class="resumen"><b>Texto del plazo:</b> «${esc(c.plazo.texto)}»</p>` : ""}
    <p class="aviso-legal">Datos extraídos automáticamente de los boletines oficiales. La fecha de fin de plazo es una estimación: compruébala en las bases.</p>
  </div>`;
  $("#volver").onclick = () => history.length > 1 ? history.back() : (location.hash = "");
  const ics = $("#btn-ics"); if (ics) ics.onclick = () => descargarICS(c);
  $("#btn-compartir").onclick = () => compartir(c);
}

// ---------------------------------------------------------------- navegación
function mostrar(vista) {
  $$(".vista").forEach((v) => (v.hidden = v.id !== `vista-${vista}`));
  $$(".tabs button").forEach((b) => b.classList.toggle("activa", b.dataset.vista === vista));
  if (vista !== "detalle") vistaPrevia = vista;
  if (vista === "favs") pintarFavs();
  if (vista === "lista") pintarLista();
  window.scrollTo(0, 0);
}

function rutar() {
  const m = location.hash.match(/^#\/c\/(.+)$/);
  if (m) { pintarDetalle(decodeURIComponent(m[1])); mostrar("detalle"); }
  else if (location.hash === "#/avisos") mostrar("avisos");
  else if (location.hash === "#/favs") mostrar("favs");
  else mostrar("lista");
}

// ---------------------------------------------------------------- acciones
function toggleFav(id) {
  favs.has(id) ? favs.delete(id) : favs.add(id);
  LS.set("favs", [...favs]);
  $$(`[data-fav="${CSS.escape(id)}"]`).forEach((b) => {
    const on = favs.has(id);
    b.classList.toggle("on", on);
    b.textContent = b.classList.contains("fav") ? (on ? "★" : "☆") : (on ? "★ Guardada" : "☆ Guardar");
  });
  if (!$("#vista-favs").hidden) pintarFavs();
}

function descargarICS(c) {
  const d = c.plazo.fin.replace(/-/g, "");
  const fin = new Date(fecha(c.plazo.fin).getTime() + DIA).toISOString().slice(0, 10).replace(/-/g, "");
  const aviso = "BEGIN:VALARM\r\nTRIGGER:-P3D\r\nACTION:DISPLAY\r\nDESCRIPTION:Cierra el plazo en 3 días\r\nEND:VALARM\r\n";
  const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//oposiciones-cv//ES\r\nBEGIN:VEVENT\r\nUID:${c.id}@oposiciones-cv\r\n` +
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z\r\nDTSTART;VALUE=DATE:${d}\r\nDTEND;VALUE=DATE:${fin}\r\n` +
    `SUMMARY:Fin plazo: ${titular(c).slice(0, 80)} (${lugar(c)})\r\nURL:${c.fuentes[0].url}\r\n${aviso}END:VEVENT\r\nEND:VCALENDAR\r\n`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  a.download = `plazo-${c.id}.ics`;
  a.click();
}

async function compartir(c) {
  const url = `${location.origin}${location.pathname}#/c/${encodeURIComponent(c.id)}`;
  const text = `${titular(c)} · ${lugar(c)}${c.plazo?.fin ? ` · hasta ${fmt(c.plazo.fin)}` : ""}`;
  if (navigator.share) { try { await navigator.share({ title: "Oposición", text, url }); } catch { /* cancelado */ } }
  else { await navigator.clipboard.writeText(`${text}\n${url}`); alert("Enlace copiado"); }
}

// ---------------------------------------------------------------- alertas
const alertaPorDefecto = { palabras: "", prov: "", grupos: [], bolsas: true };
let alerta = LS.get("alerta", null);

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

function cargarFormAlerta() {
  const a = alerta || alertaPorDefecto;
  $("#a-palabras").value = a.palabras;
  $("#a-prov").value = a.prov;
  $$(".grupos input").forEach((i) => (i.checked = a.grupos.includes(i.value)));
  $("#a-bolsas").checked = a.bolsas;
}

async function guardarAlerta() {
  alerta = {
    palabras: $("#a-palabras").value, prov: $("#a-prov").value,
    grupos: $$(".grupos input:checked").map((i) => i.value), bolsas: $("#a-bolsas").checked,
  };
  LS.set("alerta", alerta);
  await sincronizarSW();
  const n = DATOS.filter((c) => cumpleAlerta(c, alerta) && ["abierta", "urgente", "pendiente", "sin"].includes(estado(c).k)).length;
  alert(`Alerta guardada. Ahora mismo encajan ${n} convocatorias abiertas.`);
}

// El service worker guarda la alerta y los ids vistos para avisar en segundo plano.
async function sincronizarSW() {
  const reg = await navigator.serviceWorker?.ready;
  reg?.active?.postMessage({ tipo: "config", alerta, vistos: DATOS.map((c) => c.id) });
}

function textoNotif() {
  const t = $("#txt-notif"), b = $("#btn-notif"), p = $("#btn-probar");
  if (!("Notification" in window)) {
    t.textContent = /iPhone|iPad/.test(navigator.userAgent)
      ? "En iPhone, primero añade la app a la pantalla de inicio (Compartir → Añadir a pantalla de inicio) y ábrela desde allí."
      : "Este navegador no admite notificaciones.";
    b.hidden = true; return;
  }
  const perm = Notification.permission;
  if (perm === "granted") {
    t.textContent = "Activadas. Al abrir la app (y en segundo plano, si tu móvil lo permite) te avisaremos de las convocatorias nuevas que encajen con tu alerta. Para avisos instantáneos con la app cerrada, usa ntfy.";
    b.hidden = true; p.hidden = false;
  } else if (perm === "denied") {
    t.textContent = "Las notificaciones están bloqueadas. Actívalas en los ajustes del navegador para esta web.";
    b.hidden = true;
  } else {
    t.textContent = "Recibe un aviso en el móvil cuando aparezca una convocatoria que encaje con tu alerta.";
  }
}

async function activarNotif() {
  const r = await Notification.requestPermission();
  if (r === "granted") {
    const reg = await navigator.serviceWorker.ready;
    try {
      if ("periodicSync" in reg) await reg.periodicSync.register("revisar-convocatorias", { minInterval: 6 * 3600 * 1000 });
    } catch { /* no disponible: solo avisos al abrir */ }
    await sincronizarSW();
  }
  textoNotif();
}

async function notificar(titulo, cuerpo, id) {
  const reg = await navigator.serviceWorker?.ready;
  if (reg && Notification.permission === "granted")
    reg.showNotification(titulo, { body: cuerpo, icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: id || "op", data: { id } });
}

function avisarNuevas() {
  if (primeraVisita) return;
  const nuevas = DATOS.filter((c) => !vistos.has(c.id) && cumpleAlerta(c, alerta));
  if (!nuevas.length) return;
  if (nuevas.length === 1) {
    const c = nuevas[0];
    notificar(`Nueva: ${lugar(c)}`, `${titular(c)}${c.plazo?.fin ? ` · hasta ${fmt(c.plazo.fin)}` : ""}`, c.id);
  } else {
    notificar(`${nuevas.length} convocatorias nuevas para ti`, nuevas.slice(0, 4).map((c) => `• ${titular(c).slice(0, 50)} (${lugar(c)})`).join("\n"));
  }
}

function pintarNtfy() {
  const t = META.ntfy_topic;
  if (!t) { $("#tarjeta-ntfy").hidden = true; return; }
  const canales = [
    [t, "Todas"], [`${t}-valencia`, "Valencia"], [`${t}-alicante`, "Alicante"], [`${t}-castellon`, "Castellón"],
    [`${t}-comunitat-valenciana`, "Generalitat"], [`${t}-bolsa-de-trabajo`, "Solo bolsas"],
  ];
  $("#ntfy-canales").innerHTML = canales.map(([c, n]) =>
    `<a class="chip" href="https://ntfy.sh/${c}" target="_blank" rel="noopener" title="${c}">${n}</a>`).join("") +
    `<p class="ayuda" style="width:100%">En la app ntfy pulsa «+» y escribe el nombre del canal, por ejemplo <code>${esc(t)}-valencia</code>.</p>`;
}

// ---------------------------------------------------------------- arranque
// Red primero; si no hay conexión, la última copia guardada.
async function leerDatos(ruta) {
  const cache = "caches" in window ? await caches.open("datos") : null;
  try {
    let texto, error;
    for (let intento = 0; intento < 3 && texto === undefined; intento++) {  // reintenta si la conexión se corta
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 20000);
        const r = await fetch(ruta, { cache: "no-cache", signal: ctl.signal });
        if (!r.ok) throw new Error(r.status);
        texto = await r.text();
        clearTimeout(t);
        JSON.parse(texto);
      } catch (e) { error = e; texto = undefined; }
    }
    if (texto === undefined) throw error;
    cache?.put(ruta, new Response(texto, { headers: { "Content-Type": "application/json" } }));
    return JSON.parse(texto);
  } catch (e) {
    const guardado = await cache?.match(ruta);
    if (!guardado) throw e;
    $("#estado-datos").dataset.offline = "1";
    return guardado.json();
  }
}

async function cargar() {
  try {
    const [d, m] = await Promise.all([leerDatos("data/convocatorias.json"), leerDatos("data/meta.json").catch(() => ({}))]);
    DATOS = d; META = m;
    const act = META.actualizado ? new Date(META.actualizado) : null;
    $("#estado-datos").textContent = act
      ? `Actualizado ${act.toLocaleDateString("es-ES", { day: "numeric", month: "short" })} ${act.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })} · ${(META.fuentes || ["BOE", "DOGV"]).length} fuentes`
      : "BOE · DOGV · BOP · webs";
    if ($("#estado-datos").dataset.offline) $("#estado-datos").textContent = "Sin conexión: mostrando datos guardados";
  } catch {
    $("#estado-datos").textContent = "No se pudieron cargar los datos";
    rutar();
    $("#lista").innerHTML = `<li class="vacio">No se pudieron descargar las convocatorias.<br><button class="boton" onclick="location.reload()">Reintentar</button></li>`;
    $("#contador").textContent = "";
    return;
  }
  pintarNtfy();
  rellenarMunicipios();
  avisarNuevas();
  rutar();
  // marca como vistas al salir, para que «Nueva» dure toda la visita
  const marcar = () => { if (DATOS.length) { LS.set("vistos", DATOS.map((c) => c.id)); sincronizarSW(); } };
  addEventListener("pagehide", marcar);
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && marcar());
}

function iniciar() {
  for (const [k, sel] of Object.entries(CAMPOS)) $(sel).value = filtros[k];
  $("#buscador").onsubmit = buscar;
  $("#btn-limpiar").onclick = limpiar;
  $("#f-orden").onchange = () => { filtros.orden = $("#f-orden").value; LS.set("filtros2", filtros); pintarLista(); };

  document.addEventListener("click", (ev) => {
    const fav = ev.target.closest("[data-fav]");
    if (fav) { ev.stopPropagation(); toggleFav(fav.dataset.fav); return; }
    const quitar = ev.target.closest("[data-quitar]");
    if (quitar) { const k = quitar.dataset.quitar; filtros[k] = ""; $(CAMPOS[k]).value = ""; LS.set("filtros2", filtros); pintarLista(); return; }
    const item = ev.target.closest(".item");
    if (item) location.hash = `#/c/${encodeURIComponent(item.dataset.id)}`;
  });
  $$(".tabs button").forEach((b) => (b.onclick = () => {
    location.hash = b.dataset.vista === "lista" ? "" : `#/${b.dataset.vista}`;
  }));
  addEventListener("hashchange", rutar);

  cargarFormAlerta();
  $("#btn-guardar-alerta").onclick = guardarAlerta;
  $("#btn-notif").onclick = activarNotif;
  $("#btn-probar").onclick = () => notificar("Oposiciones CV", "Así te llegarán los avisos de convocatorias nuevas.");
  textoNotif();

  let promptInstalar;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); promptInstalar = e; $("#btn-instalar").hidden = false; });
  $("#btn-instalar").onclick = async () => { promptInstalar?.prompt(); $("#btn-instalar").hidden = true; };

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js");
    navigator.serviceWorker.addEventListener("message", (e) => { if (e.data?.abrir) location.hash = `#/c/${encodeURIComponent(e.data.abrir)}`; });
  }
  cargar();
}

iniciar();
