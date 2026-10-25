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
import { escribirSemillaDelPlan, generarParaDiezNiveles } from "@/lib/library/generar-diez-niveles";
import { leerCeldaDerivable } from "@/lib/library/derivar/celda-queries";
import { contextoDeCelda } from "@/lib/library/derivar-nivel";
import { pesosDeNivel } from "@/lib/library/derivar/diez-niveles";
import { CELDAS_ORACULO } from "@/lib/library/derivar/oraculo-fixture";
import { bloquesDeLaCelda, celdaDelBloque } from "@/lib/library/segundo-bloque";
import { escribirPeldanoCore } from "@/lib/library/catalog-cell-core";
import { FALTA_MIGRACION_SEGUNDO_BLOQUE } from "@/lib/library/segundo-bloque";
import { esDelEntrenador } from "@/lib/library/version-lineage";
import { escaleraDelNivel, peldanoDeLaSemana } from "@/lib/periodization/progresion-por-orden";
import { deshacerPropuesta, guardarPropuesta, nivelesDeLaEscalera, nivelesDeLaPropuesta } from "./guardar";
import { proponer } from "./pedir";
import { nivelesSinDerivar, origenDelPaso, violacionSinDerivar } from "./editar-propuesta";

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

  it("lo que él CORRIGIÓ se guarda como escrito por él (coach_authored), lo demás aprobado; los dos suyos, y Deshacer lo quita", async () => {
    const antes = await filas(db);
    const corregidos = [ESCALERA[0]!, "3x(5' Z4 r=2' Z2) R=10' Z1", ESCALERA[2]!, ESCALERA[3]!];
    const origenes = corregidos.map((t, i) => origenDelPaso(ESCALERA[i], t));
    const r = await guardarPropuesta(cliente(db), COACH, { coord: GENERICO, nivel: 10, pasos: corregidos, origenes, contexto: null, bajar: false });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const escritas = (await filas(db)).filter((f) => r.data.escritos.some((e) => e.workout_id === f.id));
    expect(escritas.map((f) => [f.description, f.source])).toEqual([
      [ESCALERA[0], "coach_approved"],
      ["3x(5' Z4 r=2' Z2) R=10' Z1", "coach_authored"],
      [ESCALERA[2], "coach_approved"],
      [ESCALERA[3], "coach_approved"],
    ]);
    expect(escritas.every((f) => esDelEntrenador(f.source))).toBe(true);
    // Un paso suelto corregido, por la puerta del tope de diez: también suyo escrito.
    const uno = await guardarPropuesta(cliente(db), COACH, { coord: GENERICO, nivel: 10, pasos: ["7x4' Z4 r=2' Z1"], origenes: ["coach_authored"], contexto: null, bajar: false });
    expect(uno.ok).toBe(true);
    if (!uno.ok) return;
    expect((await filas(db)).find((f) => f.id === uno.data.escritos[0]!.workout_id)?.source).toBe("coach_authored");
    expect((await deshacerPropuesta(cliente(db), uno.data.deshacer)).ok).toBe(true);
    const d = await deshacerPropuesta(cliente(db), r.data.deshacer);
    expect(d.ok).toBe(true);
    expect(await filas(db)).toEqual(antes);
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

describe("cómo le queda a cada nivel: lo que la cadena no baja se dice", () => {
  /** Su bici·Z4 «desarrollo_activar» tal como está el 16-oct: solo N10, sus diez «subiendo puerto» (el mayor, 60’). */
  const ACTIVAR = {
    disciplina: "ciclismo",
    zona: "Z4",
    objetivo: "desarrollo_activar",
    niveles: [
      {
        n: 10,
        block_id: 21,
        zvm: null,
        zvs: 3600,
        peldanos: ["6x8’", "4x12’", "3x17’", "2x25’", "50’", "6x10’", "4x15’", "3x20’", "2x30’", "60’"].map((t, i) => ({
          id: 5000 + i,
          vi: i + 1,
          src: "coach_imported",
          t: `${t} PZ4, subiendo puerto`,
        })),
      },
    ],
  } as unknown as CeldaFija;
  const COORD = { discipline_code: "ciclismo" as const, zone_code: "Z4", objective_code: "desarrollo_activar" };

  it("una principal más grande que lo más grande de su N10 (8x10’ = 80’ > 60’) no baja: N1–N9 sin derivar, y se dice", async () => {
    const db = await catalogoEnMemoria(true);
    await sembrarCelda(db, ACTIVAR);
    const r = await nivelesDeLaPropuesta(cliente(db), COORD, 10, "8x10’ PZ4 r=2’PZ2");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const sin = nivelesSinDerivar(r.data, 10);
    expect(sin).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(violacionSinDerivar(sin)).toMatch(/^sin derivar en N1–N9/);
    // Dentro de lo suyo, la misma forma baja entera.
    const dentro = await nivelesDeLaPropuesta(cliente(db), COORD, 10, "5x10’ PZ4 r=2’PZ2");
    expect(dentro.ok && nivelesSinDerivar(dentro.data, 10)).toEqual([]);
  });

});

describe("el bloque 2 aprende de lo suyo del bloque 1", () => {
  it("los pesos por nivel salen de SUS peldaños de toda la celda, no del 0,9 de un bloque vacío", async () => {
    const z3 = CELDAS_ORACULO.find((c) => c.disciplina === "carrera" && c.zona === "Z3" && c.objetivo === "desarrollo_activar")!;
    const coord = { discipline_code: "carrera" as const, zone_code: "Z3", objective_code: "desarrollo_activar" };
    const db = await catalogoEnMemoria(true);
    await sembrarCelda(db, z3);
    await db.exec(MIGRACION);
    // N10 tiene sus diez: una escalera de dos abre el bloque 2, vacío en todos los niveles.
    const g = await guardarPropuesta(cliente(db), COACH, { coord, nivel: 10, pasos: ["60’Z3", "64’Z3"], contexto: null, bajar: false });
    expect(g.ok && g.data.bloque_n).toBe(2);
    if (!g.ok) return;
    const plan = await generarParaDiezNiveles(g.data.escritos[0]!.workout_id, { supabase: cliente(db), userId: COACH, modo: "vista_previa" });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;

    const leida = await leerCeldaDerivable(cliente(db), coord);
    const bloques = await bloquesDeLaCelda(cliente(db), leida.ok ? leida.data.ids : ({} as never));
    if (!leida.ok || !bloques.ok || !bloques.data) throw new Error("sin celda");
    const deToda = pesosDeNivel(contextoDeCelda(leida.data), "s").get(9)!;
    const delBloque2 = pesosDeNivel(contextoDeCelda(celdaDelBloque(leida.data, bloques.data, 2)), "s").get(9)!;
    expect(delBloque2).toBeCloseTo(0.9); // lo de antes: sin nada suyo, el paso por defecto
    expect(deToda).not.toBeCloseTo(0.9);
    expect(plan.data.niveles.find((n) => n.nivel === 9)!.objetivo).toBeCloseTo(3600 * deToda);
  });
});

describe("la vista previa es lo que se guarda: mismo sitio, misma ocupación", () => {
  /** Bici·Z4 mantenimiento a medias: N10 con 3 suyos; en el #4, N9 tiene uno SUYO y N8 uno de máquina. */
  const fila = (t: string) => `${t} PZ4 en llano. R’:1’PZ1`;
  const OCUPADA = {
    disciplina: "ciclismo",
    zona: "Z4",
    objetivo: "mantenimiento",
    niveles: [
      { n: 10, block_id: 9300, zvm: null, zvs: 1800, peldanos: ["16x1’", "17x1’", "18x1’"] },
      { n: 9, block_id: 9301, zvm: null, zvs: 1620, peldanos: ["14x1’", "15x1’", "16x1’", "13x1’"] },
      { n: 8, block_id: 9302, zvm: null, zvs: 1440, peldanos: ["12x1’", "13x1’", "14x1’", "11x1’"] },
      { n: 7, block_id: 9303, zvm: null, zvs: 1260, peldanos: ["10x1’", "11x1’", "12x1’"] },
    ].map((nv) => ({
      ...nv,
      peldanos: nv.peldanos.map((t, i) => ({
        id: nv.block_id * 10 + i,
        vi: i + 1,
        src: nv.n === 8 && i === 3 ? "machine_generated" : "coach_imported",
        t: fila(t),
      })),
    })),
  } as unknown as CeldaFija;
  const SEMILLA = fila("19x1’");
  const tabla = (niveles: ReadonlyArray<{ nivel: number; texto: string | null }>) => niveles.map((n) => ({ nivel: n.nivel, texto: n.texto }));

  it("la tabla de cada nivel es la cadena que escribe Guardar (en el #4, con el suyo de N9 respetado)", async () => {
    const db = await catalogoEnMemoria(true);
    await sembrarCelda(db, OCUPADA);
    const vista = await nivelesDeLaPropuesta(cliente(db), MANT, 10, SEMILLA);
    expect(vista.ok).toBe(true);
    if (!vista.ok) return;
    // N9 tiene uno suyo en el sitio donde va: la tabla lo enseña, no una derivada.
    expect(vista.data.find((x) => x.nivel === 9)?.texto).toBe(fila("13x1’"));

    const g = await guardarPropuesta(cliente(db), COACH, { coord: MANT, nivel: 10, pasos: [SEMILLA], contexto: null, bajar: false });
    expect(g.ok).toBe(true);
    if (!g.ok) return;
    expect(g.data.escritos[0]!.variation_index).toBe(4);
    // La cadena que corre `terminar`, sobre lo que ahora hay escrito.
    const plan = await generarParaDiezNiveles(g.data.escritos[0]!.workout_id, { supabase: cliente(db), userId: COACH, modo: "vista_previa" });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(vista.data).toEqual(tabla(plan.data.niveles));
  });

  it("Guardar dice qué niveles no se escribieron y por qué (lo suyo, lo de máquina)", async () => {
    const db = await catalogoEnMemoria(true);
    await sembrarCelda(db, OCUPADA);
    const vista = await nivelesDeLaPropuesta(cliente(db), MANT, 10, SEMILLA);
    const g = await guardarPropuesta(cliente(db), COACH, { coord: MANT, nivel: 10, pasos: [SEMILLA], contexto: null });
    expect(g.ok).toBe(true);
    if (!g.ok || !vista.ok) return;
    const motivos = new Map(g.data.sinEscribir[0]?.niveles.map((n) => [n.nivel, n.motivo]));
    expect(motivos.get(9)).toBe("suyo");
    expect(motivos.get(8)).toBe("ocupado_maquina");
    // N7: la derivada (10x1’) ya es su #1 de N7, y no se duplica.
    expect(vista.data.find((x) => x.nivel === 7)?.texto).toBe(fila("10x1’"));
    expect(motivos.get(7)).toBe("duplicado");
    // Lo que hay en el #4 de cada nivel es lo que enseñaba la tabla (menos lo que no se escribió).
    const r = await db.query<{ n: number; d: string }>(
      `select l.n, w.description as d from public.workouts w join public.workout_blocks b on b.id = w.block_id
       join public.athlete_levels l on l.id = b.level_id where w.variation_index = 4`,
    );
    const enEl4 = new Map(r.rows.map((x) => [x.n, x.d]));
    for (const { nivel, texto } of vista.data) {
      if (motivos.get(nivel) === "ocupado_maquina" || motivos.get(nivel) === "duplicado") continue;
      expect(enEl4.get(nivel) ?? null).toBe(texto);
    }
  });

  it("una escalera: cada paso en su sitio, y la tabla de cada uno es la que se escribe", async () => {
    const db = await catalogoEnMemoria(true);
    await sembrarCelda(db, OCUPADA);
    const pasos = [fila("10x1’"), fila("19x1’"), fila("20x1’")];
    const vista = await nivelesDeLaEscalera(cliente(db), MANT, 10, pasos);
    expect(vista.ok).toBe(true);
    if (!vista.ok) return;
    const g = await guardarPropuesta(cliente(db), COACH, { coord: MANT, nivel: 10, pasos, contexto: null, bajar: false });
    expect(g.ok).toBe(true);
    if (!g.ok) return;
    expect(g.data.escritos.map((e) => e.variation_index)).toEqual([4, 5, 6]);
    // `terminar` baja los pasos en su orden: cada uno ve lo que escribieron los anteriores.
    for (const [k, e] of g.data.escritos.entries()) {
      const plan = await generarParaDiezNiveles(e.workout_id, { supabase: cliente(db), userId: COACH, modo: "escribir" });
      expect(plan.ok).toBe(true);
      if (!plan.ok) return;
      expect(vista.data[k]).toEqual(tabla(plan.data.niveles));
    }
  });

  it("con el bloque 2: la vista previa también es lo que se guarda", async () => {
    const db = await catalogoEnMemoria(true);
    await sembrarCelda(db, MANTENIMIENTO);
    await db.exec(MIGRACION);
    const vista = await nivelesDeLaEscalera(cliente(db), MANT, 10, ESCALERA);
    expect(vista.ok).toBe(true);
    if (!vista.ok) return;
    const g = await guardarPropuesta(cliente(db), COACH, { coord: MANT, nivel: 10, pasos: ESCALERA, contexto: null, bajar: false });
    expect(g.ok && g.data.bloque_n).toBe(2);
    if (!g.ok) return;
    for (const [k, e] of g.data.escritos.entries()) {
      const plan = await generarParaDiezNiveles(e.workout_id, { supabase: cliente(db), userId: COACH, modo: "escribir" });
      expect(plan.ok).toBe(true);
      if (!plan.ok) return;
      expect(vista.data[k]).toEqual(tabla(plan.data.niveles));
    }
  });
});
