// @vitest-environment node
/**
 * La migración 20261228160000_gemelas_una_vez.sql (SIN APLICAR) sobre PGlite,
 * encima de la cadena viva del grupo social: la salida que el atleta subió a
 * mano y la que intervals.icu trajo después sale UNA vez en el grupo y suma una
 * vez en horas, km, metas e insignias. La parte de la sesión del plan y la regla:
 * lib/actividades/migracion-gemelas.test.ts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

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
const GEMELAS = leer("20261228160000_gemelas_una_vez.sql");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const COACH2 = u(2);
const G = u(31);
const G2 = u(32);
const AT = [1, 2].map((i) => ({ aid: u(20 + i), uid: u(10 + i) }));
const A1 = AT[0]!;
const A2 = AT[1]!;
const P1 = { aid: u(27), uid: u(17) };
const P2 = { aid: u(28), uid: u(18) };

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
  matched_assignment_id uuid, total_elevation_gain numeric, trainer boolean,
  start_date timestamptz, elapsed_time_s integer, tss numeric, eco numeric, manual_pair boolean not null default false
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

const SUBIDA = "i8052707780070870";
const TRAIDA = "i90000001";
async function carrera(id: string, source: string, c: { hora?: string; seg?: number; km?: number; sesion?: string } = {}) {
  await q(
    `insert into public.intervals_activities (id, athlete_id, source, start_date_local, type, distance_m, moving_time_s, total_elevation_gain, matched_assignment_id)
     values ($1, $2, $3, $4, 'Run', $5, $6, 100, $7)`,
    [id, A1.aid, source, `2026-12-10 ${c.hora ?? "08:00:00"}+00`, (c.km ?? 10) * 1000, c.seg ?? 3600, c.sesion ?? null],
  );
}
async function gemelas(sesionSubida?: string, sesionTraida?: string) {
  await carrera(SUBIDA, "NEXO_FIT", { sesion: sesionSubida });
  await carrera(TRAIDA, "GARMIN_CONNECT", { hora: "08:00:20", seg: 3610, km: 10.02, sesion: sesionTraida });
}
async function sesionHecha(): Promise<string> {
  const p = (await q<{ id: string }>(`insert into public.periodizations (athlete_id) values ($1) returning id`, [A1.aid]))[0]!.id;
  const m = (await q<{ id: string }>(`insert into public.mesocycles (periodization_id) values ($1) returning id`, [p]))[0]!.id;
  const s = (await q<{ id: string }>(`insert into public.microcycles (mesocycle_id) values ($1) returning id`, [m]))[0]!.id;
  await q(`insert into public.workout_sessions values ($1, 'Rodaje', 3, 3000)`, [u(90)]);
  return (
    await q<{ id: string }>(
      `insert into public.workout_assignments (microcycle_id, scheduled_date, session_id, status) values ($1, '2026-12-10', $2, 'completed') returning id`,
      [s, u(90)],
    )
  )[0]!.id;
}
const hecho = () =>
  q<{ item_tipo: string; item_id: string; segundos: number; metros: number }>(
    `select item_tipo, item_id, segundos, metros from private.grupo_hecho(array[$1::uuid], '2026-12-01', '2026-12-31') order by item_id`,
    [A1.aid],
  );
const delMes = async () =>
  Object.fromEntries(
    (await q<{ clave: string; v: number }>(`select clave, valor::float8 as v from private.grupo_mes_atleta(array[$1::uuid], '2026-12-01', '2026-12-31')`, [A1.aid])).map(
      (x) => [x.clave, Math.round(x.v * 100) / 100],
    ),
  );
const estadisticas = async () =>
  (await q<{ records: unknown; meses: unknown; ganadas: unknown }>(`select meses, records, ganadas from private.grupo_estadisticas(array[$1::uuid], '2026-12-31', 6, false)`, [A1.aid]))[0]!;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  for (const f of CADENA) await db.exec(leer(f));
}, 180_000);

describe("la misma salida, subida y traída, en el grupo", () => {
  it("ANTES de la migración sale dos veces y suma el doble; DESPUÉS, una", async () => {
    await gemelas();
    expect(await hecho()).toHaveLength(2);
    expect(await delMes()).toEqual({ carrera: 20.02, total: 2 });
    await db.exec(GEMELAS);
    expect(await hecho()).toEqual([{ item_tipo: "actividad", item_id: TRAIDA, segundos: 3610, metros: 10020 }]);
    expect(await delMes()).toEqual({ carrera: 10.02, total: 1 });
  });

  it("récords, meses e insignias son los de tener solo la traída", async () => {
    await db.exec(GEMELAS);
    await carrera(TRAIDA, "GARMIN_CONNECT", { hora: "08:00:20", seg: 3610, km: 10.02 });
    const sola = await estadisticas();
    await carrera(SUBIDA, "NEXO_FIT");
    expect(await estadisticas()).toEqual(sola);
  });

  it("con aplausos en la subida, se queda la subida", async () => {
    await db.exec(GEMELAS);
    await gemelas();
    await q(
      `insert into public.grupo_aplausos (item_tipo, item_id, autor_athlete_id, dueno_athlete_id, group_id) values ('actividad', $1, $2, $3, $4)`,
      [SUBIDA, A2.aid, A1.aid, G],
    );
    expect((await hecho()).map((x) => x.item_id)).toEqual([SUBIDA]);
  });

  it("casada con el plan: solo la sesión, con la salida una vez, esté casada una o las dos", async () => {
    await db.exec(GEMELAS);
    const s = await sesionHecha();
    await gemelas(s);
    expect(await hecho()).toEqual([{ item_tipo: "sesion", item_id: s, segundos: 3600, metros: 10000 }]);
    await q(`update public.intervals_activities set matched_assignment_id = $1 where id = $2`, [s, TRAIDA]);
    expect(await hecho()).toEqual([{ item_tipo: "sesion", item_id: s, segundos: 3610, metros: 10020 }]);
  });

  it("dos carreras distintas el mismo día siguen siendo dos", async () => {
    await db.exec(GEMELAS);
    await carrera(SUBIDA, "NEXO_FIT");
    await carrera(TRAIDA, "GARMIN_CONNECT", { hora: "19:00:00" });
    expect(await hecho()).toHaveLength(2);
    expect(await delMes()).toEqual({ carrera: 20, total: 2 });
  });
});
