// @vitest-environment node
/**
 * Las migraciones de la FASE 2 de las metas mensuales ejecutadas DE VERDAD
 * sobre PGlite, encima de toda la cadena viva (grupo social, insignias de
 * desnivel y logros, metas, estadísticas y metas con TrainingPeaks):
 *   · 20261109110000: claves nuevas de insignia, «Mes récord» con LA medición
 *     (por_deporte), grupo_metas_hitos, avisos de meta sin repetir e historial;
 *   · 20261109120000: zonas PREPARADAS y APAGADAS (no cambian nada);
 *   · 20261109130000: avisos de empujón y cierre (parámetros, motivos nuevos,
 *     grupo_metas_avisos_estado y grupo_metas_avisos_parametros).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { filasDeEstado, parametrosAvisosParaLaBase, parametrosDesdeFilas, PARAMETROS_AVISOS_METAS } from "@/lib/grupo-social/avisos-metas";
import { entradaDesdeEstadisticas } from "@/lib/grupo-social/cron-insignias";
import { CLAVES_INSIGNIA } from "@/lib/grupo-social/insignias";
import { hoyEnMadrid } from "@/lib/grupo-social/semana";

const leer = (f: string) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", f), "utf8");
const CADENA = [
  "20261101160000_grupo_social.sql",
  "20261108120000_insignias_desnivel_y_hitos.sql",
  "20261108125000_insignias_logros.sql",
  "20261108130000_metas_mensuales_grupo.sql",
  "20261108142000_grupo_estadisticas_con_trainingpeaks.sql",
  "20261108150000_metas_con_trainingpeaks.sql",
];
const FASE2 = leer("20261109110000_metas_insignias_avisos_historial.sql");
const ZONAS = leer("20261109120000_metas_zonas_preparada_apagada.sql");
const AVISOS = leer("20261109130000_metas_avisos_empujon_cierre.sql");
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

let db: PGlite;

async function como(uid: string | null): Promise<void> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ""]);
}
async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}
async function falla(sql: string, params: unknown[] = []): Promise<string> {
  try {
    await db.query(sql, params);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error(`no falló: ${sql}`);
}

let idAct = 0;
async function actividad(atleta: string, d: string, tipo: string, horas: number, km = 0, source = "GARMIN_CONNECT") {
  await q(
    `insert into public.intervals_activities (id, athlete_id, source, start_date_local, type, distance_m, moving_time_s)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [`a${++idAct}`, atleta, source, `${d} 10:00:00+00`, tipo, km * 1000, Math.round(horas * 3600)],
  );
}
async function tp(atleta: string, d: string, tipo: string, horas: number, km = 0) {
  await q(
    `insert into public.trainingpeaks_activities (id, athlete_id, sport_type, workout_day, distance_m, moving_time_s)
     values ($1, $2, $3, $4, $5, $6)`,
    [`t${++idAct}`, atleta, tipo, d, km * 1000, Math.round(horas * 3600)],
  );
}

type Hito = { group_id: string; mes: string; athlete_id: string; clave: string; alcanzada: boolean; record_batido: boolean; aporto: boolean };

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  for (const f of CADENA) await db.exec(leer(f));
  await db.exec(FASE2);
  await db.exec(ZONAS);
  await db.exec(AVISOS);
  // Y la de rendimiento (20261115100000): los mismos casos, con la lectura que ya no abre el mes.
  await db.exec(leer("20261115100000_metas_rendimiento.sql"));
  // Y la escalera de insignias (20261115120000): solo amplía el CHECK de claves (racha_16, racha_52).
  await db.exec(leer("20261115120000_insignias_dificultad.sql"));

  // Tres meses anteriores: A1..A4 pedalean 10 h al mes; A2 además nada 3 km; A6 (no comparte) 40 h.
  for (const n of [3, 2, 1]) {
    for (const a of [A1, A2, A3, A4]) await actividad(a.aid, dia(n, 5), "Ride", 10);
    await actividad(A2.aid, dia(n, 6), "Swim", 1, 3);
    await actividad(A6.aid, dia(n, 5), "Ride", 40);
  }
  // Este mes: A1..A3 pedalean; A5 no ha hecho nada; A2 nada 4 km; Strava de A4 no cuenta.
  for (const a of [A1, A2, A3]) await actividad(a.aid, dia(0, 1), "Ride", 12);
  await actividad(A2.aid, dia(0, 1), "Swim", 1.5, 4);
  await actividad(A4.aid, dia(0, 1), "Ride", 12, 0, "STRAVA");
  for (const a of [A1, A2, A3, A4, A5, P1, P2]) {
    await como(a.uid);
    await q(`select public.grupo_guardar_ajustes(true, false, false, 'v1')`);
  }
  await como(null);
}, 180_000);

describe("fase 2 · claves de insignia", () => {
  it("el CHECK de la base tiene EXACTAMENTE las claves del catálogo", async () => {
    const def = (
      await q<{ d: string }>(
        `select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'grupo_insignias_clave_check'`,
      )
    )[0]!.d;
    const enBase = [...def.matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]).sort();
    expect(enBase).toEqual([...CLAVES_INSIGNIA].sort());
  });

  it("el cron puede otorgar «Meta del mes» y «Récord del grupo»; una clave inventada no entra", async () => {
    const r = await q<{ clave: string }>(`select clave from public.grupo_otorgar_insignias($1, $2::jsonb)`, [
      SECRETO,
      JSON.stringify([
        { athlete_id: A1.aid, clave: "meta_mes_natacion", periodo: mes(1).slice(0, 7), detalle: {} },
        { athlete_id: A1.aid, clave: "record_grupo_total", periodo: mes(1).slice(0, 7), detalle: {} },
      ]),
    ]);
    expect(r.map((x) => x.clave).sort()).toEqual(["meta_mes_natacion", "record_grupo_total"]);
    expect(
      await falla(`select * from public.grupo_otorgar_insignias($1, $2::jsonb)`, [
        SECRETO,
        JSON.stringify([{ athlete_id: A1.aid, clave: "meta_mes_remo", periodo: "2026-10", detalle: {} }]),
      ]),
    ).toMatch(/check/i);
    await q(`delete from public.grupo_insignias`);
  });
});

describe("fase 2 · «Mes récord» con LA medición", () => {
  it("los meses traen el Total de grupo_mes_atleta en segundos y cada deporte en su unidad (TrainingPeaks incluido)", async () => {
    await tp(A3.aid, dia(2, 9), "Run", 1, 10);
    const filas = await q<Record<string, unknown>>(
      `select * from public.grupo_estadisticas_para_insignias($1, null, 12, array[$2::uuid])`,
      [SECRETO, A3.aid],
    );
    const e = entradaDesdeEstadisticas(filas[0]!);
    const m2 = e.meses.find((m) => m.mes === mes(2).slice(0, 7))!;
    expect(m2.segundos).toBe(11 * 3600);
    expect(m2.porDeporte).toEqual({ ciclismo: 10, carrera: 10 });
  });

  it("Strava no entra en los segundos del mes", async () => {
    const filas = await q<Record<string, unknown>>(
      `select * from public.grupo_estadisticas_para_insignias($1, null, 12, array[$2::uuid])`,
      [SECRETO, A4.aid],
    );
    const e = entradaDesdeEstadisticas(filas[0]!);
    expect(e.meses.find((m) => m.mes === mes(0).slice(0, 7))?.segundos ?? 0).toBe(0);
  });
});

describe("fase 2 · grupo_metas_hitos", () => {
  it("sin el secreto, nada", async () => {
    expect(await falla(`select * from public.grupo_metas_hitos('otro', null)`)).toMatch(/unauthorized/);
  });

  it("abre el mes en curso y, con la meta alcanzada, da una fila por atleta que comparte (aporto = hizo algo de ese deporte)", async () => {
    // Objetivo a mano bajo para que la bici esté alcanzada; la natación, no.
    await como(COACH);
    await q(`select public.grupo_metas_ajustar($1, $2::date, 'ciclismo', 'auto', 20)`, [G, mes(0)]);
    await como(null);
    const r = await q<Hito>(`select * from public.grupo_metas_hitos($1, null) where group_id = $2`, [SECRETO, G]);
    const bici = r.filter((x) => x.clave === "ciclismo");
    expect(bici.length).toBeGreaterThan(0);
    expect(bici.every((x) => x.alcanzada)).toBe(true);
    // A6 no comparte: no está. A4 solo tiene Strava este mes: no aportó. A5 no hizo nada.
    expect(bici.map((x) => x.athlete_id)).not.toContain(A6.aid);
    expect(bici.find((x) => x.athlete_id === A1.aid)?.aporto).toBe(true);
    expect(bici.find((x) => x.athlete_id === A4.aid)?.aporto).toBe(false);
    expect(bici.find((x) => x.athlete_id === A5.aid)?.aporto).toBe(false);
    expect(r.some((x) => x.clave === "natacion" && !x.alcanzada && !x.record_batido)).toBe(false);
  });

  it("una meta en «sin meta» no da hitos", async () => {
    await como(COACH);
    await q(`select public.grupo_metas_ajustar($1, $2::date, 'ciclismo', 'sin_meta', 20)`, [G, mes(0)]);
    await como(null);
    const r = await q<Hito>(`select * from public.grupo_metas_hitos($1, null) where group_id = $2 and clave = 'ciclismo'`, [SECRETO, G]);
    expect(r).toEqual([]);
    await como(COACH);
    await q(`select public.grupo_metas_ajustar($1, $2::date, 'ciclismo', 'auto', 20)`, [G, mes(0)]);
    await como(null);
  });

  it("un mes pasado que nadie abrió no se abre ni devuelve nada", async () => {
    const r = await q<Hito>(`select * from public.grupo_metas_hitos($1, $2::date)`, [SECRETO, mes(2)]);
    expect(r).toEqual([]);
    const abiertas = await q(`select 1 from public.grupo_metas_del_mes where mes = $1::date`, [mes(2)]);
    expect(abiertas).toEqual([]);
  });

  it("un mes futuro, no", async () => {
    const futuro = new Date(Date.UTC(Number(mes(0).slice(0, 4)), Number(mes(0).slice(5, 7)), 1)).toISOString().slice(0, 10);
    expect(await falla(`select * from public.grupo_metas_hitos($1, $2::date)`, [SECRETO, futuro])).toMatch(/mes_no_permitido/);
  });

  it("solo el cron: un atleta con sesión y sin secreto no la puede llamar", async () => {
    await como(A1.uid);
    expect(await falla(`select * from public.grupo_metas_hitos(null, null)`)).toMatch(/unauthorized/);
    await como(null);
  });
});

describe("fase 2 · avisos de meta sin repetir", () => {
  const item = () => `${G}:${mes(0).slice(0, 7)}:ciclismo`;

  it("apunta y devuelve SOLO los nuevos; la segunda vez, nada", async () => {
    const avisos = JSON.stringify([
      { athlete_id: A1.aid, motivo: "meta_mes", item_id: item() },
      { athlete_id: A2.aid, motivo: "meta_mes", item_id: item() },
    ]);
    const a = await q(`select * from public.grupo_metas_avisos_marcar($1, $2::jsonb)`, [SECRETO, avisos]);
    expect(a).toHaveLength(2);
    const b = await q(`select * from public.grupo_metas_avisos_marcar($1, $2::jsonb)`, [SECRETO, avisos]);
    expect(b).toEqual([]);
  });

  it("motivos e item_id raros se ignoran; aplausos y comentarios siguen valiendo", async () => {
    const r = await q(`select * from public.grupo_metas_avisos_marcar($1, $2::jsonb)`, [
      SECRETO,
      JSON.stringify([
        { athlete_id: A1.aid, motivo: "aplauso", item_id: item() },
        { athlete_id: A1.aid, motivo: "record_grupo", item_id: "cualquier cosa" },
      ]),
    ]);
    expect(r).toEqual([]);
    await q(`insert into public.grupo_avisos_enviados (destinatario_athlete_id, motivo) values ($1, 'aplauso'), ($1, 'aplauso')`, [A1.aid]);
  });

  it("sin el secreto, nada", async () => {
    expect(await falla(`select * from public.grupo_metas_avisos_marcar('x', '[]'::jsonb)`)).toMatch(/unauthorized/);
  });
});

describe("fase 2 · historial", () => {
  type FilaH = { mes: string; clave: string; hecho: string | null; mi_parte: string | null; abierta: boolean; alcanzada: boolean };

  it("el atleta ve el mes abierto con agregados y, de los demás, solo lo suyo", async () => {
    await como(A2.uid);
    const r = await q<FilaH>(`select * from public.grupo_metas_historial(6, null)`);
    await como(null);
    const actual = r.filter((x) => String(x.mes).slice(0, 10) === mes(0) || new Date(x.mes).toISOString().slice(0, 10) === mes(0));
    expect(actual.length).toBeGreaterThan(0);
    expect(actual.every((x) => x.abierta)).toBe(true);
    const pasadas = r.filter((x) => !x.abierta);
    expect(pasadas.length).toBeGreaterThan(0);
    expect(pasadas.every((x) => x.hecho === null)).toBe(true);
    // Lo suyo de hace un mes: 10 h de bici y 3 km de nado.
    expect(pasadas.map((x) => x.clave).sort()).toEqual(expect.arrayContaining(["ciclismo", "natacion", "total"]));
  });

  it("sin sesión, nada", async () => {
    await como(null);
    expect(await falla(`select * from public.grupo_metas_historial(6, null)`)).toMatch(/grupo_social|sesion|42501/i);
  });
});

describe("fase 2 · zonas preparadas y apagadas", () => {
  it("el interruptor nace a 0 y grupo_mes_zonas no devuelve nada aunque haya minutos y permiso", async () => {
    expect(Number((await q<{ valor: string }>(`select valor from private.grupo_social_parametros where clave = 'metas_zonas_activas'`))[0]!.valor)).toBe(0);
    await q(`update public.grupo_social_ajustes set aporta_zonas = true where athlete_id = $1`, [A1.aid]);
    await q(`update public.intervals_activities set zonas_min = '{"Z1": 30, "Z2": 30, "Z4": 12}' where athlete_id = $1`, [A1.aid]);
    const r = await q(`select * from private.grupo_mes_zonas(array[$1::uuid], $2::date, current_date)`, [A1.aid, mes(3)]);
    expect(r).toEqual([]);
  });

  it("encendida, suma Fondo (Z1–Z2) y Calidad (Z4+) solo de quien dio el permiso", async () => {
    await q(`update private.grupo_social_parametros set valor = 1 where clave = 'metas_zonas_activas'`);
    await q(`update public.intervals_activities set zonas_min = '{"Z1": 60}' where athlete_id = $1`, [A2.aid]);
    const r = await q<{ athlete_id: string; clave: string; valor: string }>(
      `select * from private.grupo_mes_zonas(array[$1::uuid, $2::uuid], $3::date, $4::date)`,
      [A1.aid, A2.aid, mes(0), dia(0, 28)],
    );
    expect(r.every((x) => x.athlete_id === A1.aid)).toBe(true);
    expect(Number(r.find((x) => x.clave === "fondo")!.valor)).toBeCloseTo(1, 5);
    expect(Number(r.find((x) => x.clave === "calidad")!.valor)).toBeCloseTo(0.2, 5);
    await q(`update private.grupo_social_parametros set valor = 0 where clave = 'metas_zonas_activas'`);
  });

  it("no nace ninguna meta de zonas al abrir un mes", async () => {
    const r = await q(`select 1 from public.grupo_metas_del_mes where clave in ('fondo', 'calidad')`);
    expect(r).toEqual([]);
  });
});

describe("20261109130000 · avisos de empujón y cierre", () => {
  type FilaE = Record<string, unknown> & { athlete_id: string; clave: string };
  const estado = async (m: string | null = null) =>
    // Como lo da PostgREST: la fecha y los numeric como texto.
    q<FilaE>(
      `select group_id::text, mes::text, clave, modo, hecho::text, objetivo::text, alcanzada, record_batido, participantes,
              athlete_id::text, participa, de_descarga
         from public.grupo_metas_avisos_estado($1, $2::date) where group_id = $3`,
      [SECRETO, m, G],
    );

  it("siembra los parámetros de avisos-metas.ts y el cron los lee (con el mínimo de participantes)", async () => {
    const bloque = /insert into private\.grupo_social_parametros[\s\S]*?on conflict/i.exec(AVISOS)?.[0] ?? "";
    const sembrados = Object.fromEntries([...bloque.matchAll(/\('([a-z_]+)',\s*([0-9.]+)/g)].map((m) => [m[1], Number(m[2])]));
    expect(sembrados).toEqual(parametrosAvisosParaLaBase());
    const filas = await q(`select * from public.grupo_metas_avisos_parametros($1)`, [SECRETO]);
    expect(parametrosDesdeFilas(filas)).toEqual({ ...PARAMETROS_AVISOS_METAS, minimoParticipantes: 3 });
  });

  it("apagar un interruptor es cambiar un número en la base", async () => {
    await q(`update private.grupo_social_parametros set valor = 0 where clave = 'metas_aviso_empujon'`);
    expect(parametrosDesdeFilas(await q(`select * from public.grupo_metas_avisos_parametros($1)`, [SECRETO])).empujon).toBe(0);
    await q(`update private.grupo_social_parametros set valor = 1 where clave = 'metas_aviso_empujon'`);
  });

  it("empujón y cierre: se apuntan una sola vez por atleta y mes; la segunda pasada no devuelve nada", async () => {
    const avisos = JSON.stringify([
      { athlete_id: A1.aid, motivo: "empujon_mes", item_id: `${G}:${mes(0).slice(0, 7)}:empujon` },
      { athlete_id: A1.aid, motivo: "cierre_mes", item_id: `${G}:${mes(1).slice(0, 7)}:cierre` },
      { athlete_id: A2.aid, motivo: "empujon_mes", item_id: `${G}:${mes(0).slice(0, 7)}:empujon` },
    ]);
    expect(await q(`select * from public.grupo_metas_avisos_marcar($1, $2::jsonb)`, [SECRETO, avisos])).toHaveLength(3);
    expect(await q(`select * from public.grupo_metas_avisos_marcar($1, $2::jsonb)`, [SECRETO, avisos])).toEqual([]);
    // Los de la fase 2 siguen sin repetirse.
    const meta = JSON.stringify([{ athlete_id: A3.aid, motivo: "meta_mes", item_id: `${G}:${mes(0).slice(0, 7)}:total` }]);
    expect(await q(`select * from public.grupo_metas_avisos_marcar($1, $2::jsonb)`, [SECRETO, meta])).toHaveLength(1);
    expect(await q(`select * from public.grupo_metas_avisos_marcar($1, $2::jsonb)`, [SECRETO, meta])).toEqual([]);
  });

  it("estado del mes en curso: solo quien comparte; participa = con referencia y sin excluir", async () => {
    const r = filasDeEstado(await estado());
    const ids = new Set(r.map((x) => x.athlete_id));
    expect(ids.has(A6.aid)).toBe(false); // no comparte
    expect(ids.has(A1.aid)).toBe(true);
    const bici = (a: string) => r.find((x) => x.athlete_id === a && x.clave === "ciclismo")!;
    expect(bici(A1.aid).participa).toBe(true);
    expect(bici(A5.aid).participa).toBe(false); // sin referencia
    expect(r.find((x) => x.athlete_id === A1.aid && x.clave === "natacion")?.participa ?? false).toBe(false);
    expect(bici(A1.aid).objetivo).toBe(20);
    expect(bici(A1.aid).hecho).not.toBeNull();

    await como(COACH);
    await q(`select public.grupo_metas_excluir($1, $2::date, $3, true)`, [G, mes(0), A3.aid]);
    await como(null);
    expect(filasDeEstado(await estado()).find((x) => x.athlete_id === A3.aid && x.clave === "ciclismo")!.participa).toBe(false);
    await como(COACH);
    await q(`select public.grupo_metas_excluir($1, $2::date, $3, false)`, [G, mes(0), A3.aid]);
    await como(null);
  });

  it("de descarga: microciclo REC esta semana o mesociclo de fase «descarga» que cubre hoy (sin mirar lesiones)", async () => {
    const id = async (sql: string, params: unknown[]) => (await q<{ id: string }>(sql, params))[0]!.id;
    const per4 = await id(`insert into public.periodizations (athlete_id) values ($1) returning id`, [A4.aid]);
    const me4 = await id(
      `insert into public.mesocycles (periodization_id, phase_id, start_date, end_date) values ($1, 1, current_date - 30, current_date + 30) returning id`,
      [per4],
    );
    await q(`insert into public.microcycles (mesocycle_id, week_start, microcycle_type) values ($1, private.grupo_lunes(), 'REC')`, [me4]);
    const per1 = await id(`insert into public.periodizations (athlete_id) values ($1) returning id`, [A1.aid]);
    await q(`insert into public.mesocycles (periodization_id, phase_id, start_date, end_date) values ($1, 4, current_date - 3, current_date + 3)`, [per1]);
    // Una lesión activa NO cuenta como descarga.
    await q(`insert into public.athlete_injuries (athlete_id, status) values ($1, 'activa')`, [A2.aid]);
    const r = filasDeEstado(await estado());
    const de = (a: string) => r.filter((x) => x.athlete_id === a);
    expect(de(A4.aid).length).toBeGreaterThan(0);
    expect(de(A4.aid).every((x) => x.de_descarga)).toBe(true);
    expect(de(A1.aid).every((x) => x.de_descarga)).toBe(true);
    expect(de(A2.aid).some((x) => x.de_descarga)).toBe(false);
    expect(de(A3.aid).some((x) => x.de_descarga)).toBe(false);
  });

  it("un mes pasado sin abrir no devuelve nada; un mes futuro, error; sin secreto, nada", async () => {
    expect(await estado(mes(2))).toEqual([]);
    const futuro = new Date(Date.UTC(Number(mes(0).slice(0, 4)), Number(mes(0).slice(5, 7)), 1)).toISOString().slice(0, 10);
    expect(await falla(`select * from public.grupo_metas_avisos_estado($1, $2::date)`, [SECRETO, futuro])).toMatch(/mes_no_permitido/);
    expect(await falla(`select * from public.grupo_metas_avisos_estado('x', null)`)).toMatch(/unauthorized/);
    expect(await falla(`select * from public.grupo_metas_avisos_parametros('x')`)).toMatch(/unauthorized/);
  });
});
