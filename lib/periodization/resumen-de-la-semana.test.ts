import { describe, expect, it } from "vitest";

import { formaDeLaSemana, loHechoDeLaSemana, resumenDeLaSemana } from "./resumen-de-la-semana";
import { hechoDeLasSemanas, volumenesDelPlan, volumenesVacios, type ActividadDeVolumen } from "@/lib/strava/volumenes";
import type { AsignacionConCarga } from "./carga-del-plan";

const LUNES = "2026-10-12";
const HOY = "2026-10-23";

function libre(texto: string, segundos: number | null, fecha = "2026-10-13"): AsignacionConCarga {
  return {
    workout: null,
    session: null,
    custom_description: texto,
    planned_duration_s: segundos,
    scheduled_date: fecha,
    planned_tss: null,
  } as AsignacionConCarga;
}

function actividad(p: Partial<ActividadDeVolumen>): ActividadDeVolumen {
  return {
    start_date_local: "2026-10-14T08:00:00Z",
    sport_type: "Ride",
    moving_time_s: 3600,
    elapsed_time_s: 3700,
    distance_m: 30000,
    total_elevation_gain: 400,
    tss: 60,
    matched_assignment_id: null,
    kilojoules: 700,
    ...p,
  };
}

const fila = (r: ReturnType<typeof resumenDeLaSemana>, clave: string) => r.filas.find((f) => f.clave === clave);

describe("resumenDeLaSemana", () => {
  const plan = volumenesDelPlan([
    libre("Ciclismo · Rodaje\n120'Z1", 7200),
    libre("Natación\n4x400", 3600),
    libre("Fuerza · Core", 1800),
  ]);
  const hecho = hechoDeLasSemanas({
    lunes: [LUNES],
    hoy: HOY,
    actividades: [
      actividad({}),
      actividad({ start_date_local: "2026-10-15T08:00:00Z", distance_m: 50000, total_elevation_gain: 600, kilojoules: null, tss: 90, moving_time_s: 5400 }),
      actividad({ sport_type: "Swim", distance_m: 2500, elapsed_time_s: 3000, moving_time_s: 2700, total_elevation_gain: null, kilojoules: null, tss: 40 }),
      actividad({ sport_type: "WeightTraining", distance_m: null, total_elevation_gain: null, kilojoules: null, tss: null }),
    ],
    correcciones: [],
  });

  it("planificado / hecho por fila, en el orden de TrainingPeaks, con la barra de lo cumplido", () => {
    const r = resumenDeLaSemana(plan, loHechoDeLaSemana(LUNES, HOY, { estado: "ok", porLunes: hecho })!);
    expect(r.filas.map((f) => f.clave)).toEqual([
      "total-duracion",
      "total-tss",
      "natacion-duracion",
      "natacion-distancia",
      "ciclismo-duracion",
      "fuerza-sesiones",
    ]);
    // 2 h de bici + 1 h de nado planificadas (la fuerza no suma horas).
    expect(fila(r, "total-duracion")).toMatchObject({ plan: "3:00", hecho: "3:20" });
    expect(fila(r, "ciclismo-duracion")).toMatchObject({ plan: "2:00", hecho: "2:30", fraccion: 1.25 });
    // El Libre no trae metros: «—» de plan, nunca «0».
    expect(fila(r, "natacion-distancia")).toMatchObject({ plan: "—", hecho: "2500", fraccion: null });
    // El Libre no trae TSS: «—» de plan; lo hecho es el del PMC.
    expect(fila(r, "total-tss")).toMatchObject({ plan: "—", hecho: "190", fraccion: null });
    expect(fila(r, "fuerza-sesiones")).toMatchObject({ plan: "1", hecho: "1", fraccion: 1 });
  });

  it("al pie, lo hecho de bici; con alguna sin kJ, «≥»", () => {
    const r = resumenDeLaSemana(plan, { estado: "ok", volumenes: hecho[LUNES]! });
    expect(r.bici).toEqual({ km: "80", desnivel: "1000", kj: "≥700" });
  });

  it("una semana futura: solo el plan, sin barra", () => {
    const r = resumenDeLaSemana(plan, loHechoDeLaSemana("2026-11-02", HOY, null)!);
    expect(fila(r, "ciclismo-duracion")).toMatchObject({ plan: "2:00", hecho: null, fraccion: null });
    expect(r.bici).toBeNull();
  });

  it("lo hecho que no se pudo leer es «—», nunca un cero", () => {
    const r = resumenDeLaSemana(plan, loHechoDeLaSemana(LUNES, HOY, { estado: "error" })!);
    expect(r.filas.every((f) => f.hecho === "—")).toBe(true);
    expect(r.filas.every((f) => f.fraccion == null)).toBe(true);
  });

  it("leída y sin actividades: el cero es de verdad", () => {
    const r = resumenDeLaSemana(plan, { estado: "ok", volumenes: volumenesVacios() });
    expect(fila(r, "ciclismo-duracion")).toMatchObject({ hecho: "0:00", fraccion: 0 });
  });

  it("una semana sin plan ni hecho: solo los totales", () => {
    const r = resumenDeLaSemana(null, { estado: "ok", volumenes: volumenesVacios() });
    expect(r.filas.map((f) => f.clave)).toEqual(["total-duracion", "total-tss"]);
    expect(fila(r, "total-duracion")).toMatchObject({ plan: "0:00", hecho: "0:00" });
  });
});

describe("la distancia planificada (planned_distance_m)", () => {
  it("nado en m y carrera en km planificados, con su barra", () => {
    const conDistancia = volumenesDelPlan([
      { ...libre("Natación\n4x400", 3600), planned_distance_m: 3200 } as AsignacionConCarga,
      { ...libre("Carrera\nRodaje", 3600), planned_distance_m: 11800 } as AsignacionConCarga,
      // Sin distancia: el plan es un mínimo («≥»).
      libre("Carrera\nSeries", 2700),
    ]);
    const v = volumenesVacios();
    v.columnas.natacion.metros = { valor: 2500, conDato: 1, sinDato: 0 };
    v.columnas.carrera.metros = { valor: 9440, conDato: 1, sinDato: 0 };
    const r = resumenDeLaSemana(conDistancia, { estado: "ok", volumenes: v });
    expect(fila(r, "natacion-distancia")).toMatchObject({ plan: "3200", hecho: "2500" });
    expect(fila(r, "natacion-distancia")?.fraccion).toBeCloseTo(2500 / 3200);
    expect(fila(r, "carrera-distancia")).toMatchObject({ plan: "≥11,8", hecho: "9,4" });
  });
});

describe("loHechoDeLaSemana", () => {
  it("sin lectura (y no futura) no hay nada que decir; una semana que no vino es un fallo", () => {
    expect(loHechoDeLaSemana(LUNES, HOY, null)).toBeNull();
    expect(loHechoDeLaSemana(LUNES, HOY, { estado: "ok", porLunes: {} })).toEqual({ estado: "error" });
  });
});

describe("formaDeLaSemana", () => {
  const semanas = [
    { inicio: "2026-10-05", ctl: 52, atl: 68, tsb: -16, origen_forma: "real" },
    { inicio: "2026-10-19", ctl: 55, atl: 60, tsb: -5, origen_forma: "real" },
    { inicio: "2026-10-26", ctl: null, atl: null, tsb: null, origen_forma: null },
  ];
  it("la del domingo, prevista si la semana no ha acabado", () => {
    expect(formaDeLaSemana(semanas, "2026-10-05", HOY)).toEqual({ ctl: 52, atl: 68, tsb: -16, prevista: false });
    expect(formaDeLaSemana(semanas, "2026-10-19", HOY)?.prevista).toBe(true);
    expect(formaDeLaSemana(semanas, "2026-10-26", HOY)).toBeNull();
    expect(formaDeLaSemana(semanas, "2026-11-02", HOY)).toBeNull();
  });
});
