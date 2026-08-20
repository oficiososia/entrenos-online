/**
 * calendar-drift-ficha.test.ts — la FICHA DEPORTIVA viaja también por el
 * camino del RESYNC.
 *
 * POR QUÉ EXISTE (auditoría del núcleo de periodización, 2026-08-20):
 * `resyncCalendarWithFotoCore` llamaba a `assignCatalogWorkouts` SIN
 * `constraints`, a diferencia de su hermano `fillFotoGridCore`
 * (foto-fill-core.ts). Consecuencia real para el coach: pulsar "actualizar
 * las sesiones" sobre un plan ya recortado REINTRODUCÍA disciplinas
 * excluidas por lesión y sesiones por encima del tope de zona de la ficha —
 * el recorte que la foto había aplicado desaparecía en silencio, sin un solo
 * aviso. Lo mismo con `sin_fuerza`, que tampoco llegaba a
 * `assignStrengthSessions`.
 *
 * Los 21 tests de `calendar-drift.test.ts` NO cazaban esto: solo ejercitan
 * `classifyMicrocycleDrift` y `detectCalendarDrift`, las dos funciones PURAS
 * de clasificación. Nadie tocaba `resyncCalendarWithFotoCore`. Un motor con
 * tests verdes y el camino de escritura sin cubrir es exactamente la trampa
 * que este fichero cierra.
 *
 * Lo que FIJA:
 *   1. Con ficha legible, `constraints` llega a las DOS llamadas (endurance y
 *      fuerza) — que es lo que hace que la restricción se IMPONGA, no que
 *      solo se avise.
 *   2. Si la LECTURA de la ficha falla de verdad (57014, no "no desplegada"),
 *      el resync NO se lo traga como "sin restricciones": no inventa
 *      constraints vacíos Y deja dicho `restriccion_ficha_no_disponible` en
 *      `plan_warnings` — audit/errores-tragados-como-vacio (engram).
 *   3. Si la ficha no está desplegada (42P01), se sigue como siempre y sin
 *      ruido: fail-soft deliberado.
 *
 * Qué NO cubre, a propósito: que `assignCatalogWorkouts` APLIQUE bien esos
 * constraints — eso ya lo fija `assign-catalog-workouts.test.ts`. Aquí solo
 * se fija el CABLEADO, que es lo que estaba roto.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

import { resyncCalendarWithFotoCore } from "./calendar-drift";
import { assignCatalogWorkouts } from "./assign-catalog-workouts";
import { assignStrengthSessions } from "./assign-strength-sessions";

// `isEngineSeededAssignment` se conserva del módulo real: calendar-drift lo usa
// para clasificar las filas, y mockearlo dejaría el test midiendo su propio
// mock en vez del comportamiento.
vi.mock("./assign-catalog-workouts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./assign-catalog-workouts")>();
  return { ...actual, assignCatalogWorkouts: vi.fn() };
});

vi.mock("./assign-strength-sessions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./assign-strength-sessions")>();
  return { ...actual, assignStrengthSessions: vi.fn() };
});

// El sembrado de volumen y los niveles no son el objeto de este test: se
// neutralizan para que el fixture no tenga que traer media base de datos.
vi.mock("./seed-plan-volume-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./seed-plan-volume-core")>();
  return {
    ...actual,
    seedPlanVolumeCore: vi.fn(async () => ({ ok: true, longSessionTargets: [] })),
    resolveDisciplineLevels: vi.fn(async () => ({})),
  };
});

/* -------------------------------------------------------------------------- */
/* Fixture                                                                     */
/* -------------------------------------------------------------------------- */

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

const T0 = Date.parse("2026-07-27T14:35:53.000Z");
const at = (offsetMs: number): string => new Date(T0 + offsetMs).toISOString();

/** Fake fluent de siempre (mismo patrón que foto-fill-ficha-warnings.test.ts). */
function makeFakeSupabase(
  tables: Tables,
  missing: ReadonlySet<string> = new Set(),
  customErrors: Readonly<Record<string, { code: string; message: string }>> = {},
) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const from = (table: string): any => {
    const filters: Array<(r: Row) => boolean> = [];
    let action: "select" | "delete" | "write" = "select";
    let payload: Row[] = [];

    const run = (): { data: Row[] | null; error: unknown } => {
      if (missing.has(table)) {
        return { data: null, error: { code: "42P01", message: `relation "${table}" does not exist` } };
      }
      if (customErrors[table]) return { data: null, error: customErrors[table] };
      const src = tables[table] ?? (tables[table] = []);
      const matched = src.filter((r) => filters.every((f) => f(r)));
      if (action === "delete") {
        tables[table] = src.filter((r) => !matched.includes(r));
        return { data: null, error: null };
      }
      if (action === "write") {
        tables[table] = [...src, ...payload];
        return { data: null, error: null };
      }
      return { data: matched, error: null };
    };

    const asRows = (p: unknown): Row[] => (Array.isArray(p) ? (p as Row[]) : [p as Row]);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chain: any = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      eq: (col: string, val: unknown) => {
        filters.push((r) => r[col] === val);
        return chain;
      },
      in: (col: string, vals: unknown[]) => {
        filters.push((r) => vals.includes(r[col]));
        return chain;
      },
      is: (col: string, val: unknown) => {
        filters.push((r) => (r[col] ?? null) === val);
        return chain;
      },
      delete: () => {
        action = "delete";
        return chain;
      },
      insert: (p: unknown) => {
        action = "write";
        payload = asRows(p);
        return chain;
      },
      upsert: (p: unknown) => {
        action = "write";
        payload = asRows(p);
        return chain;
      },
      maybeSingle: async () => {
        const r = run();
        return { data: r.data?.[0] ?? null, error: r.error };
      },
      then: (onOk: (v: unknown) => unknown, onErr?: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(onOk, onErr),
    };
    return chain;
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { from, rpc: async () => ({ data: null, error: null }) } as any;
}

function injuryRow(over: Row = {}): Row {
  return {
    id: "inj-1",
    athlete_id: "AT1",
    body_zone: "rodilla",
    side: null,
    status: "activa",
    severity: null,
    title: null,
    notes: null,
    restrictions: [],
    started_on: "2026-01-01",
    resolved_on: null,
    source: "coach",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...over,
  };
}

/**
 * Semana DESFASADA: la rejilla (foto) se tocó después de que el motor
 * escribiera la asignación, y la fila es reemplazable (del motor, pendiente).
 */
function makeTables(opts: { injuries?: Row[] } = {}): Tables {
  return {
    periodizations: [{ id: "P1", athlete_id: "AT1" }],
    athletes: [{ id: "AT1", equipment_profile: null }],
    athlete_injuries: opts.injuries ?? [],
    mesocycles: [{ id: "M1", periodization_id: "P1" }],
    microcycles: [{ id: "W1", mesocycle_id: "M1", week_start: "2026-09-07" }],
    microcycle_zone_distribution: [{ microcycle_id: "W1", updated_at: at(600_000) }],
    workout_assignments: [
      {
        id: "a1",
        microcycle_id: "W1",
        status: "planned",
        created_at: at(0),
        workout_id: 1234,
        session_id: null,
        scheduled_time: null,
        custom_description: null,
        planned_tss: 61.5,
        generated_status: null,
        override_warmup_session_id: null,
        override_cooldown_session_id: null,
      },
    ],
    plan_warnings: [],
  };
}

const okAssign = {
  ok: true as const,
  created: 1,
  generated: 0,
  preserved: 0,
  unresolved: 0,
  weekSchedules: [],
};

beforeEach(() => {
  // `mock.calls` se ACUMULA entre casos: sin esto, cada test leería la llamada
  // del anterior (calls[0]) y mediría otra cosa.
  vi.clearAllMocks();
  vi.mocked(assignCatalogWorkouts).mockResolvedValue(okAssign as never);
  vi.mocked(assignStrengthSessions).mockResolvedValue({ ok: true, created: 0 } as never);
});

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("resyncCalendarWithFotoCore — la ficha del atleta viaja al asignador", () => {
  it("con lesión legible, los constraints llegan al endurance Y a la fuerza", async () => {
    const tables = makeTables({
      injuries: [injuryRow({ title: "Tendinopatía rotuliana", restrictions: ["tope_zona:carrera:Z2"] })],
    });
    const res = await resyncCalendarWithFotoCore(makeFakeSupabase(tables), "P1", "C1");
    expect(res.ok).toBe(true);

    // ENDURANCE: el 5º argumento son las opciones de assignCatalogWorkouts.
    const opts = vi.mocked(assignCatalogWorkouts).mock.calls[0]?.[4];
    expect(opts?.constraints).toBeDefined();

    // FUERZA: el 4º argumento. Sin esto, `sin_fuerza` solo se avisaría.
    const strengthConstraints = vi.mocked(assignStrengthSessions).mock.calls[0]?.[3];
    expect(strengthConstraints).toBeDefined();

    // Y son LA MISMA ficha, no dos lecturas que puedan divergir.
    expect(strengthConstraints).toBe(opts?.constraints);
  });

  it("si la ficha NO se puede leer, no se inventa 'sin restricciones': se avisa", async () => {
    const tables = makeTables();
    const supabase = makeFakeSupabase(tables, new Set(), {
      athlete_injuries: { code: "57014", message: "canceling statement due to statement timeout" },
    });
    const res = await resyncCalendarWithFotoCore(supabase, "P1", "C1");
    expect(res.ok).toBe(true);

    // Nada de constraints vacíos que el motor leería como "puede hacer de todo".
    const opts = vi.mocked(assignCatalogWorkouts).mock.calls[0]?.[4];
    expect(opts?.constraints).toBeUndefined();

    // Pero el coach se entera: el silencio era el bug.
    const codes = (tables.plan_warnings ?? []).map((w) => w.code);
    expect(codes).toContain("restriccion_ficha_no_disponible");
  });

  it("FAIL-SOFT: si la ficha no está desplegada, el resync sigue y no mete ruido", async () => {
    const tables = makeTables();
    const supabase = makeFakeSupabase(tables, new Set(["athlete_injuries"]));
    const res = await resyncCalendarWithFotoCore(supabase, "P1", "C1");
    expect(res.ok).toBe(true);

    const opts = vi.mocked(assignCatalogWorkouts).mock.calls[0]?.[4];
    expect(opts?.constraints).toBeUndefined();
    expect((tables.plan_warnings ?? []).map((w) => w.code)).toEqual([]);
  });
});
