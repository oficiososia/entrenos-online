/**
 * Tests de `getCatalogSheetRaw` (lib/library/queries.ts) — la hoja del
 * catálogo (`/library?type=block`).
 *
 * Foco: distinguir "columna `progression_semantics` ausente" (42703,
 * DEGRADACIÓN ESPERADA — reintenta sin ella, sin aviso) de un error GENUINO
 * (57014, conexión…) que antes se servía como `[]` indistinguible de "esta
 * disciplina no tiene contenido todavía". Ver
 * audit/errores-tragados-como-vacio (engram, proyecto entrenos-online).
 *
 * Se prueba `getCatalogSheetRaw` directamente (no `getCatalogSheet`, que va
 * detrás de "use cache" — `cacheTag`/`cacheLife` de `next/cache` no tienen
 * contexto de request fuera de un render real de Next y no hace falta
 * ejercitarlos aquí: la lógica de lectura/degradación vive entera en
 * `getCatalogSheetRaw`).
 *
 * Fake mínimo de `@supabase/ssr`: `createStaticClient` (privado, no
 * exportado) llama a `createServerClient` — se sustituye esa función entera
 * por un cliente encadenable y thenable, mismo patrón que
 * `lib/athletes/roster-queries.test.ts`.
 */
import { describe, it, expect, vi, afterEach } from "vitest";

type FakeResult = {
  data?: unknown[] | null;
  error?: { code?: string; message?: string } | null;
};

interface Fx {
  responses: FakeResult[];
  callCount: number;
  eqCalls: Array<{ column: string; value: unknown }>;
}

function makeFixture(responses: FakeResult[]): Fx {
  return { responses, callCount: 0, eqCalls: [] };
}

function makeBuilder(fx: Fx) {
  const builder: Record<string, unknown> = {
    select: () => builder,
    or: () => builder,
    eq: (column: string, value: unknown) => {
      fx.eqCalls.push({ column, value });
      return builder;
    },
    // PostgREST corta en 1.000 filas y no avisa, así que la hoja se lee
    // paginada (`leerTodasLasPaginas`). Aquí solo hace falta que el doble
    // encadene: qué páginas se piden se prueba en `queries-paginacion.test.ts`,
    // que fabrica un catálogo de más de mil. Lo que se prueba en ESTE fichero
    // es lo otro —que un fallo se vea como fallo y no como «sin contenido»—, y
    // eso tiene que seguir siendo verdad también leyendo por páginas.
    order: () => builder,
    range: () => builder,
    then(
      onFulfilled?: (v: FakeResult) => unknown,
      onRejected?: (e: unknown) => unknown,
    ) {
      const idx = fx.callCount;
      fx.callCount += 1;
      const result = fx.responses[idx] ?? fx.responses[fx.responses.length - 1] ?? {
        data: [],
        error: null,
      };
      return Promise.resolve(result).then(onFulfilled, onRejected);
    },
  };
  return builder;
}

let currentFx: Fx = makeFixture([{ data: [], error: null }]);

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    from: () => makeBuilder(currentFx),
  }),
}));

import { getCatalogSheetRaw } from "@/lib/library/queries";

const MISSING_SEMANTICS_COLUMN = {
  code: "42703",
  message: "column workout_blocks.progression_semantics does not exist",
};

/** Fila mínima válida — solo lo necesario para que el mapeo no rompa. */
function minimalRow(over: Record<string, unknown> = {}) {
  return {
    id: 1,
    name: null,
    target_volume_meters: null,
    target_duration_seconds: null,
    zone_volume_seconds: null,
    zone_volume_meters: null,
    family_id: null,
    level_locked: false,
    progression_mechanic: null,
    hardness_span: null,
    disciplines: { code: "natacion" },
    zones: { code: "Z4", order_index: 4 },
    objectives: { code: "AER", name: "Aeróbico", order_index: 1, parent_code: "desarrollo" },
    athlete_levels: { n: 3 },
    workouts: [],
    ...over,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("getCatalogSheetRaw", () => {
  it("lectura correcta: rows mapeadas y readError:false", async () => {
    currentFx = makeFixture([{ data: [minimalRow()], error: null }]);
    const result = await getCatalogSheetRaw("user-1", "natacion", []);
    expect(result.readError).toBe(false);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.zone_code).toBe("Z4");
  });

  it("degrada SIN aviso cuando progression_semantics no existe todavía (42703) — reintenta y readError:false", async () => {
    currentFx = makeFixture([
      { data: null, error: MISSING_SEMANTICS_COLUMN }, // select con semantics falla
      { data: [minimalRow()], error: null }, // reintento sin semantics OK
    ]);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await getCatalogSheetRaw("user-1", "natacion", []);

    expect(result.readError).toBe(false);
    expect(result.rows).toHaveLength(1);
    // Degradación ESPERADA (columna pre-deploy): nunca console.error.
    expect(errorSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });

  it("error GENUINO 57014: rows:[] pero readError:true — antes era indistinguible de 'sin contenido'", async () => {
    currentFx = makeFixture([
      {
        data: null,
        error: { code: "57014", message: "canceling statement due to statement timeout" },
      },
    ]);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await getCatalogSheetRaw("user-1", "natacion", []);

    expect(result.rows).toEqual([]);
    expect(result.readError).toBe(true);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("error GENUINO 42P01 (tabla ausente, no columna): readError:true, NO se confunde con el fallback de semántica", async () => {
    currentFx = makeFixture([
      { data: null, error: { code: "42P01", message: 'relation "workout_blocks" does not exist' } },
    ]);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await getCatalogSheetRaw("user-1", "natacion", []);

    expect(result.rows).toEqual([]);
    expect(result.readError).toBe(true);
    errorSpy.mockRestore();
  });

  it("fallo de conexión (sin código Postgres): readError:true", async () => {
    currentFx = makeFixture([{ data: null, error: { message: "fetch failed" } }]);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await getCatalogSheetRaw("user-1", "natacion", []);

    expect(result.rows).toEqual([]);
    expect(result.readError).toBe(true);
    errorSpy.mockRestore();
  });
});
