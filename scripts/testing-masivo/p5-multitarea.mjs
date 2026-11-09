// «El multitarea»: dos contextos a la vez con la misma sesión, cambio de pestaña (visibilidad), back/forward y bfcache,
// PWA reabierta (service worker + storage persistido). Uso: node p5-multitarea.mjs <chromium|webkit> [sesion.json]
import fs from "node:fs";
import { lanzar, contexto, nuevoRegistro, BASE, estadoPantalla, foto, guardar, resumen, dedupe, esArtefactoAbort, sleep, OUT } from "./lib.mjs";
const nav = process.argv[2] || "chromium";
const storage = process.argv[3] || "out/sesion-viva.json";
const b = await lanzar(nav);
const out = { nav, dosContextos: null, visibilidad: [], bfcache: [], pwa: null };
const t0 = Date.now();
const RUTAS = ["/", "/calendario", "/actividades", "/coach", "/grupo", "/ajustes", "/analitica", "/objetivos"];

// 1) dos contextos simultáneos, misma sesión, navegando rutas distintas en bucle durante ~60 s
{
  const rA = nuevoRegistro("multi-A-" + nav), rB = nuevoRegistro("multi-B-" + nav);
  const A = await contexto(b, { storage, rec: rA }), B = await contexto(b, { storage, rec: rB, persist: false });
  const pA = await A.newPage(), pB = await B.newPage();
  const malos = [];
  const vuelta = async (p, off, etiqueta) => {
    for (let i = 0; i < RUTAS.length * 2; i++) {
      const r = RUTAS[(i + off) % RUTAS.length];
      await p.goto(BASE + r, { waitUntil: "load", timeout: 90000 }).catch(() => {});
      await p.waitForTimeout(300);
      const e = await estadoPantalla(p);
      if (e.blank || e.errorBoundary || /login/.test(p.url())) malos.push({ quien: etiqueta, ruta: r, final: p.url().replace(BASE, ""), blank: e.blank, errorBoundary: e.errorBoundary });
    }
  };
  await Promise.all([vuelta(pA, 0, "A"), vuelta(pB, 4, "B")]);
  const cookies = (c) => c.cookies().then((x) => x.filter((k) => /auth-token/.test(k.name)).map((k) => k.value.length));
  out.dosContextos = { malos, cookieLenA: await cookies(A), cookieLenB: await cookies(B), A: { resumen: resumen(rA), pageerrors: dedupe(rA.pageerrors), http: dedupe(rA.http, (x) => x.s + x.url) }, B: { resumen: resumen(rB), pageerrors: dedupe(rB.pageerrors), http: dedupe(rB.http, (x) => x.s + x.url) } };
  console.log(nav, "dosContextos malos", malos.length, JSON.stringify(malos).slice(0, 400));
  await A.close(); await B.close();
}

// 2) cambio de pestaña: visibilitychange/focus/online en cada ruta + otra pestaña en primer plano
{
  const rec = nuevoRegistro("multi-visibilidad-" + nav);
  const ctx = await contexto(b, { storage, rec });
  const page = await ctx.newPage();
  for (const r of RUTAS) {
    await page.goto(BASE + r, { waitUntil: "load", timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(500);
    const reqs0 = rec.reqFailed.length, http0 = rec.http.length, pe0 = rec.pageerrors.length;
    let gets = 0; const cnt = (q) => { if (q.method() === "GET") gets++; }; page.on("request", cnt);
    const otra = await ctx.newPage(); await otra.goto("about:blank"); await otra.bringToFront();
    await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }); Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("blur")); });
    await sleep(1500);
    await page.bringToFront();
    await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true }); Object.defineProperty(document, "hidden", { value: false, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); window.dispatchEvent(new Event("online")); window.dispatchEvent(new Event("pageshow")); });
    await sleep(1500);
    page.off("request", cnt);
    const e = await estadoPantalla(page);
    const fila = { ruta: r, getsTrasVolver: gets, nuevosPageerrors: rec.pageerrors.length - pe0, nuevosHttpErr: rec.http.length - http0, nuevosReqFailed: rec.reqFailed.length - reqs0, blank: e.blank, errorBoundary: e.errorBoundary };
    out.visibilidad.push(fila);
    await otra.close();
  }
  out.visibilidadReg = { resumen: resumen(rec), pageerrors: dedupe(rec.pageerrors), consoleErrorsReales: dedupe(rec.consoleErrors.filter((x) => !esArtefactoAbort(x.msg))) };
  await ctx.close();
}

// 3) back/forward y bfcache: A -> B -> atrás; ¿se restaura (persisted)? ¿el contenido está al día? ¿razones de no restaurar?
{
  const rec = nuevoRegistro("multi-bfcache-" + nav);
  const ctx = await contexto(b, { storage, rec });
  const page = await ctx.newPage();
  await page.addInitScript(() => { window.addEventListener("pageshow", (e) => { window.__pageshow = (window.__pageshow || 0) + 1; window.__persisted = e.persisted; }); });
  const pares = [["/calendario", "/coach"], ["/", "/ajustes"], ["/actividades", "/zonas"], ["/grupo", "/analitica"], ["/objetivos", "/integraciones"]];
  for (const [a, c] of pares) {
    await page.goto(BASE + a, { waitUntil: "load", timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(500);
    await page.evaluate(() => { window.__marca = "viva"; });
    await page.goto(BASE + c, { waitUntil: "load", timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(400);
    await page.goBack({ waitUntil: "load", timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(800);
    const info = await page.evaluate(() => {
      const nav0 = performance.getEntriesByType("navigation")[0];
      return { url: location.pathname, persisted: window.__persisted ?? null, marca: window.__marca ?? null, tipo: nav0?.type, razones: nav0?.notRestoredReasons ? JSON.stringify(nav0.notRestoredReasons).slice(0, 200) : null };
    }).catch(() => ({}));
    const e = await estadoPantalla(page);
    await page.goForward({ waitUntil: "load", timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(500);
    const e2 = await estadoPantalla(page);
    out.bfcache.push({ a, c, ...info, blankTrasAtras: e.blank, errBTrasAtras: e.errorBoundary, urlTrasAdelante: page.url().replace(BASE, ""), blankTrasAdelante: e2.blank, errBTrasAdelante: e2.errorBoundary });
    console.log(nav, "bfcache", JSON.stringify(out.bfcache.at(-1)));
  }
  out.bfcacheReg = { resumen: resumen(rec), pageerrors: dedupe(rec.pageerrors), consoleErrorsReales: dedupe(rec.consoleErrors.filter((x) => !esArtefactoAbort(x.msg))) };
  await ctx.close();
}

// 4) PWA reabierta: manifest, start_url; contexto nuevo con el storage persistido del anterior (= cerrar y reabrir la app)
{
  const rec = nuevoRegistro("multi-pwa-" + nav);
  let ctx = await contexto(b, { storage, rec, sw: "allow" });
  let page = await ctx.newPage();
  const man = await page.goto(BASE + "/manifest.webmanifest").then((r) => r.json()).catch(() => null);
  await page.goto(BASE + "/calendario", { waitUntil: "load", timeout: 90000 });
  await page.waitForTimeout(2500);
  const persist = `${OUT}/tmp-pwa-${nav}.json`;
  await ctx.storageState({ path: persist });
  await ctx.close();
  const reab = [];
  for (const [i, espera] of [0, 1].entries()) {
    ctx = await contexto(b, { storage: persist, rec, sw: "allow" });
    page = await ctx.newPage();
    const start = man?.start_url || "/";
    const t = Date.now();
    await page.goto(new URL(start, BASE).toString(), { waitUntil: "load", timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(800);
    const e = await estadoPantalla(page);
    reab.push({ intento: i + 1, start, final: page.url().replace(BASE, ""), ms: Date.now() - t, autenticado: !/login/.test(page.url()), blank: e.blank, errorBoundary: e.errorBoundary });
    // reabrir sin red con SW ya instalado
    if (i === 1) { await ctx.setOffline(true); const m = await page.goto(new URL(start, BASE).toString(), { timeout: 8000 }).then((x) => "http " + x?.status()).catch((er) => "ERR " + String(er).split("\n")[0].slice(0, 60)); const e2 = await estadoPantalla(page); reab.push({ offline: m, len: e2.len, blank: e2.blank, h1: e2.h1 }); await ctx.setOffline(false); }
    await ctx.storageState({ path: persist });
    await ctx.close();
  }
  out.pwa = { manifest: man && { name: man.name, start_url: man.start_url, scope: man.scope, display: man.display, id: man.id, shortcuts: (man.shortcuts || []).map((s) => s.url) }, reabrir: reab, resumen: resumen(rec), pageerrors: dedupe(rec.pageerrors) };
  console.log(nav, "pwa", JSON.stringify(out.pwa).slice(0, 700));
}
out.minutos = ((Date.now() - t0) / 60000).toFixed(1);
guardar(`p5-multitarea-${nav}`, out);
console.log("FIN", nav, out.minutos, "min");
await b.close();
