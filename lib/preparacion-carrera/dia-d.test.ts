import { describe, expect, it } from "vitest";

import MUESTRAS from "./carreras-de-muestra.json";
import { diaD, fmtHoraDelDiaD, TEXTO_DEL_DIA_D } from "./dia-d";
import ENTORNO from "./entorno-de-muestra.json";
import { buscarFrasesProhibidas } from "./frases-prohibidas";
import { cifrasDelInforme, type DatosDelInforme } from "./informe";
import { entradaDelCatalogoDeFila, type EntradaDelCatalogo } from "./modelo";

function carrera(clave: "maraton-sevilla" | "im-barcelona", extra: Record<string, unknown> = {}): EntradaDelCatalogo {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === clave)!;
  const m = ENTORNO[clave] as { sede: { lat: number; lon: number }; logistica: unknown; hora_salida?: string };
  return entradaDelCatalogoDeFila({ id: `muestra-${clave}`, ...fila, lat: m.sede.lat, lon: m.sede.lon, logistica: m.logistica, ...(m.hora_salida ? { hora_salida: m.hora_salida } : {}), ...extra });
}

const datos = (c: EntradaDelCatalogo, hoy: string): DatosDelInforme => ({
  carrera: c,
  respuestas: {
    ...(c.deporte === "triathlon" ? { objetivo: "terminar", tiempo_objetivo_min: 750, hidratos_entreno_g_h: "mas_de_60" } : { objetivo: "mejorar", marca_distancia: "media", marca_s: 6300 }),
    cafeina_quiere: "si",
    cafeina_probada: "si",
  },
  prevision: null,
  adulto: true,
  hoy,
});

describe("diaD — el día de la carrera por horas", () => {
  it("maratón: despertador y desayuno de R4, cafeína de R11 y la salida; sin hora de consigna publicada, sin fila", () => {
    const { cifras } = cifrasDelInforme(datos(carrera("maraton-sevilla"), "2027-01-10"));
    const d = cifras.dia_d!;
    expect(d.hora_salida).toBe("08:30");
    expect(d.filas.map((f) => [f.clave, fmtHoraDelDiaD(f)])).toEqual([
      ["despertador", "antes de las 05:30"],
      ["desayuno", "05:30–06:30"],
      ["cafeina", "07:30"],
      ["calentamiento", "08:05–08:25"],
      ["salida", "08:30"],
      ["meta", "12:09–12:19"],
    ]);
    expect(d.filas[0]!.origen).toMatchObject({ tipo: "regla", regla: "R4" });
    expect(d.filas[2]!.origen).toMatchObject({ tipo: "regla", regla: "R11" });
    expect(d.filas.find((f) => f.clave === "salida")!.origen.tipo).toBe("oficial");
    expect(d.filas.at(-1)!.origen).toMatchObject({ tipo: "regla", regla: "R7" });
  });

  it("triatlón con los datos reales de IRONMAN Barcelona (07:55, sin cierres publicados): reglas y salida", () => {
    const { cifras } = cifrasDelInforme(datos(carrera("im-barcelona"), "2027-08-20"));
    expect(cifras.dia_d!.filas.map((f) => [f.clave, fmtHoraDelDiaD(f)])).toEqual([
      ["despertador", "antes de las 04:55"],
      ["desayuno", "04:55–05:55"],
      ["cafeina", "06:55"],
      ["sin_comer", "antes de las 07:25"],
      ["calentamiento", "07:30–07:55"],
      ["salida", "07:55"],
    ]);
    expect(cifras.dia_d!.filas.find((f) => f.clave === "sin_comer")!.origen).toMatchObject({ tipo: "regla", regla: "R4" });
  });

  it("con cierres oficiales: llegar antes del primero, y cada cierre con su URL", () => {
    const url = "https://ejemplo.org/guia";
    const logistica = { consigna: { lugar: null, cierre: "07:15", url }, cajones: { cierre: "07:40", url } };
    const { cifras } = cifrasDelInforme(datos(carrera("im-barcelona", { logistica }), "2027-08-20"));
    expect(cifras.dia_d!.filas.map((f) => [f.clave, fmtHoraDelDiaD(f)])).toEqual([
      ["despertador", "antes de las 04:55"],
      ["desayuno", "04:55–05:55"],
      ["cafeina", "06:55"],
      ["ir_a_la_salida", "antes de las 07:15"],
      ["consigna", "07:15"],
      ["sin_comer", "antes de las 07:25"],
      ["calentamiento", "07:30–07:55"],
      ["cajones", "07:40"],
      ["salida", "07:55"],
    ]);
    expect(cifras.dia_d!.filas.find((f) => f.clave === "consigna")!.origen).toEqual({ tipo: "oficial", url });
  });

  it("la cafeína, solo si la quiere y ya la probó (decisión del dueño 29-nov): si no, sin fila", () => {
    const base = datos(carrera("maraton-sevilla"), "2027-01-10");
    for (const r of [{}, { cafeina_quiere: "no" }, { cafeina_quiere: "si" }, { cafeina_quiere: "si", cafeina_probada: "no" }] as const) {
      const { cifras } = cifrasDelInforme({ ...base, respuestas: { objetivo: "mejorar", marca_distancia: "media", marca_s: 6300, ...r } });
      expect(cifras.dia_d!.filas.some((f) => f.clave === "cafeina")).toBe(false);
    }
    expect(cifrasDelInforme({ ...base, adulto: false }).cifras.dia_d!.filas.some((f) => f.clave === "cafeina")).toBe(false);
  });

  it("sin hora de salida no hay día D; un cierre después de la salida no se cree", () => {
    const { plan } = cifrasDelInforme(datos(carrera("maraton-sevilla"), "2027-01-10"));
    expect(diaD(plan, { hora_salida: null, logistica: null, fuentes: {} })).toBeNull();
    expect(diaD(plan, { hora_salida: "8:30", logistica: null, fuentes: {} })).toBeNull();
    const d = diaD(plan, { hora_salida: "08:30", logistica: { consigna: { lugar: null, cierre: "09:15", url: null } }, fuentes: {} })!;
    expect(d.filas.some((f) => f.clave === "consigna" || f.clave === "ir_a_la_salida")).toBe(false);
  });

  it("una salida de madrugada que haría cruzar la medianoche: esas filas no salen", () => {
    const { cifras } = cifrasDelInforme(datos(carrera("maraton-sevilla", { hora_salida: "01:00" }), "2027-01-10"));
    expect(cifras.dia_d!.filas.map((f) => f.clave)).toEqual(["cafeina", "calentamiento", "salida", "meta"]);
  });

  it("ningún texto dice nada prohibido", () => {
    for (const t of Object.values(TEXTO_DEL_DIA_D)) expect(buscarFrasesProhibidas(t, { hayCarga: false, hayPrevision: false })).toEqual([]);
  });
});
