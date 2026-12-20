/**
 * Tests de moveAssignment (drag&drop, migración
 * 20260810142526_workout_assignments_manual_override.sql): el UPDATE de un
 * arrastre (mismo día de semana) marca is_manual_override=true, y el caso
 * "asignación no encontrada" no toca la BD. Cada test inyecta su propio fake
 * (`makeMoveAssignmentSupabase`) vía `mockResolvedValueOnce`.
 *
 * (Los tests de acceptGeneratedAssignment / rejectGeneratedAssignment se
 * fueron con la cola «Por validar», borrada el 20-dic-2026.)
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const PERIODIZATION_UUID = "33333333-3333-4333-8333-333333333333";
const ASSIGNMENT_ID = "44444444-4444-4444-8444-444444444444";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

const revalidatePathMock = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
}));

interface Fx {
  /** null = el UPDATE tiene éxito; si no, el error que debe devolver `.single()`. */
  updateError: { code?: string; message: string } | null;
  /** Última fila enviada a `.update(...)`, para inspeccionar qué se escribió. */
  lastUpdateValues: unknown;
}

function makeFixture(): Fx {
  return { updateError: null, lastUpdateValues: null };
}

let fx: Fx = makeFixture();

function makeSupabase(fixture: Fx) {
  return {
    from(_table: string) {
      void _table;
      const api = {
        update(values: unknown) {
          fixture.lastUpdateValues = values;
          return api;
        },
        eq(_col: string, _val: unknown) {
          void _col;
          void _val;
          return api;
        },
        select(_cols: string) {
          void _cols;
          return api;
        },
        async single() {
          if (fixture.updateError) {
            return { data: null, error: fixture.updateError };
          }
          return {
            data: {
              microcycle_id: "mc-1",
              microcycles: {
                mesocycles: { periodization_id: PERIODIZATION_UUID },
              },
            },
            error: null,
          };
        },
      };
      return api;
    },
  };
}

// La puerta de entrenador (`requireCoach`, auditoría oct-2026 A3): aquí
// siempre un entrenador; la puerta tiene sus propios tests en lib/auth.test.ts.
vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fx)),
}));

// ---------------------------------------------------------------------------
// moveAssignment — chain distinta (select con joins anidados + update sin
// .select().single() detrás), así que usa su PROPIO fake por test vía
// `mockResolvedValueOnce`, en vez de retorcer `fx`/`makeSupabase` de arriba.
// ---------------------------------------------------------------------------

interface MoveFx {
  existingRow: Record<string, unknown> | null;
  fetchError: { code?: string; message: string } | null;
  updateError: { message: string } | null;
  updateCalls: unknown[];
}

function makeMoveAssignmentSupabase(fixture: MoveFx) {
  return {
    from(_table: string) {
      void _table;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const chain: any = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.maybeSingle = async () => ({
        data: fixture.fetchError ? null : fixture.existingRow,
        error: fixture.fetchError,
      });
      chain.update = (values: unknown) => {
        fixture.updateCalls.push(values);
        return chain;
      };
      // `.update(...).eq(...)` se hace `await` directamente, sin `.select().single()`
      // detrás — chain thenable para resolver ahí.
      chain.then = (resolve: (v: unknown) => void) =>
        Promise.resolve({ error: fixture.updateError ?? null }).then(resolve);
      return chain;
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Import under test                                                          */
/* -------------------------------------------------------------------------- */

import { createClient } from "@/lib/supabase/server";
import { moveAssignment } from "./actions";

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

beforeEach(() => {
  fx = makeFixture();
  revalidatePathMock.mockClear();
});

describe("moveAssignment", () => {
  const MOVE_ID = "55555555-5555-4555-8555-555555555555";
  /** Lunes real (mismo contrato que el resto de la base — ver duplicate-week.test.ts). */
  const WEEK_START = "2026-01-05";

  function makeMoveFx(overrides?: Partial<MoveFx>): MoveFx {
    return {
      existingRow: {
        id: MOVE_ID,
        microcycle_id: "mc-1",
        microcycles: {
          id: "mc-1",
          week_start: WEEK_START,
          mesocycle_id: "meso-1",
          mesocycles: { periodization_id: PERIODIZATION_UUID },
        },
      },
      fetchError: null,
      updateError: null,
      updateCalls: [],
      ...overrides,
    };
  }

  it("arrastrar (mismo día de la semana) marca is_manual_override=true en el UPDATE — cierra el gap de drag&drop", async () => {
    // Antes de is_manual_override, moveAssignment solo tocaba scheduled_date/
    // microcycle_id: una fila del motor arrastrada a otro día seguía siendo
    // indistinguible de una sin mover (ver el test "YA NO es un límite
    // conocido" en assign-catalog-workouts.test.ts, y el § LÍMITE HISTÓRICO
    // del docblock de isEngineSeededAssignment).
    const moveFx = makeMoveFx();
    vi.mocked(createClient).mockResolvedValueOnce(
      makeMoveAssignmentSupabase(moveFx) as never,
    );

    const r = await moveAssignment(MOVE_ID, "2026-01-07"); // miércoles, misma semana

    expect(r.ok).toBe(true);
    expect(moveFx.updateCalls).toEqual([
      {
        scheduled_date: "2026-01-07",
        microcycle_id: "mc-1", // sin cambio: misma semana ISO que WEEK_START
        is_manual_override: true,
      },
    ]);
    expect(revalidatePathMock).toHaveBeenCalledWith(
      `/periodization/${PERIODIZATION_UUID}`,
      "page",
    );
  });

  it("asignación no encontrada → error amigable, sin tocar la BD", async () => {
    const moveFx = makeMoveFx({ existingRow: null });
    vi.mocked(createClient).mockResolvedValueOnce(
      makeMoveAssignmentSupabase(moveFx) as never,
    );

    const r = await moveAssignment(MOVE_ID, "2026-01-07");

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toBe("Asignación no encontrada.");
    expect(moveFx.updateCalls).toEqual([]);
  });
});
