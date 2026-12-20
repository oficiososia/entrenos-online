// @vitest-environment node
/**
 * LA SESIÓN OPCIONAL del grupo y del atleta (decisión 15; columnas
 * `group_plan_slots.opcional` y `workout_assignments.opcional` de la migración
 * 20261220150000_periodizacion_rediseno.sql), contra un Postgres DE VERDAD en
 * memoria (PGlite) con las migraciones REALES. Lo que se exige:
 *   · marcar la sesión del grupo la guarda, sube su revisión (solo si cambia)
 *     y se lee en el modelo (`leerHuecosDelGrupo` → `aHueco`);
 *   · «Aplicar» la lleva del hueco a la fila del atleta: el planificador
 *     (`planificarAtleta`) la pone en «crear» y «reemplazar», y la fila que
 *     escribe el ejecutor (`filaDeCrear` / `cambioDeReemplazar`, con
 *     `camposDeOpcional`, la línea que integra la fase 4) la guarda;
 *   · marcar la sesión de un atleta la guarda;
 *   · sin la migración, todo sigue como hoy: se lee sin la columna (nada es
 *     opcional) y marcar devuelve el aviso, sin romper.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, clienteDe, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { camposDeOpcional, MENSAJE_FALTA_OPCIONAL, sinOpcional } from "@/lib/periodization/sesion-opcional";
import { marcarHuecoOpcional, marcarSesionOpcional } from "@/lib/periodization/sesion-opcional-escritura";
import { planificarAtleta, type AtletaParaAplicar, type FilaDelAtleta } from "./aplicar-plan";
import type { HuecoDelGrupo } from "./hueco";
import { cambioDeReemplazar, filaDeCrear } from "./plan-del-grupo-escritura";
import { aHueco, leerHuecosDelGrupo, type SupabaseLike } from "./plan-del-grupo-queries";

vi.setConfig(TIEMPOS_PGLITE);

const migracion = (f: string) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", f), "utf8");
const PLAN_DEL_GRUPO = migracion("20261013200100_plan_del_grupo.sql");
const DURACION = migracion("20261016200000_duracion_en_huecos_del_grupo.sql");
const DISTANCIA = migracion("20261025082031_distancia_en_huecos_del_grupo.sql");
const REDISENO = migracion("20261220150000_periodizacion_rediseno.sql");

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const GRUPO = "20000000-0000-0000-0000-000000000001";
const PLAN = "30000000-0000-0000-0000-0000000000a1";
const MESO = "40000000-0000-0000-0000-0000000000b1";
const SEM = "50000000-0000-0000-0000-000000000001";
const ANA = "a0000000-0000-0000-0000-00000000000a";
const PLAN_ANA = "3a000000-0000-0000-0000-00000000000a";
const MESO_ANA = "4a000000-0000-0000-0000-00000000000a";
const SEM_ANA = "5a000000-0000-0000-0000-00000000000a";
const LUNES = "2026-10-19";
const HOY = "2026-10-16";

/** Lo que las migraciones tocan, con sus nombres reales, y el `auth` de Supabase. */
const BASE = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.athletes (id uuid primary key, coach_id uuid not null references auth.users(id), first_name text);
create table public.athlete_groups (id uuid primary key, coach_id uuid not null references auth.users(id), name text not null);
create table public.carreras (id uuid primary key);
create function public.fn_grupo_del_entrenador(p uuid) returns boolean language sql stable as $$
  select exists (select 1 from public.athlete_groups g where g.id = p and g.coach_id = auth.uid())
$$;
create function public.fn_athlete_managed_by_coach(p uuid) returns boolean language sql stable as $$
  select exists (select 1 from public.athletes a where a.id = p and a.coach_id = auth.uid())
$$;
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
insert into public.workouts values (501, '5x8'' Z4'), (502, '4x10'' Z4');
create table public.workout_assignments (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid references public.microcycles(id) on delete cascade,
  scheduled_date date not null,
  scheduled_time time,
  workout_id integer references public.workouts(id),
  session_id uuid,
  custom_description text,
  status text not null default 'planned',
  is_manual_override boolean not null default false,
  planned_tss numeric,
  planned_duration_s integer,
  planned_distance_m numeric,
  override_warmup_session_id uuid,
  override_cooldown_session_id uuid
);
`;

/** `carrera_id` es de 20261014100000 (carreras compartidas), que aquí no hace falta entera. */
const CARRERAS = `alter table public.group_plan_slots add column if not exists carrera_id uuid;`;

const DATOS = `
insert into auth.users values ('${COACH}');
insert into public.athletes values ('${ANA}', '${COACH}', 'Ana');
insert into public.athlete_groups values ('${GRUPO}', '${COACH}', 'Adarraga');
insert into public.periodizations (id, group_id, name) values ('${PLAN}', '${GRUPO}', 'Temporada');
insert into public.mesocycles (id, periodization_id) values ('${MESO}', '${PLAN}');
insert into public.microcycles (id, mesocycle_id, week_start) values ('${SEM}', '${MESO}', '${LUNES}');
insert into public.periodizations (id, athlete_id, group_plan_id) values ('${PLAN_ANA}', '${ANA}', '${PLAN}');
insert into public.mesocycles (id, periodization_id) values ('${MESO_ANA}', '${PLAN_ANA}');
insert into public.microcycles (id, mesocycle_id, week_start) values ('${SEM_ANA}', '${MESO_ANA}', '${LUNES}');
`;

const PARSERS = { 1082: (x: string) => x, 1700: (x: string) => Number(x) };

function bd(conMigracion: boolean): Promise<PGlite> {
  return pgliteCon(
    [BASE, PLAN_DEL_GRUPO, CARRERAS, DURACION, DISTANCIA, ...(conMigracion ? [REDISENO] : []), DATOS],
    PARSERS,
  );
}

async function sembrarHueco(db: PGlite, revision = 1): Promise<string> {
  const r = await db.query<{ id: string }>(
    `insert into public.group_plan_slots (periodization_id, microcycle_id, day_of_week, discipline, zone, workout_id, revision)
       values ($1, $2, 2, 'ciclismo', 'Z4', 501, $3) returning id`,
    [PLAN, SEM, revision],
  );
  return r.rows[0]!.id;
}

async function huecosDelPlan(c: SupabaseLike): Promise<HuecoDelGrupo[]> {
  const r = await leerHuecosDelGrupo(c, (q) => q.eq("periodization_id", PLAN));
  if (r.error) throw new Error(r.error.message);
  return (r.data as never[]).map((f) => aHueco(f, new Map([[SEM, LUNES]]))!);
}

async function filasDeAna(db: PGlite): Promise<Array<Record<string, unknown>>> {
  return (await db.query<Record<string, unknown>>(`select * from public.workout_assignments where microcycle_id = $1`, [SEM_ANA])).rows;
}

function ana(filas: FilaDelAtleta[] = []): AtletaParaAplicar {
  return {
    athleteId: ANA,
    nombre: "Ana",
    semanas: [{ id: SEM_ANA, weekStart: LUNES, descarga: false }],
    niveles: {},
    nivelPorDefecto: 6,
    diasDisponibles: null,
    filas,
    overrides: [],
    carreras: [],
  };
}

function planificar(huecos: HuecoDelGrupo[], filas: FilaDelAtleta[] = []) {
  return planificarAtleta(
    {
      huecos,
      semanasDelGrupo: [{ id: SEM, weekStart: LUNES, descarga: false }],
      atletas: [ana(filas)],
      index: [],
      niveles: { levelIdByN: new Map(), nByLevelId: new Map() },
      hoy: HOY,
    },
    ana(filas),
  );
}

describe("la sesión opcional (decisión 15)", () => {
  it("marcar la del grupo la guarda y sube la revisión solo si cambia; se lee en el modelo", async () => {
    const db = await bd(true);
    const c = clienteDe(db) as SupabaseLike;
    const id = await sembrarHueco(db);
    expect((await huecosDelPlan(c))[0]).toMatchObject({ id, opcional: false, revision: 1 });

    expect(await marcarHuecoOpcional(c, id, true)).toEqual({ ok: true });
    expect((await huecosDelPlan(c))[0]).toMatchObject({ opcional: true, revision: 2 });

    // Ya estaba: no se toca (subir la revisión reemplazaría a todos al «Aplicar»).
    expect(await marcarHuecoOpcional(c, id, true)).toEqual({ ok: true });
    expect((await huecosDelPlan(c))[0]).toMatchObject({ opcional: true, revision: 2 });

    expect(await marcarHuecoOpcional(c, id, false)).toEqual({ ok: true });
    expect((await huecosDelPlan(c))[0]).toMatchObject({ opcional: false, revision: 3 });
  });

  it("«Aplicar» la lleva del hueco a la fila del atleta: al crear y al reemplazar", async () => {
    const db = await bd(true);
    const c = clienteDe(db) as SupabaseLike;
    const id = await sembrarHueco(db);
    await marcarHuecoOpcional(c, id, true);

    // Crear: la fila nueva llega opcional.
    const crear = planificar(await huecosDelPlan(c)).acciones.find((a) => a.tipo === "crear");
    expect(crear).toMatchObject({ tipo: "crear", opcional: true });
    if (crear?.tipo !== "crear") throw new Error("sin crear");
    await c
      .from("workout_assignments")
      .insert({ ...filaDeCrear(crear, SEM_ANA, null, false), ...camposDeOpcional(crear) });
    const [creada] = await filasDeAna(db);
    expect(creada).toMatchObject({ group_slot_id: id, group_slot_revision: 2, opcional: true });

    // El grupo la desmarca (revisión 3): se reemplaza la MISMA fila, ya no opcional.
    await marcarHuecoOpcional(c, id, false);
    const fila: FilaDelAtleta = {
      id: String(creada!.id),
      fecha: String(creada!.scheduled_date),
      microcycleId: SEM_ANA,
      disciplina: "ciclismo",
      zona: "Z4",
      workoutId: 501,
      titulo: null,
      status: "planned",
      groupSlotId: id,
      groupSlotRevision: 2,
      opcional: true,
    };
    const reemplazar = planificar(await huecosDelPlan(c), [fila]).acciones.find((a) => a.tipo === "reemplazar");
    expect(reemplazar).toMatchObject({ tipo: "reemplazar", assignmentId: fila.id, opcional: false, revision: 3 });
    if (reemplazar?.tipo !== "reemplazar") throw new Error("sin reemplazar");
    await c
      .from("workout_assignments")
      .update({ ...cambioDeReemplazar(reemplazar, SEM_ANA, null, false), ...camposDeOpcional(reemplazar) })
      .eq("id", fila.id);
    const [reemplazada] = await filasDeAna(db);
    expect(reemplazada).toMatchObject({ id: fila.id, group_slot_revision: 3, opcional: false });
  });

  it("marcar la sesión de un atleta la guarda (y una que no existe lo dice)", async () => {
    const db = await bd(true);
    const c = clienteDe(db) as SupabaseLike;
    const r = await db.query<{ id: string }>(
      `insert into public.workout_assignments (microcycle_id, scheduled_date, workout_id) values ($1, '2026-10-20', 501) returning id`,
      [SEM_ANA],
    );
    const id = r.rows[0]!.id;
    expect((await filasDeAna(db))[0]).toMatchObject({ opcional: false });
    expect(await marcarSesionOpcional(c, id, true)).toEqual({ ok: true });
    expect((await filasDeAna(db))[0]).toMatchObject({ opcional: true });
    expect(await marcarSesionOpcional(c, "99999999-0000-0000-0000-000000000000", true)).toEqual({ ok: false, error: "Esa sesión ya no existe." });
  });

  it("sin la migración: se lee sin la columna (nada es opcional, «Aplicar» no la escribe) y marcar avisa sin romper", async () => {
    const db = await bd(false);
    const c = clienteDe(db) as SupabaseLike;
    const id = await sembrarHueco(db);
    const [h] = await huecosDelPlan(c);
    expect(h).toMatchObject({ id, revision: 1 });
    expect(h!.opcional).toBeUndefined();
    expect(sinOpcional(c)).toBe(true);

    const crear = planificar([h!]).acciones.find((a) => a.tipo === "crear");
    if (crear?.tipo !== "crear") throw new Error("sin crear");
    expect(crear).not.toHaveProperty("opcional");
    const { error } = await c.from("workout_assignments").insert({ ...filaDeCrear(crear, SEM_ANA, null, false), ...camposDeOpcional(crear) });
    expect(error).toBeNull();

    const otro = clienteDe(db) as SupabaseLike;
    expect(await marcarHuecoOpcional(otro, id, true)).toEqual({ ok: false, error: MENSAJE_FALTA_OPCIONAL });
    const [fila] = await filasDeAna(db);
    expect(await marcarSesionOpcional(otro, String(fila!.id), true)).toEqual({ ok: false, error: MENSAJE_FALTA_OPCIONAL });
    // El hueco sigue como estaba.
    expect((await db.query<{ revision: number }>(`select revision from public.group_plan_slots where id = $1`, [id])).rows[0]!.revision).toBe(1);
  });
});
