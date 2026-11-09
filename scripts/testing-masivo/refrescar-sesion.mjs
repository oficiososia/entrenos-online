// Refresca UNA vez la sesión (el proxy rota el refresh-token) y guarda out/sesion-viva[-nombre].json para que
// todos los contextos paralelos compartan un access-token vigente (evita carreras de rotación). Reejecutar cada <50 min.
import { lanzar, contexto, sesion, BASE, OUT } from "./lib.mjs";
const nombre = process.argv[2] || "atleta-prueba";
const src = sesion(nombre);
const b = await lanzar("chromium");
const ctx = await contexto(b, { storage: src });
const p = await ctx.newPage();
await p.goto(BASE + "/calendario", { waitUntil: "load", timeout: 90000 });
console.log(nombre, "->", p.url());
await ctx.storageState({ path: `${OUT}/sesion-viva${nombre === "atleta-prueba" ? "" : "-" + nombre}.json` });
await b.close();
