/**
 * Tests de `fetchAsignacionesDeSemanas`: la lectura de las semanas de unos
 * bloques con sus asignaciones, que comparten el detalle del plan
 * (`fetchPeriodizationById`, cubierto además por `queries.test.ts`) y la semana
 * abierta del mapa de temporada.
 *
 * Cliente Supabase falso, mismo patrón que `queries.test.ts`: un builder por
 * tabla con `select/eq/in/order` y protocolo thenable, con un error inyectable.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

interface FakeError {
  code: string;
  message: string;
}

interface TableConfig {
  rows: Array<Record<string, unknown>>;
  error?: FakeError | null;
  /** Error solo cuando el SELECT pide esta columna (una columna que aún no existe en la base). */
  faltaColumna?: { columna: string; error: FakeError };
}

/** El tamaño de cada lista `.in()` pedida, por tabla (para ver los lotes). */
type TamanosDeIn = Record<string, number[]>;

function fakeClient(tables: Record<string, TableConfig>, llamadas: string[] = [], tamanos: TamanosDeIn = {}) {
  function builder(table: string) {
    llamadas.push(table);
    const cfg: TableConfig = tables[table] ?? { rows: [] };
    const inFilters: Array<{ col: string; vals: unknown[] }> = [];
    let columnas = "";
    let rango: [number, number] | null = null;
    const api = {
      select(cols?: string) {
        columnas = cols ?? "";
        return api;
      },
      in(col: string, vals: unknown[]) {
        inFilters.push({ col, vals });
        (tamanos[table] ??= []).push(vals.length);
        return api;
      },
      order() {
        return api;
      },
      // Como PostgREST: devuelve solo el trozo pedido (y nunca más de 1.000).
      range(desde: number, hasta: number) {
        rango = [desde, hasta];
        return api;
      },
      then(onFulfilled?: (v: { data: unknown; error: unknown }) => unknown, onRejected?: (e: unknown) => unknown) {
        let rows = cfg.rows;
        for (const f of inFilters) rows = rows.filter((r) => f.vals.includes(r[f.col]));
        rows = rango ? rows.slice(rango[0], Math.min(rango[1] + 1, rango[0] + 1000)) : rows.slice(0, 1000);
        const falta = cfg.faltaColumna && columnas.includes(cfg.faltaColumna.columna) ? cfg.faltaColumna.error : null;
        const res = cfg.error || falta ? { data: null, error: cfg.error ?? falta } : { data: rows, error: null };
        return Promise.resolve(res).then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return { from: (t: string) => builder(t) };
}

const clientRef = vi.hoisted(() => ({ client: null as unknown }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => clientRef.client),
}));

const { fetchAsignacionesDeSemanas } = await import("./asignaciones-de-semanas-queries");

const PLAN = "00d6cfc5-10dc-4683-a757-c305ca94eafb";

function tablas(over: Record<string, TableConfig> = {}): Record<string, TableConfig> {
  return {
    microcycles: {
      rows: [
        { id: "s2", mesocycle_id: "b1", week_start: "2026-10-26", notes: null, target_tss: 300, microcycle_type: "CARGA" },
        { id: "s1", mesocycle_id: "b1", week_start: "2026-10-19", notes: null, target_tss: null, microcycle_type: null },
        { id: "s3", mesocycle_id: "b2", week_start: "2026-11-02", notes: null, target_tss: null, microcycle_type: null },
      ],
    },
    workout_assignments: {
      rows: [
        {
          id: "a1",
          microcycle_id: "s2",
          scheduled_date: "2026-10-27",
          scheduled_time: null,
          workout_id: null,
          session_id: null,
          custom_description: "Rodaje libre",
          status: "planned",
          athlete_feedback: null,
          athlete_rpe: null,
          athlete_feeling: null,
          override_warmup_session_id: null,
          override_cooldown_session_id: null,
          planned_tss: null,
          planned_duration_s: null,
          generated_status: null,
          is_manual_override: true,
          actual_tss: null,
        },
      ],
    },
    strength_session_items: { rows: [] },
    workouts: { rows: [] },
    workout_sessions: { rows: [] },
    ...over,
  };
}

beforeEach(() => {
  clientRef.client = null;
});

describe("fetchAsignacionesDeSemanas", () => {
  it("sin bloques no hace ni una consulta", async () => {
    const llamadas: string[] = [];
    clientRef.client = fakeClient(tablas(), llamadas);
    const r = await fetchAsignacionesDeSemanas(PLAN, []);
    expect(r).toEqual({ semanas: [], dataIssues: [] });
    expect(llamadas).toEqual([]);
  });

  it("devuelve las semanas por fecha, con el bloque de cada una y sus asignaciones", async () => {
    clientRef.client = fakeClient(tablas());
    const r = await fetchAsignacionesDeSemanas(PLAN, ["b1", "b2"]);
    expect(r.semanas.map((s) => s.id)).toEqual(["s1", "s2", "s3"]);
    expect(r.semanas.map((s) => s.mesocycle_id)).toEqual(["b1", "b1", "b2"]);
    const s2 = r.semanas[1]!;
    expect(s2.target_tss).toBe(300);
    expect(s2.microcycle_type).toBe("CARGA");
    expect(s2.assignments.map((a) => a.id)).toEqual(["a1"]);
    expect(s2.assignments[0]!.autoria).toBe("tuya");
    expect(r.semanas[0]!.assignments).toEqual([]);
    expect(r.dataIssues).toEqual([]);
  });

  it("solo lee los bloques que se piden", async () => {
    clientRef.client = fakeClient(tablas());
    const r = await fetchAsignacionesDeSemanas(PLAN, ["b2"]);
    expect(r.semanas.map((s) => s.id)).toEqual(["s3"]);
  });

  it("un error al leer las semanas LANZA, con el plan en el mensaje (no es un plan vacío)", async () => {
    clientRef.client = fakeClient(
      tablas({ microcycles: { rows: [], error: { code: "57014", message: "canceling statement due to statement timeout" } } }),
    );
    await expect(fetchAsignacionesDeSemanas(PLAN, ["b1"])).rejects.toThrow(/query1c.*00d6cfc5/);
  });

  it("un error al leer las asignaciones NO lanza: las semanas salen sin ellas y el fallo se declara", async () => {
    clientRef.client = fakeClient(
      tablas({ workout_assignments: { rows: [], error: { code: "57014", message: "timeout" } } }),
    );
    const r = await fetchAsignacionesDeSemanas(PLAN, ["b1", "b2"]);
    expect(r.semanas).toHaveLength(3);
    expect(r.semanas.every((s) => s.assignments.length === 0)).toBe(true);
    expect(r.dataIssues.map((i) => i.query)).toEqual(["assignments"]);
  });

  it("sin la columna `generated_status` (42703) reintenta SIN ella: las asignaciones salen y su estado queda «no leído» (undefined), no «normal» (null)", async () => {
    const llamadas: string[] = [];
    clientRef.client = fakeClient(
      tablas({
        workout_assignments: {
          ...tablas().workout_assignments!,
          faltaColumna: { columna: "generated_status", error: { code: "42703", message: 'column "generated_status" does not exist' } },
        },
      }),
      llamadas,
    );
    const r = await fetchAsignacionesDeSemanas(PLAN, ["b1", "b2"]);
    // Dos consultas a las asignaciones: la completa (cae con 42703) y la de respaldo.
    expect(llamadas.filter((t) => t === "workout_assignments")).toHaveLength(2);
    expect(r.dataIssues).toEqual([]);
    const a1 = r.semanas[1]!.assignments[0]!;
    expect(a1.id).toBe("a1");
    expect(a1.generated_status).toBeUndefined();
  });

  it("un 42703 de OTRA cosa que no sea la columna no se traga: si el reintento también falla, se declara", async () => {
    clientRef.client = fakeClient(
      tablas({ workout_assignments: { rows: [], error: { code: "42703", message: 'column "otra" does not exist' } } }),
    );
    const r = await fetchAsignacionesDeSemanas(PLAN, ["b1"]);
    expect(r.dataIssues.map((i) => i.query)).toEqual(["assignments"]);
  });

  it("con `soloSemanas` lee esas semanas por id (la semana abierta del mapa), no el plan entero", async () => {
    clientRef.client = fakeClient(tablas());
    const r = await fetchAsignacionesDeSemanas(PLAN, [], { soloSemanas: ["s2"] });
    expect(r.semanas.map((s) => s.id)).toEqual(["s2"]);
    expect(r.semanas[0]!.assignments.map((a) => a.id)).toEqual(["a1"]);
  });

  it("las asignaciones PAGINAN: 40 semanas con más de 1.000 sesiones salen todas (PostgREST corta en 1.000 sin avisar)", async () => {
    const muchas = Array.from({ length: 1250 }, (_, i) => ({
      ...tablas().workout_assignments!.rows[0]!,
      id: `a-${String(i).padStart(5, "0")}`,
      microcycle_id: "s2",
    }));
    clientRef.client = fakeClient(tablas({ workout_assignments: { rows: muchas } }));
    const r = await fetchAsignacionesDeSemanas(PLAN, ["b1"]);
    expect(r.semanas.find((s) => s.id === "s2")!.assignments).toHaveLength(1250);
    expect(r.dataIssues).toEqual([]);
  });

  it("las listas `.in()` van por LOTES acotados (cientos de uuids no caben en una URL)", async () => {
    const tamanos: Record<string, number[]> = {};
    const muchas = Array.from({ length: 250 }, (_, i) => ({
      ...tablas().workout_assignments!.rows[0]!,
      id: `a-${i}`,
      workout_id: 1000 + i,
      session_id: `ses-${i}`,
    }));
    clientRef.client = fakeClient(tablas({ workout_assignments: { rows: muchas } }), [], tamanos);
    await fetchAsignacionesDeSemanas(PLAN, ["b1"]);
    for (const tabla of ["strength_session_items", "workouts", "workout_sessions"]) {
      expect(tamanos[tabla], tabla).toEqual([100, 100, 50]);
    }
  });

  it("un fallo de los ítems de FUERZA ya no se traga: se declara (sin ellos, una sesión de fuerza puede dejar de contar)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    clientRef.client = fakeClient(
      tablas({ strength_session_items: { rows: [], error: { code: "57014", message: "canceling statement due to statement timeout" } } }),
    );
    const r = await fetchAsignacionesDeSemanas(PLAN, ["b1"]);
    expect(r.dataIssues).toEqual([
      { query: "strength_items", message: "canceling statement due to statement timeout (código 57014)" },
    ]);
    // La tabla que aún no existe sigue siendo un aviso, no un fallo.
    vi.spyOn(console, "warn").mockImplementation(() => {});
    clientRef.client = fakeClient(
      tablas({ strength_session_items: { rows: [], error: { code: "PGRST205", message: "Could not find the table" } } }),
    );
    expect((await fetchAsignacionesDeSemanas(PLAN, ["b1"])).dataIssues).toEqual([]);
  });

  it("con `soloSemanas` vacío no hace ni una consulta", async () => {
    const llamadas: string[] = [];
    clientRef.client = fakeClient(tablas(), llamadas);
    expect(await fetchAsignacionesDeSemanas(PLAN, ["b1"], { soloSemanas: [] })).toEqual({ semanas: [], dataIssues: [] });
    expect(llamadas).toEqual([]);
  });
});
