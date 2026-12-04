import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import fs from "node:fs";
import { SECRETO, SCRATCH, COPIA, get, pedir } from "./comun.mjs";
import { cuerpoDeAccion, llamar } from "./accion.mjs";

export const FICHA = "a1b2c3d4".repeat(8);          // 64 hex
export const FICHA_B = "0f".repeat(32);
export const MARCA_404 = "No encontramos esa pantalla";
export const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** ui404 = 200 + la meta robots=noindex que anade notFound() al streamear (el HTML visible va vacio y la pantalla 404 llega por streaming; el texto �No encontramos esa pantalla� sale en TODAS las paginas dentro del payload RSC). */
/** El HTML visible: sin <script> ni <template> (Next mete la pantalla de 404 en el payload RSC de toda pagina: falso positivo). */
export const visible = (h = "") => h.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<template[\s\S]*?<\/template>/g, "");

/** Resumen de una respuesta para las tablas. */
export const fila = (r) => ({
  status: r.status, err: r.error, ctype: (r.cabeceras["content-type"] ?? "").split(";")[0], bytes: r.bytes ?? r.cuerpo?.length,
  ui404: r.status === 200 && /<meta name="robots" content="noindex"\/>/.test(r.cuerpo ?? ""), textoNotFound: r.cuerpo?.trim() === "Not Found",
  loc: r.cabeceras.location ?? r.cabeceras["x-action-redirect"] ?? null, cache: r.cabeceras["cache-control"] ?? null,
});

// ── la huella de IP, igual que lib/preparacion-carrera/solicitud-publica.ts ──
function agruparIp(ip) {
  const t = ip.trim().toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  const v4 = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(t);
  if (v4) return isIP(v4[1]) === 4 ? v4[1] : null;
  const tipo = isIP(t);
  if (tipo === 4) return t;
  if (tipo !== 6) return null;
  const grupos = (p) => { if (!p) return []; const g = p.split(":"); const u = g[g.length - 1]; if (!u.includes(".")) return g; const [a, b, c, d] = u.split(".").map(Number); return [...g.slice(0, -1), ((a << 8) | b).toString(16), ((c << 8) | d).toString(16)]; };
  const [cab, cola] = t.includes("::") ? t.split("::") : [t, null];
  const a = grupos(cab), b = cola === null ? [] : grupos(cola);
  const todos = [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return `${todos.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
}
export function huellaDeIp(ip, secreto = SECRETO) {
  const clave = createHmac("sha256", secreto).update("preparar-carrera:ip").digest();
  return createHmac("sha256", clave).update(agruparIp(ip) ?? ip.trim().toLowerCase()).digest("hex");
}
/** Que IP (de una lista de candidatas) produjo esta huella. */
export const ipDeLaHuella = (h, candidatas = ["127.0.0.1", "::1", "::ffff:127.0.0.1", "0.0.0.0", "unknown", "", "localhost", "192.168.18.9", "203.0.113.7", "203.0.113.8", "198.51.100.9", "1.2.3.4", "9.9.9.9", "10.9.9.9", "evil", "203.0.113.50"]) => candidatas.find((c) => huellaDeIp(c) === h) ?? null;

// ── hora firmada, igual que anti-bots.ts ──
export const firmar = (clave, t, secreto = SECRETO) => createHmac("sha256", createHmac("sha256", secreto).update("preparar-carrera:abierto").digest()).update(`${clave}:${t}`).digest("hex");
export const horaFirmada = (clave, t, secreto = SECRETO) => `${t}.${firmar(clave, t, secreto)}`;

/** Datos de carrera (fixture) con ids que da el mock. */
export const carrerasFixture = () => JSON.parse(fs.readFileSync(`${COPIA}/lib/preparacion-carrera/carreras-de-muestra.json`, "utf8"));

export const IDS = () => {
  const m = JSON.parse(fs.readFileSync(`${COPIA}/.next/server/server-reference-manifest.json`, "utf8")).node;
  const out = {}; for (const [id, v] of Object.entries(m)) (out[v.exportedName] ??= []).push(id);
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v[0]]));
};
