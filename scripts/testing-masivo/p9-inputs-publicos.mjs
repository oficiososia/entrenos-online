// Texto hostil ESCRITO (nunca enviado) en los formularios públicos. No usa sesión → seguro en paralelo.
// Uso: node p9-inputs-publicos.mjs <nav>
import { lanzar, contexto, nuevoRegistro, BASE, estadoPantalla, foto, HOSTILES, guardar, resumen, dedupe } from "./lib.mjs";
const nav = process.argv[2] || "chromium";
const b = await lanzar(nav); const filas = [];
for (const r of ["/login", "/recuperar", "/alta", "/poner-contrasena", "/auth/enlace", "/alta/PRUEBA123"]) {
  const rec = nuevoRegistro("pub"); const ctx = await contexto(b, { noStorage: true, rec }); const p = await ctx.newPage();
  let dialogs = 0; p.on("dialog", () => dialogs++);
  await p.goto(BASE + r, { waitUntil: "load", timeout: 60000 }).catch(() => {}); await p.waitForTimeout(800);
  const ins = p.locator("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]), textarea");
  const n = await ins.count();
  const campos = [];
  for (let i = 0; i < n; i++) {
    const el = ins.nth(i); if (!(await el.isVisible().catch(() => false))) continue;
    const meta = await el.evaluate((e) => ({ type: e.type, name: e.name || e.id, max: e.maxLength > 0 ? e.maxLength : null, req: e.required, ac: e.autocomplete, pattern: e.pattern || null })).catch(() => ({}));
    const res = [];
    for (const h of HOSTILES) {
      await el.fill(h, { timeout: 1500 }).catch(() => {});
      const v = await el.evaluate((e) => ({ len: e.value.length, validity: e.checkValidity ? e.checkValidity() : null, msg: e.validationMessage })).catch(() => ({}));
      const ov = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      res.push({ probe: h.slice(0, 14), ...v, overflowX: ov });
    }
    campos.push({ meta, res });
    await el.fill("");
  }
  const e = await estadoPantalla(p);
  filas.push({ ruta: r, inputs: n, campos, dialogs, errorBoundary: e.errorBoundary, writes: rec.writes.length, pageerrors: dedupe(rec.pageerrors) });
  console.log(nav, r, "inputs", n, "dialogs(xss)", dialogs, "EB", e.errorBoundary, JSON.stringify(campos.map((c) => [c.meta.type, c.meta.max, c.meta.req, c.res.filter((x) => x.overflowX).length + "ovX", c.res.filter((x) => x.len > 300).length + "acepta>300"])));
  if (campos.some((c) => c.res.some((x) => x.overflowX))) await foto(p, `inputs-publicos-${nav}-${r.replace(/\W+/g, "_")}`);
  await ctx.close();
}
guardar(`p9-inputs-publicos-${nav}`, filas);
await b.close();
