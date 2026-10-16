// @vitest-environment node
/**
 * LAS LECTURAS POR NIVEL CON UN SEGUNDO BLOQUE, contra un Postgres de verdad en
 * memoria (PGlite, `bd-catalogo-pglite.ts`) con la migración
 * 20261016180000_segundo_bloque_por_celda.sql aplicada TAL CUAL:
 *  · la rejilla, la lista del selector del hueco, el detalle del pop-up, la
 *    escalera de «Progresar» y el mapa del catálogo ven los dos bloques de un
 *    nivel como UNA escalera —#1…#10 el 1, #11… el 2—, sin duplicar ni mezclar;
 *  · sustituir un peldaño de máquina escribe en SU bloque, y con el bloque
 *    equivocado se niega;
 *  · el mismo entreno no entra dos veces en un nivel aunque sea en otro bloque;
 *  · sin la migración (y con ella, sin ningún segundo bloque) todo sale como
 *    antes y no se consulta `bloque_n`.
 */
import { readFileSync } from "node:fs";
import * as path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import type { PGlite } from "@electric-sql/pglite";

import { TIEMPOS_PGLITE, clienteDe } from "@/lib/periodization/mapa-temporada/bd-pglite";
import type { CeldaFija } from "@/lib/library/derivar/oraculo-fixture";
import { COACH, catalogoEnMemoria, sembrarCelda } from "@/lib/library/bd-catalogo-pglite";
import { leerCeldaDerivable } from "@/lib/library/derivar/celda-queries";
import { rejillaDeNivel } from "@/lib/library/rejilla-derivada";
import { buildCatalogMap } from "@/lib/library/catalog-map";
import type { CatalogSheetRow } from "@/lib/library/queries";
import { escribirPeldanoCore } from "@/lib/library/catalog-cell-core";
import { sustituirEnSuSitio } from "@/lib/library/sustituir-peldano";
import { filasDelPeldano, peldanosDeReferencia, versionAPoner } from "@/lib/periodization/selector-del-hueco";
import { loadCatalogIndex } from "@/lib/periodization/assign-catalog-workouts";
import { escaleraDelNivel, peldanoDeLaSemana } from "@/lib/periodization/progresion-por-orden";
import {
  bloqueNDeLosNiveles,
  hojaPorNivel,
  posicionEnElNivel,
  primerosBloques,
  sitioEnElNivel,
} from "./segundo-bloque";

vi.setConfig(TIEMPOS_PGLITE);

type Cliente = Parameters<typeof leerCeldaDerivable>[0];

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261016180000_segundo_bloque_por_celda.sql"),
  "utf8",
);

/** Su bici·Z4 mantenimiento de N10: los diez suyos (ids reales del 16-oct). */
const DIEZ = [
  [1261, "16x1’ PZ4 en llano. R’:1’PZ1"],
  [1269, "17x1’ PZ4 en llano. R’:1’PZ1"],
  [1279, "18x1’ PZ4 en llano. R’:1’PZ1"],
  [1289, "19x1’ PZ4 en llano. R’:1’PZ1"],
  [1299, "20x1’ PZ4 en llano. R’:1’PZ1"],
  [1309, "11x2’ PZ4 en llano. R’:2’PZ1"],
  [1319, "12x2’ PZ4 en llano. R’:2’PZ1"],
  [1329, "13x2’ PZ4 en llano. R’:2’PZ1"],
  [1339, "14x2’ PZ4 en llano. R’:2’PZ1"],
  [1349, "15x2’ PZ4 en llano. R’:2’PZ1"],
] as const;

const CELDA: CeldaFija = {
  disciplina: "ciclismo",
  zona: "Z4",
  objetivo: "mantenimiento",
  niveles: [
    { n: 10, block_id: 9100, zvm: null, zvs: 1800, peldanos: DIEZ.map(([id, t], i) => ({ id, vi: i + 1, src: "coach_imported", t })) },
    {
      n: 9,
      block_id: 9101,
      zvm: null,
      zvs: 1620,
      peldanos: [
        { id: 2001, vi: 1, src: "coach_imported", t: "15x1’ PZ4 en llano. R’:1’PZ1" },
        { id: 2002, vi: 2, src: "machine_generated", t: "16x1’ PZ4 en llano. R’:1’PZ1" },
      ],
    },
  ],
} as unknown as CeldaFija;

const MANT = { discipline_code: "ciclismo" as const, zone_code: "Z4", objective_code: "mantenimiento" };
const B1_N10 = DIEZ.map(([id]) => id as number);
const B2_N10 = [3001, 3002, 3003];

/** El catálogo con su celda; con la migración, además, el bloque 2 de N10 (3 suyos) y de N9 (1 de máquina). */
async function catalogo(conSegundoBloque: boolean): Promise<{ db: PGlite; zona: number; objetivo: number }> {
  const db = await catalogoEnMemoria(true);
  const { zona, objetivo } = await sembrarCelda(db, CELDA);
  if (!conSegundoBloque) return { db, zona, objetivo };
  await db.exec(MIGRACION);
  await db.query(
    `insert into public.workout_blocks (id, discipline_id, zone_id, objective_id, level_id, owner_user_id, bloque_n)
     values (9200, 2, $1, $2, 110, $3, 2), (9201, 2, $1, $2, 109, $3, 2)`,
    [zona, objetivo, COACH],
  );
  await db.query(
    `insert into public.workouts (id, block_id, variation_index, description, source) values
       (3001, 9200, 1, '6x3'' Z4 r=2'' Z1', 'coach_approved'),
       (3002, 9200, 2, '8x3'' Z4 r=2'' Z1', 'coach_approved'),
       (3003, 9200, 3, '9x3'' Z4 r=2'' Z1', 'coach_approved'),
       (3101, 9201, 1, '5x3'' Z4 r=2'' Z1', 'machine_generated')`,
  );
  return { db, zona, objetivo };
}

/** Un cliente que apunta qué columnas pide de cada tabla. */
function espia(db: PGlite) {
  const c = clienteDe(db);
  const pedidas: string[] = [];
  return {
    pedidas,
    cliente: {
      from: (t: string) => {
        const q = c.from(t);
        const select = q.select.bind(q);
        q.select = ((cols?: string, o?: { count?: string; head?: boolean }) => {
          pedidas.push(`${t}: ${cols ?? ""}`);
          return select(cols, o);
        }) as typeof q.select;
        return q;
      },
    } as unknown as Cliente,
  };
}

/**
 * El índice del plan (`loadCatalogIndex`) sobre PGlite: su select de
 * `workouts` lleva un embebido que el cliente de prueba no entiende, así que
 * esa tabla se sirve con el mismo JOIN; lo demás va al cliente de prueba.
 */
function clienteDelIndice(db: PGlite) {
  const c = clienteDe(db);
  return {
    from: (t: string) => {
      if (t !== "workouts") return c.from(t);
      const q = {
        select: () => q,
        not: () => q,
        order: () => q,
        range: () => q,
        then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
          db
            .query<Record<string, unknown>>(
              `select w.id, w.block_id, w.variation_index, w.source, w.hardness,
                      json_build_object('discipline_id', b.discipline_id, 'zone_id', b.zone_id, 'objective_id', b.objective_id,
                        'level_id', b.level_id, 'estimated_tss', b.estimated_tss, 'target_duration_seconds', b.target_duration_seconds,
                        'family_id', b.family_id, 'hardness_span', b.hardness_span, 'progression_semantics', b.progression_semantics) as workout_blocks
               from public.workouts w join public.workout_blocks b on b.id = w.block_id
               where w.variation_index is not null order by w.id`,
            )
            .then((r) => ({ data: r.rows, error: null }))
            .then(ok, ko),
      };
      return q;
    },
  };
}

/** La hoja del catálogo como la lee `getCatalogSheetRaw`: una fila por BLOQUE. */
async function filasDeLaHoja(db: PGlite): Promise<CatalogSheetRow[]> {
  const b = await db.query<{ id: number; n: number }>(
    `select b.id, l.n from public.workout_blocks b join public.athlete_levels l on l.id = b.level_id order by b.id`,
  );
  const w = await db.query<{ id: number; block_id: number; vi: number; t: string; source: string }>(
    `select id, block_id, variation_index as vi, description as t, source from public.workouts where variation_index is not null order by variation_index`,
  );
  return b.rows.map((r) => {
    const peldanos = w.rows
      .filter((x) => x.block_id === r.id)
      .map((x) => ({ id: x.id, idx: x.vi, text: x.t, source: x.source, peldano_locked: false, hardness: null, density: null, continuity: null, pieces: null, recovery_amount: null }));
    return {
      id: r.id, zone_code: "Z4", zone_order: 4, parent_code: "mantenimiento", obj_code: "mantenimiento", obj_name: "Mantenimiento", obj_order: 5,
      level_n: r.n, name: `N${r.n}`, description: peldanos[0]?.text ?? null, peldanos, colgadas: [],
      target_volume_meters: null, target_duration_seconds: null, zone_volume_seconds: null, zone_volume_meters: null,
      ladder_count: peldanos.length, family_id: null, level_locked: false, progression_mechanic: null, hardness_span: null,
    };
  });
}

describe("el número de un peldaño en su nivel", () => {
  it("#1…#10 el bloque 1, #11… el 2, y se vuelve al sitio", () => {
    expect([posicionEnElNivel(1, 1), posicionEnElNivel(1, 10), posicionEnElNivel(2, 1), posicionEnElNivel(3, 4)]).toEqual([1, 10, 11, 24]);
    for (let p = 1; p <= 90; p++) {
      const s = sitioEnElNivel(p);
      expect(posicionEnElNivel(s.bloque_n, s.variation_index)).toBe(p);
      expect(s.variation_index).toBeGreaterThanOrEqual(1);
      expect(s.variation_index).toBeLessThanOrEqual(10);
    }
  });
});

describe("con un segundo bloque en N10 y en N9", () => {
  let db: PGlite;
  beforeEach(async () => {
    ({ db } = await catalogo(true));
  });

  it("la celda: los dos bloques en su orden, #11… el 2, sin números repetidos; la cabecera del nivel es el bloque 1", async () => {
    const r = await leerCeldaDerivable(clienteDe(db) as unknown as Cliente, MANT);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const n10 = r.data.peldanos.filter((p) => p.nivel === 10).sort((a, b) => a.variation_index - b.variation_index);
    expect(n10.map((p) => p.workout_id)).toEqual([...B1_N10, ...B2_N10]);
    expect(n10.map((p) => p.variation_index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(n10.slice(10).map((p) => [p.bloque_n, p.indice_del_bloque, p.block_id])).toEqual([[2, 1, 9200], [2, 2, 9200], [2, 3, 9200]]);
    expect(r.data.niveles.find((n) => n.nivel === 10)?.block_id).toBe(9100);
    expect(r.data.niveles.find((n) => n.nivel === 9)?.block_id).toBe(9101);
    const claves = r.data.peldanos.map((p) => `${p.nivel}|${p.variation_index}`);
    expect(new Set(claves).size).toBe(claves.length);
  });

  it("la rejilla: filas de los dos bloques en ese orden, una por peldaño", async () => {
    const r = await leerCeldaDerivable(clienteDe(db) as unknown as Cliente, MANT);
    if (!r.ok) throw new Error(r.error);
    const n10 = rejillaDeNivel(r.data, 10);
    expect(n10.filas.map((f) => f.workout_id)).toEqual([...B1_N10, ...B2_N10]);
    expect(n10.filas.map((f) => f.variation_index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(rejillaDeNivel(r.data, 9).filas.map((f) => [f.variation_index, f.workout_id])).toEqual([[1, 2001], [2, 2002], [11, 3101]]);
  });

  it("el selector del hueco y su pop-up: la lista de N10 con los dos bloques, y el #11 de cada nivel es el del bloque 2", async () => {
    const r = await leerCeldaDerivable(clienteDe(db) as unknown as Cliente, MANT);
    if (!r.ok) throw new Error(r.error);
    expect(peldanosDeReferencia(r.data).map((p) => p.workout_id)).toEqual([...B1_N10, ...B2_N10]);
    const once = filasDelPeldano(r.data, 11, [{ nivel: 9, nombres: ["Ana"] }]);
    expect(once.map((f) => [f.nivel, f.peldano?.workout_id ?? null])).toEqual([[10, 3001], [9, 3101]]);
    const uno = filasDelPeldano(r.data, 1, [{ nivel: 9, nombres: ["Ana"] }]);
    expect(uno.map((f) => [f.nivel, f.peldano?.workout_id ?? null])).toEqual([[10, 1261], [9, 2001]]);
    expect(versionAPoner(r.data, 11, 9)?.workout_id).toBe(3101);
    expect(versionAPoner(r.data, 13, 9)).toBeNull();
  });

  it("la escalera de «Progresar»: el índice del plan numera el bloque 2 detrás y la escalera del nivel los recorre seguidos", async () => {
    const index = await loadCatalogIndex(clienteDelIndice(db), new Map([[24, "Z4"]]));
    const porId = new Map(index.map((r) => [r.workoutId, r]));
    expect(B2_N10.map((id) => porId.get(id)?.variationIndex)).toEqual([11, 12, 13]);
    expect(porId.get(1261)?.variationIndex).toBe(1);
    const escalera = escaleraDelNivel(index, 1349);
    expect(escalera.map((r) => r.workoutId)).toEqual([...B1_N10, ...B2_N10]);
    // Desde un peldaño del bloque 2, la MISMA escalera.
    expect(escaleraDelNivel(index, 3002).map((r) => r.workoutId)).toEqual([...B1_N10, ...B2_N10]);
    const semana = (pasos: number, descarga = false) => peldanoDeLaSemana({ escalera, base: 1349, pasos, descarga, zona: "Z4" })!;
    expect([semana(1).workoutId, semana(2).workoutId, semana(1, true).workoutId]).toEqual([3001, 3002, 1339]);
    expect(semana(1).total).toBe(13);
    // N9: la de máquina del bloque 2 no se intercala con el #1 suyo.
    expect(escaleraDelNivel(index, 2001).map((r) => r.workoutId)).toEqual([2001, 2002, 3101]);
  });

  it("el mapa del catálogo: una fila por nivel, los peldaños de los dos bloques contados una vez", async () => {
    const porBloque = await filasDeLaHoja(db);
    expect(porBloque).toHaveLength(4);
    const hoja = await hojaPorNivel(clienteDe(db), porBloque);
    expect(hoja).toHaveLength(2);
    const n10 = hoja.find((r) => r.level_n === 10)!;
    expect(n10.id).toBe(9100);
    expect(n10.peldanos.map((p) => [p.idx, p.id])).toEqual([...B1_N10.map((id, i) => [i + 1, id]), [11, 3001], [12, 3002], [13, 3003]]);
    expect(n10.peldanos.slice(10).every((p) => p.bloque_n === 2)).toBe(true);
    expect(n10.ladder_count).toBe(13);
    const celda = buildCatalogMap(hoja).find((c) => c.zone === "Z4" && c.objective.code === "mantenimiento")!;
    expect(celda.peldanos).toBe(16);
    expect(celda.filledCount).toBe(2);
    expect(celda.filled[9] && celda.filled[8]).toBe(true);
  });

  it("sustituir escribe en el bloque del peldaño; con el bloque equivocado se niega sin tocar nada", async () => {
    const c = clienteDe(db) as unknown as Cliente;
    const antes = await db.query(`select id, block_id, variation_index, description from public.workouts order by id`);

    const mal = await sustituirEnSuSitio(c, COACH, MANT, { workout_id: 3101, nivel: 9, variation_index: 1, bloque_n: 1 }, "4x3' Z4 r=2' Z1", "machine_generated");
    expect(mal).toMatchObject({ ok: false, motivo: "cambio" });
    expect((await db.query(`select id, block_id, variation_index, description from public.workouts order by id`)).rows).toEqual(antes.rows);

    const r = await sustituirEnSuSitio(c, COACH, MANT, { workout_id: 3101, nivel: 9, ...sitioEnElNivel(11) }, "4x3' Z4 r=2' Z1", "machine_generated");
    expect(r.ok).toBe(true);
    const fila = await db.query<{ block_id: number; variation_index: number; description: string }>(
      `select block_id, variation_index, description from public.workouts where id = 3101`,
    );
    expect(fila.rows[0]).toEqual({ block_id: 9201, variation_index: 1, description: "4x3' Z4 r=2' Z1" });
    const suyo = await db.query<{ description: string }>(`select description from public.workouts where id = 2001`);
    expect(suyo.rows[0]!.description).toBe("15x1’ PZ4 en llano. R’:1’PZ1");
  });

  it("el mismo entreno no entra dos veces en un nivel, aunque esté en el otro bloque", async () => {
    const r = await escribirPeldanoCore(clienteDe(db) as unknown as Cliente, COACH, { ...MANT, level_n: 10 }, 10, "6x3' Z4 r=2' Z1", "coach_authored", { confirmarPerdida: true });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/#11/);
    expect(!r.ok && r.duplicado?.workout_id).toBe(3001);
  });

  it("importar de TrainingPeaks mira solo el primer bloque de cada nivel (el que escribe)", async () => {
    const filas = [
      { id: 9100, level_id: 110 },
      { id: 9200, level_id: 110 },
      { id: 9101, level_id: 109 },
    ];
    expect((await primerosBloques(clienteDe(db), filas, (f) => String(f.level_id))).map((f) => f.id)).toEqual([9100, 9101]);
  });
});

describe("sin un segundo bloque: todo como antes", () => {
  it("sin la migración: los números son los `variation_index`, y no se pide `bloque_n`", async () => {
    const { db } = await catalogo(false);
    const { cliente, pedidas } = espia(db);
    const r = await leerCeldaDerivable(cliente, MANT);
    if (!r.ok) throw new Error(r.error);
    expect(r.data.peldanos.every((p) => p.variation_index === p.indice_del_bloque && p.bloque_n === 1)).toBe(true);
    expect(rejillaDeNivel(r.data, 10).filas.map((f) => f.variation_index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(pedidas.some((p) => p.includes("bloque_n"))).toBe(false);

    const hoja = await filasDeLaHoja(db);
    const { cliente: c2, pedidas: p2 } = espia(db);
    expect(await hojaPorNivel(c2, hoja)).toEqual(hoja);
    expect(await bloqueNDeLosNiveles(c2, [{ id: 1, nivel: "a" }, { id: 2, nivel: "b" }])).toEqual(new Map());
    expect(p2).toEqual([]);

    const index = await loadCatalogIndex(clienteDelIndice(db), new Map([[24, "Z4"]]));
    expect(index.map((x) => x.variationIndex)).toEqual(
      (await db.query<{ vi: number }>(`select variation_index as vi from public.workouts order by id`)).rows.map((x) => x.vi),
    );
  });

  it("con la migración y sin ningún segundo bloque: la celda sale IGUAL que sin ella", async () => {
    const { db } = await catalogo(false);
    const sin = await leerCeldaDerivable(clienteDe(db) as unknown as Cliente, MANT);
    await db.exec(MIGRACION);
    const { cliente, pedidas } = espia(db);
    const con = await leerCeldaDerivable(cliente, MANT);
    expect(con).toEqual(sin);
    expect(pedidas.some((p) => p.includes("bloque_n"))).toBe(false);
  });

  it("sin la migración, sustituir sigue escribiendo en el único bloque", async () => {
    const { db } = await catalogo(false);
    const r = await sustituirEnSuSitio(clienteDe(db) as unknown as Cliente, COACH, MANT, { workout_id: 2002, nivel: 9, variation_index: 2 }, "17x1’ PZ4 en llano. R’:1’PZ1", "machine_generated");
    expect(r.ok).toBe(true);
    const fila = await db.query<{ block_id: number; description: string }>(`select block_id, description from public.workouts where id = 2002`);
    expect(fila.rows[0]).toEqual({ block_id: 9101, description: "17x1’ PZ4 en llano. R’:1’PZ1" });
  });
});
