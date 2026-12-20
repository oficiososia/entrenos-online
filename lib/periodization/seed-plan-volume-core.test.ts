import { describe, it, expect, vi, afterEach } from "vitest";

import { seedPlanVolumeCore, type SupabaseLike } from "@/lib/periodization/seed-plan-volume-core";
import { makeCannedChain } from "./test-helpers/fake-supabase";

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

/**
 * Desde la cirugía de duplicación 2026-08-21, el chain vive en
 * test-helpers/fake-supabase.ts; aquí solo queda la lista de métodos
 * pass-through de la copia local. (El `maybeSingle` compartido resuelve la
 * respuesta directamente en vez de devolver la chain thenable — mismo valor
 * observable al hacer `await`.)
 */
const makeChain = (response: TableResponse) => makeCannedChain(response, ["select", "eq", "in"]);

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

describe("seedPlanVolumeCore — la MODALIDAD sale de la FICHA, no del evento", () => {
  // Decisión del entrenador 2026-08-29: «la ficha del atleta para toda la
  // información que sale, y luego la prueba objetivo».
  //
  // Antes de esto `athletes.modality` NO se leía en ningún punto de
  // lib/periodization/*: la modalidad salía solo de `athlete_goal_events.sport`
  // y, sin evento, `resolveModality(undefined, "custom")` devolvía "triathlon".
  // A un corredor puro al que aún no se le había vinculado la carrera se le
  // sembraban horas de NATACIÓN y CICLISMO, en silencio.
  it("corredor puro SIN evento vinculado: solo siembra carrera (antes sembraba las tres)", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    const supabase = makeFakeSupabase({
      tables: baseTables({
        athlete_goal_events: { data: [], error: null },
        athletes: {
          data: {
            modality: "running_only",
            weekly_hours_target: 6,
            includes_gym: false,
            available_days: [1, 2, 3, 4, 5, 6, 7],
            max_weekly_hours: null,
          },
          error: null,
        },
      }),
      rpc,
    });

    const result = await seedPlanVolumeCore(supabase, "peri-1", "coach-1");
    expect(result.ok).toBe(true);

    const rows = (rpc.mock.calls[0]![1] as {
      p_rows: Array<{ discipline_id: number; planned_duration_s: number | null }>;
    }).p_rows;
    // 1 = natacion, 2 = ciclismo, 3 = carrera (ver `disciplines` en baseTables).
    expect(rows.some((r) => r.discipline_id === 3)).toBe(true);
    expect(rows.filter((r) => r.discipline_id === 1 || r.discipline_id === 2)).toEqual([]);
  });

  it("ciclista puro SIN evento: solo ciclismo", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    const supabase = makeFakeSupabase({
      tables: baseTables({
        athlete_goal_events: { data: [], error: null },
        athletes: {
          data: {
            modality: "cycling_only",
            weekly_hours_target: 8,
            includes_gym: false,
            available_days: [1, 2, 3, 4, 5, 6, 7],
            max_weekly_hours: null,
          },
          error: null,
        },
      }),
      rpc,
    });

    await seedPlanVolumeCore(supabase, "peri-1", "coach-1");
    const rows = (rpc.mock.calls[0]![1] as {
      p_rows: Array<{ discipline_id: number }>;
    }).p_rows;
    expect(rows.some((r) => r.discipline_id === 2)).toBe(true);
    expect(rows.filter((r) => r.discipline_id === 1 || r.discipline_id === 3)).toEqual([]);
  });

  it("la FICHA gana al evento cuando se contradicen", async () => {
    // Ficha de corredor + triatlón olímpico vinculado: manda la ficha. El coach
    // lo ve por el aviso `modalidad_contradictoria` (plan-warnings.ts).
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    const supabase = makeFakeSupabase({
      tables: baseTables({
        athlete_goal_events: {
          data: [
            {
              distance: "olympic",
              periodization_id: "peri-1",
              sport: "triathlon",
              event_date: "2026-05-01",
            },
          ],
          error: null,
        },
        athletes: {
          data: {
            modality: "running_only",
            weekly_hours_target: 6,
            includes_gym: false,
            available_days: [1, 2, 3, 4, 5, 6, 7],
            max_weekly_hours: null,
          },
          error: null,
        },
      }),
      rpc,
    });

    await seedPlanVolumeCore(supabase, "peri-1", "coach-1");
    const rows = (rpc.mock.calls[0]![1] as {
      p_rows: Array<{ discipline_id: number }>;
    }).p_rows;
    expect(rows.filter((r) => r.discipline_id === 1 || r.discipline_id === 2)).toEqual([]);
  });

  it("ficha TRIATLÓN + evento de DUATLÓN: el evento afina (la ficha no sabe decir duatlón)", async () => {
    // 2 de los 28 atletas de la base están exactamente en este caso. Una regla
    // «manda la ficha» a secas les habría borrado el duatlón.
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    const supabase = makeFakeSupabase({
      tables: baseTables({
        athlete_goal_events: {
          data: [
            {
              distance: "olympic",
              periodization_id: "peri-1",
              sport: "duathlon",
              event_date: "2026-05-01",
            },
          ],
          error: null,
        },
        athletes: {
          data: {
            modality: "triathlon",
            weekly_hours_target: 10,
            includes_gym: false,
            available_days: [1, 2, 3, 4, 5, 6, 7],
            max_weekly_hours: null,
          },
          error: null,
        },
      }),
      rpc,
    });

    await seedPlanVolumeCore(supabase, "peri-1", "coach-1");
    const rows = (rpc.mock.calls[0]![1] as {
      p_rows: Array<{ discipline_id: number }>;
    }).p_rows;
    expect(rows.some((r) => r.discipline_id === 2)).toBe(true); // ciclismo
    expect(rows.some((r) => r.discipline_id === 3)).toBe(true); // carrera
    expect(rows.filter((r) => r.discipline_id === 1)).toEqual([]); // sin natación
  });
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

  it("una semana de BASE real (no mantenimiento) da 2 sesiones con 6 h/semana — la fase pide 3 y el DIAL DE HORAS lo baja", async () => {
    // CAMBIO DE DOCTRINA 2026-08-16: el gimnasio ya no depende solo de la fase.
    // «Se puede ajustar la carga de gimnasio en función de las horas: uno, dos
    // o tres días máximo de gym a la semana». Este atleta declara 6 h/semana;
    // tres sesiones de fuerza serían ~37% de su semana, así que el techo por
    // horas es 2 aunque la fase base pida 3 (ver GYM_TOPE_POR_HORAS,
    // doctrina-gimnasio.ts). No es el cap de agenda: aquí hay 7 días libres.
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
    expect(gymRow?.planned_sessions_count).toBe(2);
    // Y con la agenda holgada NO ha cedido nada: ningún aviso de reparto.
    expect(result.ok && result.cesionesGimnasio).toBeUndefined();
  });

  it("el MISMO atleta con 12 h/semana sí llega a las 3 sesiones que pide la fase base", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    const supabase = makeFakeSupabase({
      tables: baseTables({
        training_phases: { data: [{ id: 10, code: "base" }], error: null },
        athletes: {
          data: {
            weekly_hours_target: 12,
            includes_gym: true,
            available_days: [1, 2, 3, 4, 5, 6, 7],
            max_weekly_hours: null,
          },
          error: null,
        },
      }),
      rpc,
    });

    const result = await seedPlanVolumeCore(supabase, "peri-1", "coach-1");

    expect(result.ok).toBe(true);
    const rpcArgs = rpc.mock.calls[0]![1] as {
      p_rows: Array<{ discipline_id: number; planned_sessions_count: number | null }>;
    };
    expect(rpcArgs.p_rows.find((r) => r.discipline_id === 4)?.planned_sessions_count).toBe(3);
  });

  it("includes_gym = false ⇒ ninguna fila de gimnasio y ninguna cesión", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    const supabase = makeFakeSupabase({
      tables: baseTables({
        training_phases: { data: [{ id: 10, code: "base" }], error: null },
        athletes: {
          data: {
            weekly_hours_target: 12,
            includes_gym: false,
            available_days: [1, 2],
            max_weekly_hours: null,
          },
          error: null,
        },
      }),
      rpc,
    });

    const result = await seedPlanVolumeCore(supabase, "peri-1", "coach-1");

    expect(result.ok).toBe(true);
    const rpcArgs = rpc.mock.calls[0]![1] as {
      p_rows: Array<{ discipline_id: number; planned_sessions_count: number | null }>;
    };
    expect(rpcArgs.p_rows.find((r) => r.discipline_id === 4)).toBeUndefined();
    expect(result.ok ? result.cesionesGimnasio : undefined).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// EL REPARTO DEL GIMNASIO llega hasta la SIEMBRA (no se queda en el cálculo)
// ---------------------------------------------------------------------------

/** Escenario de carrera con `n` días entrenables. 10k · base · N5 → 4 sesiones. */
function tablasConDias(dias: number[]): Record<string, TableResponse> {
  return baseTables({
    training_phases: { data: [{ id: 10, code: "base" }], error: null },
    athletes: {
      data: {
        weekly_hours_target: 6,
        includes_gym: true,
        available_days: dias,
        max_weekly_hours: null,
      },
      error: null,
    },
  });
}

async function sembrar(dias: number[]) {
  const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
  const supabase = makeFakeSupabase({ tables: tablasConDias(dias), rpc });
  const result = await seedPlanVolumeCore(supabase, "peri-1", "coach-1");
  const rpcArgs = rpc.mock.calls[0]?.[1] as
    | { p_rows: Array<{ discipline_id: number; planned_sessions_count: number | null; planned_duration_s: number | null }> }
    | undefined;
  return { result, rows: rpcArgs?.p_rows ?? [] };
}

describe("seedPlanVolumeCore — el orden de cesión del gimnasio, cableado de punta a punta", () => {
  it("agenda holgada (7 días): nada cede y no se devuelve ninguna cesión", async () => {
    const { result, rows } = await sembrar([1, 2, 3, 4, 5, 6, 7]);
    expect(result.ok).toBe(true);
    expect(result.ok && result.cesionesGimnasio).toBeUndefined();
    expect(rows.find((r) => r.discipline_id === 3)?.planned_sessions_count).toBe(4);
    expect(rows.find((r) => r.discipline_id === 4)?.planned_sessions_count).toBe(2);
  });

  it("agenda justa (2 días): la fuerza COMPARTE día y la resistencia NO pierde ni una sesión", async () => {
    // capacidad 2×2 = 4; 4 carrera + 2 gym = 6 → faltan 2 huecos.
    const { result, rows } = await sembrar([1, 2]);
    expect(result.ok).toBe(true);
    // La resistencia sigue con sus 4 sesiones y el gimnasio con las 2 suyas.
    expect(rows.find((r) => r.discipline_id === 3)?.planned_sessions_count).toBe(4);
    expect(rows.find((r) => r.discipline_id === 4)?.planned_sessions_count).toBe(2);
    const ces = result.ok ? result.cesionesGimnasio : undefined;
    expect(ces?.semanasComparteDia).toBe(1);
    expect(ces?.sesionesCompartidas).toBe(2);
    expect(ces?.semanasFrecuenciaRecortada).toBe(0);
    expect(ces?.semanasVolumenRecortado).toBe(0);
  });

  it("agenda imposible (1 día): se agotan los cuatro escalones — y las HORAS se recortan DE VERDAD", async () => {
    const holgada = await sembrar([1, 2, 3, 4, 5, 6, 7]);
    const apretada = await sembrar([1]);

    expect(apretada.result.ok).toBe(true);
    const ces = apretada.result.ok ? apretada.result.cesionesGimnasio : undefined;
    expect(ces?.semanasComparteDia).toBe(1);
    expect(ces?.semanasGymRecortado).toBe(1);
    expect(ces?.sesionesGymRecortadas).toBe(1); // 2 → 1 (el suelo de la fase)
    expect(ces?.semanasVolumenRecortado).toBe(1);
    expect(ces?.semanasFrecuenciaRecortada).toBe(1);
    expect(ces?.sesionesResistenciaPerdidas).toBe(2); // 4 → 2

    // LO QUE ESTE TEST EXISTE PARA CAZAR: que el recorte de horas se APLIQUE.
    // Un factor calculado y no usado sería exactamente el patrón que este
    // proyecto persigue — la regla que se calcula, se muestra y no se aplica.
    const horasHolgada = holgada.rows.find((r) => r.discipline_id === 3)?.planned_duration_s ?? 0;
    const horasApretada = apretada.rows.find((r) => r.discipline_id === 3)?.planned_duration_s ?? 0;
    expect(horasHolgada).toBeGreaterThan(0);
    // Recorte máximo de la banda (10-20%): 4 → 2 sesiones pide más del 20%.
    expect(horasApretada).toBeCloseTo(horasHolgada * 0.8, 0);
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

// ---------------------------------------------------------------------------
// J3 · «EL PLAN NO RESPIRA» — el techo de días de doctrina, cableado a la siembra
// ---------------------------------------------------------------------------

/** Filtros acumulados de un `.delete().eq(...).eq(...)` sobre plan_warnings. */
type DeleteCall = Array<[string, unknown]>;

/**
 * Fake con la tabla `plan_warnings` GRABADA: los canned chains de arriba no
 * tienen `.upsert`/`.delete` (y el seed lo tolera — el aviso es no-fatal), pero
 * estos tests existen justo para ver el aviso, así que aquí sí se sirve.
 */
function makeFakeSupabaseJ3(opts: { tables: Record<string, TableResponse> }): {
  supabase: SupabaseLike;
  upserts: Array<{ periodization_id: string; code: string; message: string }>;
  deletes: DeleteCall[];
  rpc: ReturnType<typeof vi.fn>;
} {
  const upserts: Array<{ periodization_id: string; code: string; message: string }> = [];
  const deletes: DeleteCall[] = [];
  const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
  const rpcFn = rpc as unknown as (...args: unknown[]) => unknown;
  const supabase: SupabaseLike = {
    from: (table: string) => {
      if (table === "plan_warnings") {
        const filters: DeleteCall = [];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const chain: any = {
          upsert: (row: { periodization_id: string; code: string; message: string }) => {
            upserts.push(row);
            return Promise.resolve({ error: null });
          },
          delete: () => chain,
          eq: (col: string, val: unknown) => {
            filters.push([col, val]);
            return chain;
          },
          then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => {
            deletes.push([...filters]);
            return Promise.resolve({ data: null, error: null }).then(resolve, reject);
          },
        };
        return chain;
      }
      return makeChain(opts.tables[table] ?? { data: [], error: null });
    },
    rpc: (...args: unknown[]) => rpcFn(...args),
  };
  return { supabase, upserts, deletes, rpc };
}

/** Escenario de carrera (10k · base) con los días entrenables dados. */
function tablasJ3(availableDays: number[] | null): Record<string, TableResponse> {
  return baseTables({
    training_phases: { data: [{ id: 10, code: "base" }], error: null },
    athletes: {
      data: {
        weekly_hours_target: 6,
        includes_gym: true,
        available_days: availableDays,
        max_weekly_hours: null,
      },
      error: null,
    },
  });
}

async function sembrarJ3(availableDays: number[] | null, tables?: Record<string, TableResponse>) {
  const fake = makeFakeSupabaseJ3({ tables: tables ?? tablasJ3(availableDays) });
  const result = await seedPlanVolumeCore(fake.supabase, "peri-1", "coach-1");
  const rpcArgs = fake.rpc.mock.calls[0]?.[1] as
    | { p_rows: Array<{ discipline_id: number; planned_sessions_count: number | null }> }
    | undefined;
  return { ...fake, result, rows: rpcArgs?.p_rows ?? [] };
}

describe("seedPlanVolumeCore — J3: días disponibles = techo ofrecido, no cuota a llenar", () => {
  it("7 días declarados → AVISA que el plan entrena 5 (nunca en silencio), y la semana que cabe no pierde nada", async () => {
    const { result, rows, upserts } = await sembrarJ3([1, 2, 3, 4, 5, 6, 7]);
    expect(result.ok).toBe(true);

    const aviso = upserts.find((u) => u.code === "dias_entreno_recortados");
    expect(aviso).toBeDefined();
    expect(aviso?.periodization_id).toBe("peri-1");
    expect(aviso?.message).toContain("declara 7");
    expect(aviso?.message).toContain("máximo de 5 días");
    expect(aviso?.message).toContain("Ristolainen");

    // La semana del 10k (4 carrera + 2 gym) cabe de sobra en 5×2: el techo
    // recorta DÍAS, no una semana que ya respira.
    expect(rows.find((r) => r.discipline_id === 3)?.planned_sessions_count).toBe(4);
    expect(rows.find((r) => r.discipline_id === 4)?.planned_sessions_count).toBe(2);
    expect(result.ok && result.cesionesGimnasio).toBeUndefined();
  });

  it("4 días declarados → SIN CAMBIO y SIN aviso: el aviso PUEDE no dispararse (y se retira si quedó de antes)", async () => {
    const { result, rows, upserts, deletes } = await sembrarJ3([1, 2, 3, 4]);
    expect(result.ok).toBe(true);
    expect(upserts.find((u) => u.code === "dias_entreno_recortados")).toBeUndefined();
    // Limpieza del aviso viejo (mismo patrón que syncDayAvailabilityWarning).
    expect(
      deletes.some((call) =>
        call.some(([col, val]) => col === "code" && val === "dias_entreno_recortados"),
      ),
    ).toBe(true);
    expect(rows.find((r) => r.discipline_id === 3)?.planned_sessions_count).toBe(4);
    expect(rows.find((r) => r.discipline_id === 4)?.planned_sessions_count).toBe(2);
  });

  it("5 días declarados (justo el techo) → tampoco avisa: la frontera no recorta", async () => {
    const { result, upserts } = await sembrarJ3([1, 2, 3, 4, 5]);
    expect(result.ok).toBe(true);
    expect(upserts.find((u) => u.code === "dias_entreno_recortados")).toBeUndefined();
  });

  it("sin días declarados (null → el motor asume 7) el aviso NO miente: dice «asume», no «declara»", async () => {
    const { result, upserts } = await sembrarJ3(null);
    expect(result.ok).toBe(true);
    const aviso = upserts.find((u) => u.code === "dias_entreno_recortados");
    expect(aviso).toBeDefined();
    expect(aviso?.message).toContain("asume 7");
    expect(aviso?.message).not.toContain("declara 7");
  });

  it("triatlón sprint con 7 días: la capacidad es 10 huecos (5×2), no 14 — el gym comparte día y NADA se pierde", async () => {
    // 9 de resistencia + 3 de gym = 12. Pre-fix (capacidad 7×2=14) esto cabía
    // sin ceder nada — y el scheduler lo esparcía por los 7 días. Post-fix la
    // capacidad es 10: el paso (a) de la doctrina hace compartir día a 2
    // sesiones de fuerza y la resistencia queda INTACTA.
    const tables = baseTables({
      training_phases: { data: [{ id: 10, code: "base" }], error: null },
      athlete_goal_events: {
        data: [{ distance: "sprint", periodization_id: "peri-1", sport: "triathlon", event_date: "2026-05-01" }],
        error: null,
      },
      athletes: {
        data: {
          weekly_hours_target: 16,
          includes_gym: true,
          available_days: [1, 2, 3, 4, 5, 6, 7],
          max_weekly_hours: null,
        },
        error: null,
      },
    });
    const { result, rows, upserts } = await sembrarJ3(null, tables);
    expect(result.ok).toBe(true);

    // Resistencia intacta (3+3+3) y el gym entero (3).
    expect(rows.find((r) => r.discipline_id === 1)?.planned_sessions_count).toBe(3);
    expect(rows.find((r) => r.discipline_id === 2)?.planned_sessions_count).toBe(3);
    expect(rows.find((r) => r.discipline_id === 3)?.planned_sessions_count).toBe(3);
    expect(rows.find((r) => r.discipline_id === 4)?.planned_sessions_count).toBe(3);

    // La huella del techo: 2 sesiones de fuerza COMPARTEN día — con capacidad
    // 14 (pre-fix) esta cesión no existía y cesionesGimnasio venía undefined.
    const ces = result.ok ? result.cesionesGimnasio : undefined;
    expect(ces?.semanasComparteDia).toBe(1);
    expect(ces?.sesionesCompartidas).toBe(2);
    expect(ces?.semanasFrecuenciaRecortada).toBe(0);

    // Y el aviso del recorte de días viaja igual.
    expect(upserts.find((u) => u.code === "dias_entreno_recortados")).toBeDefined();
  });
});

describe("seedPlanVolumeCore — horas del BLOQUE: override de la ficha, vacío = hereda (12-oct)", () => {
  /** Segundos de carrera sembrados en la única semana del escenario base. */
  async function segundosDeCarrera(
    horasDelMesociclo: number | null,
    grupo?: { horas: number; excepcion: boolean; max?: number | null },
    maxDeLaFicha: number | null = null,
  ): Promise<number> {
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    const supabase = makeFakeSupabase({
      tables: baseTables({
        ...(grupo
          ? {
              athlete_group_members: {
                data: {
                  athlete_id: "ath-1",
                  group_id: "g1",
                  ciclo_propio: false,
                  dias_horas_propios: grupo.excepcion,
                  athlete_groups: {
                    id: "g1",
                    name: "Élite",
                    color: "azul",
                    recovery_cycle_weeks: null,
                    available_days: null,
                    weekly_hours_target: grupo.horas,
                    max_weekly_hours: grupo.max ?? null,
                  },
                },
                error: null,
              },
            }
          : {}),
        athletes: {
          data: {
            modality: "running_only",
            weekly_hours_target: 6,
            includes_gym: false,
            available_days: [1, 2, 3, 4, 5, 6, 7],
            max_weekly_hours: maxDeLaFicha,
          },
          error: null,
        },
        mesocycles: {
          data: [{ id: "meso-1", phase_id: 10, weekly_hours_target: horasDelMesociclo }],
          error: null,
        },
      }),
      rpc,
    });
    const result = await seedPlanVolumeCore(supabase, "peri-1", "coach-1");
    expect(result.ok).toBe(true);
    const rows = (rpc.mock.calls[0]![1] as {
      p_rows: Array<{ discipline_id: number; planned_duration_s: number | null }>;
    }).p_rows;
    return rows.find((r) => r.discipline_id === 3)?.planned_duration_s ?? 0;
  }

  it("el bloque con 12 h siembra el doble que el mismo bloque heredando las 6 h de la ficha", async () => {
    const heredadas = await segundosDeCarrera(null);
    const delBloque = await segundosDeCarrera(12);
    expect(heredadas).toBeGreaterThan(0);
    // Antes del 12-oct las dos salían iguales: el motor ignoraba las del bloque.
    expect(delBloque).toBeCloseTo(heredadas * 2, -2);
  });

  it("con GRUPO: sin horas del bloque mandan las del grupo; con la excepción, las de la ficha", async () => {
    const ficha = await segundosDeCarrera(null);
    expect(await segundosDeCarrera(null, { horas: 12, excepcion: false })).toBeCloseTo(ficha * 2, -2);
    expect(await segundosDeCarrera(null, { horas: 12, excepcion: true })).toBe(ficha);
    // El bloque sigue mandando sobre el grupo.
    expect(await segundosDeCarrera(6, { horas: 12, excepcion: false })).toBe(ficha);
  });

  it("el TECHO es el máximo de quien manda, con su referencia (16-oct: 15 h del grupo recortadas al máximo de la ficha)", async () => {
    const ficha = await segundosDeCarrera(null);
    // Grupo 12 h sin máximo; la ficha dice máximo 7: manda el grupo entero, sin techo de la ficha.
    expect(await segundosDeCarrera(null, { horas: 12, excepcion: false }, 7)).toBeCloseTo(ficha * 2, -2);
    // Con máximo del grupo, ese es el techo (5 h: por debajo de lo que siembra
    // la fase base con 12 h, para que muerda).
    const conTecho = await segundosDeCarrera(null, { horas: 12, excepcion: false, max: 5 }, 7);
    expect(conTecho).toBeLessThan(ficha * 2 - 60);
    expect(conTecho).toBeGreaterThan(ficha);
    // Con la excepción, la ficha entera: sus 6 h con su techo de 7 (no recorta).
    expect(await segundosDeCarrera(null, { horas: 12, excepcion: true, max: 5 }, 7)).toBe(ficha);
    // Sin grupo, el techo de la ficha recorta como siempre.
    expect(await segundosDeCarrera(12, undefined, 7)).toBeLessThan(ficha * 2 - 60);
  });
});

describe("seedPlanVolumeCore — las horas de una semana puestas a mano (18-oct-2026)", () => {
  type Fila = { discipline_id: number; planned_duration_s: number | null };
  const resistencia = (rows: Fila[]) =>
    rows.filter((r) => r.discipline_id <= 3).reduce((s, r) => s + (r.planned_duration_s ?? 0), 0) / 3600;
  async function sembrar(micro: Record<string, unknown>, athletes?: Record<string, unknown>): Promise<Fila[]> {
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    const supabase = makeFakeSupabase({
      tables: baseTables({
        microcycles: {
          data: [{ id: "micro-1", mesocycle_id: "meso-1", microcycle_type: "CARGA", week_start: "2026-01-05", ...micro }],
          error: null,
        },
        ...(athletes
          ? {
              athletes: {
                data: { weekly_hours_target: 6, includes_gym: false, available_days: [1, 2, 3, 4, 5, 6, 7], ...athletes },
                error: null,
              },
            }
          : {}),
      }),
      rpc,
    });
    const r = await seedPlanVolumeCore(supabase, "peri-1", "coach-1");
    expect(r.ok).toBe(true);
    return (rpc.mock.calls[0]![1] as { p_rows: Fila[] }).p_rows;
  }

  it("la semana suma EXACTAMENTE las horas puestas, por encima de lo calculado", async () => {
    const calculado = resistencia(await sembrar({}));
    expect(Math.abs(calculado - 9)).toBeGreaterThan(0.5);
    expect(resistencia(await sembrar({ planned_hours_override: 9 }))).toBeCloseTo(9, 2);
  });

  it("numeric llega como texto: también vale; y manda sobre el techo declarado", async () => {
    expect(resistencia(await sembrar({ planned_hours_override: "4.5" }))).toBeCloseTo(4.5, 2);
    const conTecho = resistencia(await sembrar({ planned_hours_override: 9 }, { max_weekly_hours: 5 }));
    expect(conTecho).toBeCloseTo(9, 2);
  });

  it("sin horas a mano (o sin la columna), lo de siempre", async () => {
    expect(resistencia(await sembrar({ planned_hours_override: null }))).toBeCloseTo(resistencia(await sembrar({})), 5);
  });
});

describe("seedPlanVolumeCore — los diales de individualización ya no mueven las horas (fase 11)", () => {
  // Retirados el 20-dic-2026 con su pantalla: un «volume_vs_intensity» a −1
  // guardado de antes recortaba un 12 % las horas sin que nadie lo viera.
  it("con el dial a −1 guardado siembra las MISMAS horas que sin dial", async () => {
    const sembrar = async (dial: TableResponse) => {
      const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
      const supabase = makeFakeSupabase({ tables: baseTables({ coach_dial_overrides: dial }), rpc });
      const result = await seedPlanVolumeCore(supabase, "peri-1", "coach-1");
      expect(result.ok).toBe(true);
      return (rpc.mock.calls[0]![1] as { p_rows: unknown[] }).p_rows;
    };
    const sin = await sembrar({ data: null, error: null });
    const con = await sembrar({ data: { value: -1 }, error: null });
    expect(sin.length).toBeGreaterThan(0);
    expect(con).toEqual(sin);
  });
});
