// Línea base: cada ruta (auth + públicas) en cada navegador, y descubre enlaces dinámicos (actividad, día, tiempo).
import { lanzar, contexto, sesion, nuevoRegistro, BASE, RUTAS_AUTH, RUTAS_PUBLICAS, estadoPantalla, guardar, resumen, dedupe } from "./lib.mjs";
const storage = sesion();
const out = { navegadores: {}, enlaces: {} };
for (const nav of ["chromium", "webkit"]) {
  const b = await lanzar(nav);
  const rec = nuevoRegistro("smoke-" + nav);
  const ctx = await contexto(b, { storage, rec });
  const page = await ctx.newPage();
  const filas = [];
  for (const r of RUTAS_AUTH) {
    const t0 = Date.now();
    let st = null;
    try { const resp = await page.goto(BASE + r, { waitUntil: "load", timeout: 60000 }); st = resp?.status(); } catch (e) { st = "ERR " + String(e).slice(0, 80); }
    await page.waitForTimeout(500);
    const e = await estadoPantalla(page);
    filas.push({ r, status: st, final: page.url().replace(BASE, ""), ms: Date.now() - t0, ...e });
    if (nav === "chromium") {
      const hrefs = await page.$$eval("a[href]", (as) => [...new Set(as.map((a) => a.getAttribute("href")))]);
      out.enlaces[r] = hrefs.filter((h) => h && h.startsWith("/"));
    }
  }
  for (const r of RUTAS_PUBLICAS) {
    const ctxP = await contexto(b, { noStorage: true, rec: nuevoRegistro("pub") });
    const p = await ctxP.newPage();
    let st;
    try { const resp = await p.goto(BASE + r, { waitUntil: "load", timeout: 60000 }); st = resp?.status(); } catch (e) { st = "ERR"; }
    const e = await estadoPantalla(p);
    filas.push({ r: "(sin sesión) " + r, status: st, final: p.url().replace(BASE, ""), ...e });
    await ctxP.close();
  }
  out.navegadores[nav] = { filas, resumen: resumen(rec), pageerrors: dedupe(rec.pageerrors), consoleErrors: dedupe(rec.consoleErrors), http: dedupe(rec.http, (x) => x.s + x.url), writes: rec.writes };
  await b.close();
}
guardar("p0-smoke", out);
for (const [n, v] of Object.entries(out.navegadores)) {
  console.log("==", n, JSON.stringify(v.resumen));
  for (const f of v.filas) console.log(f.status, f.r, "->", f.final, f.ms ?? "", f.blank ? "BLANK" : "", f.errorBoundary ? "ERRBOUND" : "", f.notFound ? "404txt" : "", f.overflowX ? "overflowX" : "", f.sinPlaceholder ? "placeholder" : "");
  console.log("pageerrors", v.pageerrors.length, "http", JSON.stringify(v.http).slice(0, 600));
}
