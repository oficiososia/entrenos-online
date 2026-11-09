// Reproducción de «pantalla en blanco»: carga y toca de uno en uno, esperando hasta 8 s a que aparezca texto.
// Uso: node p6-blank-repro.mjs <chromium|webkit> [sesion.json] [ruta,ruta...]
import { lanzar, contexto, nuevoRegistro, BASE, estadoPantalla, foto, guardar, resumen } from "./lib.mjs";
const nav = process.argv[2] || "chromium";
const storage = process.argv[3] || "out/sesion-viva.json";
const rutas = (process.argv[4] || "/calendario,/actividades,/ajustes,/coach,/").split(",");
const b = await lanzar(nav);
const rec = nuevoRegistro("blank-" + nav);
const ctx = await contexto(b, { storage, rec });
const page = await ctx.newPage();
const out = [];
async function esperaTexto(ms = 8000) {
  const t = Date.now();
  while (Date.now() - t < ms) { const e = await estadoPantalla(page); if (!e.blank) return { ok: true, ms: Date.now() - t, e }; await page.waitForTimeout(250); }
  return { ok: false, ms, e: await estadoPantalla(page) };
}
for (const r of rutas) {
  const t0 = Date.now();
  await page.goto(BASE + r, { waitUntil: "load", timeout: 90000 }).catch(() => {});
  const carga = await esperaTexto();
  const fila = { ruta: r, tras_load_ms_hasta_texto: carga.ms, textoApareceTrasLoad: carga.ok, toques: [] };
  const n = await page.locator("button:visible, a[href]:visible, summary:visible").count();
  fila.candidatos = n;
  for (let i = 0; i < Math.min(n, 12); i++) {
    const el = page.locator("button:visible, a[href]:visible, summary:visible").nth(i);
    const desc = await el.evaluate((e) => (e.getAttribute("aria-label") || e.innerText || e.getAttribute("href") || "").slice(0, 30)).catch(() => "?");
    await el.tap({ timeout: 800, noWaitAfter: true }).catch(() => {});
    await el.tap({ timeout: 300, noWaitAfter: true, force: true }).catch(() => {});
    const w = await esperaTexto(6000);
    const info = await page.evaluate(() => ({ url: location.pathname, html: document.body?.innerHTML.length, hijos: document.body?.children.length, vt: !!document.querySelector("::view-transition"), op: getComputedStyle(document.body).opacity, vis: getComputedStyle(document.body).visibility })).catch(() => ({}));
    fila.toques.push({ i, desc, blankPersiste: !w.ok, msHastaTexto: w.ms, ...info });
    if (!w.ok) { fila.foto = await foto(page, `blank-repro-${nav}-${r.replace(/\W+/g, "_")}-${i}`); await page.goto(BASE + r, { waitUntil: "load" }).catch(() => {}); await esperaTexto(); }
    else if (new URL(page.url()).pathname !== new URL(BASE + r).pathname) { await page.goto(BASE + r, { waitUntil: "load" }).catch(() => {}); await esperaTexto(); }
  }
  out.push(fila);
  console.log(nav, r, JSON.stringify({ textoApareceTrasLoad: fila.textoApareceTrasLoad, ms: fila.tras_load_ms_hasta_texto, candidatos: n, blanks: fila.toques.filter((x) => x.blankPersiste).length, lentos: fila.toques.filter((x) => x.msHastaTexto > 1500).length, ms_total: Date.now() - t0 }));
}
guardar(`p6-blank-${nav}`, { out, resumen: resumen(rec) });
await b.close();
