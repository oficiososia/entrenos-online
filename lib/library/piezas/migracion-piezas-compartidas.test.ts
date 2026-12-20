// @vitest-environment node
/**
 * La migración 20261220130000_piezas_compartidas.sql (NO aplicada), ejecutada
 * DE VERDAD sobre PGlite, encima de lo mínimo que toca de `workouts` y
 * `workout_sessions` (con su lista de tipos de pieza de hoy) y un `auth` de
 * Supabase. Comprueba: la firma es única por dueño y tipo (no entre dueños, ni
 * con las compartidas sin dueño), el tipo `suave`, los enlaces de suaves solo
 * del suyo, que caen con su peldaño, y que el revertir lo deja como estaba.
 * Y la de encima, 20261221100000_piezas_firma_por_disciplina.sql (NO aplicada):
 * con ella la misma firma en bici y en carrera ya no choca; su revertir vuelve
 * al índice sin deporte aunque haya repetidas.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const sql = (n: string) => readFileSync(path.resolve(__dirname, `../../../supabase/migrations/${n}`), "utf8");
const MIGRACION = sql("20261220130000_piezas_compartidas.sql");
const REVERTIR = sql("REVERTIR_NO_APLICADA_piezas_compartidas.sql");
const POR_DISCIPLINA = sql("20261221100000_piezas_firma_por_disciplina.sql");
const REVERTIR_POR_DISCIPLINA = sql("REVERTIR_NO_APLICADA_piezas_firma_por_disciplina.sql");
const BICI = 2;
const CARRERA = 3;

const ANA = "00000000-0000-0000-0000-0000000000a1";
const LUIS = "00000000-0000-0000-0000-0000000000b2";

const ANTES = `
create role anon; create role authenticated; create role service_role;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public to anon, authenticated;
insert into auth.users values ('${ANA}'), ('${LUIS}');

create table public.workouts (id bigint primary key, description text);
create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_user_id uuid references auth.users(id),
  piece_kind text,
  discipline_id integer,
  created_at timestamptz not null default now()
);
alter table public.workout_sessions add constraint workout_sessions_piece_kind_check
  check (piece_kind = any (array['warmup','preparation','activation','main_block','cooldown','transition','full_session']));
grant select, insert, update, delete on public.workouts, public.workout_sessions to authenticated;
insert into public.workouts values (1, '3x100Z6 R=200Z1 + 6x50Z6'), (2, '8x100Z6');
`;

let db: PGlite;

async function como(sub: string | null): Promise<void> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false); set role authenticated;`);
}

async function pieza(owner: string | null, kind: string, firma: string | null, disciplina: number = BICI): Promise<string> {
  await db.exec("reset role");
  const r = await db.query<{ id: string }>(
    `insert into public.workout_sessions (name, owner_user_id, piece_kind, firma, discipline_id) values ('p', $1, $2, $3, $4) returning id`,
    [owner, kind, firma, disciplina],
  );
  return r.rows[0]!.id;
}

beforeEach(async () => {
  db = await pgliteCon([ANTES, MIGRACION]);
}, 30_000);

describe("migración 20261220130000_piezas_compartidas", () => {
  it("la firma es única por dueño y tipo; no entre dueños ni con las compartidas", async () => {
    await pieza(ANA, "cooldown", "200Z1");
    await expect(pieza(ANA, "cooldown", "200Z1")).rejects.toThrow(/workout_sessions_firma_por_dueno/);
    await pieza(ANA, "warmup", "200Z1");
    await pieza(LUIS, "cooldown", "200Z1");
    await pieza(null, "cooldown", "200Z1");
    await pieza(null, "cooldown", "200Z1");
    await pieza(ANA, "cooldown", null);
    await pieza(ANA, "cooldown", null);
  });

  it("el suave entre bloques es un tipo de pieza; uno inventado no", async () => {
    await pieza(ANA, "suave", "200Z1");
    await expect(pieza(ANA, "otro", null)).rejects.toThrow(/piece_kind_check/);
  });

  it("cada uno enlaza y ve SOLO sus suaves; caen con su peldaño", async () => {
    const s = await pieza(ANA, "suave", "200Z1");
    await como(ANA);
    await db.query(`insert into public.peldano_suaves (workout_id, posicion, session_id) values (1, 1, $1)`, [s]);
    await expect(
      db.query(`insert into public.peldano_suaves (workout_id, posicion, session_id, owner_user_id) values (1, 2, $1, '${LUIS}')`, [s]),
    ).rejects.toThrow(/row-level security/);
    await como(LUIS);
    expect((await db.query(`select * from public.peldano_suaves`)).rows).toHaveLength(0);
    await db.exec("reset role; delete from public.workouts where id = 1");
    expect((await db.query(`select * from public.peldano_suaves`)).rows).toHaveLength(0);
  });

  it("el revertir lo deja como estaba", async () => {
    await pieza(ANA, "suave", "200Z1");
    await pieza(ANA, "cooldown", "200Z1");
    await db.exec(`reset role; ${REVERTIR}`);
    const col = await db.query(
      `select 1 from information_schema.columns where table_name = 'workout_sessions' and column_name = 'firma'`,
    );
    expect(col.rows).toHaveLength(0);
    const tabla = await db.query(`select 1 from information_schema.tables where table_name = 'peldano_suaves'`);
    expect(tabla.rows).toHaveLength(0);
    const quedan = await db.query<{ piece_kind: string }>(`select piece_kind from public.workout_sessions`);
    expect(quedan.rows.map((r) => r.piece_kind)).toEqual(["cooldown"]);
    await expect(db.query(`insert into public.workout_sessions (name, piece_kind) values ('x', 'suave')`)).rejects.toThrow(
      /piece_kind_check/,
    );
  });
});

describe("migración 20261221100000_piezas_firma_por_disciplina", () => {
  it("sin ella, la misma firma en bici y en carrera choca (el fallo de antes)", async () => {
    await pieza(ANA, "warmup", "600Z1", BICI);
    await expect(pieza(ANA, "warmup", "600Z1", CARRERA)).rejects.toThrow(/workout_sessions_firma_por_dueno/);
  });

  it("con ella, cada deporte tiene la suya; dentro del mismo deporte sigue siendo única", async () => {
    await db.exec(`reset role; ${POR_DISCIPLINA}`);
    await pieza(ANA, "warmup", "600Z1", BICI);
    await pieza(ANA, "warmup", "600Z1", CARRERA);
    await expect(pieza(ANA, "warmup", "600Z1", CARRERA)).rejects.toThrow(/workout_sessions_firma_por_dueno/);
    await pieza(LUIS, "warmup", "600Z1", CARRERA);
    await pieza(null, "warmup", "600Z1", CARRERA);
    await pieza(null, "warmup", "600Z1", CARRERA);
  });

  it("el revertir vuelve al índice sin deporte: a la repetida más nueva se le quita la firma", async () => {
    await db.exec(`reset role; ${POR_DISCIPLINA}`);
    const bici = await pieza(ANA, "warmup", "600Z1", BICI);
    await db.exec(`select pg_sleep(0.01)`);
    const carrera = await pieza(ANA, "warmup", "600Z1", CARRERA);
    await db.exec(`reset role; ${REVERTIR_POR_DISCIPLINA}`);
    const filas = await db.query<{ id: string; firma: string | null }>(`select id::text, firma from public.workout_sessions`);
    expect(Object.fromEntries(filas.rows.map((f) => [f.id, f.firma]))).toEqual({ [bici]: "600Z1", [carrera]: null });
    await expect(pieza(ANA, "warmup", "600Z1", CARRERA)).rejects.toThrow(/workout_sessions_firma_por_dueno/);
  });
});
