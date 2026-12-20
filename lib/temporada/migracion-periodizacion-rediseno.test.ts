// @vitest-environment node
/**
 * La migración 20261220140000_periodizacion_rediseno.sql (NO aplicada) y su
 * revertir, ejecutadas DE VERDAD sobre un Postgres en memoria (PGlite) con lo
 * mínimo de las tablas que toca y el `auth` de Supabase (`auth.uid()` lee
 * `request.jwt.claim.sub`). Las pruebas de permisos cambian de ROL para que
 * manden la RLS y los GRANT.
 *
 * Comprueba: que las filas de antes no cambian (valores por defecto), los
 * límites (horizonte 1–8, ancla con fecha, instantánea como objeto), que cada
 * entrenador ve y escribe SOLO lo de sus atletas y planes, que una instantánea
 * no se reescribe, que es idempotente en lo que puede serlo y que el revertir
 * la quita limpia.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const sql = (n: string) => readFileSync(path.resolve(__dirname, `../../supabase/migrations/${n}`), "utf8");
const MIGRACION = sql("20261220140000_periodizacion_rediseno.sql");
const REVERTIR = sql("REVERTIR_NO_APLICADA_periodizacion_rediseno.sql");

const ANA = "00000000-0000-0000-0000-0000000000a1";
const LUIS = "00000000-0000-0000-0000-0000000000b2";
const ATLETA = "10000000-0000-0000-0000-000000000001";
const ATLETA_DE_LUIS = "10000000-0000-0000-0000-000000000002";
const PLAN = "30000000-0000-0000-0000-000000000001";
const PLAN_DE_LUIS = "30000000-0000-0000-0000-000000000002";
const APLICACION = "40000000-0000-0000-0000-000000000001";
const CARRERA = "50000000-0000-0000-0000-000000000001";

// Lo mínimo de lo que toca, con las funciones de acceso de siempre.
const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public to anon, authenticated;
create table public.athletes (id uuid primary key, coach_id uuid not null references auth.users(id));
create table public.athlete_groups (id uuid primary key, coach_id uuid not null references auth.users(id));
create table public.carreras (id uuid primary key);
create table public.periodizations (
  id uuid primary key,
  athlete_id uuid references public.athletes(id),
  group_id uuid references public.athlete_groups(id)
);
create table public.workout_assignments (id uuid primary key default gen_random_uuid(), periodization_id uuid references public.periodizations(id));
create table public.group_plan_slots (id uuid primary key default gen_random_uuid(), periodization_id uuid not null references public.periodizations(id));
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
insert into public.athletes values ('${ATLETA}', '${ANA}'), ('${ATLETA_DE_LUIS}', '${LUIS}');
insert into public.carreras values ('${CARRERA}');
insert into public.periodizations (id, athlete_id) values ('${PLAN}', '${ATLETA}'), ('${PLAN_DE_LUIS}', '${ATLETA_DE_LUIS}');
insert into public.workout_assignments (periodization_id) values ('${PLAN}');
insert into public.group_plan_slots (periodization_id) values ('${PLAN}');
insert into public.group_plan_applications (id, periodization_id, version) values ('${APLICACION}', '${PLAN}', 1);
`;

let db: PGlite;

async function como(rol: "anon" | "authenticated" | "postgres", sub: string | null = null): Promise<void> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false);${rol === "postgres" ? "" : ` set role ${rol};`}`);
}

async function falla(q: string): Promise<string> {
  try {
    await db.exec(q);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  throw new Error(`debía fallar: ${q}`);
}

beforeEach(async () => {
  db = await pgliteCon([ESQUEMA, MIGRACION]);
}, 30_000);

describe("migración 20261220140000_periodizacion_rediseno", () => {
  it("lo de antes queda igual: opcional y automática en false, ancla y horizonte vacíos", async () => {
    const r = await db.query<Record<string, unknown>>(`
      select (select opcional from workout_assignments) as wa,
             (select opcional from group_plan_slots) as slot,
             (select automatica from group_plan_applications) as auto,
             (select carrera_ancla_id from periodizations where id = '${PLAN}') as ancla,
             (select horizonte_semanas from periodizations where id = '${PLAN}') as horizonte`);
    expect(r.rows[0]).toEqual({ wa: false, slot: false, auto: false, ancla: null, horizonte: null });
  });

  it("límites: horizonte de 1 a 8, ancla siempre con su fecha, instantánea como objeto", async () => {
    expect(await falla(`update periodizations set horizonte_semanas = 9 where id = '${PLAN}'`)).toMatch(/check/i);
    await db.exec(`update periodizations set horizonte_semanas = 2 where id = '${PLAN}'`);
    expect(await falla(`update periodizations set carrera_ancla_id = '${CARRERA}' where id = '${PLAN}'`)).toMatch(/periodizations_ancla_con_fecha/);
    await db.exec(`update periodizations set carrera_ancla_id = '${CARRERA}', carrera_ancla_fecha = '2027-05-23' where id = '${PLAN}'`);
    // Borrar la carrera suelta el ancla y deja la fecha (la app propone qué hacer).
    await db.exec(`delete from carreras where id = '${CARRERA}'`);
    const r = await db.query<{ ancla: string | null; fecha: string | null }>(
      `select carrera_ancla_id as ancla, carrera_ancla_fecha::text as fecha from periodizations where id = '${PLAN}'`,
    );
    expect(r.rows[0]).toEqual({ ancla: null, fecha: "2027-05-23" });
    await como("authenticated", ANA);
    expect(await falla(`insert into temporada_instantaneas (periodization_id, contenido) values ('${PLAN}', '[]'::jsonb)`)).toMatch(/check/i);
  });

  it("instantáneas: cada uno solo en SUS planes, con su dueño por defecto, y no se reescriben", async () => {
    await como("authenticated", ANA);
    await db.exec(`insert into temporada_instantaneas (periodization_id, contenido) values ('${PLAN}', '{"bloques":[]}'::jsonb)`);
    expect(await falla(`insert into temporada_instantaneas (periodization_id, contenido) values ('${PLAN_DE_LUIS}', '{}'::jsonb)`)).toMatch(
      /row-level security/i,
    );
    expect(await falla(`update temporada_instantaneas set contenido = '{}'::jsonb`)).toMatch(/permission denied/i);
    const suyas = await db.query<{ owner_id: string }>(`select owner_id from temporada_instantaneas`);
    expect(suyas.rows).toEqual([{ owner_id: ANA }]);
    await como("authenticated", LUIS);
    expect((await db.query(`select * from temporada_instantaneas`)).rows).toHaveLength(0);
    await como("anon");
    expect(await falla(`select * from temporada_instantaneas`)).toMatch(/permission denied/i);
  });

  it("avisos vistos: solo de sus atletas; borrar la aplicación los borra", async () => {
    await como("authenticated", ANA);
    await db.exec(`insert into group_plan_avisos_vistos (application_id, athlete_id) values ('${APLICACION}', '${ATLETA}')`);
    expect(
      await falla(`insert into group_plan_avisos_vistos (application_id, athlete_id) values ('${APLICACION}', '${ATLETA_DE_LUIS}')`),
    ).toMatch(/row-level security/i);
    await como("authenticated", LUIS);
    expect((await db.query(`select * from group_plan_avisos_vistos`)).rows).toHaveLength(0);
    await como("postgres");
    await db.exec(`delete from group_plan_applications where id = '${APLICACION}'`);
    expect((await db.query(`select * from group_plan_avisos_vistos`)).rows).toHaveLength(0);
  });

  it("el revertir la quita limpia y se puede volver a aplicar", async () => {
    await db.exec(REVERTIR);
    const cols = await db.query<{ n: number }>(`
      select count(*)::int as n from information_schema.columns
      where table_schema = 'public'
        and column_name in ('opcional', 'automatica', 'carrera_ancla_id', 'carrera_ancla_fecha', 'horizonte_semanas')`);
    expect(cols.rows[0]!.n).toBe(0);
    const tablas = await db.query<{ n: number }>(`
      select count(*)::int as n from information_schema.tables
      where table_schema = 'public' and table_name in ('temporada_instantaneas', 'group_plan_avisos_vistos')`);
    expect(tablas.rows[0]!.n).toBe(0);
    await db.exec(MIGRACION);
    const otra = await db.query<{ opcional: boolean }>(`select opcional from workout_assignments`);
    expect(otra.rows).toEqual([{ opcional: false }]);
  });
});
