// ¿Está viva la sesión? Uso: node chequea-sesion.mjs <ruta-storage.json>
import { lanzar, contexto, nuevoRegistro, BASE } from "./lib.mjs";
const b = await lanzar("chromium");
for (const f of process.argv.slice(2)) {
  const ctx = await contexto(b, { storage: f, rec: nuevoRegistro("c") }); const p = await ctx.newPage();
  await p.goto(BASE + "/calendario", { waitUntil: "load", timeout: 90000 }).catch(() => {});
  console.log(f, "->", p.url().replace(BASE, ""));
  await ctx.close();
}
await b.close();
