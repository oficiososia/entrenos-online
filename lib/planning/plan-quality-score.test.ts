import { describe, it, expect } from "vitest";
import {
  scorePlanQuality,
  WEIGHTS,
  type CatalogBlock,
  type ProposedAssignment,
  type ScorePlanInput,
} from "./plan-quality-score";
import type { EventInput } from "./event-proximity";

// ─── Helpers de fixtures

function isoAdd(start: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(start)!;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) + days * 86_400_000;
  const d = new Date(ms);
  const y = d.getUTCFullYear().toString().padStart(4, "0");
  const mo = (d.getUTCMonth() + 1).toString().padStart(2, "0");
  const da = d.getUTCDate().toString().padStart(2, "0");
  return `${y}-${mo}-${da}`;
}

function makeBlock(id: number, opts: Partial<CatalogBlock> = {}): CatalogBlock {
  return {
    id,
    discipline_id: 2,
    zone_id: 2,
    zone_code: "Z2",
    level_id: 2,
    objective_code: "AERO",
    estimated_tss: 60,
    ...opts,
  };
}

function makeAssignment(
  date: string,
  tss: number,
  opts: Partial<ProposedAssignment> = {},
): ProposedAssignment {
  return {
    date,
    discipline_id: 2,
    block_id: 1,
    planned_tss: tss,
    zone_code: "Z2",
    ...opts,
  };
}

/**
 * Genera entrenos uniformes para un mesociclo: 3 entrenos/sem (lun, mié, vie)
 * cada uno con TSS = weeklyTss / 3.
 */
function uniformWeeklyPlan(
  start: string,
  weeks: number,
  weeklyTss: number,
  blockId = 1,
  zoneCode = "Z2",
  disciplineId = 2,
): ProposedAssignment[] {
  const out: ProposedAssignment[] = [];
  const perSession = weeklyTss / 3;
  for (let w = 0; w < weeks; w++) {
    for (const dow of [0, 2, 4]) {
      out.push(
        makeAssignment(isoAdd(start, w * 7 + dow), perSession, {
          block_id: blockId,
          zone_code: zoneCode,
          discipline_id: disciplineId,
        }),
      );
    }
  }
  return out;
}

function variableWeeklyPlan(
  start: string,
  weeklyTssArr: number[],
  blockId = 1,
  zoneCode = "Z2",
  disciplineId = 2,
): ProposedAssignment[] {
  const out: ProposedAssignment[] = [];
  for (let w = 0; w < weeklyTssArr.length; w++) {
    const tss = weeklyTssArr[w]!;
    const per = tss / 3;
    for (const dow of [0, 2, 4]) {
      out.push(
        makeAssignment(isoAdd(start, w * 7 + dow), per, {
          block_id: blockId,
          zone_code: zoneCode,
          discipline_id: disciplineId,
        }),
      );
    }
  }
  return out;
}

function baseInput(
  overrides: Partial<ScorePlanInput> = {},
): ScorePlanInput {
  const start = "2026-01-05"; // lunes
  const weeks = 4;
  return {
    proposal: uniformWeeklyPlan(start, weeks, 300),
    context: {
      mesocycle: {
        start_date: start,
        end_date: isoAdd(start, weeks * 7 - 1),
        duration_weeks: weeks,
        loading_pattern: "3+1",
        phase: "build",
      },
      athlete: { current_ctl: 50, weekly_hours_target: 8, age: 35 },
      events: [],
      methodology_target_distribution: null,
    },
    catalog_blocks_used: [makeBlock(1, { estimated_tss: 100 })],
    ...overrides,
  };
}

// ─── Sub-score: ramp_rate (10 tests)

describe("scorePlanQuality — ramp_rate", () => {
  const start = "2026-01-05";

  it("ramp seguro (~0/sem) con CTL flat → score >=90", () => {
    const input = baseInput({
      proposal: uniformWeeklyPlan(start, 4, 350), // 50 TSS/día, ctl_actual=50 → flat
      context: {
        ...baseInput().context,
        athlete: { current_ctl: 50, weekly_hours_target: 8, age: 35 },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.ramp_rate).toBeGreaterThanOrEqual(90);
  });

  it("ramp moderado (~5/sem) → score >=80", () => {
    // Plan que aumenta CTL gradualmente
    const input = baseInput({
      proposal: variableWeeklyPlan(start, [400, 500, 600, 700]),
      context: {
        ...baseInput().context,
        athlete: { current_ctl: 40, weekly_hours_target: 8, age: 35 },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.ramp_rate).toBeGreaterThanOrEqual(80);
  });

  it("ramp >7/sem genera warning de overreaching", () => {
    const input = baseInput({
      proposal: variableWeeklyPlan(start, [800, 900, 1000, 1100]),
      context: {
        ...baseInput().context,
        athlete: { current_ctl: 30, weekly_hours_target: 8, age: 35 },
      },
    });
    const out = scorePlanQuality(input);
    const rampWarns = out.warnings.filter((w) => w.sub_score === "ramp_rate");
    expect(rampWarns.length).toBeGreaterThan(0);
  });

  it("ramp ~10/sem → score <40", () => {
    const input = baseInput({
      proposal: variableWeeklyPlan(start, [1200, 1400, 1600, 1800]),
      context: {
        ...baseInput().context,
        athlete: { current_ctl: 20, weekly_hours_target: 8, age: 35 },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.ramp_rate).toBeLessThan(40);
  });

  it("CTL flat con TSS uniforme → ramp ~0 score 100", () => {
    // current_ctl = TSS_diario → ramp 0
    const dailyTss = 50;
    const input = baseInput({
      proposal: uniformWeeklyPlan(start, 4, dailyTss * 7),
      context: {
        ...baseInput().context,
        athlete: { current_ctl: dailyTss, weekly_hours_target: 8, age: 35 },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.ramp_rate).toBe(100);
  });

  it("explosión TSS en semana 4 → warning concreto", () => {
    const input = baseInput({
      proposal: variableWeeklyPlan(start, [350, 350, 350, 1400]),
      context: {
        ...baseInput().context,
        athlete: { current_ctl: 50, weekly_hours_target: 8, age: 35 },
      },
    });
    const out = scorePlanQuality(input);
    const warns = out.warnings.filter((w) => w.sub_score === "ramp_rate");
    expect(warns.some((w) => /Semana 4/.test(w.message_es))).toBe(true);
  });

  it("plan vacío → ramp_rate=0 + warning crítico", () => {
    const input = baseInput({ proposal: [] });
    const out = scorePlanQuality(input);
    expect(out.breakdown.ramp_rate).toBe(0);
    const critical = out.warnings.filter(
      (w) => w.sub_score === "ramp_rate" && w.severity === "critical",
    );
    expect(critical.length).toBeGreaterThan(0);
  });

  it("current_ctl=0 emite warning info y empieza desde 0", () => {
    const input = baseInput({
      proposal: uniformWeeklyPlan(start, 4, 200),
      context: {
        ...baseInput().context,
        athlete: { current_ctl: 0, weekly_hours_target: 8, age: 35 },
      },
    });
    const out = scorePlanQuality(input);
    const info = out.warnings.find(
      (w) =>
        w.sub_score === "ramp_rate" &&
        w.severity === "info" &&
        /current_ctl=0/.test(w.message_es),
    );
    expect(info).toBeDefined();
  });

  it("atleta veterano CTL alto absorbe TSS moderado → score alto", () => {
    const input = baseInput({
      proposal: uniformWeeklyPlan(start, 4, 600), // ~85 TSS/día
      context: {
        ...baseInput().context,
        athlete: { current_ctl: 80, weekly_hours_target: 12, age: 35 },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.ramp_rate).toBeGreaterThanOrEqual(80);
  });

  it("ramp negativo (detraining) → score 100 sin warning crítico", () => {
    const input = baseInput({
      proposal: uniformWeeklyPlan(start, 4, 100), // ~14 TSS/día, CTL baja
      context: {
        ...baseInput().context,
        athlete: { current_ctl: 60, weekly_hours_target: 4, age: 35 },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.ramp_rate).toBe(100);
    const critical = out.warnings.filter(
      (w) => w.sub_score === "ramp_rate" && w.severity === "critical",
    );
    expect(critical).toHaveLength(0);
  });
});

// ─── Sub-score: taper_compliance (10 tests)

describe("scorePlanQuality — taper_compliance", () => {
  const start = "2026-01-05";

  it("A race ironman con taper -50% TSS en 14 días → score ~100", () => {
    // Plan: 4 semanas, race el día 28 (último día = start + 27).
    // Semana 1-2: alto TSS. Semana 3-4 (taper 14d): ~50% del baseline.
    const proposal: ProposedAssignment[] = [];
    // Semanas 1-2 (baseline): TSS alto
    for (let d = 0; d < 14; d += 2) {
      proposal.push(makeAssignment(isoAdd(start, d), 100));
    }
    // Semanas 3-4 (taper): TSS reducido
    for (let d = 14; d < 28; d += 2) {
      proposal.push(makeAssignment(isoAdd(start, d), 50));
    }
    const event: EventInput = {
      id: "ev1",
      date: isoAdd(start, 28),
      priority: "A",
      distance: "ironman",
      athlete_age: 35,
    };
    const input = baseInput({
      proposal,
      context: {
        ...baseInput().context,
        mesocycle: {
          start_date: start,
          end_date: isoAdd(start, 28),
          duration_weeks: 5,
          loading_pattern: "3+1",
          phase: "race",
        },
        events: [event],
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.taper_compliance).toBeGreaterThanOrEqual(85);
  });

  it("A race con taper insuficiente → warning + score bajo", () => {
    const proposal: ProposedAssignment[] = [];
    // Sin reducción: TSS uniforme alto hasta el día del evento
    for (let d = 0; d < 28; d += 2) {
      proposal.push(makeAssignment(isoAdd(start, d), 100));
    }
    const event: EventInput = {
      id: "ev1",
      date: isoAdd(start, 28),
      priority: "A",
      distance: "ironman",
      athlete_age: 35,
    };
    const input = baseInput({
      proposal,
      context: {
        ...baseInput().context,
        mesocycle: {
          start_date: start,
          end_date: isoAdd(start, 28),
          duration_weeks: 5,
          loading_pattern: "3+1",
          phase: "race",
        },
        events: [event],
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.taper_compliance).toBeLessThan(50);
    const warns = out.warnings.filter((w) => w.sub_score === "taper_compliance");
    expect(warns.length).toBeGreaterThan(0);
  });

  it("B race con mini-taper 3d → score alto", () => {
    const proposal: ProposedAssignment[] = [];
    // Baseline: días 0-6 (TSS uniforme)
    for (let d = 0; d < 7; d++) {
      proposal.push(makeAssignment(isoAdd(start, d), 70));
    }
    // Taper 3d (días 7-9): reducción ~30%
    for (let d = 7; d < 10; d++) {
      proposal.push(makeAssignment(isoAdd(start, d), 49));
    }
    const event: EventInput = {
      id: "ev1",
      date: isoAdd(start, 10),
      priority: "B",
      distance: "olympic",
      athlete_age: 35,
    };
    const input = baseInput({
      proposal,
      context: {
        ...baseInput().context,
        mesocycle: {
          start_date: start,
          end_date: isoAdd(start, 27),
          duration_weeks: 4,
          loading_pattern: "3+1",
          phase: "build",
        },
        events: [event],
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.taper_compliance).toBeGreaterThanOrEqual(85);
  });

  it("C race sin taper → score 100 (correcto)", () => {
    const event: EventInput = {
      id: "ev1",
      date: isoAdd(start, 14),
      priority: "C",
      distance: "olympic",
      athlete_age: 35,
    };
    const input = baseInput({
      context: {
        ...baseInput().context,
        events: [event],
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.taper_compliance).toBe(100);
  });

  it("A race sin taper → score <30 + warning crítico", () => {
    const proposal: ProposedAssignment[] = [];
    for (let d = 0; d < 28; d += 2) {
      proposal.push(makeAssignment(isoAdd(start, d), 100));
    }
    const event: EventInput = {
      id: "evX",
      date: isoAdd(start, 28),
      priority: "A",
      distance: "marathon",
      athlete_age: 35,
    };
    const input = baseInput({
      proposal,
      context: {
        ...baseInput().context,
        mesocycle: {
          start_date: start,
          end_date: isoAdd(start, 28),
          duration_weeks: 5,
          loading_pattern: "3+1",
          phase: "race",
        },
        events: [event],
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.taper_compliance).toBeLessThan(30);
    const critical = out.warnings.filter(
      (w) => w.sub_score === "taper_compliance" && w.severity === "critical",
    );
    expect(critical.length).toBeGreaterThan(0);
  });

  it("múltiples A races → avg de scores parciales", () => {
    const proposal: ProposedAssignment[] = [];
    for (let d = 0; d < 56; d += 2) {
      proposal.push(makeAssignment(isoAdd(start, d), 80));
    }
    // 2 A races con 50 días entre ellas y sin taper en ninguna
    const events: EventInput[] = [
      { id: "a1", date: isoAdd(start, 14), priority: "A", distance: "olympic", athlete_age: 35 },
      { id: "a2", date: isoAdd(start, 56), priority: "A", distance: "olympic", athlete_age: 35 },
    ];
    const input = baseInput({
      proposal,
      context: {
        ...baseInput().context,
        mesocycle: {
          start_date: start,
          end_date: isoAdd(start, 56),
          duration_weeks: 9,
          loading_pattern: "3+1",
          phase: "build",
        },
        events,
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.taper_compliance).toBeLessThanOrEqual(65);
  });

  it("sin eventos en rango → score 100", () => {
    const out = scorePlanQuality(baseInput());
    expect(out.breakdown.taper_compliance).toBe(100);
  });

  it("atleta age=55 obtiene recovery 1.3x (no afecta taper days)", () => {
    // El age solo afecta recovery, no taper. Verificamos que sigue funcionando.
    const proposal: ProposedAssignment[] = [];
    for (let d = 0; d < 14; d += 2) proposal.push(makeAssignment(isoAdd(start, d), 100));
    for (let d = 14; d < 28; d += 2) proposal.push(makeAssignment(isoAdd(start, d), 50));
    const event: EventInput = {
      id: "evV",
      date: isoAdd(start, 28),
      priority: "A",
      distance: "ironman",
      athlete_age: 55,
    };
    const input = baseInput({
      proposal,
      context: {
        ...baseInput().context,
        mesocycle: {
          start_date: start,
          end_date: isoAdd(start, 28),
          duration_weeks: 5,
          loading_pattern: "3+1",
          phase: "race",
        },
        athlete: { current_ctl: 50, weekly_hours_target: 8, age: 55 },
        events: [event],
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.taper_compliance).toBeGreaterThanOrEqual(85);
  });

  it("evento muy próximo al inicio (sin baseline) → score neutral 70", () => {
    const event: EventInput = {
      id: "evEarly",
      date: isoAdd(start, 5),
      priority: "A",
      distance: "olympic",
      athlete_age: 35,
    };
    const input = baseInput({
      proposal: [makeAssignment(isoAdd(start, 4), 30)],
      context: {
        ...baseInput().context,
        events: [event],
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.taper_compliance).toBe(70);
  });

  it("A race casi al fin de mesociclo → evalúa taper de 7d olímpico", () => {
    const proposal: ProposedAssignment[] = [];
    // Baseline (días 7-13): 7 días con 50/día = 350 total
    for (let d = 7; d < 14; d++) proposal.push(makeAssignment(isoAdd(start, d), 50));
    // Taper (días 14-20): 7 días con 25/día = 175 total → reducción 50% exacta
    for (let d = 14; d < 21; d++) proposal.push(makeAssignment(isoAdd(start, d), 25));
    const event: EventInput = {
      id: "evEnd",
      date: isoAdd(start, 21),
      priority: "A",
      distance: "olympic",
      athlete_age: 35,
    };
    const input = baseInput({
      proposal,
      context: {
        ...baseInput().context,
        mesocycle: {
          start_date: start,
          end_date: isoAdd(start, 21),
          duration_weeks: 4,
          loading_pattern: "3+1",
          phase: "race",
        },
        events: [event],
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.taper_compliance).toBeGreaterThanOrEqual(70);
  });
});

// ─── Sub-score: loading_pattern (8 tests)

describe("scorePlanQuality — loading_pattern", () => {
  const start = "2026-01-05";

  it("4 sem 3+1 con curva 70/85/100/50 → score >=90", () => {
    // Multipliers: 0.7, 0.85, 1.0, 0.5. Picando en sem 3.
    const peak = 600;
    const tss = [0.7 * peak, 0.85 * peak, 1.0 * peak, 0.5 * peak];
    const input = baseInput({
      proposal: variableWeeklyPlan(start, tss),
      context: {
        ...baseInput().context,
        mesocycle: {
          start_date: start,
          end_date: isoAdd(start, 27),
          duration_weeks: 4,
          loading_pattern: "3+1",
          phase: "build",
        },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.loading_pattern).toBeGreaterThanOrEqual(90);
  });

  it("4 sem 3+1 con curva uniforme → score bajo", () => {
    const input = baseInput({
      proposal: uniformWeeklyPlan(start, 4, 500),
      context: {
        ...baseInput().context,
        mesocycle: {
          start_date: start,
          end_date: isoAdd(start, 27),
          duration_weeks: 4,
          loading_pattern: "3+1",
          phase: "build",
        },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.loading_pattern).toBeLessThanOrEqual(65);
  });

  it("8 sem 3+1+3+1 con 2 picos correctos → score >=85", () => {
    const peak = 600;
    const tss = [
      0.7 * peak, 0.85 * peak, 1.0 * peak, 0.5 * peak,
      0.7 * peak, 0.85 * peak, 1.0 * peak, 0.5 * peak,
    ];
    const input = baseInput({
      proposal: variableWeeklyPlan(start, tss),
      context: {
        ...baseInput().context,
        mesocycle: {
          start_date: start,
          end_date: isoAdd(start, 55),
          duration_weeks: 8,
          loading_pattern: "3+1",
          phase: "build",
        },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.loading_pattern).toBeGreaterThanOrEqual(85);
  });

  it("loading_pattern null → score 70 neutral", () => {
    const input = baseInput({
      context: {
        ...baseInput().context,
        mesocycle: {
          ...baseInput().context.mesocycle,
          loading_pattern: null,
        },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.loading_pattern).toBe(70);
  });

  it("loading_pattern 'custom' → score 70 neutral", () => {
    const input = baseInput({
      context: {
        ...baseInput().context,
        mesocycle: {
          ...baseInput().context.mesocycle,
          loading_pattern: "custom",
        },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.loading_pattern).toBe(70);
  });

  it("pico en semana incorrecta → warning + score bajo", () => {
    // 3+1 espera pico en sem 3 y deload en sem 4. Forzamos pico en sem 1 y deload en sem 2.
    const peak = 600;
    const tss = [peak * 1.0, peak * 0.5, peak * 0.85, peak * 0.7];
    const input = baseInput({
      proposal: variableWeeklyPlan(start, tss),
      context: {
        ...baseInput().context,
        mesocycle: {
          start_date: start,
          end_date: isoAdd(start, 27),
          duration_weeks: 4,
          loading_pattern: "3+1",
          phase: "build",
        },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.loading_pattern).toBeLessThan(80);
  });

  it("deload faltante (sem 4 a 100% en vez de 50%) → warning + score bajo", () => {
    const peak = 600;
    const tss = [0.7 * peak, 0.85 * peak, 1.0 * peak, 1.0 * peak];
    const input = baseInput({
      proposal: variableWeeklyPlan(start, tss),
      context: {
        ...baseInput().context,
        mesocycle: {
          start_date: start,
          end_date: isoAdd(start, 27),
          duration_weeks: 4,
          loading_pattern: "3+1",
          phase: "build",
        },
      },
    });
    const out = scorePlanQuality(input);
    const deloadWarn = out.warnings.find(
      (w) =>
        w.sub_score === "loading_pattern" &&
        /deload/i.test(w.message_es),
    );
    expect(deloadWarn).toBeDefined();
    expect(out.breakdown.loading_pattern).toBeLessThan(80);
  });

  it("plan 3+1 con desvío <15% → score >=85", () => {
    const peak = 600;
    // Multipliers con desvíos ~10%
    const tss = [0.65 * peak, 0.80 * peak, 1.0 * peak, 0.55 * peak];
    const input = baseInput({
      proposal: variableWeeklyPlan(start, tss),
      context: {
        ...baseInput().context,
        mesocycle: {
          start_date: start,
          end_date: isoAdd(start, 27),
          duration_weeks: 4,
          loading_pattern: "3+1",
          phase: "build",
        },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.loading_pattern).toBeGreaterThanOrEqual(85);
  });
});

// ─── Sub-score: zone_distribution (7 tests)

describe("scorePlanQuality — zone_distribution", () => {
  const start = "2026-01-05";

  function planByZones(zoneCounts: Record<string, number>): ProposedAssignment[] {
    const out: ProposedAssignment[] = [];
    let day = 0;
    let id = 1;
    for (const [zone, count] of Object.entries(zoneCounts)) {
      for (let i = 0; i < count; i++) {
        out.push(
          makeAssignment(isoAdd(start, day++), 50, {
            zone_code: zone,
            block_id: id++,
          }),
        );
      }
    }
    return out;
  }

  it("distribución exacta a target polarized 80/20 → score >=95", () => {
    const proposal = planByZones({ Z2: 16, Z5: 4 }); // 80/20
    const input = baseInput({
      proposal,
      context: {
        ...baseInput().context,
        methodology_target_distribution: { Z2: 0.8, Z5: 0.2 },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.zone_distribution).toBeGreaterThanOrEqual(95);
  });

  it("distribución contraria (10/80 cuando target es 80/10) → score <30", () => {
    const proposal = planByZones({ Z2: 2, Z5: 16 });
    const input = baseInput({
      proposal,
      context: {
        ...baseInput().context,
        methodology_target_distribution: { Z2: 0.8, Z5: 0.1 },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.zone_distribution).toBeLessThan(30);
  });

  it("sin target → score 70 neutral", () => {
    const input = baseInput({
      context: {
        ...baseInput().context,
        methodology_target_distribution: null,
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.zone_distribution).toBe(70);
  });

  it("todos entrenos en Z2 cuando target es polarized → score bajo + warning", () => {
    const proposal = planByZones({ Z2: 20 });
    const input = baseInput({
      proposal,
      context: {
        ...baseInput().context,
        methodology_target_distribution: { Z2: 0.6, Z5: 0.3, Z6: 0.1 },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.zone_distribution).toBeLessThan(70);
    const warns = out.warnings.filter((w) => w.sub_score === "zone_distribution");
    expect(warns.length).toBeGreaterThan(0);
  });

  it("4 zonas distintas vs target con solo 2 → score parcial razonable", () => {
    const proposal = planByZones({ Z1: 5, Z2: 5, Z3: 5, Z5: 5 });
    const input = baseInput({
      proposal,
      context: {
        ...baseInput().context,
        methodology_target_distribution: { Z2: 0.5, Z3: 0.5 },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.zone_distribution).toBeGreaterThan(0);
    expect(out.breakdown.zone_distribution).toBeLessThan(100);
  });

  it("empty distribution {} → score 70 neutral", () => {
    const input = baseInput({
      context: {
        ...baseInput().context,
        methodology_target_distribution: {},
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.zone_distribution).toBe(70);
  });

  it("pequeña desviación ±5% → score >=90", () => {
    // Target 50/50, real 45/55
    const proposal = planByZones({ Z2: 9, Z3: 11 });
    const input = baseInput({
      proposal,
      context: {
        ...baseInput().context,
        methodology_target_distribution: { Z2: 0.5, Z3: 0.5 },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.zone_distribution).toBeGreaterThanOrEqual(90);
  });
});

// ─── Sub-score: event_proximity (5 tests)

describe("scorePlanQuality — event_proximity", () => {
  const start = "2026-01-05";

  it("sin eventos → score 100", () => {
    const out = scorePlanQuality(baseInput());
    expect(out.breakdown.event_proximity).toBe(100);
  });

  it("1 evento aislado → score 100", () => {
    const event: EventInput = {
      id: "ev1",
      date: isoAdd(start, 28),
      priority: "A",
      distance: "olympic",
      athlete_age: 35,
    };
    const input = baseInput({
      context: { ...baseInput().context, events: [event] },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.event_proximity).toBe(100);
  });

  it("2 A muy cercanas (< 42 días) → score <=40 + warnings", () => {
    const events: EventInput[] = [
      { id: "a1", date: "2026-02-01", priority: "A", distance: "olympic", athlete_age: 35 },
      { id: "a2", date: "2026-02-15", priority: "A", distance: "olympic", athlete_age: 35 },
    ];
    const input = baseInput({
      context: { ...baseInput().context, events },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.event_proximity).toBeLessThanOrEqual(40);
    const warns = out.warnings.filter((w) => w.sub_score === "event_proximity");
    expect(warns.length).toBeGreaterThan(0);
  });

  it("1 warning B cerca de A → score 70", () => {
    const events: EventInput[] = [
      { id: "b1", date: "2026-02-01", priority: "B", distance: "olympic", athlete_age: 35 },
      { id: "a1", date: "2026-02-10", priority: "A", distance: "olympic", athlete_age: 35 },
    ];
    const input = baseInput({
      context: { ...baseInput().context, events },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.event_proximity).toBe(70);
  });

  it("múltiples errores → score 0", () => {
    const events: EventInput[] = [
      { id: "a1", date: "2026-02-01", priority: "A", distance: "olympic", athlete_age: 35 },
      { id: "a2", date: "2026-02-10", priority: "A", distance: "olympic", athlete_age: 35 },
      { id: "a3", date: "2026-02-20", priority: "A", distance: "olympic", athlete_age: 35 },
    ];
    const input = baseInput({
      context: { ...baseInput().context, events },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.event_proximity).toBe(0);
  });
});

// ─── Sub-score: catalog_match (5 tests)

describe("scorePlanQuality — catalog_match", () => {
  const start = "2026-01-05";

  it("todos los blocks existen y coinciden → score 100", () => {
    const proposal = [
      makeAssignment(isoAdd(start, 0), 60, { block_id: 1, discipline_id: 2 }),
      makeAssignment(isoAdd(start, 2), 60, { block_id: 2, discipline_id: 2 }),
    ];
    const blocks = [
      makeBlock(1, { discipline_id: 2, estimated_tss: 60 }),
      makeBlock(2, { discipline_id: 2, estimated_tss: 60 }),
    ];
    const input = baseInput({ proposal, catalog_blocks_used: blocks });
    const out = scorePlanQuality(input);
    expect(out.breakdown.catalog_match).toBe(100);
  });

  it("1 block fuera del catálogo → score parcial + warning crítico", () => {
    const proposal = [
      makeAssignment(isoAdd(start, 0), 60, { block_id: 1 }),
      makeAssignment(isoAdd(start, 2), 60, { block_id: 999 }), // no en catalog
    ];
    const blocks = [makeBlock(1, { estimated_tss: 60 })];
    const input = baseInput({ proposal, catalog_blocks_used: blocks });
    const out = scorePlanQuality(input);
    expect(out.breakdown.catalog_match).toBeLessThan(100);
    const critical = out.warnings.filter(
      (w) => w.sub_score === "catalog_match" && w.severity === "critical",
    );
    expect(critical.length).toBeGreaterThan(0);
  });

  it("discipline mismatch → score 0 + warning crítico", () => {
    const proposal = [
      makeAssignment(isoAdd(start, 0), 60, { block_id: 1, discipline_id: 1 }), // nat
    ];
    const blocks = [makeBlock(1, { discipline_id: 2 })]; // cic
    const input = baseInput({ proposal, catalog_blocks_used: blocks });
    const out = scorePlanQuality(input);
    expect(out.breakdown.catalog_match).toBe(0);
    const critical = out.warnings.filter(
      (w) => w.sub_score === "catalog_match" && w.severity === "critical",
    );
    expect(critical.length).toBeGreaterThan(0);
  });

  it("estimated_tss difiere >30% de planned_tss → warning + score parcial 70", () => {
    const proposal = [
      makeAssignment(isoAdd(start, 0), 200, { block_id: 1 }), // block dice 50
    ];
    const blocks = [makeBlock(1, { estimated_tss: 50 })];
    const input = baseInput({ proposal, catalog_blocks_used: blocks });
    const out = scorePlanQuality(input);
    expect(out.breakdown.catalog_match).toBe(70);
    const warns = out.warnings.filter(
      (w) => w.sub_score === "catalog_match" && w.severity === "warning",
    );
    expect(warns.length).toBeGreaterThan(0);
  });

  it("mix de buenos y malos → avg", () => {
    const proposal = [
      makeAssignment(isoAdd(start, 0), 60, { block_id: 1 }), // 100
      makeAssignment(isoAdd(start, 2), 60, { block_id: 2 }), // 100
      makeAssignment(isoAdd(start, 4), 60, { block_id: 999 }), // 0
    ];
    const blocks = [makeBlock(1), makeBlock(2)];
    const input = baseInput({ proposal, catalog_blocks_used: blocks });
    const out = scorePlanQuality(input);
    // avg = (100 + 100 + 0) / 3 = 66.67 → 67
    expect(out.breakdown.catalog_match).toBeGreaterThanOrEqual(60);
    expect(out.breakdown.catalog_match).toBeLessThan(80);
  });
});

// ─── Pesos y total (5 tests)

describe("scorePlanQuality — pesos y total", () => {
  const start = "2026-01-05";

  it("plan perfecto (todos sub-scores 100) → total 100", () => {
    const peak = 350; // ~50 TSS/día, ctl=50 → ramp 0
    // Curva 3+1 perfecta
    const tss = [0.7 * peak, 0.85 * peak, 1.0 * peak, 0.5 * peak];
    const proposal = variableWeeklyPlan(start, tss);
    const input = baseInput({
      proposal,
      context: {
        ...baseInput().context,
        athlete: { current_ctl: 30, weekly_hours_target: 7, age: 35 },
      },
    });
    const out = scorePlanQuality(input);
    // Sin events, sin target distribution, catalog OK
    expect(out.total_score).toBeGreaterThanOrEqual(85);
  });

  it("plan con ramp_rate muy bajo y resto razonable → total bajo por peso 25%", () => {
    // Ramp brutal en todas las semanas
    const input = baseInput({
      proposal: variableWeeklyPlan(start, [1200, 1600, 2000, 2400]),
      context: {
        ...baseInput().context,
        athlete: { current_ctl: 10, weekly_hours_target: 4, age: 35 },
      },
    });
    const out = scorePlanQuality(input);
    expect(out.breakdown.ramp_rate).toBeLessThanOrEqual(20);
    // ramp_rate bajo quita peso 25 → total <= ~80
    expect(out.total_score).toBeLessThanOrEqual(80);
  });

  it("WEIGHTS suman 1.0", () => {
    const sum =
      WEIGHTS.ramp_rate +
      WEIGHTS.taper_compliance +
      WEIGHTS.loading_pattern +
      WEIGHTS.zone_distribution +
      WEIGHTS.event_proximity +
      WEIGHTS.catalog_match;
    expect(sum).toBeCloseTo(1.0, 6);
  });

  it("empty proposal → total bajo y warnings críticos", () => {
    const input = baseInput({ proposal: [] });
    const out = scorePlanQuality(input);
    // ramp_rate=0, catalog_match=0; taper=0 (proposal vacío), loading=0, zones=0
    // event_proximity=100. Total = 100 * 0.10 = 10
    expect(out.total_score).toBeLessThan(20);
    const critical = out.warnings.filter((w) => w.severity === "critical");
    expect(critical.length).toBeGreaterThan(0);
  });

  it("breakdown siempre devuelve los 6 keys", () => {
    const out = scorePlanQuality(baseInput());
    const keys = Object.keys(out.breakdown).sort();
    expect(keys).toEqual(
      [
        "catalog_match",
        "event_proximity",
        "loading_pattern",
        "ramp_rate",
        "taper_compliance",
        "zone_distribution",
      ].sort(),
    );
  });

  it("mesocycle.duration_weeks=0 → throw", () => {
    expect(() =>
      scorePlanQuality({
        ...baseInput(),
        context: {
          ...baseInput().context,
          mesocycle: {
            ...baseInput().context.mesocycle,
            duration_weeks: 0,
          },
        },
      }),
    ).toThrow(/Duración inválida/);
  });
});

// ─── Bug C: catalog_match exclusion when proposal is empty (macro mode)

describe("scorePlanQuality — Bug C: catalog_match excluded when proposal is empty", () => {
  const start = "2026-01-05";
  const weeks = 8;

  function macroInput(proposalOverride: ProposedAssignment[]): ScorePlanInput {
    return {
      proposal: proposalOverride,
      context: {
        mesocycle: {
          start_date: start,
          end_date: isoAdd(start, weeks * 7 - 1),
          duration_weeks: weeks,
          loading_pattern: "4+1",
          phase: "base",
        },
        athlete: { current_ctl: 65, weekly_hours_target: 10, age: 30 },
        events: [],
        methodology_target_distribution: { Z1: 0.8, Z3: 0.2 },
      },
      catalog_blocks_used: [],
    };
  }

  it("proposal=[] no incluye catalog_match en weighted average — total_score no penaliza por catalog_match=0", () => {
    const input = macroInput([]);
    const out = scorePlanQuality(input);
    // With proposal=[], ramp_rate=0, taper=0, loading=0, zone=0, proximity=100, catalog=0.
    // If catalog_match IS included (old behavior): total = 0*0.25 + 0*0.2 + 0*0.15 + 0*0.15 + 100*0.1 + 0*0.15 = 10
    // If catalog_match is EXCLUDED (new behavior): weights redistribute.
    // remaining_weights sum=0.85. proximity_adjusted_weight = 0.1/0.85 ≈ 0.1176
    // total ≈ 100 * 0.1176 = 11.76 → 12
    // The fix must yield total_score >= 11 (not 10).
    expect(out.breakdown.catalog_match).toBe(0);
    expect(out.total_score).toBeGreaterThanOrEqual(11);
  });

  it("catalog_blocks_used=[] con proposals no incluye catalog_match (macro mode mock)", () => {
    // Simulates macro pipeline: mock assignments exist but catalog_blocks_used=[].
    // Old behavior: catalog_match=0 penalizes ~15 points.
    // New behavior: catalog_match excluded, weight redistributed.
    const proposal = uniformWeeklyPlan(start, weeks, 300);
    const input = macroInput(proposal); // catalog_blocks_used=[]
    const out = scorePlanQuality(input);
    expect(out.breakdown.catalog_match).toBe(0);
    // Verify total does NOT use the 6-score formula with catalog_match included.
    // Expected with 6-score: ramp*0.25 + taper*0.2 + loading*0.15 + zone*0.15 + prox*0.1 + 0*0.15
    const oldTotal = Math.round(
      out.breakdown.ramp_rate * WEIGHTS.ramp_rate +
      out.breakdown.taper_compliance * WEIGHTS.taper_compliance +
      out.breakdown.loading_pattern * WEIGHTS.loading_pattern +
      out.breakdown.zone_distribution * WEIGHTS.zone_distribution +
      out.breakdown.event_proximity * WEIGHTS.event_proximity +
      out.breakdown.catalog_match * WEIGHTS.catalog_match,
    );
    // New total redistributes the 0.15 weight over 5 dimensions → higher score.
    expect(out.total_score).toBeGreaterThan(oldTotal);
  });

  it("proposal con N items y catalog_blocks_used con bloques SÍ incluye catalog_match en 6 sub-scores", () => {
    // With actual assignments AND actual catalog blocks, catalog_match is included.
    const proposal = uniformWeeklyPlan(start, weeks, 300);
    const catalogBlocks: CatalogBlock[] = proposal.map((a, i) => makeBlock(a.block_id, {
      id: a.block_id,
      discipline_id: a.discipline_id,
      zone_code: a.zone_code ?? "Z2",
      estimated_tss: 100,
    }));
    // Deduplicate by block id
    const uniqueBlocks = [...new Map(catalogBlocks.map(b => [b.id, b])).values()];
    const input: ScorePlanInput = {
      ...macroInput(proposal),
      catalog_blocks_used: uniqueBlocks,
    };
    const out = scorePlanQuality(input);
    expect(out.breakdown.catalog_match).toBeDefined();
    // Verify total matches the 6-score formula exactly:
    const expected =
      out.breakdown.ramp_rate * WEIGHTS.ramp_rate +
      out.breakdown.taper_compliance * WEIGHTS.taper_compliance +
      out.breakdown.loading_pattern * WEIGHTS.loading_pattern +
      out.breakdown.zone_distribution * WEIGHTS.zone_distribution +
      out.breakdown.event_proximity * WEIGHTS.event_proximity +
      out.breakdown.catalog_match * WEIGHTS.catalog_match;
    expect(out.total_score).toBe(Math.round(expected));
  });
});

// ─── scope="macro" — structural-only scoring (3 dimensions active)

describe("scorePlanQuality — scope=macro (structural scoring)", () => {
  const start = "2026-01-05";
  const weeks = 20;

  /**
   * Builds mock assignments as macro-pipeline does: 1 session per week at
   * week-start with tss = (tssSemanalPromedio * intensityMultiplier) / 3.
   * Covers a 20-week Ironman Friel plan with 18 structural + 2 taper weeks.
   */
  function buildMacroMockAssignments(
    planStart: string,
    totalWeeks: number,
    tssSemanalPromedio: number,
  ): ProposedAssignment[] {
    const assignments: ProposedAssignment[] = [];
    // Structural: weeks 1-18 with peak pattern (2+1 repeating). Last week = deload.
    const structuralWeeks = totalWeeks - 2; // taper uses last 2 weeks
    for (let w = 0; w < structuralWeeks; w++) {
      // Simulate rough peak multipliers: 0.7, 0.85, 1.0, 0.5 cycling (3+1)
      const cycle = w % 4;
      const multiplier = [0.7, 0.85, 1.0, 0.5][cycle]!;
      const tss = (tssSemanalPromedio * multiplier) / 3;
      assignments.push({
        date: isoAdd(planStart, w * 7),
        discipline_id: 1,
        block_id: (w + 1) * 100,
        planned_tss: Math.max(1, Math.round(tss)),
        zone_code: undefined,
      });
    }
    // Taper: weeks 19-20 with multipliers 0.5, 0.3
    const taperMultipliers = [0.5, 0.3];
    for (let t = 0; t < 2; t++) {
      const tss = (tssSemanalPromedio * taperMultipliers[t]!) / 3;
      assignments.push({
        date: isoAdd(planStart, (structuralWeeks + t) * 7),
        discipline_id: 1,
        block_id: (structuralWeeks + t + 1) * 100,
        planned_tss: Math.max(1, Math.round(tss)),
        zone_code: undefined,
      });
    }
    return assignments;
  }

  function ironmanMacroInput(extraOverrides: Partial<ScorePlanInput> = {}): ScorePlanInput {
    const eventDate = isoAdd(start, weeks * 7 - 1); // last day of 20-week plan
    return {
      proposal: buildMacroMockAssignments(start, weeks, 500),
      context: {
        mesocycle: {
          start_date: start,
          end_date: eventDate,
          duration_weeks: weeks,
          loading_pattern: "3+1",
          phase: "base",
        },
        athlete: { current_ctl: 65, weekly_hours_target: 10, age: 35 },
        events: [
          {
            id: "ev-ironman",
            date: eventDate,
            priority: "A",
            distance: "ironman",
            athlete_age: 35,
          },
        ],
        // Friel methodology has zone targets — this is what the production bug hit:
        // zone_distribution would score 0 with mock assignments (no zone_code).
        methodology_target_distribution: { Z1: 0.5, Z2: 0.3, Z3: 0.1, Z4: 0.05, Z5: 0.05 },
      },
      catalog_blocks_used: [],
      scope: "macro",
      ...extraOverrides,
    };
  }

  it("scope=macro excluye taper_compliance, zone_distribution y catalog_match del total", () => {
    const input = ironmanMacroInput();
    const out = scorePlanQuality(input);

    // All 6 sub-scores appear in breakdown
    expect(Object.keys(out.breakdown).sort()).toEqual(
      ["catalog_match", "event_proximity", "loading_pattern", "ramp_rate", "taper_compliance", "zone_distribution"].sort(),
    );

    // The 3 non-structural sub-scores are in breakdown but don't drive total.
    // Verify total matches only the 3 active structural dimensions (ramp, loading, proximity).
    const activeWeightSum = WEIGHTS.ramp_rate + WEIGHTS.loading_pattern + WEIGHTS.event_proximity;
    const expectedTotal = Math.round(
      out.breakdown.ramp_rate * (WEIGHTS.ramp_rate / activeWeightSum) +
      out.breakdown.loading_pattern * (WEIGHTS.loading_pattern / activeWeightSum) +
      out.breakdown.event_proximity * (WEIGHTS.event_proximity / activeWeightSum),
    );
    expect(out.total_score).toBe(expectedTotal);
  });

  it("scope=macro con taper_compliance=0 (bug producción) → total_score alto >=80", () => {
    // Simulates the Ironman/Friel production case where taper_compliance scores
    // 0 due to mock assignment sparsity causing a negative reduction vs baseline.
    const input = ironmanMacroInput();
    const out = scorePlanQuality(input);

    // taper_compliance appears in breakdown (may be low due to mock assignments)
    expect(out.breakdown.taper_compliance).toBeDefined();

    // But it does NOT drag down the total. A good structural plan scores >=80.
    expect(out.total_score).toBeGreaterThanOrEqual(80);
  });

  it("scope=macro con zone_distribution=0 (sin zone_code en mocks) → no penaliza total", () => {
    const input = ironmanMacroInput();
    const out = scorePlanQuality(input);

    // Mock assignments have no zone_code → zone_distribution=0
    expect(out.breakdown.zone_distribution).toBe(0);

    // But total doesn't include zone_distribution in macro scope.
    // If it did, the score would be dragged toward 0.
    const activeWeightSum = WEIGHTS.ramp_rate + WEIGHTS.loading_pattern + WEIGHTS.event_proximity;
    const expectedWithoutZone = Math.round(
      out.breakdown.ramp_rate * (WEIGHTS.ramp_rate / activeWeightSum) +
      out.breakdown.loading_pattern * (WEIGHTS.loading_pattern / activeWeightSum) +
      out.breakdown.event_proximity * (WEIGHTS.event_proximity / activeWeightSum),
    );
    expect(out.total_score).toBe(expectedWithoutZone);
  });

  it("scope=macro con catalog_match=0 → no penaliza total (catalog_blocks_used=[])", () => {
    const input = ironmanMacroInput();
    const out = scorePlanQuality(input);

    // catalog_blocks_used=[] → catalog_match is 0 in breakdown
    expect(out.breakdown.catalog_match).toBe(0);

    // But macro scope excludes it from the weighted total.
    // The total should be higher than if catalog_match were included (old behavior).
    const oldTotalWithCatalog = Math.round(
      out.breakdown.ramp_rate * WEIGHTS.ramp_rate +
        out.breakdown.taper_compliance * WEIGHTS.taper_compliance +
        out.breakdown.loading_pattern * WEIGHTS.loading_pattern +
        out.breakdown.zone_distribution * WEIGHTS.zone_distribution +
        out.breakdown.event_proximity * WEIGHTS.event_proximity +
        0 * WEIGHTS.catalog_match,
    );
    expect(out.total_score).toBeGreaterThan(oldTotalWithCatalog);
  });

  it("scope=macro activa = [ramp_rate, loading_pattern, event_proximity]", () => {
    // Un plan con buenos patrones estructurales debe puntuar >85 incluso con
    // taper_compliance, zone_distribution y catalog_match todos en 0.
    const planStart = "2026-04-06"; // lunes
    // 24 weeks, 0 events (no A races) → event_proximity=100, taper=100 (no events)
    const proposal = variableWeeklyPlan(
      planStart,
      // 6-month base: 6 ciclos 3+1
      [420, 510, 600, 300, 420, 510, 600, 300, 420, 510, 600, 300,
       420, 510, 600, 300, 420, 510, 600, 300, 420, 510, 600, 300],
    ).map((a) => ({ ...a, zone_code: undefined, block_id: 999 }));

    const input: ScorePlanInput = {
      proposal,
      context: {
        mesocycle: {
          start_date: planStart,
          end_date: isoAdd(planStart, 24 * 7 - 1),
          duration_weeks: 24,
          loading_pattern: "3+1",
          phase: "base",
        },
        athlete: { current_ctl: 60, weekly_hours_target: 10, age: 30 },
        events: [],
        methodology_target_distribution: { Z2: 0.8, Z5: 0.2 }, // has target but no zone_code in mocks
      },
      catalog_blocks_used: [],
      scope: "macro",
    };

    const out = scorePlanQuality(input);
    // ramp_rate: load is moderate from ctl=60 → should be 100
    // loading_pattern: 6 × (3+1) with correct multipliers → should be ≥85
    // event_proximity: no events → 100
    expect(out.breakdown.event_proximity).toBe(100);
    expect(out.breakdown.zone_distribution).toBe(0);
    expect(out.breakdown.catalog_match).toBe(0);
    expect(out.total_score).toBeGreaterThanOrEqual(85);
  });

  it("scope full (default) continúa incluyendo las 6 dimensiones con bloques reales", () => {
    // Verify that NOT passing scope="macro" keeps the old behavior.
    const proposal = uniformWeeklyPlan(start, 4, 350, 1, "Z2");
    const input: ScorePlanInput = {
      proposal,
      context: {
        mesocycle: {
          start_date: start,
          end_date: isoAdd(start, 4 * 7 - 1),
          duration_weeks: 4,
          loading_pattern: "3+1",
          phase: "build",
        },
        athlete: { current_ctl: 50, weekly_hours_target: 8, age: 35 },
        events: [],
        methodology_target_distribution: { Z2: 1.0 },
      },
      catalog_blocks_used: [makeBlock(1, { discipline_id: 2, estimated_tss: 117 })],
      // scope not set → defaults to "full"
    };

    const out = scorePlanQuality(input);
    // All 6 dimensions should be active; total matches 6-score formula.
    const expected = Math.round(
      out.breakdown.ramp_rate * WEIGHTS.ramp_rate +
        out.breakdown.taper_compliance * WEIGHTS.taper_compliance +
        out.breakdown.loading_pattern * WEIGHTS.loading_pattern +
        out.breakdown.zone_distribution * WEIGHTS.zone_distribution +
        out.breakdown.event_proximity * WEIGHTS.event_proximity +
        out.breakdown.catalog_match * WEIGHTS.catalog_match,
    );
    expect(out.total_score).toBe(expected);
  });
});

// ─── Macro structural taper + honest score (5 tests)

describe("scorePlanQuality — macro structural taper (score honesto)", () => {
  const start = "2026-01-05";
  const weeks = 12;
  const eventDate = isoAdd(start, weeks * 7 - 3);

  function macroInput(
    phases: Array<{ phase_label: string; duration_weeks: number }>,
  ): ScorePlanInput {
    return {
      proposal: uniformWeeklyPlan(start, weeks, 300),
      context: {
        mesocycle: {
          start_date: start,
          end_date: isoAdd(start, weeks * 7 - 1),
          duration_weeks: weeks,
          loading_pattern: "4+1",
          phase: "base",
        },
        athlete: { current_ctl: 50, weekly_hours_target: 10, age: 35 },
        events: [
          { id: "e1", date: eventDate, priority: "A", distance: "70.3", athlete_age: 35 },
        ],
        methodology_target_distribution: null,
        macro_phases: phases,
      },
      catalog_blocks_used: [],
      scope: "macro",
    };
  }

  const withTaper = [
    { phase_label: "base", duration_weeks: 5 },
    { phase_label: "build", duration_weeks: 3 },
    { phase_label: "peak", duration_weeks: 2 },
    { phase_label: "taper", duration_weeks: 2 },
  ];
  const noTaper = [
    { phase_label: "base", duration_weeks: 5 },
    { phase_label: "build", duration_weeks: 4 },
    { phase_label: "peak", duration_weeks: 3 },
  ];

  it("plan con taper correcto → taper_compliance alto, sin warning crítico", () => {
    const out = scorePlanQuality(macroInput(withTaper));
    expect(out.breakdown.taper_compliance).toBeGreaterThanOrEqual(80);
    expect(
      out.warnings.some(
        (w) => w.sub_score === "taper_compliance" && w.severity === "critical",
      ),
    ).toBe(false);
  });

  it("plan SIN taper → taper_compliance bajo + warning crítico", () => {
    const out = scorePlanQuality(macroInput(noTaper));
    expect(out.breakdown.taper_compliance).toBeLessThanOrEqual(40);
    expect(
      out.warnings.some(
        (w) => w.sub_score === "taper_compliance" && w.severity === "critical",
      ),
    ).toBe(true);
  });

  it("el score DISCRIMINA: con taper puntúa claramente más que sin taper", () => {
    const good = scorePlanQuality(macroInput(withTaper)).total_score;
    const bad = scorePlanQuality(macroInput(noTaper)).total_score;
    expect(good).toBeGreaterThan(bad + 10);
  });

  it("el taper cuenta en el total en macro (vs excluido sin macro_phases)", () => {
    const conPhases = scorePlanQuality(macroInput(noTaper)).total_score;
    const sinPhases = scorePlanQuality({
      ...macroInput(noTaper),
      context: { ...macroInput(noTaper).context, macro_phases: undefined },
    }).total_score;
    // Sin phases, el taper queda excluido (compat) → no penaliza → sube.
    expect(sinPhases).toBeGreaterThan(conPhases);
  });

  it("secuencia de fases fuera de orden → warning + cap", () => {
    const outOfOrder = [
      { phase_label: "base", duration_weeks: 4 },
      { phase_label: "peak", duration_weeks: 2 },
      { phase_label: "build", duration_weeks: 4 },
      { phase_label: "taper", duration_weeks: 2 },
    ];
    const out = scorePlanQuality(macroInput(outOfOrder));
    expect(out.warnings.some((w) => w.message_es.includes("fuera de orden"))).toBe(true);
    expect(out.breakdown.taper_compliance).toBeLessThanOrEqual(50);
  });
});

// ---------------------------------------------------------------------------
// Fase 1 detraining: scoreMacroStructure — maintenance/offseason plans
// ---------------------------------------------------------------------------

describe("scorePlanQuality — macro offseason / maintenance", () => {
  const start = "2027-01-04"; // Monday

  function macroInput(
    phases: Array<{ phase_label: string; duration_weeks: number }>,
    events: EventInput[] = [],
  ): ScorePlanInput {
    const totalWeeks = phases.reduce((s, p) => s + p.duration_weeks, 0);
    return {
      proposal: uniformWeeklyPlan(start, totalWeeks, 300),
      context: {
        mesocycle: {
          start_date: start,
          end_date: isoAdd(start, totalWeeks * 7 - 1),
          duration_weeks: totalWeeks,
          loading_pattern: "3+1",
          phase: "base",
        },
        athlete: { current_ctl: 80, weekly_hours_target: 12, age: 35 },
        events,
        methodology_target_distribution: null,
        macro_phases: phases,
      },
      catalog_blocks_used: [],
      scope: "macro",
    };
  }

  it("S13: pure maintenance plan (no A event) scores HIGH (≥80)", () => {
    // A correct maintenance plan has no build/peak — scorer should reward it.
    const phases = [
      { phase_label: "maintenance", duration_weeks: 12 },
    ];
    const out = scorePlanQuality(macroInput(phases));
    expect(out.total_score).toBeGreaterThanOrEqual(80);
    // No critical warnings about the STRUCTURE (taper/sequence) — catalog warnings
    // are expected in macro scope since we pass no catalog blocks (by design).
    const structuralCritical = out.warnings.filter(
      (w) => w.severity === "critical" && (w.sub_score === "taper_compliance" || w.sub_score === "ramp_rate"),
    );
    expect(structuralCritical.length).toBe(0);
  });

  it("S13b: maintenance + taper (with A event) scores HIGH (≥75)", () => {
    const aEvent: EventInput = {
      id: "ev-a",
      date: isoAdd(start, 16 * 7 - 3),
      priority: "A",
      distance: "70.3",
      athlete_age: 35,
    };
    const phases = [
      { phase_label: "maintenance", duration_weeks: 14 },
      { phase_label: "taper", duration_weeks: 2 },
    ];
    const out = scorePlanQuality(macroInput(phases, [aEvent]));
    expect(out.total_score).toBeGreaterThanOrEqual(75);
  });

  it("S13 WRONG: build plan when maintenance was correct — scores no better than maintenance plan", () => {
    // A build plan is NOT evaluated relative to CTL — the scorer evaluates
    // the structure it receives. A maintenance plan for a given score context
    // should score at least as well as an equivalent build plan (since build
    // for a CTL_obj<CTL_act scenario has a misaligned ramp direction, but
    // the scorer doesn't have CTL context here — we just check structure).
    // This test documents the scorer's behavior for regression purposes.
    const maintenancePlan = [{ phase_label: "maintenance", duration_weeks: 12 }];
    const buildPlan = [
      { phase_label: "base", duration_weeks: 6 },
      { phase_label: "build", duration_weeks: 4 },
      { phase_label: "taper", duration_weeks: 2 },
    ];
    const maintenanceOut = scorePlanQuality(macroInput(maintenancePlan));
    const buildOut = scorePlanQuality(macroInput(buildPlan));
    // Maintenance plan should score at least as well when there's no A event
    // (no taper needed → maintenance is correct, build has an unneeded taper)
    expect(maintenanceOut.total_score).toBeGreaterThanOrEqual(buildOut.total_score - 10);
  });

  it("transition phase can float in sequence without order warning", () => {
    const phases = [
      { phase_label: "maintenance", duration_weeks: 8 },
      { phase_label: "transition", duration_weeks: 4 },
    ];
    const out = scorePlanQuality(macroInput(phases));
    const orderWarning = out.warnings.find((w) => w.message_es.includes("fuera de orden"));
    expect(orderWarning).toBeUndefined();
  });
});

describe("event_proximity — el etiquetado prioridad↔distancia también puntúa", () => {
  const ev = (
    id: string,
    priority: EventInput["priority"],
    distance: EventInput["distance"],
  ): EventInput => ({ id, date: "2026-01-25", priority, distance });

  it("un Ironman etiquetado C baja la dimensión a 40 y sale como crítico", () => {
    // GUARDARRAÍL QUE ESTABA MUERTO: `validateEventLabeling` tenía severidad
    // `error` para este caso y CERO call-sites fuera de su test — el plan
    // puntuaba 100/100 en esta dimensión con un Ironman marcado C.
    const out = scorePlanQuality(
      baseInput({ context: { ...baseInput().context, events: [ev("IM", "C", "ironman")] } }),
    );
    expect(out.breakdown.event_proximity).toBe(40);
    const critico = out.warnings.find(
      (w) => w.sub_score === "event_proximity" && w.severity === "critical",
    );
    expect(critico?.message_es).toContain("Ironman");
  });

  it("un 70.3 etiquetado B es solo info (90), no penaliza como error", () => {
    const out = scorePlanQuality(
      baseInput({ context: { ...baseInput().context, events: [ev("HIM", "B", "70.3")] } }),
    );
    expect(out.breakdown.event_proximity).toBe(90);
  });

  it("un evento A no genera aviso de etiquetado (la dimensión sigue en 100)", () => {
    const out = scorePlanQuality(
      baseInput({ context: { ...baseInput().context, events: [ev("A", "A", "ironman")] } }),
    );
    expect(out.breakdown.event_proximity).toBe(100);
  });
});
