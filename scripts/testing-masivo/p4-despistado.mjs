// «El despistado»: deep links sin sesión / con sesión rota, rutas inexistentes, parámetros raros, texto hostil
// escrito (NO enviado) en cada input, y fechas/husos límite. Uso: node p4-despistado.mjs <chromium|webkit> [sesion.json]
import fs from "node:fs";
import { lanzar, contexto, nuevoRegistro, BASE, RUTAS_AUTH, RUTAS_PUBLICAS, estadoPantalla, foto, guardar, resumen, dedupe, esArtefactoAbort, HOSTILES, sleep, OUT } from "./lib.mjs";
const nav = process.argv[2] || "chromium";
const storage = process.argv[3] || "out/sesion-viva.json";
const b = await lanzar(nav);
const out = { nav, sinSesion: [], sesionRota: [], inexistentes: [], raros: [], inputs: [], husos: [] };
const t0 = Date.now();
const rutasDyn = JSON.parse(fs.readFileSync(process.env.RUTAS_FILE ? process.env.RUTAS_FILE : new URL("./out/rutas.json", import.meta.url)));
const todas = [...new Set([...rutasDyn])];

async function visita(page, url, extra = {}) {
  const navs0 = [];
  const h = (f) => { if (f === page.mainFrame()) navs0.push(f.url()); };
  page.on("framenavigated", h);
  let st = null, err = null;
  try { const r = await page.goto(BASE + url, { waitUntil: "load", timeout: 60000 }); st = r?.status(); } catch (e) { err = String(e).split("\n")[0].slice(0, 100); }
  await page.waitForTimeout(400);
  page.off("framenavigated", h);
  const e = await estadoPantalla(page);
  return { url: url.slice(0, 90), status: st, err, final: page.url().replace(BASE, "").slice(0, 90), navs: navs0.length, blank: e.blank, errorBoundary: e.errorBoundary, notFound: e.notFound, h1: e.h1, overflowX: e.overflowX, ...extra };
}

// 1) sin sesión: deep link a cada ruta autenticada
{
  const rec = nuevoRegistro("despistado-sinsesion-" + nav);
  const ctx = await contexto(b, { noStorage: true, rec });
  const page = await ctx.newPage();
  for (const r of todas) { const v = await visita(page, r); out.sinSesion.push(v); }
  for (const r of RUTAS_PUBLICAS) { const v = await visita(page, r); out.sinSesion.push(v); }
  out.sinSesionReg = { resumen: resumen(rec), http: dedupe(rec.http, (x) => x.s + x.url), pageerrors: dedupe(rec.pageerrors) };
  await ctx.close();
}

guardar(`p4-despistado-${nav}-parcial`, out); console.log("etapa guardada");
// 2) sesión rota: cookie con token basura / refresh inválido / cookie caducada
{
  const st = JSON.parse(fs.readFileSync(storage, "utf8"));
  const variantes = {
    basura: (c) => ({ ...c, value: "base64-" + Buffer.from("{\"access_token\":\"x.y.z\",\"refresh_token\":\"nope\",\"expires_at\":1,\"user\":{}}").toString("base64") }),
    noJson: (c) => ({ ...c, value: "%%%no-es-json%%%" }),
    vacia: (c) => ({ ...c, value: "" }),
    caducada: (c) => ({ ...c, expires: Math.floor(Date.now() / 1000) - 3600 }),
  };
  for (const [nombre, f] of Object.entries(variantes)) {
    const rec = nuevoRegistro("despistado-sesionrota-" + nombre + "-" + nav);
    const mal = { ...st, cookies: st.cookies.map((c) => (/auth-token/.test(c.name) ? f(c) : c)) };
    const fich = `${OUT}/tmp-sesion-${nombre}.json`; fs.writeFileSync(fich, JSON.stringify(mal));
    const ctx = await contexto(b, { storage: fich, rec });
    const page = await ctx.newPage();
    for (const r of ["/", "/calendario", "/coach", "/actividades/" + todas.find((x) => /actividades\/.+/.test(x)).split("/")[2], "/ajustes"]) {
      const v = await visita(page, r, { variante: nombre });
      out.sesionRota.push(v);
    }
    out.sesionRota.push({ variante: nombre, resumen: resumen(rec), pageerrors: dedupe(rec.pageerrors), http: dedupe(rec.http, (x) => x.s + x.url), cookies: (await ctx.cookies()).map((c) => c.name + ":" + (c.value || "").length) });
    await ctx.close();
  }
}

guardar(`p4-despistado-${nav}-parcial`, out); console.log("etapa guardada");
// 3) rutas inexistentes y parámetros raros (con sesión)
{
  const rec = nuevoRegistro("despistado-raros-" + nav);
  const ctx = await contexto(b, { storage, rec });
  const page = await ctx.newPage();
  let xss = 0; page.on("dialog", () => { xss++; });
  const larga = "A".repeat(5000);
  const casos = [
    "/no-existe", "/calendario/no-existe", "/ajustes/otra", "/actividades/xyz", "/actividades/0", "/actividades/" + encodeURIComponent("😀🏊"), "/actividades/" + larga,
    "/actividades/" + encodeURIComponent("'; DROP TABLE actividades;--"), "/actividades/" + encodeURIComponent("<script>alert(1)</script>"), "/actividades/..%2f..%2fetc%2fpasswd", "/actividades/%00", "/actividades/%E0%A4%A",
    "/calendario/dia/9999-99-99", "/calendario/dia/0000-01-01", "/calendario/dia/9999-12-31", "/calendario/dia/2026-02-29", "/calendario/dia/2026-13-01", "/calendario/dia/2026-11-31",
    "/calendario/dia/-1", "/calendario/dia/hoy", "/calendario/dia/2026-11-09T25:00", "/calendario/dia/" + encodeURIComponent("😀"), "/calendario/dia/" + larga,
    "/tiempo/9999-99-99", "/tiempo/2026-02-30", "/tiempo/" + encodeURIComponent("<img src=x onerror=alert(1)>"), "/tiempo/comparar/9999-99-99", "/tiempo/comparar/xxx", "/tiempo/comparar/" + larga,
    "/calendario?day=9999-99-99", "/calendario?day=" + encodeURIComponent("<script>alert(1)</script>"), "/calendario?fecha=2026-13-45&semana=-5&mes=99", "/?day=9999-99-99", "/?q=" + larga,
    "/actividades?page=-1&limit=999999", "/actividades?tipo=" + encodeURIComponent("' OR 1=1--"), "/coach?hilo=" + encodeURIComponent("😀"), "/grupo?id=undefined&tab=null", "/analitica?rango=999999&desde=2026-99-99",
    "/ajustes?next=//evil.com", "/login?next=//evil.com", "/login?next=https://evil.com", "/login?next=javascript:alert(1)", "/auth/enlace?token=" + larga, "/alta/" + larga, "/alta/%00", "/alta/" + encodeURIComponent("<script>alert(1)</script>"),
    "/objetivos?x[]=1&x[]=2&" + "p=1&".repeat(300), "//calendario", "/calendario//", "/CALENDARIO", "/calendario/", "/%", "/_next/static/no-existe.js",
  ];
  for (const c of casos) {
    const v = await visita(page, c);
    const reflejado = await page.evaluate(() => /<script>alert|onerror=alert/.test(document.documentElement.innerHTML.replace(/&lt;|&gt;/g, "")) && !!document.querySelector("script:not([src]):not([id])") ? "posible" : "no").catch(() => "?");
    out.raros.push({ ...v, xssDialogs: xss, reflejadoSinEscapar: reflejado });
    if (v.errorBoundary || v.blank || (v.status && v.status >= 500)) v.foto = await foto(page, `despistado-${nav}-${out.raros.length}`);
  }
  out.rarosReg = { xssDialogs: xss, resumen: resumen(rec), pageerrors: dedupe(rec.pageerrors), http: dedupe(rec.http, (x) => x.s + x.url).slice(0, 60) };
  await ctx.close();
}

guardar(`p4-despistado-${nav}-parcial`, out); console.log("etapa guardada");
// 4) escribir texto hostil (sin enviar) en TODOS los inputs de cada ruta y mirar el cliente
{
  const rec = nuevoRegistro("despistado-inputs-" + nav);
  const ctx = await contexto(b, { storage, rec });
  const page = await ctx.newPage();
  let dialogs = 0; page.on("dialog", () => { dialogs++; });
  const rutas = [...new Set([...RUTAS_AUTH, ...rutasDyn])];
  for (const r of rutas) {
    await page.goto(BASE + r, { waitUntil: "load", timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(500);
    const ins = page.locator("input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=submit]), textarea, [contenteditable=true]");
    const n = await ins.count();
    for (let i = 0; i < n; i++) {
      const el = ins.nth(i);
      if (!(await el.isVisible().catch(() => false))) continue;
      const meta = await el.evaluate((e) => ({ tag: e.tagName, type: e.type || "", name: e.name || e.getAttribute("aria-label") || e.id || "", max: e.maxLength > 0 ? e.maxLength : null, ro: e.readOnly || e.disabled })).catch(() => null);
      if (!meta || meta.ro) continue;
      for (const h of [HOSTILES[0], HOSTILES[1], HOSTILES[4], HOSTILES[5]]) {
        const antes = rec.pageerrors.length;
        await el.fill("", { timeout: 800 }).catch(() => {});
        const ok = await el.fill(h, { timeout: 1500 }).then(() => true).catch(() => false);
        if (!ok) continue;
        const len = await el.evaluate((e) => (e.value ?? e.innerText ?? "").length).catch(() => -1);
        const inval = await el.evaluate((e) => (e.checkValidity ? !e.checkValidity() : null)).catch(() => null);
        const ov = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        const eb = (await estadoPantalla(page)).errorBoundary;
        if (ov || eb || rec.pageerrors.length > antes) out.inputs.push({ ruta: r, campo: meta, probe: h.slice(0, 20), len, inval, overflowX: ov, errorBoundary: eb, nuevosPageerrors: rec.pageerrors.length - antes, foto: await foto(page, `despistado-${nav}-input-${out.inputs.length}`) });
      }
      // un registro resumido por campo: ¿tiene maxlength? ¿acepta 5000?
      const acepta5000 = await el.fill("A".repeat(5000), { timeout: 1500 }).then(() => el.evaluate((e) => (e.value ?? e.innerText ?? "").length)).catch(() => -1);
      out.inputs.push({ ruta: r, campo: meta, acepta5000: acepta5000, resumen: true });
      await el.fill("", { timeout: 800 }).catch(() => {});
    }
  }
  out.inputsReg = { dialogsXSS: dialogs, resumen: resumen(rec), pageerrors: dedupe(rec.pageerrors), consoleErrorsReales: dedupe(rec.consoleErrors.filter((x) => !esArtefactoAbort(x.msg))) };
  await ctx.close();
}

guardar(`p4-despistado-${nav}-parcial`, out); console.log("etapa guardada");
// 5) fechas límite y husos: Pacific/Tongatapu (UTC+13), Pacific/Pago_Pago (UTC-11), Madrid en cambios de hora, medianoche y año nuevo
{
  const casos = [
    { tz: "Pacific/Tongatapu", at: "2026-11-09T23:59:50" }, { tz: "Pacific/Pago_Pago", at: "2026-11-09T00:00:10" },
    { tz: "Europe/Madrid", at: "2026-12-31T23:59:55" }, { tz: "Europe/Madrid", at: "2027-01-01T00:00:05" },
    { tz: "Europe/Madrid", at: "2026-10-25T02:30:00" }, { tz: "Europe/Madrid", at: "2027-03-28T02:30:00" },
    { tz: "Pacific/Kiritimati", at: "2026-12-31T23:30:00" }, { tz: "Pacific/Pago_Pago", at: "2027-01-01T00:00:10" },
  ];
  for (const c of casos) {
    const rec = nuevoRegistro(`husos-${c.tz}-${c.at}-${nav}`);
    const ctx = await contexto(b, { storage, rec, extra: { timezoneId: c.tz } });
    const page = await ctx.newPage();
    // setFixedTime: la hora del navegador se congela en ese instante LOCAL del huso
    const instante = new Date(new Date(c.at + "Z").getTime() - tzOffsetMin(c.tz, c.at) * 60000);
    await page.clock.setFixedTime(instante);
    const fila = { ...c, instanteUTC: instante.toISOString(), rutas: [] };
    for (const r of ["/", "/calendario", "/tiempo/" + c.at.slice(0, 10), "/calendario/dia/" + c.at.slice(0, 10)]) {
      const v = await visita(page, r);
      const info = await page.evaluate(() => ({ fecha: new Date().toString().slice(0, 33), txt: document.body.innerText.replace(/\s+/g, " ").slice(0, 160), hid: !!document.querySelector("[data-nextjs-dialog]") })).catch(() => ({}));
      fila.rutas.push({ ...v, ...info });
    }
    fila.resumen = resumen(rec); fila.pageerrors = dedupe(rec.pageerrors); fila.hidratacion = rec.consoleErrors.filter((x) => /hydrat/i.test(x.msg)).length;
    fila.foto = await foto(page, `husos-${nav}-${c.tz.replace(/\W+/g, "_")}-${c.at.slice(0, 13).replace(/\W+/g, "")}`);
    out.husos.push(fila);
    console.log(nav, "huso", c.tz, c.at, JSON.stringify(fila.rutas.map((x) => [x.url, x.status, x.errorBoundary, x.blank, x.h1])), "hidr", fila.hidratacion);
    await ctx.close();
  }
}
function tzOffsetMin(tz, at) { // minutos de desfase del huso en ese instante aproximado (fecha local at interpretada como UTC)
  const d = new Date(at + "Z");
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(d);
  const g = (t) => Number(f.find((p) => p.type === t).value);
  return (Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - d.getTime()) / 60000;
}
out.minutos = ((Date.now() - t0) / 60000).toFixed(1);
guardar(`p4-despistado-${nav}`, out);
console.log("FIN", nav, out.minutos, "min");
await b.close();
