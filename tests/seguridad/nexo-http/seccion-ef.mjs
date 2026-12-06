// E: pagina del enlace personal (XSS, URLs de terceros, service worker). F: server actions del enlace personal.
import fs from "node:fs";
import path from "node:path";
import { get, pedir, mock, NEXO_PORT, AQUI } from "./comun.mjs";
import { accionesDeLaPagina, cuerpoSimple, llamar } from "./accion.mjs";
import { FICHA, IDS, dormir, carrerasFixture } from "./util.mjs";

const XSS = `<img src=x onerror=alert('XSS1')>"'</script><script>alert('XSS2')</script>`;
const SALTAR = /^(clave|tipo|kind|origen|estado|id|.*_id|.*_at|fecha.*|version|deporte|distancia|region|pais|unidad|zona|modo|slug|icono|color|marca_distancia|visible|motivo|fase|momento|prioridad|canal|fuente_tipo|tramo.*|sello|reglas_version|modelo)$/i;
const ES_URL = /(^|_)(url|web|href|enlace|link|fuente|fuentes_url|guia_atleta_url|normativa_url)(_|$)/i;

/** Inyecta XSS en todas las cadenas «de texto»; en las claves que parecen URL pone javascript:. */
function inyectar(o, k = "") {
  if (typeof o === "string") {
    if (SALTAR.test(k) || /^\d{4}-\d\d-\d\d/.test(o) || /^[0-9a-f-]{32,}$/i.test(o) || o === "") return o;
    if (ES_URL.test(k) && /^https?:/.test(o)) return "javascript:alert('XSSURL')";
    return o + " " + XSS;
  }
  if (Array.isArray(o)) return o.map((x) => inyectar(x, k));
  if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).map(([kk, v]) => [kk, inyectar(v, kk)]));
  return o;
}

export function payloadDeVer({ estado = "listo", xss = true, motivo = null } = {}) {
  // La fila de prueba ORIGINAL, la de este repo (Nexo tenía una copia junto a su pintor retirado, 6-dic).
  const fila = JSON.parse(fs.readFileSync(path.resolve(AQUI, "../../../components/competiciones/fila-con-ocultas.json"), "utf8"));
  fila.secciones = fila.secciones.map((s) => ({ ...s, visible: true }));
  const informe = xss ? inyectar(fila) : fila;
  const base = {
    peticion: { peticion_id: "11111111-1111-4111-8111-111111111111", email: xss ? "x@example.com" : null, aviso_por_correo: false, tramo_edad: "18_o_mas", actualizar_d7: true, respuestas: { objetivo: "mejorar", experiencia: "repite" }, fecha_carrera: "2027-02-21", pedida_at: new Date(Date.now() - 3600_000).toISOString(), confirmada_at: null, aviso_listo: null },
    carrera: { clave: "maraton-sevilla", nombre: xss ? `Maraton ${XSS}` : "Maraton de Sevilla", edicion: 2027, ciudad: xss ? `Sevilla ${XSS}` : "Sevilla" },
    casillas: [{ tipo: "informe_carrera", version: xss ? `v${XSS}` : "v1", otorgado: true, texto: xss ? XSS : "texto", marcada_at: "2026-12-01T10:00:00Z", confirmada_at: null }],
    lista_comercial: false,
    informe: { ...informe, informe_id: "22222222-2222-4222-8222-222222222222", estado: estado === "listo" ? "listo" : "pendiente", rechazado_at: estado === "rechazado" ? "2026-12-02T10:00:00Z" : null, rechazo_motivo: estado === "rechazado" ? (motivo ?? (xss ? XSS : "No puedo")) : null, entregado_at: estado === "listo" ? "2026-12-02T12:00:00Z" : null, preparando: false, listo_hacia: null,
      cifras: estado === "listo" ? informe.cifras : { ...informe.cifras, plan: undefined } },
  };
  return base;
}

const ATRIBUTOS = /\b(src|href|action|data|poster|formaction|ping)=("([^"]*)"|'([^']*)')/gi;
const esExterno = (u) => /^(https?:)?\/\//i.test(u) && !new RegExp(`^(https?:)?//(127\\.0\\.0\\.1|localhost):${NEXO_PORT}`).test(u);

export async function seccionE(ctx) {
  const { R } = ctx;
  const E = (R.E = {});
  const NOMBRE = `Borja ${XSS}`;
  await mock.ctl({ fn: "peticion_informe_entrenador", body: NOMBRE });
  await mock.ctl({ fn: "informe_publico_formulario", body: { nombre: NOMBRE, entrega_automatica: false, retraso_min: 0 } });
  const paginas = {};
  for (const [nombre, estado] of [["listo", "listo"], ["rechazado", "rechazado"], ["pendiente", "pendiente"]]) {
    await mock.ctl({ fn: "peticion_informe_ver", body: payloadDeVer({ estado }) });
    const r = await get(`/preparar/mis-datos/${FICHA}`);
    paginas[nombre] = r;
  }
  // el formulario con catalogo y nombre hostiles
  const cat = carrerasFixture().map((c, i) => ({ id: `00000000-0000-4000-8000-00000000000${i + 1}`, ...c }));
  cat[0] = { ...cat[0], nombre: `Zurich ${XSS}`, ciudad: `Sevilla ${XSS}`, descripcion: `desc ${XSS}`, web_oficial: "javascript:alert('XSSWEB')", guia_atleta_url: "javascript:alert('XSSGUIA')", normativa_url: "javascript:alert('XSSNORM')" };
  await mock.ctl({ carreras: cat });
  paginas.formulario = await get("/preparar/borja/maraton-sevilla");
  paginas.privacidad = await get("/preparar/borja/privacidad");
  paginas.baja = await get(`/preparar/baja/${FICHA}`);
  E.paginas = {};
  const todasLasUrls = new Set();
  for (const [n, r] of Object.entries(paginas)) {
    const h = r.cuerpo;
    // HTML sin los scripts de payload RSC para el analisis de ejecutables
    const sinPayload = h.replace(/<script[^>]*>self\.__next_f[\s\S]*?<\/script>/g, "");
    const rawImg = (sinPayload.match(/<img src=x onerror=alert\('XSS1'\)>/g) ?? []).length;
    const rawScript = (sinPayload.match(/<script>alert\('XSS2'\)<\/script>/g) ?? []).length;
    const escapadas = (h.match(/&lt;img src=x onerror=alert\(&#x27;XSS1&#x27;\)&gt;|&lt;img src=x onerror=alert\(&#39;XSS1&#39;\)&gt;/g) ?? []).length;
    const enPayloadSinEscapar = (h.match(/<img src=x onerror/g) ?? []).length;
    const jsHref = [...h.matchAll(/(href|src|action)=("|')\s*javascript:[^"']*/gi)].map((m) => m[0].slice(0, 60));
    const jsEnPayload = (h.match(/javascript:alert/g) ?? []).length;
    const urls = [];
    for (const m of h.matchAll(ATRIBUTOS)) urls.push(m[3] ?? m[4]);
    for (const m of h.matchAll(/url\(\s*["']?([^"')]+)/g)) urls.push(m[1]);
    for (const m of h.matchAll(/https?:\/\/[^"'\s<>)\\]+/g)) urls.push(m[0]);
    urls.forEach((u) => todasLasUrls.add(u));
    const externas = [...new Set(urls.filter(esExterno))];
    E.paginas[n] = {
      status: r.status, bytes: r.bytes, titulo: (/<title>([^<]*)<\/title>/.exec(h) ?? [])[1]?.slice(0, 120), etiquetasImgSinEscaparFueraDelPayload: rawImg, scriptXSS2SinEscapar: rawScript, escapadasComoEntidades: escapadas,
      imgSinEscaparEnTodoElHtml: enPayloadSinEscapar, hrefJavascriptEnDOM: jsHref, javascriptAlertEnTodoElHtml: jsEnPayload,
      externas, externasConFicha: externas.filter((u) => u.includes(FICHA)), metaReferrer: (h.match(/<meta name="referrer"[^>]*>/g) ?? []), conTargetBlankSinRel: [...h.matchAll(/<a [^>]*target="_blank"[^>]*>/g)].map((m) => m[0]).filter((a) => !/rel="[^"]*noopener/.test(a)).length,
      enlacesBlank: [...h.matchAll(/<a [^>]*target="_blank"[^>]*>/g)].length, scriptsInline: (h.match(/<script(?![^>]*src)[^>]*>/g) ?? []).length,
    };
  }
  // contenido del JSON de «descargar» con XSS (tipo application/json + nosniff)
  await mock.ctl({ fn: "peticion_informe_ver", body: payloadDeVer({ estado: "listo" }) });
  const d = await get(`/preparar/mis-datos/${FICHA}/descargar`);
  E.descargar = { status: d.status, ctype: d.cabeceras["content-type"], cd: d.cabeceras["content-disposition"], nosniff: d.cabeceras["x-content-type-options"], cache: d.cabeceras["cache-control"], contieneXSSsinEscapar: d.cuerpo.includes("<img src=x"), validoComoJSON: (() => { try { JSON.parse(d.cuerpo); return true; } catch { return false; } })() };
  // terceros en los chunks JS que carga la pagina del enlace personal
  const h = paginas.listo.cuerpo;
  const chunks = [...new Set([...h.matchAll(/\/_next\/static\/[^"'\\\s]+\.js/g)].map((m) => m[0]))];
  const hosts = {};
  for (const c of chunks) { const j = await get(c); for (const m of j.cuerpo.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})[^"'`\s)]*/gi)) (hosts[m[1]] ??= new Set()).add(m[0].slice(0, 80)); }
  E.hostsEnLosChunks = Object.fromEntries(Object.entries(hosts).filter(([h2]) => !/w3\.org|reactjs\.org|react\.dev|nextjs\.org|github\.com\/|developer\.mozilla|schema\.org|localhost|example\.(com|org)|xmlns|tc39|bit\.ly|facebook/i.test(h2)).map(([k, v]) => [k, [...v].slice(0, 3)]));
  E.chunksRevisados = chunks.length;
  E.urlsExternasEnLasPaginas = [...todasLasUrls].filter(esExterno).slice(0, 40);
  // CSS/HTML: recursos remotos (img/script/link/iframe/fetch)
  E.etiquetasRemotas = {};
  for (const [n, r] of Object.entries(paginas)) E.etiquetasRemotas[n] = [...r.cuerpo.matchAll(/<(img|script|link|iframe|source|video|audio|embed|object)\b[^>]*\b(?:src|href|data)="(https?:[^"]+)"/gi)].map((m) => `${m[1]} ${m[2]}`).slice(0, 10);

  // service worker
  const sw = await get("/sw.js");
  E.serviceWorker = { status: sw.status, cache: sw.cabeceras["cache-control"], swAllowed: sw.cabeceras["service-worker-allowed"],
    manejaNavegaciones: /req\.mode === "navigate"/.test(sw.cuerpo), navegacionesSoloRed: /mode === "navigate"[\s\S]{0,200}fetch\(req\)\.catch/.test(sw.cuerpo),
    cacheaPreparar: /preparar/.test(sw.cuerpo), cachePut: (sw.cuerpo.match(/cache\.put/g) ?? []).length, fragmentoCacheable: (/function isCacheableAsset[\s\S]*?\n}/.exec(sw.cuerpo) ?? [""])[0].replace(/\s+/g, " ").slice(0, 400) };
  // registro del SW: solo en la app autenticada?
  E.registroDelSW = { registraEnPaginasPreparar: /serviceWorker\.register/.test(h) || /registrar|registerSW/i.test(h) };
  E.cabecerasDeCache = Object.fromEntries(Object.entries(paginas).map(([n, r]) => [n, r.cabeceras["cache-control"]]));
  // host header: enlace «guarda esta pagina» y el que se cifrara en el aviso
  const rh = await get(`/preparar/mis-datos/${FICHA}`, { cabeceras: { "x-forwarded-host": "evil.example", "x-forwarded-proto": "https" } });
  E.hostHeaderReflejado = { enPagina: rh.cuerpo.includes("evil.example"), ocurrencias: (rh.cuerpo.match(/evil\.example/g) ?? []).length };
  const rh2 = await get(`/preparar/mis-datos/${FICHA}`, { cabeceras: { host: "evil.example:80" } });
  E.hostHeaderReflejado2 = { status: rh2.status, enPagina: rh2.cuerpo.includes("evil.example") };
  await mock.ctl({ reset: true });
}

export async function seccionF(ctx) {
  const { R } = ctx;
  const F = (R.F = { fetch: {}, mpa: {}, ajenas: {} });
  const ids = IDS();
  const nombres = ["quitarD7Accion", "bajaComercialAccion", "borrarTodoAccion", "quitarAvisoListoAccion"];
  F.ids = Object.fromEntries(nombres.map((n) => [n, ids[n]]));
  await mock.ctl({ fn: "peticion_informe_ver", body: payloadDeVer({ estado: "pendiente", xss: false }) });
  const ruta = `/preparar/mis-datos/${FICHA}`;
  const { acciones } = await accionesDeLaPagina(ruta);
  F.accionesEnLaPagina = acciones.map((a) => ({ id: a.id.slice(0, 10), bound: a.bound }));
  const fichas = { buena: FICHA, "x?y": "x?y", "//evil.example": "//evil.example", "../../": "../../", "https://evil.example": "https://evil.example", "\\\\evil": "\\\\evil.example", "@evil": "@evil.example", crlf: "a\r\nSet-Cookie: x=1", crlfCod: "a%0d%0aSet-Cookie:x=1", "#frag": "a#b", vacia: "", nulo: "a\u0000b", espacios: "a b", unicode: "‮evil", largo: "a".repeat(3000), "{json}": { a: 1 } };
  for (const nombre of nombres.slice(0, 3)) {
    for (const [fn, f] of Object.entries(fichas)) {
      await mock.clear();
      const r = await llamar(ruta, ids[nombre], await cuerpoSimple([f]));
      await dormir(40);
      const l = (await mock.log()).filter((x) => !x.sink && x.path.includes("/rpc/"));
      F.fetch[`${nombre} ficha=${fn}`] = { status: r.status, redirect: r.redirect, location: r.location, setCookie: r.cabeceras["set-cookie"] ?? null, rpcs: l.map((x) => `${x.path.split("/").pop()}(${JSON.stringify(x.body?.p_ficha ?? null).slice(0, 40)})`).join(" "), cuerpo: r.status !== 200 ? r.cuerpo.slice(0, 80) : undefined };
    }
  }
  // MPA (formulario sin JS): 303 + Location
  async function mpa(nombre, id, f, { origin = `http://127.0.0.1:${NEXO_PORT}` } = {}) {
    const fd = new FormData();
    fd.append("$ACTION_REF_1", ""); fd.append("$ACTION_1:0", JSON.stringify({ id, bound: "$@1" })); fd.append("$ACTION_1:1", JSON.stringify([f])); fd.append("$ACTION_KEY", "k");
    const rq = new Request("http://x/", { method: "POST", body: fd });
    const b = Buffer.from(await rq.arrayBuffer());
    await mock.clear();
    const r = await pedir("POST", ruta, { cabeceras: { "content-type": rq.headers.get("content-type"), "content-length": String(b.length), origin, host: `127.0.0.1:${NEXO_PORT}` }, cuerpo: b });
    const l = (await mock.log()).filter((x) => !x.sink && x.path.includes("/rpc/"));
    F.mpa[`${nombre} ficha=${JSON.stringify(f).slice(0, 30)}`] = { status: r.status, location: r.cabeceras.location ?? null, rawLocation: r.rawHeaders?.filter((h, i) => i % 2 === 1 && /^\/preparar|evil/.test(h)).slice(0, 2), rpcs: l.map((x) => x.path.split("/").pop()).join(" "), cuerpo: r.cuerpo.slice(0, 70).replace(/\s+/g, " ") };
  }
  for (const f of [FICHA, "x?y", "//evil.example", "../../", "a\r\nSet-Cookie: x=1", "https://evil.example"]) await mpa("bajaComercialAccion", ids.bajaComercialAccion, f);
  await mpa("bajaComercialAccion (Origin evil)", ids.bajaComercialAccion, FICHA, { origin: "http://evil.example" });
  // borrarTodo: redirige a /preparar/borrado o a mis-datos con ?hecho=error
  await mock.ctl({ fn: "peticion_borrar", body: true });
  // acciones AJENAS (de la app autenticada) llamadas sobre rutas /preparar: Next debe rechazarlas
  for (const n of ["markCoachMessagesRead", "logoutAction", "sendMessage", "loginAction", "borrarMiCuentaAction", "solicitarMiInformeAction"]) {
    if (!ids[n]) { F.ajenas[n] = "id no encontrado"; continue; }
    for (const rutaA of [ruta, "/preparar/condiciones", "/preparar/borja/maraton-sevilla"]) {
      await mock.clear();
      const r = await llamar(rutaA, ids[n], await cuerpoSimple([]));
      const l = (await mock.log()).filter((x) => !x.sink);
      F.ajenas[`${n} @ ${rutaA}`] = { status: r.status, cuerpo: r.cuerpo.slice(0, 60).replace(/\s+/g, " "), llamadasAlMock: l.map((x) => x.path.replace("/rest/v1/", "").split("?")[0]).join(" ") };
    }
  }
  // id inventado / manipulado
  for (const [n, id] of [["id inventado", "40" + "0".repeat(40)], ["id con basura", "../../etc/passwd"], ["id vacio", ""]]) {
    const r = await llamar(ruta, id, await cuerpoSimple([FICHA]));
    F.ajenas[`next-action ${n}`] = { status: r.status, cuerpo: r.cuerpo.slice(0, 60).replace(/\s+/g, " ") };
  }
  await mock.ctl({ reset: true });
}
