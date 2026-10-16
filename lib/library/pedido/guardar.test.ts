// @vitest-environment node
/**
 * GUARDAR lo que propone la IA, contra un Postgres de verdad en memoria
 * (PGlite, `bd-catalogo-pglite.ts`, con la migración de sustituidos) y, en su
 * caso, la migración del segundo bloque tal cual:
 *  · lo que él guarda es `coach_approved` (suyo), los otros niveles de máquina,
 *    y «Deshacer» lo deja todo como estaba;
 *  · el mismo pedido otra vez lo ENCUENTRA y no llama a la IA;
 *  · un nivel lleno de los suyos: sin la migración se niega ANTES de escribir;
 *    con ella abre el segundo bloque, contiguo y en su orden, y los otros
 *    niveles van también al bloque 2;
 *  · con un segundo bloque escrito, lo de siempre (sin bloque) sigue yendo al
 *    primero: ninguna consulta por la coordenada se rompe.
 */
import { readFileSync } from "node:fs";
import * as path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.setConfig({ testTimeout: 60_000 });

import type { PGlite } from "@electric-sql/pglite";

import { clienteDe } from "@/lib/periodization/mapa-temporada/bd-pglite";
import type { CeldaFija } from "@/lib/library/derivar/oraculo-fixture";
import { COACH, catalogoEnMemoria, sembrarCelda } from "@/lib/library/bd-catalogo-pglite";
import { escribirSemillaDelPlan } from "@/lib/library/generar-diez-niveles";
import { escribirPeldanoCore } from "@/lib/library/catalog-cell-core";
import { FALTA_MIGRACION_SEGUNDO_BLOQUE } from "@/lib/library/segundo-bloque";
import { esDelEntrenador } from "@/lib/library/version-lineage";
import { escaleraDelNivel, peldanoDeLaSemana } from "@/lib/periodization/progresion-por-orden";
import { deshacerPropuesta, guardarPropuesta, nivelesDeLaPropuesta } from "./guardar";
import { proponer } from "./pedir";

type Cliente = Parameters<typeof guardarPropuesta>[0];
const cliente = (db: PGlite) => clienteDe(db) as unknown as Cliente;

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../../supabase/migrations/20261016180000_segundo_bloque_por_celda.sql"),
  "utf8",
);

/** Su bici·Z4 mantenimiento de N10 (los diez suyos, ids reales del 16-oct). */
const MANTENIMIENTO: CeldaFija = {
  disciplina: "ciclismo",
  zona: "Z4",
  objetivo: "mantenimiento",
  niveles: [
    {
      n: 10,
      block_id: 9100,
      zvm: null,
      zvs: 1800,
      peldanos: [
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
      ].map(([id, t], i) => ({ id: id as number, vi: i + 1, src: "coach_imported", t: t as string })),
    },
  ],
} as unknown as CeldaFija;

const MANT = { discipline_code: "ciclismo" as const, zone_code: "Z4", objective_code: "mantenimiento" };
const GENERICO = { discipline_code: "ciclismo" as const, zone_code: "Z4", objective_code: "desarrollo_generico" };
const ESCALERA = ["6x3' Z4 r=2' Z1", "8x3' Z4 r=2' Z1", "9x3' Z4 r=2' Z1", "10x3' Z4 r=2' Z1"];

async function filas(db: PGlite) {
  const r = await db.query<{ id: number; block_id: number; vi: number; n: number; source: string; description: string; bloque_n?: number }>(
    `select w.id, w.block_id, w.variation_index as vi, l.n, w.source, w.description
     from public.workouts w join public.workout_blocks b on b.id = w.block_id join public.athlete_levels l on l.id = b.level_id
     order by w.id`,
  );
  return r.rows;
}

async function bloques(db: PGlite) {
  const r = await db.query<{ n: number }>(`select count(*)::int as n from public.workout_blocks`);
  return r.rows[0]!.n;
}

describe("guardar una propuesta (sin la migración del segundo bloque)", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await catalogoEnMemoria(true);
    await sembrarCelda(db, MANTENIMIENTO);
    await db.exec(`insert into public.objectives values (90, 'desarrollo_generico') on conflict do nothing`);
  }, 30_000);

  it("lo guarda como SUYO (coach_approved) en N10, con el contexto aparte, y Deshacer lo deja todo como estaba", async () => {
    const antes = await filas(db);
    const r = await guardarPropuesta(cliente(db), COACH, { coord: GENERICO, nivel: 10, pasos: ["8x3' Z4 r=2' Z1"], contexto: "en llano" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const w = (await filas(db)).find((f) => f.id === r.data.escritos[0]!.workout_id)!;
    expect(w).toMatchObject({ n: 10, vi: 1, source: "coach_approved", description: "8x3' Z4 r=2' Z1" });
    expect(esDelEntrenador(w.source)).toBe(true);
    const notas = await db.query<{ e: string }>(`select execution_notes as e from public.workouts where id = $1`, [w.id]);
    expect(notas.rows[0]!.e).toBe("en llano");
    // Los otros niveles, de máquina.
    expect((await filas(db)).filter((f) => f.id !== w.id && !antes.some((a) => a.id === f.id)).every((f) => f.source === "machine_generated")).toBe(true);

    const d = await deshacerPropuesta(cliente(db), r.data.deshacer);
    expect(d.ok).toBe(true);
    expect(await filas(db)).toEqual(antes);
  });

  it("la escalera va seguida y en su orden, y «Duplicar y progresar» la recorre sola", async () => {
    const r = await guardarPropuesta(cliente(db), COACH, { coord: GENERICO, nivel: 10, pasos: ESCALERA, contexto: null, bajar: false });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.escritos.map((e) => [e.variation_index, e.texto])).toEqual(ESCALERA.map((t, i) => [i + 1, t]));
    const indice = (await filas(db)).map((f) => ({ workoutId: f.id, variationIndex: f.vi, source: f.source, blockId: f.block_id, levelId: 100 + f.n }));
    const base = r.data.escritos[1]!.workout_id;
    const escalera = escaleraDelNivel(indice, base);
    const semana = (pasos: number, descarga = false) => peldanoDeLaSemana({ escalera, base, pasos, descarga, zona: "Z4" })!.workoutId;
    expect([semana(1), semana(2), semana(3, true)]).toEqual([r.data.escritos[2]!.workout_id, r.data.escritos[3]!.workout_id, r.data.escritos[0]!.workout_id]);
  });

  it("nivel lleno de los suyos: se NIEGA antes de escribir nada", async () => {
    const antes = await filas(db);
    const r = await guardarPropuesta(cliente(db), COACH, { coord: MANT, nivel: 10, pasos: ESCALERA, contexto: null });
    expect(r).toEqual({ ok: false, error: FALTA_MIGRACION_SEGUNDO_BLOQUE });
    const uno = await guardarPropuesta(cliente(db), COACH, { coord: MANT, nivel: 10, pasos: ["8x3' Z4 r=2' Z1"], contexto: null });
    expect(uno).toEqual({ ok: false, error: FALTA_MIGRACION_SEGUNDO_BLOQUE });
    expect(await filas(db)).toEqual(antes);
  });

  it("lo que ya es un peldaño del nivel no se guarda otra vez", async () => {
    const r = await guardarPropuesta(cliente(db), COACH, { coord: MANT, nivel: 10, pasos: ["16x1' PZ4 en llano. R':1'PZ1"], contexto: null });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/Ya lo tienes en N10 como #1/);
  });

  it("la tabla de cómo le queda a cada nivel no escribe nada", async () => {
    const c = clienteDe(db);
    const r = await nivelesDeLaPropuesta(c as unknown as Cliente, GENERICO, 10, "8x3' Z4 r=2' Z1");
    expect(r.ok).toBe(true);
    expect(r.ok && r.data.find((x) => x.nivel === 10)?.texto).toBe("8x3' Z4 r=2' Z1");
    expect(c.escrituras()).toBe(0);
  });
});

describe("el mismo pedido otra vez: lo encuentra, y «uno nuevo» no lo repite", () => {
  it("primero propone (una llamada), él guarda; después la búsqueda lo encuentra y la segunda llamada lo lleva en `excluir`", async () => {
    const db = await catalogoEnMemoria(true);
    await db.exec(`
      insert into public.zones values (32, 'Z2', 3) on conflict do nothing;
      insert into public.objectives values (90, 'desarrollo_generico') on conflict do nothing;
    `);
    const llamada = vi.fn(async () => ({
      ok: true as const,
      intentos: 1,
      costeUsd: 0.004,
      propuesta: {
        principal: "3x15' Z2 r=2' Z1",
        contexto: null,
        zonaDelResto: null,
        verificacion: { ok: true, violaciones: [], medida: {} as never, marco: null, duplicadoDe: null },
        escalera: null,
        violaciones: [],
        ok: true,
      },
    }));
    const entrada = { texto: "1h15 carrera series Z2" };
    const uno = await proponer(cliente(db), entrada, { proponer: llamada });
    expect(uno.ok && uno.data.tipo).toBe("propuesto");
    expect(llamada).toHaveBeenCalledTimes(1);

    const g = await guardarPropuesta(cliente(db), COACH, {
      coord: { discipline_code: "carrera", zone_code: "Z2", objective_code: "desarrollo_generico" },
      nivel: 10,
      pasos: ["3x15' Z2 r=2' Z1"],
      contexto: null,
      bajar: false,
    });
    expect(g.ok).toBe(true);

    const dos = await proponer(cliente(db), entrada, { proponer: llamada });
    expect(dos.ok && dos.data.busqueda.encontrados[0]).toMatchObject({ texto: "3x15' Z2 r=2' Z1", origen: "tuyo", source: "coach_approved" });
    expect(llamada).toHaveBeenCalledTimes(2);
    expect((llamada.mock.calls[1] as unknown as [{ excluir: string[] }])[0].excluir).toContain("3x15' Z2 r=2' Z1");
  });
});

describe("con la migración del segundo bloque", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await catalogoEnMemoria(true);
    await sembrarCelda(db, MANTENIMIENTO);
    await db.exec(MIGRACION);
  }, 30_000);

  it("nivel lleno de los suyos: abre el bloque 2, seguido y en su orden; los otros niveles, también en el 2", async () => {
    const antes = await filas(db);
    const r = await guardarPropuesta(cliente(db), COACH, { coord: MANT, nivel: 10, pasos: ESCALERA, contexto: null });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toMatchObject({ bloque_n: 2, abrio_bloque: true });
    const b2 = await db.query<{ id: number; n: number; bloque_n: number }>(
      `select b.id, l.n, b.bloque_n from public.workout_blocks b join public.athlete_levels l on l.id = b.level_id where b.bloque_n = 2`,
    );
    expect(b2.rows.find((b) => b.n === 10)).toBeTruthy();
    const nuevos = (await filas(db)).filter((f) => !antes.some((a) => a.id === f.id));
    const enN10 = nuevos.filter((f) => f.n === 10);
    expect(enN10.map((f) => [f.vi, f.description, f.source])).toEqual(ESCALERA.map((t, i) => [i + 1, t, "coach_approved"]));
    // Todo lo nuevo vive en bloques 2; el bloque 1 de N10, intacto.
    const ids2 = new Set(b2.rows.map((b) => b.id));
    expect(nuevos.every((f) => ids2.has(f.block_id))).toBe(true);
    expect((await filas(db)).filter((f) => f.block_id === 9100)).toEqual(antes.filter((f) => f.block_id === 9100));

    // Lo de siempre (sin bloque) sigue yendo al PRIMERO: lleno de los suyos, no «varias filas».
    const s = await escribirSemillaDelPlan(cliente(db), COACH, MANT, 10, "7x3' Z4 r=2' Z1", "coach_authored");
    expect(s.ok).toBe(false);
    expect(!s.ok && s.nivel_lleno?.suyos).toHaveLength(10);
    // Y la puerta de siempre, sin decir bloque, escribe en el primero.
    const p = await escribirPeldanoCore(cliente(db), COACH, { ...MANT, level_n: 10 }, 1, "16x1’ PZ4 en llano. R’:1’PZ1", "coach_imported");
    expect(p.ok && p.data.block_id).toBe(9100);

    // Deshacer: ni un bloque 2, nada nuevo.
    const d = await deshacerPropuesta(cliente(db), r.data.deshacer);
    expect(d.ok).toBe(true);
    expect(await filas(db)).toEqual(antes);
    const quedan = await db.query<{ n: number }>(`select count(*)::int as n from public.workout_blocks where bloque_n = 2`);
    expect(quedan.rows[0]!.n).toBe(0);
  });

  it("un tercer pedido con el bloque 2 lleno abre el 3", async () => {
    const diez = Array.from({ length: 10 }, (_, i) => `${i + 6}x3' Z4 r=2' Z1`);
    const r2 = await guardarPropuesta(cliente(db), COACH, { coord: MANT, nivel: 10, pasos: diez, contexto: null, bajar: false });
    expect(r2.ok && r2.data.bloque_n).toBe(2);
    const r3 = await guardarPropuesta(cliente(db), COACH, { coord: MANT, nivel: 10, pasos: ["4x5' Z4 r=3' Z1"], contexto: null, bajar: false });
    expect(r3.ok && r3.data.bloque_n).toBe(3);
    expect(await bloques(db)).toBe(3);
  });
});
