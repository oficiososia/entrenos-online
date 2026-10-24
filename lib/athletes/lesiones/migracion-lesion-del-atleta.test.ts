// @vitest-environment node
/**
 * Las migraciones de L7 —20261024130000_lesion_del_atleta_y_dolor.sql y
 * 20261024130100_lesiones_atleta_sin_notes.sql—, ejecutadas DE VERDAD sobre un
 * Postgres en memoria (PGlite) con lo mínimo de lo que tocan y el `auth` de
 * Supabase. Las pruebas cambian de ROL para que manden la RLS y los GRANT.
 *
 * Comprueba: que el atleta lee su lesión por `fn_mis_lesiones()` con su
 * título (20261024190000) y sin `notes`, y no ve las de otro; que tras la segunda ya no puede leer
 * `athlete_injuries` directamente (el entrenador sí); que apunta su dolor
 * solo en sus sesiones y sin «visto»; que al corregirlo no toca de quién es,
 * de qué sesión ni el «visto» del entrenador; y que el entrenador solo marca
 * «visto». Y que las dos son idempotentes.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const leer = (f: string) => readFileSync(path.resolve(__dirname, `../../../supabase/migrations/${f}`), "utf8");
const ADITIVA = leer("20261024130000_lesion_del_atleta_y_dolor.sql");
const SIN_NOTES = leer("20261024130100_lesiones_atleta_sin_notes.sql");
const CON_TITULO = leer("20261024190000_mis_lesiones_con_titulo.sql");

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const ANA_USER = "00000000-0000-0000-0000-0000000000a1";
const EVA_USER = "00000000-0000-0000-0000-0000000000e1";
const ANA = "10000000-0000-0000-0000-000000000001";
const EVA = "10000000-0000-0000-0000-000000000002";
const LESION_ANA = "30000000-0000-0000-0000-000000000001";
const LESION_EVA = "30000000-0000-0000-0000-000000000002";
const SESION_ANA = "40000000-0000-0000-0000-000000000001";
const SESION_EVA = "40000000-0000-0000-0000-000000000002";

const ESQUEMA = `
create role anon; create role authenticated;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public to anon, authenticated;
create function public.set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid);
create function public.fn_athlete_is_self(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p and a.user_id = (select auth.uid()))
$$;
create function public.fn_athlete_managed_by_coach(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p and a.coach_id = (select auth.uid()))
$$;
create table public.athlete_injuries (
  id uuid primary key, athlete_id uuid not null references public.athletes(id),
  body_zone text not null, side text, status text not null, severity text, title text, notes text,
  tejido text, started_on date, resolved_on date, alta_prevista date, etapa_actual_id uuid, nota_para_atleta text,
  created_at timestamptz not null default now(),
  unique (id, athlete_id)
);
-- La sesión, con su atleta directamente (en producción, por su plan).
create table public.workout_assignments (id uuid primary key, athlete_id uuid not null);
create function public.fn_assignment_owned_by_athlete(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from workout_assignments w join athletes a on a.id = w.athlete_id where w.id = p and a.user_id = (select auth.uid()))
$$;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
alter table public.athlete_injuries enable row level security;
create policy athlete_injuries_coach_all on public.athlete_injuries for all to authenticated
  using (public.fn_athlete_managed_by_coach(athlete_id)) with check (public.fn_athlete_managed_by_coach(athlete_id));
create policy athlete_injuries_athlete_read on public.athlete_injuries for select to authenticated
  using (public.fn_athlete_is_self(athlete_id));

insert into auth.users values ('${COACH}'), ('${ANA_USER}'), ('${EVA_USER}');
insert into public.athletes values ('${ANA}', '${COACH}', '${ANA_USER}'), ('${EVA}', '${COACH}', '${EVA_USER}');
insert into public.athlete_injuries (id, athlete_id, body_zone, side, status, title, notes, tejido, nota_para_atleta) values
  ('${LESION_ANA}', '${ANA}', 'rodilla', 'der', 'activa', 'Fractura de estrés', 'NO SE CUIDA', 'hueso', 'Hielo tras la bici'),
  ('${LESION_EVA}', '${EVA}', 'hombro', 'izq', 'activa', 'Hombro', 'privado', 'tendon', null);
insert into public.workout_assignments values ('${SESION_ANA}', '${ANA}'), ('${SESION_EVA}', '${EVA}');
`;

async function como(db: PGlite, sub: string): Promise<void> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub}', false); set role authenticated;`);
}

async function falla(db: PGlite, sql: string, params: unknown[] = []): Promise<boolean> {
  try {
    await db.query(sql, params);
    return false;
  } catch {
    return true;
  }
}

const INSERTAR = "insert into public.injury_reports (athlete_id, injury_id, assignment_id, fecha, tipo, dolor, visto_en) values ($1, $2, $3, '2026-10-24', 'sesion', $4, $5) returning id";

describe("migraciones L7: la lesión del atleta (sin notes) y su dolor", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await pgliteCon([ESQUEMA, ADITIVA, ADITIVA, SIN_NOTES, SIN_NOTES, CON_TITULO, CON_TITULO]);
  });

  it("el atleta lee la suya por fn_mis_lesiones, con su título y sin notes, y no la de otro", async () => {
    await como(db, ANA_USER);
    const r = await db.query<Record<string, unknown>>("select * from public.fn_mis_lesiones()");
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ id: LESION_ANA, body_zone: "rodilla", nota_para_atleta: "Hielo tras la bici", title: "Fractura de estrés" });
    expect(Object.keys(r.rows[0]!)).not.toContain("notes");
  });

  it("ya no lee athlete_injuries directamente; el entrenador sí", async () => {
    await como(db, ANA_USER);
    expect((await db.query("select notes from public.athlete_injuries")).rows).toHaveLength(0);
    await como(db, COACH);
    expect((await db.query("select notes from public.athlete_injuries")).rows).toHaveLength(2);
  });

  it("apunta su dolor solo en sus sesiones, de su lesión y sin «visto»", async () => {
    await como(db, ANA_USER);
    expect(await falla(db, INSERTAR, [ANA, LESION_ANA, SESION_ANA, 4, null])).toBe(false);
    expect(await falla(db, INSERTAR, [ANA, LESION_ANA, SESION_EVA, 4, null])).toBe(true);
    expect(await falla(db, INSERTAR, [EVA, LESION_EVA, SESION_EVA, 4, null])).toBe(true);
    expect(await falla(db, INSERTAR, [ANA, LESION_EVA, null, 4, null])).toBe(true);
    expect(await falla(db, INSERTAR, [ANA, LESION_ANA, null, 4, "2026-10-24T10:00:00Z"])).toBe(true);
    // Una respuesta de cada tipo por sesión.
    expect(await falla(db, INSERTAR, [ANA, LESION_ANA, SESION_ANA, 2, null])).toBe(true);
  });

  it("al corregir, el atleta no toca el «visto» ni la sesión; el entrenador solo marca «visto»", async () => {
    await como(db, ANA_USER);
    const id = (await db.query<{ id: string }>(INSERTAR, [ANA, LESION_ANA, SESION_ANA, 4, null])).rows[0]!.id;
    await db.query("update public.injury_reports set dolor = 2, visto_en = now(), assignment_id = null where id = $1", [id]);
    await db.exec("reset role");
    let fila = (await db.query<Record<string, unknown>>("select dolor, visto_en, assignment_id from public.injury_reports where id = $1", [id])).rows[0]!;
    expect(fila).toMatchObject({ dolor: 2, visto_en: null, assignment_id: SESION_ANA });

    await como(db, COACH);
    expect((await db.query("select id from public.injury_reports")).rows).toHaveLength(1);
    await db.query("update public.injury_reports set visto_en = now(), dolor = 9 where id = $1", [id]);
    await db.exec("reset role");
    fila = (await db.query<Record<string, unknown>>("select dolor, visto_en from public.injury_reports where id = $1", [id])).rows[0]!;
    expect(fila.dolor).toBe(2);
    expect(fila.visto_en).not.toBeNull();

    await como(db, EVA_USER);
    expect((await db.query("select id from public.injury_reports")).rows).toHaveLength(0);
  });
});
