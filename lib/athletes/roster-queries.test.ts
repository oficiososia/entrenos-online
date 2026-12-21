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

/**
 * La forma PREVISTA del plan (camino «previsto» de las señales) es la del mapa
 * de temporada, leída en UNA tanda para todos (`leerFormasDePlanes`). Aquí se
 * fija lo que devuelve para cada atleta pedido.
 */
const formaDelPlan = vi.hoisted(() => ({ respuesta: null as unknown }));
vi.mock("@/lib/periodization/forma-del-plan-queries", () => ({
  leerFormasDePlanes: vi.fn(async (_s: unknown, pedidos: Array<{ athleteId: string }>) =>
    new Map(pedidos.map((p) => [p.athleteId, formaDelPlan.respuesta])),
  ),
}));
import { leerFormasDePlanes } from "@/lib/periodization/forma-del-plan-queries";

import type { Database } from "@/lib/database.types";
import {
  countCoachAthletes,
  countCoachPeriodizations,
  countTestAthletes,
  fetchCoachAthleteOptions,
  fetchCoachRoster,
  fetchTestAthleteIds,
} from "@/lib/athletes/roster-queries";

type SC = SupabaseClient<Database>;

type FakeResult = {
  data?: unknown[] | null;
  error?: { code?: string; message?: string } | null;
  count?: number | null;
  /**
   * `status` HTTP de PostgREST. Importa porque cuando la consulta es de solo
   * recuento (`head: true`) y falla, el cuerpo viene VACÍO y el status es el
   * único dato que queda — ver `lib/athletes/query-errors.ts`.
   */
  status?: number;
};

/** Filtros `.eq(col, value)` observados, para poder afirmar que se aplican. */
type EqCall = { column: string; value: unknown };

function makeBuilder(result: FakeResult, eqCalls: EqCall[] = []) {
  const builder: Record<string, unknown> = {
    select: () => builder,
    eq: (column: string, value: unknown) => {
      eqCalls.push({ column, value });
      return builder;
    },
    in: () => builder,
    neq: () => builder,
    not: (column: string, op: string, value: unknown) => {
      eqCalls.push({ column: `not:${column}:${op}`, value });
      return builder;
    },
    gte: () => builder,
    lte: () => builder,
    order: () => builder,
    limit: () => builder,
    // `.range()` — lo usa `batchPmc` para paginar por encima del tope de 1.000
    // filas de PostgREST. Sin esta línea el builder no lo tiene y la consulta
    // revienta con "range is not a function".
    range: () => builder,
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
  /** `.eq()` observados por tabla y por número de llamada a `.from(tabla)`. */
  const eqCalls: Record<string, EqCall[][]> = {};
  const client = {
    from(table: string) {
      const idx = callIndex[table] ?? 0;
      callIndex[table] = idx + 1;
      const list = responses[table] ?? [{ data: [], error: null, count: 0 }];
      const result = list[idx] ?? list[list.length - 1];
      const perCall = (eqCalls[table] ??= []);
      perCall[idx] = [];
      return makeBuilder(result, perCall[idx]);
    },
    storage: {
      from: () => ({ createSignedUrls: async () => ({ data: [], error: null }) }),
    },
  };
  return Object.assign(client as unknown as SC, {
    /** Filtros `.eq()` de la n-ésima consulta a `table` (0-indexed). */
    __eqCalls: (table: string, nth = 0): EqCall[] => eqCalls[table]?.[nth] ?? [],
  });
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
    expect(supabase.__eqCalls("athletes")).toContainEqual({
      column: "is_test",
      value: false,
    });
  });

  it("includeTest:true returns the unfiltered count", async () => {
    const supabase = makeFakeSupabase({ athletes: [{ count: 14, error: null }] });
    const n = await countCoachAthletes(supabase, "coach-1", { includeTest: true });
    expect(n).toBe(14);
    expect(supabase.__eqCalls("athletes")).not.toContainEqual({
      column: "is_test",
      value: false,
    });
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

  it("PROPAGATES (does not return 0) on a genuine (non-missing-column) error — audit/errores-tragados-como-vacio", async () => {
    const supabase = makeFakeSupabase({
      athletes: [{ count: null, error: { code: "500", message: "boom" } }],
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    // Antes devolvía 0 — indistinguible de "coach sin atletas" en el saludo y
    // en la cabecera del dashboard. El dashboard atrapa esta excepción POR
    // SECCIÓN (app/(app)/dashboard/page.tsx) y pinta un aviso.
    await expect(countCoachAthletes(supabase, "coach-1")).rejects.toThrow();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("PROPAGATES with the 57014 (statement timeout) code intact in the message", async () => {
    const supabase = makeFakeSupabase({
      athletes: [
        {
          count: null,
          error: { code: "57014", message: "canceling statement due to statement timeout" },
        },
      ],
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(countCoachAthletes(supabase, "coach-1")).rejects.toThrow(/57014/);
    errorSpy.mockRestore();
  });

  it("PROPAGATES on a connection failure (no Postgres code)", async () => {
    const supabase = makeFakeSupabase({
      athletes: [{ count: null, error: { message: "fetch failed" } }],
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(countCoachAthletes(supabase, "coach-1")).rejects.toThrow(/fetch failed/);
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

  it("PROPAGATES (does not return 0) on a genuine 57014 timeout", async () => {
    const supabase = makeFakeSupabase({
      athletes: [
        {
          count: null,
          error: { code: "57014", message: "canceling statement due to statement timeout" },
        },
      ],
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(countTestAthletes(supabase, "coach-1")).rejects.toThrow(/57014/);
    errorSpy.mockRestore();
  });

  /**
   * REGRESIÓN del defecto reproducido en vivo. El servidor escupía:
   *
   *     [countTestAthletes] { message: '' }
   *     [RosterSection] Error: [countTestAthletes]:  (código ?)
   *
   * Sin mensaje, sin código, sin tabla y sin estado — y la consulta era
   * CORRECTA (con permisos plenos devuelve 13 filas). El cuerpo llegaba vacío
   * porque `countTestAthletes` pide solo el recuento (`head: true`) y
   * PostgREST no manda cuerpo en esas: comprobado contra el PostgREST real,
   * un JWT rechazado da `{ status: 401, error: { message: "" } }`.
   *
   * OJO con la lectura fácil: "sin sesión" NO produce esto. Un cliente con la
   * anon key y sin sesión pasa por la RLS y recibe `{ count: 0, error: null }`
   * —la RLS FILTRA, no rechaza—. Para un 401 hace falta un token PRESENTE y
   * rechazado (caducado o inválido).
   */
  it("401 con cuerpo vacío: el mensaje dice la tabla, el estado y que la sesión fue rechazada — ya no «(código ?)»", async () => {
    const supabase = makeFakeSupabase({
      athletes: [{ count: null, error: { message: "" }, status: 401 }],
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    // `.then(onOk, onErr)` y no `.catch`: countTestAthletes devuelve
    // Promise<number>, así que un catch daría `number | Error` y TS no deja
    // leer `.message`. Si NO lanza, `null` hace fallar el toBeInstanceOf.
    const err = await countTestAthletes(supabase, "coach-1").then(
      () => null,
      (e: unknown) => e as Error,
    );

    expect(err).toBeInstanceOf(Error);
    if (err == null) throw new Error("countTestAthletes debía lanzar y no lanzó");
    expect(err.message).toContain("countTestAthletes");
    expect(err.message).toContain("athletes"); // contra qué tabla iba
    expect(err.message).toContain("401"); // qué respondió el servidor
    expect(err.message).toMatch(/RECHAZÓ la sesión/); // de quién es la culpa
    // El mensaje mudo de antes no puede volver.
    expect(err.message).not.toMatch(/\(código \?\)/);

    errorSpy.mockRestore();
  });
});

describe("fetchTestAthleteIds", () => {
  it("devuelve el conjunto de ids `is_test=true` del coach", async () => {
    const supabase = makeFakeSupabase({
      athletes: [{ data: [{ id: "t1" }, { id: "t2" }], error: null }],
    });
    const ids = await fetchTestAthleteIds(supabase);
    expect([...ids].sort()).toEqual(["t1", "t2"]);
    expect(supabase.__eqCalls("athletes")).toContainEqual({
      column: "is_test",
      value: true,
    });
  });

  it("NO filtra por coach_id: con clubes la RLS deja ver atletas de prueba de otro entrenador", async () => {
    const supabase = makeFakeSupabase({
      athletes: [{ data: [{ id: "t-del-club" }], error: null }],
    });
    const ids = await fetchTestAthleteIds(supabase);
    expect([...ids]).toEqual(["t-del-club"]);
    expect(supabase.__eqCalls("athletes").map((c) => c.column)).not.toContain("coach_id");
  });

  it("NO filtra por is_active: un atleta de prueba inactivo sigue teniendo planes", async () => {
    const supabase = makeFakeSupabase({
      athletes: [{ data: [{ id: "t1" }], error: null }],
    });
    await fetchTestAthleteIds(supabase);
    expect(supabase.__eqCalls("athletes").map((c) => c.column)).not.toContain(
      "is_active",
    );
  });

  it("devuelve un conjunto vacío (sin console.error) si la columna no existe todavía", async () => {
    const supabase = makeFakeSupabase({
      athletes: [{ data: null, error: MISSING_COLUMN_ERROR }],
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const ids = await fetchTestAthleteIds(supabase);
    expect(ids.size).toBe(0);
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});

describe("countCoachPeriodizations", () => {
  it("por defecto cuenta sólo los planes de atletas NO de prueba", async () => {
    const supabase = makeFakeSupabase({
      periodizations: [{ count: 2, error: null }],
    });
    const n = await countCoachPeriodizations(supabase);
    expect(n).toBe(2);
    expect(supabase.__eqCalls("periodizations")).toContainEqual({
      column: "athletes.is_test",
      value: false,
    });
  });

  it("includeTest:true cuenta todos, sin join ni filtro", async () => {
    const supabase = makeFakeSupabase({
      periodizations: [{ count: 16, error: null }],
    });
    const n = await countCoachPeriodizations(supabase, { includeTest: true });
    expect(n).toBe(16);
    // Sin join ni filtro de prueba — pero un plan de GRUPO (athlete_id null)
    // no es un plan de atleta y no cuenta (plan del grupo, fase 2).
    expect(supabase.__eqCalls("periodizations")).toEqual([
      { column: "not:athlete_id:is", value: null },
    ]);
  });

  it("cae al conteo sin filtrar cuando la columna is_test no existe (pre-deploy)", async () => {
    const supabase = makeFakeSupabase({
      periodizations: [
        { count: null, error: MISSING_COLUMN_ERROR },
        { count: 16, error: null },
      ],
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const n = await countCoachPeriodizations(supabase);
    expect(n).toBe(16);
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("PROPAGATES (does not return 0) on a genuine 57014 timeout", async () => {
    const supabase = makeFakeSupabase({
      periodizations: [
        {
          count: null,
          error: { code: "57014", message: "canceling statement due to statement timeout" },
        },
      ],
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(countCoachPeriodizations(supabase)).rejects.toThrow(/57014/);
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

  it("PROPAGATES (does not silently return []) on a genuine 57014 timeout — the dashboard used to render 'no athletes'", async () => {
    const supabase = makeFakeSupabase({
      athletes: [
        {
          data: null,
          error: { code: "57014", message: "canceling statement due to statement timeout" },
        },
      ],
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(fetchCoachRoster(supabase, "coach-1")).rejects.toThrow(/57014/);
    errorSpy.mockRestore();
  });
});

describe("fetchCoachAthleteOptions — límite deliberado de este arreglo", () => {
  it("degrada a [] (no propaga) ante un error genuino: /chat y /mensajes no deben caer por esto", async () => {
    const supabase = makeFakeSupabase({
      athletes: [
        {
          data: null,
          error: { code: "57014", message: "canceling statement due to statement timeout" },
        },
      ],
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    // A diferencia de `fetchCoachRoster` (dashboard, ahora propaga), esta
    // función alimenta superficies secundarias (selector de atleta del chat,
    // roster de la bandeja de /mensajes) fuera del alcance de este arreglo —
    // ver docblock de `fetchCoachAthleteOptions`. Se prueba explícitamente
    // para proteger la frontera: un cambio futuro que la haga propagar
    // rompería este test, no en producción sin aviso.
    await expect(fetchCoachAthleteOptions(supabase, "coach-1")).resolves.toEqual([]);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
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

  it("cae a la forma PREVISTA de su plan (la del mapa y la Foto) cuando no hay actividad real reciente", async () => {
    // Cinco semanas de forma prevista hasta la de hoy: 300 de carga y un pico
    // de 500 en la última → ACWR 500/300 ≈ 1,67, ámbar.
    const lunes = (atras: number) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - 7 * atras);
      return d.toISOString().slice(0, 10);
    };
    formaDelPlan.respuesta = {
      estado: "ok",
      planId: "p1",
      ancla: null,
      formaDeHoy: { estado: "desconocido", razon: "sin_dato" },
      avisos: [],
      puestoPorDia: {},
      mapa: {
        semanas: [4, 3, 2, 1, 0, -1].map((atras, i) => ({
          inicio: lunes(atras),
          ctl: 40 + i,
          atl: 45 + i,
          tsb: -5,
          tss_forma: atras === 0 ? 500 : 300,
        })),
      },
    };
    const supabase = makeFakeSupabase({
      athletes: [{ data: [HEALTHY_ATHLETE], error: null }],
      // El ancla es el CTL de hoy calculado al vuelo. Diez días de bici hace
      // dos meses lo sostienen (≥ 7 días con carga) sin activar el camino
      // "real" (nada en los últimos 42 días). La 1ª consulta a
      // intervals_activities es la de última actividad; la 2ª, la del PMC.
      intervals_activities: [
        { data: [], error: null },
        {
          data: Array.from({ length: 10 }, (_, i) => ({
            id: `i${i}`,
            athlete_id: "a2",
            source: "GARMIN_CONNECT",
            start_date_local: new Date(Date.now() - (60 + i) * 86_400_000).toISOString(),
            type: "Ride",
            tss: 100,
            matched_assignment_id: null,
          })),
          error: null,
        },
      ],
    });
    vi.mocked(leerFormasDePlanes).mockClear();
    const rows = await fetchCoachRoster(supabase, "coach-1");
    // Solo para quien la necesita: este atleta (sin real y con ancla), en UNA
    // tanda, con el PMC que el roster ya calculó (no se vuelve a leer la carga)
    // y lo puesto solo en las semanas de las señales.
    expect(leerFormasDePlanes).toHaveBeenCalledTimes(1);
    const [, pedidos, opciones] = vi.mocked(leerFormasDePlanes).mock.calls[0]!;
    expect(pedidos).toEqual([{ athleteId: "a2" }]);
    expect(opciones?.ventanaDeLoPuesto).toBe("semanasHastaHoy");
    expect(opciones?.pmcPorAtleta?.get("a2")?.global.length).toBeGreaterThan(400);
    const acwr = rows[0]?.riskSignals.find((s) => s.kind === "acwr_out_of_range");
    expect(acwr).toBeDefined();
    expect(acwr?.source).toBe("planned");
    // La semana que viene (después de hoy) no entra: el pico es el de ESTA.
    expect(acwr?.detail).toContain("ACWR 1.67");
    // Sin actividad en la ventana de riesgo → no debería haber señales "real".
    expect(rows[0]?.riskSignals.some((s) => s.source === "real")).toBe(false);
    // Y el CTL que enseña el roster es el de hoy, no uno guardado.
    expect(rows[0]?.ctlNow).toBeGreaterThan(0);
    expect(rows[0]?.riskSignals.some((s) => s.kind === "lectura_fallida")).toBe(false);
  });

  /** Un atleta sin real reciente y con ancla: cae al camino «previsto». */
  function conAnclaSinReal(id = "a2") {
    return {
      data: Array.from({ length: 10 }, (_, i) => ({
        id: `i${i}`,
        athlete_id: id,
        source: "GARMIN_CONNECT",
        start_date_local: new Date(Date.now() - (60 + i) * 86_400_000).toISOString(),
        type: "Ride",
        tss: 100,
        matched_assignment_id: null,
      })),
      error: null,
    };
  }

  it("si la forma del plan NO se pudo leer, lleva el chip «Forma sin leer» — no sale como un atleta sin riesgo", async () => {
    // Antes: la lectura fallida se quedaba en el log y la fila salía SIN chips,
    // igual que un atleta sano.
    formaDelPlan.respuesta = { estado: "error", mensaje: "57014 statement timeout" };
    const supabase = makeFakeSupabase({
      athletes: [{ data: [HEALTHY_ATHLETE], error: null }],
      intervals_activities: [{ data: [], error: null }, conAnclaSinReal()],
    });
    const rows = await fetchCoachRoster(supabase, "coach-1");
    const chip = rows[0]?.riskSignals.find((s) => s.kind === "lectura_fallida");
    expect(chip?.label).toBe("Forma sin leer");
    expect(chip?.detail).toContain("57014");
    expect(rows[0]?.riskSignals[0]?.kind).toBe("lectura_fallida");
    expect(rows[0]?.riskSignals.some((s) => s.source === "planned")).toBe(false);
  });

  it("la forma leída a medias (lo puesto no se pudo leer) lleva «Forma a medias» y sus señales", async () => {
    formaDelPlan.respuesta = {
      estado: "ok",
      planId: "p1",
      ancla: null,
      formaDeHoy: { estado: "desconocido", razon: "sin_dato" },
      avisos: ["No se pudieron leer los entrenos puestos (57014)."],
      puestoPorDia: {},
      mapa: { semanas: [] },
    };
    const supabase = makeFakeSupabase({
      athletes: [{ data: [HEALTHY_ATHLETE], error: null }],
      intervals_activities: [{ data: [], error: null }, conAnclaSinReal()],
    });
    const rows = await fetchCoachRoster(supabase, "coach-1");
    expect(rows[0]?.riskSignals.find((s) => s.kind === "lectura_fallida")?.label).toBe("Forma a medias");
  });

  it("si la CARGA del roster no se pudo leer, cada fila lleva «Carga sin leer» (no «sin datos» callado)", async () => {
    const supabase = makeFakeSupabase({
      athletes: [{ data: [HEALTHY_ATHLETE], error: null }],
      intervals_activities: [{ data: [], error: null }, { data: null, error: { code: "57014", message: "statement timeout" } }],
    });
    const rows = await fetchCoachRoster(supabase, "coach-1");
    expect(rows[0]?.riskSignals.find((s) => s.kind === "lectura_fallida")?.label).toBe("Carga sin leer");
    expect(rows[0]?.ctlNow).toBeNull();
  });
});

describe("fetchCoachRoster — sin carga que lo sostenga, NO hay ancla", () => {
  it("un atleta sin actividades no proyecta carga planeada (antes: current_ctl guardado)", async () => {
    const microcycles = [
      { id: "mc1", week_start: "2020-01-06", target_tss: 300 },
      { id: "mc2", week_start: "2020-01-13", target_tss: 300 },
      { id: "mc3", week_start: "2020-01-20", target_tss: 300 },
      { id: "mc4", week_start: "2020-01-27", target_tss: 300 },
      { id: "mc5", week_start: "2020-02-03", target_tss: 500 },
    ];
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
              // Lo que había en la columna: ya no se lee.
              current_ctl: 45,
            },
          ],
          error: null,
        },
      ],
      periodizations: [
        { data: [{ athlete_id: "a2", mesocycles: [{ microcycles }] }], error: null },
      ],
    });
    vi.mocked(leerFormasDePlanes).mockClear();
    const rows = await fetchCoachRoster(supabase, "coach-1");
    expect(rows[0]?.riskSignals.some((s) => s.source === "planned")).toBe(false);
    expect(rows[0]?.ctlNow).toBeNull();
    // Sin ancla ni se lee la forma prevista.
    expect(leerFormasDePlanes).not.toHaveBeenCalled();
  });
});
