/**
 * FALLO 2 · El buscador del catálogo filtraba DESPUÉS del límite.
 *
 * Medido en producción (2026-09-21) contra el MISMO endpoint, cambiando solo el
 * límite, con 94 workouts cuya descripción contiene "continuo":
 *
 *   &q=continuo&limit=20   (el del quick-add) → 0 resultados
 *   &q=continuo&limit=100                     → 2
 *   &q=continuo&limit=500                     → 8
 *
 * El endpoint respondía 200, así que la interfaz decía honestamente «No hay
 * entrenamientos que coincidan» sobre una respuesta falsa — con tres entrenos
 * que SÍ contienen "continuo" listados dos líneas más arriba, en "Recientes",
 * en el mismo popover. Y acotar por disciplina ENSANCHABA el resultado
 * (`discipline=ciclismo` → 10 frente a `discipline=all` → 8), que es la firma
 * inconfundible de estar buscando dentro de una rebanada arbitraria: la
 * consulta no lleva `ORDER BY`, así que `.limit(n)` no devuelve "los n
 * primeros", devuelve n cualesquiera.
 *
 * Este test reproduce esa forma exacta: un catálogo donde NINGUNA de las
 * primeras `limit` filas casa, y las coincidencias viven más abajo. El Supabase
 * falso aplica los predicados ANTES de recortar, como hace Postgres — así que
 * solo pasa si el filtro viaja DENTRO de la consulta. Con el filtro en JS sobre
 * lo ya traído, devuelve 0.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

/* -------------------------------------------------------------------------- */
/* Supabase falso — filtra y LUEGO recorta, igual que el motor real            */
/* -------------------------------------------------------------------------- */

interface Row {
  id: number;
  variation_index: number | null;
  description: string;
  workout_blocks: {
    id: number;
    target_duration_seconds: number | null;
    target_volume_meters: number | null;
    progression_rules: unknown;
    disciplines: { code: string };
    zones: { code: string };
    objectives: { code: string; name: string };
    athlete_levels: { n: number };
  };
}

function row(
  id: number,
  description: string,
  over: { disc?: string; zone?: string; objName?: string; level?: number } = {},
): Row {
  return {
    id,
    variation_index: 0,
    description,
    workout_blocks: {
      id: id * 10,
      target_duration_seconds: 3600,
      target_volume_meters: null,
      progression_rules: null,
      disciplines: { code: over.disc ?? "ciclismo" },
      zones: { code: over.zone ?? "Z2" },
      objectives: { code: "aerobico", name: over.objName ?? "Resistencia aeróbica" },
      athlete_levels: { n: over.level ?? 5 },
    },
  };
}

/** Lee `a.b.c` sobre una fila anidada. */
function at(r: Row, path: string): unknown {
  return path.split(".").reduce<unknown>(
    (acc, k) => (acc && typeof acc === "object" ? (acc as Record<string, unknown>)[k] : undefined),
    r as unknown,
  );
}

interface Predicate {
  kind: "eq" | "ilike" | "in" | "notin";
  column: string;
  value: unknown;
}

interface Fx {
  table: Row[];
  /** Predicados que la consulta le pidió a la BD (lo que se prueba). */
  predicates: Predicate[];
  /** `.limit(n)` recibido. */
  limit: number | null;
  /** Consultas lanzadas (la búsqueda por texto lanza dos, en paralelo). */
  queries: number;
}

let fx: Fx;

function makeSupabase(fixture: Fx) {
  return {
    rpc: vi.fn(async () => ({ data: [], error: null })),
    from(table: string) {
      const preds: Predicate[] = [];
      let limit: number | null = null;
      let excludeNullVariation = false;

      function resolve(): { data: unknown; error: unknown } {
        if (table !== "workouts") return { data: [], error: null };
        fixture.queries += 1;
        fixture.predicates.push(...preds);
        fixture.limit = limit;

        let rows = fixture.table;
        if (excludeNullVariation) rows = rows.filter((r) => r.variation_index !== null);
        for (const p of preds) {
          if (p.kind === "eq") {
            rows = rows.filter((r) => at(r, p.column) === p.value);
          } else if (p.kind === "in") {
            rows = rows.filter((r) => (p.value as unknown[]).includes(at(r, p.column)));
          } else if (p.kind === "notin") {
            rows = rows.filter((r) => !(p.value as unknown[]).includes(at(r, p.column)));
          } else {
            const needle = String(p.value).replaceAll("%", "").toLowerCase();
            rows = rows.filter((r) => String(at(r, p.column) ?? "").toLowerCase().includes(needle));
          }
        }
        // …y SOLO ENTONCES recorta. Este orden es el del motor real y es todo
        // el test: si el llamante no manda el predicado, aquí se recortan
        // candidatas en vez de coincidencias.
        return { data: limit === null ? rows : rows.slice(0, limit), error: null };
      }

      const api = {
        select: () => api,
        not: (column: string, op: string, value: unknown) => {
          if (column === "variation_index" && op === "is" && value === null) {
            excludeNullVariation = true;
          }
          return api;
        },
        limit: (n: number) => {
          limit = n;
          return api;
        },
        eq: (column: string, value: unknown) => {
          preds.push({ kind: "eq", column, value });
          return api;
        },
        in: (column: string, value: unknown) => {
          preds.push({ kind: "in", column, value });
          return api;
        },
        ilike: (column: string, value: unknown) => {
          preds.push({ kind: "ilike", column, value });
          return api;
        },
        filter: (column: string, op: string, value: string) => {
          if (op === "not.in") preds.push({ kind: "notin", column, value: value.replace(/[()]/g, "").split(",") });
          return api;
        },
        then<T>(
          onFulfilled?: (v: { data: unknown; error: unknown }) => T,
          onRejected?: (e: unknown) => T,
        ) {
          return Promise.resolve(resolve()).then(onFulfilled, onRejected);
        },
      };
      return api;
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fx)),
}));

import { fetchSuggestedWorkouts } from "./queries";

/* -------------------------------------------------------------------------- */
/* Catálogo de prueba: las coincidencias viven MÁS ALLÁ del límite             */
/* -------------------------------------------------------------------------- */

const LIMITE = 20;

/** 40 filas que NO casan + 3 que sí, al final — como en el catálogo real. */
function catalogo(): Row[] {
  const relleno = Array.from({ length: 40 }, (_, i) =>
    row(i + 1, `Series 4x1000 a ritmo umbral (bloque ${i + 1})`),
  );
  return [
    ...relleno,
    row(101, "60' continuo en Z2, cadencia libre"),
    row(102, "Rodaje continuo de 90' con 3 aceleraciones", { disc: "carrera" }),
    row(103, "Nado continuo 2000m", { disc: "natacion", zone: "Z1" }),
  ];
}

beforeEach(() => {
  fx = { table: catalogo(), predicates: [], limit: null, queries: 0 };
});

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("fetchSuggestedWorkouts — el texto se filtra EN la consulta, no después", () => {
  it("EL FALLO: «continuo» con limit=20 encuentra las coincidencias aunque estén más allá de la fila 20", async () => {
    const res = await fetchSuggestedWorkouts({
      athleteLevels: {},
      searchText: "continuo",
      limit: LIMITE,
    });

    expect(res.map((w) => w.id).sort((a, b) => a - b)).toEqual([101, 102, 103]);
  });

  it("el predicado de texto llega a la BD (ilike sobre description y sobre objectives.name), no se aplica en memoria", async () => {
    await fetchSuggestedWorkouts({ athleteLevels: {}, searchText: "continuo", limit: LIMITE });

    const ilikes = fx.predicates.filter((p) => p.kind === "ilike");
    expect(ilikes.map((p) => p.column).sort()).toEqual([
      "description",
      "workout_blocks.objectives.name",
    ]);
    expect(ilikes.every((p) => p.value === "%continuo%")).toBe(true);
    // Dos consultas, en paralelo: el OR cruza el embed y PostgREST no lo expresa.
    expect(fx.queries).toBe(2);
  });

  it("acotar por disciplina NO ensancha el resultado (era la firma de buscar dentro de una rebanada)", async () => {
    const todas = await fetchSuggestedWorkouts({
      athleteLevels: {},
      searchText: "continuo",
      limit: LIMITE,
    });

    fx = { table: catalogo(), predicates: [], limit: null, queries: 0 };
    const soloCiclismo = await fetchSuggestedWorkouts({
      athleteLevels: {},
      disciplineCode: "ciclismo",
      searchText: "continuo",
      limit: LIMITE,
    });

    expect(soloCiclismo.length).toBeLessThanOrEqual(todas.length);
    expect(soloCiclismo.map((w) => w.id)).toEqual([101]);
  });

  it("también casa por el nombre del objetivo, no solo por la descripción", async () => {
    fx.table = [
      ...Array.from({ length: 30 }, (_, i) => row(i + 1, `Bloque ${i + 1}`)),
      row(200, "Sin la palabra en el texto", { objName: "Trabajo continuo" }),
    ];

    const res = await fetchSuggestedWorkouts({
      athleteLevels: {},
      searchText: "continuo",
      limit: LIMITE,
    });

    expect(res.map((w) => w.id)).toEqual([200]);
  });

  it("sin texto: una sola consulta y ningún ilike (el camino de siempre no cambia)", async () => {
    const res = await fetchSuggestedWorkouts({ athleteLevels: {}, limit: LIMITE });

    expect(fx.queries).toBe(1);
    expect(fx.predicates.some((p) => p.kind === "ilike")).toBe(false);
    expect(res).toHaveLength(LIMITE);
  });

  it("la zona también viaja a la consulta: Z1 aparece aunque no estuviera en la rebanada anterior", async () => {
    const res = await fetchSuggestedWorkouts({
      athleteLevels: {},
      zoneCode: "Z1",
      limit: LIMITE,
    });

    expect(res.map((w) => w.id)).toEqual([103]);
    expect(
      fx.predicates.some((p) => p.kind === "eq" && p.column === "workout_blocks.zones.code"),
    ).toBe(true);
  });

  it("el tipo (objetivo) del selector del hueco también viaja a la consulta", async () => {
    const mantenimiento = row(400, "8x400 Z5 r=1'");
    mantenimiento.workout_blocks.objectives = { code: "mantenimiento", name: "Mantenimiento" };
    fx.table = [...catalogo(), mantenimiento];

    const res = await fetchSuggestedWorkouts({ athleteLevels: {}, objectiveCode: "mantenimiento", limit: LIMITE });

    expect(res.map((w) => w.id)).toEqual([400]);
    expect(
      fx.predicates.some((p) => p.kind === "eq" && p.column === "workout_blocks.objectives.code" && p.value === "mantenimiento"),
    ).toBe(true);
  });

  it("las alternativas colgadas (variation_index null) siguen fuera, también buscando", async () => {
    fx.table = [
      ...catalogo(),
      { ...row(300, "Rodaje continuo colgado"), variation_index: null },
    ];

    const res = await fetchSuggestedWorkouts({
      athleteLevels: {},
      searchText: "continuo",
      limit: LIMITE,
    });

    expect(res.map((w) => w.id)).not.toContain(300);
  });
});

describe("fetchSuggestedWorkouts — «Todas» sigue a SU nivel en cada disciplina", () => {
  /** Cada disciplina con entrenos a dos niveles: el del atleta y otro. */
  function porNiveles(): Row[] {
    let id = 1;
    const out: Row[] = [];
    for (const disc of ["natacion", "ciclismo", "carrera"]) {
      for (const level of [5, 8]) {
        for (let k = 0; k < 4; k += 1) out.push(row(id++, `${disc} N${level} #${k}`, { disc, level }));
      }
    }
    out.push(row(id++, "fuerza", { disc: "gimnasio", level: 3 }));
    return out;
  }

  it("con «Todas» y los niveles del atleta, ninguna disciplina trae otro nivel", async () => {
    fx.table = porNiveles();
    const res = await fetchSuggestedWorkouts({
      athleteLevels: { natacion: 8, ciclismo: 5, carrera: 8 },
      disciplineCode: null,
      limit: LIMITE,
    });
    const nivelDe: Record<string, number> = { natacion: 8, ciclismo: 5, carrera: 8 };
    for (const w of res) {
      if (w.disc_code in nivelDe) expect(w.level_n, `${w.disc_code} ${w.description}`).toBe(nivelDe[w.disc_code]);
    }
    // Las tres disciplinas aparecen (por turnos), y la que no tiene nivel también.
    expect(new Set(res.map((w) => w.disc_code))).toEqual(new Set(["natacion", "ciclismo", "carrera", "gimnasio"]));
    expect(res).toHaveLength(13);
  });

  it("sin niveles, «Todas» es una sola consulta sin filtro de nivel (como siempre)", async () => {
    fx.table = porNiveles();
    await fetchSuggestedWorkouts({ athleteLevels: {}, disciplineCode: null, limit: LIMITE });
    expect(fx.queries).toBe(1);
    expect(fx.predicates.some((p) => p.column === "workout_blocks.athlete_levels.n")).toBe(false);
  });
});
