// «El monkey»: toques/teclas/scroll/escritura aleatorios por pantalla (bucle propio, tipo gremlins.js).
// Uso: node p3-monkey.mjs <chromium|webkit> <acciones-por-ruta> [sesion.json] [filtroRuta]
// Detecta: pageerror, console error, 4xx/5xx propios, pantalla en blanco, error boundary, bucles de redirección,
// salidas de ruta y crecimiento de memoria (heap, solo chromium). Las escrituras se abortan y cuentan.
import { lanzar, contexto, nuevoRegistro, BASE, estadoPantalla, foto, guardar, resumen, dedupe, HOSTILES, esArtefactoAbort } from "./lib.mjs";

const nav = process.argv[2] || "chromium";
const N = Number(process.argv[3] || 800);
const storage = process.argv[4] || "out/sesion-viva.json";
const filtro = process.argv[5] || "";
const rutas = JSON.parse((await import("node:fs")).readFileSync(new URL("./out/rutas.json", import.meta.url))).filter((r) => r.includes(filtro)).slice(Number(process.env.START || 0));

let seed = Number(process.env.SEED || 1234);
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const TECLAS = ["Tab", "Enter", "Escape", "ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Space", "Backspace", "PageDown", "End", "Home", "Shift+Tab", "a", "1", "-", "/"];

const b = await lanzar(nav);
const rec = nuevoRegistro(`monkey-${nav}`);
const ctx = await contexto(b, { storage, rec });
const page = await ctx.newPage();
ctx.on("page", async (p) => { if (p !== page) { await p.waitForTimeout(200).catch(() => {}); p.close().catch(() => {}); rec.notas.push("popup cerrado"); } });
const informe = [];
const t00 = Date.now();

for (const ruta of rutas) {
  const antes = { w: rec.writes.length, pe: rec.pageerrors.length, ce: rec.consoleErrors.length, h: rec.http.length };
  const r = { ruta, acciones: 0, salidas: 0, blank: 0, errorBoundary: 0, heap: [], loopSospechoso: false, crashes: 0, ms: 0 };
  const t0 = Date.now();
  const navTimes = [];
  const onNav = (f) => { if (f === page.mainFrame()) { navTimes.push(Date.now()); } };
  page.on("framenavigated", onNav);
  page.on("crash", () => { r.crashes++; });
  try { await page.goto(BASE + ruta, { waitUntil: "domcontentloaded", timeout: 60000 }); await page.waitForTimeout(800); } catch (e) { r.gotoErr = String(e).slice(0, 120); }
  const vp = page.viewportSize();
  for (let i = 0; i < N; i++) {
    r.acciones++;
    const k = rnd();
    try {
      if (k < 0.42) { await page.touchscreen.tap(Math.floor(rnd() * vp.width), Math.floor(rnd() * vp.height)); }
      else if (k < 0.62) { // toque sobre un elemento interactivo real
        const els = await page.$$("a[href], button, [role=button], [role=tab], summary, input, select, textarea, [tabindex]");
        if (els.length) { const el = pick(els); await el.tap({ timeout: 800, force: true, noWaitAfter: true }).catch(() => {}); }
      } else if (k < 0.74) { await page.keyboard.press(pick(TECLAS)); }
      else if (k < 0.86) { await page.mouse.wheel(0, Math.floor((rnd() - 0.4) * 1800)); }
      else if (k < 0.94) { // escribir texto hostil en lo que tenga foco (o en un input aleatorio)
        const inputs = await page.$$("input:not([type=file]):not([type=checkbox]):not([type=radio]), textarea, [contenteditable=true]");
        if (inputs.length) { const el = pick(inputs); await el.focus({ timeout: 500 }).catch(() => {}); await page.keyboard.type(pick(HOSTILES).slice(0, 300), { delay: 0 }); }
      } else if (k < 0.97) { await page.mouse.click(Math.floor(rnd() * vp.width), Math.floor(rnd() * vp.height), { clickCount: 1 + Math.floor(rnd() * 3), delay: 0 }); }
      else if (k < 0.985) { await page.goBack({ timeout: 3000, waitUntil: "commit" }).catch(() => {}); }
      else { await page.setViewportSize({ width: pick([320, 390, 430, 768]), height: pick([568, 844, 932]) }); }
    } catch (e) { /* acción inválida en el monkey: no es hallazgo */ }
    if (i % 40 === 39) {
      const path = new URL(page.url()).pathname;
      if (page.url() === "about:blank" || !page.url().startsWith(BASE) || (path !== ruta && !path.startsWith(ruta.replace(/\/$/, "") + "/") && ruta !== "/")) {
        r.salidas++;
        await page.goto(BASE + ruta, { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
        await page.waitForTimeout(300);
      }
      const recientes = navTimes.filter((t) => Date.now() - t < 5000).length;
      if (recientes > 25) r.loopSospechoso = true;
      let e = await estadoPantalla(page);
      if (e.blank) { await page.waitForTimeout(3000); e = await estadoPantalla(page); }
      if (e.blank) { r.blank++; (r.blankUrls ||= []).push(page.url().replace(BASE, "") + " @" + JSON.stringify(page.viewportSize())); if (r.blank === 1) r.fotoBlank = await foto(page, `monkey-${nav}-blanco-${ruta.replace(/\W+/g, "_")}`); }
      if (e.errorBoundary) { r.errorBoundary++; if (r.errorBoundary === 1) r.fotoEB = await foto(page, `monkey-${nav}-errorboundary-${ruta.replace(/\W+/g, "_")}`); }
      if (nav === "chromium" && i % 200 === 199) {
        const cdp = await ctx.newCDPSession(page).catch(() => null);
        if (cdp) { const m = await cdp.send("Runtime.getHeapUsage").catch(() => null); if (m) r.heap.push(Math.round(m.usedSize / 1e6)); await cdp.detach().catch(() => {}); }
      }
    }
  }
  page.off("framenavigated", onNav);
  r.ms = Date.now() - t0;
  r.nuevos = { writes: rec.writes.length - antes.w, pageerrors: rec.pageerrors.length - antes.pe, consoleErrors: rec.consoleErrors.length - antes.ce, http: rec.http.length - antes.h };
  informe.push(r);
  console.log(nav, ruta, JSON.stringify({ n: r.acciones, salidas: r.salidas, blank: r.blank, eb: r.errorBoundary, heap: r.heap.join(">"), loop: r.loopSospechoso, ms: r.ms, ...r.nuevos }));
}
const out = {
  nav, N, minutos: ((Date.now() - t00) / 60000).toFixed(1), informe, resumen: resumen(rec),
  pageerrors: dedupe(rec.pageerrors), consoleErrors: dedupe(rec.consoleErrors),
  consoleErrorsReales: dedupe(rec.consoleErrors.filter((x) => !esArtefactoAbort(x.msg))), http: dedupe(rec.http, (x) => x.s + x.url),
  writes: dedupe(rec.writes, (x) => x.m + x.url + x.action), reqFailed: dedupe(rec.reqFailed, (x) => x.url + x.err), notas: rec.notas.length,
};
guardar(`p3-monkey-${nav}${process.env.START ? "-desde" + process.env.START : ""}${filtro ? "-" + filtro.replace(/\W+/g, "_") : ""}`, out);
console.log("FIN", JSON.stringify(out.resumen), "min", out.minutos);
await b.close();
