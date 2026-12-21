// @vitest-environment node
/**
 * La migración 20261223110000_reloj_invalidar_por_biblioteca_y_umbrales.sql
 * (NO aplicada) y su revertir, DE VERDAD sobre PGlite, encima de la
 * periodización rediseñada y de la cola del reloj (170000). Mismo esquema
 * mínimo que reloj-migracion.test.ts, con entrenos, bloques, sesiones de
 * piezas y umbrales.
 *
 * Comprueba: cambiar un entreno (directo, por el hueco del grupo o como pieza
 * de una sesión), un bloque o una pieza saca de la cola SOLO los eventos de las
 * asignaciones que lo usan, tramos de brick incluidos; cambiar los umbrales de
 * un atleta saca lo de sus planes; lo que no cambia nada no borra; y el
 * revertir deja la cola como la deja la 170000.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const sql = (n: string) => readFileSync(path.resolve(__dirname, `../../supabase/migrations/${n}`), "utf8");
const BASE = sql("20261220150000_periodizacion_rediseno.sql");
const MIGRACION = sql("20261220170000_reloj_envio_continuo.sql");
const REVERTIR = sql("REVERTIR_NO_APLICADA_reloj_envio_continuo.sql");

const ANA = "00000000-0000-0000-0000-0000000000a1";
const LUIS = "00000000-0000-0000-0000-0000000000b2";
const ATLETA = "10000000-0000-0000-0000-000000000001";
const ATLETA_DE_LUIS = "10000000-0000-0000-0000-000000000002";
const SIN_ICU = "10000000-0000-0000-0000-000000000003";
const PLAN = "30000000-0000-0000-0000-000000000001";
const PLAN_DE_LUIS = "30000000-0000-0000-0000-000000000002";
const PLAN_SIN_ICU = "30000000-0000-0000-0000-000000000003";
const MESO = "40000000-0000-0000-0000-000000000001";
const MESO_DE_LUIS = "40000000-0000-0000-0000-000000000002";
const MICRO = "50000000-0000-0000-0000-000000000001";
const MICRO_2 = "50000000-0000-0000-0000-000000000002";
const MICRO_DE_LUIS = "50000000-0000-0000-0000-000000000003";
const SESION = "60000000-0000-0000-0000-000000000001";
const SESION_DE_LUIS = "60000000-0000-0000-0000-000000000002";

const MIGRACION_NUEVA = sql("20261223110000_reloj_invalidar_por_biblioteca_y_umbrales.sql");
const REVERTIR_NUEVA = sql("REVERTIR_NO_APLICADA_reloj_invalidar_por_biblioteca_y_umbrales.sql");
const SESION_2 = "60000000-0000-0000-0000-000000000003";
const PIEZAS = "70000000-0000-0000-0000-000000000001";
const CALENTAR = "70000000-0000-0000-0000-000000000002";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create schema private;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table private.secretos_de_prueba (name text primary key, secreto text not null);
insert into private.secretos_de_prueba values ('reloj_cron', 'el-secreto');
create function private.assert_webhook_secret(p_name text, p_secret text) returns void
language plpgsql stable security definer as $$
begin
  if not exists (select 1 from private.secretos_de_prueba s where s.name = p_name and s.secreto = p_secret) then
    raise exception 'unauthorized' using errcode = '28000';
  end if;
end;
$$;
grant usage on schema public to anon, authenticated;
create table public.athletes (
  id uuid primary key,
  coach_id uuid not null references auth.users(id),
  intervals_icu_athlete_id text
);
create table public.athlete_groups (id uuid primary key, coach_id uuid not null references auth.users(id));
create table public.carreras (id uuid primary key);
create table public.periodizations (
  id uuid primary key,
  athlete_id uuid references public.athletes(id),
  group_id uuid references public.athlete_groups(id)
);
create table public.athlete_injuries (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id),
  updated_at timestamptz not null default now()
);
create table public.mesocycles (id uuid primary key, periodization_id uuid not null references public.periodizations(id) on delete cascade);
create table public.microcycles (id uuid primary key, mesocycle_id uuid not null references public.mesocycles(id) on delete cascade);
create table public.workout_sessions (id uuid primary key);
create table public.workout_blocks (
  id integer primary key,
  default_warmup_session_id uuid references public.workout_sessions(id),
  default_cooldown_session_id uuid references public.workout_sessions(id),
  notes text
);
create table public.workouts (id integer primary key, block_id integer references public.workout_blocks(id) on delete cascade, description text);
create table public.session_segments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.workout_sessions(id) on delete cascade,
  position smallint not null,
  workout_id integer references public.workouts(id) on delete set null,
  custom_description text
);
create table public.athlete_thresholds (
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  discipline_id smallint not null,
  threshold_pace_seconds int,
  primary key (athlete_id, discipline_id)
);
create table public.workout_assignments (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid not null references public.microcycles(id) on delete cascade,
  workout_id integer references public.workouts(id) on delete set null,
  session_id uuid references public.workout_sessions(id) on delete set null,
  override_warmup_session_id uuid references public.workout_sessions(id) on delete set null,
  override_cooldown_session_id uuid references public.workout_sessions(id) on delete set null,
  group_slot_id uuid,
  scheduled_date date not null,
  custom_description text,
  status text not null default 'planned',
  athlete_feedback text,
  athlete_rpe integer,
  completed_at timestamptz
);
create table public.group_plan_slots (id uuid primary key default gen_random_uuid(), periodization_id uuid not null references public.periodizations(id), workout_id integer references public.workouts(id));
create table public.group_plan_applications (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id),
  version integer not null
);
create function public.fn_athlete_managed_by_coach(p_athlete_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p_athlete_id and a.coach_id = (select auth.uid()));
$$;
create function public.fn_periodization_managed_by_coach(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from periodizations p
      left join athletes a on a.id = p.athlete_id
      left join athlete_groups g on g.id = p.group_id
    where p.id = p_id and (a.coach_id = (select auth.uid()) or g.coach_id = (select auth.uid()))
  );
$$;
grant select, insert, update, delete on all tables in schema public to authenticated;
insert into auth.users values ('${ANA}'), ('${LUIS}');
insert into public.athletes values ('${ATLETA}', '${ANA}', 'i123'), ('${ATLETA_DE_LUIS}', '${LUIS}', 'i456'), ('${SIN_ICU}', '${ANA}', null);
insert into public.periodizations (id, athlete_id) values ('${PLAN}', '${ATLETA}'), ('${PLAN_DE_LUIS}', '${ATLETA_DE_LUIS}'), ('${PLAN_SIN_ICU}', '${SIN_ICU}');
insert into public.mesocycles values ('${MESO}', '${PLAN}'), ('${MESO_DE_LUIS}', '${PLAN_DE_LUIS}');
insert into public.microcycles values ('${MICRO}', '${MESO}'), ('${MICRO_2}', '${MESO}'), ('${MICRO_DE_LUIS}', '${MESO_DE_LUIS}');
insert into public.workout_assignments (id, microcycle_id, scheduled_date, custom_description) values
  ('${SESION}', '${MICRO}', '2026-12-23', 'rodaje'),
  ('${SESION_DE_LUIS}', '${MICRO_DE_LUIS}', '2026-12-23', 'series');
`;

const DATOS = `
insert into public.workout_sessions values ('${PIEZAS}'), ('${CALENTAR}');
insert into public.workout_blocks values (10, '${CALENTAR}', null, null), (20, null, null, null);
insert into public.workouts values (1, 10, 'series'), (2, 20, 'rodaje'), (3, null, 'técnica');
insert into public.session_segments (session_id, position, workout_id) values ('${PIEZAS}', 1, 3);
update public.workout_assignments set workout_id = 1 where id = '${SESION}';
update public.workout_assignments set workout_id = 2 where id = '${SESION_DE_LUIS}';
insert into public.workout_assignments (id, microcycle_id, scheduled_date, session_id) values ('${SESION_2}', '${MICRO_2}', '2026-12-29', '${PIEZAS}');
insert into public.athlete_thresholds values ('${ATLETA}', 3, 270);
`;

let db: PGlite;

/** La cola llena después de los datos (los datos ya disparan B9). */
async function llenarLaCola(): Promise<void> {
  await db.exec(`
    delete from reloj_preparados;
    insert into reloj_preparados (periodization_id, external_id, fecha, evento) values
      ('${PLAN}', 'eo-${SESION}', '2026-12-23', '{}'),
      ('${PLAN}', 'eo-${SESION_2}-t1', '2026-12-29', '{}'),
      ('${PLAN}', 'eo-${SESION_2}-t2', '2026-12-29', '{}'),
      ('${PLAN_DE_LUIS}', 'eo-${SESION_DE_LUIS}', '2026-12-23', '{}');
  `);
}

async function cola(): Promise<string[]> {
  const r = await db.query<{ external_id: string }>("select external_id from reloj_preparados order by external_id");
  return r.rows.map((x) => x.external_id);
}

beforeEach(async () => {
  db = await pgliteCon([ESQUEMA, BASE, MIGRACION, DATOS, MIGRACION_NUEVA]);
  await llenarLaCola();
});

describe("migración 20261223110000_reloj_invalidar_por_biblioteca_y_umbrales", () => {
  it("cambiar el entreno de una asignación saca SOLO su evento", async () => {
    await db.exec("update workouts set description = 'series nuevas' where id = 1");
    expect(await cola()).toEqual([`eo-${SESION_DE_LUIS}`, `eo-${SESION_2}-t1`, `eo-${SESION_2}-t2`].sort());
  });

  it("un update que no cambia nada no borra", async () => {
    await db.exec("update workouts set description = description where id = 1");
    expect(await cola()).toHaveLength(4);
  });

  it("el entreno de una pieza de la sesión saca los tramos de esa sesión", async () => {
    await db.exec("update workouts set description = 'técnica 2' where id = 3");
    expect(await cola()).toEqual([`eo-${SESION}`, `eo-${SESION_DE_LUIS}`].sort());
  });

  it("cambiar una pieza (session_segments) saca lo de las asignaciones de esa sesión", async () => {
    await db.exec(`insert into session_segments (session_id, position, custom_description) values ('${PIEZAS}', 2, 'carrera')`);
    expect(await cola()).toEqual([`eo-${SESION}`, `eo-${SESION_DE_LUIS}`].sort());
  });

  it("cambiar el calentamiento por defecto del bloque (sus piezas) saca lo del entreno que lo usa", async () => {
    await db.exec(`insert into session_segments (session_id, position, custom_description) values ('${CALENTAR}', 1, '10’ suave')`);
    expect(await cola()).toEqual([`eo-${SESION_DE_LUIS}`, `eo-${SESION_2}-t1`, `eo-${SESION_2}-t2`].sort());
  });

  it("cambiar un bloque saca lo de su entreno", async () => {
    await db.exec(`update workout_blocks set default_cooldown_session_id = '${PIEZAS}' where id = 10`);
    expect(await cola()).toEqual([`eo-${SESION_DE_LUIS}`, `eo-${SESION_2}-t1`, `eo-${SESION_2}-t2`].sort());
  });

  it("el entreno usado por un hueco del grupo también cuenta", async () => {
    await db.exec(`
      insert into group_plan_slots (id, periodization_id, workout_id) values ('80000000-0000-0000-0000-000000000001', '${PLAN}', 2);
      update workout_assignments set workout_id = null, group_slot_id = '80000000-0000-0000-0000-000000000001' where id = '${SESION}';
    `);
    await llenarLaCola();
    await db.exec("update workouts set description = 'rodaje largo' where id = 2");
    expect(await cola()).toEqual([`eo-${SESION_2}-t1`, `eo-${SESION_2}-t2`].sort());
  });

  it("cambiar los umbrales de un atleta saca lo de SUS planes y no lo de otros", async () => {
    await db.exec(`update athlete_thresholds set threshold_pace_seconds = 265 where athlete_id = '${ATLETA}'`);
    expect(await cola()).toEqual([`eo-${SESION_DE_LUIS}`]);
  });

  it("umbrales nuevos o borrados también", async () => {
    await db.exec(`insert into athlete_thresholds values ('${ATLETA_DE_LUIS}', 3, 300)`);
    expect(await cola()).toEqual([`eo-${SESION}`, `eo-${SESION_2}-t1`, `eo-${SESION_2}-t2`].sort());
    await llenarLaCola();
    await db.exec(`delete from athlete_thresholds where athlete_id = '${ATLETA}'`);
    expect(await cola()).toEqual([`eo-${SESION_DE_LUIS}`]);
  });

  it("aplicarla dos veces no falla", async () => {
    await db.exec(MIGRACION_NUEVA);
    await db.exec("update workouts set description = 'x' where id = 1");
    expect(await cola()).not.toContain(`eo-${SESION}`);
  });

  it("el revertir quita los triggers y las funciones; B9 sigue", async () => {
    await db.exec(REVERTIR_NUEVA);
    await db.exec("update workouts set description = 'x' where id = 1");
    await db.exec(`update athlete_thresholds set threshold_pace_seconds = 200 where athlete_id = '${ATLETA}'`);
    expect(await cola()).toHaveLength(4);
    const f = await db.query("select 1 from pg_proc where proname like 'reloj_%' and proname <> all(array['reloj_invalidar_por_asignacion','reloj_cron_por_enviar','reloj_cron_enviados'])");
    expect(f.rows).toHaveLength(0);
    await db.exec(`update workout_assignments set custom_description = 'otro' where id = '${SESION}'`);
    expect(await cola()).not.toContain(`eo-${SESION}`);
  });
});
