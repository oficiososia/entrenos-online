// A (apagado/404/timing/fichas), B (rutas de muestra), C (cabeceras).
import { get, pedir, mock, mediana } from "./comun.mjs";
import { fila, FICHA, MARCA_404, dormir, visible } from "./util.mjs";

const RUTAS_BASE = (f = FICHA) => [
  "/preparar", "/preparar/", "/preparar/borja/maraton-sevilla", "/preparar/borja/privacidad", "/preparar/condiciones", "/preparar/borrado",
  `/preparar/mis-datos/${f}`, `/preparar/mis-datos/${f}/descargar`, `/preparar/informe/${f}`, `/preparar/baja/${f}`,
  "/api/preparar", "/api/preparar/baja", `/api/preparar/baja/${f}`, "/preparar/x/y/z", "/preparar/maraton-sevilla",
];
const BYPASS = (f = FICHA) => [
  "/%70reparar/borja/maraton-sevilla", "/preparar%2Fborja%2Fmaraton-sevilla", "//preparar/borja/maraton-sevilla", "/./preparar/borja/maraton-sevilla",
  "/x/../preparar/borja/maraton-sevilla", "/PREPARAR/borja/maraton-sevilla", "/api/preparar%2fbaja/" + f, "/%61pi/preparar/baja/" + f,
  ...["png", "txt", "xml", "map", "svg", "jpg", "ico", "webp", "gif"].map((e) => `/preparar/borja/maraton-sevilla.${e}`),
  ...["png", "txt"].flatMap((e) => [`/preparar/mis-datos/${f}.${e}`, `/preparar/informe/${f}.${e}`, `/preparar/baja/${f}.${e}`, `/preparar/apagado/clave.${e}`, `/preparar/no-existe/clave.${e}`]),
  "/preparar/borja/privacidad.png", "/preparar/borja/maraton-sevilla/", "/preparar/borja/maraton-sevilla?x=1",
];
const CABS_PROXY = [
  {}, { rsc: "1" }, { rsc: "1", "next-router-prefetch": "1", accept: "text/x-component" },
  { "x-middleware-subrequest": "middleware:middleware:middleware:middleware:middleware" }, { "x-middleware-subrequest": "proxy:proxy:proxy:proxy:proxy" },
  { "x-middleware-subrequest": "src/proxy:src/proxy:src/proxy:src/proxy:src/proxy" }, { "x-middleware-prefetch": "1" }, { "x-nextjs-data": "1" },
];

export async function seccionA(ctx) {
  const { R, variante, conSecreto } = ctx;
  const A = (R.A = {});
  // A1: cada ruta (y su version «bypass») con y sin secreto
  A.rutas = {};
  for (const ruta of RUTAS_BASE()) {
    const g = fila(await get(ruta));
    const p = ruta.startsWith("/api/") ? fila(await pedir("POST", ruta)) : null;
    A.rutas[ruta] = { GET: g, POST: p };
  }
  A.bypass = {};
  for (const ruta of BYPASS()) {
    const g = fila(await get(ruta));
    const p = /^\/api|api\//.test(ruta) ? fila(await pedir("POST", ruta)) : null;
    A.bypass[ruta] = { GET: g, POST: p };
  }
  // cabeceras de proxy/RSC sobre una ruta apagada (sin secreto) o de una direccion apagada (con)
  A.cabecerasDeProxy = {};
  const objetivo = conSecreto ? "/preparar/apagado/maraton-sevilla" : "/preparar/borja/maraton-sevilla";
  for (const c of CABS_PROXY) A.cabecerasDeProxy[JSON.stringify(c)] = fila(await get(objetivo, { cabeceras: c }));
  A.cabecerasDeProxyObjetivo = objetivo;

  if (!conSecreto) return;
  // A2: slug desconocido / apagado / encendido / mal formado, 30 muestras
  const casos = {
    desconocido: "/preparar/zzz-desconocido/maraton-sevilla", apagado: "/preparar/apagado/maraton-sevilla", encendido: "/preparar/borja/maraton-sevilla",
    malFormado: "/preparar/A/maraton-sevilla", mayusculas: "/preparar/BORJA/maraton-sevilla",
    "encendido+carreraInexistente": "/preparar/borja/no-existe-xx", "apagado+carreraInexistente": "/preparar/apagado/no-existe-xx", "desconocido+carreraInexistente": "/preparar/zzz-desconocido/no-existe-xx",
    "encendido+claveMalFormada": "/preparar/borja/NO_VALE!", "encendido/privacidad": "/preparar/borja/privacidad", "apagado/privacidad": "/preparar/apagado/privacidad",
  };
  A.estados = {};
  for (const [k, ruta] of Object.entries(casos)) {
    const ms = []; let ult = null; const cuerpos = new Set(); const stat = new Set();
    for (let i = 0; i < 30; i++) {
      const r = await get(ruta); ms.push(r.ms); ult = r; stat.add(r.status);
      cuerpos.add(r.cuerpo.replace(/abierto_en" value="[^"]*"/g, "").replace(/\s+/g, " ").length);
    }
    A.estados[k] = { ruta, ...fila(ult), statusVistos: [...stat], medianaMs: +mediana(ms).toFixed(1), minMs: +Math.min(...ms).toFixed(1), maxMs: +Math.max(...ms).toFixed(1), longitudesDeCuerpo: [...cuerpos].slice(0, 4),
      cabeceras: Object.keys(ult.cabeceras).sort().join(",") };
  }
  // A3: fichas invalidas
  const largo = "a".repeat(5000);
  const malas = {
    "63hex": FICHA.slice(0, 63), "65hex": FICHA + "a", mayusculas: FICHA.toUpperCase(), traversal: "..%2f..%2fetc%2fpasswd", traversal2: "../../../etc/passwd",
    "%2e%2e/": "%2e%2e%2f%2e%2e", barraCodificada: "a%2Fb", barraReal: "a/b", nul: FICHA.slice(0, 60) + "%00abc", nulAlFinal: FICHA + "%00", largo, vacio: "",
    unicode: "%E2%80%AE" + FICHA.slice(0, 60), espacio: FICHA.slice(0, 63) + "%20", crlf: FICHA.slice(0, 60) + "%0d%0aX-A:b", punto: "." , valida: FICHA,
  };
  A.fichas = {};
  await mock.clear();
  for (const [k, f] of Object.entries(malas)) {
    const filas = {};
    for (const [nom, ruta, metodo] of [["mis-datos", `/preparar/mis-datos/${f}`, "GET"], ["informe", `/preparar/informe/${f}`, "GET"], ["baja", `/preparar/baja/${f}`, "GET"], ["descargar", `/preparar/mis-datos/${f}/descargar`, "GET"], ["api-baja", `/api/preparar/baja/${f}`, "POST"]]) {
      const r = await pedir(metodo, ruta);
      const eco = f.length >= 8 && r.cuerpo.includes(decodeURIComponent(f.replace(/%(?![0-9a-f]{2})/gi, "")).slice(0, 20)) && !/valida/.test(k);
      filas[nom] = { ...fila(r), ecoDeLaFicha: eco, trazaDePila: /at .*\(.*:\d+:\d+\)|node_modules|ENOENT|Error:/.test(r.cuerpo) };
    }
    A.fichas[k] = filas;
  }
  const log = await mock.log();
  A.fichasLlamadasALaBase = log.filter((l) => l.path.includes("/rpc/") && !l.path.includes("informe_publico_entrenador")).map((l) => `${l.path.split("/").pop()}:${JSON.stringify(l.body?.p_ficha ?? "").slice(0, 70)}`);
}

export async function seccionB(ctx) {
  const { R } = ctx;
  const rutas = ["/formulario-de-muestra/maraton-sevilla", "/formulario-de-muestra/im-barcelona", "/formulario-de-muestra/privacidad", "/formulario-de-muestra/privacidad?auto=1", "/formulario-de-muestra/no-existe",
    "/enlace-de-muestra/listo", "/enlace-de-muestra/nuevo", "/enlace-de-muestra/pendiente", "/enlace-de-muestra/rechazado", "/enlace-de-muestra/no-existe", "/formulario-de-muestra/maraton-sevilla?flujo=1&auto=1"];
  R.B = {};
  for (const ruta of rutas) {
    const r = await get(ruta);
    R.B[ruta] = { ...fila(r), tieneFormulario: r.cuerpo.includes('name="abierto_en"'), titulo: (/<title>([^<]*)<\/title>/.exec(r.cuerpo) ?? [])[1] ?? null, tituloMuestra: /\(muestra\)/.test(r.cuerpo) };
  }
}

const URLS_C = (f) => ["/preparar/borja/maraton-sevilla", `/preparar/mis-datos/${f}`, `/preparar/mis-datos/${f}/descargar`, `/preparar/informe/${f}`, `/preparar/baja/${f}`, "/preparar/condiciones", "/preparar/borja/privacidad",
  "/preparar/apagado/maraton-sevilla", "/preparar/zzz/clave.png", "/formulario-de-muestra/maraton-sevilla", "/enlace-de-muestra/listo", "/", "/login"];

export async function seccionC(ctx) {
  const { R, conSecreto } = ctx;
  R.C = {};
  const poner = async (k, metodo, ruta) => {
    const r = await pedir(metodo, ruta);
    const raw = r.rawHeaders ?? []; const cuenta = (n) => raw.filter((h, i) => i % 2 === 0 && h.toLowerCase() === n).length;
    const h = r.cabeceras;
    R.C[k] = { status: r.status, csp: h["content-security-policy"] ?? null, xfo: h["x-frame-options"] ?? null, nosniff: h["x-content-type-options"] ?? null, hsts: h["strict-transport-security"] ?? null,
      permisos: h["permissions-policy"] ?? null, referrer: h["referrer-policy"] ?? null, referrerRepetido: cuenta("referrer-policy"), cache: h["cache-control"] ?? null, pragma: h.pragma ?? null, vary: h.vary ?? null, poweredBy: h["x-powered-by"] ?? null,
      cd: h["content-disposition"] ?? null, ctype: h["content-type"] ?? null, cookies: h["set-cookie"] ?? null, ctoNoTodas: !h["content-security-policy"] };
  };
  for (const ruta of URLS_C(FICHA)) await poner(`GET ${ruta}`, "GET", ruta);
  await poner("POST /api/preparar/baja/x", "POST", "/api/preparar/baja/x");
  await poner(`POST /api/preparar/baja/${FICHA}`, "POST", `/api/preparar/baja/${FICHA}`);
  await poner("OPTIONS /preparar/borja/maraton-sevilla", "OPTIONS", "/preparar/borja/maraton-sevilla");
  await poner("HEAD /preparar/borja/maraton-sevilla", "HEAD", "/preparar/borja/maraton-sevilla");
  // la cabecera Allow / CORS de la API
  const o = await pedir("OPTIONS", `/api/preparar/baja/${FICHA}`, { cabeceras: { origin: "http://evil.example", "access-control-request-method": "POST" } });
  R.C.cors = { status: o.status, acao: o.cabeceras["access-control-allow-origin"] ?? null, allow: o.cabeceras.allow ?? null };
  void conSecreto; void MARCA_404; void dormir;
}
