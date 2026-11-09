// «El del metro»: 3G + latencia + CPU x6, offline a mitad de uso y vuelta de la conexión.
// Uso: node p2-metro.mjs <chromium|webkit> [sesion.json]
import { lanzar, contexto, nuevoRegistro, BASE, estadoPantalla, foto, guardar, resumen, dedupe, esArtefactoAbort, sleep } from "./lib.mjs";
const nav = process.argv[2] || "chromium";
const storage = process.argv[3] || "out/sesion-viva.json";
const RUTAS = ["/", "/calendario", "/actividades", "/ajustes", "/coach", "/grupo", "/analitica", "/objetivos", "/zonas", "/integraciones", "/donde-entrenar", "/calendario/dia/2026-11-09"];
const b = await lanzar(nav);
const out = { nav, carga3g: [], offline: [], flapping: [], swOffline: null };
const t0 = Date.now();
const LAT = 450; // ms de latencia añadida por petición (3G lento)

async function estrangular(ctx, page, { cpu = 6, down = 400, up = 150, lat = LAT } = {}) {
  if (nav === "chromium") {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: lat, downloadThroughput: (down * 1024) / 8, uploadThroughput: (up * 1024) / 8 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
    return cdp;
  }
  // webkit: sin CDP → solo latencia por petición (ruta posterior = se ejecuta antes), sin CPU/ancho de banda
  await ctx.route("**/*", async (r) => { await sleep(lat); r.fallback(); });
  return null;
}

// 1) Carga de cada ruta en 3G + CPU x6
{
  const rec = nuevoRegistro("metro-3g-" + nav);
  const ctx = await contexto(b, { storage, rec });
  const page = await ctx.newPage();
  await estrangular(ctx, page);
  for (const ruta of RUTAS) {
    const t = Date.now();
    let st, err = null, pronto = null;
    const p = page.goto(BASE + ruta, { waitUntil: "load", timeout: 180000 }).then((r) => { st = r?.status(); }).catch((e) => { err = String(e).slice(0, 100); });
    await sleep(2500);
    pronto = await estadoPantalla(page); // a los 2,5 s: ¿hay algo pintado (esqueleto/contenido) o blanco?
    const f1 = pronto.blank ? await foto(page, `metro-${nav}-2s5-${ruta.replace(/\W+/g, "_")}`) : null;
    await p;
    const ms = Date.now() - t;
    await page.waitForTimeout(500);
    const e = await estadoPantalla(page);
    const fila = { ruta, status: st, err, msCarga: ms, blankA2s5: pronto.blank, lenA2s5: pronto.len, finalBlank: e.blank, errorBoundary: e.errorBoundary, final: page.url().replace(BASE, ""), foto: f1 };
    out.carga3g.push(fila);
    console.log(nav, "3g", JSON.stringify(fila));
  }
  out.registro3g = { resumen: resumen(rec), pageerrors: dedupe(rec.pageerrors), consoleErrorsReales: dedupe(rec.consoleErrors.filter((x) => !esArtefactoAbort(x.msg))), http: dedupe(rec.http, (x) => x.s + x.url) };
  await ctx.close();
}

// 2) Offline a mitad de uso: navegación cliente (pestañas) sin red, luego vuelve la conexión
{
  const rec = nuevoRegistro("metro-offline-" + nav);
  const ctx = await contexto(b, { storage, rec });
  const page = await ctx.newPage();
  await page.goto(BASE + "/calendario", { waitUntil: "load", timeout: 90000 });
  await page.waitForTimeout(1200);
  const tabs = [...new Set(await page.locator("nav a[href]").evaluateAll((as) => as.map((a) => a.getAttribute("href"))))];
  for (const t of tabs) {
    await page.goto(BASE + "/calendario", { waitUntil: "load" }).catch(() => {});
    await page.waitForTimeout(500);
    await ctx.setOffline(true);
    const link = page.locator(`nav a[href="${t}"]`).first();
    await link.tap({ timeout: 2000, noWaitAfter: true }).catch(() => {});
    await sleep(4000);
    const off = await estadoPantalla(page);
    const f = (off.blank || off.errorBoundary) ? await foto(page, `offline-${nav}-${t.replace(/\W+/g, "_")}`) : null;
    const urlOff = page.url().replace(BASE, "");
    // recarga estando offline
    const rel = await page.reload({ timeout: 8000 }).then(() => "ok").catch((e) => "ERR " + String(e).split("\n")[0].slice(0, 70));
    await ctx.setOffline(false);
    await sleep(2500);
    // ¿se recupera sin recargar a mano? vuelve a tocar
    await page.locator(`nav a[href="${t}"]`).first().tap({ timeout: 3000, noWaitAfter: true }).catch(() => {});
    await sleep(3500);
    const on = await estadoPantalla(page);
    const fila = { tab: t, tras_offline: { url: urlOff, blank: off.blank, errorBoundary: off.errorBoundary, h1: off.h1, len: off.len }, reload_offline: rel, tras_volver: { url: page.url().replace(BASE, ""), blank: on.blank, errorBoundary: on.errorBoundary, h1: on.h1 }, foto: f };
    out.offline.push(fila);
    console.log(nav, "offline", JSON.stringify(fila));
  }
  out.registroOffline = { resumen: resumen(rec), pageerrors: dedupe(rec.pageerrors), consoleErrorsReales: dedupe(rec.consoleErrors.filter((x) => !esArtefactoAbort(x.msg))) };
  await ctx.close();
}

// 3) Flapping: la conexión cae y vuelve cada 700 ms mientras se navega entre pestañas durante 40 s
{
  const rec = nuevoRegistro("metro-flap-" + nav);
  const ctx = await contexto(b, { storage, rec });
  const page = await ctx.newPage();
  await page.goto(BASE + "/calendario", { waitUntil: "load", timeout: 90000 });
  const tabs = [...new Set(await page.locator("nav a[href]").evaluateAll((as) => as.map((a) => a.getAttribute("href"))))];
  let fin = Date.now() + 40000, off = false, i = 0;
  while (Date.now() < fin) {
    off = !off; await ctx.setOffline(off);
    await page.locator(`nav a[href="${tabs[i++ % tabs.length]}"]`).first().tap({ timeout: 800, noWaitAfter: true }).catch(() => {});
    await sleep(700);
  }
  await ctx.setOffline(false);
  await sleep(4000);
  let e = await estadoPantalla(page);
  const recup = { url: page.url().replace(BASE, ""), blank: e.blank, errorBoundary: e.errorBoundary };
  if (e.blank || e.errorBoundary) { recup.foto = await foto(page, `flap-${nav}`); await page.reload({ waitUntil: "load" }).catch(() => {}); e = await estadoPantalla(page); recup.trasRecargar = { blank: e.blank, errorBoundary: e.errorBoundary }; }
  out.flapping.push({ ...recup, resumen: resumen(rec), pageerrors: dedupe(rec.pageerrors), consoleErrorsReales: dedupe(rec.consoleErrors.filter((x) => !esArtefactoAbort(x.msg))) });
  console.log(nav, "flap", JSON.stringify(recup));
  await ctx.close();
}

// 4) PWA con service worker permitido: carga, offline, reabrir offline (¿hay fallback?). Solo navegación, ningún toque.
{
  const rec = nuevoRegistro("metro-sw-" + nav);
  const ctx = await contexto(b, { storage, rec, sw: "allow" });
  const page = await ctx.newPage();
  await page.goto(BASE + "/calendario", { waitUntil: "load", timeout: 90000 });
  await page.waitForTimeout(3000);
  const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker?.getRegistrations?.(); return { registros: r?.length ?? -1, controla: !!navigator.serviceWorker?.controller }; }).catch(() => ({}));
  await page.reload({ waitUntil: "load" }).catch(() => {});
  await ctx.setOffline(true);
  const res = [];
  for (const r of ["/calendario", "/", "/coach", "/ajustes"]) {
    const m = await page.goto(BASE + r, { timeout: 10000, waitUntil: "load" }).then((x) => "http " + x?.status()).catch((e) => "ERR " + String(e).split("\n")[0].slice(0, 60));
    const e = await estadoPantalla(page);
    const f = r === "/calendario" ? await foto(page, `sw-offline-${nav}`) : null;
    res.push({ r, m, blank: e.blank, h1: e.h1, len: e.len, texto: (await page.evaluate(() => document.body?.innerText?.slice(0, 120)).catch(() => "")) });
  }
  await ctx.setOffline(false);
  out.swOffline = { sw, res, resumen: resumen(rec) };
  console.log(nav, "sw", JSON.stringify(out.swOffline).slice(0, 700));
  await ctx.close();
}
out.minutos = ((Date.now() - t0) / 60000).toFixed(1);
guardar(`p2-metro-${nav}`, out);
console.log("FIN", nav, out.minutos, "min");
await b.close();
