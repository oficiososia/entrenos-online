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

/* ==========================================================================
 * RAMPA GARANTIZADA activada en el path de RENDER/ANÁLISIS del plan.
 *
 * A diferencia de los tests de arriba (segmentos "pelados" sin zona → la rampa
 * no puede razonar y no toca nada), aquí los segmentos traen la zona DECLARADA
 * del bloque (`workout.block.zone_code`). Con eso `assignmentEffectiveSegments`
 * activa la rampa: main Z4+ ⇒ puente; main sin nada suave ⇒ piso; main Z5+ con
 * cooldown en seco ⇒ bajada. Todo determinista (mismo bloque ⇒ mismo puente).
 * ======================================================================== */

/** Segmento con zona DECLARADA en el bloque (lo que la rampa lee). */
function zoneSeg(
  id: string,
  kind: SessionSegmentSummary["segment_kind"],
  position: number,
  zone: string,
): SessionSegmentSummary {
  return {
    id,
    position,
    segment_kind: kind,
    workout: {
      id: 1,
      description: id,
      variation_index: 0,
      structure: null,
      block: {
        id: 1,
        target_duration_seconds: 600,
        target_volume_meters: null,
        progression_rules: null,
        default_warmup_session_id: null,
        default_cooldown_session_id: null,
        disc_code: "natacion",
        zone_code: zone,
        obj_code: "",
        obj_name: "",
        level_n: 0,
      },
    },
    custom_description: null,
    duration_seconds: 600,
    volume_meters: null,
    notes: null,
  };
}

const AUTO = "auto-ramp";

describe("assignmentEffectiveSegments — rampa activada por zona del main", () => {
  it("main Z4 con warmup Z1 → inserta un PUENTE (auto-ramp) antes del main", () => {
    const a = assignment({
      session: session([
        zoneSeg("wu", "warmup", 0, "Z1"),
        zoneSeg("main", "main", 1, "Z4"),
        zoneSeg("cd", "cooldown", 2, "Z1"),
      ]),
    });
    const eff = assignmentEffectiveSegments(a);

    const autos = eff.filter((s) => s.source === AUTO);
    expect(autos).toHaveLength(1);
    const bridge = autos[0];
    expect(bridge.segment_kind).toBe("warmup");
    // El puente toca Z3 y Z4 (activación hacia la zona del main).
    const zones = bridge.structure?.steps.map((st) => st.target?.zone) ?? [];
    expect(zones).toContain("Z3");
    expect(zones).toContain("Z4");
    // Va justo antes del main y el warmup real sigue ahí (aditivo).
    const bridgeIdx = eff.findIndex((s) => s.source === AUTO);
    const mainIdx = eff.findIndex((s) => s.id === "main");
    expect(bridgeIdx).toBeLessThan(mainIdx);
    expect(eff.some((s) => s.id === "wu")).toBe(true);
    // El sintético es honesto: sin workout, id propio, rótulo con la zona.
    expect(bridge.workout).toBeNull();
    expect(bridge.id).not.toBe("wu");
    expect(bridge.custom_description).toMatch(/Puente/i);
  });

  it("main Z2 fácil → NO toca nada (regresión: mismos ids, sin auto-ramp)", () => {
    const a = assignment({
      session: session([
        zoneSeg("wu", "warmup", 0, "Z1"),
        zoneSeg("main", "main", 1, "Z2"),
        zoneSeg("cd", "cooldown", 2, "Z1"),
      ]),
    });
    const eff = assignmentEffectiveSegments(a);
    expect(eff.some((s) => s.source === AUTO)).toBe(false);
    expect(eff.map((s) => s.id)).toEqual(["wu", "main", "cd"]);
  });

  it("main Z6 con cooldown en seco (Z4) → puente + bajada de cooldown", () => {
    const a = assignment({
      session: session([
        zoneSeg("wu", "warmup", 0, "Z1"),
        zoneSeg("main", "main", 1, "Z6"),
        zoneSeg("cd", "cooldown", 2, "Z4"),
      ]),
    });
    const eff = assignmentEffectiveSegments(a);
    expect(eff.filter((s) => s.source === AUTO && s.segment_kind === "warmup")).toHaveLength(1);
    const autoCd = eff.filter((s) => s.source === AUTO && s.segment_kind === "cooldown");
    expect(autoCd).toHaveLength(1);
    // La bajada va al final.
    expect(eff[eff.length - 1].source).toBe(AUTO);
    expect(eff[eff.length - 1].segment_kind).toBe("cooldown");
  });

  it("es DETERMINISTA: el mismo bloque produce el MISMO puente cada vez", () => {
    const build = () =>
      assignment({
        session: session([
          zoneSeg("wu", "warmup", 0, "Z1"),
          zoneSeg("main", "main", 1, "Z5"),
          zoneSeg("cd", "cooldown", 2, "Z1"),
        ]),
      });
    const shape = (a: AssignmentRow) =>
      assignmentEffectiveSegments(a).map((s) => ({
        kind: s.segment_kind,
        auto: s.source === AUTO,
        zones: s.structure?.steps.map((st) => st.target?.zone) ?? null,
        dur: s.duration_seconds,
        vol: s.volume_meters,
      }));
    // Dos ensamblados del mismo bloque (dos "semanas") → estructura idéntica.
    expect(shape(build())).toEqual(shape(build()));
  });

  it("idempotente: re-ensamblar sobre segmentos ya efectivos no duplica el puente", () => {
    const a = assignment({
      session: session([
        zoneSeg("wu", "warmup", 0, "Z1"),
        zoneSeg("main", "main", 1, "Z5"),
        zoneSeg("cd", "cooldown", 2, "Z1"),
      ]),
    });
    const once = assignmentEffectiveSegments(a);
    const twice = assignmentEffectiveSegments({
      session: { ...a.session!, segments: once },
      override_warmup_session: null,
      override_cooldown_session: null,
    });
    const autoCount = (segs: SessionSegmentSummary[]) =>
      segs.filter((s) => s.source === AUTO).length;
    expect(autoCount(twice)).toBe(autoCount(once));
  });
});
