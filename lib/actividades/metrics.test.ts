import { describe, it, expect } from "vitest";

import {
  arranqueDelPmc,
  cargaDiaria,
  computePMC,
  computeTSS,
  estimatePlannedTss,
  ctlDeHoyDeLaSerie,
  pmcDesdeElArranque,
  PMC_ARRANQUE_DIAS,
} from "@/lib/actividades/metrics";
import { ALPHA_CTL, exponenteDelIf, tssDeIntensidad } from "@/lib/planning/doctrina-carga";

/**
 * La parte PURA del CTL compartido (ESPEJO idéntico en entrenos-atleta).
 */

describe("computePMC — la EWMA es la de la doctrina", () => {
  it("un día de 100 TSS sobre cero sube el CTL en 100 · (1 − e^(−1/42)), no en 100/42", () => {
    const [p] = computePMC([{ date: "2026-01-01", tss: 100 }]);
    // 2,35 (exponencial) frente a 2,38 (lineal): antes esta función usaba la
    // lineal y el PMC del entrenador la exponencial — dos CTL del mismo día.
    expect(p.ctl).toBe(Math.round(100 * ALPHA_CTL * 10) / 10);
    expect(p.ctl).toBe(2.4);
    const [q] = computePMC([{ date: "2026-01-01", tss: 1000 }]);
    expect(q.ctl).toBe(23.5);
  });
});

describe("cargaDiaria — qué carga cuenta y en qué día", () => {
  const act = (fecha: string, sport: string, tss: number | null, emp: string | null = null) => ({
    start_date_local: `${fecha}T08:00:00Z`,
    sport_type: sport,
    tss,
    matched_assignment_id: emp,
  });

  it("la corrección del entrenador manda sobre su actividad emparejada", () => {
    const carga = cargaDiaria(
      [act("2026-06-01", "Ride", 100, "as-1"), act("2026-06-01", "Ride", 20)],
      [{ assignment_id: "as-1", scheduled_date: "2026-06-01", discipline_id: 2, actual_tss: 130 }],
    );
    expect(carga.get("2026-06-01")).toEqual({ 2: 150 });
  });

  it("deportes por disciplina; gimnasio, deportes sin disciplina y TSS ≤ 0 fuera", () => {
    const carga = cargaDiaria(
      [
        act("2026-06-02", "Swim", 30),
        act("2026-06-02", "Run", 50),
        act("2026-06-02", "WeightTraining", 40),
        act("2026-06-02", "Ride", 0),
        act("2026-06-02", "Ride", null),
      ],
      [{ assignment_id: "g", scheduled_date: "2026-06-02", discipline_id: 4, actual_tss: 60 }],
    );
    expect(carga.get("2026-06-02")).toEqual({ 1: 30, 3: 50 });
  });

  it("acepta el TSS como texto (numeric de PostgREST)", () => {
    const carga = cargaDiaria([{ ...act("2026-06-03", "Ride", null), tss: "42.5" }], []);
    expect(carga.get("2026-06-03")).toEqual({ 2: 42.5 });
  });
});

describe("pmcDesdeElArranque — una función de los datos, no de la ventana", () => {
  const HOY = "2026-06-09";
  const carga = new Map([
    ["2026-05-01", { 2: 80 }],
    ["2026-06-01", { 3: 50 }],
    ["2020-01-01", { 2: 999 }], // antes del arranque: no cuenta
  ]);

  it("arranca exactamente PMC_ARRANQUE_DIAS antes de hoy y llega a hoy", () => {
    const serie = pmcDesdeElArranque(carga, HOY);
    expect(serie[0].date).toBe(arranqueDelPmc(HOY));
    expect(serie.at(-1)!.date).toBe(HOY);
    expect(serie).toHaveLength(PMC_ARRANQUE_DIAS + 1);
    expect(serie.reduce((s, p) => s + p.tss, 0)).toBe(130);
  });

  it("la global es la suma de las tres; cada disciplina, la suya", () => {
    const g = pmcDesdeElArranque(carga, HOY);
    const bici = pmcDesdeElArranque(carga, HOY, 2);
    expect(g.find((p) => p.date === "2026-05-01")!.tss).toBe(80);
    expect(bici.find((p) => p.date === "2026-06-01")!.tss).toBe(0);
  });

  it("ctlDeHoyDeLaSerie: último punto y días con carga", () => {
    const hoy = ctlDeHoyDeLaSerie(pmcDesdeElArranque(carga, HOY));
    expect(hoy!.fecha).toBe(HOY);
    expect(hoy!.diasConCarga).toBe(2);
    expect(hoy!.ctl).toBeGreaterThan(0);
  });
});

describe("sTSS — la natación con IF³ (decisión del 20-oct-2026, la de TrainingPeaks)", () => {
  const UMBRALES = { ftpWatts: 250, thresholdHr: 170, maxHr: 190, thresholdPaceSPerKm: 240, cssSwimSPer100m: 90 };
  const nado = { sportType: "Swim", movingTimeS: 3600, distanceM: 3200, averageHeartrate: 140, weightedAverageWatts: null, averageWatts: null };

  it("el exponente vive en UN sitio: 3 en natación, 2 en lo demás", () => {
    expect(exponenteDelIf("natacion")).toBe(3);
    expect(exponenteDelIf("ciclismo")).toBe(2);
    expect(exponenteDelIf("carrera")).toBe(2);
    expect(exponenteDelIf(null)).toBe(2);
    // 1 h a IF 0,8: 51,2 nadando, 64 corriendo.
    expect(tssDeIntensidad(3600, 0.8, "natacion")).toBeCloseTo(51.2, 6);
    expect(tssDeIntensidad(3600, 0.8, "carrera")).toBeCloseTo(64, 6);
  });

  it("una hora de nado a 1:52,5/100 m con CSS 1:30 (IF 0,8) son 51,2 sTSS, no 64", () => {
    const r = computeTSS(nado, UMBRALES);
    expect(r).toEqual({ tss: 51.2, ifFactor: 0.8, basis: "pace", fuente: "agregados" });
  });

  it("al CSS (IF 1) da lo mismo que antes: 100 por hora", () => {
    expect(computeTSS({ ...nado, distanceM: 4000 }, UMBRALES).tss).toBe(100);
  });

  it("sin CSS, el nado va por pulso con IF² (el IF de pulso no es de velocidad)", () => {
    const r = computeTSS(nado, { ...UMBRALES, cssSwimSPer100m: null });
    expect(r.basis).toBe("hr");
    expect(r.tss).toBeCloseTo(Math.round((140 / 170) ** 2 * 1000) / 10, 6);
  });

  it("el TSS planeado de una sesión de nado también va con IF³; la carrera, con IF²", () => {
    // 1 h a Z2 con el IF del centro de la Z2 de cada deporte (21-oct-2026: IF = centro de la banda de la zona (ifDeLaZona, lib/zones.ts)):
    // natación 0,835³ → 58,2; carrera 0,88² → 77,4. (Antes 0,70: 34,3 y 49.)
    const estructura = { steps: [{ type: "interval", duration_s: 3600, target: { zone: "Z2" } }] };
    expect(estimatePlannedTss(estructura as never, "natacion", UMBRALES)).toBe(58.2);
    expect(estimatePlannedTss(estructura as never, "carrera", UMBRALES)).toBe(77.4);
  });
});
