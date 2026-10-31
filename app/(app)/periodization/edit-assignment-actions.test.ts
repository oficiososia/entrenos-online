/**
 * Tests de la server action `editAssignmentStructure`
 * (edit-assignment-actions.ts).
 *
 * Mismo patrón de mocks que ai-proposal-actions.test.ts (hermano de carpeta):
 *  - requireUser → coach fijo
 *  - next/cache → revalidatePath/updateTag espiados
 *  - createClient → fake Supabase inyectable (vi.hoisted + supabaseRef)
 *  - syncBlockLadderMechanic → vi.fn() (su I/O tiene su propio módulo)
 *
 * Lo que se fija aquí es la ORQUESTACIÓN: qué se escribe en cada tabla y en
 * qué orden, el reintento sin `generated_status` (42703) y el rollback de la
 * copia si el re-apuntado falla. Las decisiones puras ya están cubiertas en
 * lib/periodization/assignment-structure-edit.test.ts.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

/* -------------------------------------------------------------------------- */
/* Mocks (izados)                                                             */
/* -------------------------------------------------------------------------- */

vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "coach-123" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-123" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-123" })),
  requireUser: vi.fn(async () => ({ id: "coach-123" })),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));

vi.mock("@/lib/library/block-hardness-sync", () => ({
  syncBlockLadderMechanic: vi.fn(async () => undefined),
}));

const supabaseRef = vi.hoisted(() => ({ client: null as unknown }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => supabaseRef.client),
}));

import { editAssignmentStructure } from "./edit-assignment-actions";
import { syncBlockLadderMechanic } from "@/lib/library/block-hardness-sync";
import { revalidatePath, updateTag } from "next/cache";
import type { WorkoutStructure } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

const ASSIGNMENT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PERIO_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

/** 10x4'Z4 r=1'30" — por tiempo: planned_duration_s derivable (3300 s). */
const STRUCTURE: WorkoutStructure = {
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

interface FakeAssignmentRow {
  id: string;
  workout_id: number | null;
  session_id: string | null;
  custom_description: string | null;
  microcycles: { mesocycles: { periodization_id: string } | null } | null;
}

interface FakeWorkoutRow {
  id: number;
  block_id: number;
  source: string | null;
  parent_workout_id: number | null;
  description: string;
  workout_blocks: { disciplines: { code: string } | null } | null;
}

const CATALOG_ASSIGNMENT: FakeAssignmentRow = {
  id: ASSIGNMENT_ID,
  workout_id: 501,
  session_id: null,
  custom_description: null,
  microcycles: { mesocycles: { periodization_id: PERIO_ID } },
};

const CATALOG_WORKOUT: FakeWorkoutRow = {
  id: 501,
  block_id: 42,
  source: null,
  parent_workout_id: null,
  description: "10x4'Z4 r=1'30\"",
  workout_blocks: { disciplines: { code: "carrera" } },
};

const COACH_COPY_WORKOUT: FakeWorkoutRow = {
  ...CATALOG_WORKOUT,
  id: 900,
  source: "coach",
  parent_workout_id: 501,
};

/* -------------------------------------------------------------------------- */
/* Fake Supabase guionizable                                                  */
/* -------------------------------------------------------------------------- */

interface FakeScript {
  assignment?: FakeAssignmentRow | null;
  workout?: FakeWorkoutRow | null;
  /** Fila max de variation_index del block (null = block sin peldaños). */
  maxVariation?: { variation_index: number } | null;
  insertResult?: { data: { id: number } | null; error: { message: string } | null };
  /** Errores del UPDATE de workout_assignments, uno por intento (shift). */
  assignmentUpdateErrors?: Array<{ code?: string; message: string } | null>;
  workoutUpdateError?: { message: string } | null;
  otherAssignmentsCount?: number | null;
  countError?: { message: string } | null;
}

interface RecordedCalls {
  inserts: Array<{ table: string; payload: Record<string, unknown> }>;
  updates: Array<{ table: string; payload: Record<string, unknown> }>;
  deletes: Array<{ table: string; id: unknown }>;
}

function makeFakeSupabase(script: FakeScript) {
  const calls: RecordedCalls = { inserts: [], updates: [], deletes: [] };
  const assignmentUpdateErrors = [...(script.assignmentUpdateErrors ?? [null])];

  function builderFor(table: string) {
    let mode: "select" | "insert" | "update" | "delete" | "count" = "select";
    let selectedCols = "";
    let deletedId: unknown = null;

    const resolveThenable = () => {
      if (mode === "count") {
        return {
          count: script.countError ? null : (script.otherAssignmentsCount ?? 0),
          error: script.countError ?? null,
        };
      }
      if (mode === "update") {
        if (table === "workout_assignments") {
          return { error: assignmentUpdateErrors.shift() ?? null };
        }
        return { error: script.workoutUpdateError ?? null };
      }
      if (mode === "delete") {
        calls.deletes.push({ table, id: deletedId });
        return { error: null };
      }
      return { data: null, error: null };
    };

    const b = {
      select: (cols: string, opts?: { count?: string; head?: boolean }) => {
        if (opts?.head) mode = "count";
        selectedCols = cols;
        return b;
      },
      eq: (_col: string, value: unknown) => {
        if (mode === "delete") deletedId = value;
        return b;
      },
      neq: () => b,
      order: () => b,
      limit: () => b,
      insert: (payload: Record<string, unknown>) => {
        mode = "insert";
        calls.inserts.push({ table, payload });
        return b;
      },
      update: (payload: Record<string, unknown>) => {
        mode = "update";
        calls.updates.push({ table, payload });
        return b;
      },
      delete: () => {
        mode = "delete";
        return b;
      },
      maybeSingle: async () => {
        if (table === "workout_assignments") {
          return { data: script.assignment ?? null, error: null };
        }
        if (table === "workouts") {
          if (selectedCols === "variation_index") {
            return { data: script.maxVariation ?? null, error: null };
          }
          return { data: script.workout ?? null, error: null };
        }
        return { data: null, error: null };
      },
      single: async () => {
        if (mode === "insert") {
          return script.insertResult ?? { data: { id: 901 }, error: null };
        }
        return { data: null, error: null };
      },
      then: (
        resolve: (v: unknown) => unknown,
        reject?: (e: unknown) => unknown,
      ) => Promise.resolve(resolveThenable()).then(resolve, reject),
    };
    return b;
  }

  return {
    from: (table: string) => builderFor(table),
    _calls: calls,
  };
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                      */
/* -------------------------------------------------------------------------- */

describe("editAssignmentStructure — fork (workout de catálogo)", () => {
  let fake: ReturnType<typeof makeFakeSupabase>;

  beforeEach(() => {
    vi.clearAllMocks();
    fake = makeFakeSupabase({
      assignment: CATALOG_ASSIGNMENT,
      workout: CATALOG_WORKOUT,
      maxVariation: { variation_index: 10 },
      insertResult: { data: { id: 901 }, error: null },
    });
    supabaseRef.client = fake;
  });

  it("inserta la copia con linaje coach + peldano_locked y variation_index = max+1", async () => {
    const res = await editAssignmentStructure({
      assignmentId: ASSIGNMENT_ID,
      structure: STRUCTURE,
    });

    expect(res.ok).toBe(true);
    expect(res.ok && res.data).toMatchObject({ workout_id: 901, vehicle: "fork" });

    const insert = fake._calls.inserts.find((c) => c.table === "workouts");
    expect(insert).toBeTruthy();
    expect(insert!.payload).toMatchObject({
      block_id: 42,
      variation_index: 11,
      parent_workout_id: 501,
      source: "coach_authored",
      peldano_locked: true,
      structure_status: "manual",
    });
    // Derivadas de dureza recalculadas en la misma escritura (nunca stale).
    expect(insert!.payload.metrics_computed_at).toBeTruthy();
    expect(typeof insert!.payload.description).toBe("string");
    expect((insert!.payload.description as string).length).toBeGreaterThan(0);
  });

  it("re-apunta la asignación con el patch MÍNIMO (workout_id + duración derivada + protección)", async () => {
    await editAssignmentStructure({ assignmentId: ASSIGNMENT_ID, structure: STRUCTURE });

    const upd = fake._calls.updates.find((c) => c.table === "workout_assignments");
    expect(upd).toBeTruthy();
    expect(upd!.payload).toEqual({
      workout_id: 901,
      planned_duration_s: 3300,
      generated_status: "accepted",
    });
  });

  it("sincroniza la escalera del block y revalida periodización + biblioteca", async () => {
    await editAssignmentStructure({ assignmentId: ASSIGNMENT_ID, structure: STRUCTURE });

    expect(syncBlockLadderMechanic).toHaveBeenCalledWith(expect.anything(), 42);
    expect(revalidatePath).toHaveBeenCalledWith(`/periodization/${PERIO_ID}`, "page");
    expect(revalidatePath).toHaveBeenCalledWith("/library", "page");
    expect(updateTag).toHaveBeenCalledWith("library:blocks:coach-123");
  });

  it("si el re-apuntado falla, borra la copia (sin huérfanos) y devuelve error", async () => {
    fake = makeFakeSupabase({
      assignment: CATALOG_ASSIGNMENT,
      workout: CATALOG_WORKOUT,
      maxVariation: { variation_index: 10 },
      insertResult: { data: { id: 901 }, error: null },
      assignmentUpdateErrors: [{ message: "boom" }],
    });
    supabaseRef.client = fake;

    const res = await editAssignmentStructure({
      assignmentId: ASSIGNMENT_ID,
      structure: STRUCTURE,
    });

    expect(res.ok).toBe(false);
    expect(fake._calls.deletes).toEqual([{ table: "workouts", id: 901 }]);
  });

  it("42703 (generated_status sin desplegar): reintenta el UPDATE sin el marcador y la edición se guarda", async () => {
    fake = makeFakeSupabase({
      assignment: CATALOG_ASSIGNMENT,
      workout: CATALOG_WORKOUT,
      maxVariation: { variation_index: 10 },
      insertResult: { data: { id: 901 }, error: null },
      assignmentUpdateErrors: [
        { code: "42703", message: 'column "generated_status" does not exist' },
        null,
      ],
    });
    supabaseRef.client = fake;

    const res = await editAssignmentStructure({
      assignmentId: ASSIGNMENT_ID,
      structure: STRUCTURE,
    });

    expect(res.ok).toBe(true);
    const updates = fake._calls.updates.filter((c) => c.table === "workout_assignments");
    expect(updates).toHaveLength(2);
    expect(updates[0]!.payload).toHaveProperty("generated_status", "accepted");
    expect(updates[1]!.payload).not.toHaveProperty("generated_status");
    expect(updates[1]!.payload).toMatchObject({ workout_id: 901 });
    // La copia NO se borra: la edición quedó guardada.
    expect(fake._calls.deletes).toHaveLength(0);
  });
});

describe("editAssignmentStructure — update en sitio (segunda edición)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("si la asignación ya apunta a SU copia exclusiva, edita esa fila sin crear otra", async () => {
    const fake = makeFakeSupabase({
      assignment: { ...CATALOG_ASSIGNMENT, workout_id: 900 },
      workout: COACH_COPY_WORKOUT,
      otherAssignmentsCount: 0,
    });
    supabaseRef.client = fake;

    const res = await editAssignmentStructure({
      assignmentId: ASSIGNMENT_ID,
      structure: STRUCTURE,
    });

    expect(res.ok && res.data).toMatchObject({ workout_id: 900, vehicle: "update-in-place" });
    expect(fake._calls.inserts).toHaveLength(0);

    const workoutUpd = fake._calls.updates.find((c) => c.table === "workouts");
    expect(workoutUpd!.payload).toMatchObject({ structure_status: "manual" });
    expect(workoutUpd!.payload).not.toHaveProperty("variation_index");

    const assignUpd = fake._calls.updates.find((c) => c.table === "workout_assignments");
    // Sin workout_id: la asignación ya apunta a la copia.
    expect(assignUpd!.payload).toEqual({
      planned_duration_s: 3300,
      generated_status: "accepted",
    });
  });

  it("si la copia la referencia OTRA asignación (semana duplicada), vuelve a fork", async () => {
    const fake = makeFakeSupabase({
      assignment: { ...CATALOG_ASSIGNMENT, workout_id: 900 },
      workout: COACH_COPY_WORKOUT,
      otherAssignmentsCount: 1,
      maxVariation: { variation_index: 11 },
      insertResult: { data: { id: 902 }, error: null },
    });
    supabaseRef.client = fake;

    const res = await editAssignmentStructure({
      assignmentId: ASSIGNMENT_ID,
      structure: STRUCTURE,
    });

    expect(res.ok && res.data).toMatchObject({ workout_id: 902, vehicle: "fork" });
    const insert = fake._calls.inserts.find((c) => c.table === "workouts");
    // El padre de la nueva copia es la COPIA anterior (linaje encadenado).
    expect(insert!.payload).toMatchObject({ parent_workout_id: 900, variation_index: 12 });
  });

  it("si el conteo de referencias FALLA, asume compartido y hace fork (lado seguro)", async () => {
    const fake = makeFakeSupabase({
      assignment: { ...CATALOG_ASSIGNMENT, workout_id: 900 },
      workout: COACH_COPY_WORKOUT,
      countError: { message: "timeout" },
      maxVariation: { variation_index: 11 },
      insertResult: { data: { id: 902 }, error: null },
    });
    supabaseRef.client = fake;

    const res = await editAssignmentStructure({
      assignmentId: ASSIGNMENT_ID,
      structure: STRUCTURE,
    });

    expect(res.ok && res.data).toMatchObject({ vehicle: "fork" });
  });
});

describe("editAssignmentStructure — fronteras", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rechaza una estructura vacía SIN tocar la BD", async () => {
    const fake = makeFakeSupabase({});
    supabaseRef.client = fake;

    const res = await editAssignmentStructure({
      assignmentId: ASSIGNMENT_ID,
      structure: { version: 1, steps: [] },
    });

    expect(res).toMatchObject({ ok: false });
    expect(fake._calls.inserts).toHaveLength(0);
    expect(fake._calls.updates).toHaveLength(0);
  });

  it("rechaza una estructura inválida (claves desconocidas — zod estricto)", async () => {
    const res = await editAssignmentStructure({
      assignmentId: ASSIGNMENT_ID,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      structure: { version: 1, steps: [{ type: "interval", foo: 1 }] } as any,
    });
    expect(res.ok).toBe(false);
  });

  it("una sesión compuesta se rechaza honesto (otro vehículo, fuera de alcance)", async () => {
    const fake = makeFakeSupabase({
      assignment: { ...CATALOG_ASSIGNMENT, session_id: "s-1", workout_id: null },
    });
    supabaseRef.client = fake;

    const res = await editAssignmentStructure({
      assignmentId: ASSIGNMENT_ID,
      structure: STRUCTURE,
    });

    expect(res).toMatchObject({ ok: false });
    expect(res.ok === false && res.error).toMatch(/sesión compuesta/);
    expect(fake._calls.updates).toHaveLength(0);
  });

  it("una asignación libre (sin workout) se rechaza", async () => {
    const fake = makeFakeSupabase({
      assignment: { ...CATALOG_ASSIGNMENT, workout_id: null },
    });
    supabaseRef.client = fake;

    const res = await editAssignmentStructure({
      assignmentId: ASSIGNMENT_ID,
      structure: STRUCTURE,
    });
    expect(res).toMatchObject({ ok: false });
  });

  it("asignación no encontrada (RLS/id ajeno) → error sin escrituras", async () => {
    const fake = makeFakeSupabase({ assignment: null });
    supabaseRef.client = fake;

    const res = await editAssignmentStructure({
      assignmentId: ASSIGNMENT_ID,
      structure: STRUCTURE,
    });
    expect(res).toMatchObject({ ok: false, error: "Asignación no encontrada." });
    expect(fake._calls.updates).toHaveLength(0);
  });
});
