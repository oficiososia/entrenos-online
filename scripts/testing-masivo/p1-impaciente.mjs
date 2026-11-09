// «El impaciente»: doble/triple toque en cada botón, atrás durante la carga, recarga a mitad de navegación,
// 10 pestañas a la vez. Uso: node p1-impaciente.mjs <chromium|webkit> [sesion.json]
import { lanzar, contexto, nuevoRegistro, BASE, estadoPantalla, foto, guardar, resumen, dedupe, esArtefactoAbort, sleep } from "./lib.mjs";
const nav = process.argv[2] || "chromium";
const storage = process.argv[3] || "out/sesion-viva.json";
const RUTAS = ["/", "/calendario", "/actividades", "/ajustes", "/coach", "/grupo", "/analitica", "/objetivos", "/zonas", "/integraciones", "/donde-entrenar", "/ajustes/disponibilidad", "/ajustes/tiempo", "/calendario/dia/2026-11-09"];
const b = await lanzar(nav);
const out = { nav, botones: [], atras: [], recarga: [], diezPestanas: null };
const t0 = Date.now();

// (a) doble y triple toque en CADA botón visible (segura: escrituras abortadas, se cuentan por ruta)
{
  const rec = nuevoRegistro("impaciente-botones-" + nav);
  const ctx = await contexto(b, { storage, rec });
  const page = await ctx.newPage();
  for (const ruta of RUTAS) {
    await page.goto(BASE + ruta, { waitUntil: "load", timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(600);
    const n = await page.locator("button:visible, [role=button]:visible, a[href]:visible, summary:visible").count();
    const w0 = rec.writes.length, e0 = rec.pageerrors.length, c0 = rec.consoleErrors.length;
    let tocados = 0;
    for (let i = 0; i < Math.min(n, 40); i++) {
      const el = page.locator("button:visible, [role=button]:visible, a[href]:visible, summary:visible").nth(i);
      const txt = ((await el.innerText({ timeout: 500 }).catch(() => "")) || (await el.getAttribute("aria-label").catch(() => "")) || "").slice(0, 30).replace(/\s+/g, " ");
      try {
        await el.tap({ timeout: 800, noWaitAfter: true }); await el.tap({ timeout: 300, noWaitAfter: true, force: true }).catch(() => {}); await el.tap({ timeout: 300, noWaitAfter: true, force: true }).catch(() => {});
        tocados++;
      } catch { /* oculto/tapado */ }
      if (new URL(page.url()).pathname !== new URL(BASE + ruta).pathname) { await page.goto(BASE + ruta, { waitUntil: "domcontentloaded" }).catch(() => {}); await page.waitForTimeout(300); }
      else { await page.keyboard.press("Escape").catch(() => {}); }
    }
    const e = await estadoPantalla(page);
    const fila = { ruta, candidatos: n, tocados, writesIntentadas: rec.writes.length - w0, pageerrors: rec.pageerrors.length - e0, consoleErrors: rec.consoleErrors.length - c0, blank: e.blank, errorBoundary: e.errorBoundary };
    if (e.errorBoundary || e.blank) fila.foto = await foto(page, `impaciente-${nav}-${ruta.replace(/\W+/g, "_")}`);
    out.botones.push(fila);
    console.log(nav, "botones", JSON.stringify(fila));
  }
  out.botonesRegistro = { resumen: resumen(rec), writes: dedupe(rec.writes, (x) => x.action + x.from), pageerrors: dedupe(rec.pageerrors), consoleErrorsReales: dedupe(rec.consoleErrors.filter((x) => !esArtefactoAbort(x.msg))) };
  await ctx.close();
}

// (b) pulsar atrás durante la carga + (c) recargar a mitad de navegación
{
  const rec = nuevoRegistro("impaciente-nav-" + nav);
  const ctx = await contexto(b, { storage, rec });
  const page = await ctx.newPage();
  await page.goto(BASE + "/calendario", { waitUntil: "load", timeout: 60000 }).catch(() => {});
  for (let i = 0; i < RUTAS.length; i++) {
    const a = RUTAS[i], c = RUTAS[(i + 3) % RUTAS.length];
    // navega a c y vuelve atrás sin esperar
    page.goto(BASE + c, { waitUntil: "commit" }).catch(() => {});
    await sleep(40 + (i % 5) * 60);
    await page.goBack({ waitUntil: "commit", timeout: 5000 }).catch(() => {});
    await sleep(100);
    await page.goForward({ waitUntil: "commit", timeout: 5000 }).catch(() => {});
    await sleep(60);
    await page.reload({ waitUntil: "commit", timeout: 20000 }).catch(() => {});
    await sleep(30);
    await page.reload({ waitUntil: "commit", timeout: 20000 }).catch(() => {});
    await page.waitForLoadState("load", { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(400);
    const e = await estadoPantalla(page);
    const fila = { desde: a, haciaYatras: c, final: page.url().replace(BASE, ""), blank: e.blank, errorBoundary: e.errorBoundary };
    if (e.blank || e.errorBoundary) fila.foto = await foto(page, `impaciente-nav-${nav}-${i}`);
    out.atras.push(fila);
  }
  // click en enlace y reload inmediato, con las pestañas de la barra inferior
  const tabs = await page.locator("nav a[href]").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  for (const t of [...new Set(tabs)]) {
    await page.goto(BASE + "/calendario", { waitUntil: "load" }).catch(() => {});
    await page.locator(`nav a[href="${t}"]`).first().tap({ noWaitAfter: true, timeout: 2000 }).catch(() => {});
    await sleep(25);
    await page.reload({ waitUntil: "commit" }).catch(() => {});
    await page.waitForLoadState("load", { timeout: 30000 }).catch(() => {});
    const e = await estadoPantalla(page);
    out.recarga.push({ tab: t, final: page.url().replace(BASE, ""), blank: e.blank, errorBoundary: e.errorBoundary });
  }
  out.navRegistro = { resumen: resumen(rec), pageerrors: dedupe(rec.pageerrors), consoleErrorsReales: dedupe(rec.consoleErrors.filter((x) => !esArtefactoAbort(x.msg))), http: dedupe(rec.http, (x) => x.s + x.url), reqFailed: dedupe(rec.reqFailed, (x) => x.url + x.err).slice(0, 20) };
  await ctx.close();
}

// (d) 10 pestañas a la vez, todas del mismo contexto
{
  const rec = nuevoRegistro("impaciente-10pestanas-" + nav);
  const ctx = await contexto(b, { storage, rec });
  const t1 = Date.now();
  const pages = await Promise.all(Array.from({ length: 10 }, () => ctx.newPage()));
  const res = await Promise.all(pages.map((p, i) => p.goto(BASE + RUTAS[i], { waitUntil: "load", timeout: 120000 }).then((r) => r?.status()).catch((e) => "ERR " + String(e).slice(0, 60))));
  await Promise.all(pages.map((p) => p.waitForTimeout(800)));
  const est = [];
  for (const [i, p] of pages.entries()) { const e = await estadoPantalla(p); est.push({ ruta: RUTAS[i], status: res[i], final: p.url().replace(BASE, ""), blank: e.blank, errorBoundary: e.errorBoundary }); }
  out.diezPestanas = { ms: Date.now() - t1, est, resumen: resumen(rec), pageerrors: dedupe(rec.pageerrors), http: dedupe(rec.http, (x) => x.s + x.url) };
  const mal = est.filter((e) => e.blank || e.errorBoundary || /login/.test(e.final) || typeof e.status !== "number" || e.status >= 400);
  if (mal.length) await foto(pages[est.indexOf(mal[0])], `impaciente-10pestanas-${nav}`);
  console.log(nav, "10 pestañas ms", out.diezPestanas.ms, "malas", mal.length, JSON.stringify(mal));
  await ctx.close();
}
out.minutos = ((Date.now() - t0) / 60000).toFixed(1);
guardar(`p1-impaciente-${nav}`, out);
console.log("FIN", nav, out.minutos, "min; atras:", out.atras.filter((a) => a.blank || a.errorBoundary).length, "malos; recarga malos:", out.recarga.filter((a) => a.blank || a.errorBoundary).length);
await b.close();
