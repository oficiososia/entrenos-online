// @vitest-environment node
/**
 * LOS CAMBIOS DEL GRUPO LLEGAN SOLOS (fase 4, decisión 6): `aplicarCambiosDelGrupo`
 * contra un Postgres DE VERDAD en memoria (PGlite) con las migraciones REALES
 * del plan del grupo (20261013200100), la duración y la distancia pedidas y la
 * periodización rediseñada (20261220140000). Solo `cargarParaAplicar` se
 * sustituye (sus lecturas embebidas no las habla el cliente de prueba): se
 * arma con lo que hay en la base en cada llamada, como lo leería la app.
 * Lo que se exige:
 *   · a quien ya recibe el plan le entra lo nuevo y le sale lo quitado, de hoy
 *     en adelante (lo pasado no se crea);
 *   · lo cambiado a mano en ese atleta se respeta;
 *   · al que aún no lo recibe (alta pendiente) no se le escribe nada;
 *   · queda UNA versión con `automatica = true`, sus lotes y, por atleta, lo
 *     que le cambió (lo que lee su aviso);
 *   · si no hay nada nuevo, no se guarda otra versión.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, clienteDe, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { leerAvisosDelGrupo } from "@/lib/temporada/aviso-del-grupo-queries";

import type { FilaDelAtleta } from "./aplicar-plan";
import type { AtletaCargado, DatosParaAplicar, SupabaseLike } from "./plan-del-grupo-queries";

const estado = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("./plan-del-grupo-queries", async (original) => {
  const real = await original<typeof import("./plan-del-grupo-queries")>();
  return { ...real, cargarParaAplicar: vi.fn(async (c: SupabaseLike) => ({ ok: true, data: await datosDe(estado.db as PGlite, c, real) })) };
});

import { aplicarCambiosDelGrupo } from "./plan-del-grupo-escritura";

vi.setConfig(TIEMPOS_PGLITE);

const migracion = (f: string) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", f), "utf8");
const PLAN_DEL_GRUPO = migracion("20261013200100_plan_del_grupo.sql");
const DURACION = migracion("20261016200000_duracion_en_huecos_del_grupo.sql");
const DISTANCIA = migracion("20261025082031_distancia_en_huecos_del_grupo.sql");
const REDISENO = migracion("20261220140000_periodizacion_rediseno.sql");

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const GRUPO = "20000000-0000-0000-0000-000000000001";
const PLAN = "30000000-0000-0000-0000-0000000000a1";
const MESO = "40000000-0000-0000-0000-0000000000b1";
const SEM = "50000000-0000-0000-0000-000000000001";
const LUNES = "2026-12-21";
const HOY = "2026-12-22";
const ANA = "a0000000-0000-0000-0000-00000000000a";
const LUIS = "a0000000-0000-0000-0000-00000000000b";
const PLAN_ANA = "3a000000-0000-0000-0000-00000000000a";
const MESO_ANA = "4a000000-0000-0000-0000-00000000000a";
const SEM_ANA = "5a000000-0000-0000-0000-00000000000a";
const S_PASADO = "60000000-0000-0000-0000-000000000001";
const S_NUEVO = "60000000-0000-0000-0000-000000000002";
const S_SUYO = "60000000-0000-0000-0000-000000000003";
const S_QUITADO = "60000000-0000-0000-0000-000000000004";
const F_SUYA = "70000000-0000-0000-0000-000000000003";
const F_QUITADA = "70000000-0000-0000-0000-000000000004";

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
  session_id uuid,
  custom_description text,
  status text not null default 'planned',
  is_manual_override boolean not null default false,
  scheduled_time time,
  planned_tss numeric,
  planned_duration_s integer,
  planned_distance_m numeric
);
create table public.lotes_automaticos (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null,
  tipo text not null,
  resumen text,
  creadas jsonb, borradas jsonb, rejilla_creada jsonb, rejilla_antes jsonb, sellos_antes jsonb
);
alter table public.workout_assignments add column if not exists marco_editado jsonb;
`;

const CARRERAS = `alter table public.group_plan_slots add column if not exists carrera_id uuid;`;

const DATOS = `
insert into auth.users values ('${COACH}');
insert into public.athletes values ('${ANA}', '${COACH}', 'Ana'), ('${LUIS}', '${COACH}', 'Luis');
insert into public.athlete_groups values ('${GRUPO}', '${COACH}', 'Adarraga');
insert into public.periodizations (id, group_id, name, start_date, end_date) values ('${PLAN}', '${GRUPO}', 'Temporada', '${LUNES}', '2026-12-27');
insert into public.mesocycles (id, periodization_id) values ('${MESO}', '${PLAN}');
insert into public.microcycles (id, mesocycle_id, week_start) values ('${SEM}', '${MESO}', '${LUNES}');
insert into public.group_plan_slots (id, periodization_id, microcycle_id, day_of_week, discipline, titulo) values
  ('${S_PASADO}', '${PLAN}', '${SEM}', 1, 'carrera', 'Carrera Rodaje pasado'),
  ('${S_NUEVO}', '${PLAN}', '${SEM}', 3, 'carrera', 'Rodaje 45'' Z2'),
  ('${S_SUYO}', '${PLAN}', '${SEM}', 4, 'carrera', 'Carrera Series 6x400');
insert into public.group_plan_slots (id, periodization_id, microcycle_id, day_of_week, discipline, titulo, borrado_en) values
  ('${S_QUITADO}', '${PLAN}', '${SEM}', 5, 'carrera', 'Carrera Fartlek', now());
-- Ana recibe el plan: tiene la del jueves cambiada a mano y la del viernes (que el grupo quitó).
insert into public.periodizations (id, athlete_id, group_plan_id, start_date, end_date) values ('${PLAN_ANA}', '${ANA}', '${PLAN}', '${LUNES}', '2026-12-27');
insert into public.mesocycles (id, periodization_id) values ('${MESO_ANA}', '${PLAN_ANA}');
insert into public.microcycles (id, mesocycle_id, week_start) values ('${SEM_ANA}', '${MESO_ANA}', '${LUNES}');
insert into public.workout_assignments (id, microcycle_id, scheduled_date, custom_description, group_slot_id, group_slot_revision) values
  ('${F_SUYA}', '${SEM_ANA}', '2026-12-24', 'Lo suyo: 30'' suave', '${S_SUYO}', 1),
  ('${F_QUITADA}', '${SEM_ANA}', '2026-12-25', E'Carrera\\nFartlek', '${S_QUITADO}', 1);
insert into public.group_slot_overrides (athlete_id, slot_id, tipo, assignment_id, revision_vista) values ('${ANA}', '${S_SUYO}', 'cambiado', '${F_SUYA}', 1);
`;

const PARSERS = { 1082: (x: string) => x, 1700: (x: string) => Number(x) };

/** Lo que leería `cargarParaAplicar`: el grupo, sus sesiones y sus dos atletas (Ana lo recibe; Luis, alta pendiente). */
async function datosDe(db: PGlite, c: SupabaseLike, real: typeof import("./plan-del-grupo-queries")): Promise<DatosParaAplicar> {
  const h = await real.leerHuecosDelGrupo(c, (q) => q.eq("periodization_id", PLAN));
  if (h.error) throw new Error(h.error.message);
  const huecos = (h.data as never[]).map((f) => real.aHueco(f, new Map([[SEM, LUNES]]))!).filter(Boolean);
  const filas: FilaDelAtleta[] = (
    await db.query<Record<string, unknown>>(`select * from public.workout_assignments where microcycle_id = $1 order by scheduled_date`, [SEM_ANA])
  ).rows.map((r) => ({
    id: String(r.id),
    fecha: String(r.scheduled_date),
    microcycleId: String(r.microcycle_id),
    disciplina: "carrera",
    zona: null,
    workoutId: null,
    titulo: (r.custom_description as string | null) ?? null,
    status: r.status as FilaDelAtleta["status"],
    groupSlotId: (r.group_slot_id as string | null) ?? null,
    groupSlotRevision: (r.group_slot_revision as number | null) ?? null,
    duracionS: (r.planned_duration_s as number | null) ?? null,
  }));
  const ov = (
    await db.query<{ slot_id: string; tipo: "quitado" | "cambiado" | "movido"; assignment_id: string | null; revision_vista: number }>(
      `select slot_id, tipo, assignment_id, revision_vista from public.group_slot_overrides where athlete_id = $1`,
      [ANA],
    )
  ).rows;
  const semanas = [{ id: SEM_ANA, weekStart: LUNES, descarga: false }];
  const ana: AtletaCargado = {
    athleteId: ANA,
    nombre: "Ana",
    semanas,
    niveles: {},
    nivelPorDefecto: 6,
    diasDisponibles: null,
    filas,
    overrides: ov.map((o) => ({ slotId: o.slot_id, tipo: o.tipo, assignmentId: o.assignment_id, revisionVista: o.revision_vista })),
    carreras: [],
    destino: { tipo: "vinculado", planId: PLAN_ANA, nombre: "Plan de Ana" },
    semanaIdPorLunes: { [LUNES]: SEM_ANA },
  };
  const luis: AtletaCargado = {
    ...ana,
    athleteId: LUIS,
    nombre: "Luis",
    semanas: [{ id: null, weekStart: LUNES, descarga: false }],
    filas: [],
    overrides: [],
    destino: { tipo: "crear", cicloPropio: null },
    semanaIdPorLunes: {},
  };
  return {
    grupo: { id: GRUPO, nombre: "Adarraga" },
    plan: { id: PLAN, nombre: "Temporada", start_date: LUNES, end_date: "2026-12-27" },
    semanasDelGrupo: [{ id: SEM, weekStart: LUNES, descarga: false }],
    huecos,
    atletas: [ana, luis],
    index: [],
    traducciones: { levelIdByN: new Map(), nByLevelId: new Map(), discCodigoPorId: new Map(), discIdPorCodigo: new Map() },
    revisionDe: Object.fromEntries(huecos.map((x) => [x.id, x.revision])),
  };
}

async function bd(): Promise<PGlite> {
  const db = await pgliteCon([BASE, PLAN_DEL_GRUPO, CARRERAS, DURACION, DISTANCIA, REDISENO, DATOS], PARSERS);
  estado.db = db;
  return db;
}

describe("aplicarCambiosDelGrupo", () => {
  it("le llega solo a quien ya lo recibe: entra lo nuevo, sale lo quitado, lo suyo y lo pasado no se tocan", async () => {
    const db = await bd();
    const c = clienteDe(db);
    const r = await aplicarCambiosDelGrupo(c, PLAN, { hoy: HOY });
    if (!r.ok) throw new Error(r.error);
    expect(r.data).toMatchObject({ atletas: 1, sesiones: 2, errores: [] });

    const deAna = (
      await db.query<{ scheduled_date: string; custom_description: string; group_slot_id: string }>(
        `select scheduled_date, custom_description, group_slot_id from public.workout_assignments where microcycle_id = $1 order by scheduled_date`,
        [SEM_ANA],
      )
    ).rows;
    expect(deAna).toEqual([
      // Con la cabecera de su deporte, como «Aplicar».
      { scheduled_date: "2026-12-23", custom_description: "Carrera\nRodaje 45' Z2", group_slot_id: S_NUEVO },
      { scheduled_date: "2026-12-24", custom_description: "Lo suyo: 30' suave", group_slot_id: S_SUYO },
    ]);
    // A Luis (aún sin el plan del grupo) no se le crea nada.
    expect((await db.query(`select id from public.periodizations where athlete_id = $1`, [LUIS])).rows).toEqual([]);

    const aps = (
      await db.query<{ id: string; version: number; automatica: boolean; resumen: { por_atleta: Array<Record<string, unknown>> } }>(
        `select id, version, automatica, resumen from public.group_plan_applications`,
      )
    ).rows;
    expect(aps).toHaveLength(1);
    expect(aps[0]).toMatchObject({ id: r.data.applicationId, version: 1, automatica: true });
    expect(aps[0]!.resumen.por_atleta.map((p) => [p.athlete_id, p.cambios])).toEqual([
      [
        ANA,
        [
          { huecoId: S_NUEVO, tipo: "entra", fecha: "2026-12-23", titulo: "Rodaje 45' Z2" },
          { huecoId: S_QUITADO, tipo: "sale", fecha: "2026-12-25", titulo: "Fartlek" },
        ],
      ],
    ]);

    // Su aviso lo lee tal cual.
    const avisos = await leerAvisosDelGrupo(c, ANA);
    expect(avisos.map((a) => a.sesiones)).toEqual([2]);
    expect(avisos[0]!.frase).toMatch(/^El grupo cambió 2 sesiones el /);
  });

  it("sin nada nuevo, no guarda otra versión", async () => {
    const db = await bd();
    const c = clienteDe(db);
    const primera = await aplicarCambiosDelGrupo(c, PLAN, { hoy: HOY });
    expect(primera.ok && primera.data.applicationId).toBeTruthy();
    const segunda = await aplicarCambiosDelGrupo(c, PLAN, { hoy: HOY });
    expect(segunda).toEqual({ ok: true, data: { applicationId: null, atletas: 0, sesiones: 0, errores: [] } });
    expect((await db.query(`select id from public.group_plan_applications`)).rows).toHaveLength(1);
  });
});
