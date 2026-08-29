import { describe, expect, it } from "vitest";

import { assignmentLoad, computePlanTotals } from "./weekly-totals";
import type {
  AssignmentRow,
  MesocycleRow,
  SessionSegmentSummary,
  SessionSummary,
  WorkoutSummary,
} from "@/lib/periodization/queries";

/**
 * Regresión del P0 de datos de los "Totales del plan".
 *
 * El componente sumaba SOLO por `a.workout?.block?.disc_code`, así que toda
 * asignación basada en `session` (la sesión compuesta de N bloques, que es lo
 * que siembra el motor hoy) se descartaba entera: ni sesiones, ni tiempo, ni
 * volumen. El bloque de totales enseñaba un plan mucho más pequeño que el
 * calendario que tenía justo encima.
 *
 * Los totales tienen que leer los segmentos EFECTIVOS
 * (`lib/workouts/assignment-segments.ts`), es decir con el calentamiento / la
 * vuelta a la calma del coach ya sustituidos.
 */

/* -------------------------------------------------------------------------- */
/* Factories mínimas                                                          */
/* -------------------------------------------------------------------------- */

let nextId = 1;

function workout(opts: {
  discCode: string;
  durationSeconds?: number | null;
  volumeMeters?: number | null;
}): WorkoutSummary {
  const id = nextId++;
  return {
    id,
    description: `bloque ${id}`,
    block: {
      id,
      disc_code: opts.discCode,
      zone_code: "Z2",
      target_duration_seconds: opts.durationSeconds ?? null,
      target_volume_meters: opts.volumeMeters ?? null,
    },
  } as unknown as WorkoutSummary;
}

function segment(opts: {
  kind: SessionSegmentSummary["segment_kind"];
  position: number;
  discCode?: string;
  /** Duración/volumen DEL SEGMENTO (lo que manda si está). */
  durationSeconds?: number | null;
  volumeMeters?: number | null;
  /** Duración/volumen del BLOQUE de catálogo (el respaldo). */
  blockDurationSeconds?: number | null;
  blockVolumeMeters?: number | null;
  /** `true` → segmento sin workout enlazado (solo texto libre). */
  withoutWorkout?: boolean;
}): SessionSegmentSummary {
  return {
    id: `seg-${nextId++}`,
    position: opts.position,
    segment_kind: opts.kind,
    workout: opts.withoutWorkout
      ? null
      : workout({
          discCode: opts.discCode ?? "natacion",
          durationSeconds: opts.blockDurationSeconds,
          volumeMeters: opts.blockVolumeMeters,
        }),
    custom_description: null,
    duration_seconds: opts.durationSeconds ?? null,
    volume_meters: opts.volumeMeters ?? null,
    notes: null,
  };
}

function session(opts: {
  disciplineCode: string;
  segments: SessionSegmentSummary[];
}): SessionSummary {
  return {
    id: `sess-${nextId++}`,
    name: "Sesión",
    notes: null,
    // A propósito NO nulo: los totales NO deben usarlo (es la estimación
    // guardada de la sesión de catálogo, ciega a los overrides del coach).
    total_duration_estimate_s: 99999,
    discipline: { id: 1, code: opts.disciplineCode, name: opts.disciplineCode },
    segments: opts.segments,
  };
}

function assignment(partial: Partial<AssignmentRow>): AssignmentRow {
  return {
    id: `a-${nextId++}`,
    microcycle_id: "mc-1",
    scheduled_date: "2026-07-29",
    status: "planned",
    workout: null,
    session: null,
    ...partial,
  } as AssignmentRow;
}

/** Envuelve asignaciones sueltas en la forma mesociclo → microciclo. */
function plan(assignments: AssignmentRow[]): MesocycleRow[] {
  return [
    {
      id: "m-1",
      microcycles: [{ id: "mc-1", assignments }],
    } as unknown as MesocycleRow,
  ];
}

/* -------------------------------------------------------------------------- */

describe("assignmentLoad", () => {
  it("suma TODOS los segmentos de una sesión compuesta y la atribuye al disc_code del main", () => {
    const a = assignment({
      session: session({
        disciplineCode: "natacion",
        segments: [
          segment({ kind: "warmup", position: 0, durationSeconds: 600 }),
          segment({
            kind: "main",
            position: 1,
            discCode: "ciclismo",
            durationSeconds: 1800,
          }),
          segment({ kind: "cooldown", position: 2, durationSeconds: 300 }),
        ],
      }),
    });

    expect(assignmentLoad(a)).toEqual({
      code: "ciclismo",
      duration: 2700,
      volume: 0,
    });
  });

  it("cae al bloque de catálogo cuando el segmento no trae duración/volumen propios", () => {
    const a = assignment({
      session: session({
        disciplineCode: "natacion",
        segments: [
          segment({
            kind: "warmup",
            position: 0,
            blockVolumeMeters: 400,
            blockDurationSeconds: 480,
          }),
          segment({
            kind: "main",
            position: 1,
            volumeMeters: 2000,
            blockVolumeMeters: 9999, // el del segmento manda
            blockDurationSeconds: 2400,
          }),
        ],
      }),
    });

    expect(assignmentLoad(a)).toEqual({
      code: "natacion",
      duration: 2880,
      volume: 2400,
    });
  });

  it("usa los segmentos EFECTIVOS: el override de calentamiento del coach SUSTITUYE al de catálogo", () => {
    const a = assignment({
      session: session({
        disciplineCode: "natacion",
        segments: [
          segment({ kind: "warmup", position: 0, durationSeconds: 1200 }),
          segment({ kind: "main", position: 1, durationSeconds: 1800 }),
        ],
      }),
      override_warmup_session: session({
        disciplineCode: "natacion",
        segments: [segment({ kind: "warmup", position: 0, durationSeconds: 600 })],
      }),
    });

    // 600 (override) + 1800 (main), NUNCA 1200 + 600 + 1800.
    expect(assignmentLoad(a).duration).toBe(2400);
  });

  it("cae a la disciplina de la sesión cuando el main no tiene bloque de catálogo", () => {
    const a = assignment({
      session: session({
        disciplineCode: "carrera",
        segments: [
          segment({
            kind: "main",
            position: 0,
            durationSeconds: 3600,
            withoutWorkout: true,
          }),
        ],
      }),
    });

    expect(assignmentLoad(a)).toEqual({
      code: "carrera",
      duration: 3600,
      volume: 0,
    });
  });

  it("mantiene el comportamiento del workout suelto (sin sesión)", () => {
    const a = assignment({
      workout: workout({
        discCode: "carrera",
        durationSeconds: 2700,
        volumeMeters: 10000,
      }),
    });

    expect(assignmentLoad(a)).toEqual({
      code: "carrera",
      duration: 2700,
      volume: 10000,
    });
  });

  it("no atribuye nada cuando la asignación no tiene ni workout ni sesión", () => {
    expect(assignmentLoad(assignment({ custom_description: "rodaje libre" })))
      .toEqual({ code: null, duration: 0, volume: 0 });
  });
});

describe("computePlanTotals", () => {
  it("cuenta las sesiones compuestas junto a los workouts sueltos", () => {
    const totals = computePlanTotals(
      plan([
        // Sesión compuesta de natación: 600 + 1800 s y 400 + 2000 m.
        assignment({
          session: session({
            disciplineCode: "natacion",
            segments: [
              segment({
                kind: "warmup",
                position: 0,
                durationSeconds: 600,
                volumeMeters: 400,
              }),
              segment({
                kind: "main",
                position: 1,
                durationSeconds: 1800,
                volumeMeters: 2000,
              }),
            ],
          }),
        }),
        // Workout suelto de ciclismo.
        assignment({
          workout: workout({ discCode: "ciclismo", durationSeconds: 5400 }),
        }),
        // Asignación libre: no cuenta para ninguna disciplina.
        assignment({ custom_description: "descanso" }),
      ]),
    );

    expect(totals.totalSessions).toBe(2);
    expect(totals.totals.natacion).toEqual({
      duration: 2400,
      volume: 2400,
      sessions: 1,
    });
    expect(totals.totals.ciclismo).toEqual({
      duration: 5400,
      volume: 0,
      sessions: 1,
    });
    expect(totals.totals.carrera).toEqual({
      duration: 0,
      volume: 0,
      sessions: 0,
    });
  });

  it("ignora disciplinas fuera de las tres del triatlón (p.ej. gimnasio)", () => {
    const totals = computePlanTotals(
      plan([
        assignment({
          workout: workout({ discCode: "gimnasio", durationSeconds: 3600 }),
        }),
      ]),
    );

    expect(totals.totalSessions).toBe(0);
    expect(totals.totals.natacion.duration).toBe(0);
  });
});
