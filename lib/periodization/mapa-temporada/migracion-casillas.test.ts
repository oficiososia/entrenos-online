// @vitest-environment node
/**
 * La migración 20261014163000_mapa_temporada_casillas.sql, ejecutada DE
 * VERDAD sobre un Postgres en memoria (PGlite) con el esquema mínimo que toca
 * (mesocycle_discipline_intent con su política de 20260722120000, el plan que
 * puede ser de un grupo y `fn_mesocycle_managed_by_coach` como la dejó
 * 20261013200100) y el `auth.uid()` de Supabase.
 *
 * Comprueba: que añade las tres columnas de la casilla con su CHECK por
 * deporte, que el entrenador del GRUPO ya puede escribir las casillas de su
 * plan (antes, la política exigía un atleta), que otro entrenador no, que el
 * plan de un atleta sigue igual, y que es idempotente.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "./bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../../supabase/migrations/20261014163000_mapa_temporada_casillas.sql"),
  "utf8",
);

const MIGRACION_VARIAS_ZONAS = readFileSync(
  path.resolve(__dirname, "../../../supabase/migrations/20261017120000_mapa_temporada_varias_zonas.sql"),
  "utf8",
);

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const OTRO = "00000000-0000-0000-0000-0000000000c2";
const ANA = "10000000-0000-0000-0000-000000000001";
const GRUPO = "20000000-0000-0000-0000-000000000001";
const PLAN_GRUPO = "30000000-0000-0000-0000-000000000001";
const PLAN_ANA = "30000000-0000-0000-0000-000000000002";
const MESO_GRUPO = "40000000-0000-0000-0000-000000000001";
const MESO_ANA = "40000000-0000-0000-0000-000000000002";

const ESQUEMA = `
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid);
create table public.athlete_groups (id uuid primary key, coach_id uuid not null, name text not null);
create table public.periodizations (
  id uuid primary key,
  athlete_id uuid references public.athletes(id),
  group_id uuid references public.athlete_groups(id)
);
create table public.mesocycles (id uuid primary key, periodization_id uuid not null references public.periodizations(id) on delete cascade);

create or replace function public.fn_mesocycle_managed_by_coach(p_meso_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (
    select 1 from mesocycles meso
      join periodizations p on p.id = meso.periodization_id
      left join athletes a on a.id = p.athlete_id
      left join athlete_groups g on g.id = p.group_id
    where meso.id = p_meso_id
      and (a.coach_id = (select auth.uid()) or g.coach_id = (select auth.uid()))
  );
$function$;

create table public.mesocycle_discipline_intent (
  mesocycle_id     uuid     not null references public.mesocycles(id) on delete cascade,
  discipline_code  text     not null,
  intent_text      text     null,
  quality_emphasis smallint not null default 0,
  quality_band     text     null,
  updated_at       timestamptz not null default now(),
  primary key (mesocycle_id, discipline_code),
  constraint mdi_discipline_check check (discipline_code in ('natacion','ciclismo','carrera','gimnasio'))
);
alter table public.mesocycle_discipline_intent enable row level security;
create policy "mesocycle_discipline_intent_coach_owner" on public.mesocycle_discipline_intent
  for all to authenticated
  using (exists (select 1 from public.mesocycles ms join public.periodizations p on p.id = ms.periodization_id
                 join public.athletes a on a.id = p.athlete_id
                 where ms.id = mesocycle_discipline_intent.mesocycle_id and a.coach_id = (select auth.uid())))
  with check (exists (select 1 from public.mesocycles ms join public.periodizations p on p.id = ms.periodization_id
                 join public.athletes a on a.id = p.athlete_id
                 where ms.id = mesocycle_discipline_intent.mesocycle_id and a.coach_id = (select auth.uid())));
grant usage on schema public, auth to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function auth.uid() to authenticated;
grant execute on function public.fn_mesocycle_managed_by_coach(uuid) to authenticated;

insert into public.athletes values ('${ANA}', '${COACH}', null);
insert into public.athlete_groups values ('${GRUPO}', '${COACH}', 'Adarraga');
insert into public.periodizations values ('${PLAN_GRUPO}', null, '${GRUPO}'), ('${PLAN_ANA}', '${ANA}', null);
insert into public.mesocycles values ('${MESO_GRUPO}', '${PLAN_GRUPO}'), ('${MESO_ANA}', '${PLAN_ANA}');
`;

async function como(db: PGlite, usuario: string, sql: string): Promise<{ ok: boolean; error?: string; filas: number }> {
  try {
    await db.exec(`select set_config('request.jwt.claim.sub', '${usuario}', false); set role authenticated;`);
    const r = await db.query(sql);
    return { ok: true, filas: r.rows.length || (r.affectedRows ?? 0) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), filas: 0 };
  } finally {
    await db.exec("reset role;");
  }
}

const CASILLA_GRUPO = `insert into public.mesocycle_discipline_intent (mesocycle_id, discipline_code, intent_text, phase_code, focus_zone, load_mode)
  values ('${MESO_GRUPO}', 'carrera', 'series en pista', 'especifico', 'Z5', null) returning mesocycle_id`;

describe("migración 20261014163000 · las casillas del mapa de temporada", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await pgliteCon(ESQUEMA);
  });

  it("ANTES: el entrenador no podía escribir las casillas del plan de su grupo", async () => {
    const r = await como(db, COACH, `insert into public.mesocycle_discipline_intent (mesocycle_id, discipline_code) values ('${MESO_GRUPO}', 'carrera')`);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/row-level security/);
  });

  it("DESPUÉS: el entrenador del grupo sí; otro entrenador no; el plan de un atleta sigue igual", async () => {
    await db.exec(MIGRACION);
    expect((await como(db, COACH, CASILLA_GRUPO)).ok).toBe(true);
    const otro = await como(db, OTRO, CASILLA_GRUPO.replace("'carrera'", "'natacion'"));
    expect(otro.ok).toBe(false);
    const ana = await como(
      db,
      COACH,
      `insert into public.mesocycle_discipline_intent (mesocycle_id, discipline_code, phase_code) values ('${MESO_ANA}', 'gimnasio', 'mxs') returning mesocycle_id`,
    );
    expect(ana.ok).toBe(true);
    expect((await como(db, OTRO, "select * from public.mesocycle_discipline_intent")).filas).toBe(0);
    expect((await como(db, COACH, "select * from public.mesocycle_discipline_intent")).filas).toBe(2);
  });

  it("el CHECK habla el vocabulario de cada deporte", async () => {
    await db.exec(MIGRACION);
    const mal = async (codigo: string, fase: string | null, zona: string | null, carga: string | null) => {
      const v = (x: string | null) => (x == null ? "null" : `'${x}'`);
      try {
        await db.exec(
          `insert into public.mesocycle_discipline_intent (mesocycle_id, discipline_code, phase_code, focus_zone, load_mode)
           values ('${MESO_ANA}', '${codigo}', ${v(fase)}, ${v(zona)}, ${v(carga)})`,
        );
        await db.exec(`delete from public.mesocycle_discipline_intent`);
        return false;
      } catch {
        return true;
      }
    };
    expect(await mal("gimnasio", "mxs", null, null)).toBe(false);
    expect(await mal("gimnasio", "especifico", null, null)).toBe(true);
    expect(await mal("gimnasio", null, "Z5", null)).toBe(true);
    expect(await mal("carrera", "mxs", null, null)).toBe(true);
    expect(await mal("carrera", "mantenimiento", "Z8", "sin_carga")).toBe(false);
    expect(await mal("natacion", null, "Z9", null)).toBe(true);
    expect(await mal("ciclismo", null, null, "mucho")).toBe(true);
  });

  it("es idempotente", async () => {
    await db.exec(MIGRACION);
    await db.exec(MIGRACION);
    expect((await como(db, COACH, CASILLA_GRUPO)).ok).toBe(true);
  });
});

describe("migración 20261017120000 · varias zonas de foco en una casilla", () => {
  const zona = async (db: PGlite, codigo: string, foco: string) => {
    try {
      await db.exec(
        `insert into public.mesocycle_discipline_intent (mesocycle_id, discipline_code, focus_zone) values ('${MESO_ANA}', '${codigo}', '${foco}')`,
      );
      await db.exec(`delete from public.mesocycle_discipline_intent`);
      return true;
    } catch {
      return false;
    }
  };

  it("antes, «Z5,Z7» no cabía; después sí, y una zona sigue valiendo", async () => {
    const db = await pgliteCon(ESQUEMA);
    await db.exec(MIGRACION);
    expect(await zona(db, "carrera", "Z5,Z7")).toBe(false);
    await db.exec(MIGRACION_VARIAS_ZONAS);
    expect(await zona(db, "carrera", "Z5,Z7")).toBe(true);
    expect(await zona(db, "natacion", "Z1,Z2,Z3,Z4,Z5,Z6,Z7,Z8")).toBe(true);
    expect(await zona(db, "carrera", "Z5")).toBe(true);
    expect(await zona(db, "carrera", "Z5,Z9")).toBe(false);
    expect(await zona(db, "carrera", "Z5, Z7")).toBe(false);
    expect(await zona(db, "carrera", "Z5,")).toBe(false);
    expect(await zona(db, "gimnasio", "Z5,Z7")).toBe(false);
    // Idempotente.
    await db.exec(MIGRACION_VARIAS_ZONAS);
    expect(await zona(db, "ciclismo", "Z4,Z6")).toBe(true);
  });
});
