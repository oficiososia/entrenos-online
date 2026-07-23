import { describe, expect, it } from "vitest";

import { assignmentEffectiveSegments } from "./assignment-segments";
import type {
  AssignmentRow,
  SessionSegmentSummary,
  SessionSummary,
} from "@/lib/periodization/queries";

/**
 * Adaptador `AssignmentRow` → segmentos efectivos. La mecánica de sustitución
 * está probada a fondo en `effective-segments.test.ts`; aquí se prueba el
 * PUENTE: que lea las dos piezas de override de la asignación y que devuelva
 * `[]` cuando no hay sesión (workout suelto / entrenamiento libre), para que
 * los llamantes (tarjeta del calendario, sheet de detalle, panel de
 * cumplimiento, tags fisiológicos) puedan iterar sin ramificar.
 */

function seg(
  id: string,
  kind: SessionSegmentSummary["segment_kind"],
  position: number,
): SessionSegmentSummary {
  return {
    id,
    position,
    segment_kind: kind,
    workout: null,
    custom_description: id,
    duration_seconds: null,
    volume_meters: null,
    notes: null,
  };
}

function session(segments: SessionSegmentSummary[]): SessionSummary {
  return {
    id: "s1",
    name: "Sesión",
    notes: null,
    total_duration_estimate_s: null,
    discipline: { id: 1, code: "natacion", name: "Natación" },
    segments,
  };
}

const BASE = () =>
  session([seg("wu", "warmup", 0), seg("main", "main", 1), seg("cd", "cooldown", 2)]);

function assignment(over: Partial<AssignmentRow> = {}): AssignmentRow {
  return {
    id: "a1",
    microcycle_id: "mc1",
    scheduled_date: "2026-01-05",
    scheduled_time: null,
    workout_id: null,
    session_id: "s1",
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
    session: BASE(),
    ...over,
  } as AssignmentRow;
}

describe("assignmentEffectiveSegments", () => {
  it("sin sesión → [] (workout suelto o entrenamiento libre)", () => {
    expect(assignmentEffectiveSegments(assignment({ session: null }))).toEqual([]);
  });

  it("sin overrides → los segmentos de la sesión, ordenados", () => {
    const eff = assignmentEffectiveSegments(assignment());
    expect(eff.map((s) => s.id)).toEqual(["wu", "main", "cd"]);
  });

  it("con override de calentamiento → sustituye (nunca dos calentamientos)", () => {
    const eff = assignmentEffectiveSegments(
      assignment({
        override_warmup_session_id: "ov",
        override_warmup_session: session([seg("wu-ov", "warmup", 0)]),
      }),
    );
    expect(eff.map((s) => s.id)).toEqual(["wu-ov", "main", "cd"]);
    expect(eff.filter((s) => s.segment_kind === "warmup")).toHaveLength(1);
    // `position` renumerada: los segmentos del override venían de OTRA sesión.
    expect(eff.map((s) => s.position)).toEqual([0, 1, 2]);
  });

  it("con override de vuelta a la calma → sustituye solo esa", () => {
    const eff = assignmentEffectiveSegments(
      assignment({
        override_cooldown_session_id: "ov",
        override_cooldown_session: session([seg("cd-ov", "cooldown", 0)]),
      }),
    );
    expect(eff.map((s) => s.id)).toEqual(["wu", "main", "cd-ov"]);
  });

  it("los dos overrides a la vez son independientes", () => {
    const eff = assignmentEffectiveSegments(
      assignment({
        override_warmup_session_id: "ov1",
        override_warmup_session: session([seg("wu-ov", "warmup", 0)]),
        override_cooldown_session_id: "ov2",
        override_cooldown_session: session([seg("cd-ov", "cooldown", 0)]),
      }),
    );
    expect(eff.map((s) => s.id)).toEqual(["wu-ov", "main", "cd-ov"]);
  });

  it("override vaciado (pieza sin segmentos) elimina el calentamiento", () => {
    const eff = assignmentEffectiveSegments(
      assignment({
        override_warmup_session_id: "ov",
        override_warmup_session: session([]),
      }),
    );
    expect(eff.map((s) => s.id)).toEqual(["main", "cd"]);
  });

  it("`undefined` en las piezas (fila parcial) se trata como 'sin override'", () => {
    const a = assignment();
    delete (a as Partial<AssignmentRow>).override_warmup_session;
    delete (a as Partial<AssignmentRow>).override_cooldown_session;
    expect(assignmentEffectiveSegments(a).map((s) => s.id)).toEqual([
      "wu",
      "main",
      "cd",
    ]);
  });
});
