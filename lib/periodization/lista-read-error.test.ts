/**
 * lista-read-error.test.ts — un fallo de lectura NO es «no tienes planes».
 *
 * Protege la avería que arregló el 2026-09-22: `fetchPeriodizationsByCoach`
 * devolvía `[]` ante un error y `/periodization` lo pintaba como «Sin
 * periodizaciones activas — crea la primera», con el contador a 0 al lado.
 * Misma familia que `lib/library/queries.test.ts` (la hoja del catálogo) y
 * mismo doble encadenable/thenable, deliberadamente no reinventado.
 *
 * Lo que se afirma aquí es el CONTRATO, no el texto: `rows: []` con
 * `readError: true` significa «no se pudo leer», y `readError: false`
 * significa «leído, y está vacío de verdad». Quien confunda los dos vuelve a
 * mentirle en pantalla.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

type FakeResult = {
  data?: unknown[] | null;
  error?: { code?: string; message?: string } | null;
  count?: number | null;
};

/** Respuestas por tabla. `training_phases` la pide `fetchTrainingPhases`. */
type PorTabla = Record<string, FakeResult>;

const ref = vi.hoisted(() => ({ porTabla: {} as PorTabla }));

function makeBuilder(tabla: string) {
  const resultado = (): FakeResult =>
    ref.porTabla[tabla] ?? { data: [], error: null, count: 0 };
  const builder: Record<string, unknown> = {
    select: () => builder,
    eq: () => builder,
    or: () => builder,
    limit: () => builder,
    range: () => builder,
    order: () => builder,
    then(
      onFulfilled?: (v: FakeResult) => unknown,
      onRejected?: (e: unknown) => unknown,
    ) {
      return Promise.resolve(resultado()).then(onFulfilled, onRejected);
    },
  };
  return builder;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: (tabla: string) => makeBuilder(tabla),
  })),
}));

const { fetchPeriodizationsByCoach, fetchCoachAthletes } = await import("./queries");

const TIMEOUT = { code: "57014", message: "canceling statement due to statement timeout" };

const FASES = {
  data: [{ id: 1, code: "base", name: "Base", order_index: 1, color_hex: "#111" }],
  error: null,
};

const UN_PLAN = {
  data: [
    {
      id: "p-1",
      name: "Ironman Vitoria 2027",
      start_date: "2027-01-04",
      end_date: "2027-09-12",
      created_at: "2026-01-01T00:00:00Z",
      athletes: {
        id: "a-1",
        first_name: "Test",
        last_name: "Athlete",
        weekly_hours_target: 10,
      },
      mesocycles: [],
    },
  ],
  error: null,
  count: 1,
};

beforeEach(() => {
  ref.porTabla = {};
});

describe("fetchPeriodizationsByCoach — el vacío confirmado y el vacío que miente", () => {
  it("camino feliz: rows pobladas y readError:false", async () => {
    ref.porTabla = { training_phases: FASES, periodizations: UN_PLAN };
    const r = await fetchPeriodizationsByCoach();
    expect(r.readError).toBe(false);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]!.name).toBe("Ironman Vitoria 2027");
  });

  it("vacío DE VERDAD: rows:[] pero readError:false — la pantalla SÍ debe ofrecer «crea la primera»", async () => {
    ref.porTabla = {
      training_phases: FASES,
      periodizations: { data: [], error: null, count: 0 },
    };
    const r = await fetchPeriodizationsByCoach();
    expect(r.rows).toEqual([]);
    expect(r.readError).toBe(false);
  });

  it("error GENUINO 57014: rows:[] con readError:true — antes era indistinguible de «sin periodizaciones»", async () => {
    ref.porTabla = {
      training_phases: FASES,
      periodizations: { data: null, error: TIMEOUT },
    };
    const r = await fetchPeriodizationsByCoach();
    expect(r.rows).toEqual([]);
    expect(r.readError).toBe(true);
    // El contador de la cabecera se apaga con esto: un «0 periodizaciones»
    // inventado se cree más que una lista vacía.
    expect(r.total).toBeNull();
  });

  it("fallo de conexión (sin código Postgres): también readError:true", async () => {
    ref.porTabla = {
      training_phases: FASES,
      periodizations: { data: null, error: { message: "fetch failed" } },
    };
    const r = await fetchPeriodizationsByCoach();
    expect(r.readError).toBe(true);
  });

  it("`total` viene de count:exact, para que un `.limit(100)` que recorte no pase inadvertido", async () => {
    ref.porTabla = {
      training_phases: FASES,
      periodizations: { ...UN_PLAN, count: 137 },
    };
    const r = await fetchPeriodizationsByCoach();
    // 1 fila servida, 137 existentes: el tope recortó y ahora se PUEDE ver.
    expect(r.rows).toHaveLength(1);
    expect(r.total).toBe(137);
  });
});

describe("fetchCoachAthletes — el selector vacío que bloquea sin decir por qué", () => {
  it("camino feliz", async () => {
    ref.porTabla = {
      athletes: {
        data: [{ id: "a-1", first_name: "Test", last_name: "Athlete" }],
        error: null,
      },
    };
    const r = await fetchCoachAthletes();
    expect(r.readError).toBe(false);
    expect(r.rows).toHaveLength(1);
  });

  it("error genuino: rows:[] con readError:true", async () => {
    ref.porTabla = { athletes: { data: null, error: TIMEOUT } };
    const r = await fetchCoachAthletes();
    expect(r.rows).toEqual([]);
    expect(r.readError).toBe(true);
  });
});
