// Toolkit del testing masivo de Nexo (app del atleta). SOLO LECTURA contra producción:
// cada contexto aborta toda petición no-GET y cuenta los intentos (= escrituras que la UI dispararía).
// Lo usan p0-smoke … p5-multitarea (mismo directorio). Playwright se carga del repo del atleta.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const ATLETA = process.env.ATLETA_DIR || "C:/Users/migue/Desktop/entrenos-atleta";
const require = createRequire(ATLETA + "/package.json");
export const pw = require("playwright");
export const BASE = process.env.BASE_URL || "http://localhost:3000";
export const OUT = path.resolve(import.meta.dirname, "out");
export const CAPT = path.resolve(import.meta.dirname, "../../docs/qa/capturas");
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(CAPT, { recursive: true });

// Copia de trabajo de la sesión: el proxy rota el refresh-token; no tocamos el original.
export function sesion(nombre = "atleta-prueba") {
  const src = `${ATLETA}/tests/.auth/${nombre}.json`;
  const dst = path.join(OUT, `sesion-${nombre}.json`);
  fs.copyFileSync(src, dst);
  return dst;
}

export const RUTAS_AUTH = [
  "/", "/actividades", "/ajustes", "/ajustes/borrar-cuenta", "/ajustes/disponibilidad", "/ajustes/tiempo",
  "/analitica", "/calendario", "/coach", "/donde-entrenar", "/grupo", "/integraciones", "/objetivos", "/zonas",
];
export const RUTAS_PUBLICAS = ["/login", "/recuperar", "/alta", "/auth/enlace", "/cuenta-borrada", "/poner-contrasena", "/poner-contrasena/listo", "/privacidad", "/sin-vincular", "/terminos"];

export const HOSTILES = [
  "'; DROP TABLE atletas;-- ", "<script>alert(1)</script>", "<img src=x onerror=alert(1)>", "{{7*7}} ${7*7} %s %n",
  "😀🏊‍♀️🚴‍♂️🏃🇪🇸👨‍👩‍👧‍👦".repeat(20), "A".repeat(5000), "\u202Eevil\u0000null\u200B", "../../../etc/passwd", "-1e999", "NaN", "  ",
];

export function nuevoRegistro(tag) {
  return { tag, writes: [], pageerrors: [], consoleErrors: [], http: [], reqFailed: [], navs: 0, notas: [] };
}

const ABORT_RX = /Failed to fetch|NetworkError|Load failed|aborted|net::ERR_FAILED|ERR_ABORTED|ERR_BLOCKED_BY_CLIENT|access control checks|WebSocket is closed/i;
export const esArtefactoAbort = (t) => ABORT_RX.test(t || "");

// Instala guarda de solo lectura + colectores en un contexto. Devuelve el registro.
export async function proteger(ctx, rec, { bloquearApiExterna = true } = {}) {
  await ctx.route("**/*", (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const m = req.method();
    const local = u.origin === BASE;
    // Firmar una URL de Storage es una LECTURA (POST /storage/v1/object/sign/...): se deja pasar.
    if (m === "POST" && /\/storage\/v1\/object\/sign\//.test(u.pathname)) return route.continue();
    if (m !== "GET" && m !== "HEAD" && m !== "OPTIONS") {
      const id = req.headers()["next-action"];
      rec.writes.push({ m, host: u.host, url: u.pathname, action: id ? "server-action:" + id.slice(0, 12) : "fetch/form", from: (req.frame()?.page()?.url() || "").replace(BASE, ""), body: (req.postData() || "").slice(0, 120), t: Date.now() });
      return route.abort("blockedbyclient");
    }
    if (!local) {
      if (/fonts\.(gstatic|googleapis)\.com/.test(u.host)) return route.continue();
      return route.abort("blockedbyclient");
    }
    if (bloquearApiExterna && /^\/(api\/intervals-icu|auth\/confirm)/.test(u.pathname) && req.isNavigationRequest()) return route.abort("blockedbyclient");
    return route.continue();
  });
  const wire = (page) => {
    page.on("pageerror", (e) => rec.pageerrors.push({ msg: String(e.message || e).slice(0, 300), url: page.url() }));
    page.on("console", (m) => { if (m.type() === "error") rec.consoleErrors.push({ msg: m.text().slice(0, 300), url: page.url() }); });
    page.on("response", (r) => { const u = new URL(r.url()); if (u.origin === BASE && r.status() >= 400) rec.http.push({ s: r.status(), url: u.pathname + u.search.slice(0, 80), from: page.url().replace(BASE, "") }); });
    page.on("requestfailed", (r) => { const u = new URL(r.url()); if (u.origin === BASE) rec.reqFailed.push({ url: u.pathname, err: r.failure()?.errorText, m: r.method() }); });
    page.on("framenavigated", (f) => { if (f === page.mainFrame()) rec.navs++; });
    page.on("dialog", (d) => d.dismiss().catch(() => {}));
  };
  ctx.pages().forEach(wire);
  ctx.on("page", wire);
  return rec;
}

export async function contexto(browser, { storage, viewport = { width: 390, height: 844 }, extra = {}, rec, sw = "block", noStorage = false, persist = true }) {
  const ctx = await browser.newContext({
    storageState: noStorage ? undefined : storage, viewport, hasTouch: true, isMobile: browser.browserType().name() === "chromium",
    serviceWorkers: sw, acceptDownloads: false, locale: "es-ES", ...extra,
  });
  if (rec) await proteger(ctx, rec);
  // El tutorial de primera vez (dialog modal + navegación forzada a «/») secuestra los deep links; su «visto» vive
  // en localStorage. Por defecto lo damos por visto (TOUR=1 para probar el primer arranque).
  if (!process.env.TOUR) await ctx.addInitScript(() => { try { localStorage.setItem("entrenos:tutorial-visto:v2", "e2e"); } catch {} });
  // LECCIÓN (9-nov): el access-token de Nexo caduca en minutos y el refresh-token rota; reutilizar un fichero de
  // sesión «congelado» en contextos sucesivos dispara la detección de reutilización y REVOCA la sesión entera.
  // Por eso cada contexto vuelca su storageState al fichero (cada 15 s y al cerrar). Solo se usa en SERIE.
  if (persist && !noStorage && storage) {
    // OJO: no volcar un estado SIN cookie de sesión (un refresh fallido offline/3G la borra y destruiríamos la sesión buena)
    const guarda = async () => { try { const st = await ctx.storageState(); if (st.cookies.some((c) => /auth-token/.test(c.name) && c.value)) fs.writeFileSync(storage, JSON.stringify(st)); } catch {} };
    const iv = setInterval(guarda, 15000); iv.unref?.();
    const cierra = ctx.close.bind(ctx);
    ctx.close = async (o) => { clearInterval(iv); await guarda(); return cierra(o); };
  }
  return ctx;
}

export async function lanzar(nombre) { return pw[nombre].launch({ headless: true }); }

// Diagnóstico de la pantalla: en blanco / error boundary / not-found.
export async function estadoPantalla(page) {
  return page.evaluate(() => {
    const t = (document.body?.innerText || "").trim();
    return {
      len: t.length, blank: t.length < 5,
      errorBoundary: /Algo ha fallado|Application error|Something went wrong|This page couldn.t load|Unhandled Runtime Error/i.test(t),
      notFound: /404|no se ha encontrado|no encontrada|This page could not be found/i.test(t.slice(0, 600)),
      title: document.title, h1: document.querySelector("h1")?.innerText?.slice(0, 80) || "",
      sinPlaceholder: /undefined|NaN|\[object Object\]|Invalid Date/.test(t), overflowX: document.documentElement.scrollWidth > innerWidth + 1,
    };
  }).catch((e) => ({ err: String(e) }));
}

export async function foto(page, nombre) {
  const f = path.join(CAPT, `mas-${nombre}.png`);
  await page.screenshot({ path: f, fullPage: false }).catch(() => {});
  return path.basename(f);
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function guardar(nombre, obj) { fs.writeFileSync(path.join(OUT, nombre + ".json"), JSON.stringify(obj, null, 1)); }
export function resumen(rec) {
  return { tag: rec.tag, writes: rec.writes.length, pageerrors: rec.pageerrors.length, consoleErrors: rec.consoleErrors.length, http: rec.http.length, reqFailed: rec.reqFailed.length, navs: rec.navs };
}
export function dedupe(arr, key = (x) => x.msg || x.url) {
  const m = new Map();
  for (const x of arr) { const k = key(x); const e = m.get(k); if (e) e.n++; else m.set(k, { ...x, n: 1 }); }
  return [...m.values()];
}
