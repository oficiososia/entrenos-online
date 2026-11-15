// @vitest-environment node
/**
 * La migración de la ESCALERA de insignias (20261115120000, `DIFICULTAD.md`)
 * ejecutada DE VERDAD sobre PGlite, encima de la cadena viva del grupo social
 * (grupo social, desnivel, logros, metas, estadísticas con TrainingPeaks y la
 * fase 2 de las metas, que es la que dejó el CHECK de 33 claves):
 *   · el CHECK nuevo tiene EXACTAMENTE las claves del catálogo (racha_16 y racha_52);
 *   · las insignias ya ganadas (racha_12, semana suelta, nado 1 km…) siguen ahí;
 *   · el cron puede otorgar racha_16 / racha_52 y los periodos nuevos; una clave inventada no entra;
 *   · pegarla dos veces no rompe nada.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { CLAVES_INSIGNIA } from "@/lib/grupo-social/insignias";

const leer = (f: string) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", f), "utf8");
const CADENA = [
  "20261101160000_grupo_social.sql",
  "20261108120000_insignias_desnivel_y_hitos.sql",
  "20261108125000_insignias_logros.sql",
  "20261108130000_metas_mensuales_grupo.sql",
  "20261108142000_grupo_estadisticas_con_trainingpeaks.sql",
  "20261108150000_metas_con_trainingpeaks.sql",
  "20261109110000_metas_insignias_avisos_historial.sql",
];
const ESCALERA = leer("20261115120000_insignias_dificultad.sql");
const SECRETO = "s3creto-del-grupo";
const COACH = "00000000-0000-0000-0000-000000000001";
const AID = "00000000-0000-0000-0000-000000000011";
const UID = "00000000-0000-0000-0000-000000000021";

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
create table public.training_phases (id smallint primary key, code text not null unique);
insert into public.training_phases values (1, 'base'), (4, 'descarga');
create table public.mesocycles (
  id uuid primary key default gen_random_uuid(), periodization_id uuid not null references public.periodizations(id),
  phase_id smallint references public.training_phases(id), start_date date, end_date date
);
create table public.microcycles (
  id uuid primary key default gen_random_uuid(), mesocycle_id uuid not null references public.mesocycles(id),
  week_start date, microcycle_type text
);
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
  matched_assignment_id uuid, total_elevation_gain numeric, trainer boolean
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

insert into auth.users values ('${COACH}'), ('${UID}');
insert into public.athletes (id, coach_id, user_id, first_name, last_name, birthdate) values ('${AID}', '${COACH}', '${UID}', 'Atleta', 'Uno', '1990-01-01');
`;

let db: PGlite;
const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> => (await db.query<T>(sql, params)).rows;
const otorgar = (xs: { clave: string; periodo: string }[]) =>
  q<{ clave: string; periodo: string }>(`select clave, periodo from public.grupo_otorgar_insignias($1, $2::jsonb)`, [
    SECRETO,
    JSON.stringify(xs.map((x) => ({ athlete_id: AID, ...x, detalle: {} }))),
  ]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  for (const f of CADENA) await db.exec(leer(f));
  // Lo ganado ANTES de la escalera, con los umbrales de antes.
  await otorgar([
    { clave: "racha_12", periodo: "2026-W30" },
    { clave: "semana_cumplida", periodo: "2026-W45" },
    { clave: "primera_distancia", periodo: "natacion-1000" },
    { clave: "gran_fondo", periodo: "ciclismo" },
    { clave: "racha_dias", periodo: "14-2026-10-26" },
  ]);
  await db.exec(ESCALERA);
}, 180_000);

describe("20261115120000 · la escalera de insignias", () => {
  it("el CHECK de la base tiene EXACTAMENTE las claves del catálogo", async () => {
    const def = (await q<{ d: string }>(`select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'grupo_insignias_clave_check'`))[0]!.d;
    const enBase = [...def.matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]).sort();
    expect(enBase).toEqual([...CLAVES_INSIGNIA].sort());
    expect(enBase).toEqual(expect.arrayContaining(["racha_16", "racha_52", "racha_12"]));
  });

  it("lo ya ganado se conserva tal cual", async () => {
    const r = await q<{ clave: string; periodo: string }>(`select clave, periodo from public.grupo_insignias where athlete_id = $1 order by clave, periodo`, [AID]);
    expect(r.map((x) => `${x.clave}@${x.periodo}`)).toEqual([
      "gran_fondo@ciclismo",
      "primera_distancia@natacion-1000",
      "racha_12@2026-W30",
      "racha_dias@14-2026-10-26",
      "semana_cumplida@2026-W45",
    ]);
  });

  it("el cron otorga las claves y los periodos nuevos; una clave inventada no entra", async () => {
    const r = await otorgar([
      { clave: "racha_16", periodo: "2026-W40" },
      { clave: "racha_52", periodo: "2026-W02" },
      { clave: "semana_cumplida", periodo: "13-2026" },
      { clave: "mes_constante", periodo: "3-2026-09" },
      { clave: "gran_fondo", periodo: "ciclismo-130" },
    ]);
    expect(r).toHaveLength(5);
    await expect(otorgar([{ clave: "racha_99", periodo: "2026-W02" }])).rejects.toThrow(/grupo_insignias_clave_check/);
  });

  it("pegarla otra vez no rompe nada", async () => {
    await db.exec(ESCALERA);
    const n = (await q<{ n: number }>(`select count(*)::int as n from public.grupo_insignias`))[0]!.n;
    expect(n).toBe(10);
  });
});
