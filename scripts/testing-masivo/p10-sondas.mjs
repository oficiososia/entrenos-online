// Sondas puntuales con captura (necesita sesión → NO en paralelo con otra cosa).
// Uso: node p10-sondas.mjs <nav> [sesion.json]
import { lanzar, contexto, nuevoRegistro, BASE, estadoPantalla, foto, sleep } from "./lib.mjs";
const nav = process.argv[2] || "chromium";
const storage = process.argv[3] || "out/sesion-viva-gonzalo.json";
const b = await lanzar(nav);
const rec = nuevoRegistro("sondas");
const ctx = await contexto(b, { storage, rec });
const p = await ctx.newPage();
const dump = async (nombre, extra = "") => { const e = await estadoPantalla(p); const t = await p.evaluate(() => document.body?.innerText.replace(/\s+/g, " ").slice(0, 140)).catch(() => ""); console.log(nav, nombre, "| url", p.url().replace(BASE, ""), "| h1", e.h1, "| len", e.len, extra, "|", t); await foto(p, `sonda-${nav}-${nombre}`); };
for (const [n, u] of [["dia-imposible-0229", "/calendario/dia/2026-02-29"], ["dia-imposible-9999", "/calendario/dia/9999-99-99"], ["tiempo-pasado", "/tiempo/2026-10-25"], ["tiempo-fin-de-anio", "/tiempo/2026-12-31"], ["coach", "/coach"], ["tiempo-comparar-larga", "/tiempo/comparar/" + "A".repeat(200)]]) {
  await p.goto(BASE + u, { waitUntil: "load", timeout: 60000 }).catch(() => {}); await p.waitForTimeout(5000); await dump(n);
}
// offline: toque en una pestaña sin red -> ¿hay aviso? (sin recargar)
await p.goto(BASE + "/calendario", { waitUntil: "load" }); await p.waitForTimeout(1500);
const antes = await p.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
await ctx.setOffline(true);
await p.locator("nav a[href='/coach']").first().tap({ timeout: 3000, noWaitAfter: true }).catch(() => {});
await sleep(3500); await dump("offline-tras-tocar-coach");
const despues = await p.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
console.log(nav, "offline: texto cambió?", antes !== despues, "| aria-live/alert presentes:", await p.locator("[role=alert], [role=status], [aria-live]").count(), "| 'sin conexión' en texto:", /sin conexi|offline|no hay conexi/i.test(despues));
await ctx.setOffline(false); await sleep(2500);
await p.locator("nav a[href='/coach']").first().tap({ timeout: 3000, noWaitAfter: true }).catch(() => {});
await sleep(3500); await dump("online-de-vuelta-tras-tocar-coach");
await ctx.close(); await b.close();
