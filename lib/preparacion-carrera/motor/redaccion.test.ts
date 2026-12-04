import { describe, expect, it } from "vitest";

import MUESTRAS from "../carreras-de-muestra.json";
import ENTORNO from "../entorno-de-muestra.json";
import { lugarDeFila, type LugarDelEntorno } from "../entorno-del-informe";
import { buscarFrasesProhibidas, validarTextoDeIa } from "../frases-prohibidas";
import { entradaDelCatalogoDeFila, type EntradaDelCatalogo, type RasgosDeLaCarrera, type RespuestasDelFormulario } from "../modelo";
import { cifrasDelResumen } from "../datos-clave-del-informe";
import type { InformeDeCarrera } from "../modelo";
import { prepararCifras, type EntradasDelMotor } from "./preparar";
import {
  aplicarRedaccion,
  contextoDelValidador,
  esquemaDeLaRedaccion,
  frasesDeLaGuia,
  huella,
  margenSinFuente,
  marcadoresDe,
  marcadoresParaLaIA,
  peticionDeLaRedaccion,
  rasgosDeLaCarrera,
  redactar,
  textosPorPlantilla,
  textosPorReglas,
  TODAS_LAS_PLANTILLAS,
  type Redactor,
} from "./redaccion";

/**
 * LA REDACCIÓN DEL MOTOR: las piezas por reglas (las del informe y las de la
 * guía) y UNA petición a la IA por versión, con un redactor DE MENTIRA (ni una
 * llamada en vivo: orden del dueño).
 */

function carrera(clave: "maraton-sevilla" | "im-barcelona", conSede = true): EntradaDelCatalogo {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === clave)!;
  const m = ENTORNO[clave] as { sede: { lat: number; lon: number }; logistica: unknown; hora_salida?: string };
  return entradaDelCatalogoDeFila({
    id: `cat-${clave}`,
    ...fila,
    lat: conSede ? m.sede.lat : null,
    lon: conSede ? m.sede.lon : null,
    logistica: m.logistica,
    ...(m.hora_salida ? { hora_salida: m.hora_salida } : {}),
  });
}
const lugares = (clave: "maraton-sevilla" | "im-barcelona") =>
  (ENTORNO[clave].entorno as Array<Record<string, unknown>>).map(lugarDeFila).filter((x): x is LugarDelEntorno => x !== null);

const RESPUESTAS: RespuestasDelFormulario = { objetivo: "mejorar", experiencia: "repite", marca_distancia: "media", marca_s: 6300, hidratos_entreno_g_h: "30_a_60" };

const entradas = (o: Partial<EntradasDelMotor> = {}): EntradasDelMotor => ({
  carrera: carrera("maraton-sevilla"),
  alcance: "personal",
  respuestas: RESPUESTAS,
  adulto: true,
  prevision: null,
  entorno: lugares("maraton-sevilla"),
  hoy: "2027-01-10",
  ...o,
});

const PERSONAL = prepararCifras(entradas());
const GENERICO = prepararCifras(entradas({ alcance: "generico" }));
const USO = { modelo: "anthropic/claude-opus-5-5", entrada: 5000, salida: 600, cache: 0 };
const redactorQueDice = (textos: Record<string, string>): Redactor => async () => ({ textos, uso: USO });

const RASGOS: RasgosDeLaCarrera = {
  disciplina: "maraton",
  ciudad: true,
  llano: true,
  mar: false,
  calor: false,
  frio: false,
  vueltas: null,
  multitud: true,
  madrugada: false,
  noche: false,
  oleadas: false,
  geles: true,
  prevision: false,
};

/** Todos los marcadores que puede dar una guía, con un texto de muestra. */
const TODOS: Record<string, string> = {
  carrera: "Maratón de Prueba",
  fecha: "21 de febrero de 2027",
  dia_semana: "domingo",
  sede: "Sevilla",
  distancia: "42,195 km",
  hora_salida: "08:30",
  corredores: "unos 20.000",
  puestos_de_agua: "16",
  puntos_de_geles: "3",
  puestos_con_solido: "desde el km 23",
  primera_oleada: "08:15",
  ultima_oleada: "09:35",
  oleadas_n: "9",
  oleada: "8",
  marca_oleada: "3:56:00–4:09:59",
  primer_puesto: "el km 5",
  puestos_con_geles: "km 20, 25",
  corte: "6 h desde la salida",
  lugar_salida: "Avenida de María Luisa",
  lugar_meta: "Paseo de las Delicias",
  amanecer: "08:05",
  puesta: "19:10",
  dorsal_lugar: "FIBES",
  dorsal_dias: "19 y 20 de febrero",
  vueltas: "2",
  aire: "entre 8 y 19 °C",
  agua: "17 °C",
  dias_que_faltan: "85",
  entrenador: "Club de Prueba",
};

const CTX = { hayCarga: false, hayPrevision: false };

/* Las plantillas de la guía (eran de guia-textos.test.ts). */
describe("plantillas", () => {
  it("todas pasan el validador del informe con todos los marcadores (sin cifras ni frases prohibidas)", () => {
    for (const t of TODAS_LAS_PLANTILLAS) {
      expect(validarTextoDeIa(t, TODOS, CTX), t).toEqual([]);
      expect(validarTextoDeIa(t, TODOS, { hayCarga: false, hayPrevision: true }), t).toEqual([]);
    }
  });

  it("solo usan marcadores que existen", () => {
    for (const t of TODAS_LAS_PLANTILLAS) for (const m of t.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)) expect(TODOS, t).toHaveProperty(m[1]!);
  });

  it("con los marcadores justos de una carrera, ninguna plantilla elegida deja un marcador sin dato", () => {
    const pocos = { carrera: "X", fecha: "1 de marzo de 2027" };
    const t = textosPorPlantilla({ ...RASGOS, ciudad: false, llano: false, multitud: false, geles: false }, pocos, "x");
    const todo = JSON.stringify(t);
    for (const m of todo.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)) expect(pocos).toHaveProperty(m[1]!);
  });

  it("es estable para la misma clave y cambia entre claves", () => {
    expect(textosPorPlantilla(RASGOS, TODOS, "maraton-sevilla")).toEqual(textosPorPlantilla(RASGOS, TODOS, "maraton-sevilla"));
    const distintas = new Set(["a", "b", "c", "d", "e", "f", "g", "h"].map((k) => JSON.stringify(textosPorPlantilla(RASGOS, TODOS, k))));
    expect(distintas.size).toBeGreaterThan(1);
    expect(huella("abc")).toBe(huella("abc"));
  });

  it("elige por rasgos: triatlón con mar no habla de una maratón", () => {
    const t = textosPorPlantilla({ ...RASGOS, disciplina: "triatlon", mar: true, ciudad: false, llano: false, multitud: false }, TODOS, "im-x");
    expect(t.portada.titular).toMatch(/Mar|Nadar, pedalear y correr/);
  });

  it("tres frases motivadoras propias, sin repetir, primero las de sus rasgos", () => {
    const f = frasesDeLaGuia(RASGOS, "maraton-sevilla");
    expect(f).toHaveLength(3);
    expect(new Set(f).size).toBe(3);
    for (const x of f) expect(buscarFrasesProhibidas(x, CTX)).toEqual([]);
  });
});


describe("textosPorReglas — el personal (eran los textos por reglas de informe.ts)", () => {
  it("una sección por cada una del alcance, en su orden, sin la nota; las tablas con el texto vacío", () => {
    const s = textosPorReglas(PERSONAL);
    expect(s.map((x) => x.clave)).toEqual(["resumen", "prueba", "tiempo", "gestion", "avituallamientos", "nutricion", "dias_previos", "logistica", "material", "dia_d", "despues_de_meta", "entorno"]);
    expect(s.every((x) => x.origen === "reglas" && x.visible === true)).toBe(true);
    expect(s.find((x) => x.clave === "material")!.texto).toBe("");
    expect(s.find((x) => x.clave === "nutricion")!.titulo).toBe("Comer y beber");
  });

  it("el resumen no repite lo que ya dicen las cifras grandes (hidratos y duración) y su ritmo es EL del plan (QA del dueño, 3-dic)", () => {
    const s = textosPorReglas(PERSONAL);
    const resumen = s.find((x) => x.clave === "resumen")!.texto;
    const grandes = cifrasDelResumen({ entradas: PERSONAL.entradas as InformeDeCarrera["entradas"], cifras: PERSONAL.cifras as InformeDeCarrera["cifras"], secciones: s })!.grandes;
    const hidratos = grandes.find((d) => /hidratos/i.test(d.k))!;
    // El ritmo va con el tiempo, debajo (mejora 8: tres cifras, «el tiempo con su ritmo»).
    const ritmo = { v: grandes.find((d) => d.k === "Tu tiempo")!.detalle! };
    expect(resumen).not.toContain(hidratos.v);
    expect(resumen).not.toMatch(/Hidratos en carrera:|Para unas .* de prueba/);
    // Ningún ritmo distinto del de la cifra grande (ni el de antes de pc-reglas-1.3 ni el de la incertidumbre); sin repetirlo.
    const ritmos = resumen.match(/\d+:\d{2}(?:–\d+:\d{2})? \/km/g) ?? [];
    for (const r of ritmos) expect(r).toBe(ritmo.v);
    expect(resumen).not.toContain(ritmo.v);
    expect(resumen).toContain("nunca más rápido en la primera mitad");
  });

  it("pasan el validador de frases prohibidas en las dos muestras, sin respuestas y con previsión", () => {
    const casos = [
      entradas(),
      entradas({ carrera: carrera("im-barcelona"), respuestas: { objetivo: "terminar", experiencia: "primera_vez", tiempo_objetivo_min: 750, hidratos_entreno_g_h: "mas_de_60" }, hoy: "2027-08-20", entorno: lugares("im-barcelona") }),
      entradas({ respuestas: {} }),
      entradas({
        hoy: "2027-02-16",
        prevision: { origen: "prevision", aire_max_c: 27, aire_min_c: 14, agua_c: null, humedad_pct: 50, viento_kmh: 10, wbgt_c: 24, consultado_at: null, fuente: "Open-Meteo" },
      }),
    ];
    for (const e of casos) {
      const b = prepararCifras(e);
      for (const s of textosPorReglas(b)) expect(buscarFrasesProhibidas(s.texto, contextoDelValidador(b.cifras)), `${s.clave}: ${s.texto}`).toEqual([]);
    }
  });

  it("no hablan de carga en una prueba corta, ni dan bebida por debajo de 60 min", () => {
    const b = prepararCifras(entradas({ carrera: { ...carrera("maraton-sevilla"), distancia: "10k" }, respuestas: { tiempo_objetivo_min: 55 } }));
    const todo = textosPorReglas(b).map((s) => s.texto).join(" ");
    expect(b.cifras.plan!.carga.aplica).toBe(false);
    // La carga (y su «no hace falta cargar») la pinta el código en su sección (`seccionDeLaCarga`), no la prosa.
    expect(todo).not.toMatch(/carga de hidratos/i);
    expect(todo).toContain("no hace falta un plan de bebida");
    expect(todo).not.toMatch(/l\/h|mg\/h/);
  });

  it("la logística, el día D y los alrededores llevan una frase pública (de las plantillas de la guía)", () => {
    const s = textosPorReglas(PERSONAL);
    expect(s.find((x) => x.clave === "logistica")!.texto).toMatch(/dorsal/i);
    expect(s.find((x) => x.clave === "entorno")!.texto).toMatch(/OpenStreetMap/);
    for (const x of s) expect(x.texto).not.toMatch(/\{\{/);
  });
});

describe("textosPorReglas — el genérico (la guía)", () => {
  const s = textosPorReglas(GENERICO);

  it("portada, carrera en piezas, frases y cierre; nada de cifras personales", () => {
    expect(s.map((x) => x.clave)).toEqual(["portada", "prueba", "tiempo", "recorrido", "avituallamientos", "nutricion", "logistica", "material", "dia_d", "entorno", "frase", "cierre"]);
    expect(s.find((x) => x.clave === "portada")!.texto.split("\n\n")).toHaveLength(2);
    expect(s.find((x) => x.clave === "frase")!.texto.split("\n\n")).toHaveLength(3);
    expect(s.find((x) => x.clave === "prueba")!.texto.split("\n\n").length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(s)).not.toMatch(/g\/h|g\/kg|mg\b|banda/);
  });

  it("los marcadores puestos y apuntados en la sección", () => {
    const portada = s.find((x) => x.clave === "portada")!;
    expect(portada.texto).not.toMatch(/\{\{/);
    expect(portada.marcadores!.length).toBeGreaterThan(0);
  });
});

describe("marcadoresDe — un conjunto", () => {
  it("el personal: los del plan y los públicos; manda el del plan (la fecha con su día)", () => {
    const m = marcadoresDe(PERSONAL);
    expect(m.hidratos).toBe("45–60 g/h");
    expect(m.fecha).toBe("domingo 21 de febrero de 2027");
    expect(m.lugar_salida).toMatch(/María Luisa/);
    expect(m.distancia).toBe("42,195 km");
  });

  it("el genérico: solo los públicos (ni hidratos, ni ritmo, ni cafeína)", () => {
    const m = marcadoresDe(GENERICO);
    for (const k of ["hidratos", "ritmo", "cafeina", "banda_bebida"]) expect(m).not.toHaveProperty(k);
    expect(m.fecha).toBe("21 de febrero de 2027");
    expect(m.dia_semana).toBe("domingo");
  });

  it("la IA del personal no ve los de la logística ni la luz (P4); la de la guía, sí", () => {
    expect(marcadoresParaLaIA(PERSONAL)).not.toHaveProperty("lugar_salida");
    expect(marcadoresParaLaIA(PERSONAL)).not.toHaveProperty("amanecer");
    expect(marcadoresParaLaIA(GENERICO)).toHaveProperty("lugar_salida");
  });
});

describe("la IA: UNA petición por versión", () => {
  it("el esquema sale de las secciones con IA del alcance", () => {
    expect(Object.keys(esquemaDeLaRedaccion("personal").shape)).toEqual(["resumen", "prueba", "tiempo", "gestion", "avituallamientos", "nutricion", "dias_previos"]);
    expect(Object.keys(esquemaDeLaRedaccion("generico").shape)).toContain("portada");
  });

  it("lo que ve la IA: ni identidad, ni las tablas por peso, ni la logística ni OSM en el personal", () => {
    const p = peticionDeLaRedaccion(PERSONAL, PERSONAL.entradas_ia);
    expect(p.prompt).not.toMatch(/@|peso|"id"|athlete|peticion_id|coach/);
    expect(p.prompt).not.toMatch(/consigna|cajones|FIBES|"logistica"|"entorno"|"dia_d"|"luz"/);
    expect(p.prompt).toContain("{{hidratos}} = 45–60 g/h");
    expect(p.sistema).toContain("dias_previos");
    expect((PERSONAL.entradas_ia.cifras.plan!.carga.tabla ?? []).length).toBe(0);
  });

  it("en el genérico manda los textos de partida, sin cifras personales", () => {
    const p = peticionDeLaRedaccion(GENERICO, GENERICO.entradas_ia);
    expect(p.prompt).toContain("Textos de partida");
    expect(p.prompt).not.toMatch(/g\/h|"hidratos_g_h":\{/);
    expect(p.sistema).toContain("guía de carrera igual para todos");
  });

  it("sin IA, todo por reglas", async () => {
    const r = await redactar(PERSONAL, PERSONAL.entradas_ia, null);
    expect(r.conIa).toBe(false);
    expect(r.secciones.every((s) => s.origen === "reglas")).toBe(true);
  });

  it("con IA válida: su texto, con las cifras puestas por el código; lo vacío se queda en reglas", async () => {
    const r = await redactar(PERSONAL, PERSONAL.entradas_ia, redactorQueDice({ resumen: "Sal a {{ritmo}} y toma {{hidratos}} desde el principio.", nutricion: "" }));
    const resumen = r.secciones.find((s) => s.clave === "resumen")!;
    expect(resumen.origen).toBe("ia");
    expect(resumen.texto).toMatch(/^Sal a \d:\d{2}–\d:\d{2} \/km y toma 45–60 g\/h desde el principio\.$/);
    expect(resumen.marcadores).toEqual(["ritmo", "hidratos"]);
    expect(r.secciones.find((s) => s.clave === "nutricion")!.origen).toBe("reglas");
    expect(r.uso).toEqual(USO);
    expect(r.conIa).toBe(true);
  });

  it("si una sección no pasa el validador, esa va por reglas (y se dice por qué, sin el texto)", async () => {
    const r = await redactar(
      PERSONAL,
      PERSONAL.entradas_ia,
      redactorQueDice({ resumen: "Toma 70 g por hora.", nutricion: "Bebe todo lo que puedas.", gestion: "Reparte parejo y no salgas rápido.", tiempo: "Sal de {{lugar_salida}}." }),
    );
    expect(r.secciones.find((s) => s.clave === "resumen")!.origen).toBe("reglas");
    expect(r.secciones.find((s) => s.clave === "gestion")!.origen).toBe("ia");
    expect(r.rechazos.resumen).toContain("cifra_suelta");
    expect(r.rechazos.nutricion).toContain("beber_de_mas");
    // P4: la IA del personal no puede usar un marcador de la logística.
    expect(r.rechazos.tiempo).toContain("marcador_desconocido");
  });

  it("la guía: las piezas de la IA, separadas por una línea en blanco, con su tope", async () => {
    const r = aplicarRedaccion(textosPorReglas(GENERICO), { portada: "Sevilla, a tu ritmo\n\n{{sede}}, {{fecha}}.", tiempo: "Hará calor en {{sede}}." }, GENERICO);
    const portada = r.secciones.find((s) => s.clave === "portada")!;
    expect(portada.origen).toBe("ia");
    expect(portada.texto).toBe("Sevilla, a tu ritmo\n\nSevilla, 21 de febrero de 2027.");
    expect(r.rechazos.tiempo).toContain("calor_sin_prevision");
    expect(aplicarRedaccion(textosPorReglas(GENERICO), { portada: "Muy largo ".repeat(40) }, GENERICO).rechazos.portada).toContain("demasiado_largo");
  });

  it("si la IA falla, lanza o devuelve basura, todo por reglas", async () => {
    const lanza: Redactor = async () => {
      throw new Error("caída");
    };
    expect((await redactar(PERSONAL, PERSONAL.entradas_ia, lanza)).conIa).toBe(false);
    const nula: Redactor = async () => ({ textos: null, uso: null });
    expect((await redactar(PERSONAL, PERSONAL.entradas_ia, nula)).secciones.every((s) => s.origen === "reglas")).toBe(true);
    const basura: Redactor = async () => ({ textos: { resumen: 7 }, uso: null });
    expect((await redactar(PERSONAL, PERSONAL.entradas_ia, basura)).conIa).toBe(false);
  });
});

/* ── QA 29-nov: «llano» y «mar», solo lo que se sabe (Mallorca y Valencia, del catálogo) ── */

const MALLORCA = {
  distancia: "70.3",
  deporte: "triathlon",
  participantes_aprox: null,
  logistica: null,
  notas: ["La guía del atleta con cortes y avituallamientos definitivos se publica cerca de la prueba."],
  recorrido: {
    natacion: { agua: "mar", distancia_m: 1900 },
    bici: { perfil: "Hilly", circuito: "single lap", distancia_m: 90000, desnivel_positivo_m: 800 },
    carrera: { perfil: "Flat", vueltas: "three-loop", distancia_m: 21100 },
  },
} as unknown as EntradaDelCatalogo;

const VALENCIA = {
  distancia: "marathon",
  deporte: "run",
  participantes_aprox: 35000,
  logistica: { salida: { lugar: "Plaça de la Marató, Valencia" }, meta: { lugar: "Ciutat de les Arts i les Ciències, sobre el lago del Hemisfèric, Valencia" } },
  notas: ["Oleadas por tiempo acreditado. La web no da cifra de desnivel (solo «circuito plano»).", "Salida: 08:15 (oleada 1)"],
  recorrido: { carrera: { circuito: "Salida en la Plaça de la Marató y meta en la Ciutat de les Arts i les Ciències; pasa por el puente de Monteolivet y El Cabanyal", tipo_circuito: "urbano" } },
} as unknown as EntradaDelCatalogo;

describe("los rasgos de llano y mar (QA 29-nov)", () => {
  const sinDatos = { clima: null, luz: null, avituallamientos: [] };

  it("IRONMAN 70.3 Mallorca: no es llano (la bici sube 800 m) y el mar es el de la natación", () => {
    const r = rasgosDeLaCarrera(MALLORCA, sinDatos);
    expect(r.llano).toBe(false);
    expect(r).toMatchObject({ mar: true, mar_en: "natacion" });
    for (const clave of ["a", "b", "c", "d", "e", "f", "im703-mallorca"]) {
      const t = JSON.stringify(textosPorPlantilla(r, TODOS, clave));
      expect(t).not.toContain("Llano no significa fácil");
      expect(t).not.toContain("todo el recorrido");
    }
    const conMar = ["a", "b", "c", "d", "e", "f", "g", "h"].map((k) => JSON.stringify(textosPorPlantilla(r, TODOS, k))).find((t) => t.includes("mar"));
    expect(conMar ?? "").not.toContain("todo el recorrido");
  });

  it("Maratón de Valencia: llano (la organización dice «circuito plano») y sin mar", () => {
    const r = rasgosDeLaCarrera(VALENCIA, sinDatos);
    expect(r.llano).toBe(true);
    expect(r).toMatchObject({ mar: false, mar_en: null });
  });

  it("«el mar está cerca de todo el recorrido» solo si la ficha lo dice de un recorrido a pie entero", () => {
    const costera = { ...VALENCIA, recorrido: { carrera: { circuito: "Todo el recorrido va por el paseo marítimo", tipo_circuito: "urbano" } } } as unknown as EntradaDelCatalogo;
    expect(rasgosDeLaCarrera(costera, sinDatos).mar_en).toBe("todo");
    // Unos rasgos guardados antes (sin `mar_en`) solo dicen que el mar está cerca.
    const viejos = { ...rasgosDeLaCarrera(MALLORCA, sinDatos), mar_en: undefined };
    for (const k of ["a", "b", "c", "d"]) expect(JSON.stringify(textosPorPlantilla(viejos, TODOS, k))).not.toContain("todo el recorrido");
  });
});

/*
 * EL MARGEN DEL PLAN (QA 2-dic, el v8 de Carla): la IA escribió «contando con un margen
 * de {{incertidumbre}} sobre el tiempo previsto» y salió «±15 min» con un plan de ±1 min.
 * La lista de marcadores no decía qué era cada uno, y el validador no miraba márgenes.
 * Respuesta GRABADA de aquella generación (sin IA en vivo).
 */
describe("el margen del plan: solo el suyo", () => {
  const GRABADA_V8 =
    "Mantén un ritmo regular de {{ritmo}} desde el inicio, sin dejarte llevar por la salida, contando con un margen de {{incertidumbre}} sobre el tiempo previsto. En los últimos kilómetros puede soplar viento de cara, así que no te asustes si el ritmo cae algo ahí.";

  // QA 4-dic (la media de Sevilla, «2:59:00–3:01:00 ±1 min»): el margen del plan se dice UNA vez,
  // dentro del rango de la meta. Ya no hay un `{{margen}}` aparte que lo repita.
  it("no hay marcador de margen: la meta es un rango que ya lo lleva; la incertidumbre de la predicción, aparte", () => {
    const m = marcadoresDe(PERSONAL);
    expect(m.margen).toBeUndefined();
    expect(m.tiempo_previsto).toMatch(/^\d+:\d{2}–\d+:\d{2}$/);
    expect(m.incertidumbre).toBe("±15 min");
  });

  it("la petición dice qué es cada uno", () => {
    const p = peticionDeLaRedaccion(PERSONAL, PERSONAL.entradas_ia);
    expect(p.prompt).not.toContain("{{margen}}");
    expect(p.prompt).toMatch(/\{\{tiempo_previsto\}\} = \S+ \(tu meta, un rango que YA lleva el margen de tu plan: no le añadas ningún margen/);
    expect(p.prompt).toMatch(/\{\{incertidumbre\}\} = ±15 min \(lo que falla cualquier predicción.*NO es el margen/);
  });

  it("la respuesta grabada del v8 no pasa: «gestion» se queda en reglas, con su clave", () => {
    const r = aplicarRedaccion(textosPorReglas(PERSONAL), { gestion: GRABADA_V8 }, PERSONAL);
    expect(r.rechazos.gestion).toContain("margen_sin_fuente");
    expect(r.secciones.find((s) => s.clave === "gestion")!.origen).toBe("reglas");
  });

  it("con la meta como rango, pasa; un {{margen}} ya no existe; y la regla «cualquier predicción falla ±15 min» sigue valiendo", () => {
    const comoRango = GRABADA_V8.replace("contando con un margen de {{incertidumbre}} sobre el tiempo previsto", "para llegar en {{tiempo_previsto}}");
    const r = aplicarRedaccion(textosPorReglas(PERSONAL), { gestion: comoRango }, PERSONAL);
    expect(r.rechazos.gestion).toBeUndefined();
    expect(r.secciones.find((s) => s.clave === "gestion")!.texto).toContain(`para llegar en ${marcadoresDe(PERSONAL).tiempo_previsto}`);
    const conMargen = aplicarRedaccion(textosPorReglas(PERSONAL), { gestion: GRABADA_V8.replace("{{incertidumbre}}", "{{margen}}") }, PERSONAL);
    expect(conMargen.rechazos.gestion).toContain("marcador_desconocido");
    const reglas = textosPorReglas(PERSONAL).find((s) => s.clave === "gestion")!.texto;
    expect(reglas).toContain("cualquier predicción falla ±15 min");
    expect(margenSinFuente(reglas, PERSONAL.cifras)).toBeNull();
    expect(margenSinFuente("Tienes una horquilla de 5 minutos.", PERSONAL.cifras)).toContain("5 minutos");
  });
});

describe("lo que ya tolera y la sesión larga (pc-reglas-1.5)", () => {
  const media = { ...carrera("maraton-sevilla"), distancia: "half_marathon" };
  const conRespuestas = (respuestas: RespuestasDelFormulario, hoy = "2027-01-10") => prepararCifras(entradas({ carrera: media, respuestas, hoy }));
  const texto = (b: ReturnType<typeof prepararCifras>, clave: string) => textosPorReglas(b).find((x) => x.clave === clave)!.texto;

  it("la línea de lo tolerado: su techo de ese día y, con semanas por delante, cuánto entrenarlo", () => {
    const b = conRespuestas({ tiempo_objetivo_min: 120, hidratos_entreno_g_h: "hasta_30" });
    expect(b.cifras.plan!.hidratos.g_h).toEqual({ min: 30, max: 45 });
    expect(texto(b, "nutricion")).toContain("Has entrenado hasta 30 g/h: el día de la carrera, como mucho 45 g/h. Si quieres llegar a 60 g/h, entrénalo 2 semanas en tus sesiones largas.");
    const nunca = conRespuestas({ tiempo_objetivo_min: 120, hidratos_entreno_g_h: "nunca" });
    expect(texto(nunca, "nutricion")).toContain("Aún no tomas hidratos en tus entrenos: el día de la carrera, como mucho 30 g/h. Si quieres llegar a 60 g/h, entrénalo 3 semanas");
  });

  it("a una semana ya no ofrece subir", () => {
    const b = conRespuestas({ tiempo_objetivo_min: 120, hidratos_entreno_g_h: "hasta_30" }, "2027-02-14");
    expect(texto(b, "nutricion")).toContain("como mucho 45 g/h. Para subir más ya no da tiempo antes de la carrera.");
    expect(texto(b, "nutricion")).not.toContain("Si quieres llegar");
  });

  it("la sesión larga corta da el aviso (clave y línea), sin mover el plan de ritmo", () => {
    const corta = conRespuestas({ tiempo_objetivo_min: 120, sesion_larga_min: "menos_de_60" });
    const larga = conRespuestas({ tiempo_objetivo_min: 120, sesion_larga_min: "60_a_120" });
    expect(corta.cifras.plan!.avisos).toContain("tirada_larga_corta");
    expect(larga.cifras.plan!.avisos).not.toContain("tirada_larga_corta");
    expect(texto(corta, "gestion")).toMatch(/Tu sesión más larga se queda corta para el tiempo que prevés: no pasa de 1 h y prevés unas 2 h de carrera\. Sal en la mitad lenta de tu rango \(\d:\d{2}–\d:\d{2} \/km\) y guarda fuerzas para el final\./);
    expect(texto(larga, "gestion")).not.toContain("sesión más larga");
    expect(corta.cifras.plan!.ritmo.tiempo_s).toEqual(larga.cifras.plan!.ritmo.tiempo_s);
  });

  it("rendimiento, no salud: pasan el validador y no hablan de síntomas ni de médicos", () => {
    const b = conRespuestas({ tiempo_objetivo_min: 120, hidratos_entreno_g_h: "nunca", sesion_larga_min: "menos_de_60" });
    for (const s of textosPorReglas(b)) expect(buscarFrasesProhibidas(s.texto, contextoDelValidador(b.cifras)), `${s.clave}: ${s.texto}`).toEqual([]);
    const lineas = `${texto(b, "nutricion")} ${texto(b, "gestion")}`;
    expect(lineas).not.toMatch(/síntoma|molestia|médic|riesgo|lesi|diarrea|náusea|pájara/i);
  });
});
