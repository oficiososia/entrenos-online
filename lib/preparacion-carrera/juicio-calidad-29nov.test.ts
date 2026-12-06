/**
 * LOS ERRORES DEL MOTOR QUE ENCONTRÓ EL JUEZ (docs/specs/preparar-carrera/
 * JUICIO-CALIDAD-2026-11-29.md), sobre los datos reales de Valencia 2026
 * (`datos/valencia-2026.json`: 9 oleadas de 08:15 a 09:35 por marca, 9 puestos de
 * agua, 3 de geles, sólido desde el 23). Un `describe` por arreglo.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { calentamientoDelPlan, textoDelCalentamiento } from "./calentamiento";
import { catalogoDesdeJson } from "./catalogo-desde-json";
import { fmtHoraDelDiaD } from "./dia-d";
import { CLAVES_DEL_PLAN_B, etiquetaDelPaso, fmtTiempoDelPaso, textoDelPlanB } from "./estrategia-de-ritmo";
import { buscarFrasesProhibidas } from "./frases-prohibidas";
import { cifrasDelInforme, seccionDeLaCarga, textoDelEvento, type DatosDelInforme } from "./informe";
import { oleadaDelTiempo } from "./logistica";
import type { EntradaDelCatalogo, RespuestasDelFormulario } from "./modelo";
import { prepararPorReglas } from "./motor/preparar";
import { marcadoresDe } from "./motor/redaccion";
import { CATALOGO_DE_MUESTRA, RESPUESTAS_CON_TOMAS } from "./motor/tomas-de-muestra";
import { filasDeLasTomas, TEXTOS_DE_LAS_TOMAS } from "./pintar-tomas";
import type { ProductoDelPlan } from "./productos";
import { PARAMETROS_POR_DEFECTO as P, REGLAS_VERSION, type EntradaDeLasReglas } from "./reglas";

const DATOS = join(process.cwd(), "docs", "specs", "preparar-carrera", "datos");
const valencia = (cambios: Partial<EntradaDelCatalogo> = {}): EntradaDelCatalogo => {
  const f = catalogoDesdeJson(JSON.parse(readFileSync(join(DATOS, "valencia-2026.json"), "utf8")), 2026, "valencia-2026.json").filas.find((x) => x.clave === "maraton-valencia")!;
  const { origen: _o, origen_detalle: _d, ...resto } = f;
  void [_o, _d];
  return { ...resto, id: "v", lat: 39.46, lon: -0.35, descripcion: null, normativa_texto: null, normativa_resumen: null, verificado_at: null, ...cambios };
};

const gel = (n: number, cafeina_mg: number): ProductoDelPlan => ({
  origen: "catalogo",
  producto_id: `00000000-0000-4000-8000-00000000000${n}`,
  marca: "Marca",
  nombre: `Gel ${n}`,
  tipo: "gel",
  unidad_ml: null,
  unidad_g: 40,
  hidratos_g: 25,
  cafeina_mg,
  sodio_mg: 20,
  sodio_origen: "etiqueta",
  verificado: true,
  fuente_url: "https://ejemplo.org/ficha",
  verificado_at: "2026-11-01",
  certeza: null,
});

/** Carla: 4 h de objetivo; entrena con 30–60 g/h; cafeína sí y probada; un gel normal y uno de 100 mg. */
const CARLA: RespuestasDelFormulario = { objetivo: "mejorar", tiempo_objetivo_min: 240, hidratos_entreno_g_h: "30_a_60", cafeina_quiere: "si", cafeina_probada: "si" };
const datos = (respuestas: RespuestasDelFormulario = CARLA, c = valencia()): DatosDelInforme => ({
  carrera: c,
  respuestas,
  prevision: null,
  adulto: true,
  hoy: "2026-11-20",
  productos: [gel(1, 0), gel(2, 100)],
});
const personal = (respuestas: RespuestasDelFormulario = CARLA, c = valencia()) =>
  prepararPorReglas({ carrera: c, alcance: "personal", respuestas, adulto: true, prevision: null, entorno: [], hoy: "2026-11-20" });
const generico = (c = valencia()) => prepararPorReglas({ carrera: c, alcance: "generico", respuestas: {}, adulto: null, prevision: null, entorno: [], hoy: "2026-11-20" });
const textos = (e: { secciones: Array<{ texto: string }> }) => e.secciones.map((s) => s.texto).join("\n");
const filas = (d: { filas: Parameters<typeof fmtHoraDelDiaD>[0][] } | null | undefined) => (d?.filas ?? []).map((f) => [f.clave, fmtHoraDelDiaD(f)]);

describe("1 · el día D cuenta desde SU oleada (bloqueante)", () => {
  it("la oleada de un tiempo, con los dos extremos dentro al segundo", () => {
    const o = valencia().logistica!.cajones!.oleadas!;
    expect(oleadaDelTiempo(o, 240 * 60)!.n).toBe(8);
    expect(oleadaDelTiempo(o, 4 * 3600 + 9 * 60 + 59)!.n).toBe(8);
    expect(oleadaDelTiempo(o, 4 * 3600 + 10 * 60)!.n).toBe(9);
    expect(oleadaDelTiempo(o, 2 * 3600 + 49 * 60 + 59)!.n).toBe(1);
    expect(oleadaDelTiempo([], 14400)).toBeNull();
    expect(oleadaDelTiempo(o, null)).toBeNull();
  });

  it("Valencia con 4 h: oleada 8 a las 09:25; despertador, desayuno, calentamiento, salida y meta desde ahí", () => {
    const { cifras, plan } = cifrasDelInforme(datos());
    expect(plan.salida).toMatchObject({ hora: "09:25", oficial: "08:15", oleada: { n: 8 }, por: "objetivo" });
    expect(cifras.dia_d).toMatchObject({ hora_salida: "09:25", hora_oficial: "08:15", oleada: { n: 8 }, segun_oleada: false });
    expect(filas(cifras.dia_d)).toEqual([
      ["despertador", "antes de las 06:25"],
      ["desayuno", "06:25–06:55"],
      ["cajones_abren", "07:15"],
      ["calentamiento", "09:00–09:20"],
      ["salida", "09:25"],
      ["meta", "13:24–13:26"],
    ]);
    expect(plan.comida_previa).toMatchObject({ desde: "06:25", hasta: "06:55" });
    // La llegada de la luz y de la hora del día de los pasos, también desde las 09:25.
    // La meta es su objetivo (4 h) ± 1 min (pc-reglas-1.3).
    expect(cifras.luz).toMatchObject({ llegada_desde: "13:24", llegada_hasta: "13:26" });
    expect(plan.pasos!.at(-1)!.hora).toEqual({ desde: "13:24", hasta: "13:26" });
  });

  it("la marca en la MISMA distancia manda (es la que acredita); sin tiempo, la oficial; sin oleadas, la oficial", () => {
    const conMarca = cifrasDelInforme(datos({ ...CARLA, marca_distancia: "maraton", marca_s: 3 * 3600 + 50 * 60 })).plan.salida!;
    expect(conMarca).toMatchObject({ hora: "09:15", oleada: { n: 7 }, por: "marca" });
    const sinTiempo = cifrasDelInforme(datos({ objetivo: "terminar" })).plan.salida!;
    expect(sinTiempo).toMatchObject({ hora: "08:15", oleada: null, por: null });
    const c = valencia();
    const sinOleadas = cifrasDelInforme(datos(CARLA, { ...c, logistica: { ...c.logistica!, cajones: { ...c.logistica!.cajones!, oleadas: [] } } })).cifras.dia_d!;
    expect(sinOleadas).toMatchObject({ hora_salida: "08:15", oleada: null, segun_oleada: false });
  });

  it("los textos del informe dicen SU oleada, nunca «muévelo tú»", () => {
    const e = personal();
    const t = textos(e);
    expect(e.secciones.find((s) => s.clave === "dia_d")!.texto).toBe(
      "Sales en la oleada 8, a las 09:25: es la de 3:56:00–4:09:59. Todas estas horas cuentan desde ahí; si acreditaste otra marca, manda la oleada de tu dorsal.",
    );
    expect(t).not.toMatch(/mueve todo el reloj|desde la primera/);
    expect(marcadoresDe(e).hora_salida).toBe("09:25");
    const { plan } = cifrasDelInforme(datos());
    expect(textoDelEvento("carrera", plan, { hora_salida: "08:15" })).toBe("Carrera: salida a las 09:25 (oleada 8).");
  });

  it("la guía (sin persona): «según tu oleada», la salida de la primera a la última, la tabla y sin desayuno a una hora", () => {
    const g = generico();
    const d = g.cifras.dia_d!;
    expect(d.segun_oleada).toBe(true);
    expect(d.oleadas).toHaveLength(9);
    expect(filas(d)).toEqual([
      ["despertador", "más de 3 h antes de tu oleada"],
      ["desayuno", "de 3 h a 2 h 30 min antes de tu oleada"],
      ["cajones_abren", "07:15"],
      ["calentamiento", "de 25 min a 5 min antes de tu oleada"],
      ["salida", "08:15–09:35"],
    ]);
    expect(g.secciones.find((s) => s.clave === "dia_d")!.texto).toBe(
      "La salida va por oleadas, de las 08:15 a las 09:35: la tuya es la de la marca que acreditaste. Las horas de abajo cuentan desde la salida de tu oleada.",
    );
  });
});

describe("2 · la carga y la comida previa, sin peso y sin tabla (bloqueante)", () => {
  it("ningún texto remite a una tabla ni da g/kg; la carga va comida a comida, en su sección pintada por el código (pc-reglas-1.4)", () => {
    const e = personal();
    const t = textos(e);
    expect(t).not.toMatch(/tabla|tu fila|por kilo|g\/kg/i);
    // La prosa ya no la lleva: la pinta `seccionDeLaCarga` (C6), con su desayuno a las 06:25 (3 h antes de las 09:25).
    expect(t).not.toMatch(/Carga, las|Comida previa:/);
    const { plan } = cifrasDelInforme(datos());
    const sc = seccionDeLaCarga(plan, "2026-12-06")!;
    expect(sc.decision[0]).toMatch(/carga hidratos las 48 h antes de la salida/);
    expect(sc.filas.at(-1)).toMatchObject({ hora: "06:25", comida: "Desayuno", g: "100–125 g" });
    expect(sc.filas.at(-1)!.ejemplos.join(" o ")).toMatch(/un plátano mediano/);
    for (const k of ["carga_empieza", "comida_previa"] as const) expect(textoDelEvento(k, plan, { hora_salida: "08:15" })).not.toMatch(/tabla|fila|kilo/);
    expect(plan.carga.tabla).toEqual([]);
    expect(plan.comida_previa.tabla).toEqual([]);
    expect(buscarFrasesProhibidas(t, { hayCarga: true, hayPrevision: false })).toEqual([]);
  });
});

describe("3 · los puestos, por tipo; el porqué real de llevar lo tuyo", () => {
  it("9 de agua, 3 de geles, sólido desde el 23 (el «desde el 23 (mismos puestos)» se despliega)", () => {
    const { plan } = cifrasDelInforme(datos());
    const r = plan.avituallamientos.tramos[0]!.recuento!;
    expect(r).toMatchObject({ agua: 9, geles: 3, total: 12, km_geles: [16.2, 25.8, 34], km_solido: [23, 28.3, 33.1, 37.1, 40.4] });
    const m = marcadoresDe(personal());
    expect(m).toMatchObject({ puestos_de_agua: "9", puntos_de_geles: "3", puestos_con_solido: "desde el km 23", primer_puesto: "el km 5,5" });
    expect(m).not.toHaveProperty("avituallamientos");
  });

  it("el texto cuenta por tipo y no dice «porque el tramo más largo»", () => {
    const av = personal().secciones.find((s) => s.clave === "avituallamientos")!.texto;
    expect(av).toMatch(/^9 puestos de agua a pie, el primero en el km 5,5; geles en los km 16,2, 25,8 y 34; algo sólido desde el km 23\./);
    expect(av).not.toMatch(/12 puestos|porque el tramo/);
    const g = generico().secciones.find((s) => s.clave === "avituallamientos")!.texto;
    expect(g).toMatch(/^Hay 9 puestos de agua/);
  });

  it("con sus geles en el plan: «los llevas tú: son los que has probado»", () => {
    const e = prepararPorReglas({ carrera: valencia(), alcance: "personal", respuestas: RESPUESTAS_CON_TOMAS, adulto: true, prevision: null, entorno: [], hoy: "2026-11-20", productos: CATALOGO_DE_MUESTRA });
    expect(e.cifras.plan!.tomas.estado).toBe("plan");
    const av = e.secciones.find((s) => s.clave === "avituallamientos")!.texto;
    expect(av).toMatch(/Los geles de tu plan los llevas tú: son los que has probado en tus entrenos/);
    expect(av).not.toMatch(/porque/);
  });
});

describe("4 · la cafeína: los geles ya llegan al tope → el café del desayuno, descafeinado", () => {
  it("sin fila de cafeína antes de la salida, el aviso «geles al tope» y nada de «víspera»", () => {
    const { cifras, plan } = cifrasDelInforme(datos());
    expect(plan.tomas.cafeina.total_mg).toBe(200);
    expect(plan.cafeina.antes_mg_max).toBe(0);
    expect(cifras.dia_d!.filas.some((f) => f.clave === "cafeina")).toBe(false);
  });
});

describe("5 · las tomas, junto al agua", () => {
  it("Valencia: cada toma propia en un puesto de agua (nada en el 3,5, el 21 ni el 38,5) y dentro de la banda", () => {
    const { plan } = cifrasDelInforme(datos());
    const tr = plan.tomas.tramos[0]!;
    const agua = valencia().avituallamientos!.puntos[0]!.km;
    for (const t of tr.tomas) {
      expect(t.agua).not.toBeNull();
      expect(agua).toContain(t.km_publicado!);
    }
    expect(tr.tomas.map((t) => t.km)).not.toEqual(expect.arrayContaining([3.5, 21, 38.5]));
    expect(tr.conseguido_g_h).toBeGreaterThanOrEqual(tr.banda_g_h.min);
    // 6-dic: la primera fila es la toma de antes de la salida; la siguiente, junto al agua.
    const filas = filasDeLasTomas(plan.tomas);
    expect(filas[0]!.agua).toBe("Antes de la salida, con agua que lleves.");
    expect(filas[1]!.agua).toMatch(/^Junto al agua del km [\d,]+: tómalo con un sorbo del puesto\.$/);
  });

  it("si el plan no deja acercarla (o no hay agua a mano), la toma lo dice", () => {
    // Sin acercar (0 min) y con el agua lejos de la primera toma: «lleva agua o tómalo sin prisa».
    const { plan } = cifrasDelInforme({ ...datos(), parametros: { TM: { acercar_al_agua_min: 0 } } });
    const f = filasDeLasTomas(plan.tomas);
    expect(f.some((x) => x.agua === TEXTOS_DE_LAS_TOMAS.lejos_del_agua)).toBe(true);
    expect(buscarFrasesProhibidas(TEXTOS_DE_LAS_TOMAS.lejos_del_agua, { hayCarga: false, hayPrevision: false })).toEqual([]);
  });
});

describe("6 · la banda de hidratos según lo que entrena (decisión del dueño)", () => {
  it("Valencia 4 h: nunca → 15–30 (pc-reglas-1.5: lo tolerado + un escalón); 30–60 → 45–60; más de 60 → 60–90", () => {
    const banda = (r: NonNullable<RespuestasDelFormulario["hidratos_entreno_g_h"]>) => cifrasDelInforme(datos({ ...CARLA, hidratos_entreno_g_h: r })).plan.hidratos.g_h;
    expect(banda("nunca")).toEqual({ min: 15, max: 30 });
    expect(banda("30_a_60")).toEqual({ min: 45, max: 60 });
    expect(banda("mas_de_60")).toEqual({ min: 60, max: 90 });
  });
});

describe("7 · el ritmo: pasos, plan B y calentamiento", () => {
  it("los pasos cada 5 km, la media y la meta, en tiempo de carrera y en hora del día", () => {
    const { plan } = cifrasDelInforme(datos());
    const pasos = plan.pasos!;
    expect(pasos.map((p) => p.km)).toEqual([5, 10, 15, 20, 21.1, 25, 30, 35, 40, 42.2]);
    expect(pasos.map(etiquetaDelPaso).slice(3, 5)).toEqual(["20 km", "Media (21,1 km)"]);
    expect(fmtTiempoDelPaso(pasos.at(-1)!)).toBe("3:59–4:01"); // la meta, como el tiempo final (QA 4-dic: sin «:00»)
    expect(pasos[0]!.hora).toEqual({ desde: "09:53", hasta: "09:54" });
  });

  it("el plan B: salida rápida (con el paso del km 10), muro y estómago (el calor, solo con calor en carrera: pc-reglas-1.6); frases sin nada prohibido", () => {
    const { plan } = cifrasDelInforme(datos());
    const b = plan.plan_b!;
    // Valencia en diciembre: sin estrés térmico en la ventana de carrera, sin plan B de calor.
    expect(b).toMatchObject({ claves: CLAVES_DEL_PLAN_B.filter((k) => k !== "calor"), control: { km: 10 }, caida_s_km: 10, muro_desde_km: 30, regla: "R8" });
    expect(textoDelPlanB("salida_rapida", b)).toBe("Si pasas el km 10 antes de 56:39, vas más rápido que tu plan: afloja hasta tu rango y no intentes guardar tiempo para el final.");
    for (const k of CLAVES_DEL_PLAN_B) expect(buscarFrasesProhibidas(textoDelPlanB(k, b), { hayCarga: false, hayPrevision: false })).toEqual([]);
    expect(textos(personal())).toMatch(/Si pasas el km 10 antes de 56:39/);
  });

  it("el calentamiento por distancia, objetivo y condiciones (CA/CT/CX), con su traza", () => {
    const base: EntradaDeLasReglas = { distancia: "marathon", deporte: "run", fecha: "2026-12-06", hora_salida: "08:15", metros: { natacion: null, bici: null, carrera: null }, puntos: [], respuestas: { objetivo: "mejorar" }, clima: null, adulto: true, hoy: "2026-11-20" };
    const de = (e: Partial<EntradaDeLasReglas>, o = { calor: false, espera_larga: false }) => calentamientoDelPlan({ ...base, ...e }, P, o)!;
    expect(de({})).toMatchObject({ codigo: "CA4", regla: "CA", condiciones: [] });
    expect(de({ distancia: "5k" })).toMatchObject({ codigo: "CA1", esfuerzos: { min: 3, max: 5 }, fin_min: { min: 10, max: 20 } });
    expect(de({ distancia: "10k" }).codigo).toBe("CA2");
    expect(de({ distancia: "half_marathon" }).codigo).toBe("CA3");
    expect(de({ respuestas: { objetivo: "terminar" } }).codigo).toBe("CA5");
    expect(de({ distancia: "olympic", deporte: "triathlon" }).codigo).toBe("CT1");
    expect(de({ distancia: "ironman", deporte: "triathlon" }).codigo).toBe("CT4");
    // CX1: con calor, los minutos suaves a la mitad; CX3: frío y espera; CX4: espera templada; CT3: agua fría.
    expect(de({ distancia: "5k" }, { calor: true, espera_larga: false })).toMatchObject({ condiciones: ["CX1"], suave_min: { min: 5, max: 8 } });
    const frio = { origen: "tipico", aire_max_c: 12, aire_min_c: 5, agua_c: 14, humedad_pct: null, viento_kmh: null, wbgt_c: null, consultado_at: null, fuente: null } as const;
    expect(de({ clima: frio }, { calor: false, espera_larga: true }).condiciones).toEqual(["CX3"]);
    expect(de({}, { calor: false, espera_larga: true }).condiciones).toEqual(["CX4"]);
    expect(de({ distancia: "olympic", deporte: "triathlon", clima: frio }).condiciones).toEqual(["CT3"]);
    for (const c of [de({}), de({ distancia: "5k" }, { calor: true, espera_larga: true }), de({ distancia: "olympic", deporte: "triathlon", clima: frio })]) {
      expect(buscarFrasesProhibidas(textoDelCalentamiento(c), { hayCarga: false, hayPrevision: false })).toEqual([]);
    }
    // Valencia por oleadas: espera larga (CX4).
    expect(cifrasDelInforme(datos()).plan.calentamiento).toMatchObject({ codigo: "CA4", condiciones: ["CX4"] });
  });

  it("RD tiene `rango_editable` en sus números (los coeficientes del polinomio, no) y la versión de las reglas sube", () => {
    expect(REGLAS_VERSION).toBe("pc-reglas-1.6");
    for (const k of ["pendiente_tope", "factor_en_bajada", "umbral_pendiente_pct", "tramo_minimo_m", "suavizado_m", "tramos_max"] as const) {
      const p = P.RD[k];
      expect(p.rango_editable, k).toBeDefined();
      expect(p.valor).toBeGreaterThanOrEqual(p.rango_editable!.min);
      expect(p.valor).toBeLessThanOrEqual(p.rango_editable!.max);
    }
    expect(P.RD.coeficientes_coste.rango_editable).toBeUndefined();
  });
});
