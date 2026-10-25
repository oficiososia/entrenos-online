// @vitest-environment node
/**
 * Elegir una alternativa GENERADA para un hueco de natación, contra un
 * Postgres de verdad en memoria (PGlite, `bd-catalogo-pglite.ts`, con las
 * restricciones reales de `workouts`): se escribe como COLGADAS de la celda
 * (fuera de la escalera), `colgadasDeLosHuecos` las lee de vuelta y
 * `resolverHueco` da a cada nivel la suya. La cuenta de prueba no puede
 * escribir la biblioteca compartida (RLS), así que este camino se prueba aquí.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

import type { PGlite } from "@electric-sql/pglite";

import { clienteDe } from "@/lib/periodization/mapa-temporada/bd-pglite";
import type { CeldaFija } from "@/lib/library/derivar/oraculo-fixture";
import { catalogoEnMemoria, sembrarCelda } from "@/lib/library/bd-catalogo-pglite";
import { colgarAlternativa } from "./alternativas-del-hueco-queries";
import { colgadasDeLosHuecos } from "./colgadas-del-hueco";
import { resolverHueco } from "./hueco";
import type { SupabaseLike } from "./plan-del-grupo-queries";

type Cliente = Parameters<typeof colgarAlternativa>[0];

const FAMILIA = "00000000-0000-4000-8000-0000000000f1";

// Su natación Z1 «activar y recuperar»: un peldaño por nivel en N3, N7 y N9.
const SUAVE: CeldaFija = {
  disciplina: "natacion",
  zona: "Z1",
  objetivo: "desarrollo_activar",
  niveles: [
    { n: 3, block_id: 9303, zvm: 1500, zvs: null, peldanos: [{ id: 5303, vi: 1, src: "coach_imported", t: "1500 Z1" }] },
    { n: 7, block_id: 9307, zvm: 2500, zvs: null, peldanos: [{ id: 5307, vi: 1, src: "coach_imported", t: "2500 Z1" }] },
    { n: 9, block_id: 9309, zvm: 3000, zvs: null, peldanos: [{ id: 5309, vi: 1, src: "coach_imported", t: "3000 Z1" }] },
  ],
} as unknown as CeldaFija;

const COORD = { discipline_code: "natacion" as const, zone_code: "Z1", objective_code: "desarrollo_activar" };
const NIVELES = {
  levelIdByN: new Map(Array.from({ length: 10 }, (_, i) => [i + 1, 101 + i] as const)),
  nByLevelId: new Map(Array.from({ length: 10 }, (_, i) => [101 + i, i + 1] as const)),
};

let db: PGlite;
beforeEach(async () => {
  db = await catalogoEnMemoria(true);
  const { zona, objetivo } = await sembrarCelda(db, SUAVE);
  await db.query(`insert into public.workout_families (id, discipline_id, zone_id, objective_id) values ($1, 1, $2, $3)`, [FAMILIA, zona, objetivo]);
  await db.query(`update public.workout_blocks set family_id = $1`, [FAMILIA]);
});

describe("colgarAlternativa → colgadasDeLosHuecos → resolverHueco", () => {
  it("cuelga la de referencia de su peldaño y las de los otros niveles de ella; cada nivel recibe la suya", async () => {
    const r = await colgarAlternativa(clienteDe(db) as unknown as Cliente, COORD, 7, '500 Z1\n5x300Z1 r=25"\n500 Z1', [
      { nivel: 3, texto: '300 Z1\n5x200Z1 r=25"\n300 Z1' },
      { nivel: 7, texto: '500 Z1\n5x300Z1 r=25"\n500 Z1' },
      { nivel: 9, texto: '600 Z1\n5x350Z1 r=25"\n600 Z1' },
      { nivel: 5, texto: null },
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [raiz, ...otras] = r.data;
    expect(otras).toHaveLength(2);

    const filas = await db.query<{ id: number; block_id: number; variation_index: number | null; parent_workout_id: number; source: string }>(
      `select id, block_id, variation_index, parent_workout_id, source from public.workouts where id = any($1) order by id`,
      [r.data],
    );
    // Fuera de la escalera, de máquina, y colgadas de quien toca.
    expect(filas.rows.every((f) => f.variation_index == null && f.source === "machine_generated")).toBe(true);
    expect(filas.rows.find((f) => f.id === raiz)).toMatchObject({ block_id: 9307, parent_workout_id: 5307 });
    expect(filas.rows.filter((f) => f.id !== raiz).every((f) => f.parent_workout_id === raiz)).toBe(true);

    const indice = await colgadasDeLosHuecos(clienteDe(db) as unknown as SupabaseLike, [raiz!, 5307]);
    expect(indice).toHaveLength(3);
    const hueco = { workoutId: raiz!, titulo: null, fijado: false, familyId: FAMILIA, peldano: null, nivelRef: 7 };
    const recibe = (n: number) => resolverHueco({ hueco, index: indice, niveles: NIVELES, nivelDelAtleta: n, nivelPorDefecto: 6 });
    expect(recibe(7)).toMatchObject({ workoutId: raiz, motivo: "mismo_nivel" });
    expect(recibe(3).workoutId).toBe(filas.rows.find((f) => f.block_id === 9303)!.id);
    expect(recibe(9).workoutId).toBe(filas.rows.find((f) => f.block_id === 9309)!.id);
    expect(recibe(5)).toMatchObject({ workoutId: raiz, motivo: "sin_equivalente" });
  });

  it("sin peldaño en su nivel de referencia no escribe nada", async () => {
    const r = await colgarAlternativa(clienteDe(db) as unknown as Cliente, COORD, 6, '5x300Z1 r=25"', []);
    expect(r).toMatchObject({ ok: false });
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.workouts where variation_index is null`);
    expect(rows[0]!.n).toBe(0);
  });
});
