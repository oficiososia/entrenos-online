import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import {
  computePlanTotals,
  lineaDeSesiones,
  PlanTotals,
} from "./plan-totals";
import { totalesDeAsignaciones } from "@/lib/periodization/totales-por-disciplina";
import type {
  AssignmentRow,
  MesocycleRow,
  SessionSegmentSummary,
  SessionSummary,
  WorkoutSummary,
} from "@/lib/periodization/queries";
import {
  assignmentsToComplianceInput,
  computeMicrocycleCompliance,
} from "@/lib/methodologies/compliance";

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
 *
 * Y desde el 2026-08-29, la segunda mitad: el plan se juzga en HORAS (decisión
 * del entrenador), y las horas del catálogo están incompletas —la natación no
 * guarda duración en ningún bloque— así que lo que no se puede contar tiene que
 * DECIRSE, no sumarse como cero.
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

describe("la carga de una sesión compuesta (la cuenta única)", () => {
  it("suma los segmentos de una sesión compuesta, cada uno a SU disciplina", () => {
    const t = totalesDeAsignaciones([
      assignment({
        session: session({
          disciplineCode: "natacion",
          segments: [
            segment({ kind: "warmup", position: 0, durationSeconds: 600 }),
            segment({ kind: "main", position: 1, durationSeconds: 1800 }),
            segment({ kind: "cooldown", position: 2, durationSeconds: 300 }),
          ],
        }),
      }),
    ]);
    expect(t.natacion).toEqual({ duration: 2700, volume: 0, sessions: 1, sinDuracion: 0 });
  });

  it("cae al bloque de catálogo cuando el segmento no trae duración/volumen propios", () => {
    const t = totalesDeAsignaciones([
      assignment({
        session: session({
          disciplineCode: "natacion",
          segments: [
            segment({ kind: "warmup", position: 0, blockVolumeMeters: 400, blockDurationSeconds: 480 }),
            segment({
              kind: "main",
              position: 1,
              volumeMeters: 2000,
              blockVolumeMeters: 9999, // el del segmento manda
              blockDurationSeconds: 2400,
            }),
          ],
        }),
      }),
    ]);
    expect(t.natacion).toEqual({ duration: 2880, volume: 2400, sessions: 1, sinDuracion: 0 });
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
    expect(totalesDeAsignaciones([a]).natacion.duration).toBe(2400);
  });

  it("cae a la disciplina de la sesión cuando el segmento no tiene bloque de catálogo", () => {
    const t = totalesDeAsignaciones([
      assignment({
        session: session({
          disciplineCode: "carrera",
          segments: [segment({ kind: "main", position: 0, durationSeconds: 3600, withoutWorkout: true })],
        }),
      }),
    ]);
    expect(t.carrera).toEqual({ duration: 3600, volume: 0, sessions: 1, sinDuracion: 0 });
  });

  it("no atribuye nada cuando la asignación no tiene ni workout ni sesión", () => {
    expect(totalesDeAsignaciones([assignment({ custom_description: "rodaje libre" })]).sesionesTotales).toBe(0);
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
      sessions: 1,
      sinDuracion: 0,
    });
    expect(totals.totals.ciclismo).toEqual({
      duration: 5400,
      sessions: 1,
      sinDuracion: 0,
    });
    expect(totals.totals.carrera).toEqual({
      duration: 0,
      sessions: 0,
      sinDuracion: 0,
    });
    expect(totals.totalSinDuracion).toBe(0);
  });

  it("la fuerza (gimnasio) cuenta como sesión, nunca como horas", () => {
    const totals = computePlanTotals(
      plan([
        assignment({
          workout: workout({ discCode: "gimnasio", durationSeconds: 3600 }),
        }),
      ]),
    );

    expect(totals.fuerza).toBe(1);
    expect(totals.totalSessions).toBe(1);
    expect(totals.totalSinDuracion).toBe(0);
    expect(totals.totals.natacion.duration + totals.totals.ciclismo.duration + totals.totals.carrera.duration).toBe(0);
  });

  it("el total del plan es la suma de «Real N» de cada semana (misma cuenta)", () => {
    const semanas = [
      [
        assignment({ workout: workout({ discCode: "carrera", durationSeconds: 1800 }) }),
        assignment({ custom_description: "3 x 5 ~80% 1RM" }),
        assignment({ workout: workout({ discCode: "carrera", durationSeconds: 1800 }), generated_status: "pending" }),
      ],
      [assignment({ workout: workout({ discCode: "natacion", volumeMeters: 2000 }) }), assignment({ custom_description: "descanso" })],
    ];
    const mesos = [
      { id: "m-1", microcycles: semanas.map((assignments, i) => ({ id: `mc-${i}`, assignments })) } as unknown as MesocycleRow,
    ];
    const realPorSemana = semanas.map((s) => totalesDeAsignaciones(s).sesionesTotales);
    expect(realPorSemana).toEqual([2, 1]);
    expect(computePlanTotals(mesos).totalSessions).toBe(3);
  });
});

/* -------------------------------------------------------------------------- */
/* Lo que NO tiene duración se dice, no se suma como cero                       */
/* -------------------------------------------------------------------------- */

describe("las horas que faltan se declaran", () => {
  it("una asignación sin duración cuenta como sesión pero no como horas", () => {
    // El caso real: los 725 bloques de natación asignados tienen
    // `target_duration_seconds` NULL — el nado se mide en metros.
    const totals = computePlanTotals(
      plan([
        assignment({
          workout: workout({ discCode: "natacion", volumeMeters: 3000 }),
        }),
        assignment({
          workout: workout({ discCode: "natacion", volumeMeters: 2500 }),
        }),
      ]),
    );

    expect(totals.totals.natacion).toEqual({
      duration: 0,
      sessions: 2,
      sinDuracion: 2,
    });
    expect(totals.totalSessions).toBe(2);
    expect(totals.totalSinDuracion).toBe(2);
  });

  it("con mezcla, la suma de horas es de las que SÍ la traen", () => {
    const totals = computePlanTotals(
      plan([
        assignment({
          workout: workout({ discCode: "ciclismo", durationSeconds: 3600 }),
        }),
        assignment({
          workout: workout({ discCode: "ciclismo", durationSeconds: 1800 }),
        }),
        // Bici por «volumen»: sin duración, no aporta horas.
        assignment({
          workout: workout({ discCode: "ciclismo", volumeMeters: 10 }),
        }),
      ]),
    );

    expect(totals.totals.ciclismo).toEqual({
      duration: 5400,
      sessions: 3,
      sinDuracion: 1,
    });
  });

  it("el plan cuenta los huecos de las tres disciplinas juntas", () => {
    const totals = computePlanTotals(
      plan([
        assignment({ workout: workout({ discCode: "natacion", volumeMeters: 3000 }) }),
        assignment({ workout: workout({ discCode: "ciclismo", volumeMeters: 10 }) }),
        assignment({ workout: workout({ discCode: "carrera", durationSeconds: 2700 }) }),
      ]),
    );

    expect(totals.totalSessions).toBe(3);
    expect(totals.totalSinDuracion).toBe(2);
  });
});

describe("lineaDeSesiones", () => {
  it("sin huecos dice solo cuántas son", () => {
    expect(lineaDeSesiones({ duration: 3600, sessions: 78, sinDuracion: 0 })).toBe(
      "78 ses",
    );
  });

  it("con TODAS sin duración lo dice con esas palabras, no con un cero", () => {
    // Ésta es la casilla de natación de un plan real: 74 sesiones, 141 km, y
    // ni un segundo guardado. Antes ponía «—» encima de «141km» y nadie sabía
    // si el plan tenía nado o no.
    expect(lineaDeSesiones({ duration: 0, sessions: 74, sinDuracion: 74 })).toBe(
      "74 ses · sin duración",
    );
  });

  it("con algunas sin duración dice cuántas", () => {
    expect(lineaDeSesiones({ duration: 368220, sessions: 84, sinDuracion: 20 })).toBe(
      "84 ses · 20 sin duración",
    );
  });

  it("una disciplina que el plan no toca no inventa un aviso", () => {
    expect(lineaDeSesiones({ duration: 0, sessions: 0, sinDuracion: 0 })).toBe(
      "0 ses",
    );
  });
});

/* -------------------------------------------------------------------------- */
/* La pantalla                                                                 */
/* -------------------------------------------------------------------------- */

describe("PlanTotals — lo que ve el entrenador", () => {
  /** El plan «IM ancla», en pequeño: nado sin duración, bici y carrera con ella. */
  function planReal() {
    return plan([
      assignment({ workout: workout({ discCode: "natacion", volumeMeters: 141000 }) }),
      assignment({ workout: workout({ discCode: "ciclismo", durationSeconds: 7200 }) }),
      assignment({ workout: workout({ discCode: "carrera", durationSeconds: 3600 }) }),
    ]);
  }

  it("NO pinta distancia en ningún sitio", () => {
    render(<PlanTotals mesocycles={planReal()} />);
    const texto = document.body.textContent ?? "";
    // Ni «141km» (lo de antes) ni «141.000 m» (lo que habría salido con
    // `formatVolume` en metros crudos). El plan se juzga en horas.
    expect(texto).not.toContain("km");
    expect(texto).not.toContain("141");
  });

  it("pinta las horas de lo que sí está medido", () => {
    render(<PlanTotals mesocycles={planReal()} />);
    expect(screen.getByText("2h")).toBeTruthy();
    expect(screen.getByText("1h")).toBeTruthy();
  });

  it("dice qué no cuenta horas, en vez de dejar un cero mudo", () => {
    render(<PlanTotals mesocycles={planReal()} />);
    expect(screen.getByText("1 ses · sin duración")).toBeTruthy();
    expect(screen.getByText(/sin duración, que no suman horas/)).toBeTruthy();
  });

  it("con el plan entero medido no se pinta ningún aviso", () => {
    render(
      <PlanTotals
        mesocycles={plan([
          assignment({ workout: workout({ discCode: "carrera", durationSeconds: 3600 }) }),
        ])}
      />,
    );
    expect(screen.queryByText(/sin duración/)).toBeNull();
    expect(screen.getByText("1 ses")).toBeTruthy();
  });
});

/* -------------------------------------------------------------------------- */
/* LA COLUMNA QUE MANDA — y el empate con el panel de Cumplimiento            */
/* -------------------------------------------------------------------------- */

/**
 * La semana testigo: «IM ancla · batería itv1diff», microciclo del 2-feb-2026.
 * Sus siete sesiones medidas en tiempo, con las dos columnas tal y como están
 * en la base. El jueves 5 y el sábado 7 traen duración de PLAN distinta de la
 * del catálogo; las otras cinco la heredan.
 *
 *   catálogo  1.680 + 3.900 + 2.640 + 12.480 + 1.680 + 6.240 + 7.860 = 36.480 s
 *   plan      1.680 + 3.900 + 2.640 + 10.800 + 1.680 + 4.800 + 7.860 = 33.360 s
 *
 * En pantalla, 10h 08' contra 9h 16'. Esa era la contradicción: la rejilla del
 * calendario sumaba lo primero y el panel de Cumplimiento de al lado lo
 * segundo. Este test fija que las dos superficies leen la MISMA columna.
 */
const SEMANA_2_FEB: Array<{
  disc: string;
  catalogo: number;
  plan?: number;
}> = [
  { disc: "ciclismo", catalogo: 1680 },
  { disc: "ciclismo", catalogo: 3900 },
  { disc: "carrera", catalogo: 2640 },
  { disc: "ciclismo", catalogo: 12480, plan: 10800 }, // jueves 5 — 3h28' vs 3h00'
  { disc: "carrera", catalogo: 1680 },
  { disc: "carrera", catalogo: 6240, plan: 4800 },
  { disc: "ciclismo", catalogo: 7860 },
];

function semanaTestigo(): AssignmentRow[] {
  return SEMANA_2_FEB.map((s) =>
    assignment({
      workout: workout({ discCode: s.disc, durationSeconds: s.catalogo }),
      planned_duration_s: s.plan ?? null,
    }),
  );
}

describe("la duración del PLAN manda sobre la del catálogo", () => {
  it("una asignación con `planned_duration_s` no suma la del catálogo", () => {
    const a = assignment({
      workout: workout({ discCode: "ciclismo", durationSeconds: 12480 }),
      planned_duration_s: 10800,
    });
    expect(totalesDeAsignaciones([a]).ciclismo.duration).toBe(10800);
  });

  it("sin `planned_duration_s` hereda la del catálogo (sin regresión)", () => {
    const a = assignment({
      workout: workout({ discCode: "ciclismo", durationSeconds: 12480 }),
    });
    expect(totalesDeAsignaciones([a]).ciclismo.duration).toBe(12480);
  });

  it("los Totales dan lo mismo que el panel de Cumplimiento para la misma semana", () => {
    const { totals } = computePlanTotals(plan(semanaTestigo()));
    const sumaDeTotales = totals.ciclismo.duration + totals.carrera.duration;

    // El mismo microciclo, medido por `computeMicrocycleCompliance` — que ya
    // leía la columna buena y por eso daba 9h 16' cuando la rejilla daba 10h 08'.
    const compliance = computeMicrocycleCompliance(
      "mc-1",
      [],
      assignmentsToComplianceInput(semanaTestigo()),
    );

    expect(sumaDeTotales).toBe(33_360); // 9h 16'
    expect(compliance.total_planned_seconds).toBe(sumaDeTotales);
  });
});
