// Verifica los «permission denied» vistos por el monkey: carga limpia (sin monkey) de las pantallas implicadas.
import { lanzar, contexto, nuevoRegistro, BASE, estadoPantalla, foto, dedupe } from "./lib.mjs";
const nav = process.argv[2] || "chromium";
const b = await lanzar(nav); const rec = nuevoRegistro("permisos");
const ctx = await contexto(b, { storage: process.argv[3] || "out/sesion-viva.json", rec }); const p = await ctx.newPage();
const rutas = JSON.parse((await import("node:fs")).readFileSync(new URL("./out/rutas.json", import.meta.url)));
for (const r of rutas.filter((x) => /dia|actividades\/|tiempo/.test(x))) {
  const c0 = rec.consoleErrors.length;
  await p.goto(BASE + r, { waitUntil: "load", timeout: 90000 }).catch(() => {}); await p.waitForTimeout(1500);
  const e = await estadoPantalla(p);
  const nuevos = rec.consoleErrors.slice(c0).map((x) => x.msg.replace(/%c|background:[^;]+;|color:[^;]+;|border-radius:[^ ]+/g, "").slice(0, 160));
  console.log(r, "|", e.h1, "| len", e.len, "| errores:", nuevos.length, JSON.stringify([...new Set(nuevos)]).slice(0, 500));
  console.log("   texto:", (await p.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 200))));
  await foto(p, `permisos-${nav}-${r.replace(/\W+/g, "_")}`);
}
await b.close();
