/**
 * Tests for acceptGeneratedAssignment / rejectGeneratedAssignment (Obj6
 * completo — generated_status, docs/specs/gaps-ui-objetivos.md · F3 de
 * docs/specs/planificacion-3-capas/arquitectura.md).
 *
 * Strategy mirrors app/(app)/periodization/[id]/foto-actions.test.ts: mock
 * next/cache + inject a tiny fake supabase client (via @/lib/supabase/server)
 * that supports exactly the `.update().eq().select().single()` chain these
 * two actions use, then assert on what was written / what came back.
 *
 * Covers:
 *  1. acceptGeneratedAssignment — success: UPDATE {generated_status:'accepted'},
 *     revalidates the periodization page, returns {ok:true}.
 *  2. rejectGeneratedAssignment — success: UPDATE {generated_status:'rejected'},
 *     same revalidation.
 *  3. DEFENSIVO pre-deploy: error 42703 (column doesn't exist yet) → both
 *     actions return {ok:false, code:"missing_column"} with the friendly
 *     message, and do NOT revalidate.
 *  4. Same defensive path detected via message regex even without code 42703
 *     (mirrors isMissingColumnError's own fallback).
 *  5. A generic/unrelated DB error → generic friendly message, `code` is
 *     NOT set to "missing_column" (so the UI doesn't disable Aceptar forever
 *     over a transient error).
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

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fx)),
}));

/* -------------------------------------------------------------------------- */
/* Import under test                                                          */
/* -------------------------------------------------------------------------- */

import {
  acceptGeneratedAssignment,
  rejectGeneratedAssignment,
} from "./actions";

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

beforeEach(() => {
  fx = makeFixture();
  revalidatePathMock.mockClear();
});

describe("acceptGeneratedAssignment", () => {
  it("escribe generated_status='accepted' y revalida la página de la periodización", async () => {
    const r = await acceptGeneratedAssignment(ASSIGNMENT_ID);
    expect(r.ok).toBe(true);
    expect(fx.lastUpdateValues).toEqual({ generated_status: "accepted" });
    expect(revalidatePathMock).toHaveBeenCalledWith(
      `/periodization/${PERIODIZATION_UUID}`,
      "page",
    );
  });

  it("DEFENSIVO: columna ausente (SQLSTATE 42703) → {ok:false, code:'missing_column'}, sin revalidar", async () => {
    fx.updateError = {
      code: "42703",
      message:
        'column "generated_status" of relation "workout_assignments" does not exist',
    };
    const r = await acceptGeneratedAssignment(ASSIGNMENT_ID);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("missing_column");
    expect(r.error).toBe(
      "Esta función estará disponible tras la próxima actualización.",
    );
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("DEFENSIVO: también detecta la columna ausente por el texto del mensaje sin depender del code", async () => {
    fx.updateError = {
      code: "XX000",
      message: "column workout_assignments.generated_status does not exist",
    };
    const r = await acceptGeneratedAssignment(ASSIGNMENT_ID);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("missing_column");
  });

  it("error genérico (no relacionado con la columna) → mensaje amigable SIN code:'missing_column'", async () => {
    fx.updateError = { code: "42501", message: "permission denied" };
    const r = await acceptGeneratedAssignment(ASSIGNMENT_ID);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBeUndefined();
    expect(r.error).toBe("No hemos podido aceptar el entreno generado.");
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });
});

describe("rejectGeneratedAssignment", () => {
  it("escribe generated_status='rejected' y revalida la página de la periodización", async () => {
    const r = await rejectGeneratedAssignment(ASSIGNMENT_ID);
    expect(r.ok).toBe(true);
    expect(fx.lastUpdateValues).toEqual({ generated_status: "rejected" });
    expect(revalidatePathMock).toHaveBeenCalledWith(
      `/periodization/${PERIODIZATION_UUID}`,
      "page",
    );
  });

  it("DEFENSIVO: columna ausente → {ok:false, code:'missing_column'}", async () => {
    fx.updateError = {
      code: "42703",
      message: 'column "generated_status" does not exist',
    };
    const r = await rejectGeneratedAssignment(ASSIGNMENT_ID);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe("missing_column");
  });

  it("error genérico → mensaje amigable propio de 'rechazar' (no el de 'aceptar')", async () => {
    fx.updateError = { code: "42501", message: "permission denied" };
    const r = await rejectGeneratedAssignment(ASSIGNMENT_ID);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toBe("No hemos podido rechazar el entreno generado.");
  });
});
