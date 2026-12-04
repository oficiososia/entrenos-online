// Bateria HTTP de SOLO LECTURA contra una copia local de Nexo (next start) con Supabase de mentira.
// Uso:  node bateria.mjs <variante> [secciones]    variantes: i | ii | iii | iii-sin | iv | v | ii-correo
//       secciones: A,B,C,D,E,F,G,H (por defecto, las de la variante)
import fs from "node:fs";
import { arrancar, SECRETO, SCRATCH, matarTodos, mock } from "./comun.mjs";

const VARIANTES = {
  i: { env: {}, secciones: "ABC", conSecreto: false, nota: "sin secreto" },
  ii: { env: { PREPARAR_CARRERA_DB_SECRET: SECRETO }, secciones: "ABCDEFGH", conSecreto: true, nota: "con secreto" },
  iii: { env: { PREPARAR_CARRERA_DB_SECRET: SECRETO, PREPARAR_DE_MUESTRA: "1", VERCEL_ENV: "production" }, secciones: "B", conSecreto: true, nota: "secreto + PREPARAR_DE_MUESTRA=1 + VERCEL_ENV=production" },
  "iii-sin": { env: { PREPARAR_DE_MUESTRA: "1", VERCEL_ENV: "production" }, secciones: "B", conSecreto: false, nota: "SIN secreto + PREPARAR_DE_MUESTRA=1 + VERCEL_ENV=production" },
  iv: { env: { PREPARAR_CARRERA_DB_SECRET: SECRETO, PREPARAR_DE_MUESTRA: "1" }, secciones: "B", conSecreto: true, nota: "secreto + PREPARAR_DE_MUESTRA=1 sin VERCEL_ENV" },
  v: { env: { PREPARAR_CARRERA_DB_SECRET: SECRETO, PREPARAR_DE_MUESTRA: "1", VERCEL_ENV: "preview" }, secciones: "B", conSecreto: true, nota: "referencia: PREPARAR_DE_MUESTRA=1 + VERCEL_ENV=preview (debe servir)" },
  "ii-correo": { env: { PREPARAR_CARRERA_DB_SECRET: SECRETO, RESEND_API_KEY: "re_fake_0123456789", CORREO_REMITENTE: "Nexo <hola@ejemplo.test>" }, secciones: "I", conSecreto: true, nota: "secreto + proveedor de correo falso (solo activa la casilla; Nexo no envia correo)" },
};

const [, , nombre, secs] = process.argv;
const v = VARIANTES[nombre];
if (!v) { console.error("variante?", Object.keys(VARIANTES)); process.exit(2); }
const seleccion = (secs ?? v.secciones).toUpperCase().split("");
fs.mkdirSync(`${SCRATCH}/resultados`, { recursive: true });
const R = { variante: nombre, nota: v.nota, inicio: new Date().toISOString() };
const ctx = { R, variante: nombre, conSecreto: v.conSecreto };

let srv;
try {
  srv = await arrancar(nombre, v.env);
  await mock.ctl({ reset: true });
  for (const s of seleccion) {
    const t0 = Date.now();
    const mod = { A: "./seccion-abc.mjs", B: "./seccion-abc.mjs", C: "./seccion-abc.mjs", D: "./seccion-d.mjs", E: "./seccion-ef.mjs", F: "./seccion-ef.mjs", G: "./seccion-gh.mjs", H: "./seccion-gh.mjs", I: "./seccion-gh.mjs" }[s];
    const fn = (await import(mod))[`seccion${s}`];
    if (!fn) { console.log("sin seccion", s); continue; }
    try { await mock.ctl({ reset: true }); await fn(ctx); console.log(`seccion ${s} ok (${Date.now() - t0} ms)`); }
    catch (e) { R[`error${s}`] = String(e.stack ?? e); console.log(`seccion ${s} FALLO`, e.message); }
  }
  R.logNexo = srv.logNexo;
} finally {
  R.fin = new Date().toISOString();
  fs.writeFileSync(`${SCRATCH}/resultados/${nombre}.json`, JSON.stringify(R, null, 1));
  srv?.parar(); matarTodos();
}
console.log("guardado", `${SCRATCH}/resultados/${nombre}.json`);
