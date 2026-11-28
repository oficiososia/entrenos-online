import { describe, expect, it } from "vitest";

import MUESTRAS from "../carreras-de-muestra.json";
import ENTORNO from "../entorno-de-muestra.json";
import { lugarDeFila, type LugarDelEntorno } from "../entorno-del-informe";
import { entradaDelCatalogoDeFila, type ClimaDelInforme, type EntradaDelCatalogo } from "../modelo";
import { alcanceDe, MOTOR_VERSION, preparar, prepararPorReglas, usaPrevision, type EntradasDelMotor } from "./preparar";
import type { Redactor } from "./redaccion";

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

  it("siete días para todo: a D-7 sí, a D-8 no, y nunca después de la carrera", () => {
    expect(usaPrevision("2027-02-21", "2027-02-14")).toBe(true);
    expect(usaPrevision("2027-02-21", "2027-02-13")).toBe(false);
    expect(usaPrevision("2027-02-21", "2027-02-22")).toBe(false);
    expect(usaPrevision(null, "2027-02-14")).toBe(false);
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
    expect(e.cifras.hidratos_g_h).toEqual({ min: 30, max: 60 });
    expect(e.entradas.entorno?.lugares.length).toBeGreaterThan(0);
  });

  it("lo que ve la IA no lleva ni la logística, ni el entorno, ni las coordenadas, ni la tabla por km", () => {
    const ia = JSON.stringify(e.entradas_ia);
    expect(ia).not.toMatch(/"logistica"|"entorno"|"dia_d"|"luz"|"lat"|"lon"|"avituallamientos":\[\{"tramo"/);
    expect(ia).toContain('"rasgos"');
  });

  it("los parámetros del entrenador cambian las cifras y quedan apuntados", () => {
    const p = prepararPorReglas(entradas({ parametros: { R1: { banda_media_gh: { min: 40, max: 50 } } } }));
    expect(p.cifras.hidratos_g_h?.min).toBe(40);
    expect(p.entradas.parametros).toEqual({ R1: { banda_media_gh: { min: 40, max: 50 } } });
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
    expect(r.estructura.secciones.find((s) => s.clave === "resumen")).toMatchObject({ origen: "ia", texto: "Toma 30–60 g/h desde el principio." });
  });
});
