import { describe, it, expect } from "vitest";

import {
  CALENDAR_DRIFT_TOLERANCE_MS,
  classifyMicrocycleDrift,
  detectCalendarDrift,
  type DriftAssignmentInput,
} from "./calendar-drift";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

const T0 = Date.parse("2026-07-27T14:35:53.000Z");
const at = (offsetMs: number): string => new Date(T0 + offsetMs).toISOString();

/** Fila TAL CUAL la escribe el motor: workout de catálogo + carga por sesión. */
function engineRow(createdAt: string, over: Partial<DriftAssignmentInput> = {}): DriftAssignmentInput {
  return {
    created_at: createdAt,
    workout_id: 1234,
    session_id: null,
    scheduled_time: null,
    custom_description: null,
    planned_tss: 61.5,
    generated_status: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    ...over,
  };
}

describe("classifyMicrocycleDrift — ¿el calendario va por detrás de la foto?", () => {
  it("sin rejilla (fotoUpdatedAt null) NO hay desfase: no hay foto contra la que compararse", () => {
    const d = classifyMicrocycleDrift({
      microcycleId: "m1",
      weekStart: "2026-10-19",
      fotoUpdatedAt: null,
      assignments: [engineRow(at(-999_999))],
    });
    expect(d.stale).toBe(false);
  });

  it("la foto movida DESPUÉS del calendario es desfase (el caso del coach que edita una celda de zona)", () => {
    const d = classifyMicrocycleDrift({
      microcycleId: "m1",
      weekStart: "2026-10-19",
      // el coach subió una sesión de Z4 diez minutos después del último rellenado
      fotoUpdatedAt: at(600_000),
      assignments: [engineRow(at(0)), engineRow(at(0))],
    });
    expect(d.stale).toBe(true);
    expect(d.replaceableCount).toBe(2);
  });

  it("el calendario derivado DESPUÉS de la foto está al día (lo normal tras un Regenerar correcto)", () => {
    // Caso real medido en el plan QA: rejilla 14:35:53, asignaciones 14:35:59.
    const d = classifyMicrocycleDrift({
      microcycleId: "m1",
      weekStart: "2026-10-19",
      fotoUpdatedAt: at(0),
      assignments: [engineRow(at(6_713))],
    });
    expect(d.stale).toBe(false);
  });

  it("una diferencia dentro de la tolerancia NO es desfase (reloj de la app vs reloj de la BD)", () => {
    const d = classifyMicrocycleDrift({
      microcycleId: "m1",
      weekStart: null,
      fotoUpdatedAt: at(CALENDAR_DRIFT_TOLERANCE_MS - 1),
      assignments: [engineRow(at(0))],
    });
    expect(d.stale).toBe(false);
  });

  it("justo por encima de la tolerancia SÍ es desfase", () => {
    const d = classifyMicrocycleDrift({
      microcycleId: "m1",
      weekStart: null,
      fotoUpdatedAt: at(CALENDAR_DRIFT_TOLERANCE_MS + 1),
      assignments: [engineRow(at(0))],
    });
    expect(d.stale).toBe(true);
  });

  it("manda la asignación MÁS NUEVA del motor: una fila vieja no arrastra a la semana entera", () => {
    const d = classifyMicrocycleDrift({
      microcycleId: "m1",
      weekStart: null,
      fotoUpdatedAt: at(0),
      assignments: [engineRow(at(-3_600_000)), engineRow(at(30_000))],
    });
    expect(d.stale).toBe(false);
  });

  it("semana con rejilla y CERO asignaciones: nunca se derivó → hay que ofrecerlo", () => {
    const d = classifyMicrocycleDrift({
      microcycleId: "m1",
      weekStart: "2026-10-19",
      fotoUpdatedAt: at(0),
      assignments: [],
    });
    expect(d.stale).toBe(true);
    expect(d.replaceableCount).toBe(0);
  });

  it("semana escrita ENTERA por el coach (sin nada del motor) NO se propone rehacer", () => {
    const d = classifyMicrocycleDrift({
      microcycleId: "m1",
      weekStart: "2026-10-19",
      fotoUpdatedAt: at(600_000),
      assignments: [
        // sesión de biblioteca asignada a mano
        engineRow(at(-10_000), { workout_id: null, session_id: "sess-1", planned_tss: null }),
        // entreno de catálogo puesto a mano (sin carga por sesión: la firma de assignWorkout)
        engineRow(at(-10_000), { planned_tss: null }),
      ],
    });
    expect(d.stale).toBe(false);
    expect(d.replaceableCount).toBe(0);
    expect(d.protectedCount).toBe(2);
  });
});

describe("classifyMicrocycleDrift — propiedad: qué es seguro de reemplazar y qué no", () => {
  const fotoNueva = at(600_000);
  const viejo = at(0);

  const cases: Array<[string, Partial<DriftAssignmentInput>]> = [
    ["fuerza / texto libre del coach (workout_id null)", { workout_id: null }],
    ["sesión de biblioteca (session_id)", { session_id: "sess-1" }],
    ["alguien le puso hora (scheduled_time)", { scheduled_time: "07:30:00" }],
    ["calentamiento sustituido (override_warmup)", { override_warmup_session_id: "s-w" }],
    ["vuelta a la calma sustituida (override_cooldown)", { override_cooldown_session_id: "s-c" }],
    ["nota escrita por una persona", { custom_description: "Cambiado: hoy toca rodar suave" }],
    ["ya ACEPTADA en la cola Por validar", { generated_status: "accepted" }],
    ["ya RECHAZADA en la cola Por validar", { generated_status: "rejected" }],
    ["sin carga por sesión (firma de assignWorkout / semana duplicada)", { planned_tss: null }],
  ];

  for (const [label, over] of cases) {
    it(`NO se reemplaza: ${label}`, () => {
      const d = classifyMicrocycleDrift({
        microcycleId: "m1",
        weekStart: null,
        fotoUpdatedAt: fotoNueva,
        assignments: [engineRow(viejo, over)],
      });
      expect(d.replaceableCount).toBe(0);
      expect(d.protectedCount).toBe(1);
      // Toda la semana es ajena → no se le propone nada.
      expect(d.stale).toBe(false);
    });
  }

  it("SÍ se reemplaza: fila del motor generada y aún pendiente de validar", () => {
    const d = classifyMicrocycleDrift({
      microcycleId: "m1",
      weekStart: null,
      fotoUpdatedAt: fotoNueva,
      assignments: [
        engineRow(viejo, {
          generated_status: "pending",
          custom_description: "⚙ GENERADO: adaptado de Z2 para Z3 — pendiente de validación del coach",
        }),
      ],
    });
    expect(d.replaceableCount).toBe(1);
    expect(d.protectedCount).toBe(0);
    expect(d.stale).toBe(true);
  });

  it("una semana MIXTA se propone: se rehace lo del motor y lo del coach sobrevive", () => {
    const d = classifyMicrocycleDrift({
      microcycleId: "m1",
      weekStart: null,
      fotoUpdatedAt: fotoNueva,
      assignments: [
        engineRow(viejo),
        engineRow(viejo),
        engineRow(viejo, { workout_id: null }), // fuerza
        engineRow(viejo, { session_id: "sess-1" }), // asignada a mano
      ],
    });
    expect(d.stale).toBe(true);
    expect(d.replaceableCount).toBe(2);
    expect(d.protectedCount).toBe(2);
  });
});

describe("detectCalendarDrift — agregado del plan", () => {
  it("solo cuenta las semanas desfasadas, y solo sus filas reemplazables", () => {
    const drift = detectCalendarDrift([
      // al día
      {
        microcycleId: "ok",
        weekStart: "2026-10-19",
        fotoUpdatedAt: at(0),
        assignments: [engineRow(at(10_000)), engineRow(at(10_000))],
      },
      // desfasada, 3 del motor
      {
        microcycleId: "vieja",
        weekStart: "2026-10-26",
        fotoUpdatedAt: at(600_000),
        assignments: [engineRow(at(0)), engineRow(at(0)), engineRow(at(0))],
      },
      // desfasada, 1 del motor + 1 protegida
      {
        microcycleId: "mixta",
        weekStart: "2026-11-02",
        fotoUpdatedAt: at(600_000),
        assignments: [engineRow(at(0)), engineRow(at(0), { session_id: "s" })],
      },
      // sin rejilla
      {
        microcycleId: "sin-foto",
        weekStart: "2026-11-09",
        fotoUpdatedAt: null,
        assignments: [],
      },
    ]);

    expect(drift.staleMicrocycleIds).toEqual(["vieja", "mixta"]);
    expect(drift.replaceableInStale).toBe(4);
    expect(drift.weeks).toHaveLength(4);
  });

  it("plan entero al día → nada que proponer", () => {
    const drift = detectCalendarDrift([
      { microcycleId: "a", weekStart: null, fotoUpdatedAt: at(0), assignments: [engineRow(at(1_000))] },
      { microcycleId: "b", weekStart: null, fotoUpdatedAt: at(0), assignments: [engineRow(at(2_000))] },
    ]);
    expect(drift.staleMicrocycleIds).toEqual([]);
    expect(drift.replaceableInStale).toBe(0);
  });
});
