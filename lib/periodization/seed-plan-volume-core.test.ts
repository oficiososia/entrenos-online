import { describe, it, expect, vi, afterEach } from "vitest";

import { seedPlanVolumeCore, type SupabaseLike } from "@/lib/periodization/seed-plan-volume-core";

/**
 * Tests de integración (con Supabase falso, sin red) para los dos arreglos de
 * motores-duplicados que tocan este fichero:
 *
 *  1. Semana de MANTENIMIENTO: el gimnasio ya no hereda GYM_SESSIONS_BY_PHASE
 *     .base=3 (el máximo de la tabla) por el colapso mantenimiento->base de
 *     MotorPhase — usa MAINTENANCE_GYM_SESSIONS=1 (strength-volume.ts).
 *  2. resolveLevelN CANÓNICO: la copia local `resolveLevelNInline` (que
 *     ignoraba `error` por completo) se sustituyó por la de
 *     lib/orchestrator/resolve-athlete-context.ts, que SÍ hace console.warn
 *     en cada camino de fallback — el error deja de tragarse en silencio.
 */

// ---------------------------------------------------------------------------
// Fake Supabase: mismo patrón que resolve-athlete-context.test.ts (chain
// self-thenable) generalizado a N tablas, con .rpc() espiable.
// ---------------------------------------------------------------------------

type TableResponse = { data: unknown; error: unknown };

function makeChain(response: TableResponse) {
  const self: Record<string, unknown> = {
    select: () => self,
    eq: () => self,
    in: () => self,
    maybeSingle: () => self,
    then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
      Promise.resolve(response).then(resolve, reject),
  };
  return self;
}

function makeFakeSupabase(opts: {
  tables: Record<string, TableResponse>;
  rpc: ReturnType<typeof vi.fn>;
}): SupabaseLike {
  const rpcFn = opts.rpc as unknown as (...args: unknown[]) => unknown;
  return {
    from: (table: string) => makeChain(opts.tables[table] ?? { data: [], error: null }),
    rpc: (...args: unknown[]) => rpcFn(...args),
  };
}

/** Escenario mínimo: atleta de carrera (running), 1 mesociclo de mantenimiento, 1 microciclo CARGA. */
function baseTables(overrides: Partial<Record<string, TableResponse>> = {}): Record<string, TableResponse> {
  return {
    periodizations: {
      data: { id: "peri-1", athlete_id: "ath-1", start_date: "2026-01-01", end_date: "2026-06-01" },
      error: null,
    },
    athlete_discipline_levels: { data: [{ discipline_id: 3, level_id: 1 }], error: null },
    athlete_levels: { data: [{ id: 1, n: 5 }], error: null },
    athlete_goal_events: {
      data: [{ distance: "10k", periodization_id: "peri-1", sport: "run", event_date: "2026-05-01" }],
      error: null,
    },
    athletes: {
      data: {
        weekly_hours_target: 6,
        includes_gym: true,
        available_days: [1, 2, 3, 4, 5, 6, 7],
        max_weekly_hours: null,
      },
      error: null,
    },
    coach_dial_overrides: { data: null, error: null },
    // phase_id 10 -> training_phases.code "mantenimiento" (ver abajo).
    mesocycles: { data: [{ id: "meso-1", phase_id: 10 }], error: null },
    training_phases: { data: [{ id: 10, code: "mantenimiento" }], error: null },
    disciplines: {
      data: [
        { id: 1, code: "natacion" },
        { id: 2, code: "ciclismo" },
        { id: 3, code: "carrera" },
        { id: 4, code: "gimnasio" },
      ],
      error: null,
    },
    // CARGA (no REC/RECU/AJUSTE): aísla el efecto de mantenimiento del de
    // semana de descarga (que también reduciría -1 sesión de gym).
    microcycles: {
      data: [{ id: "micro-1", mesocycle_id: "meso-1", microcycle_type: "CARGA", week_start: "2026-01-05" }],
      error: null,
    },
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("seedPlanVolumeCore — fuerza en mantenimiento (fix motores-duplicados)", () => {
  it("una semana de mantenimiento siembra 1 sesión de gimnasio, no 3 (el máximo de la tabla de base)", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    const supabase = makeFakeSupabase({ tables: baseTables(), rpc });

    const result = await seedPlanVolumeCore(supabase, "peri-1", "coach-1");

    expect(result.ok).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
    const rpcArgs = rpc.mock.calls[0]![1] as {
      p_rows: Array<{ discipline_id: number; planned_sessions_count: number | null }>;
    };
    const gymRow = rpcArgs.p_rows.find((r) => r.discipline_id === 4);
    expect(gymRow).toBeDefined();
    // Antes del fix: 3 (heredaba GYM_SESSIONS_BY_PHASE.base, el máximo).
    expect(gymRow?.planned_sessions_count).toBe(1);
  });

  it("una semana de BASE real (no mantenimiento) sigue dando 3 sesiones — no se tocó la doctrina existente", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    const supabase = makeFakeSupabase({
      tables: baseTables({
        training_phases: { data: [{ id: 10, code: "base" }], error: null },
      }),
      rpc,
    });

    const result = await seedPlanVolumeCore(supabase, "peri-1", "coach-1");

    expect(result.ok).toBe(true);
    const rpcArgs = rpc.mock.calls[0]![1] as {
      p_rows: Array<{ discipline_id: number; planned_sessions_count: number | null }>;
    };
    const gymRow = rpcArgs.p_rows.find((r) => r.discipline_id === 4);
    expect(gymRow?.planned_sessions_count).toBe(3);
  });
});

describe("seedPlanVolumeCore — resolveLevelN canónico (fix motores-duplicados)", () => {
  it("si athlete_discipline_levels falla, el nivel cae a N5 pero el error queda VISIBLE (console.warn)", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    const supabase = makeFakeSupabase({
      tables: baseTables({
        athlete_discipline_levels: { data: null, error: { message: "RLS policy violation" } },
      }),
      rpc,
    });

    const result = await seedPlanVolumeCore(supabase, "peri-1", "coach-1");

    // No crashea: el seed sigue adelante con el default N5 (mismo resultado
    // que antes), pero ahora el fallo queda registrado en vez de tragarse.
    expect(result.ok).toBe(true);
    expect(warnSpy).toHaveBeenCalled();
    expect(
      warnSpy.mock.calls.some((call) => String(call[0]).includes("[resolveLevelN]")),
    ).toBe(true);
  });
});
