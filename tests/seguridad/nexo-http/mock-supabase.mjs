// MOCK de Supabase para la bateria HTTP de Nexo (solo pruebas, nunca produccion).
// Uso: MOCK_FIXTURE=<carreras.json> MOCK_LOG=<fichero.jsonl> [MOCK_PORT=3402] node mock-supabase.mjs
// Control: POST /__ctl {"fn":"<rpc>","status":200,"body":<json>,"delay":0}  (fija la respuesta de una RPC)
//          POST /__ctl {"entrenadores":{"borja":true,"apagado":false}}      (interruptor por direccion)
//          POST /__ctl {"reset":true}  |  GET /__ctl/log  |  POST /__ctl/clear
import http from "node:http";
import fs from "node:fs";

const PORT = Number(process.env.MOCK_PORT ?? 3402);
const LOG = process.env.MOCK_LOG ?? "mock.log.jsonl";
const FIXTURE = process.env.MOCK_FIXTURE;
let carreras = FIXTURE ? JSON.parse(fs.readFileSync(FIXTURE, "utf8")) : [];
carreras = carreras.map((c, i) => ({ id: c.id ?? `00000000-0000-4000-8000-00000000000${i + 1}`, ...c }));

const FICHA_OK = "a".repeat(64);
const defaults = () => ({
  entrenadores: { borja: true, apagado: false },
  rpc: {
    informe_publico_formulario: { body: { nombre: "Borja Coach", entrega_automatica: false, retraso_min: 0 } },
    informe_publico_pedir: { body: { resultado: "ok", peticion_id: "11111111-1111-4111-8111-111111111111", informe_id: "22222222-2222-4222-8222-222222222222", ficha: FICHA_OK } },
    peticion_informe_entrenador: { body: "Borja Coach" },
  },
});
let estado = defaults();
let tablasForzadas = {}; // { tabla: {status, body} }
fs.writeFileSync(LOG, "");

function log(o) { fs.appendFileSync(LOG, JSON.stringify(o) + "\n"); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString("utf8");
  const url = new URL(req.url, "http://x");
  const send = (status, body, extra = {}) => {
    res.writeHead(status, { "Content-Type": "application/json", ...extra });
    res.end(typeof body === "string" ? body : JSON.stringify(body));
  };

  if (url.pathname === "/__ctl") {
    const j = raw ? JSON.parse(raw) : {};
    if (j.reset) { estado = defaults(); tablasForzadas = {}; carreras = JSON.parse(fs.readFileSync(FIXTURE, "utf8")).map((c, i) => ({ id: c.id ?? `00000000-0000-4000-8000-00000000000${i + 1}`, ...c })); }
    if (j.carreras) carreras = j.carreras;
    if (j.tabla) tablasForzadas[j.tabla] = { status: j.status ?? 200, body: j.body };
    if (j.entrenadores) estado.entrenadores = { ...estado.entrenadores, ...j.entrenadores };
    if (j.fn) estado.rpc[j.fn] = { status: j.status ?? 200, body: j.body, delay: j.delay ?? 0, raw: j.raw };
    return send(200, { ok: true });
  }
  if (url.pathname === "/__ctl/log") return send(200, fs.readFileSync(LOG, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));
  if (url.pathname === "/__ctl/clear") { fs.writeFileSync(LOG, ""); return send(200, { ok: true }); }

  let body = null;
  try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
  log({ t: Date.now(), method: req.method, path: url.pathname + url.search, body });

  if (url.pathname.startsWith("/auth/v1/")) {
    if (url.pathname.endsWith("/.well-known/jwks.json")) return send(200, { keys: [] });
    return send(401, { code: 401, msg: "no user" });
  }
  const rpc = /^\/rest\/v1\/rpc\/(.+)$/.exec(url.pathname);
  if (rpc && req.method === "POST") {
    const fn = rpc[1];
    if (fn === "informe_publico_entrenador" && !estado.rpc[fn]) {
      const on = estado.entrenadores[body?.p_entrenador] === true;
      return send(200, on);
    }
    if (fn === "informe_publico_formulario" && estado.entrenadores[body?.p_entrenador] !== true) return send(200, "null");
    const cfg = estado.rpc[fn];
    if (cfg) {
      if (cfg.delay) await sleep(cfg.delay);
      if (cfg.raw !== undefined) return send(cfg.status ?? 200, cfg.raw);
      return send(cfg.status ?? 200, cfg.body === undefined ? "null" : cfg.body);
    }
    return send(200, true);
  }
  const tabla = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname);
  if (tabla && req.method === "GET") {
    if (tablasForzadas[tabla[1]]) return send(tablasForzadas[tabla[1]].status, tablasForzadas[tabla[1]].body);
    let filas = [];
    if (tabla[1] === "carreras_catalogo") {
      filas = carreras.filter((c) => {
        for (const [k, v] of url.searchParams) {
          const m = /^(eq|gte)\.(.*)$/.exec(v);
          if (!m) continue;
          if (m[1] === "eq" && k in c && String(c[k]) !== m[2]) return false;
          if (m[1] === "gte" && k in c && String(c[k]) < m[2]) return false;
        }
        return true;
      });
      const lim = Number(url.searchParams.get("limit") ?? 0);
      if (lim) filas = filas.slice(0, lim);
    }
    if ((req.headers.accept ?? "").includes("vnd.pgrst.object")) {
      return filas.length ? send(200, filas[0]) : send(406, { code: "PGRST116", message: "no rows" });
    }
    return send(200, filas);
  }
  return send(200, []);
}).listen(PORT, "127.0.0.1", () => console.log("mock supabase en", PORT));

// SUMIDERO de la app del entrenador (ENTRENADOR_APP_URL): para que ninguna prueba toque produccion y ver lo que Nexo le manda.
const SINK = Number(process.env.MOCK_SINK_PORT ?? 3403);
http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  log({ t: Date.now(), sink: true, method: req.method, path: req.url, firma: Boolean(req.headers["x-preparar-firma"] ?? Object.keys(req.headers).find((h) => /firma/i.test(h))), body: Buffer.concat(chunks).toString("utf8").slice(0, 500) });
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ resultado: "generando" }));
}).listen(SINK, "127.0.0.1");
