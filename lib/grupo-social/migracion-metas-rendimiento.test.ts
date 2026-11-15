// @vitest-environment node
/**
 * La migración 20261115100000_metas_rendimiento.sql ejecutada DE VERDAD sobre
 * PGlite: DOS bases con la misma cadena viva de las metas (grupo social,
 * insignias, metas, TrainingPeaks, fase 2, zonas apagadas y avisos) y los
 * mismos datos; la segunda, además, con la migración nueva. Fija que:
 *   · las lecturas (grupo_metas_mes, grupo_metas_detalle, grupo_metas_historial,
 *     grupo_metas_hitos, grupo_metas_avisos_estado) dan EXACTAMENTE lo mismo
 *     antes y después, con el mes sin abrir (la foto «de ahora») y abierto, y
 *     tras cada ajuste del entrenador;
 *   · abrir el mes congela las MISMAS filas que antes;
 *   · leer ya no escribe (y las lecturas son STABLE); el cron abre el mes con
 *     grupo_metas_abrir_mes, idempotente y solo con el secreto.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { hoyEnMadrid } from "@/lib/grupo-social/semana";

const leer = (f: string) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", f), "utf8");
const CADENA = [
  "20261101160000_grupo_social.sql",
  "20261108120000_insignias_desnivel_y_hitos.sql",
  "20261108125000_insignias_logros.sql",
  "20261108130000_metas_mensuales_grupo.sql",
  "20261108142000_grupo_estadisticas_con_trainingpeaks.sql",
  "20261108150000_metas_con_trainingpeaks.sql",
  "20261109110000_metas_insignias_avisos_historial.sql",
  "20261109120000_metas_zonas_preparada_apagada.sql",
  "20261109130000_metas_avisos_empujon_cierre.sql",
];
const MIGRACION = leer("20261115100000_metas_rendimiento.sql");
const SECRETO = "s3creto-del-grupo";

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const COACH2 = u(2);
const G = u(31);
const G2 = u(32);
const AT = [1, 2, 3, 4, 5, 6].map((i) => ({ aid: u(20 + i), uid: u(10 + i) }));
const [A1, A2, A3, A4, A5, A6] = AT as [(typeof AT)[number], (typeof AT)[number], (typeof AT)[number], (typeof AT)[number], (typeof AT)[number], (typeof AT)[number]];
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

/** ANTES = la cadena viva; DESPUÉS = la cadena + 20261115100000. */
let antes: PGlite;
let despues: PGlite;

async function como(db: PGlite, uid: string | null): Promise<void> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ""]);
}
async function q<T = Record<string, unknown>>(db: PGlite, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}

/** Los mismos datos en las dos bases (ids fijos). */
async function sembrar(db: PGlite): Promise<void> {
  let id = 0;
  const actividad = (atleta: string, d: string, tipo: string, horas: number, km = 0, source = "GARMIN_CONNECT") =>
    q(
      db,
      `insert into public.intervals_activities (id, athlete_id, source, start_date_local, type, distance_m, moving_time_s)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [`a${++id}`, atleta, source, `${d} 10:00:00+00`, tipo, km * 1000, Math.round(horas * 3600)],
    );
  const tp = (atleta: string, d: string, tipo: string, horas: number, km = 0) =>
    q(
      db,
      `insert into public.trainingpeaks_activities (id, athlete_id, sport_type, workout_day, distance_m, moving_time_s)
       values ($1, $2, $3, $4, $5, $6)`,
      [`t${++id}`, atleta, tipo, d, km * 1000, Math.round(horas * 3600)],
    );

  // Seis meses de historia: A1..A4 pedalean ~10 h; A5 2 h; A2 nada 3 km; A6 (no comparte) 40 h; el grupo pequeño 5 h.
  for (const n of [6, 5, 4, 3, 2, 1]) {
    for (const a of [A1, A2, A3, A4]) await actividad(a.aid, dia(n, 5), "Ride", 10 + (n % 3));
    await actividad(A5.aid, dia(n, 5), "Ride", 2);
    await actividad(A2.aid, dia(n, 6), "Swim", 1, 3);
    await actividad(A6.aid, dia(n, 5), "Ride", 40);
    for (const a of [P1, P2]) await actividad(a.aid, dia(n, 5), "Ride", 5);
  }
  // TrainingPeaks: A3 corre (se suma) y A1 repite una salida de intervals (no cuenta dos veces).
  await tp(A3.aid, dia(2, 9), "Run", 1, 10);
  await tp(A1.aid, dia(1, 5), "Ride", 10);
  // A4 lesionada: el plan de este mes la deja en 4 h de bici.
  const mc = (
    await q<{ id: string }>(
      db,
      `with p as (insert into public.periodizations (athlete_id) values ($1) returning id),
            m as (insert into public.mesocycles (periodization_id) select id from p returning id)
       insert into public.microcycles (mesocycle_id) select id from m returning id`,
      [A4.aid],
    )
  )[0]!.id;
  await q(
    db,
    `insert into public.workout_assignments (microcycle_id, scheduled_date, custom_description, planned_duration_s, status)
     values ($1, $2, 'Ciclismo · RODILLO', 14400, 'planned')`,
    [mc, dia(0, 10)],
  );
  // Este mes: A1 se va a 30 h (tope), A6 (no comparte) 50, Strava de A2 fuera, A3 corre en TP, A1 hace fuerza.
  await actividad(A1.aid, dia(0, 2), "Ride", 30);
  await actividad(A2.aid, dia(0, 2), "Ride", 10);
  await actividad(A3.aid, dia(0, 2), "Ride", 10);
  await actividad(A4.aid, dia(0, 2), "Ride", 10);
  await actividad(A5.aid, dia(0, 2), "Ride", 3);
  await actividad(A6.aid, dia(0, 2), "Ride", 50);
  await actividad(A2.aid, dia(0, 3), "Ride", 5, 0, "STRAVA");
  await actividad(A2.aid, dia(0, 4), "Swim", 1.5, 4);
  await actividad(A1.aid, dia(0, 4), "WeightTraining", 1);
  await tp(A3.aid, dia(0, 6), "Run", 1, 8);
  for (const a of [P1, P2]) await actividad(a.aid, dia(0, 2), "Ride", 6);
  for (const a of [A1, A2, A3, A4, A5, P1, P2]) {
    await como(db, a.uid);
    await q(db, `select public.grupo_guardar_ajustes(true, false, false, 'v1')`);
  }
  await como(db, null);
}

async function base(conMigracion: boolean): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(ESQUEMA);
  for (const f of CADENA) await db.exec(leer(f));
  if (conMigracion) await db.exec(MIGRACION);
  await sembrar(db);
  return db;
}

/** Lo mismo, como el mismo usuario, en las dos bases: primero DESPUÉS (que no abre), luego ANTES (que abría al leer). */
async function enLasDos(uid: string | null, sql: string, params: unknown[] = []): Promise<[unknown[], unknown[]]> {
  await como(despues, uid);
  const d = await q(despues, sql, params);
  await como(antes, uid);
  const a = await q(antes, sql, params);
  return [a, d];
}
async function igual(uid: string | null, sql: string, params: unknown[] = []): Promise<unknown[]> {
  const [a, d] = await enLasDos(uid, sql, params);
  expect(d, sql).toEqual(a);
  return d;
}

/** Las lecturas de Nexo y del entrenador (quién, consulta, parámetros). */
const LECTURAS: ReadonlyArray<readonly [string, string, unknown[]]> = [
  [A1.uid, `select * from public.grupo_metas_mes()`, []],
  [A1.uid, `select * from public.grupo_metas_mes($1)`, [mes(1)]],
  [A6.uid, `select * from public.grupo_metas_mes()`, []],
  [P1.uid, `select * from public.grupo_metas_mes()`, []],
  [COACH, `select * from public.grupo_metas_mes(null, $1)`, [G]],
  [COACH, `select * from public.grupo_metas_mes($1, $2)`, [mes(1), G]],
  [COACH, `select * from public.grupo_metas_mes($1, $2)`, [mes(2), G]],
  [COACH, `select * from public.grupo_metas_detalle($1)`, [G]],
  [COACH, `select * from public.grupo_metas_detalle($1, $2)`, [G, mes(1)]],
  [COACH2, `select * from public.grupo_metas_mes(null, $1)`, [G2]],
];

async function todasLasLecturas(): Promise<void> {
  for (const [uid, sql, params] of LECTURAS) {
    const filas = await igual(uid, sql, params);
    expect(filas.length, sql).toBeGreaterThan(0);
  }
}

async function todoLoAbierto(db: PGlite): Promise<unknown[]> {
  return [
    ...(await q(
      db,
      `select group_id, mes, clave, unidad, factor, tope, record_previo, modo, objetivo_manual, fijado_por
         from public.grupo_metas_del_mes order by 1, 2, 3`,
    )),
    ...(await q(db, `select * from private.grupo_metas_referencias order by 1, 2, 3, 4`)),
  ];
}

beforeAll(async () => {
  [antes, despues] = await Promise.all([base(false), base(true)]);
}, 300_000);

describe("con el mes sin abrir", { timeout: 60_000 }, () => {
  it("DESPUÉS lee sin escribir y da lo mismo que ANTES, que abría al leer", async () => {
    await todasLasLecturas();
    expect(await todoLoAbierto(despues)).toEqual([]);
    expect((await todoLoAbierto(antes)).length).toBeGreaterThan(0);
  });

  it("las cifras no están vacías (la comparación no es trivial)", async () => {
    await como(despues, COACH);
    const f = await q<{ clave: string; hecho: string | null; objetivo: string | null; record: string | null }>(
      despues,
      `select * from public.grupo_metas_mes(null, $1)`,
      [G],
    );
    const bici = f.find((x) => x.clave === "ciclismo")!;
    expect(Number(bici.hecho)).toBeGreaterThan(0);
    expect(Number(bici.objetivo)).toBeGreaterThan(0);
    expect(bici.record).not.toBeNull();
    await como(despues, A1.uid);
    const mia = await q<{ clave: string; mi_parte: string | null }>(despues, `select * from public.grupo_metas_mes()`);
    expect(Number(mia.find((x) => x.clave === "ciclismo")!.mi_parte)).toBe(30);
  });

  it("las lecturas son STABLE (PostgREST las corre en solo lectura)", async () => {
    const v = await q<{ proname: string; provolatile: string }>(
      despues,
      `select proname, provolatile from pg_proc
        where proname in ('grupo_metas_mes', 'grupo_metas_detalle', 'grupo_metas_historial', 'grupo_metas_calculo') order by 1`,
    );
    expect(v).toHaveLength(4);
    expect(v.every((x) => x.provolatile === "s")).toBe(true);
  });
});

describe("el cron abre el mes", { timeout: 60_000 }, () => {
  it("solo con el secreto; abre los dos grupos y la segunda vez ninguno", async () => {
    await como(despues, null);
    await expect(q(despues, `select public.grupo_metas_abrir_mes('otro')`)).rejects.toThrow(/unauthorized/);
    expect(await q(despues, `select public.grupo_metas_abrir_mes($1) as n`, [SECRETO])).toEqual([{ n: 2 }]);
    expect(await q(despues, `select public.grupo_metas_abrir_mes($1) as n`, [SECRETO])).toEqual([{ n: 0 }]);
    // Los meses pasados los abrió su cron cuando eran el mes en curso.
    for (const g of [G, G2]) for (const n of [1, 2]) await q(despues, `select private.grupo_metas_abrir($1, $2)`, [g, mes(n)]);
  });

  it("congela EXACTAMENTE las mismas filas que abría la lectura de antes", async () => {
    // ANTES abrió G (actual, anterior y el de hace 2 meses) y G2 (actual); los demás, ahora.
    for (const g of [G, G2]) for (const n of [1, 2]) await q(antes, `select private.grupo_metas_abrir($1, $2)`, [g, mes(n)]);
    expect(await todoLoAbierto(despues)).toEqual(await todoLoAbierto(antes));
  });
});

describe("con el mes abierto", { timeout: 60_000 }, () => {
  it("todas las lecturas y el historial, iguales", async () => {
    await todasLasLecturas();
    await igual(A1.uid, `select * from public.grupo_metas_historial(6)`);
    await igual(A6.uid, `select * from public.grupo_metas_historial(6)`);
    await igual(P1.uid, `select * from public.grupo_metas_historial(3)`);
    await igual(COACH, `select * from public.grupo_metas_historial(6, $1)`, [G]);
  });

  it("los hitos y el estado de los avisos del cron, iguales", async () => {
    for (const m of [mes(0), mes(1)]) {
      await igual(null, `select * from public.grupo_metas_hitos($1, $2) order by 1, 3, 4`, [SECRETO, m]);
      await igual(null, `select * from public.grupo_metas_avisos_estado($1, $2) order by 1, 3, 10`, [SECRETO, m]);
    }
  });

  it("tras cada ajuste del entrenador, iguales", async () => {
    const pasos: Array<[string, unknown[]]> = [
      [`select public.grupo_metas_ajustar($1, null, 'ciclismo', 'descarga')`, [G]],
      [`select public.grupo_metas_ajustar($1, null, 'ciclismo', 'auto', 50)`, [G]],
      [`select public.grupo_metas_ajustar($1, null, 'natacion', 'sin_meta')`, [G]],
      [`select public.grupo_metas_excluir($1, null, $2, true)`, [G, A1.aid]],
    ];
    for (const [sql, params] of pasos) {
      await enLasDos(COACH, sql, params);
      await todasLasLecturas();
    }
    // Quien retira el permiso sale del objetivo y de lo hecho (la foto sigue congelada).
    await enLasDos(A3.uid, `select public.grupo_guardar_ajustes(false, false, false, null)`);
    await todasLasLecturas();
    await igual(null, `select * from public.grupo_metas_hitos($1, $2) order by 1, 3, 4`, [SECRETO, mes(0)]);
    // Un récord previo más bajo: récord batido, en las dos.
    await enLasDos(
      null,
      `update public.grupo_metas_del_mes set record_previo = 1 where group_id = $1 and mes = $2 and clave = 'total'`,
      [G, mes(0)],
    );
    const f = (await igual(A2.uid, `select * from public.grupo_metas_mes()`)) as Array<{ clave: string; record_batido: boolean }>;
    expect(f.find((x) => x.clave === "total")!.record_batido).toBe(true);
    await igual(A2.uid, `select * from public.grupo_metas_historial(6)`);
  });
});
