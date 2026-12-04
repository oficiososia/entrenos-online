// «Mañana»: despertarse → desayuno → salir del hotel → en el cajón → salida, del día D, del hotel medido y del margen de cajón.
import { describe, expect, it } from "vitest";

import type { DiaD, FilaDelDiaD } from "./dia-d";
import { buscarFrasesProhibidas } from "./frases-prohibidas";
import type { HotelDelInforme } from "./hotel/hotel-del-informe";
import { fmtHoraDeLaManana, mananaDelDiaD, mananaDelInforme, TEXTO_DE_LA_MANANA, textoDelPaso } from "./manana";
import { PARAMETROS_POR_DEFECTO } from "./reglas";

const regla = { tipo: "regla", regla: "R4", grado: "baja" } as const;
const oficial = { tipo: "oficial", url: null } as const;
const f = (clave: FilaDelDiaD["clave"], modo: FilaDelDiaD["modo"], hora: string, hasta: string | null = null, origen: FilaDelDiaD["origen"] = regla): FilaDelDiaD => ({ clave, modo, hora, hasta, origen });

/** Valencia: SU oleada a las 09:25, desayuno 06:25–06:55, cajones cierran 09:00. */
function dia(extra: FilaDelDiaD[] = []): DiaD {
  return {
    hora_salida: "09:25",
    hora_oficial: "08:15",
    oleada: { n: 8, hora: "09:25" } as DiaD["oleada"],
    oleadas: [],
    segun_oleada: false,
    filas: [f("despertador", "antes_de", "06:25"), f("desayuno", "entre", "06:25", "06:55"), ...extra, f("salida", "a_las", "09:25", null, oficial)],
  };
}

/** Un hotel a 1.560 m por calles de la salida (20 min andando a 1,3 m/s) y a 400 m de la consigna. */
function hotel(o: { salida_m?: number | null; linea_m?: number; consigna_m?: number } = {}): HotelDelInforme {
  return {
    punto: { lat: 39.46, lon: -0.35 } as HotelDelInforme["punto"],
    trayectos: [
      { destinos: ["salida", "meta"], lat: 39.46, lon: -0.34, linea_m: o.linea_m ?? 1_200, calles_m: o.salida_m === undefined ? 1_560 : o.salida_m },
      ...(o.consigna_m ? [{ destinos: ["consigna" as const], lat: 39.47, lon: -0.35, linea_m: o.consigna_m, calles_m: o.consigna_m }] : []),
    ],
    tiendas: [],
    calculado: "2026-12-01",
    datos_osm: null,
    trote: null,
  };
}

const margen = PARAMETROS_POR_DEFECTO.CA.margen_cajon_min;

describe("el margen de cajón (CA.margen_cajon_min)", () => {
  it("es doctrina editable y marcada como propuesta", () => {
    expect(margen).toMatchObject({ valor: 20, grado: "ausente", propuesta: true, rango_editable: { min: 5, max: 45 } });
  });
});

describe("mananaDelDiaD", () => {
  it("con hotel: los cinco pasos en orden; salir del hotel = cajón − lo que se tarda andando, a 5 min hacia antes", () => {
    const m = mananaDelDiaD(dia(), { hotel: hotel(), margen_cajon_min: 20 })!;
    expect(m.filas.map((x) => x.clave)).toEqual(["despertarse", "desayuno", "salir_del_hotel", "cajon", "salida"]);
    // Cajón 09:05 (09:25 − 20); andando 20 min → 08:45.
    expect(m.filas.map((x) => fmtHoraDeLaManana(x))).toEqual(["antes de las 06:25", "06:25–06:55", "08:45", "antes de las 09:05", "09:25"]);
    expect(m.filas.find((x) => x.clave === "salir_del_hotel")!.detalle).toBe("20 min andando");
    expect(m.filas.find((x) => x.clave === "salida")!.detalle).toBe("oleada 8");
  });

  it("sin hotel, sin la fila de salir del hotel (y lo demás igual)", () => {
    const m = mananaDelDiaD(dia(), { margen_cajon_min: 20 })!;
    expect(m.filas.map((x) => x.clave)).toEqual(["despertarse", "desayuno", "cajon", "salida"]);
  });

  it("con el hotel lejos (en transporte), tampoco: no se inventa el trayecto", () => {
    const m = mananaDelDiaD(dia(), { hotel: hotel({ salida_m: null, linea_m: 9_000 }), margen_cajon_min: 20 })!;
    expect(m.filas.some((x) => x.clave === "salir_del_hotel")).toBe(false);
  });

  it("el margen es el de SUS parámetros, dentro de su rango; redondeado a 5 min hacia antes", () => {
    expect(mananaDelDiaD(dia(), { hotel: hotel(), margen_cajon_min: 30 })!.filas.find((x) => x.clave === "cajon")!.hora).toBe("08:55");
    expect(mananaDelDiaD(dia(), { margen_cajon_min: 12 })!.filas.find((x) => x.clave === "cajon")!.hora).toBe("09:10");
    // Fuera del rango editable (5–45): se queda en el borde.
    expect(mananaDelDiaD(dia(), { margen_cajon_min: 300 })!.margen_cajon_min).toBe(45);
    expect(mananaDelDiaD(dia(), {})!.margen_cajon_min).toBe(20);
  });

  it("si los cajones cierran antes del margen, manda el cierre oficial", () => {
    const m = mananaDelDiaD(dia([f("cajones", "a_las", "08:45", null, oficial)]), { hotel: hotel(), margen_cajon_min: 20 })!;
    const cajon = m.filas.find((x) => x.clave === "cajon")!;
    expect([cajon.hora, cajon.detalle]).toEqual(["08:45", "cierran 08:45"]);
    expect(m.filas.find((x) => x.clave === "salir_del_hotel")!.hora).toBe("08:25");
  });

  it("si la consigna cierra antes y hay camino medido, se sale para llegar a la consigna", () => {
    const m = mananaDelDiaD(dia([f("consigna", "a_las", "08:15", null, oficial)]), { hotel: hotel({ consigna_m: 780 }), margen_cajon_min: 20 })!;
    const s = m.filas.find((x) => x.clave === "salir_del_hotel")!;
    // 780 m = 10 min → 08:05 (antes que las 08:45 del cajón).
    expect(s.hora).toBe("08:05");
    expect(s.detalle).toBe("10 min andando a la consigna, que cierra 08:15");
  });

  it("la guía por oleadas (sin persona) no tiene mañana; sin día D, tampoco", () => {
    expect(mananaDelDiaD({ ...dia(), segun_oleada: true })).toBeNull();
    expect(mananaDelDiaD(null)).toBeNull();
    expect(mananaDelInforme({ cifras: { dia_d: null } })).toBeNull();
  });

  it("de una versión: con el margen que el entrenador puso en sus parámetros", () => {
    const m = mananaDelInforme({ entradas: { entorno: { hotel: hotel() }, parametros: { CA: { margen_cajon_min: 40 } } }, cifras: { dia_d: dia(), plan: { triatlon: false } } })!;
    expect(m.filas.find((x) => x.clave === "cajon")!.hora).toBe("08:45");
    expect(m.filas.find((x) => x.clave === "salir_del_hotel")!.hora).toBe("08:25");
  });

  it("en triatlón, «En la zona de salida»; los textos no dicen nada prohibido", () => {
    const m = mananaDelDiaD(dia(), { triatlon: true })!;
    expect(textoDelPaso(m.filas.find((x) => x.clave === "cajon")!, m.triatlon)).toBe("En la zona de salida");
    const todo = [...Object.values(TEXTO_DE_LA_MANANA), ...mananaDelDiaD(dia([f("consigna", "a_las", "08:15", null, oficial)]), { hotel: hotel({ consigna_m: 780 }) })!.filas.map((x) => x.detalle ?? "")].join(". ");
    expect(buscarFrasesProhibidas(todo, { hayCarga: true, hayPrevision: false })).toEqual([]);
  });
});
