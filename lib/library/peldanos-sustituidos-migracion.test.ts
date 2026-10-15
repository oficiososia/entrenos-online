// @vitest-environment node
/**
 * La migración 20261015170000_peldanos_sustituidos.sql, ejecutada DE VERDAD
 * sobre un Postgres en memoria (PGlite) con el esquema real del catálogo
 * (`bd-catalogo-pglite.ts`) y el `auth.uid()` de Supabase. Comprueba lo que
 * promete su RLS y que su ensayo hace lo que dice:
 *  · el entrenador dueño del nivel archiva, lee y deshace; otro entrenador no;
 *    en un nivel SIN dueño (catálogo compartido) cualquier entrenador; el atleta
 *    nunca; anon ni lee;
 *  · quien archiva firma con su usuario (no se puede archivar a nombre de otro);
 *  · lo archivado no se edita;
 *  · es idempotente;
 *  · el ensayo lleva el cuerpo de la migración LITERAL, termina en error con el
 *    resultado en el mensaje y no deja nada.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

// Cada test levanta un Postgres en memoria: con la suite entera en paralelo, 5 s no bastan.
vi.setConfig({ testTimeout: 60_000 });

import type { PGlite } from "@electric-sql/pglite";

import { CELDAS_ORACULO } from "@/lib/library/derivar/oraculo-fixture";
import {
  ATLETA,
  COACH,
  ENSAYO_SUSTITUIDOS,
  MIGRACION_SUSTITUIDOS,
  OTRO_COACH,
  catalogoEnMemoria,
  sembrarCelda,
} from "./bd-catalogo-pglite";

const MANTENIMIENTO = CELDAS_ORACULO.find((c) => c.disciplina === "natacion" && c.zona === "Z6" && c.objetivo === "mantenimiento")!;
const HABILIDAD = CELDAS_ORACULO.find((c) => c.disciplina === "natacion" && c.zona === "Z6" && c.objetivo === "desarrollo_habilidad")!;
const bloque = (n: number) => MANTENIMIENTO.niveles.find((x) => x.n === n)!.block_id;
const bloqueCompartido = (n: number) => HABILIDAD.niveles.find((x) => x.n === n)!.block_id;

type Resultado = { ok: boolean; error?: string; filas: number };

async function como(db: PGlite, usuario: string | "anon", sql: string): Promise<Resultado> {
  try {
    if (usuario === "anon") await db.exec("select set_config('request.jwt.claim.sub', '', false); set role anon;");
    else await db.exec(`select set_config('request.jwt.claim.sub', '${usuario}', false); set role authenticated;`);
    const r = await db.query(sql);
    return { ok: true, filas: r.rows.length || (r.affectedRows ?? 0) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), filas: 0 };
  } finally {
    await db.exec("reset role;");
  }
}

const archivar = (block: number, firma = "") =>
  `insert into public.peldanos_sustituidos (workout_id, block_id, variation_index, description, source${firma ? ", por_usuario" : ""})
   values (1, ${block}, 1, '4x50Z6', 'machine_generated'${firma ? `, '${firma}'` : ""}) returning id`;

describe("migración 20261015170000 · el archivo de peldaños sustituidos", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await catalogoEnMemoria();
    await sembrarCelda(db, MANTENIMIENTO, { dueno: COACH });
    await sembrarCelda(db, HABILIDAD, { dueno: null });
  }, 30_000);

  it("el dueño del nivel archiva, lee y deshace; otro entrenador, el atleta y anon no", async () => {
    expect(await como(db, COACH, archivar(bloque(7)))).toMatchObject({ ok: true, filas: 1 });
    expect((await como(db, COACH, `select * from public.peldanos_sustituidos`)).filas).toBe(1);
    expect((await como(db, OTRO_COACH, `select * from public.peldanos_sustituidos`)).filas).toBe(0);
    expect((await como(db, ATLETA, `select * from public.peldanos_sustituidos`)).filas).toBe(0);
    const anon = await como(db, "anon", `select * from public.peldanos_sustituidos`);
    expect(anon.ok).toBe(false);
    expect(anon.error).toMatch(/permission denied/);

    const intruso = await como(db, OTRO_COACH, archivar(bloque(7)));
    expect(intruso.ok).toBe(false);
    expect(intruso.error).toMatch(/row-level security/);
    expect((await como(db, OTRO_COACH, `delete from public.peldanos_sustituidos returning id`)).filas).toBe(0);
    expect((await como(db, COACH, `delete from public.peldanos_sustituidos returning id`)).filas).toBe(1);
  });

  it("en un nivel SIN dueño (catálogo compartido) archiva cualquier entrenador; el atleta no", async () => {
    expect((await como(db, OTRO_COACH, archivar(bloqueCompartido(3)))).ok).toBe(true);
    const atleta = await como(db, ATLETA, archivar(bloqueCompartido(3)));
    expect(atleta.ok).toBe(false);
    expect(atleta.error).toMatch(/row-level security/);
  });

  it("quien archiva firma con SU usuario: a nombre de otro, no", async () => {
    const r = await como(db, COACH, archivar(bloque(7), OTRO_COACH));
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/row-level security/);
    await como(db, COACH, archivar(bloque(7)));
    const firma = await db.query<{ p: string }>(`select por_usuario as p from public.peldanos_sustituidos`);
    expect(firma.rows[0]!.p).toBe(COACH);
  });

  it("lo archivado no se edita", async () => {
    await como(db, COACH, archivar(bloque(7)));
    const r = await como(db, COACH, `update public.peldanos_sustituidos set description = 'otro' returning id`);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/permission denied/);
  });

  it("es idempotente", async () => {
    await como(db, COACH, archivar(bloque(7)));
    await db.exec(MIGRACION_SUSTITUIDOS);
    const n = await db.query<{ n: number }>(`select count(*)::int as n from public.peldanos_sustituidos`);
    expect(n.rows[0]!.n).toBe(1);
  });
});

describe("el ensayo de la migración", () => {
  it("lleva el cuerpo de la migración LITERAL", () => {
    const cuerpo = MIGRACION_SUSTITUIDOS.slice(MIGRACION_SUSTITUIDOS.indexOf("create table if not exists public.peldanos_sustituidos")).trim();
    expect(ENSAYO_SUSTITUIDOS).toContain(cuerpo);
  });

  it("termina en error con el resultado en el mensaje, y no deja NADA", async () => {
    const db = await catalogoEnMemoria(false);
    await sembrarCelda(db, MANTENIMIENTO, { dueno: COACH });
    let mensaje = "";
    try {
      await db.exec(ENSAYO_SUSTITUIDOS);
    } catch (e) {
      mensaje = e instanceof Error ? e.message : String(e);
    }
    expect(mensaje).toBe(
      "ENSAYO (nada se ha guardado): tabla=peldanos_sustituidos politicas=3 archivada_como_coach=1 vista_como_coach=1 anon_puede_leer=false",
    );
    const t = await db.query<{ t: string | null }>(`select to_regclass('public.peldanos_sustituidos')::text as t`);
    expect(t.rows[0]!.t).toBeNull();
  }, 30_000);
});
