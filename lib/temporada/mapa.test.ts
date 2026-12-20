import { describe, expect, it } from "vitest";

import type { MapaTemporada } from "@/lib/periodization/mapa-temporada/tipos";
import {
  alternarCapa,
  columnasDelMapa,
  parseCapas,
  rotuloDeLaSemana,
  semanaDelGuardado,
  semanaQueSeAbre,
  textoDeHoras,
  textoDeHorasLargo,
  textoDeTsb,
} from "./mapa";

function casilla(fase: string | null, zona: string | string[] | null, estado = "definida") {
  return { estado, fase, fase_supuesta: false, zona_foco: zona, carga: null, nota: null };
}

function semana(inicio: string, bloque: number | null, h: [number, number, number], extra: Partial<MapaTemporada["semanas"][number]> = {}) {
  return {
    inicio,
    bloque,
    horas: { natacion: h[0], ciclismo: h[1], carrera: h[2] },
    horas_total: h[0] + h[1] + h[2],
    tss: 300,
    tipos_de_semana: {},
    tipo_gimnasio: null,
    fuente_carga: "estimacion",
    tss_forma: 300,
    ctl: 40,
    atl: 45,
    tsb: -5,
    origen_forma: "prevista",
    delta_ctl: 1,
    tope_rampa: 5,
    ...extra,
  };
}

const mapa = {
  inicio: "2027-01-04",
  fin: "2027-01-31",
  bloques: [
    {
      indice: 0,
      nombre: "Base aeróbica",
      inicio: "2027-01-04",
      fin: "2027-01-17",
      casillas: { natacion: casilla("base", "Z2"), ciclismo: casilla("base", ["Z2", "Z3"]), carrera: casilla("especifico", "Z2") },
      gimnasio: { estado: "no_entra", fase: null, nota: null },
    },
    {
      indice: 1,
      nombre: null,
      inicio: "2027-01-18",
      fin: "2027-01-31",
      casillas: { natacion: casilla(null, null, "no_entra"), ciclismo: casilla("pico", "Z4"), carrera: casilla("pico", "Z5") },
      gimnasio: { estado: "no_entra", fase: null, nota: null },
    },
  ],
  dias: [],
  semanas: [
    semana("2027-01-04", 0, [2, 4, 2]),
    semana("2027-01-11", 0, [2, 4.5, 2.25]),
    semana("2027-01-18", 1, [0, 5, 3]),
    semana("2027-01-25", 1, [0, 3, 1], { ctl: null, tsb: null }),
  ],
  carga_forma: {},
  carreras: [],
  avisos: [],
  procedencia: { horas_referencia: "entrada", horas_referencia_usadas: 8, ctl_inicial: "conocido", fases_sin_mezcla: [] },
} as unknown as MapaTemporada;

describe("columnasDelMapa", () => {
  const cols = columnasDelMapa({
    mapa,
    hoy: "2027-01-13",
    carreras: [
      { nombre: "Duatlón", fecha: "2027-01-24", prioridad: "B" },
      { nombre: "70.3", fecha: "2027-01-31", prioridad: "A" },
      { nombre: "Fuera", fecha: "2027-03-01", prioridad: "C" },
    ],
  });

  it("una columna por semana del motor, con sus horas tal cual", () => {
    expect(cols.map((c) => c.lunes)).toEqual(["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"]);
    expect(cols[1].horas).toEqual({ natacion: 2, ciclismo: 4.5, carrera: 2.25 });
    expect(cols[1].horasTotal).toBe(8.75);
  });

  it("el bloque lleva nombre (o «Bloque N»), su fase que manda y solo su primera semana lo escribe", () => {
    expect(cols[0].bloque).toEqual({ indice: 0, nombre: "Base aeróbica", fase: "base", primeraSemana: true });
    expect(cols[1].bloque?.primeraSemana).toBe(false);
    expect(cols[2].bloque).toEqual({ indice: 1, nombre: "Bloque 2", fase: "pico", primeraSemana: true });
  });

  it("las zonas del bloque salen sin repetir y sin las disciplinas que no entran", () => {
    expect(cols[0].zonas).toBe("Z2 · Z3");
    expect(cols[2].zonas).toBe("Z4 · Z5");
  });

  it("cada carrera cae en la semana de su fecha (lunes a domingo)", () => {
    expect(cols[2].carreras.map((c) => c.prioridad)).toEqual(["B"]);
    expect(cols[3].carreras.map((c) => c.nombre)).toEqual(["70.3"]);
    expect(cols[0].carreras).toEqual([]);
  });

  it("marca la semana de hoy y deja el CTL/TSB vacío cuando el motor no lo sabe", () => {
    expect(cols.filter((c) => c.esLaDeHoy).map((c) => c.lunes)).toEqual(["2027-01-11"]);
    expect(cols[3].ctl).toBeNull();
    expect(cols[3].tsb).toBeNull();
  });
});

describe("semanaQueSeAbre", () => {
  const cols = [
    { lunes: "2027-01-04", esLaDeHoy: false },
    { lunes: "2027-01-11", esLaDeHoy: true },
    { lunes: "2027-01-18", esLaDeHoy: false },
  ];
  it("la pedida si es del mapa", () => expect(semanaQueSeAbre(cols, "2027-01-18", "2027-01-13")).toBe("2027-01-18"));
  it("si no, la de hoy", () => expect(semanaQueSeAbre(cols, "2026-05-04", "2027-01-13")).toBe("2027-01-11"));
  it("con hoy fuera, la primera por venir o la última", () => {
    const sinHoy = cols.map((c) => ({ ...c, esLaDeHoy: false }));
    expect(semanaQueSeAbre(sinHoy, null, "2026-12-20")).toBe("2027-01-04");
    expect(semanaQueSeAbre(sinHoy, null, "2027-06-01")).toBe("2027-01-18");
  });
  it("sin semanas, ninguna", () => expect(semanaQueSeAbre([], null, "2027-01-13")).toBeNull());
});

describe("capas", () => {
  it("lee la URL quitando lo que no es capa, en su orden", () => {
    expect(parseCapas("zonas,tss,foo,tss")).toEqual(["tss", "zonas"]);
    expect(parseCapas(undefined)).toEqual([]);
    expect(parseCapas(["ctl", "tss"])).toEqual(["tss", "ctl"]);
  });
  it("enciende y apaga", () => {
    expect(alternarCapa(["zonas"], "tss")).toEqual(["tss", "zonas"]);
    expect(alternarCapa(["tss", "zonas"], "tss")).toEqual(["zonas"]);
  });
});

describe("textos", () => {
  it("horas cortas y largas", () => {
    expect(textoDeHoras(9.666)).toBe("9,7");
    expect(textoDeHoras(8)).toBe("8");
    expect(textoDeHoras(0)).toBe("");
    expect(textoDeHorasLargo(9 + 40 / 60)).toBe("9 h 40'");
    expect(textoDeHorasLargo(6)).toBe("6 h");
  });
  it("TSB con signo tipográfico", () => {
    expect(textoDeTsb(8.2)).toBe("+8");
    expect(textoDeTsb(-6)).toBe("−6");
    expect(textoDeTsb(null)).toBe("");
  });
  it("rótulo de la semana, dentro de un mes y a caballo de dos", () => {
    expect(rotuloDeLaSemana("2027-01-18", 4)).toBe("Semana 4 · 18–24 ene");
    expect(rotuloDeLaSemana("2027-01-25", null)).toBe("25–31 ene");
    expect(rotuloDeLaSemana("2027-03-29", 2)).toBe("Semana 2 · 29 mar – 4 abr");
  });
});

describe("semanaDelGuardado", () => {
  const guardado = {
    bloques: [
      { id: "b2", inicio: "2027-01-18", objetivo: null, phase_code: "pico" },
      { id: "b1", inicio: "2027-01-04", objetivo: "Base", phase_code: "base" },
    ],
    semanas: [
      { id: "s2", lunes: "2027-01-11", mesocycle_id: "b1", microcycle_type: "descarga" },
      { id: "s1", lunes: "2027-01-04", mesocycle_id: "b1", microcycle_type: "carga" },
      { id: "s3", lunes: "2027-01-18", mesocycle_id: "b2", microcycle_type: null },
    ],
  };
  it("número, bloque con su etiqueta y la de antes", () => {
    expect(semanaDelGuardado(guardado, "2027-01-11")).toEqual({
      microcycleId: "s2",
      numero: 2,
      bloque: { id: "b1", nombre: "Base", etiqueta: "Base · descarga" },
      anterior: { id: "s1", lunes: "2027-01-04" },
    });
  });
  it("bloque sin objetivo = «Bloque N» por su orden; la primera no tiene anterior", () => {
    expect(semanaDelGuardado(guardado, "2027-01-18")?.bloque).toEqual({ id: "b2", nombre: "Bloque 2", etiqueta: "Bloque 2" });
    expect(semanaDelGuardado(guardado, "2027-01-04")?.anterior).toBeNull();
  });
  it("una semana que no existe", () => expect(semanaDelGuardado(guardado, "2027-02-01")).toBeNull());
});
