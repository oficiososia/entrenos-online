/**
 * El relleno de los umbrales de hoy desde la última temporada: solo lo vacío,
 * solo la última temporada, la bici según haya peso, nunca pisar.
 */
import { describe, expect, it } from "vitest";

import { planDeRelleno, type TemporadaParaRellenar, type UmbralesDeHoy } from "./hoy-desde-el-historico";

const T2425: TemporadaParaRellenar = {
  desde: "2024-11-01",
  valores: { ftp_watts: 230, threshold_pace_s_per_km: 270, css_swim_s_per_100m: 100, threshold_hr: 160, max_hr: 185 },
  respaldo: { ftp_watts: "95 % de 242 W en 20 min", css_swim_s_per_100m: "la de TrainingPeaks" },
};
const T2526: TemporadaParaRellenar = {
  desde: "2025-11-01",
  valores: { ftp_watts: 250, threshold_pace_s_per_km: 255, css_swim_s_per_100m: 90, threshold_hr: 165, max_hr: 190 },
  respaldo: {
    ftp_watts: "95 % de 263 W en 20 min",
    threshold_pace_s_per_km: "4:08/km + 3 %",
    css_swim_s_per_100m: "la de TrainingPeaks (IF de 40 nados)",
  },
};

const VACIO: UmbralesDeHoy = {
  fila: new Map(),
  fisiologia: { ftp_watts: null, css_swim_s_per_100m: null, threshold_pace_s_per_km: null, threshold_hr: null, max_hr: null },
  bodyWeightKg: 70,
};

describe("planDeRelleno", () => {
  it("hoy vacío: rellena con la temporada MÁS RECIENTE, no con la anterior", () => {
    const plan = planDeRelleno([T2425, T2526], VACIO);
    expect(plan.temporada).toBe("25/26");
    expect(plan.acciones).toEqual([
      expect.objectContaining({ tipo: "umbral", nombre: "natación", disciplineId: 1, paceSeconds: 90 }),
      expect.objectContaining({ tipo: "umbral", nombre: "carrera", disciplineId: 3, paceSeconds: 255 }),
      expect.objectContaining({ tipo: "umbral", nombre: "bici", disciplineId: 2, watts: 250, cyclingDecimal: 3.57 }),
      { tipo: "fc", thresholdHr: 165, maxHr: 190 },
    ]);
  });

  it("cada umbral lleva su origen en la nota: «Del histórico 25/26: …»", () => {
    const plan = planDeRelleno([T2526], VACIO);
    const notas = plan.acciones.flatMap((a) => (a.tipo === "umbral" ? [a.notes] : []));
    expect(notas).toContain("Del histórico 25/26: la de TrainingPeaks (IF de 40 nados)");
    expect(notas).toContain("Del histórico 25/26: 4:08/km + 3 %");
  });

  it("hoy con valor: NO se toca (ni la fila de umbrales, ni el espejo del TSS, ni la FC)", () => {
    const hoy: UmbralesDeHoy = {
      fila: new Map([
        [1, { paceSeconds: 95, cyclingDecimal: null }],
        [3, { paceSeconds: null, cyclingDecimal: null }],
      ]),
      fisiologia: { ftp_watts: 300, css_swim_s_per_100m: null, threshold_pace_s_per_km: 240, threshold_hr: 170, max_hr: 195 },
      bodyWeightKg: 70,
    };
    // natación: fila con valor; carrera y bici: espejo con valor; FC: las dos puestas.
    expect(planDeRelleno([T2526], hoy).acciones).toEqual([]);
  });

  it("mezcla: rellena solo la disciplina vacía y la FC que falta", () => {
    const hoy: UmbralesDeHoy = {
      ...VACIO,
      fila: new Map([[3, { paceSeconds: 240, cyclingDecimal: null }]]),
      fisiologia: { ...VACIO.fisiologia, threshold_pace_s_per_km: 240, max_hr: 195 },
    };
    const acciones = planDeRelleno([T2526], hoy).acciones;
    expect(acciones.map((a) => (a.tipo === "umbral" ? a.nombre : a.tipo))).toEqual(["natación", "bici", "fc"]);
    expect(acciones.at(-1)).toEqual({ tipo: "fc", thresholdHr: 165, maxHr: null });
  });

  it("bici sin peso: solo el FTP en vatios, sin inventar W/kg", () => {
    const plan = planDeRelleno([T2526], { ...VACIO, bodyWeightKg: null });
    expect(plan.acciones).toContainEqual({ tipo: "ftp-solo-vatios", nombre: "bici", watts: 250 });
    expect(plan.acciones.some((a) => a.tipo === "umbral" && a.nombre === "bici")).toBe(false);
  });

  it("un valor que la última temporada no sostiene (null) no se rellena con el de la anterior", () => {
    const sinCss = { ...T2526, valores: { ...T2526.valores, css_swim_s_per_100m: null } };
    const plan = planDeRelleno([T2425, sinCss], VACIO);
    expect(plan.acciones.some((a) => a.tipo === "umbral" && a.nombre === "natación")).toBe(false);
  });

  it("sin temporadas: nada", () => {
    expect(planDeRelleno([], VACIO)).toEqual({ temporada: null, acciones: [] });
  });
});
