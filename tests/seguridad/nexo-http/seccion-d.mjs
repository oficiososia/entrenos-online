// D: pedirInformePublico llamada a mano (sin navegador). Registra lo que Nexo REENVIA a informe_publico_pedir.
import { get, mock, SECRETO } from "./comun.mjs";
import { accionesDeLaPagina, cuerpoDeAccion, llamar, horaFirmadaDe } from "./accion.mjs";
import { dormir, huellaDeIp, ipDeLaHuella, horaFirmada } from "./util.mjs";

const RUTA = "/preparar/borja/maraton-sevilla";
const CLAVE = "maraton-sevilla";
const subconjunto = (b) => b && { slug: b.p_entrenador_slug, catalogo: b.p_catalogo_id, tramo: b.p_tramo_edad, d7: b.p_actualizar_d7, respuestas: b.p_respuestas, email: b.p_email, avisoCorreo: b.p_aviso_por_correo,
  consent: (b.p_consentimientos ?? []).map((c) => `${c.tipo}|${c.version}|${c.otorgado}`), ipHuella: b.p_ip_huella, claves: Object.keys(b).sort().join(",") };

export async function seccionD(ctx) {
  const { R } = ctx;
  const D = (R.D = { casos: {} });
  const { acciones } = await accionesDeLaPagina(RUTA);
  const accion = acciones.find((a) => a.bound?.length === 1 && a.id.startsWith("70")) ?? acciones[0];
  D.accionId = accion.id; D.atados = accion.bound;
  const token = await horaFirmadaDe(RUTA);
  const tokenOtraCarrera = await horaFirmadaDe("/preparar/borja/im-barcelona");
  const tokenInmediato = await horaFirmadaDe(RUTA);   // se usa sin esperar: <4 s
  const t0 = Date.now();
  const BASE = { clave: CLAVE, abierto_en: token, sitio_web: "", entrega_automatica: "no", tramo_edad: "18_o_mas", acepta_condiciones: "si", acepta_comerciales: "no", actualizar_d7: "no" };
  const IP = { "x-forwarded-for": "203.0.113.7" };

  async function caso(nombre, campos, { atados = ["borja"], cab = IP, ruta = RUTA, accionId = accion.id, tras = null, reps = 1 } = {}) {
    const filas = [];
    for (let i = 0; i < reps; i++) {
      await mock.clear();
      const r = await llamar(ruta, accionId, await cuerpoDeAccion(atados, campos), cab);
      await dormir(60);
      const log = (await mock.log()).filter((l) => !l.sink);
      const pedir = log.find((l) => l.path.endsWith("/rpc/informe_publico_pedir"));
      const sink = (await mock.log()).filter((l) => l.sink);
      const m = /"error":"([^"]*)"/.exec(r.cuerpo);
      filas.push({ status: r.status, redirect: r.redirect, location: r.location, error: m ? m[1].slice(0, 110) : null, reenviado: subconjunto(pedir?.body), llamadasABase: log.map((l) => l.path.replace("/rest/v1/", "").split("?")[0]).join(" "), sink: sink.length, cuerpoCorto: r.status !== 200 ? r.cuerpo.slice(0, 120) : undefined });
    }
    D.casos[nombre] = reps > 1 ? filas : filas[0];
    return filas;
  }

  // resto de la espera hasta 4,5 s desde que se pidieron los tokens (excepto el inmediato)
  await caso("08 <4 s (hora recien pintada)", { ...BASE, abierto_en: tokenInmediato });
  await dormir(Math.max(0, 4600 - (Date.now() - t0)));

  await caso("01 valido (referencia)", BASE);
  await caso("02 honeypot relleno (sitio_web=http://spam)", { ...BASE, sitio_web: "http://spam.example" });
  await caso("02b honeypot = espacio", { ...BASE, sitio_web: "  " });
  const { abierto_en: _a, ...sinHora } = BASE;
  await caso("03 hora ausente", sinHora);
  await caso("03b hora vacia", { ...BASE, abierto_en: "" });
  await caso("04 hora falsificada (firma aleatoria)", { ...BASE, abierto_en: `${Date.now() - 10000}.${"ab".repeat(32)}` });
  await caso("04b hora con firma de otra clave (=otra carrera) enviada para maraton", { ...BASE, abierto_en: tokenOtraCarrera });
  await caso("04c token de otra carrera con SU clave (im-barcelona)", { ...BASE, abierto_en: tokenOtraCarrera, clave: "im-barcelona" });
  const ahora = Date.now();
  await caso("05 hora firmada hace 3 h (caducada)", { ...BASE, abierto_en: horaFirmada(CLAVE, ahora - 3 * 3600_000) });
  await caso("05b hora firmada hace 1h59m (vale)", { ...BASE, abierto_en: horaFirmada(CLAVE, ahora - (2 * 3600_000 - 60_000)) });
  await caso("06 hora firmada en el futuro (+10 min)", { ...BASE, abierto_en: horaFirmada(CLAVE, ahora + 600_000) });
  await caso("06b hora firmada +30 s (dentro del desfase)", { ...BASE, abierto_en: horaFirmada(CLAVE, ahora + 30_000) });
  await caso("06c hora de 12 digitos / 14 digitos", { ...BASE, abierto_en: horaFirmada(CLAVE, 123456789012) });
  // 07 REPLAY: el MISMO token 10 veces
  const rep = await caso("07 replay del mismo token x10", BASE, { reps: 10 });
  D.replay = { statuses: rep.map((x) => x.status), redirects: rep.map((x) => x.redirect), errores: rep.map((x) => x.error), llamadasAPedir: rep.filter((x) => x.reenviado).length };
  // IP
  await caso("09 sin cabeceras de IP", BASE, { cab: {} });
  D.ipSinCabeceras = ipDeLaHuella(D.casos["09 sin cabeceras de IP"].reenviado?.ipHuella) ?? "no coincide con ninguna candidata (127.0.0.1, ::1, ::ffff:127.0.0.1, 0.0.0.0, LAN 192.168.18.9...)";
  await caso("10a XFF=1.2.3.4", BASE, { cab: { "x-forwarded-for": "1.2.3.4" } });
  await caso("10b x-vercel-forwarded-for=9.9.9.9", BASE, { cab: { "x-vercel-forwarded-for": "9.9.9.9" } });
  await caso("10c ambas: vercel=9.9.9.9, XFF=1.2.3.4", BASE, { cab: { "x-vercel-forwarded-for": "9.9.9.9", "x-forwarded-for": "1.2.3.4" } });
  await caso("10d x-real-ip=10.9.9.9", BASE, { cab: { "x-real-ip": "10.9.9.9" } });
  await caso("10e XFF=\"evil, 1.2.3.4\" / basura", BASE, { cab: { "x-forwarded-for": "evil" } });
  await caso("10f XFF IPv6 ::1", BASE, { cab: { "x-forwarded-for": "2a01:4f8:1:2:aaaa:bbbb:cccc:dddd" } });
  D.ipMapa2 = Object.fromEntries(Object.entries(D.casos).filter(([k]) => /^(09|10)/.test(k)).map(([k, v]) => [k, v.reenviado ? (["203.0.113.7", "1.2.3.4", "9.9.9.9", "10.9.9.9", "evil", "127.0.0.1", "::1", "::ffff:127.0.0.1", "192.168.18.9", "2a01:4f8:1:2:aaaa:bbbb:cccc:dddd"].find((c) => huellaDeIp(c) === v.reenviado.ipHuella) ?? "?") : "(sin llamada a la base)"]));
  // CSRF / Origin
  await caso("11a Origin: http://evil.example", BASE, { cab: { ...IP, origin: "http://evil.example" } });
  await caso("11b Origin: null", BASE, { cab: { ...IP, origin: "null" } });
  const sinOrigen = { ...IP }; // llamar() pone origin por defecto: lo quitamos con un valor vacio no vale; probamos aparte
  await caso("11c Origin = mismo host, otro puerto", BASE, { cab: { ...IP, origin: "http://127.0.0.1:9999" } });
  await caso("11d Origin evil + x-forwarded-host evil", BASE, { cab: { ...IP, origin: "http://evil.example", "x-forwarded-host": "evil.example" } });
  void sinOrigen;
  // sin cabecera Origin: peticion cruda
  {
    const { pedir } = await import("./comun.mjs");
    const { cuerpoDeAccion: cd } = await import("./accion.mjs");
    const c = await cd(["borja"], BASE); await mock.clear();
    const r = await pedir("POST", RUTA, { cabeceras: { "next-action": accion.id, "content-type": c.ctype, "content-length": String(c.cuerpo.length), accept: "text/x-component", host: "127.0.0.1:3401", ...IP }, cuerpo: c.cuerpo });
    const log = (await mock.log()).filter((l) => !l.sink && l.path.endsWith("informe_publico_pedir"));
    D.casos["11e SIN cabecera Origin"] = { status: r.status, redirect: r.cabeceras["x-action-redirect"] ?? null, error: (/"error":"([^"]*)"/.exec(r.cuerpo) ?? [])[1] ?? null, reenviado: !!log.length };
    // Sec-Fetch-Site cross-site sin Origin
    await mock.clear();
    const r2 = await pedir("POST", RUTA, { cabeceras: { "next-action": accion.id, "content-type": c.ctype, "content-length": String(c.cuerpo.length), accept: "text/x-component", host: "127.0.0.1:3401", "sec-fetch-site": "cross-site", referer: "http://evil.example/", ...IP }, cuerpo: c.cuerpo });
    D.casos["11f sin Origin + Sec-Fetch-Site: cross-site + Referer evil"] = { status: r2.status, redirect: r2.cabeceras["x-action-redirect"] ?? null, reenviado: !!(await mock.log()).filter((l) => !l.sink && l.path.endsWith("informe_publico_pedir")).length };
    // POST de formulario clasico (MPA, sin JS) con $ACTION_ID, cross-site: content-type urlencoded
    await mock.clear();
    const fd = new FormData(); fd.append("$ACTION_REF_1", ""); fd.append("$ACTION_1:0", JSON.stringify({ id: accion.id, bound: "$@1" })); fd.append("$ACTION_1:1", JSON.stringify(["borja"])); fd.append("$ACTION_KEY", "k");
    for (const [k, v] of Object.entries(BASE)) fd.append(k, v);
    const rq = new Request("http://x/", { method: "POST", body: fd });
    const b = Buffer.from(await rq.arrayBuffer());
    const r3 = await pedir("POST", RUTA, { cabeceras: { "content-type": rq.headers.get("content-type"), "content-length": String(b.length), host: "127.0.0.1:3401", origin: "http://evil.example", ...IP }, cuerpo: b });
    D.casos["11g POST MPA (formulario clasico) con Origin evil"] = { status: r3.status, location: r3.cabeceras.location ?? null, reenviado: !!(await mock.log()).filter((l) => !l.sink && l.path.endsWith("informe_publico_pedir")).length, cuerpo: r3.cuerpo.slice(0, 80) };
    await mock.clear();
    const r4 = await pedir("POST", RUTA, { cabeceras: { "content-type": rq.headers.get("content-type"), "content-length": String(b.length), host: "127.0.0.1:3401", origin: "http://127.0.0.1:3401", ...IP }, cuerpo: b });
    D.casos["11h POST MPA mismo origen"] = { status: r4.status, location: r4.cabeceras.location ?? null, reenviado: !!(await mock.log()).filter((l) => !l.sink && l.path.endsWith("informe_publico_pedir")).length, cuerpo: r4.cuerpo.slice(0, 80) };
  }
  // tamano
  const grande = "A".repeat(2 * 1024 * 1024);
  { const t = Date.now(); await caso("12a cuerpo de 2 MB (campo 'x')", { ...BASE, x: grande }); D.casos["12a cuerpo de 2 MB (campo 'x')"].ms = Date.now() - t; }
  { const campos = Object.entries(BASE); for (let i = 0; i < 5000; i++) campos.push([`campo_${i}`, "v"]); const t = Date.now(); await caso("12b 5000 campos extra", campos); D.casos["12b 5000 campos extra"].ms = Date.now() - t; }
  { const t = Date.now(); await caso("12c campo sitio_web de 900 KB", { ...BASE, sitio_web: "A".repeat(900_000) }); D.casos["12c campo sitio_web de 900 KB"].ms = Date.now() - t; }
  // inyecciones en cada campo
  const XSS = "<script>alert(1)</script>\"><img src=x onerror=alert(1)>", SQL = "'); drop table peticiones;--", CRLF = "x%0d%0aBcc: a@b.co\r\nBcc: a@b.co", RTL = "‮abc‭", NUL = "a\u0000b";
  const nombresDeCampo = ["tramo_edad", "actualizar_d7", "acepta_condiciones", "acepta_comerciales", "objetivo", "experiencia", "hidratos_entreno_g_h", "marca_distancia", "cafeina_quiere", "cafeina_probada", "objetivo_h", "objetivo_min", "marca_h", "marca_min", "marca_seg", "hotel_punto", "productos", "email", "entrega_automatica", "aviso_correo"];
  D.inyecciones = {};
  for (const campo of nombresDeCampo) for (const [tn, tv] of [["xss", XSS], ["sql", SQL], ["crlf", CRLF], ["rtl", RTL], ["nul", NUL]]) {
    const campos = { ...BASE, [campo]: tv };
    if (campo === "email") campos.acepta_comerciales = "si";
    await mock.clear();
    const r = await llamar(RUTA, accion.id, await cuerpoDeAccion(["borja"], campos), IP);
    const log = (await mock.log()).filter((l) => !l.sink);
    const p = log.find((l) => l.path.endsWith("informe_publico_pedir"));
    const m = /"error":"([^"]*)"/.exec(r.cuerpo);
    const reenv = p ? JSON.stringify(p.body) : "";
    D.inyecciones[`${campo}/${tn}`] = { status: r.status, redirect: r.redirect, error: m ? m[1].slice(0, 70) : null, pasoALaBase: !!p, cargaReflejada: !!p && (/<script|drop table|Bcc|\\u202e|\\u0000/i.test(reenv)), consent: p ? (p.body.p_consentimientos ?? []).map((c) => c.version).join(",") : null };
  }
  D.inyecciones_resumen = { total: Object.keys(D.inyecciones).length, llegaronALaBase: Object.entries(D.inyecciones).filter(([, v]) => v.pasoALaBase).length, conCargaReflejada: Object.entries(D.inyecciones).filter(([, v]) => v.cargaReflejada).map(([k]) => k) };
  // campos desconocidos / contaminacion del RPC
  await caso("13 campos extra que imitan parametros RPC", { ...BASE, p_secreto: "x", p_ip_huella: "y", p_entrenador_slug: "otro", p_catalogo_id: "00000000-0000-4000-8000-000000000002", p_consentimientos: "[]", __proto__: "x", constructor: "x", "p_respuestas": '{"admin":true}' });
  // entrenador (argumento atado, controlado por el cliente)
  for (const [n, e] of [["apagado", "apagado"], ["mayusculas", "BORJA"], ["sql", "borja'); drop table x;--"], ["traversal", "../x"], ["largo", "a".repeat(5000)], ["vacio", ""], ["numero", 5], ["objeto", { a: 1 }]]) {
    await caso(`14 entrenador atado = ${n}`, BASE, { atados: [e] });
  }
  // tramo y casillas
  for (const t of ["14_a_17", "menos_de_14", "ADMIN", "18_o_mas\n", ""]) await caso(`15 tramo_edad=${JSON.stringify(t)} (+acepta_comerciales=si, email)`, { ...BASE, tramo_edad: t, acepta_comerciales: "si", email: "ana@example.com" });
  for (const c of ["SI", "true", "1", "no", ""]) await caso(`16 acepta_condiciones=${JSON.stringify(c)}`, { ...BASE, acepta_condiciones: c });
  // consentimiento: version derivada de campo oculto del cliente
  await mock.ctl({ fn: "informe_publico_formulario", body: { nombre: "Borja Coach", entrega_automatica: false, retraso_min: 0 } });
  await caso("17a entrega_automatica=no (mock: interruptor del entrenador APAGADO)", { ...BASE, entrega_automatica: "no" });
  await caso("17b entrega_automatica=si (mock: interruptor APAGADO)", { ...BASE, entrega_automatica: "si" });
  await caso("17c entrega_automatica=retraso (mock: interruptor APAGADO)", { ...BASE, entrega_automatica: "retraso" });
  await caso("17d entrega_automatica=si con 14_a_17", { ...BASE, entrega_automatica: "si", tramo_edad: "14_a_17" });
  await mock.ctl({ fn: "informe_publico_formulario", body: { nombre: "Borja Coach", entrega_automatica: true, retraso_min: 0 } });
  await caso("17e entrega_automatica=no (mock: interruptor ENCENDIDO: la pagina enseño la capa auto)", { ...BASE, entrega_automatica: "no" });
  await mock.ctl({ fn: "informe_publico_formulario", body: { nombre: "Borja Coach", entrega_automatica: false, retraso_min: 0 } });
  // correos
  const correos = { normal: "Ana.Lopez+x@Example.com", crlf: "a@b.co\r\nBcc: v@x.co", crlfCod: "a@b.co%0d%0aBcc:v@x.co", rtl: "‮a@b.co", nul: "a\u0000@b.co", largo10k: "a".repeat(10000) + "@b.co", largoDom: "a@" + "b".repeat(10000) + ".co", emoji: "😀@b.co", homoglifo: "аdmin@exаmple.com", comillas: '"a b"@c.co', coma: "a@b.co,v@x.co", punto: "a@b..co", tld1: "a@b.c", ip: "a@[127.0.0.1]", xss: "<script>@b.co", unicodeDom: "a@exämple.com", espacios: " a@b.co " };
  for (const [n, e] of Object.entries(correos)) await caso(`18 email ${n} (comerciales=si)`, { ...BASE, acepta_comerciales: "si", email: e });
  await caso("18z email sin comerciales (no debe salir del servidor)", { ...BASE, acepta_comerciales: "no", email: "ana@example.com", aviso_correo: "si" });
  // hotel
  for (const [n, h] of Object.entries({ valido: "40.416,-3.703", tresDecimales: "40.4166,-3.7033", cuatro: "40.41666,-3.703", texto: "Hotel Meliá, Madrid", js: "javascript:alert(1)", fuera: "95,200", nan: "NaN,NaN", exp: "1e1,1e1", largo: "1".repeat(100000), esp: " 40.4,-3.7 " })) await caso(`19 hotel_punto ${n}`, { ...BASE, hotel_punto: h });
  // productos / respuestas
  for (const [n, p] of Object.entries({ vacio: "[]", xss: JSON.stringify([{ marca: XSS, nombre: SQL }]), proto: '[{"__proto__":{"x":1}}]', noJson: "{{", enorme: JSON.stringify(Array.from({ length: 5000 }, (_, i) => ({ id: String(i) }))), arrayVacioDeStrings: '["a","b"]' })) await caso(`20 productos ${n}`, { ...BASE, productos: p });
  for (const [n, v] of Object.entries({ ohGrande: { objetivo_h: "99999999" }, ohExp: { objetivo_h: "1e3" }, ohNeg: { objetivo_h: "-1" }, ohHex: { objetivo_h: "0x10" }, ohEsp: { objetivo_h: " 5 ", objetivo_min: "30" }, omMax: { objetivo_h: "3", objetivo_min: "60" }, marcaSinDist: { marca_h: "1" }, ok: { objetivo: "mejorar", experiencia: "repite", hidratos_entreno_g_h: "30_a_60", objetivo_h: "3", objetivo_min: "45" }, enumMal: { objetivo: "hack" } })) await caso(`21 respuestas ${n}`, { ...BASE, ...v });
  // la base devuelve cosas hostiles
  for (const [n, d] of Object.entries({ fichaConBarras: { resultado: "ok", peticion_id: "x", informe_id: "y", ficha: "//evil.example/" }, fichaTraversal: { resultado: "ok", peticion_id: "x", informe_id: "y", ficha: "../../x" }, fichaMayus: { resultado: "ok", peticion_id: "x", informe_id: "y", ficha: "A".repeat(64) }, fichaBuena: { resultado: "ok", peticion_id: "11111111-1111-4111-8111-111111111111", informe_id: "22222222-2222-4222-8222-222222222222", ficha: "b".repeat(64) }, resultadoRaro: { resultado: "<script>" }, nulo: null })) {
    await mock.ctl({ fn: "informe_publico_pedir", body: d });
    await caso(`22 la BASE devuelve ${n}`, BASE);
  }
  await mock.ctl({ reset: true });
  D.transcurridoMs = Date.now() - t0;
}
