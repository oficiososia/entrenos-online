// @vitest-environment node
/**
 * La migración 20261018190000_semana_tipo_y_tecnica_por_mesociclo.sql,
 * ejecutada DE VERDAD sobre un Postgres en memoria (PGlite) con el esquema
 * mínimo que toca (`mesocycles` del plan que puede ser de un grupo,
 * `disciplines` y `fn_mesocycle_managed_by_coach` como la dejó
 * 20261013200100) y el `auth.uid()` de Supabase.
 *
 * Comprueba lo de la TÉCNICA por mesociclo: las dos columnas de `mesocycles`
 * (la marca, falsa por defecto, y la técnica, nula = hereda); que es
 * idempotente; y que el código, contra los errores REALES de Postgres, lee y
 * guarda sin ella (todos heredan, guardar lo dice) y con ella. La tabla de la
 * MINI SEMANA (`mesocycle_week_sessions`) se prueba en
 * lib/periodization/mini-semana-migracion.test.ts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, bdEnMemoria, clienteDe } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { MENSAJE_POR_MESOCICLO_PENDIENTE, guardarTecnicaDelMesociclo, leerMesociclosDelPlan } from "./por-mesociclo-queries";

vi.setConfig(TIEMPOS_PGLITE);

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261018190000_semana_tipo_y_tecnica_por_mesociclo.sql"),
  "utf8",
);

const COACH = "00000000-0000-0000-0000-00000000c0ac";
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
create table public.athletes (id uuid primary key, coach_id uuid not null);
create table public.athlete_groups (id uuid primary key, coach_id uuid not null, name text not null);
create table public.periodizations (
  id uuid primary key,
  athlete_id uuid references public.athletes(id),
  group_id uuid references public.athlete_groups(id)
);
create table public.mesocycles (
  id uuid primary key,
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  order_index integer not null,
  start_date date not null,
  end_date date not null,
  coach_block_objective text
);
create table public.disciplines (id smallint primary key, code text not null unique);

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

grant usage on schema public, auth to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
grant execute on function auth.uid() to authenticated;
grant execute on function public.fn_mesocycle_managed_by_coach(uuid) to authenticated;

insert into public.disciplines values (1, 'natacion'), (2, 'ciclismo'), (3, 'carrera');
insert into public.athletes values ('${ANA}', '${COACH}');
insert into public.athlete_groups values ('${GRUPO}', '${COACH}', 'Adarraga');
insert into public.periodizations values ('${PLAN_GRUPO}', null, '${GRUPO}'), ('${PLAN_ANA}', '${ANA}', null);
insert into public.mesocycles values
  ('${MESO_GRUPO}', '${PLAN_GRUPO}', 0, '2026-10-05', '2026-11-01', null),
  ('${MESO_ANA}', '${PLAN_ANA}', 0, '2026-10-05', '2026-11-01', null);
`;

describe("migración 20261018190000 · semana tipo y técnica por mesociclo", () => {
  it("añade la marca (falsa) y la técnica (nula) a los mesociclos que ya había", async () => {
    const db = await bdEnMemoria(ESQUEMA);
    await db.exec(MIGRACION);
    const r = await db.query<{ semana_tipo_propia: boolean; tecnica_natacion: unknown }>(
      `select semana_tipo_propia, tecnica_natacion from public.mesocycles order by id`,
    );
    expect(r.rows).toEqual([
      { semana_tipo_propia: false, tecnica_natacion: null },
      { semana_tipo_propia: false, tecnica_natacion: null },
    ]);
  });

  it("es idempotente", async () => {
    const db = await bdEnMemoria(ESQUEMA);
    await db.exec(MIGRACION);
    await db.query(`update public.mesocycles set tecnica_natacion = '{"carencias": ["patada"], "nota": null}'::jsonb where id = '${MESO_GRUPO}'`);
    await db.exec(MIGRACION);
    const r = await db.query<{ tecnica_natacion: unknown }>(`select tecnica_natacion from public.mesocycles where id = '${MESO_GRUPO}'`);
    expect(r.rows[0]!.tecnica_natacion).toEqual({ carencias: ["patada"], nota: null });
  });

  it("el código SIN la migración: todos heredan y guardar dice que falta; CON ella, guarda en ese mesociclo", async () => {
    const db = await bdEnMemoria(ESQUEMA);
    const cliente = clienteDe(db);
    const antes = await leerMesociclosDelPlan(cliente, PLAN_GRUPO);
    expect(antes).toMatchObject({ estado: "ok", pendiente: true });
    const destino = { grupoId: GRUPO, planId: PLAN_GRUPO, mesocicloId: MESO_GRUPO };
    expect(await guardarTecnicaDelMesociclo(cliente, { ...destino, entrada: { carencias: ["patada"], nota: "" } })).toEqual({
      ok: false,
      error: MENSAJE_POR_MESOCICLO_PENDIENTE,
    });

    await db.exec(MIGRACION);
    expect(await guardarTecnicaDelMesociclo(cliente, { ...destino, entrada: { carencias: ["patada"], nota: "" } })).toMatchObject({ ok: true });
    const despues = await leerMesociclosDelPlan(cliente, PLAN_GRUPO);
    expect(despues).toMatchObject({ estado: "ok", pendiente: false });
    if (despues.estado === "ok") expect(despues.mesos[0]!.tecnica).toEqual({ valor: { carencias: ["patada"], nota: null } });
  });
});
