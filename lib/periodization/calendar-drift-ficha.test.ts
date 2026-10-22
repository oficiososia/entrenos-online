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

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import { resyncCalendarWithFotoCore } from "./calendar-drift";
import { makeFakeSupabase as makeFakeSupabaseCompartido } from "./test-helpers/fake-supabase";
import { assignCatalogWorkouts } from "./assign-catalog-workouts";
import { assignStrengthSessions } from "./assign-strength-sessions";
import { etapaDesdeEstado } from "@/lib/athletes/lesiones/etapas";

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

/**
 * Fake fluent de siempre — desde la cirugía de duplicación 2026-08-21, un
 * adaptador del builder COMPARTIDO (test-helpers/fake-supabase.ts) con la
 * firma y la superficie EXACTAS de la copia que vivía aquí (misma variante que
 * foto-fill-ficha-warnings.test.ts): sin update/neq/not/gte/range/single —
 * ver § "la trampa" en el helper.
 */
function makeFakeSupabase(
  tables: Tables,
  missing: ReadonlySet<string> = new Set(),
  customErrors: Readonly<Record<string, { code: string; message: string }>> = {},
) {
  return makeFakeSupabaseCompartido(tables, {
    missingTables: missing,
    tableErrors: customErrors,
    withoutMethods: ["update", "neq", "not", "gte", "range", "single"],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }).client as any;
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
    // Las restricciones viven en las etapas: una por lesión, con la regla de la migración.
    injury_stages: (opts.injuries ?? []).map((r) => ({
      ...etapaDesdeEstado({
        id: `${String(r.id)}-e1`,
        injuryId: String(r.id),
        status: r.status as "activa",
        started_on: (r.started_on as string | null) ?? null,
        resolved_on: (r.resolved_on as string | null) ?? null,
        restrictions: (r.restrictions as string[]) ?? [],
      }),
    })),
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
  // RELOJ CONGELADO (GUARDA DEL PASADO, J8): W1 arranca el 2026-09-07 FIJO.
  // Con reloj real, en cuanto esa semana quede vivida el resync la filtraría
  // ANTES de llamar al motor mockeado y `mock.calls[0]` sería undefined: el
  // test caducaba solo. Congelado antes de esa semana, W1 es futura siempre.
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(2026, 8, 1, 12, 0, 0));
});
afterEach(() => {
  vi.useRealTimers();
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
