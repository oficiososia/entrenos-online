// @vitest-environment node
/**
 * La migración 20261108130000_metas_mensuales_grupo.sql ejecutada DE VERDAD
 * sobre PGlite, encima de la del grupo social y del mismo esquema mínimo de
 * `migracion-grupo-social.test.ts`. Fija las reglas de las metas mensuales:
 * referencia (media de 3 meses, recortada por el plan), tope del 130 %, mínimo
 * de OTROS para enseñar cifras, Strava y no consentidos fuera, foto del mes,
 * récord, y los controles del entrenador (descarga, sin meta, objetivo manual,
 * excluir en silencio). Y que ninguna RPC de atleta devuelve nada por atleta.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { parametrosMetasParaLaBase } from "@/lib/grupo-social/metas-mes";
import { hoyEnMadrid } from "@/lib/grupo-social/semana";

const leer = (f: string) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", f), "utf8");
const MIGRACION_GRUPO = leer("20261101160000_grupo_social.sql");
const MIGRACION = leer("20261108130000_metas_mensuales_grupo.sql");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const COACH2 = u(2);
const G = u(31);
const G2 = u(32);
// A1..A5 consienten; A6 no; P1 y P2 son un grupo pequeño de otro entrenador.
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
/** Una actividad suelta de intervals.icu (Garmin salvo que se diga). */
async function actividad(atleta: string, d: string, tipo: string, horas: number, km = 0, source = "GARMIN_CONNECT") {
  await q(
    `insert into public.intervals_activities (id, athlete_id, source, start_date_local, type, distance_m, moving_time_s)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [`a${++idAct}`, atleta, source, `${d} 10:00:00+00`, tipo, km * 1000, Math.round(horas * 3600)],
  );
}

type Meta = {
  mes: string;
  clave: string;
  unidad: string;
  modo: string;
  hecho: string | null;
  objetivo: string | null;
  record: string | null;
  alcanzada: boolean;
  record_batido: boolean;
  mi_parte: string | null;
  participantes: number | null;
};
const num = (x: string | null | undefined) => (x == null ? null : Number(x));
const por = (filas: Meta[], clave: string) => filas.find((f) => f.clave === clave);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(MIGRACION_GRUPO);
  await db.exec(MIGRACION);
  // Y la de rendimiento (20261115100000): los mismos casos, con la lectura que ya no abre el mes.
  await db.exec(leer("20261115100000_metas_rendimiento.sql"));

  // Los 3 meses anteriores: A1..A4 pedalean 10 h cada mes, A5 2 h, A6 (no comparte) 40; A2 nada 3 km al mes.
  for (const n of [3, 2, 1]) {
    for (const a of [A1, A2, A3, A4]) await actividad(a.aid, dia(n, 5), "Ride", 10);
    await actividad(A5.aid, dia(n, 5), "Ride", 2);
    await actividad(A2.aid, dia(n, 6), "Swim", 1, 3);
    await actividad(A6.aid, dia(n, 5), "Ride", 40);
    for (const a of [P1, P2]) await actividad(a.aid, dia(n, 5), "Ride", 5);
  }
  // A4 está lesionada: su entrenador ya adaptó el plan de este mes a 4 h de bici.
  const mc = (
    await q<{ id: string }>(
      `with p as (insert into public.periodizations (athlete_id) values ($1) returning id),
            m as (insert into public.mesocycles (periodization_id) select id from p returning id)
       insert into public.microcycles (mesocycle_id) select id from m returning id`,
      [A4.aid],
    )
  )[0]!.id;
  await q(
    `insert into public.workout_assignments (microcycle_id, scheduled_date, custom_description, planned_duration_s, status)
     values ($1, $2, 'Ciclismo · RODILLO', 14400, 'planned')`,
    [mc, dia(0, 10)],
  );
  // Este mes: A1 se va a 30 h (tope), A4 hace 10 con plan de 4, A5 3, A6 (no comparte) 50, y 5 h de Strava de A2.
  await actividad(A1.aid, dia(0, 2), "Ride", 30);
  await actividad(A2.aid, dia(0, 2), "Ride", 10);
  await actividad(A3.aid, dia(0, 2), "Ride", 10);
  await actividad(A4.aid, dia(0, 2), "Ride", 10);
  await actividad(A5.aid, dia(0, 2), "Ride", 3);
  await actividad(A6.aid, dia(0, 2), "Ride", 50);
  await actividad(A2.aid, dia(0, 3), "Ride", 5, 0, "STRAVA");
  await actividad(A2.aid, dia(0, 4), "Swim", 1.5, 4);
  for (const a of [P1, P2]) await actividad(a.aid, dia(0, 2), "Ride", 6);
  // Consentimientos: A1..A5 sí, A6 no; el grupo B (2 atletas) sí.
  for (const a of [A1, A2, A3, A4, A5, P1, P2]) {
    await como(a.uid);
    await q(`select public.grupo_guardar_ajustes(true, false, false, 'v1')`);
  }
  await como(null);
}, 90_000);

describe("parámetros", () => {
  it("la siembra de la migración es la de metas-mes.ts", () => {
    const bloque = /insert into private\.grupo_social_parametros[\s\S]*?on conflict/i.exec(MIGRACION)?.[0] ?? "";
    const sembrados: Record<string, number> = {};
    for (const m of bloque.matchAll(/\('([a-z_]+)',\s*([0-9.]+)/g)) sembrados[m[1]!] = Number(m[2]);
    expect(sembrados).toEqual(parametrosMetasParaLaBase());
  });
});

describe("las metas del mes para un atleta", () => {
  let filas: Meta[];
  beforeAll(async () => {
    await como(A1.uid);
    filas = await q<Meta>(`select * from public.grupo_metas_mes()`);
  });

  it("devuelve una fila por meta con datos, el Total primero", () => {
    expect(filas.map((f) => f.clave)).toEqual(["total", "natacion", "ciclismo"]);
  });

  it("la referencia es la media de 3 meses recortada por el plan; el tope del 130 % corta al fuera de serie; no cuentan Strava ni quien no comparte", () => {
    const bici = por(filas, "ciclismo")!;
    // refs: 10 + 10 + 10 + 4 (plan de la lesionada) + 2 = 36 → objetivo 36 × 1,05
    expect(num(bici.objetivo)).toBe(37.8);
    // contado: A1 30 → 13, A2 10, A3 10, A4 10 → 5,2 (130 % de 4), A5 3 → 2,6 = 40,8 (sin los 50 h de A6 ni las 5 h de Strava)
    expect(num(bici.hecho)).toBe(40.8);
    expect(bici.alcanzada).toBe(true);
    expect(bici.unidad).toBe("h");
    expect(bici.participantes).toBe(5);
  });

  it("el récord sale del mejor mes histórico con topes (42 h) y no se bate con 40,8", () => {
    const bici = por(filas, "ciclismo")!;
    expect(num(bici.record)).toBe(42);
    expect(bici.record_batido).toBe(false);
  });

  it("«Tu parte» es lo real, sin tope", () => {
    expect(num(por(filas, "ciclismo")!.mi_parte)).toBe(30);
    expect(num(por(filas, "total")!.mi_parte)).toBe(30);
  });

  it("con menos de 3 OTROS con referencia no hay cifras: solo si se llegó a la meta", () => {
    expect(por(filas, "natacion")).toMatchObject({ hecho: null, objetivo: null, record: null, participantes: null, alcanzada: true });
  });

  it("nada por atleta: ni ids, ni nombres", () => {
    expect(Object.keys(filas[0]!)).not.toContain("athlete_id");
    expect(JSON.stringify(filas)).not.toMatch(/Atleta\d|Apellido|0000-0000/);
  });

  it("un atleta del grupo pequeño (2 miembros) no ve cifras", async () => {
    await como(P1.uid);
    const f = await q<Meta>(`select * from public.grupo_metas_mes()`);
    expect(f[0]).toMatchObject({ clave: "total", hecho: null, objetivo: null });
  });

  it("solo el mes actual o el anterior", async () => {
    await como(A1.uid);
    expect(await falla(`select * from public.grupo_metas_mes($1)`, [mes(3)])).toContain("mes_no_permitido");
    expect(await falla(`select * from public.grupo_metas_mes($1)`, [mes(-1)])).toContain("mes_no_permitido");
    expect(Array.isArray(await q<Meta>(`select * from public.grupo_metas_mes($1)`, [mes(1)]))).toBe(true);
  });

  it("quien no comparte lo ve igual (como la meta común) y ve lo suyo", async () => {
    await como(A6.uid);
    const f = await q<Meta>(`select * from public.grupo_metas_mes()`);
    expect(num(por(f, "ciclismo")!.mi_parte)).toBe(50);
    expect(num(por(f, "ciclismo")!.hecho)).toBe(40.8);
  });
});

describe("el entrenador", () => {
  it("ve el detalle por atleta; un atleta y otro entrenador, no", async () => {
    await como(COACH);
    const d = await q<{ nombre: string; clave: string; referencia: string; lo_real: string; contado: string; excluida: boolean; comparte: boolean }>(
      `select * from public.grupo_metas_detalle($1) where clave = 'ciclismo'`,
      [G],
    );
    expect(d.find((x) => x.nombre.startsWith("Atleta1"))).toMatchObject({ referencia: "10.0", lo_real: "30.0", contado: "13.0", comparte: true });
    expect(d.find((x) => x.nombre.startsWith("Atleta4"))).toMatchObject({ referencia: "4.0", contado: "5.2" });
    // quien no compartía al abrir el mes no está en la foto: ni pesa ni aparece
    expect(d.find((x) => x.nombre.startsWith("Atleta6"))).toBeUndefined();
    await como(A1.uid);
    expect(await falla(`select * from public.grupo_metas_detalle($1)`, [G])).toContain("solo_entrenador");
    await como(COACH2);
    expect(await falla(`select * from public.grupo_metas_detalle($1)`, [G])).toContain("solo_entrenador");
    await como(A1.uid);
    expect(await falla(`select public.grupo_metas_ajustar($1, null, 'ciclismo', 'sin_meta')`, [G])).toContain("solo_entrenador");
    expect(await falla(`select public.grupo_metas_excluir($1, null, $2, true)`, [G, A1.aid])).toContain("solo_entrenador");
  });

  it("descarga ×0,75; el objetivo manual manda; sin meta quita la fila", async () => {
    await como(COACH);
    await q(`select public.grupo_metas_ajustar($1, null, 'ciclismo', 'descarga')`, [G]);
    let f = await q<Meta>(`select * from public.grupo_metas_mes(null, $1)`, [G]);
    expect(num(por(f, "ciclismo")!.objetivo)).toBe(28.4); // 36 × 1,05 × 0,75 = 28,35
    expect(por(f, "ciclismo")!.modo).toBe("descarga");
    await q(`select public.grupo_metas_ajustar($1, null, 'ciclismo', 'auto', 50)`, [G]);
    f = await q<Meta>(`select * from public.grupo_metas_mes(null, $1)`, [G]);
    expect(num(por(f, "ciclismo")!.objetivo)).toBe(50);
    expect(por(f, "ciclismo")!.alcanzada).toBe(false);
    await q(`select public.grupo_metas_ajustar($1, null, 'ciclismo', 'sin_meta')`, [G]);
    // el entrenador la sigue viendo (para reactivarla); el atleta, no
    f = await q<Meta>(`select * from public.grupo_metas_mes(null, $1)`, [G]);
    expect(por(f, "ciclismo")!.modo).toBe("sin_meta");
    await como(A2.uid);
    expect(por(await q<Meta>(`select * from public.grupo_metas_mes()`), "ciclismo")).toBeUndefined();
    await como(COACH);
    await q(`select public.grupo_metas_ajustar($1, null, 'ciclismo', 'auto')`, [G]);
    expect(await falla(`select public.grupo_metas_ajustar($1, null, 'ciclismo', 'otra')`, [G])).toContain("modo_no_valido");
  });

  it("excluir a un atleta, en silencio: ya no pesa ni suma; él sigue viendo lo suyo", async () => {
    await como(COACH);
    await q(`select public.grupo_metas_excluir($1, null, $2, true)`, [G, A1.aid]);
    let f = await q<Meta>(`select * from public.grupo_metas_mes(null, $1)`, [G]);
    expect(num(por(f, "ciclismo")!.objetivo)).toBe(27.3); // (36 - 10) × 1,05
    expect(num(por(f, "ciclismo")!.hecho)).toBe(27.8); // 40,8 - 13
    await como(A1.uid);
    f = await q<Meta>(`select * from public.grupo_metas_mes()`);
    expect(num(por(f, "ciclismo")!.mi_parte)).toBe(30);
    await como(COACH);
    await q(`select public.grupo_metas_excluir($1, null, $2, false)`, [G, A1.aid]);
  });

  it("la foto del mes está congelada; quien retira el permiso sale del objetivo y de lo hecho", async () => {
    await como(A3.uid);
    await q(`select public.grupo_guardar_ajustes(false, false, false, null)`);
    await como(COACH);
    const f = por(await q<Meta>(`select * from public.grupo_metas_mes(null, $1)`, [G]), "ciclismo")!;
    expect(num(f.objetivo)).toBe(27.3); // (36 - 10) × 1,05
    expect(num(f.hecho)).toBe(30.8); // 40,8 - 10
    await como(A3.uid);
    await q(`select public.grupo_guardar_ajustes(true, false, false, 'v1')`);
  });

  it("el récord batido: con un récord previo más bajo el mes lo supera", async () => {
    await q(`update public.grupo_metas_del_mes set record_previo = 40 where group_id = $1 and mes = $2 and clave = 'ciclismo'`, [G, mes(0)]);
    await como(A2.uid);
    const f = await q<Meta>(`select * from public.grupo_metas_mes()`);
    expect(por(f, "ciclismo")!.record_batido).toBe(true);
    expect(num(por(f, "ciclismo")!.record)).toBe(40);
  });
});

describe("nada cruza de grupo", () => {
  it("un atleta de otro grupo no puede pedir las metas de este", async () => {
    await como(P1.uid);
    expect(await falla(`select * from public.grupo_metas_mes(null, $1)`, [G])).toContain("sin_grupo");
  });
});
