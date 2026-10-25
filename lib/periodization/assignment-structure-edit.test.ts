/**
 * Tests de la lógica PURA de copy-on-write de la edición de asignaciones
 * (assignment-structure-edit.ts).
 *
 * El test más importante es el de CONTRATO con el motor: la asignación
 * editada, con el patch que emite este módulo, debe dejar de ser "del motor"
 * según el predicado REAL `isEngineSeededAssignment` (assign-catalog-workouts.ts)
 * — no según una copia local del criterio. Si alguien cambia ese predicado y
 * rompe la protección, este test lo delata.
 */

import { describe, expect, it } from "vitest";

import {
  ASSIGNMENT_EDIT_PROTECTION_STATUS,
  buildAssignmentEditPatch,
  buildCoachCopyWorkoutInsert,
  buildCoachCopyWorkoutUpdate,
  decideEditVehicle,
  derivePlannedDurationS,
  describeEditedStructure,
  isCoachEditedCopy,
} from "./assignment-structure-edit";
import { isEngineSeededAssignment } from "./assign-catalog-workouts";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import { isValidStructure } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

/** 10x4'Z4 r=1'30" (carrera) — misma composición que el fixture del parser. */
const TIME_STRUCTURE: WorkoutStructure = {
  version: 1,
  steps: [
    {
      type: "repeat",
      reps: 10,
      children: [
        { type: "interval", duration_s: 240, target: { zone: "Z4" } },
        { type: "rest", duration_s: 90 },
      ],
    },
  ],
};

/** 10x100z6 (natación) — medido en metros: la duración NO es derivable. */
const METERS_STRUCTURE: WorkoutStructure = {
  version: 1,
  steps: [
    {
      type: "repeat",
      reps: 10,
      children: [{ type: "interval", distance_m: 100, target: { zone: "Z6" } }],
    },
  ],
};

const CATALOG_WORKOUT = {
  id: 501,
  block_id: 42,
  source: null,
  parent_workout_id: null,
};

const COACH_COPY = {
  id: 900,
  block_id: 42,
  source: "coach",
  parent_workout_id: 501,
};

/* -------------------------------------------------------------------------- */
/* isCoachEditedCopy                                                          */
/* -------------------------------------------------------------------------- */

describe("isCoachEditedCopy", () => {
  it("reconoce la copia: source='coach' + parent_workout_id", () => {
    expect(isCoachEditedCopy(COACH_COPY)).toBe(true);
  });

  it("un workout de catálogo (source null, sin padre) NO es copia", () => {
    expect(isCoachEditedCopy(CATALOG_WORKOUT)).toBe(false);
  });

  it("una variación del copiloto (llm_variation con padre) NO es copia del coach", () => {
    expect(
      isCoachEditedCopy({ source: "llm_variation", parent_workout_id: 501 }),
    ).toBe(false);
  });

  it("una pieza creada a mano en biblioteca (source='coach' SIN padre) NO es copia", () => {
    expect(isCoachEditedCopy({ source: "coach", parent_workout_id: null })).toBe(false);
  });

  it("reconoce TAMBIÉN el valor nuevo coach_authored", () => {
    expect(
      isCoachEditedCopy({ source: "coach_authored", parent_workout_id: 501 }),
    ).toBe(true);
  });

  it("sigue reconociendo el valor HEREDADO 'coach' — si no, cada edición de una copia vieja crearía otra copia", () => {
    // Regresión concreta: al cambiar COACH_COPY_SOURCE de 'coach' a
    // 'coach_authored', este reconocedor dejó de ver las copias ya escritas y
    // el vehículo pasó de "update-in-place" a "fork" — filas duplicadas en
    // silencio en cada guardado.
    expect(isCoachEditedCopy({ source: "coach", parent_workout_id: 501 })).toBe(true);
  });

  it("una derivada de otro nivel que él reescribió NO es una copia (su padre vive en otro bloque)", () => {
    const reescrita = { source: "coach_authored", parent_workout_id: 501, block_id: 7 };
    expect(isCoachEditedCopy({ ...reescrita, parent_block_id: 9 })).toBe(false);
    // Sin poder leer el bloque del padre: fork, el lado seguro.
    expect(isCoachEditedCopy({ ...reescrita, parent_block_id: null })).toBe(false);
    // La copia de verdad: el padre en su mismo bloque.
    expect(isCoachEditedCopy({ ...reescrita, parent_block_id: 7 })).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* decideEditVehicle                                                          */
/* -------------------------------------------------------------------------- */

describe("decideEditVehicle", () => {
  it("workout de catálogo → fork (jamás se muta lo compartido)", () => {
    expect(decideEditVehicle(CATALOG_WORKOUT, 0)).toEqual({
      kind: "fork",
      parentWorkoutId: 501,
      blockId: 42,
    });
  });

  it("copia propia referenciada SOLO por esta asignación → update en sitio", () => {
    expect(decideEditVehicle(COACH_COPY, 0)).toEqual({
      kind: "update-in-place",
      workoutId: 900,
    });
  });

  it("copia propia referenciada por OTRA asignación (semana duplicada) → fork otra vez", () => {
    expect(decideEditVehicle(COACH_COPY, 1)).toEqual({
      kind: "fork",
      parentWorkoutId: 900,
      blockId: 42,
    });
  });

  it("si el conteo de referencias falló (null) → fork, el lado seguro", () => {
    expect(decideEditVehicle(COACH_COPY, null).kind).toBe("fork");
  });

  it("una variación llm_variation nunca se edita en sitio aunque nadie más la use", () => {
    expect(
      decideEditVehicle(
        { id: 700, block_id: 42, source: "llm_variation", parent_workout_id: 501 },
        0,
      ).kind,
    ).toBe("fork");
  });
});

/* -------------------------------------------------------------------------- */
/* Payloads de workouts                                                       */
/* -------------------------------------------------------------------------- */

describe("buildCoachCopyWorkoutInsert", () => {
  const row = buildCoachCopyWorkoutInsert({
    blockId: 42,
    variationIndex: 11,
    parentWorkoutId: 501,
    structure: TIME_STRUCTURE,
    disciplineCode: "carrera",
    fallbackDescription: "10x4'Z4 r=1'30\"",
  });

  it("lleva el linaje y las protecciones de la copia", () => {
    expect(row.block_id).toBe(42);
    expect(row.variation_index).toBe(11);
    expect(row.parent_workout_id).toBe(501);
    expect(row.source).toBe("coach_authored");
    expect(row.peldano_locked).toBe(true);
    expect(row.structure_status).toBe("manual");
  });

  it("la structure que persiste es un árbol VÁLIDO (guard del repo)", () => {
    expect(isValidStructure(row.structure)).toBe(true);
  });

  it("recalcula las métricas de dureza (nunca stale) — timestamp SIEMPRE fijado", () => {
    expect(row.metrics_computed_at).toBeTruthy();
    // Estructura por tiempo con zona → medible: dureza presente.
    expect(row.hardness).not.toBeNull();
    expect(row.measure_unit).toBe("s");
  });

  it("regenera la descripción desde la estructura (stringify, no texto viejo)", () => {
    expect(row.description.length).toBeGreaterThan(0);
    expect(row.description).toContain("10x");
    expect(row.description).toContain("Z4");
  });
});

describe("buildCoachCopyWorkoutUpdate", () => {
  const patch = buildCoachCopyWorkoutUpdate({
    structure: METERS_STRUCTURE,
    disciplineCode: "natacion",
    fallbackDescription: "10x100z6",
  });

  it("NO toca linaje ni colocación (solo contenido + derivadas)", () => {
    const keys = Object.keys(patch).sort();
    expect(keys).not.toContain("source");
    expect(keys).not.toContain("parent_workout_id");
    expect(keys).not.toContain("peldano_locked");
    expect(keys).not.toContain("variation_index");
    expect(keys).not.toContain("block_id");
    expect(patch.structure_status).toBe("manual");
    expect(patch.metrics_computed_at).toBeTruthy();
  });
});

describe("describeEditedStructure", () => {
  it("una rampa se describe con la notación del repo (stringify, no fallback)", () => {
    const rampOnly: WorkoutStructure = {
      version: 1,
      steps: [{ type: "ramp", ramp_from: { zone: "Z2" }, ramp_to: { zone: "Z5" } }],
    };
    expect(describeEditedStructure(rampOnly, "ciclismo", "viejo")).toBe(
      "progresivo Z2 a Z5",
    );
  });

  it("cae a la descripción original si el stringify no produce texto", () => {
    // Defensivo (NOT NULL de workouts.description): la action rechaza steps
    // vacíos antes de llegar aquí, pero la función pura no puede asumirlo.
    const empty: WorkoutStructure = { version: 1, steps: [] };
    expect(describeEditedStructure(empty, "ciclismo", "20' progresivo")).toBe(
      "20' progresivo",
    );
  });

  it("y a un texto fijo si tampoco hay descripción original", () => {
    const empty: WorkoutStructure = { version: 1, steps: [] };
    expect(describeEditedStructure(empty, "ciclismo", "  ")).toBe(
      "Estructura editada por el coach",
    );
  });
});

/* -------------------------------------------------------------------------- */
/* derivePlannedDurationS                                                     */
/* -------------------------------------------------------------------------- */

describe("derivePlannedDurationS", () => {
  it("estructura por tiempo → suma total (trabajo + descansos)", () => {
    // 10 × (240 + 90) = 3300 s
    expect(derivePlannedDurationS(TIME_STRUCTURE)).toBe(3300);
  });

  it("estructura por metros → null (manda el target del catálogo)", () => {
    expect(derivePlannedDurationS(METERS_STRUCTURE)).toBe(null);
  });

  it("estructura mixta (metros + tiempo) → null: la suma parcial mentiría", () => {
    const mixed: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 400, target: { zone: "Z4" } },
        { type: "rest", duration_s: 60 },
      ],
    };
    expect(derivePlannedDurationS(mixed)).toBe(null);
  });
});

/* -------------------------------------------------------------------------- */
/* buildAssignmentEditPatch — contrato con el motor                           */
/* -------------------------------------------------------------------------- */

describe("buildAssignmentEditPatch", () => {
  it("fork: keys EXACTAS {workout_id, planned_duration_s, generated_status} — todo lo demás se preserva por construcción", () => {
    const patch = buildAssignmentEditPatch({
      structure: TIME_STRUCTURE,
      newWorkoutId: 901,
    });
    expect(Object.keys(patch).sort()).toEqual([
      "generated_status",
      "planned_duration_s",
      "workout_id",
    ]);
    expect(patch.workout_id).toBe(901);
    expect(patch.planned_duration_s).toBe(3300);
    expect(patch.generated_status).toBe("accepted");
  });

  it("update en sitio: sin workout_id (la asignación ya apunta a la copia)", () => {
    const patch = buildAssignmentEditPatch({ structure: METERS_STRUCTURE });
    expect(Object.keys(patch).sort()).toEqual([
      "generated_status",
      "planned_duration_s",
    ]);
    expect(patch.planned_duration_s).toBe(null);
  });

  it("CONTRATO: una fila del motor, tras aplicar el patch, deja de ser del motor según el predicado REAL", () => {
    // Fila tal cual la siembra el motor (shape documentado en
    // isEngineSeededAssignment): con ella el motor SÍ la borraría al regenerar.
    const engineRow = {
      workout_id: 501,
      session_id: null,
      scheduled_time: null,
      custom_description: null,
      planned_tss: 65,
      generated_status: null as string | null,
      override_warmup_session_id: null,
      override_cooldown_session_id: null,
    };
    expect(isEngineSeededAssignment(engineRow)).toBe(true);

    const patch = buildAssignmentEditPatch({
      structure: TIME_STRUCTURE,
      newWorkoutId: 901,
    });
    const edited = { ...engineRow, ...patch };
    expect(isEngineSeededAssignment(edited)).toBe(false);
  });

  it("CONTRATO: también protege una generada 'pending' (cola Por validar) al editarla", () => {
    const pendingRow = {
      workout_id: 501,
      session_id: null,
      scheduled_time: null,
      custom_description: "⚙ GENERADO: adaptado de Z3 para Z4 — …",
      planned_tss: 65,
      generated_status: "pending" as string | null,
      override_warmup_session_id: null,
      override_cooldown_session_id: null,
    };
    expect(isEngineSeededAssignment(pendingRow)).toBe(true);

    const edited = {
      ...pendingRow,
      ...buildAssignmentEditPatch({ structure: TIME_STRUCTURE, newWorkoutId: 901 }),
    };
    expect(isEngineSeededAssignment(edited)).toBe(false);
    // Y sale de la cola "Por validar": ya no está 'pending'.
    expect(edited.generated_status).toBe(ASSIGNMENT_EDIT_PROTECTION_STATUS);
  });
});
