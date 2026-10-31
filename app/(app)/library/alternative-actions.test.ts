/**
 * Acciones del popover de alternativas colgadas
 * (app/(app)/library/alternative-actions.ts), con supabase FAKE.
 *
 * Lo crítico que se clava:
 *  1. PROMOCIÓN CON INTERCAMBIO: los UPDATEs salen en el orden que exige el
 *     UNIQUE(block_id, variation_index) — el desplazado suelta su índice (y
 *     pasa a colgada del promovido) ANTES de que el promovido lo tome.
 *  2. Guard de espina: promocionar o descartar un PELDAÑO (variation_index
 *     no nulo) se rechaza — estas acciones solo tocan colgadas.
 *  3. Si el 2º UPDATE del intercambio falla, el 1º se revierte (best-effort):
 *     la espina no queda con un hueco que el coach no pidió.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const state = vi.hoisted(() => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: null as any,
}));

vi.mock("next/cache", () => ({
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireUser: vi.fn(async () => ({ id: "coach-1" })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.supabase,
}));

import {
  promoteAlternative,
  discardAlternative,
} from "./alternative-actions";

/* -------------------------------------------------------------------------- */
/* Fake supabase                                                               */
/* -------------------------------------------------------------------------- */

interface UpdateRecord {
  values: Record<string, unknown>;
  id: number | null;
}

function makeSupabase(opts: {
  /** Fila que devuelve el fetch por id (maybeSingle sobre workouts). */
  workoutById: Record<string, unknown> | null;
  /** Filas del bloque (select sin maybeSingle sobre workouts). */
  blockWorkouts?: Array<Record<string, unknown>>;
  /** error a devolver en el update N (0-based). */
  failUpdateAt?: number;
}) {
  const updates: UpdateRecord[] = [];
  const deletes: number[] = [];

  const supabase = {
    from(table: string) {
      let pendingUpdate: Record<string, unknown> | null = null;
      let pendingDelete = false;
      let eqId: number | null = null;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const builder: any = {
        select: () => builder,
        not: () => builder,
        neq: () => builder,
        eq: (col: string, val: unknown) => {
          if (col === "id") eqId = val as number;
          return builder;
        },
        maybeSingle: () =>
          Promise.resolve({ data: opts.workoutById, error: null }),
        update: (values: Record<string, unknown>) => {
          pendingUpdate = values;
          return builder;
        },
        delete: () => {
          pendingDelete = true;
          return builder;
        },
        then: (
          onFulfilled: (v: { data: unknown; error: unknown }) => unknown,
          onRejected?: (e: unknown) => unknown,
        ) => {
          let result: { data: unknown; error: unknown };
          if (pendingUpdate) {
            const idx = updates.length;
            updates.push({ values: pendingUpdate, id: eqId });
            result =
              opts.failUpdateAt === idx
                ? { data: null, error: { message: "update falló (test)" } }
                : { data: null, error: null };
          } else if (pendingDelete) {
            if (eqId != null) deletes.push(eqId);
            result = { data: null, error: null };
          } else if (table === "workouts") {
            result = { data: opts.blockWorkouts ?? [], error: null };
          } else {
            result = { data: [], error: null };
          }
          return Promise.resolve(result).then(onFulfilled, onRejected);
        },
      };
      return builder;
    },
    __updates: updates,
    __deletes: deletes,
  };
  return supabase;
}

const COLGADA_ROW = {
  id: 99,
  block_id: 40,
  variation_index: null,
  parent_workout_id: 2,
  hardness: 0.5,
  workout_blocks: { id: 40, owner_user_id: null, family_id: "fam-1" },
};

const SPINE_ROW = {
  ...COLGADA_ROW,
  id: 2,
  variation_index: 2,
  parent_workout_id: null,
};

const BLOCK_WORKOUTS = [
  { id: 1, variation_index: 1, parent_workout_id: null },
  { id: 2, variation_index: 2, parent_workout_id: null },
  { id: 3, variation_index: 3, parent_workout_id: null },
  { id: 99, variation_index: null, parent_workout_id: 2 },
];

beforeEach(() => {
  state.supabase = null;
});

/* -------------------------------------------------------------------------- */
/* promoteAlternative                                                          */
/* -------------------------------------------------------------------------- */

describe("promoteAlternative", () => {
  it("a hueco libre: un solo UPDATE con el índice destino", async () => {
    const supabase = makeSupabase({ workoutById: COLGADA_ROW, blockWorkouts: BLOCK_WORKOUTS });
    state.supabase = supabase;

    const res = await promoteAlternative({ workout_id: 99, target_index: 7 });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data?.displaced_workout_id).toBeNull();
    expect(supabase.__updates).toEqual([
      { values: { variation_index: 7 }, id: 99 },
    ]);
  });

  it("INTERCAMBIO: el desplazado suelta el índice (y cuelga del promovido) ANTES del segundo UPDATE", async () => {
    const supabase = makeSupabase({ workoutById: COLGADA_ROW, blockWorkouts: BLOCK_WORKOUTS });
    state.supabase = supabase;

    const res = await promoteAlternative({ workout_id: 99, target_index: 2 });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data?.displaced_workout_id).toBe(2);
    expect(supabase.__updates).toEqual([
      // 1º: el ocupante del peldaño 2 pasa a colgada DEL promovido.
      { values: { variation_index: null, parent_workout_id: 99 }, id: 2 },
      // 2º: la colgada toma el índice liberado.
      { values: { variation_index: 2 }, id: 99 },
    ]);
  });

  it("si el 2º UPDATE falla, revierte el 1º (la espina no pierde el peldaño)", async () => {
    const supabase = makeSupabase({
      workoutById: COLGADA_ROW,
      blockWorkouts: BLOCK_WORKOUTS,
      failUpdateAt: 1,
    });
    state.supabase = supabase;

    const res = await promoteAlternative({ workout_id: 99, target_index: 2 });

    expect(res.ok).toBe(false);
    // updates: [0] desplaza, [1] falla, [2] REVIERTE al desplazado a su índice.
    expect(supabase.__updates).toHaveLength(3);
    expect(supabase.__updates[2]).toEqual({
      values: { variation_index: 2 },
      id: 2,
    });
  });

  it("promocionar un PELDAÑO de la espina → error, sin ningún UPDATE", async () => {
    const supabase = makeSupabase({ workoutById: SPINE_ROW, blockWorkouts: BLOCK_WORKOUTS });
    state.supabase = supabase;

    const res = await promoteAlternative({ workout_id: 2, target_index: 5 });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/peldaño/i);
    expect(supabase.__updates).toHaveLength(0);
  });
});

/* -------------------------------------------------------------------------- */
/* discardAlternative                                                          */
/* -------------------------------------------------------------------------- */

describe("discardAlternative", () => {
  it("borra la colgada verificada", async () => {
    const supabase = makeSupabase({ workoutById: COLGADA_ROW });
    state.supabase = supabase;

    const res = await discardAlternative({ workout_id: 99 });

    expect(res.ok).toBe(true);
    expect(supabase.__deletes).toEqual([99]);
  });

  it("JAMÁS borra un peldaño de la espina", async () => {
    const supabase = makeSupabase({ workoutById: SPINE_ROW });
    state.supabase = supabase;

    const res = await discardAlternative({ workout_id: 2 });

    expect(res.ok).toBe(false);
    expect(supabase.__deletes).toHaveLength(0);
  });
});
