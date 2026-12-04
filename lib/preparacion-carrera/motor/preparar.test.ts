import { describe, expect, it } from "vitest";

import { BIBLIOTECA_DEL_SISTEMA, MOMENTOS_DE_LA_CARGA, type Biblioteca } from "../bibliotecas/biblioteca";
import MUESTRAS from "../carreras-de-muestra.json";
import ENTORNO from "../entorno-de-muestra.json";
import { lugarDeFila, type LugarDelEntorno } from "../entorno-del-informe";
import { entradaDelCatalogoDeFila, type ClimaDelInforme, type EntradaDelCatalogo } from "../modelo";
import { PARAMETROS_POR_DEFECTO } from "../reglas";
import { alcanceDe, conLaBiblioteca, copiaDeLaBiblioteca, MOTOR_VERSION, pedidoDePrevision, preparar, prepararPorReglas, productosResueltos, usaPrevision, type EntradasDelMotor } from "./preparar";
import type { Redactor } from "./redaccion";
import { CATALOGO_DE_MUESTRA, carreraConGeles, ID_CITRICO_CARRERA, ID_GEL, ID_GEL_CAFEINA, ID_NARANJA_CARRERA, ID_SIN_VERIFICAR, RESPUESTAS_CON_TOMAS } from "./tomas-de-muestra";

/** El motor: entradas → estructura (capas 1–4), sin base, sin red y con una IA de mentira. */

function carrera(): EntradaDelCatalogo {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")!;
  const m = ENTORNO["maraton-sevilla"] as { sede: { lat: number; lon: number }; logistica: unknown };
  return entradaDelCatalogoDeFila({ id: "cat-sevilla", ...fila, lat: m.sede.lat, lon: m.sede.lon, logistica: m.logistica });
}
const LUGARES = (ENTORNO["maraton-sevilla"].entorno as Array<Record<string, unknown>>).map(lugarDeFila).filter((x): x is LugarDelEntorno => x !== null);

const PREVISION: ClimaDelInforme = { origen: "prevision", aire_max_c: 27, aire_min_c: 14, agua_c: null, humedad_pct: 50, viento_kmh: 10, wbgt_c: 24, consultado_at: "2027-02-16T05:00:00Z", fuente: "Open-Meteo" };

const entradas = (o: Partial<EntradasDelMotor> = {}): EntradasDelMotor => ({
  carrera: carrera(),
  alcance: "personal",
  respuestas: { objetivo: "mejorar", marca_distancia: "media", marca_s: 6300, hidratos_entreno_g_h: "30_a_60" },
  adulto: true,
  prevision: null,
  entorno: LUGARES,
  hoy: "2027-01-10",
  ...o,
});

describe("el destinatario y el umbral de la previsión (D8)", () => {
  it("el alcance sale del destinatario", () => {
    expect(alcanceDe({ tipo: "generico" })).toBe("generico");
    expect(alcanceDe({ tipo: "externo", etiqueta: "Pedro" })).toBe("personal");
  });

  it("lo que cubre entera la previsión por horas (15 días): a D-15 sí, a D-16 no, y nunca después de la carrera", () => {
    expect(usaPrevision("2027-02-21", "2027-02-14")).toBe(true);
    expect(usaPrevision("2027-02-21", "2027-02-06")).toBe(true);
    expect(usaPrevision("2027-02-21", "2027-02-05")).toBe(false);
    expect(usaPrevision("2027-02-21", "2027-02-22")).toBe(false);
    expect(usaPrevision(null, "2027-02-14")).toBe(false);
  });

  it("3-dic: la media de Sevilla del 13-dic (a D-10) ya va con la previsión, y le pide las horas de su ventana", () => {
    expect(usaPrevision("2026-12-13", "2026-12-03")).toBe(true);
    const sede = { fecha: "2026-12-13", hora_salida: "09:00", lat: 37.39, lon: -5.99, logistica: null };
    expect(pedidoDePrevision(sede, "2026-12-03", null)).toEqual({ lat: 37.39, lon: -5.99, fecha: "2026-12-13", hora: "09:00", duracionMin: null });
    expect(pedidoDePrevision({ ...sede, lat: null }, "2026-12-03", null)).toBeNull();
    expect(pedidoDePrevision(sede, "2026-11-20", null)).toBeNull();
  });

  it("un informe pedido a D-5 sale ya con la previsión; uno lejano, con lo típico aunque llegue una", () => {
    expect(prepararPorReglas(entradas({ hoy: "2027-02-16", prevision: PREVISION })).cifras.clima?.origen).toBe("prevision");
    expect(prepararPorReglas(entradas({ prevision: PREVISION })).cifras.clima?.origen).not.toBe("prevision");
  });
});

describe("prepararPorReglas — el personal", () => {
  const e = prepararPorReglas(entradas());

  it("la forma de la fila, ampliada: alcance, parámetros, versión del motor, rasgos y avituallamientos", () => {
    expect(e.entradas).toMatchObject({ alcance: "personal", parametros: null, motor_version: MOTOR_VERSION, atleta: { adulto: true } });
    expect(e.entradas.carrera?.nombre).toMatch(/Sevilla/);
    expect(e.cifras.rasgos?.disciplina).toBe("maraton");
    expect(e.cifras.avituallamientos?.[0]?.puestos.length).toBeGreaterThan(0);
    expect(e.cifras.hidratos_g_h).toEqual({ min: 45, max: 60 });
    expect(e.entradas.entorno?.lugares.length).toBeGreaterThan(0);
  });

  it("lo que ve la IA no lleva ni la logística, ni el entorno, ni las coordenadas, ni la tabla por km", () => {
    const ia = JSON.stringify(e.entradas_ia);
    expect(ia).not.toMatch(/"logistica"|"entorno"|"dia_d"|"luz"|"lat"|"lon"|"avituallamientos":\[\{"tramo"/);
    expect(ia).toContain('"rasgos"');
  });

  it("los parámetros del entrenador cambian las cifras y quedan apuntados", () => {
    const banda = { ...PARAMETROS_POR_DEFECTO.R1.banda_larga_por_entreno.valor, "30_a_60": { min: 40, max: 50 } };
    const p = prepararPorReglas(entradas({ parametros: { R1: { banda_larga_por_entreno: banda } } }));
    expect(p.cifras.hidratos_g_h?.min).toBe(40);
    expect(p.entradas.parametros).toEqual({ R1: { banda_larga_por_entreno: banda } });
  });

  it("sin entorno leído conserva el de la versión anterior; un vacío leído lo quita", () => {
    expect(prepararPorReglas(entradas({ entorno: null, entornoAnterior: e.entradas.entorno })).entradas.entorno).toEqual(e.entradas.entorno);
    expect(prepararPorReglas(entradas({ entorno: [] })).entradas.entorno).toBeUndefined();
  });
});

describe("prepararPorReglas — el genérico (NUTRICION-ESTADO §3: nada de cifras personales)", () => {
  const g = prepararPorReglas(entradas({ alcance: "generico" }));

  it("sin respuestas, sin plan, sin hidratos ni bandas, y el día D sin cafeína", () => {
    expect(g.entradas.respuestas).toEqual({});
    expect(g.entradas.atleta).toEqual({ adulto: null });
    expect(g.cifras.plan).toBeNull();
    expect(g.cifras.hidratos_g_h).toBeNull();
    expect(g.cifras.hidratacion.banda).toBeNull();
    expect(g.cifras.dia_d?.filas.some((f) => f.clave === "cafeina")).toBe(false);
    expect(g.cifras.avisos).not.toContain("duracion_generica");
    expect(JSON.stringify(g.secciones)).not.toMatch(/g\/h|g\/kg|mg\b/);
  });

  it("lleva lo que es igual para todos: luz, material, avituallamientos por km y rasgos", () => {
    expect(g.cifras.luz).toBeTruthy();
    expect(g.cifras.material).toBeTruthy();
    expect(g.cifras.avituallamientos?.length).toBeGreaterThan(0);
    expect(g.cifras.rasgos?.disciplina).toBe("maraton");
  });
});

describe("preparar — capas 1–4 con una IA de mentira", () => {
  it("una sola llamada por versión, con el esquema del alcance", async () => {
    let llamadas = 0;
    let claves: string[] = [];
    const redactor: Redactor = async (p) => {
      llamadas++;
      claves = Object.keys(p.esquema.shape);
      return { textos: { resumen: "Toma {{hidratos}} desde el principio." }, uso: { modelo: "simulado", entrada: 1, salida: 1, cache: 0 } };
    };
    const r = await preparar(entradas(), redactor);
    expect(llamadas).toBe(1);
    expect(claves).toContain("dias_previos");
    expect(r.conIa).toBe(true);
    expect(r.estructura.secciones.find((s) => s.clave === "resumen")).toMatchObject({ origen: "ia", texto: "Toma 45–60 g/h desde el principio." });
  });
});

describe("los productos: la respuesta y los de la carrera, resueltos contra el catálogo leído", () => {
  const conGeles = (o: Partial<EntradasDelMotor> = {}) =>
    prepararPorReglas(entradas({ carrera: carreraConGeles(), respuestas: RESPUESTAS_CON_TOMAS, hoy: "2026-11-29", productos: CATALOGO_DE_MUESTRA, ...o }));

  it("los elegidos en su orden (un ref que no está, fuera) y cada productos_ref con su producto", () => {
    const r = productosResueltos(carreraConGeles(), { productos: [{ ref: ID_GEL_CAFEINA }, { ref: "00000000-0000-4000-8000-000000000999" }, { ref: ID_GEL }] }, CATALOGO_DE_MUESTRA);
    expect(r.productos.map((p) => p.producto_id)).toEqual([ID_GEL_CAFEINA, ID_GEL]);
    expect(r.productos_de_la_carrera.map((x) => [x.ref.producto_id, x.producto?.producto_id, x.producto?.certeza])).toEqual([
      [ID_NARANJA_CARRERA, ID_NARANJA_CARRERA, "probable"],
      [ID_CITRICO_CARRERA, ID_CITRICO_CARRERA, "probable"],
    ]);
  });

  it("Carla, 4 h, sus dos geles y la cafeína sí/probada: hay reparto, cafeína solo desde la mitad y nunca más de 200 mg", () => {
    const t = conGeles().cifras.plan!.tomas;
    expect(t.estado).toBe("plan");
    const tomas = t.tramos.flatMap((x) => x.tomas);
    expect(tomas.length).toBeGreaterThan(4);
    expect(tomas.every((m) => m.cafeina_mg === 0 || m.min.max >= 120)).toBe(true);
    expect(t.cafeina.total_mg).toBeLessThanOrEqual(200);
    // Los geles de la carrera son probables y no son los suyos: se comparan, no cuentan (P2).
    expect(t.carrera.length).toBe(2);
    expect(t.carrera.every((c) => !c.cuenta)).toBe(true);
  });

  it("solo cuentan los verificados: uno sin verificar va a «también llevas»", () => {
    const t = conGeles({ respuestas: { ...RESPUESTAS_CON_TOMAS, productos: [{ ref: ID_SIN_VERIFICAR }] } }).cifras.plan!.tomas;
    expect(t.estado).toBe("sin_productos");
    expect(t.tambien_llevas).toEqual([0]);
    expect(t.avisos).toContain("producto_sin_verificar");
  });

  it("sin el catálogo leído no se resuelve nada (y la cafeína sin respuestas no aplica)", () => {
    const t = conGeles({ productos: undefined, respuestas: { objetivo: "terminar", tiempo_objetivo_min: 240 } }).cifras.plan!.tomas;
    expect(t.productos).toEqual([]);
    expect(t.cafeina.aplica).toBe(false);
  });

  it("la guía (genérico) no lleva plan ni productos", () => {
    expect(conGeles({ alcance: "generico" }).cifras.plan).toBeNull();
  });
});

/* ── La biblioteca de ideas de hidratos del entrenador (PLAN-INTEGRACION-PABLO §4 A6) ── */

/** Una biblioteca del entrenador: la del sistema más «arroz bomba», que es la ÚNICA idea de cada momento. */
function bibliotecaDelEntrenador(): Biblioteca {
  const arroz = BIBLIOTECA_DEL_SISTEMA.alimentos.find((a) => a.clave === "arroz")!;
  const alimentos = [...structuredClone(BIBLIOTECA_DEL_SISTEMA.alimentos), { ...structuredClone(arroz), clave: "arroz_bomba", texto: "{x} g de arroz bomba (peso en crudo)" }];
  const plantillas = Object.fromEntries(MOMENTOS_DE_LA_CARGA.map((m) => [m, [["arroz_bomba"]]])) as Biblioteca["plantillas"];
  return { alimentos, plantillas };
}

const ejemplosDeLaCarga = (c: ReturnType<typeof prepararPorReglas>["cifras"]) => {
  const p = c.plan!;
  const generales = p.carga.ejemplos_generales;
  return [...(p.carga.comidas ?? []).flatMap((f) => f.ejemplos), ...(generales?.comida ?? []), ...(generales?.entre_horas ?? []), ...(p.comida_previa.ejemplos ?? [])];
};
const gramosDeLaCarga = (c: ReturnType<typeof prepararPorReglas>["cifras"]) => ({ g: (c.plan!.carga.comidas ?? []).map((f) => f.g), dia: c.plan!.carga.g_dia ?? null, previa: c.plan!.comida_previa.g ?? null });

describe("la biblioteca de ideas del entrenador (A6): su copia va en la versión", () => {
  const conLa = prepararPorReglas(entradas({ biblioteca: bibliotecaDelEntrenador() }));
  const sinLa = prepararPorReglas(entradas());

  it("cambia SOLO los ejemplos (los gramos siguen saliendo de R3 y R4) y su copia queda en `entradas.parametros`", () => {
    expect(ejemplosDeLaCarga(conLa.cifras).length).toBeGreaterThan(0);
    expect(ejemplosDeLaCarga(conLa.cifras).every((x) => x.includes("arroz bomba"))).toBe(true);
    expect(ejemplosDeLaCarga(sinLa.cifras).some((x) => x.includes("arroz bomba"))).toBe(false);
    expect(gramosDeLaCarga(conLa.cifras)).toEqual(gramosDeLaCarga(sinLa.cifras));
    expect(copiaDeLaBiblioteca(conLa.entradas.parametros)?.plantillas.comida).toEqual([["arroz_bomba"]]);
    expect(sinLa.entradas.parametros).toBeNull();
  });

  it("encima de los parámetros del entrenador, sin pisarlos", () => {
    const e = prepararPorReglas(entradas({ biblioteca: bibliotecaDelEntrenador(), parametros: { R1: { techo_absoluto_gh: 80 } } }));
    expect(e.entradas.parametros?.R1).toEqual({ techo_absoluto_gh: 80 });
    expect(copiaDeLaBiblioteca(e.entradas.parametros)).not.toBeNull();
  });

  it("es una COPIA: editar la biblioteca después no cambia lo guardado", () => {
    const b = bibliotecaDelEntrenador();
    const e = prepararPorReglas(entradas({ biblioteca: b }));
    const antes = JSON.stringify(e.entradas.parametros);
    b.alimentos.find((a) => a.clave === "arroz_bomba")!.texto = "{x} g de otra cosa";
    b.plantillas.comida.push(["pan"]);
    expect(JSON.stringify(e.entradas.parametros)).toBe(antes);
  });

  it("la D-7 (y la D-2) rehacen con `parametros` de lo aprobado: la misma copia, los mismos ejemplos", () => {
    const d7 = prepararPorReglas(entradas({ parametros: conLa.entradas.parametros, hoy: "2027-02-14", prevision: PREVISION }));
    expect(d7.entradas.parametros).toEqual(conLa.entradas.parametros);
    expect(ejemplosDeLaCarga(d7.cifras)).toEqual(ejemplosDeLaCarga(conLa.cifras));
  });

  it("un menor o alguien que no consta adulto no ve sus ideas: ni se copia ni se usa (X9)", () => {
    for (const adulto of [false, null]) {
      const e = prepararPorReglas(entradas({ adulto, biblioteca: bibliotecaDelEntrenador() }));
      expect(e.entradas.parametros).toBeNull();
      expect(ejemplosDeLaCarga(e.cifras).some((x) => x.includes("arroz bomba"))).toBe(false);
      // Ni aunque llegue una copia en los parámetros (una D-7 de una versión vieja): se quita, y lo demás se queda.
      const d7 = prepararPorReglas(entradas({ adulto, parametros: { ...conLa.entradas.parametros, R1: { techo_absoluto_gh: 80 } } }));
      expect(copiaDeLaBiblioteca(d7.entradas.parametros)).toBeNull();
      expect(d7.entradas.parametros?.R1).toEqual({ techo_absoluto_gh: 80 });
      expect(ejemplosDeLaCarga(d7.cifras).some((x) => x.includes("arroz bomba"))).toBe(false);
    }
  });

  it("la guía no la lleva", () => {
    expect(prepararPorReglas(entradas({ alcance: "generico", biblioteca: bibliotecaDelEntrenador() })).entradas.parametros).toBeNull();
  });

  it("las ideas no van a la IA (C6, X10)", () => {
    const ia = JSON.stringify(conLa.entradas_ia);
    expect(ia).not.toContain("arroz bomba");
    expect(ia).not.toContain("arroz_bomba");
  });

  it("conLaBiblioteca: sin biblioteca, los que llegan; la del sistema copiada da lo mismo que no copiar", () => {
    expect(conLaBiblioteca(null, null, true)).toBeNull();
    expect(conLaBiblioteca({ R7: { k_riegel: 1.08 } }, null, true)).toEqual({ R7: { k_riegel: 1.08 } });
    const sistema = prepararPorReglas(entradas({ biblioteca: BIBLIOTECA_DEL_SISTEMA }));
    expect(ejemplosDeLaCarga(sistema.cifras)).toEqual(ejemplosDeLaCarga(sinLa.cifras));
  });
});
