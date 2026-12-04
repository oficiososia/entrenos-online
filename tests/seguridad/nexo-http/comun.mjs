// Utilidades comunes de la bateria HTTP de Nexo (solo contra una copia local con mock de Supabase).
import http from "node:http";
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const AQUI = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
export const SCRATCH = process.env.NEXO_SCRATCH ?? "C:/Users/migue/AppData/Local/Temp/claude/8af7fa85a8a1a8db/7d9f545c-e2c6-4bdf-8f09-c33dc2e9e555/scratchpad";
export const COPIA = process.env.NEXO_DIR ?? `${SCRATCH}/nexo-copia`;
export const NEXO_PORT = Number(process.env.NEXO_PORT ?? 3401);
export const MOCK_PORT = Number(process.env.MOCK_PORT ?? 3402);
export const SECRETO = "s3cr3t-" + "k9Xq2LmZ8vTn4RbY6wHc1DfG0jPa5UeS".slice(0, 33); // 40 chars
export const SINK_PORT = 3403;
export const FIXTURE = `${COPIA}/lib/preparacion-carrera/carreras-de-muestra.json`;

/** Peticion HTTP cruda (el path va tal cual, sin normalizar). */
export function pedir(metodo, ruta, { cabeceras = {}, cuerpo = null, puerto = NEXO_PORT, timeout = 60000 } = {}) {
  return new Promise((resolve, reject) => {
    const t0 = process.hrtime.bigint();
    const r = http.request({ host: "127.0.0.1", port: puerto, method: metodo, path: ruta, headers: cabeceras, timeout, insecureHTTPParser: false }, (res) => {
      const trozos = [];
      res.on("data", (c) => trozos.push(c));
      res.on("end", () => {
        const ms = Number(process.hrtime.bigint() - t0) / 1e6;
        const buf = Buffer.concat(trozos);
        resolve({ status: res.statusCode, cabeceras: res.headers, rawHeaders: res.rawHeaders, cuerpo: buf.toString("utf8"), bytes: buf.length, ms });
      });
    });
    r.on("error", (e) => resolve({ status: 0, error: String(e.code ?? e.message), cabeceras: {}, cuerpo: "", ms: Number(process.hrtime.bigint() - t0) / 1e6 }));
    r.on("timeout", () => { r.destroy(new Error("timeout")); });
    if (cuerpo !== null) r.write(cuerpo);
    r.end();
  });
}
export const get = (ruta, o) => pedir("GET", ruta, o);

export const mock = {
  ctl: (obj) => pedir("POST", "/__ctl", { puerto: MOCK_PORT, cuerpo: JSON.stringify(obj), cabeceras: { "content-type": "application/json" } }),
  log: async () => JSON.parse((await pedir("GET", "/__ctl/log", { puerto: MOCK_PORT })).cuerpo),
  clear: () => pedir("POST", "/__ctl/clear", { puerto: MOCK_PORT }),
};

export const mediana = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

const hijos = [];
export function lanzar(nombre, cmd, args, { env = {}, cwd, logFile }) {
  const out = fs.openSync(logFile, "a");
  const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", out, out], windowsHide: true });
  hijos.push(p);
  p.nombre = nombre;
  return p;
}
export function matar(p) {
  if (!p || p.exitCode !== null) return;
  try { execSync(`taskkill /PID ${p.pid} /T /F`, { stdio: "ignore" }); } catch {}
}
export function matarTodos() { hijos.forEach(matar); }

export async function esperarPuerto(puerto, ms = 60000) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    const r = await pedir("GET", "/__nada", { puerto, timeout: 3000 });
    if (r.status) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

/** Arranca mock + `next start` con un entorno; devuelve {parar}. */
export async function arrancar(etiqueta, envNexo, { mockLog } = {}) {
  const logs = `${SCRATCH}/logs`; fs.mkdirSync(logs, { recursive: true });
  const logNexo = `${logs}/nexo-${etiqueta}.log`; fs.writeFileSync(logNexo, "");
  const m = lanzar("mock", process.execPath, [`${AQUI}/mock-supabase.mjs`], { env: { MOCK_PORT: String(MOCK_PORT), MOCK_LOG: mockLog ?? `${logs}/mock-${etiqueta}.jsonl`, MOCK_FIXTURE: FIXTURE }, cwd: AQUI, logFile: `${logs}/mock-proc.log` });
  if (!(await esperarPuerto(MOCK_PORT, 10000))) throw new Error("mock no arranca");
  const n = lanzar("nexo", process.execPath, [`${COPIA}/node_modules/next/dist/bin/next`, "start", "-p", String(NEXO_PORT)], {
    env: { NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${MOCK_PORT}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: "dummy", NODE_ENV: "production", ENTRENADOR_APP_URL: "http://127.0.0.1:3403", ...envNexo },
    cwd: COPIA, logFile: logNexo,
  });
  if (!(await esperarPuerto(NEXO_PORT, 60000))) throw new Error("nexo no arranca; ver " + logNexo);
  return { logNexo, parar: () => { matar(n); matar(m); } };
}
