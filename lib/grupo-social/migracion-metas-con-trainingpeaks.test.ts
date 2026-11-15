// @vitest-environment node
/**
 * La migración 20261108150000_metas_con_trainingpeaks.sql ejecutada DE VERDAD
 * sobre PGlite, encima de la del grupo social y la de las metas mensuales.
 * Fija que lo hecho (y por tanto referencia y récord) cuenta también las
 * actividades de TrainingPeaks, y que NO cuenta dos veces la misma sesión:
 * ni si está también en intervals.icu (regla de emparejarTp), ni si ese día ya
 * hay una sesión hecha del plan del mismo deporte. Strava sigue fuera.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { hoyEnMadrid } from "@/lib/grupo-social/semana";

const leer = (f: string) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", f), "utf8");
const MIGRACION_GRUPO = leer("20261101160000_grupo_social.sql");
const MIGRACION_METAS = leer("20261108130000_metas_mensuales_grupo.sql");
const MIGRACION = leer("20261108150000_metas_con_trainingpeaks.sql");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const COACH2 = u(2);
const G = u(31);
const G2 = u(32);
// Seis atletas del mismo grupo (el esquema es el de la migración de metas); aquí se usan cinco.
const AT = [1, 2, 3, 4, 5, 6].map((i) => ({ aid: u(20 + i), uid: u(10 + i) }));
const [A1, A2, A3, A4, A5] = AT as [(typeof AT)[number], (typeof AT)[number], (typeof AT)[number], (typeof AT)[number], (typeof AT)[number], (typeof AT)[number]];
const P1 = { aid: u(27), uid: u(17) };
const P2 = { aid: u(28), uid: u(18) };

/** Primer día del mes de hace `n` meses (0 = este). */
function mes(n: number): string {
  const [a, m] = hoyEnMadrid().split("-").map(Number);
  return new Date(Date.UTC(a!, m! - 1 - n, 1)).toISOString().slice(0, 10);
}
const dia = (n: number, d: number) => mes(n).slice(0, 8) + String(d).padStart(2, "0");

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth; create schema private; create schema storage;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table auth.users (id uuid primary key);

create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;

create table public.profiles (id uuid primary key, display_name text);
create table public.athletes (
  id uuid primary key, coach_id uuid not null, user_id uuid,
  first_name text not null, last_name text not null, birthdate date,
  is_active boolean not null default true, created_at timestamptz not null default now(),
  average_heartrate integer, body_weight_kg numeric
);
create table public.athlete_groups (id uuid primary key, coach_id uuid not null, name text not null);
create table public.athlete_group_members (
  athlete_id uuid primary key references public.athletes(id), group_id uuid not null references public.athlete_groups(id),
  added_at timestamptz not null default now()
);
create table public.periodizations (id uuid primary key default gen_random_uuid(), athlete_id uuid references public.athletes(id));
create table public.mesocycles (id uuid primary key default gen_random_uuid(), periodization_id uuid not null references public.periodizations(id));
create table public.microcycles (id uuid primary key default gen_random_uuid(), mesocycle_id uuid not null references public.mesocycles(id));
create table public.disciplines (id integer primary key, code text not null);
create table public.workout_blocks (id integer primary key, discipline_id integer, target_duration_seconds integer);
create table public.workouts (id integer primary key, block_id integer);
create table public.workout_sessions (id uuid primary key, name text, discipline_id integer, total_duration_estimate_s integer);
create table public.workout_assignments (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid not null references public.microcycles(id),
  scheduled_date date not null, scheduled_time time,
  workout_id integer, session_id uuid, custom_description text,
  status text not null default 'planned', generated_status text,
  planned_duration_s integer, planned_distance_m numeric,
  completed_at timestamptz, athlete_rpe integer, athlete_feeling text, athlete_feedback text
);
create table public.intervals_activities (
  id text primary key, athlete_id uuid not null, source text,
  start_date_local timestamptz not null, type text, name text,
  distance_m numeric, moving_time_s integer, average_heartrate integer, average_watts integer,
  matched_assignment_id uuid
);
create table public.trainingpeaks_activities (
  id text primary key, athlete_id uuid not null, sport_type text, workout_day date not null,
  start_date_local timestamptz, distance_m numeric, moving_time_s integer
);
create table public.athlete_injuries (
  id uuid primary key default gen_random_uuid(), athlete_id uuid not null, status text not null default 'activa',
  started_on date, resolved_on date, created_at timestamptz not null default now(), notes text
);
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(), athlete_id uuid not null, endpoint text not null unique,
  p256dh text not null, auth text not null
);

create function public.fn_athlete_is_self(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p and a.user_id = auth.uid()) $$;
create function public.fn_athlete_managed_by_coach(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p and a.coach_id = auth.uid()) $$;
create function public.fn_grupo_del_entrenador(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from athlete_groups g where g.id = p and g.coach_id = auth.uid()) $$;
create function public.fn_mis_grupos() returns setof uuid language sql stable security definer set search_path = public as $$
  select m.group_id from athlete_group_members m join athletes a on a.id = m.athlete_id where a.user_id = auth.uid() $$;

create function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$
begin
  if p_name <> 'grupo_cron' or p_secret is distinct from 's3creto-del-grupo' then
    raise exception 'unauthorized' using errcode = '28000';
  end if;
end $$;
create function private.disciplina_de_deporte(p text) returns text language sql immutable as $$
  select case p when 'Run' then 'carrera' when 'Ride' then 'ciclismo' when 'Swim' then 'natacion' else null end $$;

insert into public.disciplines values (1, 'natacion'), (2, 'ciclismo'), (3, 'carrera'), (4, 'gimnasio');
insert into auth.users values ('${COACH}'), ('${COACH2}'), ${[...AT, P1, P2].map((x) => `('${x.uid}')`).join(", ")};
insert into public.athlete_groups values ('${G}', '${COACH}', 'Grupo A'), ('${G2}', '${COACH2}', 'Grupo B');
insert into public.athletes (id, coach_id, user_id, first_name, last_name, birthdate) values
  ${AT.map((x, i) => `('${x.aid}', '${COACH}', '${x.uid}', 'Atleta${i + 1}', 'Apellido', '1990-01-01')`).join(",\n  ")},
  ('${P1.aid}', '${COACH2}', '${P1.uid}', 'Peque1', 'Uno', '1990-01-01'),
  ('${P2.aid}', '${COACH2}', '${P2.uid}', 'Peque2', 'Dos', '1990-01-01');
insert into public.athlete_group_members (athlete_id, group_id) values
  ${AT.map((x) => `('${x.aid}', '${G}')`).join(", ")}, ('${P1.aid}', '${G2}'), ('${P2.aid}', '${G2}');
`;

let db: PGlite;

async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}

let idAct = 0;
async function actividad(atleta: string, d: string, tipo: string, horas: number, km = 0, source = "GARMIN_CONNECT") {
  await q(
    `insert into public.intervals_activities (id, athlete_id, source, start_date_local, type, distance_m, moving_time_s)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [`a${++idAct}`, atleta, source, `${d} 10:00:00+00`, tipo, km * 1000, Math.round(horas * 3600)],
  );
}
let idTp = 0;
async function tp(atleta: string, d: string, tipo: string, horas: number, km = 0) {
  await q(
    `insert into public.trainingpeaks_activities (id, athlete_id, sport_type, workout_day, distance_m, moving_time_s)
     values ($1, $2, $3, $4, $5, $6)`,
    [`t${++idTp}`, atleta, tipo, d, km * 1000, Math.round(horas * 3600)],
  );
}
async function medida(atleta: string, m: string, clave: string): Promise<number | null> {
  const r = await q<{ valor: string }>(
    `select valor from private.grupo_mes_atleta(array[$1::uuid], $2::date, ($2::date + interval '1 month' - interval '1 day')::date)
      where clave = $3 and mes = $2::date`,
    [atleta, m, clave],
  );
  return r[0] ? Number(r[0].valor) : null;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(MIGRACION_GRUPO);
  await db.exec(MIGRACION_METAS);
  await db.exec(MIGRACION);
  // Y la de rendimiento (20261115100000): los mismos casos, con la lectura que ya no abre el mes.
  await db.exec(leer("20261115100000_metas_rendimiento.sql"));
}, 90_000);

describe("metas: lo hecho cuenta TrainingPeaks sin duplicar", () => {
  it("una natación solo de TrainingPeaks cuenta sus km y sus horas (antes salía 0 km)", async () => {
    await tp(A1.aid, dia(1, 3), "Swim", 1.7, 3.4);
    expect(await medida(A1.aid, mes(1), "natacion")).toBeCloseTo(3.4, 5);
    expect(await medida(A1.aid, mes(1), "total")).toBeCloseTo(1.7, 5);
  });

  it("la misma sesión en intervals.icu y en TrainingPeaks cuenta UNA vez (mismo día, familia y duración a 10 %)", async () => {
    await actividad(A2.aid, dia(1, 4), "Swim", 1, 2);
    await tp(A2.aid, dia(1, 4), "Swim", 1.05, 2.1);
    expect(await medida(A2.aid, mes(1), "natacion")).toBeCloseTo(2, 5);
    expect(await medida(A2.aid, mes(1), "total")).toBeCloseTo(1, 5);
  });

  it("dos sesiones distintas el mismo día (otra familia, o duración muy distinta) suman las dos", async () => {
    await actividad(A3.aid, dia(1, 5), "Ride", 2);
    await tp(A3.aid, dia(1, 5), "Run", 1, 10);
    await tp(A3.aid, dia(1, 5), "Ride", 4);
    expect(await medida(A3.aid, mes(1), "ciclismo")).toBeCloseTo(6, 5);
    expect(await medida(A3.aid, mes(1), "carrera")).toBeCloseTo(10, 5);
  });

  it("Strava no empareja ni cuenta: una fila de TrainingPeaks que solo casa con Strava SÍ se suma, y la de Strava no", async () => {
    await actividad(A4.aid, dia(1, 6), "Run", 1, 8, "STRAVA");
    await tp(A4.aid, dia(1, 6), "Run", 1, 8);
    expect(await medida(A4.aid, mes(1), "carrera")).toBeCloseTo(8, 5);
  });

  it("si ese día ya hay una sesión hecha del plan del mismo deporte, la de TrainingPeaks no se suma", async () => {
    const mc = (
      await q<{ id: string }>(
        `with p as (insert into public.periodizations (athlete_id) values ($1) returning id),
              m as (insert into public.mesocycles (periodization_id) select id from p returning id)
         insert into public.microcycles (mesocycle_id) select id from m returning id`,
        [A5.aid],
      )
    )[0]!.id;
    await q(
      `insert into public.workout_assignments (microcycle_id, scheduled_date, custom_description, planned_duration_s, planned_distance_m, status)
       values ($1, $2, 'Natación · series', 3600, 2500, 'completed')`,
      [mc, dia(1, 7)],
    );
    await tp(A5.aid, dia(1, 7), "Swim", 0.5, 1.5);
    expect(await medida(A5.aid, mes(1), "natacion")).toBeCloseTo(2.5, 5);
  });

  it("el récord y la referencia de los meses nuevos ya parten de TrainingPeaks", async () => {
    // A1: 3,4 km de natación hace 1 mes con TP; el mes en curso se abre con ese histórico en su referencia.
    const r = await q<{ referencia: string }>(
      `select referencia from private.grupo_metas_refs_calculo(array[$1::uuid], $2::date) where clave = 'natacion'`,
      [A1.aid, mes(0)],
    );
    expect(Number(r[0]!.referencia)).toBeCloseTo(3.4, 5);
  });
});
