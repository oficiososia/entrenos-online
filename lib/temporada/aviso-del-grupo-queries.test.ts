// @vitest-environment node
/**
 * El aviso del grupo y la aplicación automática (fase 4) contra un Postgres DE
 * VERDAD en memoria (PGlite), con las migraciones REALES del plan del grupo
 * (20261013200100) y de la periodización rediseñada (20261220150000) encima de
 * lo mínimo que tocan. Lo que se exige:
 *   · la versión automática se guarda con `automatica = true` y la manual
 *     como siempre, con la versión siguiente;
 *   · la aplicación automática se apaga sola sin la migración, y no hace nada
 *     si ningún atleta recibe el plan;
 *   · el aviso lee solo lo automático, sin deshacer, reciente y de los planes
 *     de grupo que recibe ESE atleta; «Entendido» lo quita y repetirlo no
 *     falla;
 *   · SIN la migración: no hay avisos y «Entendido» no hace nada, sin error.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, clienteDe, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { abrirAplicacion, aplicarCambiosDelGrupo, atletasQueRecibenElPlan, planDeLaSesionDelGrupo } from "@/lib/grupos/plan-del-grupo-escritura";

import { leerAvisosDelGrupo, marcarAvisosVistos } from "./aviso-del-grupo-queries";

vi.setConfig(TIEMPOS_PGLITE);

const migracion = (f: string) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", f), "utf8");
const PLAN_DEL_GRUPO = migracion("20261013200100_plan_del_grupo.sql");
const REDISENO = migracion("20261220150000_periodizacion_rediseno.sql");

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const GRUPO = "20000000-0000-0000-0000-000000000001";
const PLAN = "30000000-0000-0000-0000-0000000000a1";
const OTRO_PLAN = "30000000-0000-0000-0000-0000000000a2";
const MESO = "40000000-0000-0000-0000-0000000000b1";
const SEM = "50000000-0000-0000-0000-000000000001";
const ANA = "a0000000-0000-0000-0000-00000000000a";
const LUIS = "a0000000-0000-0000-0000-00000000000b";
const PLAN_ANA = "3a000000-0000-0000-0000-00000000000a";
const PLAN_LUIS = "3a000000-0000-0000-0000-00000000000b";
const SLOT = "60000000-0000-0000-0000-000000000001";
const AHORA = new Date("2026-12-20T18:00:00Z");

/** Lo que las migraciones tocan, con sus nombres reales, y el `auth` de Supabase. */
const BASE = `
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.athletes (id uuid primary key, coach_id uuid not null references auth.users(id), first_name text);
create table public.athlete_groups (id uuid primary key, coach_id uuid not null references auth.users(id), name text not null);
create function public.fn_grupo_del_entrenador(p uuid) returns boolean language sql stable as $$
  select exists (select 1 from public.athlete_groups g where g.id = p and g.coach_id = auth.uid())
$$;
create function public.fn_athlete_managed_by_coach(p uuid) returns boolean language sql stable as $$
  select exists (select 1 from public.athletes a where a.id = p and a.coach_id = auth.uid())
$$;
create table public.carreras (id uuid primary key);
create table public.periodizations (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid references public.athletes(id) on delete cascade,
  name text not null default 'Plan',
  start_date date,
  end_date date
);
create table public.mesocycles (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  phase_id integer not null default 1,
  order_index integer not null default 0
);
create table public.microcycles (
  id uuid primary key default gen_random_uuid(),
  mesocycle_id uuid not null references public.mesocycles(id) on delete cascade,
  week_start date not null,
  microcycle_type text
);
create table public.workouts (id integer primary key, description text);
create table public.workout_assignments (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid references public.microcycles(id) on delete cascade,
  scheduled_date date not null,
  workout_id integer references public.workouts(id),
  status text not null default 'planned'
);
`;

const DATOS = `
insert into auth.users values ('${COACH}');
insert into public.athletes values ('${ANA}', '${COACH}', 'Ana'), ('${LUIS}', '${COACH}', 'Luis');
insert into public.athlete_groups values ('${GRUPO}', '${COACH}', 'Adarraga');
insert into public.periodizations (id, group_id, name) values ('${PLAN}', '${GRUPO}', 'Temporada'), ('${OTRO_PLAN}', '${GRUPO}', 'La de antes');
insert into public.mesocycles (id, periodization_id) values ('${MESO}', '${PLAN}');
insert into public.microcycles (id, mesocycle_id, week_start) values ('${SEM}', '${MESO}', '2026-12-21');
insert into public.group_plan_slots (id, periodization_id, microcycle_id, day_of_week, discipline, titulo) values ('${SLOT}', '${PLAN}', '${SEM}', 2, 'carrera', 'Rodaje');
-- Ana recibe el plan del grupo; Luis tiene su plan suelto.
insert into public.periodizations (id, athlete_id, group_plan_id) values ('${PLAN_ANA}', '${ANA}', '${PLAN}');
insert into public.periodizations (id, athlete_id) values ('${PLAN_LUIS}', '${LUIS}');
`;

const PARSERS = { 1082: (x: string) => x };

function bd(conMigracion: boolean): Promise<PGlite> {
  return pgliteCon([BASE, PLAN_DEL_GRUPO, ...(conMigracion ? [REDISENO] : []), DATOS], PARSERS);
}

const resumenDe = (atleta: string, cambios: unknown[]) => JSON.stringify({ frase: "x", por_atleta: [{ athlete_id: atleta, entran: 1, cambian: 0, quitan: 0, cambios }] });

async function aplicacion(
  db: PGlite,
  o: { id: string; version: number; plan?: string; automatica?: boolean; creado: string; deshecho?: boolean; resumen: string },
): Promise<void> {
  await db.query(
    `insert into public.group_plan_applications (id, periodization_id, version, automatica, creado_en, deshecho_en, resumen)
     values ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [o.id, o.plan ?? PLAN, o.version, o.automatica ?? true, o.creado, o.deshecho ? o.creado : null, o.resumen],
  );
}

const ap = (n: number) => `70000000-0000-0000-0000-00000000000${n}`;

describe("la aplicación automática contra Postgres", () => {
  it("la versión automática lleva automatica = true; la manual, como siempre; las dos con la versión siguiente", async () => {
    const db = await bd(true);
    const c = clienteDe(db);
    const manual = await abrirAplicacion(c, PLAN, "1 atleta", false);
    const auto = await abrirAplicacion(c, PLAN, "1 atleta", true);
    expect(manual.ok && auto.ok).toBe(true);
    const filas = (
      await db.query<{ version: number; automatica: boolean; frase: string }>(
        `select version, automatica, resumen->>'frase' as frase from public.group_plan_applications order by version`,
      )
    ).rows;
    expect(filas).toEqual([
      { version: 1, automatica: false, frase: "1 atleta" },
      { version: 2, automatica: true, frase: "1 atleta" },
    ]);
  });

  it("sin la migración la manual se guarda igual y la automática se apaga sin escribir nada", async () => {
    const db = await bd(false);
    const c = clienteDe(db);
    expect((await abrirAplicacion(c, PLAN, "x", false)).ok).toBe(true);
    const antes = c.escrituras();
    const r = await aplicarCambiosDelGrupo(c, PLAN, { hoy: "2026-12-20" });
    expect(r).toEqual({ ok: true, data: { applicationId: null, atletas: 0, sesiones: 0, errores: [] } });
    expect(c.escrituras()).toBe(antes);
  });

  it("si nadie recibe el plan no hay nada que aplicar; quién lo recibe y de qué plan es una sesión", async () => {
    const db = await bd(true);
    const c = clienteDe(db);
    expect(await atletasQueRecibenElPlan(c, PLAN)).toEqual([ANA]);
    expect(await atletasQueRecibenElPlan(c, OTRO_PLAN)).toEqual([]);
    expect(await aplicarCambiosDelGrupo(c, OTRO_PLAN, { hoy: "2026-12-20" })).toEqual({
      ok: true,
      data: { applicationId: null, atletas: 0, sesiones: 0, errores: [] },
    });
    expect(c.escrituras()).toBe(0);
    expect(await planDeLaSesionDelGrupo(c, SLOT)).toBe(PLAN);
    await db.exec(`update public.group_plan_slots set borrado_en = now() where id = '${SLOT}'`);
    expect(await planDeLaSesionDelGrupo(c, SLOT)).toBe(PLAN);
  });
});

describe("el aviso del grupo contra Postgres", () => {
  it("lee solo lo automático, sin deshacer, reciente y de los planes que recibe; «Entendido» lo quita", async () => {
    const db = await bd(true);
    const c = clienteDe(db);
    const cambio = (huecoId: string, tipo: string) => ({ huecoId, tipo, fecha: "2026-12-22", titulo: `Sesión ${huecoId}` });
    await aplicacion(db, { id: ap(1), version: 1, creado: "2026-12-20T09:00:00Z", resumen: resumenDe(ANA, [cambio("h1", "cambia"), cambio("h2", "entra")]) });
    await aplicacion(db, { id: ap(2), version: 2, creado: "2026-12-20T10:00:00Z", resumen: resumenDe(ANA, [cambio("h3", "sale")]) });
    // No avisan: la manual, la deshecha, la de hace dos meses y la de otro plan que ella no recibe.
    await aplicacion(db, { id: ap(3), version: 3, automatica: false, creado: "2026-12-20T11:00:00Z", resumen: resumenDe(ANA, [cambio("h4", "entra")]) });
    await aplicacion(db, { id: ap(4), version: 4, deshecho: true, creado: "2026-12-20T12:00:00Z", resumen: resumenDe(ANA, [cambio("h5", "entra")]) });
    await aplicacion(db, { id: ap(5), version: 5, creado: "2026-10-01T12:00:00Z", resumen: resumenDe(ANA, [cambio("h6", "entra")]) });
    await aplicacion(db, { id: ap(6), version: 1, plan: OTRO_PLAN, creado: "2026-12-20T12:00:00Z", resumen: resumenDe(ANA, [cambio("h7", "entra")]) });

    const avisos = await leerAvisosDelGrupo(c, ANA, AHORA);
    expect(avisos.map((a) => [a.frase, a.aplicaciones])).toEqual([["El grupo cambió 3 sesiones el 20-dic", [ap(1), ap(2)]]]);
    expect(avisos[0]!.cambios.map((x) => `${x.huecoId}:${x.tipo}`)).toEqual(["h1:cambia", "h2:entra", "h3:sale"]);
    // Luis no recibe el plan: nada.
    expect(await leerAvisosDelGrupo(c, LUIS, AHORA)).toEqual([]);

    expect(await marcarAvisosVistos(c, ANA, avisos[0]!.aplicaciones)).toEqual({ ok: true });
    expect(await marcarAvisosVistos(c, ANA, [ap(1)])).toEqual({ ok: true });
    expect(await leerAvisosDelGrupo(c, ANA, AHORA)).toEqual([]);
    expect((await db.query(`select * from public.group_plan_avisos_vistos`)).rows).toHaveLength(2);
  });

  it("sin la migración: sin avisos y «Entendido» no hace nada, sin error", async () => {
    const db = await bd(false);
    const c = clienteDe(db);
    await db.query(
      `insert into public.group_plan_applications (id, periodization_id, version, resumen) values ($1, $2, 1, $3::jsonb)`,
      [ap(1), PLAN, resumenDe(ANA, [{ huecoId: "h1", tipo: "entra", fecha: "2026-12-22", titulo: null }])],
    );
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await leerAvisosDelGrupo(c, ANA, AHORA)).toEqual([]);
    expect(await marcarAvisosVistos(c, ANA, [ap(1)])).toEqual({ ok: true });
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
