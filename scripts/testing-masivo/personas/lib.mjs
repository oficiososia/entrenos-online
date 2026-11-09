// Arnés común del testing masivo POR PERSONAS de Nexo. SOLO LECTURA: todo lo que no es GET se aborta.
// (Vive en personas/ para no pisar el toolkit de ../lib.mjs.)
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const ATLETA = "C:/Users/migue/Desktop/entrenos-atleta";
const require = createRequire(ATLETA + "/package.json");
export const { chromium } = require("playwright");
export const AXE = fs.readFileSync(ATLETA + "/node_modules/axe-core/axe.min.js", "utf8");
export const BASE = "http://localhost:3000";
export const CAP = "C:/Users/migue/Desktop/entrenos-online/docs/qa/capturas";
export const OUT = "C:/Users/migue/Desktop/entrenos-online/scripts/testing-masivo/personas/out";
fs.mkdirSync(OUT, { recursive: true });
export const HOY = new Date().toISOString().slice(0, 10);
export const RUTAS = ["/", "/calendario", `/calendario/dia/${HOY}`, "/coach", "/analitica", "/zonas", "/objetivos", "/actividades", "/grupo", "/ajustes", "/ajustes/disponibilidad", "/ajustes/tiempo", "/integraciones", "/donde-entrenar", `/tiempo/${HOY}`, "/privacidad", "/ajustes/borrar-cuenta"];
export const slug = (r) => (r === "/" ? "hoy" : r.replace(/^\//, "").replace(/[\/]/g, "_").replace(/\d{4}-\d\d-\d\d/, "fecha"));

export async function nuevoContexto(browser, { auth = "atleta-prueba", sinLocal = false, ...opts } = {}) {
  let storageState;
  if (auth) {
    const st = JSON.parse(fs.readFileSync(`${ATLETA}/tests/.auth/${auth}.json`, "utf8"));
    if (sinLocal) st.origins = [];
    const dst = path.join(OUT, `ses-${auth}-${Date.now()}.json`);
    fs.writeFileSync(dst, JSON.stringify(st));
    storageState = dst;
  }
  const ctx = await browser.newContext({ storageState, locale: "es-ES", timezoneId: "Europe/Madrid", ...opts });
  if (!sinLocal) await ctx.addInitScript(() => { try { localStorage.setItem("entrenos:tutorial-visto:v2", "1"); localStorage.setItem("entrenos:reloj-ahora-no", String(Date.now())); } catch {} });
  const bloqueadas = [];
  await ctx.route("**/*", (r) => {
    const m = r.request().method();
    if (m === "GET" || m === "HEAD" || m === "OPTIONS") return r.continue();
    bloqueadas.push(`${m} ${r.request().url()}`);
    return r.abort();
  });
  ctx.bloqueadas = bloqueadas;
  return ctx;
}

export async function ir(page, ruta, espera = 1500) {
  const errs = [];
  const f = (m) => m.type() === "error" && errs.push(m.text().slice(0, 160));
  page.on("console", f);
  const t0 = Date.now();
  let status = null;
  try { const r = await page.goto(BASE + ruta, { waitUntil: "domcontentloaded", timeout: 45000 }); status = r?.status(); } catch (e) { status = "ERR " + e.message.slice(0, 80); }
  await page.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
  await page.waitForTimeout(espera);
  page.off("console", f);
  return { status, ms: Date.now() - t0, url: page.url().replace(BASE, ""), errs };
}

export async function medir(page) {
  return page.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
    const nombre = (e) => (e.getAttribute("aria-label") || e.innerText || e.getAttribute("title") || e.value || e.querySelector?.("img")?.alt || "").trim().replace(/\s+/g, " ").slice(0, 50);
    const inter = [...document.querySelectorAll("a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=tab],[role=radio],[role=switch]")].filter(vis);
    const peq = inter.filter((e) => { const r = e.getBoundingClientRect(); return r.width < 44 || r.height < 44; })
      .map((e) => { const r = e.getBoundingClientRect(); return `${e.tagName.toLowerCase()} "${nombre(e)}" ${Math.round(r.width)}x${Math.round(r.height)}`; });
    const sinNombre = inter.filter((e) => !nombre(e) && !(e.id && document.querySelector(`label[for="${e.id}"]`)) && !e.closest("label")).map((e) => e.outerHTML.slice(0, 90));
    const minis = []; let nMini = 0;
    document.querySelectorAll("body *").forEach((e) => {
      if (!vis(e)) return;
      const t = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(" ");
      if (!t) return;
      const fs = parseFloat(getComputedStyle(e).fontSize);
      if (fs < 12) { nMini++; if (minis.length < 12) minis.push(`${fs}px "${t.slice(0, 40)}"`); }
    });
    const cortados = [];
    document.querySelectorAll("body *").forEach((e) => {
      if (!vis(e) || !e.innerText) return;
      const s = getComputedStyle(e);
      const elip = s.textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth + 1;
      const clamp = (s.webkitLineClamp && s.webkitLineClamp !== "none") && e.scrollHeight > e.clientHeight + 2;
      if ((elip || clamp) && cortados.length < 12) cortados.push(`${elip ? "elipsis" : "clamp"} "${e.innerText.trim().replace(/\s+/g, " ").slice(0, 70)}"`);
    });
    const imgSinAlt = [...document.images].filter((i) => vis(i) && !i.hasAttribute("alt")).map((i) => i.src.slice(-50));
    const h = [...document.querySelectorAll("h1,h2,h3")].filter(vis).map((e) => e.tagName + " " + e.innerText.trim().slice(0, 40));
    const texto = document.body.innerText;
    return {
      title: document.title, lang: document.documentElement.lang, h1: document.querySelectorAll("h1").length, headings: h.slice(0, 25),
      scrollW: document.documentElement.scrollWidth, innerW: innerWidth, scrollH: document.documentElement.scrollHeight,
      nInter: inter.length, nPeq: peq.length, peq: peq.slice(0, 15), sinNombre: sinNombre.slice(0, 8), nMini, minis, cortados, imgSinAlt,
      landmarks: [...document.querySelectorAll("main,nav,header,[role=main],[role=navigation]")].map((e) => e.tagName.toLowerCase()).join(","),
      chars: texto.length, texto: texto.slice(0, 6000),
    };
  });
}

export async function axe(page) {
  try {
    await page.addScriptTag({ content: AXE });
    return await page.evaluate(async () => {
      const r = await window.axe.run(document, { resultTypes: ["violations"] });
      return r.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, ej: v.nodes.slice(0, 2).map((n) => (n.target || []).join(" ") + " | " + (n.any?.[0]?.message || n.failureSummary || "").slice(0, 110)) }));
    });
  } catch (e) { return [{ id: "axe-fallo", impact: "-", n: 0, ej: [e.message.slice(0, 80)] }]; }
}

export const guardar = (nombre, obj) => fs.writeFileSync(path.join(OUT, nombre), JSON.stringify(obj, null, 1));
export const JERGA = ["RPE", "TSS", "CTL", "ATL", "TSB", "ECO", "FTP", "FC ", "Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "VT1", "VT2", "umbral", "W/kg", "PRUEBA", "pace", "rampa", "tempo", "fartlek", "pull", "WBGT", "load", "streak", "feed", "ranking", "check-in", "login"];
