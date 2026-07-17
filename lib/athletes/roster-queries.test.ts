/**
 * Tests para lib/athletes/roster-queries.ts — foco en la visibilidad de
 * atletas `is_test` (F1, docs/specs/review-interactiva-entrenador.md) y su
 * fallback DEFENSIVO cuando la columna `is_test` todavía no existe (migración
 * supabase/migrations/20260717120000_athletes_is_test.sql sin aplicar).
 *
 * Patrón "fluent fake" (consistente con field-actions.test.ts): un
 * `.from(table)` devuelve un builder encadenable y thenable; las respuestas
 * se declaran EN ORDEN DE LLAMADA por tabla, así se puede simular "la
 * consulta primaria (con filtro is_test) falla con 42703 → el fallback (sin
 * ese filtro) sí responde" sin montar una base de datos en memoria.
 */
import { describe, it, expect, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  countCoachAthletes,
  countTestAthletes,
  fetchCoachRoster,
} from "@/lib/athletes/roster-queries";

type SC = SupabaseClient<Database>;

type FakeResult = {
  data?: unknown[] | null;
  error?: { code?: string; message?: string } | null;
  count?: number | null;
};

function makeBuilder(result: FakeResult) {
  const builder: Record<string, unknown> = {
    select: () => builder,
    eq: () => builder,
    in: () => builder,
    gte: () => builder,
    lte: () => builder,
    order: () => builder,
    limit: () => builder,
    then(
      onFulfilled?: (v: FakeResult) => unknown,
      onRejected?: (e: unknown) => unknown,
    ) {
      return Promise.resolve(result).then(onFulfilled, onRejected);
    },
  };
  return builder;
}

/**
 * Respuestas por tabla, en orden de llamada (la 2ª llamada a `.from(t)` usa
 * `responses[t][1]`, etc.; si se acaban, se repite la última). Tablas no
 * declaradas devuelven `{ data: [], error: null }` — suficiente para que
 * batchLastActivity/batchCompliance/batchPmc/batchGoalEvents (que solo hacen
 * `if (error || !data) return map` sobre arrays vacíos) no rompan.
 */
function makeFakeSupabase(responses: Record<string, FakeResult[]>) {
  const callIndex: Record<string, number> = {};
  return {
    from(table: string) {
      const idx = callIndex[table] ?? 0;
      callIndex[table] = idx + 1;
      const list = responses[table] ?? [{ data: [], error: null, count: 0 }];
      const result = list[idx] ?? list[list.length - 1];
      return makeBuilder(result);
    },
    storage: {
      from: () => ({ getPublicUrl: () => ({ data: { publicUrl: null } }) }),
    },
  } as unknown as SC;
}

const MISSING_COLUMN_ERROR = {
  code: "42703",
  message: 'column athletes.is_test does not exist',
};

describe("countCoachAthletes", () => {
  it("filters is_test=false by default", async () => {
    const supabase = makeFakeSupabase({ athletes: [{ count: 1, error: null }] });
    const n = await countCoachAthletes(supabase, "coach-1");
    expect(n).toBe(1);
  });

  it("includeTest:true returns the unfiltered count", async () => {
    const supabase = makeFakeSupabase({ athletes: [{ count: 14, error: null }] });
    const n = await countCoachAthletes(supabase, "coach-1", { includeTest: true });
    expect(n).toBe(14);
  });

  it("falls back to an unfiltered count when the is_test column doesn't exist yet (pre-deploy)", async () => {
    const supabase = makeFakeSupabase({
      athletes: [
        { count: null, error: MISSING_COLUMN_ERROR }, // primary (is_test filter) fails
        { count: 14, error: null }, // fallback (no is_test filter) succeeds
      ],
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const n = await countCoachAthletes(supabase, "coach-1");
    expect(n).toBe(14);
    // Missing-column is an EXPECTED pre-deploy state, not a bug — must not
    // spam console.error (that's reserved for genuine failures).
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("logs and returns 0 on a genuine (non-missing-column) error", async () => {
    const supabase = makeFakeSupabase({
      athletes: [{ count: null, error: { code: "500", message: "boom" } }],
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const n = await countCoachAthletes(supabase, "coach-1");
    expect(n).toBe(0);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});

describe("countTestAthletes", () => {
  it("returns the is_test=true count", async () => {
    const supabase = makeFakeSupabase({ athletes: [{ count: 13, error: null }] });
    const n = await countTestAthletes(supabase, "coach-1");
    expect(n).toBe(13);
  });

  it("defensively returns 0 (no console.error) when the is_test column doesn't exist yet", async () => {
    const supabase = makeFakeSupabase({
      athletes: [{ count: null, error: MISSING_COLUMN_ERROR }],
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const n = await countTestAthletes(supabase, "coach-1");
    expect(n).toBe(0);
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});

describe("fetchCoachRoster — is_test defensive fallback", () => {
  it("still returns mapped roster rows when the is_test column doesn't exist yet", async () => {
    const supabase = makeFakeSupabase({
      athletes: [
        { data: null, error: MISSING_COLUMN_ERROR }, // primary (is_test filter) fails
        {
          data: [
            {
              id: "a1",
              first_name: "Ana",
              last_name: "Pérez",
              photo_path: null,
              is_active: true,
            },
          ],
          error: null,
        }, // fallback (no is_test filter) succeeds
      ],
    });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const rows = await fetchCoachRoster(supabase, "coach-1");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.name).toBe("Ana Pérez");
    warnSpy.mockRestore();
  });

  it("applies the is_test=false filter transparently when the column exists (no fallback needed)", async () => {
    const supabase = makeFakeSupabase({
      athletes: [
        {
          data: [
            {
              id: "a2",
              first_name: "Bruno",
              last_name: "Ríos",
              photo_path: null,
              is_active: true,
            },
          ],
          error: null,
        },
      ],
    });
    const rows = await fetchCoachRoster(supabase, "coach-1");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe("a2");
  });
});
