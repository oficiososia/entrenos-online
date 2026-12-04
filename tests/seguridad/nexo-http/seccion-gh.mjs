// G: busqueda de hotel y planos. H: fugas en errores/logs. I: cabecera Host en el enlace del aviso «ya esta listo».
import fs from "node:fs";
import { createDecipheriv, createHmac } from "node:crypto";
import { get, pedir, mock, SECRETO, SCRATCH } from "./comun.mjs";
import { accionesDeLaPagina, cuerpoDeAccion, llamar, horaFirmadaDe } from "./accion.mjs";
import { FICHA, IDS, dormir, huellaDeIp } from "./util.mjs";

const RUTA = "/preparar/borja/maraton-sevilla";
const CONTADOR = `${SCRATCH}/nominatim-usados.txt`;
const usados = () => { try { return Number(fs.readFileSync(CONTADOR, "utf8")) || 0; } catch { return 0; } };

export async function seccionG(ctx) {
  const { R } = ctx;
  const G = (R.G = {});
  const ids = IDS();
  const { acciones } = await accionesDeLaPagina(RUTA);
  const buscar = acciones.find((a) => a.id === ids.buscarHotelPublico), planos = acciones.find((a) => a.id === ids.planosDelHotelPublico);
  G.ids = { buscar: buscar?.id?.slice(0, 12), planos: planos?.id?.slice(0, 12), buscarAtados: buscar?.bound, planosAtados: planos?.bound };
  const token = await horaFirmadaDe(RUTA);
  await dormir(4600);
  const B = (texto, extra = {}) => ({ clave: "maraton-sevilla", abierto_en: token, sitio_web: "", buscar_hotel: texto, ...extra });
  const cuerpo = (r) => { const m = /^1:(.*)$/m.exec(r.cuerpo); try { return m ? JSON.parse(m[1]) : null; } catch { return r.cuerpo.slice(0, 80); } };
  const una = async (campos, ip, cab = {}, atados = ["borja"]) => { const r = await llamar(RUTA, buscar.id, await cuerpoDeAccion([...atados], campos).then((c) => c), { ...(ip ? { "x-forwarded-for": ip } : {}), ...cab }); return r; };
  // la accion buscar recibe (entrenador, FormData): SIN prevState -> cuerpo con [atado, "$K1"]
  const llamarBuscar = async (campos, ip, cab = {}, atados = ["borja"]) => {
    const fd = new FormData(); for (const [k, v] of Object.entries(campos)) fd.append(`_1_${k}`, v); fd.append("0", JSON.stringify([...atados, "$K1"]));
    const rq = new Request("http://x/", { method: "POST", body: fd }); const b = Buffer.from(await rq.arrayBuffer());
    return llamar(RUTA, buscar.id, { ctype: rq.headers.get("content-type"), cuerpo: b }, { ...(ip ? { "x-forwarded-for": ip } : {}), ...cab });
  };
  void una;
  const resumen = (r) => { const c = cuerpo(r); return c && typeof c === "object" ? { ok: c.ok, error: c.error?.slice(0, 70), n: c.candidatos?.length, c0: c.candidatos?.[0]?.nombre } : { status: r.status, c }; };

  // G1: tope por IP con puntos escritos (no llaman a Nominatim)
  G.honeypotNoCuenta = []; 
  for (let i = 0; i < 3; i++) G.honeypotNoCuenta.push(resumen(await llamarBuscar(B("40.416, -3.703", { sitio_web: "x" }), "203.0.113.10")));
  G.tope = [];
  for (let i = 1; i <= 12; i++) G.tope.push({ n: i, ...resumen(await llamarBuscar(B("40.416, -3.703"), "203.0.113.10")) });
  G.topeResumen = { okHasta: G.tope.filter((x) => x.ok === true).length, primerBloqueo: G.tope.find((x) => x.ok === false)?.n ?? null, mensaje: G.tope.find((x) => x.ok === false)?.error };
  // G2: rotando XFF (local): el tope no sirve
  const t2 = []; for (let i = 0; i < 40; i++) t2.push(resumen(await llamarBuscar(B("40.416, -3.703"), `198.51.100.${i + 1}`)).ok);
  G.rotandoXFF = { peticiones: 40, ok: t2.filter(Boolean).length };
  // G3: sin cabecera de IP (Next pone la del socket) y con valores no-IP
  G.sinIp = resumen(await llamarBuscar(B("40.416, -3.703"), null));
  G.xffBasura = resumen(await llamarBuscar(B("40.416, -3.703"), "no-soy-una-ip-" + Math.random()));
  // G4: orden de barreras
  G.sinHora = resumen(await llamarBuscar({ clave: "maraton-sevilla", buscar_hotel: "40.4,-3.7" }, "203.0.113.20"));
  G.horaDeOtraCarrera = resumen(await llamarBuscar(B("40.4,-3.7", { abierto_en: await horaFirmadaDe("/preparar/borja/im-barcelona") }), "203.0.113.21"));
  G.entrenadorApagado = (await llamarBuscar(B("40.4,-3.7"), "203.0.113.22", {}, ["apagado"])).status;
  G.claveInexistente = resumen(await llamarBuscar(B("40.4,-3.7", { clave: "no-existe" }), "203.0.113.23"));
  G.claveMalFormada = resumen(await llamarBuscar(B("40.4,-3.7", { clave: "NO VALE" }), "203.0.113.24"));
  G.texto2 = resumen(await llamarBuscar(B("ab"), "203.0.113.25"));
  G.texto201 = resumen(await llamarBuscar(B("a".repeat(201)), "203.0.113.26"));
  G.textoVacio = resumen(await llamarBuscar(B(""), "203.0.113.27"));
  G.textoXSS = resumen(await llamarBuscar(B("40.4,-3.7<script>"), "203.0.113.28"));
  G.puntoFueraDeRango = resumen(await llamarBuscar(B("95.0, 200.0"), "203.0.113.29"));
  G.enlaceDeMapaGoogle = resumen(await llamarBuscar(B("https://www.google.com/maps/@40.4168,-3.7038,15z"), "203.0.113.30"));
  G.enlaceDeMapaConHostAjeno = resumen(await llamarBuscar(B("https://evil.example/maps/@40.4168,-3.7038,15z"), "203.0.113.31"));
  // G5: 2 busquedas reales como maximo en TODA la bateria (contador en disco)
  G.nominatimUsadasAntes = usados();
  G.reales = [];
  if (process.env.NEXO_NOMINATIM === "1" && usados() === 0) {
    fs.writeFileSync(CONTADOR, "2");
    // el catalogo de muestra no trae coordenadas: se las ponemos (Sevilla) para que la busqueda pueda salir
    const cat = (await import("./util.mjs")).carrerasFixture().map((c, i) => ({ id: `00000000-0000-4000-8000-00000000000${i + 1}`, ...c, ...(c.clave === "maraton-sevilla" ? { lat: 37.3891, lon: -5.9845 } : {}) }));
    await mock.ctl({ carreras: cat });
    const t0 = Date.now();
    const [a, b] = await Promise.all([llamarBuscar(B("Hotel Alfonso XIII, Sevilla"), "203.0.113.40"), llamarBuscar(B("Hotel Ocean, Sevilla"), "203.0.113.41")]);
    G.reales = [{ q: "Hotel Alfonso XIII, Sevilla", msTotal: a.ms, ...resumen(a) }, { q: "Hotel Ocean, Sevilla", msTotal: b.ms, ...resumen(b) }];
    await mock.ctl({ reset: true });
    // el ms de cada uno por separado
  } else G.reales = "omitidas (NEXO_NOMINATIM!=1 o ya se gastaron)";
  // G6: cola de 1/s: simulacion con la funcion compilada (conUnaPorSegundo) y reloj falso
  const conUna = (fn, fila, ahora, e = 1100) => { const f = ahora, g = Math.max(f, fila.siguiente); fila.siguiente = g + e; return g - f; };
  const fila = { siguiente: 0 }; const esperas = []; for (let i = 0; i < 5000; i++) esperas.push(conUna(null, fila, 0));
  G.colaSimulada = { peticionesSimultaneas: 5000, esperaDeLaUltimaSegundos: esperas[4999] / 1000, esperaDeLa50: esperas[49] / 1000, hayTopeDeCola: false, nota: "reproduce la formula de conUnaPorSegundo compilada (sin red): cada llamada suma 1,1 s a la fila, sin maximo" };

  // G7: planos sin barrera: 30 llamadas, IPs distintas, cuantas llamadas a la base
  const llamarPlanos = async (ip, atados = ["borja", "maraton-sevilla"]) => {
    const rq = new Request("http://x/", { method: "POST", body: (() => { const fd = new FormData(); fd.append("0", JSON.stringify(atados)); return fd; })() });
    const b = Buffer.from(await rq.arrayBuffer());
    return llamar(RUTA, planos.id, { ctype: rq.headers.get("content-type"), cuerpo: b }, { "x-forwarded-for": ip });
  };
  await mock.clear();
  const st = []; for (let i = 0; i < 30; i++) st.push((await llamarPlanos(`192.0.2.${i + 1}`)).status);
  const log = (await mock.log()).filter((l) => !l.sink).map((l) => l.path.replace("/rest/v1/", "").split("?")[0]);
  const cuenta = {}; for (const p of log) cuenta[p] = (cuenta[p] ?? 0) + 1;
  G.planos = { llamadas: 30, statuses: [...new Set(st)], consultasALaBase: log.length, porLlamada: +(log.length / 30).toFixed(1), desglose: cuenta, sinLimite: st.every((s) => s === 200), conClaveAjena: (await llamarPlanos("192.0.2.200", ["borja", "im-barcelona"])).status, conClaveMala: (await llamarPlanos("192.0.2.201", ["borja", "../x"])).status, conEntrenadorApagado: (await llamarPlanos("192.0.2.202", ["apagado", "maraton-sevilla"])).status };
  // coste de un POST cualquiera a la pagina: llamadas a la base
  await mock.clear(); await llamar(RUTA, planos.id, await cuerpoDeAccion([], {}), {});
  G.llamadasPorPostASecas = (await mock.log()).filter((l) => !l.sink).length;
}

const FALSO = "sk_live_FAKE_9f8e7d6c5b4a3210";
const MAIL = "victima.privada@correo-real.example";
const CUERPO_500 = JSON.stringify({ code: "XX000", message: `connection to server at "db.internal" failed: password authentication failed for user "postgres" secret=${FALSO}`, details: `user ${MAIL} jwt=eyJhbGciOiJIUzI1NiJ9.FAKE`, hint: null });

export async function seccionH(ctx) {
  const { R, conSecreto } = ctx;
  const H = (R.H = { respuestas: {} });
  const filtra = (t) => [FALSO, MAIL, "postgres", "db.internal", "eyJhbGci"].filter((x) => t.includes(x));
  const rutas = { formulario: RUTA, privacidad: "/preparar/borja/privacidad", mis_datos: `/preparar/mis-datos/${FICHA}`, descargar: `/preparar/mis-datos/${FICHA}/descargar`, baja: `/preparar/baja/${FICHA}`, apiBaja: `/api/preparar/baja/${FICHA}` };
  for (const [que, fn] of [["rpc ver", "peticion_informe_ver"], ["rpc entrenador de la ficha", "peticion_informe_entrenador"], ["rpc formulario", "informe_publico_formulario"], ["rpc baja", "destinatario_comercial_baja"], ["rpc entrenador (proxy)", "informe_publico_entrenador"]]) {
    await mock.ctl({ reset: true }); await mock.ctl({ fn, status: 500, raw: CUERPO_500 });
    for (const [n, ruta] of Object.entries(rutas)) {
      const r = await pedir(n === "apiBaja" ? "POST" : "GET", ruta);
      H.respuestas[`${que} 500 -> ${n}`] = { status: r.status, filtraEnLaRespuesta: filtra(r.cuerpo + JSON.stringify(r.cabeceras)), ctype: (r.cabeceras["content-type"] ?? "").split(";")[0] };
    }
  }
  // catalogo 500
  await mock.ctl({ reset: true }); await mock.ctl({ tabla: "carreras_catalogo", status: 500, body: JSON.parse(CUERPO_500) });
  { const r = await get(RUTA); H.respuestas["tabla carreras_catalogo 500 -> formulario"] = { status: r.status, filtraEnLaRespuesta: filtra(r.cuerpo) }; }
  // pedir con 500 de la base
  await mock.ctl({ reset: true }); await mock.ctl({ fn: "informe_publico_pedir", status: 500, raw: CUERPO_500 });
  const token = await horaFirmadaDe(RUTA); await dormir(4600);
  const { acciones } = await accionesDeLaPagina(RUTA); const a = acciones.find((x) => x.id.startsWith("70"));
  const r = await llamar(RUTA, a.id, await cuerpoDeAccion(["borja"], { clave: "maraton-sevilla", abierto_en: token, sitio_web: "", entrega_automatica: "no", tramo_edad: "18_o_mas", acepta_condiciones: "si", acepta_comerciales: "si", email: MAIL }), { "x-forwarded-for": "203.0.113.99" });
  H.respuestas["rpc pedir 500 -> accion"] = { status: r.status, filtraEnLaRespuesta: filtra(r.cuerpo), error: (/"error":"([^"]*)"/.exec(r.cuerpo) ?? [])[1] };
  // hostil: la base tarda mucho / contesta basura
  await mock.ctl({ reset: true }); await mock.ctl({ fn: "peticion_informe_ver", status: 200, raw: "esto no es json" });
  { const x = await get(`/preparar/mis-datos/${FICHA}`); H.respuestas["rpc ver -> basura (no JSON)"] = { status: x.status, filtra: filtra(x.cuerpo), ui: /ya no vale/.test(x.cuerpo) }; }
  await mock.ctl({ reset: true });

  // Revision del log del servidor de Nexo (toda la sesion de la variante), buscando lo que enviamos
  const logTxt = fs.existsSync(ctx.R.logNexo ?? "") ? fs.readFileSync(ctx.R.logNexo, "utf8") : fs.readFileSync(`${SCRATCH}/logs/nexo-${ctx.variante}.log`, "utf8");
  H.log = { bytes: logTxt.length, lineasDistintas: [...new Set(logTxt.split("\n").filter(Boolean).map((l) => l.replace(/[0-9a-f]{64}/g, "<HEX64>").slice(0, 200)))].slice(0, 60) };
  const buscar = { "fichas hex64": /[0-9a-f]{64}/g, "emails": /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, "IPs de prueba": /\b(203\.0\.113\.\d+|198\.51\.100\.\d+|192\.0\.2\.\d+|1\.2\.3\.4|9\.9\.9\.9)\b/g, "el secreto": new RegExp(SECRETO.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), "FALSO": new RegExp(FALSO), "JWT falso": /eyJhbGci/g, "huella IP": /p_ip_huella|huella/gi, "ficha de la sesion": new RegExp(FICHA) };
  H.log.hallazgos = Object.fromEntries(Object.entries(buscar).map(([k, re]) => [k, [...new Set(logTxt.match(re) ?? [])].slice(0, 6)]));
  void conSecreto; void huellaDeIp;
}

// Descifra el aviso (copia de aviso-listo.ts) para ver el ENLACE que se guardaria.
const descifrar = (secreto, c) => { const b = Buffer.from(c.slice(3), "base64url"); const k = createHmac("sha256", secreto).update("preparar-carrera:aviso-listo").digest(); const d = createDecipheriv("aes-256-gcm", k, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8")); };

export async function seccionI(ctx) {
  const { R } = ctx;
  const I = (R.I = { casos: {} });
  const { acciones } = await accionesDeLaPagina(RUTA); const a = acciones.find((x) => x.id.startsWith("70"));
  const pag = await get(RUTA); I.paginaMuestraCampoCorreo = /name="aviso_correo"/.test(pag.cuerpo);
  const token = await horaFirmadaDe(RUTA); await dormir(4600);
  const LOCAL = { host: "localhost:3401", origin: "http://localhost:3401" };
  for (const [n, cab] of [["base (Host localhost)", LOCAL], ["X-Forwarded-Host + Origin = evil.example (+proto https)", { ...LOCAL, "x-forwarded-host": "evil.example", origin: "https://evil.example", "x-forwarded-proto": "https" }], ["X-Forwarded-Host evil SIN cambiar Origin", { ...LOCAL, "x-forwarded-host": "evil.example", "x-forwarded-proto": "https" }], ["Host: evil.example + Origin evil", { host: "evil.example", origin: "https://evil.example" }]]) {
    await mock.clear();
    const r = await llamar(RUTA, a.id, await cuerpoDeAccion(["borja"], { clave: "maraton-sevilla", abierto_en: token, sitio_web: "", entrega_automatica: "no", tramo_edad: "18_o_mas", acepta_condiciones: "si", acepta_comerciales: "no", aviso_correo: "si", email: "victima@example.com" }), { "x-forwarded-for": "203.0.113.77", ...cab });
    const l = (await mock.log()).find((x) => x.path.endsWith("informe_aviso_listo_guardar"));
    let enlace = null; try { enlace = l ? descifrar(SECRETO, l.body.p_cifrado).l : null; } catch (e) { enlace = "no descifra: " + e.message; }
    I.casos[n] = { status: r.status, redirect: r.redirect, guardoAviso: !!l, enlaceCifrado: enlace, correoEnClaroALaBase: l?.body?.p_email ?? null };
  }
}
