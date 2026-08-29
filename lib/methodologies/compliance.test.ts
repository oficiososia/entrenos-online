import { describe, it, expect } from "vitest";
import {
  assignmentsToComplianceInput,
  computeMethodologyDivergence,
  computeMicrocycleCompliance,
  type AssignmentLike,
} from "@/lib/methodologies/compliance";
import type {
  AssignmentRow,
  SessionSegmentSummary,
  SessionSummary,
  WorkoutSummary,
} from "@/lib/periodization/queries";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface BlockOptions {
  zone: string | null;
  duration: number | null;
}

function makeBlock(opts: BlockOptions) {
  return {
    target_duration_seconds: opts.duration,
    zones: opts.zone ? { code: opts.zone } : null,
  };
}

/** Creates a direct-workout assignment (case A). */
function makeDirectAssignment(
  zone: string | null,
  duration: number | null,
): AssignmentLike {
  return {
    workout: {
      workout_blocks: makeBlock({ zone, duration }),
    },
  };
}

/** Creates a session assignment with one segment (case B). */
function makeSessionAssignment(
  zone: string | null,
  duration: number | null,
): AssignmentLike {
  return {
    session: {
      session_segments: [
        {
          workouts: {
            workout_blocks: makeBlock({ zone, duration }),
          },
        },
      ],
    },
  };
}

/** Builds a set of targets that sum to 100 for Z1-Z5 (Z6-Z8 = 0, Friel 8z). */
const EXACT_TARGETS = [
  { zone_code: "Z1", target_pct: 60 },
  { zone_code: "Z2", target_pct: 20 },
  { zone_code: "Z3", target_pct: 10 },
  { zone_code: "Z4", target_pct: 7 },
  { zone_code: "Z5", target_pct: 3 },
];

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("computeMicrocycleCompliance — no targets", () => {
  it("returns overall=no_targets when targets array is empty", () => {
    const result = computeMicrocycleCompliance("micro-1", [], []);
    expect(result.overall).toBe("no_targets");
    expect(result.microcycle_id).toBe("micro-1");
  });

  it("returns 8 zone entries even with no targets and no assignments (Friel 8z)", () => {
    const result = computeMicrocycleCompliance("micro-1", [], []);
    expect(result.zones).toHaveLength(8);
    expect(result.zones.map((z) => z.zone_code)).toEqual([
      "Z1",
      "Z2",
      "Z3",
      "Z4",
      "Z5",
      "Z6",
      "Z7",
      "Z8",
    ]);
  });

  it("all zones have status=ok and delta=0 when no targets", () => {
    const result = computeMicrocycleCompliance("micro-1", [], [
      makeDirectAssignment("Z1", 600),
    ]);
    for (const z of result.zones) {
      expect(z.status).toBe("ok");
      expect(z.delta).toBe(0);
    }
  });
});

describe("computeMicrocycleCompliance — empty microcycle (no assignments)", () => {
  it("all plan_pct are 0 when no assignments", () => {
    const result = computeMicrocycleCompliance("micro-2", EXACT_TARGETS, []);
    for (const z of result.zones) {
      expect(z.plan_pct).toBe(0);
    }
  });

  it("total_planned_seconds is 0 when no assignments", () => {
    const result = computeMicrocycleCompliance("micro-2", EXACT_TARGETS, []);
    expect(result.total_planned_seconds).toBe(0);
  });

  it("overall is major_deviation because all non-zero targets have max delta", () => {
    const result = computeMicrocycleCompliance("micro-2", EXACT_TARGETS, []);
    // All target zones that have target_pct > 0 will show error
    expect(result.overall).toBe("major_deviation");
  });
});

describe("computeMicrocycleCompliance — exact distribution (all meets)", () => {
  it("overall=meets when assignment matches targets exactly", () => {
    // 1000s total: Z1=600, Z2=200, Z3=100, Z4=70, Z5=30
    const assignments: AssignmentLike[] = [
      makeDirectAssignment("Z1", 600),
      makeDirectAssignment("Z2", 200),
      makeDirectAssignment("Z3", 100),
      makeDirectAssignment("Z4", 70),
      makeDirectAssignment("Z5", 30),
    ];
    const result = computeMicrocycleCompliance(
      "micro-3",
      EXACT_TARGETS,
      assignments,
    );
    expect(result.overall).toBe("meets");
    expect(result.total_planned_seconds).toBe(1000);
    for (const z of result.zones) {
      expect(z.status).toBe("ok");
    }
  });

  it("plan_pct matches target_pct for each zone in exact distribution", () => {
    const assignments: AssignmentLike[] = [
      makeDirectAssignment("Z1", 600),
      makeDirectAssignment("Z2", 200),
      makeDirectAssignment("Z3", 100),
      makeDirectAssignment("Z4", 70),
      makeDirectAssignment("Z5", 30),
    ];
    const result = computeMicrocycleCompliance(
      "micro-3",
      EXACT_TARGETS,
      assignments,
    );
    const z1 = result.zones.find((z) => z.zone_code === "Z1")!;
    expect(z1.plan_pct).toBe(60);
    expect(z1.target_pct).toBe(60);
    expect(z1.delta).toBe(0);
  });
});

describe("computeMicrocycleCompliance — minor deviation", () => {
  it("overall=minor_deviation when 1-2 zones are off by 6-10%", () => {
    // Total = 1000s but shifted slightly: Z1 gets 50% instead of 60% (delta=-10, warning)
    // Z2 gets 30% instead of 20% (delta=+10, warning)
    const assignments: AssignmentLike[] = [
      makeDirectAssignment("Z1", 500),
      makeDirectAssignment("Z2", 300),
      makeDirectAssignment("Z3", 100),
      makeDirectAssignment("Z4", 70),
      makeDirectAssignment("Z5", 30),
    ];
    const result = computeMicrocycleCompliance(
      "micro-4",
      EXACT_TARGETS,
      assignments,
    );
    // Z1: actual=50, target=60, delta=-10 → absDelta=10 → warning
    // Z2: actual=30, target=20, delta=+10 → absDelta=10 → warning
    const z1 = result.zones.find((z) => z.zone_code === "Z1")!;
    const z2 = result.zones.find((z) => z.zone_code === "Z2")!;
    expect(z1.status).toBe("warning");
    expect(z2.status).toBe("warning");
    // 2 warnings → minor_deviation (warningCount>0 but <=2 and no errors)
    expect(result.overall).toBe("minor_deviation");
  });
});

describe("computeMicrocycleCompliance — major deviation", () => {
  it("overall=major_deviation when a zone is off by >10%", () => {
    // Z1 gets only 20% (target=60%, delta=-40) → error
    const assignments: AssignmentLike[] = [
      makeDirectAssignment("Z1", 200),
      makeDirectAssignment("Z2", 500),
      makeDirectAssignment("Z3", 200),
      makeDirectAssignment("Z4", 70),
      makeDirectAssignment("Z5", 30),
    ];
    const result = computeMicrocycleCompliance(
      "micro-5",
      EXACT_TARGETS,
      assignments,
    );
    const z1 = result.zones.find((z) => z.zone_code === "Z1")!;
    expect(z1.status).toBe("error");
    expect(result.overall).toBe("major_deviation");
  });

  it("overall=major_deviation when more than 2 zones have warnings", () => {
    // Shift Z1, Z2, Z3 each by ~8% → 3 warnings
    // Total 1000: Z1=520(-8 from 60), Z2=120(-8 from 20), Z3=180(+8 from 10), Z4=70, Z5=110(+8 from 3... approx)
    // Use simpler: 4 warnings case
    const targets = [
      { zone_code: "Z1", target_pct: 25 },
      { zone_code: "Z2", target_pct: 25 },
      { zone_code: "Z3", target_pct: 25 },
      { zone_code: "Z4", target_pct: 25 },
      { zone_code: "Z5", target_pct: 0 },
    ];
    // Actual: Z1=18, Z2=18, Z3=18, Z4=18, Z5=28 (each -7 from target, warning)
    const assignments: AssignmentLike[] = [
      makeDirectAssignment("Z1", 180),
      makeDirectAssignment("Z2", 180),
      makeDirectAssignment("Z3", 180),
      makeDirectAssignment("Z4", 180),
      makeDirectAssignment("Z5", 280),
    ];
    const result = computeMicrocycleCompliance("micro-5b", targets, assignments);
    const warnings = result.zones.filter((z) => z.status === "warning").length;
    expect(warnings).toBeGreaterThan(2);
    expect(result.overall).toBe("major_deviation");
  });
});

describe("computeMicrocycleCompliance — direct workouts only", () => {
  it("sums duration from direct workout blocks correctly", () => {
    const assignments: AssignmentLike[] = [
      makeDirectAssignment("Z1", 1200),
      makeDirectAssignment("Z1", 800),
      makeDirectAssignment("Z2", 400),
    ];
    const result = computeMicrocycleCompliance("micro-6", EXACT_TARGETS, assignments);
    expect(result.total_planned_seconds).toBe(2400);
    const z1 = result.zones.find((z) => z.zone_code === "Z1")!;
    // Z1 = 2000/2400 ≈ 83.3%
    expect(z1.plan_pct).toBeCloseTo(83.3, 0);
  });
});

describe("computeMicrocycleCompliance — session segments only", () => {
  it("sums duration from session segment workout_blocks correctly", () => {
    const assignments: AssignmentLike[] = [
      makeSessionAssignment("Z2", 1800),
      makeSessionAssignment("Z3", 600),
    ];
    const result = computeMicrocycleCompliance("micro-7", EXACT_TARGETS, assignments);
    expect(result.total_planned_seconds).toBe(2400);
    const z2 = result.zones.find((z) => z.zone_code === "Z2")!;
    expect(z2.plan_pct).toBe(75);
  });

  it("handles multiple segments in one session", () => {
    const assignmentWithMultipleSegments: AssignmentLike = {
      session: {
        session_segments: [
          { workouts: { workout_blocks: makeBlock({ zone: "Z1", duration: 600 }) } },
          { workouts: { workout_blocks: makeBlock({ zone: "Z2", duration: 400 }) } },
          { workouts: { workout_blocks: makeBlock({ zone: "Z3", duration: 200 }) } },
        ],
      },
    };
    const result = computeMicrocycleCompliance(
      "micro-7b",
      EXACT_TARGETS,
      [assignmentWithMultipleSegments],
    );
    expect(result.total_planned_seconds).toBe(1200);
    const z1 = result.zones.find((z) => z.zone_code === "Z1")!;
    expect(z1.plan_pct).toBe(50);
  });
});

describe("computeMicrocycleCompliance — mixed workouts + sessions", () => {
  it("combines direct workouts and session segments in same microcycle", () => {
    const assignments: AssignmentLike[] = [
      makeDirectAssignment("Z1", 600),
      makeSessionAssignment("Z2", 400),
      makeDirectAssignment("Z3", 200),
    ];
    const result = computeMicrocycleCompliance("micro-8", EXACT_TARGETS, assignments);
    expect(result.total_planned_seconds).toBe(1200);
    const z1 = result.zones.find((z) => z.zone_code === "Z1")!;
    const z2 = result.zones.find((z) => z.zone_code === "Z2")!;
    const z3 = result.zones.find((z) => z.zone_code === "Z3")!;
    expect(z1.plan_pct).toBeCloseTo(50, 0);
    expect(z2.plan_pct).toBeCloseTo(33.3, 0);
    expect(z3.plan_pct).toBeCloseTo(16.7, 0);
  });
});

/* ==========================================================================
 * REGRESIÓN: el panel "Cumplimiento de zonas por metodología"
 * (app/(app)/periodization/[id]) debe medir los segmentos EFECTIVOS de cada
 * asignación, o sea con el override de calentamiento / vuelta a la calma del
 * coach ya aplicado (`override_warmup_session_id` /
 * `override_cooldown_session_id` → lib/workouts/effective-segments.ts).
 *
 * El override SUSTITUYE, no añade: si el coach cambia un calentamiento de 20'
 * en Z1 por otro de 10' en Z2, el cumplimiento tiene que contar 10' de Z2 y
 * NADA del Z1 viejo. Antes de este fix la página mapeaba `a.session.segments`
 * en crudo, así que el coach leía el cumplimiento de la pieza vieja y no el de
 * la que el atleta iba a hacer.
 * ======================================================================== */

let nextBlockId = 1;

/** Workout de catálogo con la zona y la duración objetivo del bloque. */
function catalogWorkout(
  zoneCode: string | null,
  durationSeconds: number | null,
): WorkoutSummary {
  const id = nextBlockId++;
  return {
    id,
    description: `bloque ${id}`,
    block: {
      id,
      target_duration_seconds: durationSeconds,
      target_volume_meters: null,
      disc_code: "natacion",
      zone_code: zoneCode,
    },
  } as unknown as WorkoutSummary;
}

function makeSegment(opts: {
  id: string;
  kind: SessionSegmentSummary["segment_kind"];
  position: number;
  zone: string | null;
  duration: number | null;
}): SessionSegmentSummary {
  return {
    id: opts.id,
    position: opts.position,
    segment_kind: opts.kind,
    workout: catalogWorkout(opts.zone, opts.duration),
    custom_description: null,
    duration_seconds: opts.duration,
    volume_meters: null,
    notes: null,
  };
}

function makeSession(segments: SessionSegmentSummary[]): SessionSummary {
  return {
    id: `sess-${segments.map((s) => s.id).join("-") || "vacia"}`,
    name: "Sesión",
    notes: null,
    total_duration_estimate_s: null,
    discipline: { id: 1, code: "natacion", name: "Natación" },
    segments,
  };
}

/** Calentamiento 20' Z1 · principal 30' Z4 · vuelta a la calma 10' Z1. */
function baseSession(): SessionSummary {
  return makeSession([
    makeSegment({ id: "wu", kind: "warmup", position: 0, zone: "Z1", duration: 1200 }),
    makeSegment({ id: "main", kind: "main", position: 1, zone: "Z4", duration: 1800 }),
    makeSegment({ id: "cd", kind: "cooldown", position: 2, zone: "Z1", duration: 600 }),
  ]);
}

function makeAssignment(over: Partial<AssignmentRow> = {}): AssignmentRow {
  return {
    id: "a1",
    microcycle_id: "mc1",
    scheduled_date: "2026-01-05",
    scheduled_time: null,
    workout_id: null,
    session_id: "sess-1",
    custom_description: null,
    status: "planned",
    athlete_feedback: null,
    athlete_rpe: null,
    athlete_feeling: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    override_warmup_session: null,
    override_cooldown_session: null,
    planned_tss: null,
    generated_status: null,
    workout: null,
    session: baseSession(),
    ...over,
  } as AssignmentRow;
}

/**
 * Segundos que el panel acabará atribuyendo a una zona: se suman sobre la
 * entrada YA adaptada (que es donde se aplica el override), sin pasar por el
 * redondeo a décimas de `plan_pct`. El camino completo hasta los porcentajes
 * lo cubre el caso "los porcentajes del panel salen de la pieza nueva".
 */
function secondsInZone(assignments: AssignmentRow[], zone: string): number {
  let seconds = 0;
  for (const a of assignmentsToComplianceInput(assignments)) {
    const blocks = [
      a.workout?.workout_blocks ?? null,
      ...(a.session?.session_segments ?? []).map(
        (s) => s.workouts?.workout_blocks ?? null,
      ),
    ];
    for (const b of blocks) {
      if (b?.zones?.code === zone) seconds += b.target_duration_seconds ?? 0;
    }
  }
  return seconds;
}

describe("assignmentsToComplianceInput — override de calentamiento / vuelta a la calma", () => {
  it("sin override: cuenta los segmentos de la sesión tal cual (regresión)", () => {
    const input = assignmentsToComplianceInput([makeAssignment()]);
    // 3 segmentos REALES (calentamiento, principal, vuelta a la calma). La
    // rampa añade además 1 tramo auto-ramp (puente Z3→Z4, main Z4) que mapea a
    // { workouts: null }; contamos solo los reales para el invariante original.
    const real = (input[0].session?.session_segments ?? []).filter(
      (s) => s.workouts !== null,
    );
    expect(real).toHaveLength(3);
    // El puente auto-ramp no aporta bloque (workouts null) → 0 s: el reparto por
    // zona no cambia.
    expect(secondsInZone([makeAssignment()], "Z1")).toBe(1800); // 20' + 10'
    expect(secondsInZone([makeAssignment()], "Z4")).toBe(1800);
  });

  it("con override de calentamiento (Z1 20' → Z2 10'): el cumplimiento lo refleja", () => {
    const a = makeAssignment({
      override_warmup_session_id: "wu-override",
      override_warmup_session: makeSession([
        makeSegment({ id: "wu-ov", kind: "warmup", position: 0, zone: "Z2", duration: 600 }),
      ]),
    });

    // SUSTITUYE, no añade: siguen siendo 3 segmentos REALES, no 4 (el override
    // reemplaza al calentamiento de catálogo). La rampa suma aparte 1 tramo
    // auto-ramp (puente Z3→Z4, main Z4) que mapea a { workouts: null }.
    expect(
      (
        assignmentsToComplianceInput([a])[0].session?.session_segments ?? []
      ).filter((s) => s.workouts !== null),
    ).toHaveLength(3);

    // El calentamiento nuevo aporta SU zona y SU duración…
    expect(secondsInZone([a], "Z2")).toBe(600);
    // …y el viejo desaparece: en Z1 solo queda la vuelta a la calma.
    expect(secondsInZone([a], "Z1")).toBe(600);
    // El principal no se toca.
    expect(secondsInZone([a], "Z4")).toBe(1800);
  });

  it("los porcentajes del panel salen de la pieza nueva, no de la vieja", () => {
    const withOverride = makeAssignment({
      override_warmup_session_id: "wu-override",
      override_warmup_session: makeSession([
        makeSegment({ id: "wu-ov", kind: "warmup", position: 0, zone: "Z2", duration: 600 }),
      ]),
    });

    const result = computeMicrocycleCompliance(
      "mc-1",
      [
        { zone_code: "Z1", target_pct: 20 },
        { zone_code: "Z2", target_pct: 20 },
        { zone_code: "Z4", target_pct: 60 },
      ],
      assignmentsToComplianceInput([withOverride]),
    );

    // Total efectivo: 10' Z2 + 30' Z4 + 10' Z1 = 3000 s (no los 3600 del base).
    expect(result.total_planned_seconds).toBe(3000);
    expect(result.zones.find((z) => z.zone_code === "Z1")!.plan_pct).toBe(20);
    expect(result.zones.find((z) => z.zone_code === "Z2")!.plan_pct).toBe(20);
    expect(result.zones.find((z) => z.zone_code === "Z4")!.plan_pct).toBe(60);
    expect(result.overall).toBe("meets");
  });

  it("con override de vuelta a la calma: sustituye solo la vuelta a la calma", () => {
    const a = makeAssignment({
      override_cooldown_session_id: "cd-override",
      override_cooldown_session: makeSession([
        makeSegment({ id: "cd-ov", kind: "cooldown", position: 0, zone: "Z2", duration: 300 }),
      ]),
    });

    expect(secondsInZone([a], "Z2")).toBe(300);
    expect(secondsInZone([a], "Z1")).toBe(1200); // solo el calentamiento base
    expect(secondsInZone([a], "Z4")).toBe(1800);
  });

  it("override vaciado (sin segmentos) elimina el calentamiento del cumplimiento", () => {
    const a = makeAssignment({
      override_warmup_session_id: "wu-vacio",
      override_warmup_session: makeSession([]),
    });

    // Vaciar el calentamiento deja 2 segmentos REALES (principal, vuelta a la
    // calma). La rampa añade 2 tramos auto-ramp (piso Z1 + puente Z3→Z4, main
    // Z4 sin nada suave delante) con { workouts: null }: los ignoramos aquí.
    expect(
      (
        assignmentsToComplianceInput([a])[0].session?.session_segments ?? []
      ).filter((s) => s.workouts !== null),
    ).toHaveLength(2);
    expect(secondsInZone([a], "Z1")).toBe(600); // solo la vuelta a la calma
  });

  it("asignación de workout suelto (sin sesión): bloque directo, sin tocar", () => {
    const a = makeAssignment({
      session: null,
      workout: catalogWorkout("Z3", 900),
    });
    const input = assignmentsToComplianceInput([a]);
    expect(input[0].session).toBeNull();
    expect(input[0].workout?.workout_blocks?.zones?.code).toBe("Z3");
    expect(secondsInZone([a], "Z3")).toBe(900);
  });
});

describe("computeMicrocycleCompliance — blocks without zone", () => {
  it("ignores blocks with null zone (not counted in any zone total)", () => {
    const assignments: AssignmentLike[] = [
      makeDirectAssignment("Z1", 600),
      makeDirectAssignment(null, 9999), // should be ignored
    ];
    const result = computeMicrocycleCompliance("micro-9", EXACT_TARGETS, assignments);
    // Only the Z1 block should count
    expect(result.total_planned_seconds).toBe(600);
    const z1 = result.zones.find((z) => z.zone_code === "Z1")!;
    expect(z1.plan_pct).toBe(100);
  });

  it("null-zone blocks do not appear in any zone bucket", () => {
    const assignments: AssignmentLike[] = [
      makeDirectAssignment(null, 3600),
    ];
    const result = computeMicrocycleCompliance("micro-9b", EXACT_TARGETS, assignments);
    expect(result.total_planned_seconds).toBe(0);
    for (const z of result.zones) {
      expect(z.plan_pct).toBe(0);
    }
  });
});

describe("computeMicrocycleCompliance — blocks without duration", () => {
  it("ignores blocks with null duration", () => {
    const assignments: AssignmentLike[] = [
      makeDirectAssignment("Z1", null),
      makeDirectAssignment("Z2", 1000),
    ];
    const result = computeMicrocycleCompliance("micro-10", EXACT_TARGETS, assignments);
    // Only Z2 block counted (duration=1000)
    expect(result.total_planned_seconds).toBe(1000);
    const z1 = result.zones.find((z) => z.zone_code === "Z1")!;
    expect(z1.plan_pct).toBe(0);
  });

  it("ignores blocks with zero duration", () => {
    const assignments: AssignmentLike[] = [
      makeDirectAssignment("Z1", 0),
      makeDirectAssignment("Z2", 500),
    ];
    const result = computeMicrocycleCompliance("micro-10b", EXACT_TARGETS, assignments);
    expect(result.total_planned_seconds).toBe(500);
    const z1 = result.zones.find((z) => z.zone_code === "Z1")!;
    expect(z1.plan_pct).toBe(0);
  });

  // LO QUE SE CAE, SE CUENTA. Ignorarlas en silencio es de donde salía la
  // contradicción medida en pantalla: «esta semana: 1 Umbral» junto a «Z4 0 %»
  // en la misma tarjeta, porque el bloque de Z4 se prescribe en metros.
  it("cuenta y nombra las sesiones que no se pueden medir en tiempo", () => {
    const assignments: AssignmentLike[] = [
      makeDirectAssignment("Z4", null),
      makeDirectAssignment("Z5", 0),
      makeDirectAssignment("Z2", 1200),
    ];
    const result = computeMicrocycleCompliance("micro-10c", EXACT_TARGETS, assignments);
    expect(result.counted_sessions).toBe(1);
    expect(result.uncounted_sessions).toBe(2);
    expect(result.uncounted_zones).toEqual(["Z4", "Z5"]);
  });

  it("sin sesiones sin medir, uncounted queda a cero y sin zonas", () => {
    const result = computeMicrocycleCompliance("micro-10d", EXACT_TARGETS, [
      makeDirectAssignment("Z1", 600),
      makeDirectAssignment("Z2", 600),
    ]);
    expect(result.counted_sessions).toBe(2);
    expect(result.uncounted_sessions).toBe(0);
    expect(result.uncounted_zones).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// La duración del PLAN manda sobre la del catálogo
// ---------------------------------------------------------------------------

describe("computeMicrocycleCompliance — planned_duration_s de la asignación", () => {
  it("la duración de la asignación sustituye a la del bloque", () => {
    const assignments: AssignmentLike[] = [
      { planned_duration_s: 2400, ...makeDirectAssignment("Z2", 5820) },
      makeDirectAssignment("Z3", 3000),
    ];
    const result = computeMicrocycleCompliance("micro-12", EXACT_TARGETS, assignments);
    // 2400 + 3000, NO 5820 + 3000 (que es lo que se sumaba antes).
    expect(result.total_planned_seconds).toBe(5400);
    expect(result.zones.find((z) => z.zone_code === "Z2")!.plan_pct).toBeCloseTo(44.4, 0);
  });

  it("null en la asignación = manda la del catálogo", () => {
    const assignments: AssignmentLike[] = [
      { planned_duration_s: null, ...makeDirectAssignment("Z2", 1800) },
    ];
    const result = computeMicrocycleCompliance("micro-12b", EXACT_TARGETS, assignments);
    expect(result.total_planned_seconds).toBe(1800);
  });

  it("rescata una sesión que el bloque no sabe medir", () => {
    const assignments: AssignmentLike[] = [
      { planned_duration_s: 1800, ...makeDirectAssignment("Z4", null) },
    ];
    const result = computeMicrocycleCompliance("micro-12c", EXACT_TARGETS, assignments);
    expect(result.total_planned_seconds).toBe(1800);
    expect(result.uncounted_sessions).toBe(0);
    expect(result.zones.find((z) => z.zone_code === "Z4")!.plan_pct).toBe(100);
  });

  it("en sesión compuesta NO se aplica: mandan los segmentos", () => {
    const a: AssignmentLike = {
      planned_duration_s: 9999,
      ...makeSessionAssignment("Z1", 1200),
    };
    const result = computeMicrocycleCompliance("micro-12d", EXACT_TARGETS, [a]);
    expect(result.total_planned_seconds).toBe(1200);
  });
});

describe("computeMicrocycleCompliance — edge case: target_pct=0 and plan_pct=0", () => {
  it("status is ok when both target and actual are 0", () => {
    const targets = [
      { zone_code: "Z1", target_pct: 70 },
      { zone_code: "Z2", target_pct: 30 },
      { zone_code: "Z3", target_pct: 0 },
      { zone_code: "Z4", target_pct: 0 },
      { zone_code: "Z5", target_pct: 0 },
    ];
    const assignments: AssignmentLike[] = [
      makeDirectAssignment("Z1", 700),
      makeDirectAssignment("Z2", 300),
    ];
    const result = computeMicrocycleCompliance("micro-11", targets, assignments);
    const z3 = result.zones.find((z) => z.zone_code === "Z3")!;
    expect(z3.target_pct).toBe(0);
    expect(z3.plan_pct).toBe(0);
    expect(z3.delta).toBe(0);
    expect(z3.status).toBe("ok");
  });
});

// ---------------------------------------------------------------------------
// FASE 3 §4.1 — el aviso de divergencia, y la regla que hace que no mienta
// ---------------------------------------------------------------------------

describe("computeMethodologyDivergence — se avisa con el número, nunca se rechaza", () => {
  const METHODOLOGY = [
    { zone_code: "Z1", target_pct: 20 },
    { zone_code: "Z2", target_pct: 70 },
    { zone_code: "Z3", target_pct: 7 },
    { zone_code: "Z4", target_pct: 3 },
  ];
  const LABELS = { methodologyName: "Polarizado 80/20", phaseLabel: "base" };

  it("bloque declarado por el entrenador: nombra las zonas y da los DOS números", () => {
    const plan = [
      { zone_code: "Z1", target_pct: 35, source: "coach_block" as const },
      { zone_code: "Z2", target_pct: 45, source: "coach_block" as const },
      { zone_code: "Z3", target_pct: 15, source: "coach_block" as const },
      { zone_code: "Z4", target_pct: 5, source: "coach_block" as const },
    ];
    const d = computeMethodologyDivergence(plan, METHODOLOGY, LABELS);
    expect(d).not.toBeNull();
    expect(d!.zones.map((z) => z.zone_code)).toEqual(["Z2", "Z1", "Z3"]);
    // (|+15| + |−25| + |+8| + |+2|) / 2 = 25 pp de distancia total.
    expect(d!.total_delta_pct).toBe(25);
    expect(d!.message).toContain("Polarizado 80/20");
    expect(d!.message).toContain("Z2 70% → 45%");
    // El reparto YA se aplicó: el aviso informa, no pide permiso ni bloquea.
    expect(d!.message).toContain("Manda tu reparto");
  });

  it("reparto puesto por la metodología: NO se avisa (no hay nada que avisar)", () => {
    const plan = METHODOLOGY.map((t) => ({ ...t, source: "methodology" as const }));
    expect(computeMethodologyDivergence(plan, METHODOLOGY, LABELS)).toBeNull();
  });

  it("ANDAMIO sin metodología: NO se avisa — sin juez, no hay contra qué divergir", () => {
    const plan = [
      { zone_code: "Z1", target_pct: 35, source: "scaffold" as const },
      { zone_code: "Z2", target_pct: 45, source: "scaffold" as const },
      { zone_code: "Z3", target_pct: 20, source: "scaffold" as const },
    ];
    expect(computeMethodologyDivergence(plan, METHODOLOGY, LABELS)).toBeNull();
    // ...y tampoco cuando directamente no hay plantilla con la que comparar.
    const declared = plan.map((p) => ({ ...p, source: "coach_block" as const }));
    expect(computeMethodologyDivergence(declared, [], LABELS)).toBeNull();
  });

  it("desviación por debajo del umbral: silencio (un aviso por 2 pp es ruido)", () => {
    const plan = [
      { zone_code: "Z1", target_pct: 22, source: "coach_block" as const },
      { zone_code: "Z2", target_pct: 68, source: "coach_block" as const },
      { zone_code: "Z3", target_pct: 7, source: "coach_block" as const },
      { zone_code: "Z4", target_pct: 3, source: "coach_block" as const },
    ];
    expect(computeMethodologyDivergence(plan, METHODOLOGY, LABELS)).toBeNull();
  });

  it("sin procedencia (filas viejas): se tratan como de la metodología → no se avisa", () => {
    const plan = [
      { zone_code: "Z1", target_pct: 35 },
      { zone_code: "Z2", target_pct: 45 },
      { zone_code: "Z3", target_pct: 20 },
    ];
    expect(computeMethodologyDivergence(plan, METHODOLOGY, LABELS)).toBeNull();
  });
});
