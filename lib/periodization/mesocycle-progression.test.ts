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

describe("mesocycleWeekPlan - B8: tipo y horas sincronizados en bloques largos (H3 diff-baterias)", () => {
  it("base de 6 (im-justo): ninguna IMPACTO queda por debajo de la REC de cierre", () => {
    // Caso MEDIDO (docs/specs/nucleo-rediseno/diff-baterias.md, H3 / escenario 2
    // «IM ventana justa»): base(6) → C C C I I REC con la 2ª IMPACTO en 5,5 h,
    // POR DEBAJO de la REC de cierre (6,1 h). Con 11 h × 0.85 de fase = 9,35
    // h/sem: 9,35 × 0.588 = 5,5 y 9,35 × 0.647 = 6,05. La penúltima heredaba el
    // multiplicador (0.5) y el is_deload de la REC interna del tileado 4+1:
    // una semana de SOBRECARGA con horas de descarga es un sinsentido.
    const plan = mesocycleWeekPlan(6, "base");
    // La forma del bloque no cambia: el arreglo sincroniza HORAS, no tipos.
    expect(plan.map((w) => w.type)).toEqual([
      "CARGA",
      "CARGA",
      "CARGA",
      "IMPACTO",
      "IMPACTO",
      "REC",
    ]);
    const rec = plan[5]!;
    for (const impacto of plan.filter((w) => w.type === "IMPACTO")) {
      expect(impacto.hoursFactor).toBeGreaterThan(rec.hoursFactor);
    }
    // Cejuela: la penúltima es la de mayor carga del bloque.
    const maxFactor = Math.max(...plan.map((w) => w.hoursFactor));
    expect(plan[4]!.hoursFactor).toBe(maxFactor);
    // B5 se conserva: media de las semanas de trabajo = 1.0 (presupuesto).
    expect(workingMean(plan)).toBeCloseTo(1.0, 2);
  });

  it("en todos los tamaños reales de la v2 (1-12) × fases de carga: IMPACTO nunca por debajo de una REC y escalera C→I no-decreciente", () => {
    // Tamaños que la v2 genera de verdad (diff-baterias: bloques de 1 a 10) más
    // margen a 12 — cubre los otros n≡1 (mod ciclo) con el mismo defecto
    // latente: build/maintenance(9), peak(7 y 10), base(11).
    const phases = ["base", "build", "peak", "maintenance"] as const;
    for (const phase of phases) {
      for (let n = 1; n <= 12; n++) {
        for (const endsInImpact of [false, true]) {
          const plan = mesocycleWeekPlan(n, phase, { endsInImpact });
          const label = `${phase} n=${n} endsInImpact=${endsInImpact}`;
          const recMax = Math.max(
            ...plan.filter((w) => w.type === "REC").map((w) => w.hoursFactor),
            0,
          );
          // (1) Una semana de sobrecarga nunca por debajo de una descarga del
          // mismo bloque (invariante B8 en términos de entrenador).
          for (const w of plan) {
            if (w.type === "IMPACTO") {
              expect(w.hoursFactor, label).toBeGreaterThan(recMax);
            }
          }
          // (2) Escalera de carga no-decreciente: dentro de cada tramo de
          // semanas de trabajo consecutivas (entre RECs), las horas no bajan.
          for (let i = 1; i < plan.length; i++) {
            const prev = plan[i - 1]!;
            const cur = plan[i]!;
            if (prev.type !== "REC" && cur.type !== "REC") {
              expect(cur.hoursFactor, `${label} semana ${i + 1}`).toBeGreaterThanOrEqual(
                prev.hoursFactor,
              );
            }
          }
        }
      }
    }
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

describe("mesocycleWeekPlan - ciclo de recuperación del atleta (cicloSemanasDeCarga)", () => {
  const tipos = (plan: { type: string }[]) => plan.map((w) => w.type);

  it("con ciclo null/undefined ⇒ IDÉNTICO al comportamiento de hoy, bit a bit", () => {
    // La regla innegociable nº1 del cableado: un atleta sin el campo no nota
    // NADA. Se compara el plan sin opts contra el plan con ciclo explícito a
    // null en toda la matriz real (fases × tamaños × endsInImpact).
    const phases = ["base", "build", "peak", "maintenance", "taper", "transition"] as const;
    for (const phase of phases) {
      for (let n = 0; n <= 12; n++) {
        for (const endsInImpact of [false, true]) {
          const sinCiclo = mesocycleWeekPlan(n, phase, { endsInImpact });
          const conNull = mesocycleWeekPlan(n, phase, { endsInImpact, cicloSemanasDeCarga: null });
          expect(conNull, `${phase} n=${n} endsInImpact=${endsInImpact}`).toEqual(sinCiclo);
        }
      }
    }
  });

  it("3+1 respetado en un bloque de 8: dos ciclos exactos C,C,I,REC ×2", () => {
    // Hoy un base de 8 tilea 4+1 (la fase manda); con el atleta a 3, mandan sus
    // 3 semanas de carga — venga la fase que venga.
    for (const phase of ["base", "build", "peak", "maintenance"] as const) {
      const plan = mesocycleWeekPlan(8, phase, { cicloSemanasDeCarga: 3 });
      expect(tipos(plan), phase).toEqual([
        "CARGA", "CARGA", "IMPACTO", "REC",
        "CARGA", "CARGA", "IMPACTO", "REC",
      ]);
    }
  });

  it("resto ≥2 → ciclo corto de CIERRE (las primeras descargas caen a la cadencia pedida)", () => {
    // 7 semanas con 3+1: [4][3] → 3+1 y luego 2+1. El ciclo que cede es el último.
    const plan = mesocycleWeekPlan(7, "base", { cicloSemanasDeCarga: 3 });
    expect(tipos(plan)).toEqual([
      "CARGA", "CARGA", "IMPACTO", "REC",
      "CARGA", "IMPACTO", "REC",
    ]);
  });

  it("resto de 1 → la última racha se ESTIRA una semana (nunca una REC suelta)", () => {
    // 9 semanas con 3+1: [4][5] → 3+1 y luego 4+1. Máximo N+1 cargas seguidas.
    const plan = mesocycleWeekPlan(9, "build", { cicloSemanasDeCarga: 3 });
    expect(tipos(plan)).toEqual([
      "CARGA", "CARGA", "IMPACTO", "REC",
      "CARGA", "CARGA", "CARGA", "IMPACTO", "REC",
    ]);
  });

  it("bloque ≤ N+1 → un único ciclo comprimido (la rampa de pico único de siempre)", () => {
    // 3 semanas con ciclo 3 (cabría 3+1 pero el bloque solo tiene 3): 2 cargas + REC.
    expect(tipos(mesocycleWeekPlan(3, "base", { cicloSemanasDeCarga: 3 }))).toEqual([
      "CARGA", "IMPACTO", "REC",
    ]);
    // Y con n = N+1 el ciclo sale EXACTO.
    expect(tipos(mesocycleWeekPlan(4, "base", { cicloSemanasDeCarga: 3 }))).toEqual([
      "CARGA", "CARGA", "IMPACTO", "REC",
    ]);
  });

  it("ciclos largos (N>4, fuera del vocabulario 4+1) también funcionan", () => {
    // N=6 → ciclo de 7. Bloque de 10: [7][3] → 6 cargas+REC y un 2+1 de cierre.
    const plan = mesocycleWeekPlan(10, "base", { cicloSemanasDeCarga: 6 });
    expect(tipos(plan)).toEqual([
      "CARGA", "CARGA", "CARGA", "CARGA", "CARGA", "IMPACTO", "REC",
      "CARGA", "IMPACTO", "REC",
    ]);
    // Nunca más de N cargas seguidas (aquí no hay resto que estirar).
    let racha = 0;
    let maxRacha = 0;
    for (const w of plan) {
      racha = w.type === "REC" ? 0 : racha + 1;
      maxRacha = Math.max(maxRacha, racha);
    }
    expect(maxRacha).toBe(6);
  });

  it("el ciclo con dosis mínima (1+1) también: IMPACTO,REC alternados", () => {
    expect(tipos(mesocycleWeekPlan(6, "base", { cicloSemanasDeCarga: 1 }))).toEqual([
      "IMPACTO", "REC", "IMPACTO", "REC", "IMPACTO", "REC",
    ]);
  });

  it("endsInImpact: conserva las REC INTERNAS del ciclo y cierra en IMPACTO", () => {
    const plan = mesocycleWeekPlan(8, "peak", { cicloSemanasDeCarga: 3, endsInImpact: true });
    expect(tipos(plan)).toEqual([
      "CARGA", "CARGA", "IMPACTO", "REC",
      "CARGA", "CARGA", "IMPACTO", "IMPACTO",
    ]);
    // El último estímulo es el más fuerte del tramo final.
    expect(plan[7]!.hoursFactor).toBeGreaterThanOrEqual(plan[6]!.hoursFactor);
  });

  it("conserva las invariantes del bloque: media de trabajo 1.0, IMPACTO > toda REC, escalera no-decreciente", () => {
    for (const ciclo of [1, 2, 3, 4, 6, 8]) {
      for (let n = 1; n <= 14; n++) {
        const plan = mesocycleWeekPlan(n, "base", { cicloSemanasDeCarga: ciclo });
        const label = `ciclo=${ciclo} n=${n}`;
        expect(plan).toHaveLength(n);
        expect(workingMean(plan), label).toBeCloseTo(1.0, 2);
        const recMax = Math.max(...plan.filter((w) => w.type === "REC").map((w) => w.hoursFactor), 0);
        for (const w of plan) {
          if (w.type === "IMPACTO") expect(w.hoursFactor, label).toBeGreaterThan(recMax);
        }
        for (let i = 1; i < plan.length; i++) {
          const prev = plan[i - 1]!;
          const cur = plan[i]!;
          if (prev.type !== "REC" && cur.type !== "REC") {
            expect(cur.hoursFactor, `${label} semana ${i + 1}`).toBeGreaterThanOrEqual(prev.hoursFactor);
          }
        }
        // Y el cierre en REC (sin endsInImpact) se mantiene siempre que el
        // bloque tenga sitio para descargar (n >= 2).
        if (n >= 2) expect(plan[n - 1]!.type, label).toBe("REC");
      }
    }
  });

  it("taper y transición IGNORAN el ciclo (no llevan patrón de carga)", () => {
    expect(mesocycleWeekPlan(3, "taper", { cicloSemanasDeCarga: 2 })).toEqual(
      mesocycleWeekPlan(3, "taper"),
    );
    expect(mesocycleWeekPlan(3, "transition", { cicloSemanasDeCarga: 2 })).toEqual(
      mesocycleWeekPlan(3, "transition"),
    );
  });

  it("un ciclo fuera de rango (basura) cae a la doctrina por fase", () => {
    for (const basura of [0, -3, 2.5, 9]) {
      expect(mesocycleWeekPlan(8, "base", { cicloSemanasDeCarga: basura })).toEqual(
        mesocycleWeekPlan(8, "base"),
      );
    }
  });
});

describe("resolveWeekPlansByMicrocycle - propaga el ciclo del atleta", () => {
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

  it("con ciclo: cada meso ondula al ciclo del ATLETA, no al de su fase", () => {
    const { mesoDefs, micros } = build([{ id: "m1", phase: "base", weeks: 8 }]);
    const plans = resolveWeekPlansByMicrocycle(mesoDefs, micros, { cicloSemanasDeCarga: 3 });
    const ref = mesocycleWeekPlan(8, "base", { cicloSemanasDeCarga: 3 });
    for (let w = 0; w < 8; w++) {
      expect(plans.get(`m1-${w}`)!.type).toBe(ref[w]!.type);
      expect(plans.get(`m1-${w}`)!.hoursFactor).toBe(ref[w]!.hoursFactor);
    }
  });

  it("sin opts (o ciclo null) ⇒ idéntico al de siempre", () => {
    const { mesoDefs, micros } = build([
      { id: "b", phase: "base", weeks: 4 },
      { id: "e", phase: "build", weeks: 4 },
      { id: "t", phase: "taper", weeks: 2 },
    ]);
    const sinOpts = resolveWeekPlansByMicrocycle(mesoDefs, micros);
    const conNull = resolveWeekPlansByMicrocycle(mesoDefs, micros, { cicloSemanasDeCarga: null });
    for (const [id, plan] of sinOpts) {
      expect(conNull.get(id)).toEqual(plan);
    }
  });

  it("la adyacencia al taper (endsInImpact) sigue funcionando CON ciclo", () => {
    const { mesoDefs, micros } = build([
      { id: "pico", phase: "peak", weeks: 4 },
      { id: "taper", phase: "taper", weeks: 2 },
    ]);
    const plans = resolveWeekPlansByMicrocycle(mesoDefs, micros, { cicloSemanasDeCarga: 3 });
    // 4 semanas con ciclo 3 y endsInImpact: rampa de pico único sin REC.
    expect(plans.get("pico-3")!.type).toBe("IMPACTO");
    for (let w = 0; w < 4; w++) expect(plans.get(`pico-${w}`)!.type).not.toBe("REC");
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

/**
 * LA DESCARGA (17-oct-2026, «la descarga quita demasiadas horas»): en TODAS las
 * ramas, la REC vale `factorDeDescarga(cargas del ciclo que cierra, ajuste)` ×
 * la media de las semanas de carga de ese ciclo, después del re-anclaje
 * (factor-de-descarga.ts). Antes: 0,55 en el pico único y 0,588 en los ciclos
 * N+1 y el tileado, igual para un 2+1 que para un 4+1.
 */
describe("mesocycleWeekPlan - profundidad de la descarga (factor-de-descarga.ts)", () => {
  const recs = (plan: { type: string; hoursFactor: number }[]) => plan.filter((w) => w.type === "REC").map((w) => w.hoursFactor);
  /** Para cada REC, su factor dividido por la media de las cargas de su ciclo (a 2 decimales). */
  function relativas(plan: { type: string; hoursFactor: number }[]): number[] {
    const out: number[] = [];
    let cargas: number[] = [];
    for (const w of plan) {
      if (w.type === "REC") {
        out.push(Math.round((w.hoursFactor / (cargas.reduce((a, b) => a + b, 0) / cargas.length)) * 100) / 100);
        cargas = [];
      } else cargas.push(w.hoursFactor);
    }
    return out;
  }

  it("el ejemplo del entrenador: 3+1 de 4 semanas con 12,8 h de media → 12,3 · 12,8 · 13,3 · 9,0 (su +4 % por semana, 26-oct; del 22-oct 12,4 · 12,8 · 13,2; antes 10,5 · 12,8 · 15,1)", () => {
    const plan = mesocycleWeekPlan(4, "build");
    expect(plan.map((w) => w.type)).toEqual(["CARGA", "CARGA", "IMPACTO", "REC"]);
    expect(plan.map((w) => Math.round(12.8 * w.hoursFactor * 10) / 10)).toEqual([12.3, 12.8, 13.3, 9.0]);
  });

  it("pico único: 1+1 → 0,80 · 2+1 → 0,75 · 3+1 → 0,70 · 4+1 → 0,65 de la media de carga", () => {
    expect(recs(mesocycleWeekPlan(2, "build"))).toEqual([0.8]);
    expect(recs(mesocycleWeekPlan(3, "build"))).toEqual([0.75]);
    expect(recs(mesocycleWeekPlan(4, "build"))).toEqual([0.7]);
    expect(recs(mesocycleWeekPlan(5, "build"))).toEqual([0.65]);
  });

  it("ciclo N+1 del atleta: cada REC, factorDeDescarga(N) × la media de SU ciclo (estirado a 4+1 → 0,65)", () => {
    // 3+1 en un bloque de 8: dos ciclos de 3 cargas.
    expect(relativas(mesocycleWeekPlan(8, "base", { cicloSemanasDeCarga: 3 }))).toEqual([0.7, 0.7]);
    // 3+1 en un bloque de 9: el último ciclo se estira a 4 cargas.
    expect(relativas(mesocycleWeekPlan(9, "build", { cicloSemanasDeCarga: 3 }))).toEqual([0.7, 0.65]);
    // 2+1 en un bloque de 6.
    expect(relativas(mesocycleWeekPlan(6, "base", { cicloSemanasDeCarga: 2 }))).toEqual([0.75, 0.75]);
  });

  it("tileado de peak-weeks (sin ciclo, ≥6 semanas) y REC forzada de cierre: la misma regla", () => {
    // base de 10 con 4+1: dos ciclos de 4 cargas → 0,65.
    expect(relativas(mesocycleWeekPlan(10, "base"))).toEqual([0.65, 0.65]);
    // base de 6: C C C I I REC (REC forzada) → un ciclo de 5 cargas → 0,65.
    expect(relativas(mesocycleWeekPlan(6, "base"))).toEqual([0.65]);
    // build de 8 con 3+1 → 0,70.
    expect(relativas(mesocycleWeekPlan(8, "build"))).toEqual([0.7, 0.7]);
  });

  it("no cambia el nº de semanas, los tipos ni las semanas de carga: solo la REC", () => {
    for (const phase of ["base", "build", "peak", "maintenance"] as const) {
      for (let n = 1; n <= 12; n++) {
        for (const ciclo of [null, 2, 3, 4]) {
          const def = mesocycleWeekPlan(n, phase, { cicloSemanasDeCarga: ciclo });
          const aj = mesocycleWeekPlan(n, phase, { cicloSemanasDeCarga: ciclo, factorDescarga: 0.9 });
          expect(aj.map((w) => w.type)).toEqual(def.map((w) => w.type));
          def.forEach((w, i) => {
            if (w.type !== "REC") expect(aj[i]!.hoursFactor).toBe(w.hoursFactor);
          });
          expect(workingMean(def)).toBeCloseTo(1.0, 2);
        }
      }
    }
  });

  it("el ajuste del entrenador manda en todas las ramas, acotado a 0,60-0,95", () => {
    expect(recs(mesocycleWeekPlan(4, "build", { factorDescarga: 0.8 }))).toEqual([0.8]);
    expect(relativas(mesocycleWeekPlan(9, "build", { cicloSemanasDeCarga: 3, factorDescarga: 0.8 }))).toEqual([0.8, 0.8]);
    expect(relativas(mesocycleWeekPlan(10, "base", { factorDescarga: 0.8 }))).toEqual([0.8, 0.8]);
    expect(recs(mesocycleWeekPlan(4, "build", { factorDescarga: 0.3 }))).toEqual([0.6]);
    expect(recs(mesocycleWeekPlan(4, "build", { factorDescarga: 1.2 }))).toEqual([0.95]);
    // null / no válido = la tabla.
    expect(recs(mesocycleWeekPlan(4, "build", { factorDescarga: null }))).toEqual([0.7]);
    expect(recs(mesocycleWeekPlan(4, "build", { factorDescarga: Number.NaN }))).toEqual([0.7]);
  });

  it("sin descarga y taper/transición no se tocan", () => {
    expect(mesocycleWeekPlan(4, "build", { sinDescarga: true, factorDescarga: 0.6 })).toEqual(mesocycleWeekPlan(4, "build", { sinDescarga: true }));
    expect(mesocycleWeekPlan(3, "taper", { factorDescarga: 0.6 })).toEqual(mesocycleWeekPlan(3, "taper"));
    expect(mesocycleWeekPlan(3, "transition", { factorDescarga: 0.6 })).toEqual(mesocycleWeekPlan(3, "transition"));
  });

  it("resolveWeekPlansByMicrocycle pasa el ajuste de CADA bloque", () => {
    const mesos = [
      { id: "A", phase: "build" as PlanPhase, factorDescarga: 0.8 },
      { id: "B", phase: "build" as PlanPhase },
    ];
    const micros = [
      ...["2026-01-05", "2026-01-12", "2026-01-19", "2026-01-26"].map((w, i) => ({ id: `a${i}`, mesocycle_id: "A", week_start: w })),
      ...["2026-02-02", "2026-02-09", "2026-02-16", "2026-02-23"].map((w, i) => ({ id: `b${i}`, mesocycle_id: "B", week_start: w })),
    ];
    const plans = resolveWeekPlansByMicrocycle(mesos, micros);
    // Dos «build» seguidos: sobrecarga entre mesos 0,95 / 1,05 encima.
    expect(plans.get("a3")).toEqual({ type: "REC", hoursFactor: Math.round(0.8 * 0.95 * 1000) / 1000, factorLarga: Math.round(0.8 * 0.95 * 1000) / 1000 });
    expect(plans.get("b3")).toEqual({ type: "REC", hoursFactor: Math.round(0.7 * 1.05 * 1000) / 1000, factorLarga: Math.round(0.7 * 1.05 * 1000) / 1000 });
  });
});

describe("mesocycleWeekPlan - la rampa de las cargas (rampa-del-ciclo.ts, por semana desde el 26-oct-2026)", () => {
  /** Subida media POR SEMANA de carga de cada racha de cargas, en % (la rampa es lineal). */
  function subidas(plan: { type: string; hoursFactor: number }[]): number[] {
    const out: number[] = [];
    let racha: number[] = [];
    const cerrar = () => {
      if (racha.length >= 2) out.push(Math.round(((racha[racha.length - 1]! / racha[0]! - 1) / (racha.length - 1)) * 100));
      racha = [];
    };
    for (const w of plan) {
      if (w.type === "REC") cerrar();
      else racha.push(w.hoursFactor);
    }
    cerrar();
    return out;
  }

  it("un 3+1 sube +4 % por semana de carga en TODAS las ramas (pico único, ciclo del atleta, tileado)", () => {
    expect(subidas(mesocycleWeekPlan(4, "build"))).toEqual([4]);
    expect(subidas(mesocycleWeekPlan(8, "base", { cicloSemanasDeCarga: 3 }))).toEqual([4, 4]);
    expect(subidas(mesocycleWeekPlan(8, "build"))).toEqual([4, 4]);
  });

  it("4+1 y 2+1: cada semana de carga sube lo mismo (el 4+1 llega más arriba)", () => {
    expect(subidas(mesocycleWeekPlan(5, "build"))).toEqual([4]);
    expect(subidas(mesocycleWeekPlan(3, "build"))).toEqual([4]);
    expect(subidas(mesocycleWeekPlan(10, "base"))).toEqual([4, 4]);
    const cuatro = mesocycleWeekPlan(5, "build").slice(0, 4).map((w) => w.hoursFactor);
    expect(Math.round((cuatro[3]! / cuatro[0]! - 1) * 100)).toBe(12);
  });

  it("la subida es un parámetro del plan: 0 deja las cargas planas y un ajuste cambia la pendiente", () => {
    const plano = mesocycleWeekPlan(4, "build", { subidaPorSemana: 0 });
    expect(plano.slice(0, 3).map((w) => w.hoursFactor)).toEqual([1, 1, 1]);
    // Los factores van redondeados a 3 decimales: 13 % ± 0,1.
    expect(subidas(mesocycleWeekPlan(4, "build", { subidaPorSemana: 0.13 }))[0]).toBeCloseTo(13, 0);
    expect(mesocycleWeekPlan(4, "build", { subidaPorSemana: null })).toEqual(mesocycleWeekPlan(4, "build"));
  });

  it("sin descarga y pegado a un afinamiento: la racha entera sube lo mismo por semana", () => {
    expect(subidas(mesocycleWeekPlan(5, "build", { sinDescarga: true }))).toEqual([4]);
    expect(subidas(mesocycleWeekPlan(4, "peak", { endsInImpact: true }))).toEqual([4]);
  });

  it("la descarga sigue siendo factorDeDescarga × la media de su ciclo, sin depender de la subida", () => {
    for (const subidaPorSemana of [0, 0.04, 0.15]) {
      const plan = mesocycleWeekPlan(4, "build", { subidaPorSemana });
      expect(plan[3]!.hoursFactor).toBe(0.7);
    }
  });

  it("resolveWeekPlansByMicrocycle pasa la subida del plan a todos sus bloques", () => {
    const mesos = [{ id: "m", phase: "build" as const }];
    const micros = ["2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09"].map((w, i) => ({ id: `w${i}`, mesocycle_id: "m", week_start: w }));
    const rapida = resolveWeekPlansByMicrocycle(mesos, micros, { subidaPorSemana: 0.13 });
    const f = (id: string) => rapida.get(id)!.hoursFactor;
    expect(Math.round((f("w1") / f("w0") - 1) * 100)).toBe(13);
    expect(resolveWeekPlansByMicrocycle(mesos, micros, { subidaPorSemana: null })).toEqual(resolveWeekPlansByMicrocycle(mesos, micros));
  });
});

describe("mesocycleWeekPlan - la larga lleva su propio paso (decisión 3, 22-oct-2026)", () => {
  it("un 3+1: la larga sube +7,5 % por semana de carga (0,925 · 1 · 1,075) y en la descarga baja como la semana", () => {
    const plan = mesocycleWeekPlan(4, "build");
    expect(plan.map((w) => w.factorLarga)).toEqual([0.925, 1, 1.075, plan[3]!.hoursFactor]);
  });

  it("la larga sube más que la semana (su paso es por semana; el de las horas, por ciclo)", () => {
    const plan = mesocycleWeekPlan(4, "build");
    expect(plan[2]!.factorLarga / plan[0]!.factorLarga).toBeGreaterThan(plan[2]!.hoursFactor / plan[0]!.hoursFactor);
  });

  it("afinamiento y transición: la larga es la semana", () => {
    for (const w of [...mesocycleWeekPlan(3, "taper"), ...mesocycleWeekPlan(2, "transition")]) {
      expect(w.factorLarga).toBe(w.hoursFactor);
    }
  });
});
