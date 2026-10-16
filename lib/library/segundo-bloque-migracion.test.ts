// @vitest-environment node
/**
 * La migración 20261016180000_segundo_bloque_por_celda.sql, ejecutada DE VERDAD
 * sobre un Postgres en memoria (PGlite) con el UNIQUE de producción
 * (`workout_blocks_discipline_id_zone_id_objective_id_level_id_key`, leído de
 * `pg_constraint` el 16-oct):
 *  · sin ella, un segundo bloque en la coordenada de otro choca; con ella, entra
 *    con `bloque_n = 2`, y un repetido con el mismo número sigue chocando;
 *  · lo que había queda como bloque 1; es idempotente;
 *  · el código lo detecta (`hayMigracionDelSegundoBloque`) sin y con ella;
 *  · el ensayo lleva el cuerpo LITERAL, termina en error con el resultado y no
 *    deja nada.
 */
import { readFileSync } from "node:fs";
import * as path from "node:path";

import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 60_000 });

import type { PGlite } from "@electric-sql/pglite";

import { clienteDe } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { CELDAS_ORACULO } from "@/lib/library/derivar/oraculo-fixture";
import { catalogoEnMemoria, sembrarCelda } from "./bd-catalogo-pglite";
import { bloquesDeLaCelda, hayMigracionDelSegundoBloque } from "./segundo-bloque";

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261016180000_segundo_bloque_por_celda.sql"),
  "utf8",
);
const ENSAYO = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/ENSAYO_20261016180000_segundo_bloque_por_celda.sql"),
  "utf8",
);

const HABILIDAD = CELDAS_ORACULO.find((c) => c.disciplina === "natacion" && c.zona === "Z6" && c.objetivo === "desarrollo_habilidad")!;
const N10 = HABILIDAD.niveles.find((x) => x.n === 10)!.block_id;
type Cliente = Parameters<typeof hayMigracionDelSegundoBloque>[0];

async function segundo(db: PGlite, conBloqueN: boolean): Promise<string> {
  const cols = conBloqueN ? ", bloque_n" : "";
  const val = conBloqueN ? ", 2" : "";
  try {
    await db.query(
      `insert into public.workout_blocks (discipline_id, zone_id, objective_id, level_id${cols})
       select discipline_id, zone_id, objective_id, level_id${val} from public.workout_blocks where id = ${N10}`,
    );
    return "permitido";
  } catch {
    return "bloqueado";
  }
}

describe("migración 20261016180000 · el segundo bloque", () => {
  it("sin ella, un segundo bloque choca; con ella entra como bloque 2 y un repetido sigue chocando", async () => {
    const db = await catalogoEnMemoria(false);
    await sembrarCelda(db, HABILIDAD);
    expect(await segundo(db, false)).toBe("bloqueado");
    await db.exec(MIGRACION);
    expect(await segundo(db, true)).toBe("permitido");
    expect(await segundo(db, true)).toBe("bloqueado");
    const r = await db.query<{ n: number }>(`select count(*)::int as n from public.workout_blocks where bloque_n = 1`);
    expect(r.rows[0]!.n).toBe(HABILIDAD.niveles.length);
  });

  it("es idempotente", async () => {
    const db = await catalogoEnMemoria(false);
    await db.exec(MIGRACION);
    await db.exec(MIGRACION);
    const n = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_constraint where conname in ('workout_blocks_coordenada_bloque_key', 'workout_blocks_bloque_n_check')`,
    );
    expect(n.rows[0]!.n).toBe(2);
  });

  it("el código la detecta, sin y con ella", async () => {
    const db = await catalogoEnMemoria(false);
    await sembrarCelda(db, HABILIDAD);
    const c = clienteDe(db) as unknown as Cliente;
    expect(await hayMigracionDelSegundoBloque(c)).toEqual({ ok: true, data: false });
    const ids = { discipline_id: 1, zone_id: 16, objective_id: 1 };
    expect(await bloquesDeLaCelda(c, ids)).toEqual({ ok: true, data: null });
    await db.exec(MIGRACION);
    expect(await hayMigracionDelSegundoBloque(c)).toEqual({ ok: true, data: true });
    const b = await bloquesDeLaCelda(c, ids);
    expect(b.ok && b.data?.every((x) => x.bloque_n === 1)).toBe(true);
  });
});

describe("el ensayo de la migración", () => {
  it("lleva el cuerpo de la migración LITERAL", () => {
    const cuerpo = MIGRACION.slice(MIGRACION.indexOf("alter table public.workout_blocks\n  add column")).trim();
    expect(ENSAYO.replace(/\r\n/g, "\n")).toContain(cuerpo.replace(/\r\n/g, "\n"));
  });

  it("termina en error con el resultado en el mensaje, y no deja NADA", async () => {
    const db = await catalogoEnMemoria(false);
    await sembrarCelda(db, HABILIDAD);
    let mensaje = "";
    try {
      await db.exec(ENSAYO);
    } catch (e) {
      mensaje = e instanceof Error ? e.message : String(e);
    }
    expect(mensaje).toBe(
      "ENSAYO (nada se ha guardado): columna=1 unico_viejo=0 unico_nuevo=1 sin_bloque_n=1 segundo_bloque=permitido repetido=bloqueado",
    );
    const n = await db.query<{ n: number }>(
      `select count(*)::int as n from information_schema.columns where table_name = 'workout_blocks' and column_name = 'bloque_n'`,
    );
    expect(n.rows[0]!.n).toBe(0);
    const viejo = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_constraint where conname = 'workout_blocks_discipline_id_zone_id_objective_id_level_id_key'`,
    );
    expect(viejo.rows[0]!.n).toBe(1);
  }, 30_000);
});
