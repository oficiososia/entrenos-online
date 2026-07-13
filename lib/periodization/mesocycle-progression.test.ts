import { describe, it, expect } from "vitest";
import {
  mesocycleWeekPlan,
  loadingPatternForPhase,
  resolveWeekPlansByMicrocycle,
} from "./mesocycle-progression";
import type { PlanPhase } from "./discipline-volume";

/** Media de los hoursFactor de las semanas de trabajo (no-deload/REC). */
function workingMean(plan: { type: string; hoursFactor: number }[]): number {
  const working = plan.filter((w) => w.type !== "REC" && w.type !== "RECU");
  if (working.length === 0) return 0;
  return working.reduce((a, w) => a + w.hoursFactor, 0) / working.length;
}

describe("loadingPatternForPhase", () => {
  it("mapea cada fase de carga a su patrón", () => {
    expect(loadingPatternForPhase("base")).toBe("4+1");
    expect(loadingPatternForPhase("build")).toBe("3+1");
    expect(loadingPatternForPhase("peak")).toBe("2+1");
    expect(loadingPatternForPhase("maintenance")).toBe("3+1");
  });
});

describe("mesocycleWeekPlan", () => {
  it("devuelve [] para 0 semanas", () => {
    expect(mesocycleWeekPlan(0, "base")).toEqual([]);
  });

  it("NO es plano: las semanas de carga del bloque difieren entre sí", () => {
    const plan = mesocycleWeekPlan(4, "build"); // 3+1 → [CARGA, CARGA, IMPACTO, REC]
    const factors = plan.map((w) => w.hoursFactor);
    const distinct = new Set(factors);
    // Antes: todas 1.0 (plano). Ahora deben existir varios valores distintos.
    expect(distinct.size).toBeGreaterThan(1);
    // La primera CARGA debe ser MENOR que el IMPACTO (progresión ascendente).
    expect(plan[0]!.hoursFactor).toBeLessThan(plan[2]!.hoursFactor);
  });

  it("re-ancla: la media de las semanas de trabajo es 1.0 (preserva el presupuesto)", () => {
    for (const [weeks, phase] of [
      [4, "build"],
      [10, "base"],
      [3, "peak"],
      [8, "build"],
    ] as const) {
      const plan = mesocycleWeekPlan(weeks, phase);
      expect(workingMean(plan)).toBeCloseTo(1.0, 2);
    }
  });

  it("tipa el bloque coherentemente (IMPACTO como pico, REC como descarga)", () => {
    const plan = mesocycleWeekPlan(10, "base"); // 4+1
    expect(plan).toHaveLength(10);
    // Debe haber al menos un IMPACTO y una REC en un bloque largo.
    expect(plan.some((w) => w.type === "IMPACTO")).toBe(true);
    expect(plan.some((w) => w.type === "REC")).toBe(true);
    // La REC debe cargar menos que cualquier semana de trabajo.
    const rec = plan.find((w) => w.type === "REC")!;
    const anyWorking = plan.find((w) => w.type === "CARGA")!;
    expect(rec.hoursFactor).toBeLessThan(anyWorking.hoursFactor);
  });

  it("taper: desciende hacia la competición (cada semana <= anterior)", () => {
    const plan = mesocycleWeekPlan(3, "taper");
    expect(plan).toHaveLength(3);
    expect(plan[0]!.hoursFactor).toBeGreaterThan(plan[2]!.hoursFactor);
    for (let i = 1; i < plan.length; i++) {
      expect(plan[i]!.hoursFactor).toBeLessThanOrEqual(plan[i - 1]!.hoursFactor);
    }
  });

  it("un mesociclo de carga SIEMPRE cierra con descarga (REC) real (Opus P1)", () => {
    for (const [weeks, phase] of [
      [4, "base"],
      [3, "peak"],
      [4, "build"],
      [5, "base"],
    ] as const) {
      const plan = mesocycleWeekPlan(weeks, phase);
      const last = plan[plan.length - 1]!;
      expect(last.type).toBe("REC");
      // La REC descarga de verdad: su factor de horas es MENOR que el de
      // cualquier semana de trabajo (no como antes, que igualaba a IMPACTO).
      const workingMin = Math.min(
        ...plan.filter((w) => w.type !== "REC" && w.type !== "RECU").map((w) => w.hoursFactor),
      );
      expect(last.hoursFactor).toBeLessThan(workingMin);
    }
  });

  it("el IMPACTO carga por encima de la media del bloque", () => {
    const plan = mesocycleWeekPlan(4, "build");
    const impacto = plan.find((w) => w.type === "IMPACTO")!;
    expect(impacto.hoursFactor).toBeGreaterThan(1.0);
  });
});

describe("resolveWeekPlansByMicrocycle - sobrecarga progresiva entre mesos (macro)", () => {
  /** Construye mesos + micros (W semanas c/u) con week_start ordenables. */
  function build(defs: Array<{ id: string; phase: PlanPhase; weeks: number }>) {
    const mesoDefs = defs.map((d) => ({ id: d.id, phase: d.phase }));
    const micros: Array<{ id: string; mesocycle_id: string; week_start: string }> = [];
    let wk = 0;
    for (const d of defs) {
      for (let w = 0; w < d.weeks; w++) {
        micros.push({
          id: `${d.id}-${w}`,
          mesocycle_id: d.id,
          week_start: `w${String(wk++).padStart(3, "0")}`,
        });
      }
    }
    return { mesoDefs, micros };
  }
  const peakOf = (plans: Map<string, { hoursFactor: number }>, id: string, weeks: number) =>
    Math.max(...Array.from({ length: weeks }, (_, w) => plans.get(`${id}-${w}`)!.hoursFactor));

  it("3 mesos de la misma fase de carga suben de bloque en bloque (no clavados)", () => {
    const { mesoDefs, micros } = build([
      { id: "m1", phase: "build", weeks: 4 },
      { id: "m2", phase: "build", weeks: 4 },
      { id: "m3", phase: "build", weeks: 4 },
    ]);
    const plans = resolveWeekPlansByMicrocycle(mesoDefs, micros);
    expect(peakOf(plans, "m1", 4)).toBeLessThan(peakOf(plans, "m2", 4));
    expect(peakOf(plans, "m2", 4)).toBeLessThan(peakOf(plans, "m3", 4));
  });

  it("una fase de UN solo meso queda intacta (sprint/olímpico sin cambios)", () => {
    const { mesoDefs, micros } = build([{ id: "b", phase: "base", weeks: 4 }]);
    const plans = resolveWeekPlansByMicrocycle(mesoDefs, micros);
    const ref = mesocycleWeekPlan(4, "base");
    for (let w = 0; w < 4; w++) {
      expect(plans.get(`b-${w}`)!.hoursFactor).toBe(ref[w]!.hoursFactor);
    }
  });

  it("no toca las fases de no-carga (pico consecutivo NO se rampa)", () => {
    const { mesoDefs, micros } = build([
      { id: "p1", phase: "peak", weeks: 3 },
      { id: "p2", phase: "peak", weeks: 3 },
    ]);
    const plans = resolveWeekPlansByMicrocycle(mesoDefs, micros);
    const ref = mesocycleWeekPlan(3, "peak");
    for (let w = 0; w < 3; w++) {
      expect(plans.get(`p1-${w}`)!.hoursFactor).toBe(ref[w]!.hoursFactor);
      expect(plans.get(`p2-${w}`)!.hoursFactor).toBe(ref[w]!.hoursFactor);
    }
  });

  it("el meso de carga ANTES de un taper cierra en IMPACTO, no en REC (P1 it02)", () => {
    const { mesoDefs, micros } = build([
      { id: "base", phase: "base", weeks: 4 },
      { id: "peak", phase: "peak", weeks: 4 },
      { id: "taper", phase: "taper", weeks: 2 },
    ]);
    const plans = resolveWeekPlansByMicrocycle(mesoDefs, micros);
    // Última semana del pico = IMPACTO (no REC): sin descarga redundante.
    expect(plans.get("peak-3")!.type).toBe("IMPACTO");
    for (let w = 0; w < 4; w++) expect(plans.get(`peak-${w}`)!.type).not.toBe("REC");
    // Rampa ascendente hasta el pico: la última semana es la de más carga.
    expect(plans.get("peak-3")!.hoursFactor).toBeGreaterThan(plans.get("peak-0")!.hoursFactor);
    // El taper que sigue desciende hacia la competición.
    expect(plans.get("taper-0")!.hoursFactor).toBeGreaterThan(plans.get("taper-1")!.hoursFactor);
    // El meso base (NO adyacente al taper) conserva su REC de cierre.
    expect(plans.get("base-3")!.type).toBe("REC");
  });
});

describe("mesocycleWeekPlan - endsInImpact (fusión con el taper)", () => {
  it("con endsInImpact: sin REC, media de trabajo 1.0, IMPACTO al final", () => {
    for (const n of [2, 3, 4, 5]) {
      const plan = mesocycleWeekPlan(n, "peak", { endsInImpact: true });
      expect(plan).toHaveLength(n);
      expect(plan.every((w) => w.type !== "REC")).toBe(true);
      expect(plan[n - 1]!.type).toBe("IMPACTO");
      const mean = plan.reduce((a, w) => a + w.hoursFactor, 0) / n;
      expect(mean).toBeCloseTo(1.0, 2);
      // Ascendente: última ≥ primera.
      expect(plan[n - 1]!.hoursFactor).toBeGreaterThan(plan[0]!.hoursFactor);
    }
  });

  it("sin endsInImpact conserva la REC de cierre (comportamiento por defecto)", () => {
    const plan = mesocycleWeekPlan(4, "peak");
    expect(plan[plan.length - 1]!.type).toBe("REC");
  });
});
