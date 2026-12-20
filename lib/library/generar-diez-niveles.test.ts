// @vitest-environment node
/**
 * Las ESCRITURAS de la rejilla derivada contra un Postgres de verdad en memoria
 * (PGlite) con las restricciones reales del catálogo (`bd-catalogo-pglite.ts`)
 * y la migración del archivo de sustituidos aplicada tal cual:
 *  · «generar para los diez» escribe cada derivada en su sitio como
 *    `machine_generated`, liga a la familia sin tocar su canónico, deshace
 *    exacto, y un fallo a medias no deja nada;
 *  · un peldaño suyo nuevo en un nivel con diez sustituye a uno de MÁQUINA en
 *    su sitio (archivado), nunca a uno suyo ni a uno en uso;
 *  · rehacer los de máquina desde su peldaño de arriba: en su sitio, archivando,
 *    saltando los que están en uso; y sin la migración no escribe nada.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import type { PGlite } from "@electric-sql/pglite";

import { TIEMPOS_PGLITE, clienteDe } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { CELDAS_ORACULO, type CeldaFija } from "@/lib/library/derivar/oraculo-fixture";
import { COACH, catalogoEnMemoria, fotoDeLaCelda, sembrarCelda } from "./bd-catalogo-pglite";
import {
  ORIGEN_DE_LAS_DERIVADAS,
  deshacerDiezNiveles,
  deshacerDiezNivelesSchema,
  deshacerNivelEnDiez,
  deshacerNivelEnDiezSchema,
  escribirSemillaDelPlan,
  generarNivelParaDiezNiveles,
  generarParaDiezNiveles,
} from "./generar-diez-niveles";
import { deshacerRehacer, previsualizarRehacer, rehacerMaquina } from "./rehacer-maquina";
import { FALTA_MIGRACION_SUSTITUIDOS, deshacerSustituciones, sustituirEnSuSitio } from "./sustituir-peldano";

vi.setConfig(TIEMPOS_PGLITE);

type Cliente =Parameters<typeof generarParaDiezNiveles>[1]["supabase"];
const cliente = (db: PGlite) => clienteDe(db) as unknown as Cliente;

const celda = (disciplina: string, zona: string, objetivo: string): CeldaFija =>
  CELDAS_ORACULO.find((c) => c.disciplina === disciplina && c.zona === zona && c.objetivo === objetivo)!;
const idEn = (c: CeldaFija, n: number, vi: number) => c.niveles.find((x) => x.n === n)!.peldanos.find((p) => p.vi === vi)!.id;
const bloqueDe = (c: CeldaFija, n: number) => c.niveles.find((x) => x.n === n)!.block_id;

const HABILIDAD = celda("natacion", "Z6", "desarrollo_habilidad");
const MANTENIMIENTO = celda("natacion", "Z6", "mantenimiento");
const coordHabilidad = { discipline_code: "natacion" as const, zone_code: "Z6", objective_code: "desarrollo_habilidad" };
const coordMantenimiento = { discipline_code: "natacion" as const, zone_code: "Z6", objective_code: "mantenimiento" };

async function cuantas(db: PGlite, sql: string, p: unknown[] = []): Promise<number> {
  const r = await db.query<{ n: number }>(`select count(*)::int as n from (${sql}) x`, p);
  return r.rows[0]!.n;
}

/* ========================================================================== */
/* generar para los diez                                                        */
/* ========================================================================== */

describe("generarParaDiezNiveles — escribir (P8)", () => {
  let db: PGlite;
  let ids: { zona: number; objetivo: number };
  const semilla = idEn(HABILIDAD, 10, 1);

  beforeEach(async () => {
    db = await catalogoEnMemoria();
    // Su columna #1 escondida por debajo de N10: el caso real, un peldaño nuevo.
    ids = await sembrarCelda(db, HABILIDAD, { filtro: (n, p) => !(p.vi === 1 && n < 10) });
  }, 30_000);

  it("la vista previa no escribe nada", async () => {
    const c = clienteDe(db);
    const r = await generarParaDiezNiveles(semilla, { supabase: c as unknown as Cliente, userId: COACH, modo: "vista_previa" });
    expect(r.ok).toBe(true);
    expect(c.escrituras()).toBe(0);
  });

  it("escribe cada derivada EN SU SITIO, con notación, como machine_generated (no machine_composed)", async () => {
    const previa = await generarParaDiezNiveles(semilla, { supabase: cliente(db), userId: COACH, modo: "vista_previa" });
    expect(previa.ok).toBe(true);
    if (!previa.ok) return;
    const aEscribir = previa.data.niveles.filter((n) => n.accion === "escribir");
    expect(aEscribir.length).toBe(9);

    const r = await generarParaDiezNiveles(semilla, { supabase: cliente(db), userId: COACH, modo: "escribir" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(ORIGEN_DE_LAS_DERIVADAS).toBe("machine_generated");
    const filas = (await fotoDeLaCelda(db, ids.zona, ids.objetivo)).filter((f) => f.vi === 1);
    expect(filas.map((f) => f.nivel)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const n of aEscribir) {
      const f = filas.find((x) => x.nivel === n.nivel)!;
      expect(f.description, `N${n.nivel}`).toBe(n.texto);
      expect(f.source, `N${n.nivel}`).toBe("machine_generated");
    }
    // Cada derivada lleva su semilla (`parent_workout_id`): la progresión de
    // N1–N9 avanza por ella (`cuentaParaProgresar`).
    const padres = await db.query<{ parent_workout_id: number | null }>(
      `select w.parent_workout_id from public.workouts w join public.workout_blocks b on b.id = w.block_id
       join public.athlete_levels l on l.id = b.level_id
       where w.variation_index = 1 and b.zone_id = $1 and b.objective_id = $2 and l.n < 10`,
      [ids.zona, ids.objetivo],
    );
    expect(padres.rows.length).toBe(9);
    expect(padres.rows.every((x) => x.parent_workout_id === semilla)).toBe(true);
    // Lo suyo de las otras columnas, intacto.
    expect(await cuantas(db, `select 1 from public.workouts where source = 'coach_imported'`)).toBe(91);
  });

  it("con lo que él marca: solo esos niveles, solo por debajo, y su texto corregido como suyo (20-dic)", async () => {
    const previa = await generarParaDiezNiveles(semilla, { supabase: cliente(db), userId: COACH, modo: "vista_previa" });
    if (!previa.ok) throw new Error(previa.error);
    const n7 = previa.data.niveles.find((n) => n.nivel === 7)!;
    const corregido = `${n7.texto} `.replace(/^(\d+)/, (m) => String(Number(m) + 1)).trim();
    const r = await generarParaDiezNiveles(semilla, {
      supabase: cliente(db),
      userId: COACH,
      modo: "escribir",
      seleccion: { niveles: [9, 7, 10], textos: { 7: corregido } },
    });
    expect(r.ok).toBe(true);
    const filas = (await fotoDeLaCelda(db, ids.zona, ids.objetivo)).filter((f) => f.vi === 1);
    expect(filas.map((f) => f.nivel)).toEqual([7, 9, 10]);
    expect(filas.find((f) => f.nivel === 7)!.description).toBe(corregido);
    expect(filas.find((f) => f.nivel === 7)!.source).toBe("coach_authored");
    expect(filas.find((f) => f.nivel === 9)!.source).toBe("machine_generated");
    // Lo marcado que no se baja se DICE (Mj, 21-dic): N10 es el suyo.
    expect(r.ok && r.data.no_bajados).toEqual([{ nivel: 10, motivo: "es el nivel del que sale" }]);
  });

  it("un nivel marcado con candado no se baja y se dice por qué (Mj, 21-dic)", async () => {
    await db.query(`update public.workout_blocks set level_locked = true where id = $1`, [bloqueDe(HABILIDAD, 8)]);
    const previa = await generarParaDiezNiveles(semilla, { supabase: cliente(db), userId: COACH, modo: "vista_previa" });
    if (!previa.ok) throw new Error(previa.error);
    expect(previa.data.niveles.find((n) => n.nivel === 8)!.accion).toBe("bloqueado");
    const r = await generarParaDiezNiveles(semilla, {
      supabase: cliente(db),
      userId: COACH,
      modo: "escribir",
      seleccion: { niveles: [9, 8] },
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.no_bajados).toEqual([{ nivel: 8, motivo: "tiene candado" }]);
  });

  it("liga a la familia SOLO los niveles sin familia, sin tocar su canónico; y «Deshacer» lo deja todo como estaba", async () => {
    const antes = await fotoDeLaCelda(db, ids.zona, ids.objetivo);
    const fam = await db.query<{ id: string }>(
      `insert into public.workout_families (discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id)
       values (1, $1, $2, $3, $4) returning id`,
      [ids.zona, ids.objetivo, COACH, bloqueDe(HABILIDAD, 10)],
    );
    const familia = fam.rows[0]!.id;
    await db.query(`update public.workout_blocks set family_id = $1 where id = $2`, [familia, bloqueDe(HABILIDAD, 10)]);

    const r = await generarParaDiezNiveles(semilla, { supabase: cliente(db), userId: COACH, modo: "escribir" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.deshacer!.familia_ligada.sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => bloqueDe(HABILIDAD, n)).sort());
    expect(await cuantas(db, `select 1 from public.workout_blocks where family_id = $1`, [familia])).toBe(10);
    const canon = await db.query<{ c: number }>(`select canonical_block_id as c from public.workout_families where id = $1`, [familia]);
    expect(canon.rows[0]!.c).toBe(bloqueDe(HABILIDAD, 10));

    // El token viaja al cliente y vuelve: se valida.
    const token = deshacerDiezNivelesSchema.parse(JSON.parse(JSON.stringify(r.data.deshacer)));
    expect(deshacerDiezNivelesSchema.safeParse({ ...token, zona: "Z9" }).success).toBe(false);
    expect(deshacerDiezNivelesSchema.safeParse({ ...token, escritos: [{ workout_id: "x" }] }).success).toBe(false);
    const d = await deshacerDiezNiveles(cliente(db), token);
    expect(d).toEqual({ ok: true });
    expect(await fotoDeLaCelda(db, ids.zona, ids.objetivo)).toEqual(antes);
    expect(await cuantas(db, `select 1 from public.workout_blocks where family_id = $1`, [familia])).toBe(1);
  });

  it("un fallo a MEDIAS deshace lo ya escrito: no queda nada", async () => {
    const antes = await fotoDeLaCelda(db, ids.zona, ids.objetivo);
    await db.exec(`
      create function falla_en_n3() returns trigger language plpgsql as $$
      begin
        if new.block_id = ${bloqueDe(HABILIDAD, 3)} then raise exception 'disco lleno'; end if;
        return new;
      end $$;
      create trigger falla_en_n3 before insert on public.workouts for each row execute function falla_en_n3();
    `);
    const r = await generarParaDiezNiveles(semilla, { supabase: cliente(db), userId: COACH, modo: "escribir" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/^N3: /);
    expect(r.deshecho).toBe(true);
    expect(await fotoDeLaCelda(db, ids.zona, ids.objetivo)).toEqual(antes);
  });

  it("si lo derivado para un nivel ya es OTRO peldaño de ese nivel, no se duplica: ese nivel se salta y los demás se escriben", async () => {
    const previa = await generarParaDiezNiveles(semilla, { supabase: cliente(db), userId: COACH, modo: "vista_previa" });
    if (!previa.ok) throw new Error(previa.error);
    const texto5 = previa.data.niveles.find((n) => n.nivel === 5 && n.accion === "escribir")!.texto!;
    // Su N5 lleno (#2…#10): el #10 pasa a ser ese mismo texto.
    await db.query(`update public.workouts set description = $2 where block_id = $1 and variation_index = 10`, [
      bloqueDe(HABILIDAD, 5),
      texto5,
    ]);
    const otra = await generarParaDiezNiveles(semilla, { supabase: cliente(db), userId: COACH, modo: "vista_previa" });
    if (!otra.ok) throw new Error(otra.error);
    expect(otra.data.niveles.find((n) => n.nivel === 5)!.texto).toBe(texto5);
    const r = await generarParaDiezNiveles(semilla, { supabase: cliente(db), userId: COACH, modo: "escribir" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const filas = await fotoDeLaCelda(db, ids.zona, ids.objetivo);
    expect(filas.filter((f) => f.nivel === 5 && f.description === texto5)).toHaveLength(1);
    expect(filas.find((f) => f.nivel === 5 && f.vi === 1)).toBeUndefined();
    expect(r.data.deshacer!.escritos).toHaveLength(8);
  });

  it("lo de máquina de antes NO se pisa al generar (eso es rehacer, que archiva)", async () => {
    await db.query(
      `insert into public.workouts (block_id, variation_index, description, source) values ($1, 1, '4x50Z6 C/1’', 'machine_generated')`,
      [bloqueDe(HABILIDAD, 5)],
    );
    const r = await generarParaDiezNiveles(semilla, { supabase: cliente(db), userId: COACH, modo: "escribir" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.niveles.find((n) => n.nivel === 5)!.accion).toBe("ocupado_maquina");
    const n5 = (await fotoDeLaCelda(db, ids.zona, ids.objetivo)).find((f) => f.nivel === 5 && f.vi === 1)!;
    expect(n5.description).toBe("4x50Z6 C/1’");
  });
});

/* ========================================================================== */
/* «Bajar N… a todos los niveles»: el nivel entero (sustituye a propagateFamily)  */
/* ========================================================================== */

describe("generarNivelParaDiezNiveles — bajar un nivel entero", () => {
  let db: PGlite;
  let ids: { zona: number; objetivo: number };
  beforeEach(async () => {
    db = await catalogoEnMemoria();
    // Su columna #1 escondida por debajo de N10, y en N5 #1 uno `unknown` (los 22 de natación·Z4 son así).
    ids = await sembrarCelda(db, HABILIDAD, { filtro: (n, p) => !(p.vi === 1 && n < 10) });
    await db.query(
      `insert into public.workouts (block_id, variation_index, description, source) values ($1, 1, '4x50Z6 C/1’', 'unknown')`,
      [bloqueDe(HABILIDAD, 5)],
    );
  }, 30_000);

  it("vista previa sin escribir; escribe SU notación solo en los sitios vacíos (ni lo suyo ni el unknown); «Deshacer» exacto", async () => {
    const antes = await fotoDeLaCelda(db, ids.zona, ids.objetivo);
    const c = clienteDe(db);
    const previa = await generarNivelParaDiezNiveles(coordHabilidad, 10, { supabase: c as unknown as Cliente, userId: COACH, modo: "vista_previa" });
    expect(previa.ok).toBe(true);
    expect(c.escrituras()).toBe(0);
    if (!previa.ok) return;
    const uno = previa.data.peldanos.find((p) => p.variation_index === 1)!;
    expect(uno.niveles.find((n) => n.nivel === 5)!.accion).toBe("ocupado_maquina");
    // Los demás peldaños de N10 tienen su columna entera: nada que escribir.
    for (const p of previa.data.peldanos.filter((x) => x.variation_index !== 1)) {
      expect(p.niveles.filter((n) => n.accion === "escribir"), `#${p.variation_index}`).toEqual([]);
    }

    const r = await generarNivelParaDiezNiveles(coordHabilidad, 10, { supabase: cliente(db), userId: COACH, modo: "escribir" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const despues = await fotoDeLaCelda(db, ids.zona, ids.objetivo);
    const escritos = despues.filter((f) => !antes.some((a) => a.id === f.id));
    expect(escritos.length).toBe(8);
    for (const f of escritos) {
      expect(f.description.trim().length, `N${f.nivel}`).toBeGreaterThan(0);
      expect(f.source).toBe("machine_generated");
    }
    // El unknown de N5 y todo lo que ya había, intactos.
    for (const a of antes) expect(despues.find((f) => f.id === a.id)).toEqual(a);

    const token = deshacerNivelEnDiezSchema.parse(JSON.parse(JSON.stringify(r.data.deshacer)));
    expect(await deshacerNivelEnDiez(cliente(db), token)).toEqual({ ok: true });
    expect(await fotoDeLaCelda(db, ids.zona, ids.objetivo)).toEqual(antes);
  });
});

/* ========================================================================== */
/* el tope de 10: su peldaño nuevo en un nivel lleno                            */
/* ========================================================================== */

describe("escribirSemillaDelPlan — un peldaño suyo nuevo en un nivel con diez (su regla del tope)", () => {
  let db: PGlite;
  let ids: { zona: number; objetivo: number };
  beforeEach(async () => {
    db = await catalogoEnMemoria();
    ids = await sembrarCelda(db, MANTENIMIENTO);
  }, 30_000);

  const texto = "3x(3x100Z6 C/1’45)R=300Z1";

  it("sustituye al de MÁQUINA más alto que no está en uso, EN SU SITIO, y lo archiva; «Deshacer» lo devuelve", async () => {
    // N7 son diez de máquina; el #10 está en uso en una sesión puesta.
    await db.query(`insert into public.workout_assignments (workout_id) values ($1)`, [idEn(MANTENIMIENTO, 7, 10)]);
    const antes = await fotoDeLaCelda(db, ids.zona, ids.objetivo);
    const r = await escribirSemillaDelPlan(cliente(db), COACH, coordMantenimiento, 7, texto);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.sustitucion).toBeDefined();
    expect(r.data.workout_id).toBe(idEn(MANTENIMIENTO, 7, 9));
    const n7 = (await fotoDeLaCelda(db, ids.zona, ids.objetivo)).filter((f) => f.nivel === 7);
    expect(n7).toHaveLength(10);
    // El texto entra leído por `leerEntreno` (normaliza la comilla del minuto).
    expect(n7.find((f) => f.vi === 9)).toMatchObject({ id: idEn(MANTENIMIENTO, 7, 9), source: "coach_authored" });
    expect(n7.find((f) => f.vi === 9)!.description).toMatch(/^3x\(3x100Z6 C\/1.45\)R=300Z1$/);
    const archivo = await db.query<{ workout_id: number; description: string; source: string }>(
      `select workout_id, description, source from public.peldanos_sustituidos`,
    );
    expect(archivo.rows).toEqual([
      { workout_id: idEn(MANTENIMIENTO, 7, 9), description: antes.find((f) => f.nivel === 7 && f.vi === 9)!.description, source: "machine_generated" },
    ]);

    const d = await deshacerSustituciones(cliente(db), [r.sustitucion!], "Z6");
    expect(d).toEqual({ ok: true });
    expect(await fotoDeLaCelda(db, ids.zona, ids.objetivo)).toEqual(antes);
    expect(await cuantas(db, `select 1 from public.peldanos_sustituidos`)).toBe(0);
  });

  it("un hueco vivo del plan de un GRUPO también cuenta como «en uso» (no solo las asignaciones)", async () => {
    // N7 son diez de máquina: el #10 en una asignación y el #9 solo en un hueco de grupo.
    await db.query(`insert into public.workout_assignments (workout_id) values ($1)`, [idEn(MANTENIMIENTO, 7, 10)]);
    await db.query(`insert into public.group_plan_slots (workout_id) values ($1)`, [idEn(MANTENIMIENTO, 7, 9)]);
    // Y uno borrado no cuenta: el #8 estuvo en un hueco que ya no existe.
    await db.query(`insert into public.group_plan_slots (workout_id, borrado_en) values ($1, now())`, [idEn(MANTENIMIENTO, 7, 8)]);
    const r = await escribirSemillaDelPlan(cliente(db), COACH, coordMantenimiento, 7, texto);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.workout_id).toBe(idEn(MANTENIMIENTO, 7, 8));
  });

  it("si los diez son SUYOS no toca nada: «nivel lleno» con la lista para preguntarle", async () => {
    const r = await escribirSemillaDelPlan(cliente(db), COACH, coordMantenimiento, 10, texto);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.nivel_lleno).toMatchObject({ nivel: 10, candidatos_maquina: [] });
    expect(r.nivel_lleno!.suyos).toHaveLength(10);
    expect(r.nivel_lleno!.suyos.every((p) => p.en_uso === false)).toBe(true);
    expect(await cuantas(db, `select 1 from public.peldanos_sustituidos`)).toBe(0);
  });

  it("los SUYOS en uso salen marcados en la lista de «nivel lleno»", async () => {
    await db.query(`insert into public.workout_assignments (workout_id) values ($1)`, [idEn(MANTENIMIENTO, 10, 2)]);
    await db.query(`insert into public.group_plan_slots (workout_id) values ($1)`, [idEn(MANTENIMIENTO, 10, 5)]);
    const r = await escribirSemillaDelPlan(cliente(db), COACH, coordMantenimiento, 10, texto);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const enUso = r.nivel_lleno!.suyos.filter((p) => p.en_uso).map((p) => p.variation_index).sort();
    expect(enUso).toEqual([2, 5]);
  });

  it("nunca uno suyo aunque se lo pidan por id", async () => {
    const r = await escribirSemillaDelPlan(cliente(db), COACH, coordMantenimiento, 10, texto, "coach_authored", idEn(MANTENIMIENTO, 10, 3));
    expect(r.ok).toBe(false);
  });

  it("con hueco en el nivel, entra al final como siempre (sin sustituir)", async () => {
    const r = await escribirSemillaDelPlan(cliente(db), COACH, coordMantenimiento, 1, texto);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.sustitucion).toBeUndefined();
    expect(r.data.variation_index).toBe(4);
  });
});

/* ========================================================================== */
/* P7: rehacer los de máquina                                                    */
/* ========================================================================== */

describe("rehacer los de máquina desde su peldaño de arriba (P7)", () => {
  let db: PGlite;
  let ids: { zona: number; objetivo: number };
  const enUso = idEn(MANTENIMIENTO, 5, 2);

  beforeEach(async () => {
    db = await catalogoEnMemoria();
    ids = await sembrarCelda(db, MANTENIMIENTO);
    await db.query(`insert into public.workout_assignments (workout_id) values ($1), ($1)`, [enUso]);
  }, 30_000);

  it("la vista previa: los 58 de máquina tienen uno suyo encima (su N8); el que está en uso sale «en uso»", async () => {
    const r = await previsualizarRehacer(cliente(db), coordMantenimiento);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.rehacer).toHaveLength(58);
    expect(r.data.esperan).toHaveLength(0);
    expect(r.data.rehacer.find((p) => p.workout_id === enUso)!.estado).toBe("en_uso");
    expect(r.data.rehacer.every((p) => p.desde.nivel === 8)).toBe(true);
  });

  it("escribe EN SU SITIO (mismo id), archiva lo que había, salta el que está en uso; «Deshacer» lo devuelve todo", async () => {
    const antes = await fotoDeLaCelda(db, ids.zona, ids.objetivo);
    const r = await rehacerMaquina(cliente(db), COACH, coordMantenimiento);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const despues = await fotoDeLaCelda(db, ids.zona, ids.objetivo);
    expect(despues.map((f) => f.id)).toEqual(antes.map((f) => f.id)); // mismos ids: nada se borra ni se crea
    expect(r.data.saltados.find((s) => s.workout_id === enUso)?.estado).toBe("en_uso");
    expect(despues.find((f) => f.id === enUso)!.description).toBe(antes.find((f) => f.id === enUso)!.description);
    expect(r.data.hechas.length).toBeGreaterThan(30);
    expect(await cuantas(db, `select 1 from public.peldanos_sustituidos`)).toBe(r.data.hechas.length);
    for (const h of r.data.hechas) {
      const f = despues.find((x) => x.id === h.escrito.workout_id)!;
      expect(f.source).toBe("machine_generated");
      expect(f.nivel).toBeLessThan(8);
    }
    // Lo suyo (N8-N10), intacto.
    expect(despues.filter((f) => f.nivel >= 8)).toEqual(antes.filter((f) => f.nivel >= 8));

    const d = await deshacerRehacer(cliente(db), { zona: "Z6", hechas: r.data.hechas });
    expect(d).toEqual({ ok: true });
    expect(await fotoDeLaCelda(db, ids.zona, ids.objetivo)).toEqual(antes);
    expect(await cuantas(db, `select 1 from public.peldanos_sustituidos`)).toBe(0);
  });

  it("si entre la vista previa y la escritura pasa a estar EN USO, la puerta tampoco lo toca", async () => {
    const libre = idEn(MANTENIMIENTO, 6, 1);
    await db.query(`insert into public.workout_assignments (workout_id) values ($1)`, [libre]);
    const r = await sustituirEnSuSitio(cliente(db), COACH, coordMantenimiento, { workout_id: libre, nivel: 6, variation_index: 1 }, "2x100Z6", "machine_generated");
    expect(r).toMatchObject({ ok: false, motivo: "en_uso" });
    expect(await cuantas(db, `select 1 from public.peldanos_sustituidos`)).toBe(0);
  });

  it("y nunca uno suyo, aunque se lo pidan", async () => {
    const r = await sustituirEnSuSitio(cliente(db), COACH, coordMantenimiento, { workout_id: idEn(MANTENIMIENTO, 8, 1), nivel: 8, variation_index: 1 }, "2x100Z6", "machine_generated");
    expect(r).toMatchObject({ ok: false, motivo: "suyo" });
  });

  it("sin la migración del archivo NO escribe nada y lo dice", async () => {
    const sin = await catalogoEnMemoria(false);
    const s = await sembrarCelda(sin, MANTENIMIENTO);
    const antes = await fotoDeLaCelda(sin, s.zona, s.objetivo);
    const r = await rehacerMaquina(cliente(sin), COACH, coordMantenimiento);
    expect(r).toEqual({ ok: false, error: FALTA_MIGRACION_SUSTITUIDOS });
    expect(await fotoDeLaCelda(sin, s.zona, s.objetivo)).toEqual(antes);
    const lleno = await escribirSemillaDelPlan(cliente(sin), COACH, coordMantenimiento, 7, "3x(3x100Z6 C/1’45)R=300Z1");
    expect(lleno).toMatchObject({ ok: false, error: FALTA_MIGRACION_SUSTITUIDOS });
    expect(await fotoDeLaCelda(sin, s.zona, s.objetivo)).toEqual(antes);
  });
});
