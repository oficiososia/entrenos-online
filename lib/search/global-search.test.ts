/**
 * global-search.test.ts
 *
 * Verifica la lógica pura de la búsqueda global de la paleta ⌘K:
 *
 * (a) Mapeo de filas → items {id, label, sublabel, href} con los href
 *     canónicos (/athletes/[id], la temporada del atleta (`rutaDelPlan`), /library/blocks/[id]).
 * (b) Guarda de longitud mínima: por debajo de 2 caracteres NO se toca la BD.
 * (c) Saneado del término: comodines ilike escapados y caracteres que rompen
 *     la gramática de `.or()` de PostgREST eliminados.
 * (d) Visibilidad del catálogo: mismo `.or()` que getCatalogSheetRaw
 *     (owner_user_id NULL o del coach).
 * (e) Colapso de familias: 10 niveles comparten nombre → 1 item por familia
 *     (gana el nivel más alto, el canónico), respetando el límite por grupo.
 * (f) Degradación: un grupo con error devuelve [] sin tumbar a los demás.
 *
 * Mock del query builder al estilo de lib/planning/family-progress.test.ts
 * (builder encadenable que resuelve al final), ampliado para REGISTRAR las
 * llamadas y poder asertar sobre los filtros construidos.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  GLOBAL_SEARCH_GROUP_LIMIT,
  runGlobalSearch,
  sanitizeSearchTerm,
} from "./global-search";

// ---------------------------------------------------------------------------
// Helpers: mock encadenable de supabase con registro de llamadas
// ---------------------------------------------------------------------------

interface RecordedCall {
  method: string;
  args: unknown[];
}

interface ChainableBuilder {
  calls: RecordedCall[];
  [key: string]: unknown;
}

/** Builder encadenable que registra cada llamada y resuelve con `value`. */
function chainable(value: unknown): ChainableBuilder {
  const calls: RecordedCall[] = [];
  const obj: ChainableBuilder = { calls };
  const methods = ["select", "or", "ilike", "eq", "in", "not", "order", "limit"];
  for (const m of methods) {
    obj[m] = (...args: unknown[]) => {
      calls.push({ method: m, args });
      return obj;
    };
  }
  obj["then"] = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(value).then(resolve);
  return obj;
}

/**
 * Mock de supabase con respuestas configurables por tabla. Expone los builders
 * creados para poder inspeccionar los filtros de cada consulta.
 */
function makeSupabaseMock(tableResponses: Record<string, unknown>): {
  supabase: SupabaseClient;
  fromSpy: ReturnType<typeof vi.fn>;
  buildersByTable: Map<string, ChainableBuilder[]>;
} {
  const buildersByTable = new Map<string, ChainableBuilder[]>();
  const fromSpy = vi.fn((table: string) => {
    const response = tableResponses[table] ?? { data: [], error: null };
    const builder = chainable(response);
    const list = buildersByTable.get(table) ?? [];
    list.push(builder);
    buildersByTable.set(table, list);
    return builder;
  });

  return {
    supabase: { from: fromSpy } as unknown as SupabaseClient,
    fromSpy,
    buildersByTable,
  };
}

function callsOf(
  buildersByTable: Map<string, ChainableBuilder[]>,
  table: string,
): RecordedCall[] {
  return (buildersByTable.get(table) ?? []).flatMap((b) => b.calls);
}

// ---------------------------------------------------------------------------
// Datos de ejemplo
// ---------------------------------------------------------------------------

const USER_ID = "coach-uuid-1";

const ATHLETE_ROWS = [
  { id: "ath-1", first_name: "Ana", last_name: "García", email: "ana@club.es" },
  { id: "ath-2", first_name: "Anaïs", last_name: "López", email: null },
];

const PERIODIZATION_ROWS = [
  {
    id: "per-1",
    name: "IM Barcelona",
    start_date: "2026-01-05",
    end_date: "2026-06-14",
    athlete_id: "ath-1",
    group_id: null,
    athletes: { first_name: "Ana", last_name: "García" },
  },
];

const BLOCK_ROWS = [
  {
    id: 42,
    name: "Umbral 8x100",
    family_id: null,
    disciplines: { code: "swim", name: "Natación" },
    zones: { code: "Z4" },
    athlete_levels: { n: 5 },
  },
];

// Silenciar console.error de los caminos de degradación (se asertan aparte).
let errorSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  errorSpy.mockRestore();
});

// ---------------------------------------------------------------------------
// (a) Mapeo de filas → items navegables
// ---------------------------------------------------------------------------

describe("runGlobalSearch — mapeo de los tres grupos", () => {
  it("devuelve athletes/periodizations/workouts con id, label, sublabel y href", async () => {
    const { supabase } = makeSupabaseMock({
      athletes: { data: ATHLETE_ROWS, error: null },
      periodizations: { data: PERIODIZATION_ROWS, error: null },
      workout_blocks: { data: BLOCK_ROWS, error: null },
    });

    const results = await runGlobalSearch("ana", USER_ID, supabase);

    expect(results.athletes).toEqual([
      {
        id: "ath-1",
        label: "Ana García",
        sublabel: "ana@club.es",
        href: "/athletes/ath-1",
      },
      {
        id: "ath-2",
        label: "Anaïs López",
        sublabel: null,
        href: "/athletes/ath-2",
      },
    ]);

    expect(results.periodizations).toEqual([
      {
        id: "per-1",
        label: "IM Barcelona",
        sublabel: "Ana García · ene 2026 – jun 2026",
        // Un plan se abre en la temporada de su atleta (lib/periodization/ruta-del-plan.ts).
        href: "/athletes/ath-1/temporada?plan=per-1",
      },
    ]);

    expect(results.workouts).toEqual([
      {
        id: "42",
        label: "Umbral 8x100",
        sublabel: "Natación · Z4 · N5",
        href: "/library/blocks/42",
      },
    ]);
  });

  it("normaliza joins devueltos como array (forma alternativa de PostgREST)", async () => {
    const { supabase } = makeSupabaseMock({
      workout_blocks: {
        data: [
          {
            id: 7,
            name: "Aeróbico locomotor",
            family_id: null,
            disciplines: [{ code: "swim", name: "Natación" }],
            zones: [{ code: "Z2" }],
            athlete_levels: [{ n: 3 }],
          },
        ],
        error: null,
      },
    });

    const results = await runGlobalSearch("loco", USER_ID, supabase);

    expect(results.workouts).toEqual([
      {
        id: "7",
        label: "Aeróbico locomotor",
        sublabel: "Natación · Z2 · N3",
        href: "/library/blocks/7",
      },
    ]);
  });
});

// ---------------------------------------------------------------------------
// (b) Guarda de longitud mínima
// ---------------------------------------------------------------------------

describe("runGlobalSearch — guarda de longitud mínima", () => {
  it("con menos de 2 caracteres no consulta la BD y devuelve grupos vacíos", async () => {
    const { supabase, fromSpy } = makeSupabaseMock({});

    const results = await runGlobalSearch("a", USER_ID, supabase);

    expect(fromSpy).not.toHaveBeenCalled();
    expect(results).toEqual({ athletes: [], periodizations: [], workouts: [] });
  });

  it("un término que queda vacío tras sanear tampoco consulta", async () => {
    const { supabase, fromSpy } = makeSupabaseMock({});

    // Solo caracteres peligrosos para .or() → se vacía al sanear.
    const results = await runGlobalSearch('  ,() "  ', USER_ID, supabase);

    expect(fromSpy).not.toHaveBeenCalled();
    expect(results).toEqual({ athletes: [], periodizations: [], workouts: [] });
  });
});

// ---------------------------------------------------------------------------
// (c) Saneado del término
// ---------------------------------------------------------------------------

describe("sanitizeSearchTerm + patrones ilike", () => {
  it("elimina caracteres que rompen la gramática de .or() de PostgREST", () => {
    expect(sanitizeSearchTerm('ana,(garcía) "test"')).toBe("ana garcía test");
  });

  it("escapa % y _ como literales en el patrón ilike", async () => {
    const { supabase, buildersByTable } = makeSupabaseMock({});

    await runGlobalSearch("50%_test", USER_ID, supabase);

    const ilikeCalls = callsOf(buildersByTable, "workout_blocks").filter(
      (c) => c.method === "ilike",
    );
    expect(ilikeCalls).toHaveLength(1);
    // Mismo criterio de escapado que buildAthletesListQuery.
    expect(ilikeCalls[0].args).toEqual(["name", "%50\\%\\_test%"]);
  });

  it("busca atletas por nombre, apellido y email en un solo .or()", async () => {
    const { supabase, buildersByTable } = makeSupabaseMock({});

    await runGlobalSearch("ana", USER_ID, supabase);

    const orCalls = callsOf(buildersByTable, "athletes").filter(
      (c) => c.method === "or",
    );
    expect(orCalls).toHaveLength(1);
    expect(orCalls[0].args[0]).toBe(
      "first_name.ilike.%ana%,last_name.ilike.%ana%,email.ilike.%ana%",
    );
  });
});

// ---------------------------------------------------------------------------
// (d) Visibilidad del catálogo
// ---------------------------------------------------------------------------

describe("runGlobalSearch — visibilidad de bloques del catálogo", () => {
  it("aplica el mismo .or() de visibilidad que getCatalogSheetRaw", async () => {
    const { supabase, buildersByTable } = makeSupabaseMock({});

    await runGlobalSearch("umbral", USER_ID, supabase);

    const orCalls = callsOf(buildersByTable, "workout_blocks").filter(
      (c) => c.method === "or",
    );
    expect(orCalls).toHaveLength(1);
    expect(orCalls[0].args[0]).toBe(
      `owner_user_id.is.null,owner_user_id.eq.${USER_ID}`,
    );
  });
});

// ---------------------------------------------------------------------------
// (e) Colapso de familias y límite por grupo
// ---------------------------------------------------------------------------

describe("runGlobalSearch — colapso de familias de bloques", () => {
  it("una familia con varios niveles produce UN item (gana el nivel más alto)", async () => {
    const familia = (id: number, n: number) => ({
      id,
      name: "Umbral 8x100",
      family_id: "fam-A",
      disciplines: { code: "swim", name: "Natación" },
      zones: { code: "Z4" },
      athlete_levels: { n },
    });
    const { supabase } = makeSupabaseMock({
      workout_blocks: {
        data: [
          familia(101, 3),
          familia(102, 10),
          familia(103, 7),
          {
            id: 200,
            name: "Umbral corto",
            family_id: null,
            disciplines: { code: "swim", name: "Natación" },
            zones: { code: "Z4" },
            athlete_levels: { n: 4 },
          },
        ],
        error: null,
      },
    });

    const results = await runGlobalSearch("umbral", USER_ID, supabase);

    expect(results.workouts).toHaveLength(2);
    // La familia conserva su orden de primera aparición y representa al N10.
    expect(results.workouts[0]).toMatchObject({
      id: "102",
      label: "Umbral 8x100",
      sublabel: "Natación · Z4 · N10",
      href: "/library/blocks/102",
    });
    expect(results.workouts[1]).toMatchObject({
      id: "200",
      label: "Umbral corto",
    });
  });

  it("tras colapsar, el grupo respeta GLOBAL_SEARCH_GROUP_LIMIT", async () => {
    const rows = Array.from({ length: GLOBAL_SEARCH_GROUP_LIMIT + 4 }, (_, i) => ({
      id: i + 1,
      name: `Bloque ${i + 1}`,
      family_id: null,
      disciplines: { code: "swim", name: "Natación" },
      zones: { code: "Z2" },
      athlete_levels: { n: 1 },
    }));
    const { supabase } = makeSupabaseMock({
      workout_blocks: { data: rows, error: null },
    });

    const results = await runGlobalSearch("bloque", USER_ID, supabase);

    expect(results.workouts).toHaveLength(GLOBAL_SEARCH_GROUP_LIMIT);
  });
});

// ---------------------------------------------------------------------------
// (f) Degradación por grupo
// ---------------------------------------------------------------------------

describe("runGlobalSearch — un grupo con error no tumba a los demás", () => {
  it("athletes con error → [], periodizations y workouts intactos", async () => {
    const { supabase } = makeSupabaseMock({
      athletes: { data: null, error: { message: "boom" } },
      periodizations: { data: PERIODIZATION_ROWS, error: null },
      workout_blocks: { data: BLOCK_ROWS, error: null },
    });

    const results = await runGlobalSearch("ana", USER_ID, supabase);

    expect(results.athletes).toEqual([]);
    expect(results.periodizations).toHaveLength(1);
    expect(results.workouts).toHaveLength(1);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("nunca lanza aunque el builder reviente", async () => {
    const fromSpy = vi.fn(() => {
      throw new Error("conexión caída");
    });
    const supabase = { from: fromSpy } as unknown as SupabaseClient;

    await expect(
      runGlobalSearch("ana", USER_ID, supabase),
    ).resolves.toEqual({ athletes: [], periodizations: [], workouts: [] });
  });
});
