// @vitest-environment node
/**
 * La migración 20261220210000_strength_set_logs.sql (las series HECHAS de la
 * fuerza guiada), ejecutada DE VERDAD sobre un Postgres en memoria (PGlite) con
 * lo mínimo de la cadena atleta → periodización → mesociclo → microciclo →
 * asignación, y las funciones SECURITY DEFINER de la RLS copiadas tal cual de
 * 20260809160000_rls_strength_items_security_definer_fix_57014.sql. Las pruebas
 * cambian de rol (`anon`, `authenticated`) para que manden la RLS y los GRANT.
 *
 * Comprueba: que el atleta apunta y corrige SUS series (upsert por línea y nº de
 * serie), que no puede escribir en la asignación de otro ni colgar una serie de
 * la línea de otra asignación, que su entrenador las lee y no las escribe, que
 * otro entrenador no ve nada, que sin sesión no se toca la tabla, que el super
 * admin lo ve todo, que una fila vacía se rechaza, que borrar la línea se lleva
 * sus series y que el revertir deja la base como estaba.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261220210000_strength_set_logs.sql"),
  "utf8",
);
const REVERTIR = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/REVERTIR_NO_APLICADA_strength_set_logs.sql"),
  "utf8",
);

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const OTRO_COACH = "00000000-0000-0000-0000-0000000000c2";
const USER_ATLETA = "00000000-0000-0000-0000-0000000000a1";
const USER_AJENO = "00000000-0000-0000-0000-0000000000a2";
const ADMIN = "00000000-0000-0000-0000-0000000000ad";
const ASIG = "30000000-0000-0000-0000-000000000001";
const ASIG_AJENA = "30000000-0000-0000-0000-000000000002";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public to anon, authenticated;

create table public.athletes (id uuid primary key, user_id uuid, coach_id uuid not null);
create table public.periodizations (id uuid primary key, athlete_id uuid not null references public.athletes(id));
create table public.mesocycles (id uuid primary key, periodization_id uuid not null references public.periodizations(id));
create table public.microcycles (id uuid primary key, mesocycle_id uuid not null references public.mesocycles(id));
create table public.workout_assignments (id uuid primary key, microcycle_id uuid not null references public.microcycles(id));
create table public.strength_exercises (id bigint primary key, name text not null);
create table public.strength_session_items (
  id bigint primary key,
  assignment_id uuid not null references public.workout_assignments(id) on delete cascade,
  exercise_id bigint not null references public.strength_exercises(id),
  ord smallint not null, sets smallint not null, reps smallint
);
create table public.super_admins (user_id uuid primary key);

create or replace function public.fn_assignment_owned_by_athlete(p_assignment_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from workout_assignments wa
      join microcycles mc on mc.id = wa.microcycle_id
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where wa.id = p_assignment_id and a.user_id = (select auth.uid())
  );
$$;
create or replace function public.fn_assignment_managed_by_coach(p_assignment_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from workout_assignments wa
      join microcycles mc on mc.id = wa.microcycle_id
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where wa.id = p_assignment_id and a.coach_id = (select auth.uid())
  );
$$;
create or replace function public.fn_es_super_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.super_admins s where s.user_id = (select auth.uid()));
$$;

-- Lo que Supabase concede por defecto en public: la RLS es la que tiene que parar.
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;

insert into public.super_admins values ('${ADMIN}');
insert into public.athletes values
  ('10000000-0000-0000-0000-000000000001', '${USER_ATLETA}', '${COACH}'),
  ('10000000-0000-0000-0000-000000000002', '${USER_AJENO}', '${OTRO_COACH}');
insert into public.periodizations values
  ('11000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002');
insert into public.mesocycles values
  ('12000000-0000-0000-0000-000000000001', '11000000-0000-0000-0000-000000000001'),
  ('12000000-0000-0000-0000-000000000002', '11000000-0000-0000-0000-000000000002');
insert into public.microcycles values
  ('13000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001'),
  ('13000000-0000-0000-0000-000000000002', '12000000-0000-0000-0000-000000000002');
insert into public.workout_assignments values
  ('${ASIG}', '13000000-0000-0000-0000-000000000001'),
  ('${ASIG_AJENA}', '13000000-0000-0000-0000-000000000002');
insert into public.strength_exercises values (1, 'Sentadilla'), (2, 'Peso muerto rumano');
insert into public.strength_session_items values
  (101, '${ASIG}', 1, 1, 4, 5),
  (102, '${ASIG}', 2, 2, 3, 8),
  (201, '${ASIG_AJENA}', 1, 1, 4, 5);
`;

function nuevaBase(): Promise<PGlite> {
  return pgliteCon([ESQUEMA, MIGRACION]);
}

async function como(db: PGlite, rol: "anon" | "authenticated", sub: string | null = null): Promise<void> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false); set role ${rol};`);
}

const APUNTAR = `
  insert into public.strength_set_logs (assignment_id, item_id, set_no, reps_done, load_kg)
  values ($1, $2, $3, $4, $5)
  on conflict (item_id, set_no) do update
    set reps_done = excluded.reps_done, load_kg = excluded.load_kg, done_at = now()
`;

async function series(db: PGlite): Promise<Array<{ item_id: number; set_no: number; reps_done: number | null; load_kg: string | null }>> {
  const r = await db.query<{ item_id: number; set_no: number; reps_done: number | null; load_kg: string | null }>(
    "select item_id::int, set_no::int, reps_done::int, load_kg::text from public.strength_set_logs order by item_id, set_no",
  );
  return r.rows;
}

describe("migración 20261220210000_strength_set_logs", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await nuevaBase();
  });

  it("el atleta apunta sus series y, al volver a marcar una, la corrige sin duplicarla", async () => {
    await como(db, "authenticated", USER_ATLETA);
    await db.query(APUNTAR, [ASIG, 101, 1, 5, 70]);
    await db.query(APUNTAR, [ASIG, 101, 2, 5, 70]);
    await db.query(APUNTAR, [ASIG, 101, 2, 4, 72.5]);
    expect(await series(db)).toEqual([
      { item_id: 101, set_no: 1, reps_done: 5, load_kg: "70.00" },
      { item_id: 101, set_no: 2, reps_done: 4, load_kg: "72.50" },
    ]);
  });

  it("no escribe en la asignación de otro atleta", async () => {
    await como(db, "authenticated", USER_ATLETA);
    await expect(db.query(APUNTAR, [ASIG_AJENA, 201, 1, 5, 70])).rejects.toThrow(/row-level security/);
  });

  it("no cuelga una serie de su asignación en la línea de otra", async () => {
    await como(db, "authenticated", USER_ATLETA);
    await expect(db.query(APUNTAR, [ASIG, 201, 1, 5, 70])).rejects.toThrow(/no es de la asignación/);
  });

  it("su entrenador las lee y no las escribe; otro entrenador no ve nada", async () => {
    await como(db, "authenticated", USER_ATLETA);
    await db.query(APUNTAR, [ASIG, 102, 1, 8, 60]);

    await como(db, "authenticated", COACH);
    expect(await series(db)).toEqual([{ item_id: 102, set_no: 1, reps_done: 8, load_kg: "60.00" }]);
    await expect(db.query(APUNTAR, [ASIG, 102, 2, 8, 60])).rejects.toThrow(/row-level security/);
    const borradas = await db.query("delete from public.strength_set_logs");
    expect(borradas.affectedRows).toBe(0);

    await como(db, "authenticated", OTRO_COACH);
    expect(await series(db)).toEqual([]);

    await como(db, "authenticated", USER_AJENO);
    expect(await series(db)).toEqual([]);
  });

  it("sin sesión no se toca la tabla", async () => {
    await como(db, "anon");
    await expect(db.query("select * from public.strength_set_logs")).rejects.toThrow(/permission denied/);
    await expect(db.query(APUNTAR, [ASIG, 101, 1, 5, 70])).rejects.toThrow(/permission denied/);
  });

  it("el super admin lo ve todo", async () => {
    await como(db, "authenticated", USER_ATLETA);
    await db.query(APUNTAR, [ASIG, 101, 1, 5, 70]);
    await como(db, "authenticated", USER_AJENO);
    await db.query(APUNTAR, [ASIG_AJENA, 201, 1, 3, 40]);
    await como(db, "authenticated", ADMIN);
    expect((await series(db)).map((s) => s.item_id)).toEqual([101, 201]);
  });

  it("una serie sin nada hecho no se guarda, ni una serie 0", async () => {
    await como(db, "authenticated", USER_ATLETA);
    await expect(db.query(APUNTAR, [ASIG, 101, 1, null, null])).rejects.toThrow(/strength_set_logs_algo_hecho/);
    await expect(db.query(APUNTAR, [ASIG, 101, 0, 5, 70])).rejects.toThrow(/check/);
  });

  it("una plancha se apunta en segundos, sin reps ni kg", async () => {
    await como(db, "authenticated", USER_ATLETA);
    await db.query(
      "insert into public.strength_set_logs (assignment_id, item_id, set_no, duration_s) values ($1, 102, 1, 30)",
      [ASIG],
    );
    const r = await db.query<{ duration_s: number }>("select duration_s from public.strength_set_logs");
    expect(r.rows).toEqual([{ duration_s: 30 }]);
  });

  it("borrar la línea se lleva sus series", async () => {
    await como(db, "authenticated", USER_ATLETA);
    await db.query(APUNTAR, [ASIG, 101, 1, 5, 70]);
    await db.exec("reset role; delete from public.strength_session_items where id = 101;");
    const r = await db.query<{ n: number }>("select count(*)::int as n from public.strength_set_logs");
    expect(r.rows[0]!.n).toBe(0);
  });

  it("el revertir deja la base sin la tabla ni su función", async () => {
    await db.exec("reset role");
    await db.exec(REVERTIR);
    const r = await db.query<{ t: string | null; f: string | null }>(
      "select to_regclass('public.strength_set_logs')::text as t, to_regproc('public.fn_strength_set_log_coherente')::text as f",
    );
    expect(r.rows[0]).toEqual({ t: null, f: null });
  });
});
