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

/**
 * Señales de riesgo (review-2-backlog.md #2, "escaneo del lunes"). Foco en el
 * WIRING (que `fetchCoachRoster` alimente correctamente
 * `computeAthleteRiskSignals` desde las tablas nuevas) — los umbrales de cada
 * chip y el real-vs-planeado ya se prueban exhaustivamente y de forma pura en
 * `lib/periodization/risk-signals.test.ts`.
 */
describe("fetchCoachRoster — señales de riesgo", () => {
  const HEALTHY_ATHLETE = {
    id: "a2",
    first_name: "Bruno",
    last_name: "Ríos",
    photo_path: null,
    is_active: true,
    current_ctl: null,
  };

  it("un atleta sin datos extra no tiene señales (riskSignals=[], riskScore=0)", async () => {
    const supabase = makeFakeSupabase({
      athletes: [{ data: [HEALTHY_ATHLETE], error: null }],
    });
    const rows = await fetchCoachRoster(supabase, "coach-1");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.riskSignals).toEqual([]);
    expect(rows[0]?.riskScore).toBe(0);
  });

  it("surfaces un chip 'thresholds_stale' desde athlete_thresholds.updated_at", async () => {
    const staleDate = new Date(
      Date.now() - 100 * 86_400_000, // 100 días — pasa el umbral de 56
    ).toISOString();
    const supabase = makeFakeSupabase({
      athletes: [{ data: [HEALTHY_ATHLETE], error: null }],
      athlete_thresholds: [
        { data: [{ athlete_id: "a2", updated_at: staleDate }], error: null },
      ],
    });
    const rows = await fetchCoachRoster(supabase, "coach-1");
    const signal = rows[0]?.riskSignals.find((s) => s.kind === "thresholds_stale");
    expect(signal).toBeDefined();
    expect(rows[0]?.riskScore).toBeGreaterThan(0);
  });

  it("cae a planeado (target_tss + current_ctl) cuando no hay actividad real reciente", async () => {
    // `periodizations` se consulta 2 veces dentro de fetchCoachRoster
    // (Q-A de batchCompliance + batchPlannedWeeklyTss) — una única entrada de
    // respuesta sirve para ambas llamadas (fallback a la última del array).
    // Fechas en 2020 para garantizar week_start <= "hoy" sin importar cuándo
    // corra el test.
    const microcycles = [
      { id: "mc1", week_start: "2020-01-06", target_tss: 300 },
      { id: "mc2", week_start: "2020-01-13", target_tss: 300 },
      { id: "mc3", week_start: "2020-01-20", target_tss: 300 },
      { id: "mc4", week_start: "2020-01-27", target_tss: 300 },
      { id: "mc5", week_start: "2020-02-03", target_tss: 500 }, // pico agudo
    ];
    const supabase = makeFakeSupabase({
      athletes: [
        { data: [{ ...HEALTHY_ATHLETE, current_ctl: 45 }], error: null },
      ],
      periodizations: [
        {
          data: [
            {
              athlete_id: "a2",
              mesocycles: [{ microcycles }],
            },
          ],
          error: null,
        },
      ],
    });
    const rows = await fetchCoachRoster(supabase, "coach-1");
    const acwr = rows[0]?.riskSignals.find((s) => s.kind === "acwr_out_of_range");
    expect(acwr).toBeDefined();
    expect(acwr?.source).toBe("planned");
    // Sin strava_activities declaradas → no debería haber señales "real".
    expect(rows[0]?.riskSignals.some((s) => s.source === "real")).toBe(false);
  });
});
