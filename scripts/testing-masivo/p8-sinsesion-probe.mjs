// Sonda sin sesión (no toca tokens): ¿qué hace cada ruta protegida, con espera larga? Uso: node p8-sinsesion-probe.mjs <nav> ruta,ruta
import { lanzar, contexto, nuevoRegistro, BASE, estadoPantalla, foto } from "./lib.mjs";
const nav = process.argv[2] || "chromium";
const b = await lanzar(nav);
for (const r of (process.argv[3] || "/calendario,/coach,/grupo").split(",")) {
  const rec = nuevoRegistro("sinsesion");
  const ctx = await contexto(b, { noStorage: true, rec }); const p = await ctx.newPage();
  const navs = []; p.on("framenavigated", (f) => f === p.mainFrame() && navs.push(f.url().replace(BASE, "")));
  let st; const t = Date.now(); try { st = (await p.goto(BASE + r, { waitUntil: "load", timeout: 60000 }))?.status(); } catch (e) { st = "ERR " + String(e).split("\n")[0].slice(0, 80); }
  const linea = [];
  for (const ms of [300, 1500, 4000, 8000]) { await p.waitForTimeout(ms === 300 ? 300 : ms - (linea.at(-1)?.ms ?? 0)); const e = await estadoPantalla(p); linea.push({ ms, url: p.url().replace(BASE, ""), len: e.len, h1: e.h1 }); }
  await foto(p, `sinsesion-${nav}-${r.replace(/\W+/g, "_")}`);
  console.log(nav, r, "status", st, "navs", JSON.stringify(navs), JSON.stringify(linea), "writes", rec.writes.length, "ce", rec.consoleErrors.length, rec.consoleErrors.slice(0, 2).map((x) => x.msg.slice(0, 120)));
  await ctx.close();
}
await b.close();
