// @vitest-environment node
/**
 * La migración 20261025100000_detalle_desde_fit.sql, ejecutada DE VERDAD sobre
 * un Postgres en memoria (PGlite) detrás de la de `trainingpeaks_activities`
 * (20261014140000), con el esquema mínimo que tocan (como en
 * `lib/importacion-tp/migracion-mmp.test.ts`).
 *
 * Comprueba: el entrenador guarda y lee el detalle de las sesiones de SUS
 * atletas con un sello SUYO; el atleta solo lo lee; sin UPDATE; cascadas; el
 * clima lo guardan una vez el entrenador o el atleta y nadie más lo ve; la
 * forma y el id; idempotente.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

const migracion = (nombre: string) =>
  readFileSync(path.resolve(__dirname, `../../supabase/migrations/${nombre}`), "utf8");
const ACTIVIDADES = migracion("20261014140000_actividades_trainingpeaks.sql");
const DETALLE = migracion("20261025100000_detalle_desde_fit.sql");

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const OTRO = "00000000-0000-0000-0000-0000000000c2";
const USER_ANA = "00000000-0000-0000-0000-0000000000a1";
const ANA = "10000000-0000-0000-0000-000000000001";
const LUIS = "10000000-0000-0000-0000-000000000002";
const IMP_CSV = "20000000-0000-0000-0000-000000000001";
const IMP_FIT = "20000000-0000-0000-0000-000000000003";
const IMP_AJENA = "20000000-0000-0000-0000-000000000002";
const SESION_ANA = "tp-30000000-0000-4000-8000-000000000001";
const SESION_LUIS = "tp-30000000-0000-4000-8000-000000000002";

const ESQUEMA = `
create role anon; create role authenticated;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table public.athletes (
  id uuid primary key,
  coach_id uuid not null references auth.users(id),
  user_id uuid references auth.users(id)
);
alter table public.athletes enable row level security;
create policy athletes_coach on public.athletes for all to authenticated
  using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));

create or replace function public.fn_athlete_managed_by_coach(p_athlete_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from athletes a where a.id = p_athlete_id and a.coach_id = (select auth.uid()));
$function$;
create or replace function public.fn_athlete_is_self(p_athlete_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from athletes a where a.id = p_athlete_id and a.user_id = (select auth.uid()));
$function$;

create table public.tp_importaciones (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references auth.users(id) on delete cascade
);
alter table public.tp_importaciones enable row level security;
create policy tp_importaciones_owner on public.tp_importaciones for all to authenticated
  using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));

grant usage on schema public, auth to authenticated, anon;
grant select, insert, update, delete on public.athletes, public.tp_importaciones to authenticated;
grant execute on function auth.uid() to authenticated, anon;
grant execute on function public.fn_athlete_managed_by_coach(uuid), public.fn_athlete_is_self(uuid) to authenticated;

insert into auth.users values ('${COACH}'), ('${OTRO}'), ('${USER_ANA}');
insert into public.athletes values ('${ANA}', '${COACH}', '${USER_ANA}'), ('${LUIS}', '${OTRO}', null);
insert into public.tp_importaciones (id, coach_id) values
  ('${IMP_CSV}', '${COACH}'), ('${IMP_FIT}', '${COACH}'), ('${IMP_AJENA}', '${OTRO}');
`;

/** Las dos sesiones (una de Ana, del entrenador; otra de Luis, del otro), como superusuario. */
const SESIONES = `
insert into public.trainingpeaks_activities (id, athlete_id, importacion_id, huella, workout_day, sport_type, moving_time_s)
values ('${SESION_ANA}', '${ANA}', '${IMP_CSV}', 'h-ana', '2026-05-10', 'Ride', 3600),
       ('${SESION_LUIS}', '${LUIS}', '${IMP_AJENA}', 'h-luis', '2026-05-10', 'Ride', 3600);
`;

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

const DET = '{"v": 1, "salida": {"instante": null, "lat": 40.4, "lng": -3.7}, "traza": "_p~iF~ps|U", "altitud": null}';
const guardar = (sesion: string, importacion: string, detalle = DET) =>
  `insert into public.trainingpeaks_detalle (actividad_id, importacion_id, detalle) values ('${sesion}', '${importacion}', '${detalle}') returning actividad_id`;
const CLIMA = '{"v": 1, "hora": "2026-05-10T08:00", "temperaturaC": 18}';
const clima = (id: string, atleta: string) =>
  `insert into public.actividad_clima (actividad_id, athlete_id, clima) values ('${id}', '${atleta}', '${CLIMA}') on conflict (actividad_id) do nothing returning actividad_id`;

describe("migración 20261025100000 · el detalle del .FIT y el clima", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = new PGlite();
    await db.exec(ESQUEMA);
    await db.exec(ACTIVIDADES);
    await db.exec(DETALLE);
    await db.exec(SESIONES);
  }, 30_000);

  it("es idempotente", async () => {
    expect(await como(db, COACH, guardar(SESION_ANA, IMP_FIT))).toMatchObject({ ok: true, filas: 1 });
    await db.exec(DETALLE);
    const r = await db.query<{ n: number }>("select count(*)::int as n from public.trainingpeaks_detalle");
    expect(r.rows[0].n).toBe(1);
  });

  it("detalle: el entrenador, lo de sus atletas con su sello; el otro y anon, nada; el atleta, leer", async () => {
    expect((await como(db, COACH, guardar(SESION_ANA, IMP_FIT))).ok).toBe(true);
    expect((await como(db, COACH, guardar(SESION_ANA, IMP_AJENA))).ok).toBe(false);
    expect((await como(db, OTRO, guardar(SESION_ANA, IMP_AJENA))).error).toMatch(/row-level security/);
    expect(await como(db, OTRO, "select 1 from public.trainingpeaks_detalle")).toMatchObject({ ok: true, filas: 0 });
    expect((await como(db, "anon", "select 1 from public.trainingpeaks_detalle")).ok).toBe(false);
    expect(await como(db, USER_ANA, "select detalle from public.trainingpeaks_detalle")).toMatchObject({ ok: true, filas: 1 });
    expect((await como(db, USER_ANA, guardar(SESION_ANA, IMP_FIT))).ok).toBe(false);
    expect((await como(db, COACH, "update public.trainingpeaks_detalle set detalle = '{\"v\": 2}'")).error).toMatch(/permission denied/);
  });

  it("detalle: la forma, y se va con la sesión o con su importación", async () => {
    for (const malo of ["[]", "{}", '"x"']) expect((await como(db, COACH, guardar(SESION_ANA, IMP_FIT, malo))).ok).toBe(false);
    expect((await como(db, COACH, guardar(SESION_ANA, IMP_FIT))).ok).toBe(true);
    await db.exec(`delete from public.tp_importaciones where id = '${IMP_FIT}'`);
    expect((await db.query("select 1 from public.trainingpeaks_detalle")).rows).toHaveLength(0);
    expect((await como(db, COACH, guardar(SESION_ANA, IMP_CSV))).ok).toBe(true);
    await db.exec(`delete from public.trainingpeaks_activities where id = '${SESION_ANA}'`);
    expect((await db.query("select 1 from public.trainingpeaks_detalle")).rows).toHaveLength(0);
  });

  it("clima: lo guarda una vez el entrenador o el atleta; nadie más lo ve; sin UPDATE", async () => {
    expect(await como(db, USER_ANA, clima("i123", ANA))).toMatchObject({ ok: true, filas: 1 });
    expect(await como(db, COACH, clima("i123", ANA))).toMatchObject({ ok: true, filas: 0 });
    expect(await como(db, COACH, clima(SESION_ANA, ANA))).toMatchObject({ ok: true, filas: 1 });
    expect((await como(db, OTRO, clima("i124", ANA))).error).toMatch(/row-level security/);
    expect(await como(db, OTRO, "select 1 from public.actividad_clima")).toMatchObject({ ok: true, filas: 0 });
    expect(await como(db, USER_ANA, "select 1 from public.actividad_clima")).toMatchObject({ ok: true, filas: 2 });
    expect((await como(db, USER_ANA, "update public.actividad_clima set clima = '{\"v\": 1}'")).error).toMatch(/permission denied/);
    expect((await como(db, "anon", "select 1 from public.actividad_clima")).ok).toBe(false);
  });

  it("clima: un id que no es de actividad no entra", async () => {
    expect((await como(db, COACH, clima("strava-9", ANA))).ok).toBe(false);
  });
});
