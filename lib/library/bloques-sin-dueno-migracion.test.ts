// @vitest-environment node
/**
 * La migración 20261016120000_bloques_sin_dueno_cabecera.sql, ejecutada DE
 * VERDAD sobre un Postgres en memoria (PGlite) con las políticas de
 * `workout_blocks` que tiene hoy producción (leídas de `pg_policies` el
 * 16-oct) y el `auth.uid()` de Supabase:
 *  · sin ella, el entrenador escribe 0 filas en la cabecera de un nivel sin
 *    dueño (lo que el código daba por bueno);
 *  · con ella, 1; el atleta sigue sin poder; el nivel de otro entrenador, igual;
 *  · el ensayo lleva el cuerpo LITERAL, termina en error con el resultado y no
 *    deja nada.
 */
import { readFileSync } from "node:fs";
import * as path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PGlite } from "@electric-sql/pglite";

import { CELDAS_ORACULO } from "@/lib/library/derivar/oraculo-fixture";
import { TIEMPOS_PGLITE } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { ATLETA, COACH, OTRO_COACH, catalogoEnMemoria, sembrarCelda } from "./bd-catalogo-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261016120000_bloques_sin_dueno_cabecera.sql"),
  "utf8",
);
const ENSAYO = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/ENSAYO_20261016120000_bloques_sin_dueno_cabecera.sql"),
  "utf8",
);

/** Las cuatro políticas de `workout_blocks` de producción (pg_policies, 16-oct). */
const POLITICAS_DE_HOY = `
alter table public.workout_blocks enable row level security;
create policy workout_blocks_read_authenticated on public.workout_blocks for select to authenticated using (true);
create policy workout_blocks_insert_coach on public.workout_blocks for insert to authenticated
  with check ((exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'coach')) and owner_user_id = auth.uid());
create policy workout_blocks_update_own on public.workout_blocks for update to authenticated
  using (owner_user_id = auth.uid() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'coach'))
  with check (owner_user_id = auth.uid());
create policy workout_blocks_delete_own on public.workout_blocks for delete to authenticated
  using (owner_user_id = auth.uid() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'coach'));
`;

const HABILIDAD = CELDAS_ORACULO.find((c) => c.disciplina === "natacion" && c.zona === "Z6" && c.objetivo === "desarrollo_habilidad")!;
const MANTENIMIENTO = CELDAS_ORACULO.find((c) => c.disciplina === "natacion" && c.zona === "Z6" && c.objetivo === "mantenimiento")!;
const sinDueno = HABILIDAD.niveles.find((x) => x.n === 10)!.block_id;
const delCoach = MANTENIMIENTO.niveles.find((x) => x.n === 10)!.block_id;

async function filasComo(db: PGlite, usuario: string, sql: string): Promise<number> {
  try {
    await db.exec(`select set_config('request.jwt.claim.sub', '${usuario}', false); set role authenticated;`);
    const r = await db.query(sql);
    return r.rows.length;
  } finally {
    await db.exec("reset role;");
  }
}

const tocarCabecera = (id: number) => `update public.workout_blocks set target_volume_meters = 1234 where id = ${id} returning id`;

describe("migración 20261016120000 · la cabecera de los niveles sin dueño", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await catalogoEnMemoria(false);
    await sembrarCelda(db, HABILIDAD, { dueno: null });
    await sembrarCelda(db, MANTENIMIENTO, { dueno: COACH });
    await db.exec(POLITICAS_DE_HOY);
  }, 30_000);

  it("sin ella, el entrenador cambia CERO filas de un nivel sin dueño; con ella, una", async () => {
    expect(await filasComo(db, COACH, tocarCabecera(sinDueno))).toBe(0);
    await db.exec(MIGRACION);
    expect(await filasComo(db, COACH, tocarCabecera(sinDueno))).toBe(1);
    const fila = await db.query<{ o: string | null }>(`select owner_user_id as o from public.workout_blocks where id = ${sinDueno}`);
    expect(fila.rows[0]!.o).toBeNull();
  });

  it("con ella, el atleta sigue sin poder, y el nivel de otro entrenador tampoco", async () => {
    await db.exec(MIGRACION);
    expect(await filasComo(db, ATLETA, tocarCabecera(sinDueno))).toBe(0);
    expect(await filasComo(db, OTRO_COACH, tocarCabecera(delCoach))).toBe(0);
    expect(await filasComo(db, COACH, tocarCabecera(delCoach))).toBe(1);
  });

  it("es idempotente", async () => {
    await db.exec(MIGRACION);
    await db.exec(MIGRACION);
    const n = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_policies where tablename = 'workout_blocks' and policyname = 'workout_blocks_update_sin_dueno'`,
    );
    expect(n.rows[0]!.n).toBe(1);
  });
});

describe("el ensayo de la migración", () => {
  it("lleva el cuerpo de la migración LITERAL", () => {
    const cuerpo = MIGRACION.slice(MIGRACION.lastIndexOf("drop policy if exists workout_blocks_update_sin_dueno")).trim();
    expect(ENSAYO).toContain(cuerpo);
  });

  it("termina en error con el resultado en el mensaje, y no deja NADA", async () => {
    const db = await catalogoEnMemoria(false);
    await sembrarCelda(db, HABILIDAD, { dueno: null });
    await db.exec(POLITICAS_DE_HOY);
    let mensaje = "";
    try {
      await db.exec(ENSAYO);
    } catch (e) {
      mensaje = e instanceof Error ? e.message : String(e);
    }
    expect(mensaje).toBe(
      "ENSAYO (nada se ha guardado): politica=1 sin_dueno_antes=0 sin_dueno_despues=1 reclamar=bloqueado",
    );
    const n = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_policies where tablename = 'workout_blocks' and policyname = 'workout_blocks_update_sin_dueno'`,
    );
    expect(n.rows[0]!.n).toBe(0);
  }, 30_000);
});
