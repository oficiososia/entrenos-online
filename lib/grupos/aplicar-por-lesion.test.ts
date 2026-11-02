// @vitest-environment node
/**
 * «APLICAR» CON UN LESIONADO (gestión de lesiones, L2), contra un Postgres DE
 * VERDAD (PGlite) con las migraciones reales del plan del grupo, de la ficha y
 * de la gestión de lesiones. El «hecho cuando» de la fase:
 *   · grupo de 3 con 1 lesionado: la vista previa enseña su sesión «por
 *     lesión» con lo del grupo y lo adaptado; los otros dos reciben lo del grupo;
 *   · lo aceptado se escribe (el entreno adaptado), queda como SU cambio
 *     (override `cambiado`) y en `injury_adjustments`; y un segundo «Aplicar»
 *     lo RESPETA (no lo pisa);
 *   · sin plan de gestión: conflicto que NO se escribe hasta que decida; y
 *     decidido «Quitar», no se crea nada y queda la lápida;
 *   · si el grupo vuelve a cambiar el hueco, sale el conflicto de siempre.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, clienteDe, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";
import type { CatalogBlockRow } from "@/lib/periodization/resolve-catalog-workout";
import type { AthleteInjuryRow } from "@/lib/athletes/injuries";
import { etapaDesdeEstado } from "@/lib/athletes/lesiones/etapas";
import type { DecisionPorLesion } from "@/lib/athletes/lesiones/por-lesion";
import { planificarAtleta, type FilaDelAtleta, type OverrideDelAtleta } from "./aplicar-plan";
import type { HuecoDelGrupo } from "./hueco";
import { escribirAtleta } from "./plan-del-grupo-escritura";
import { aHueco, leerHuecosDelGrupo, type AtletaCargado, type DatosParaAplicar, type SupabaseLike } from "./plan-del-grupo-queries";

vi.setConfig(TIEMPOS_PGLITE);

const migracion = (f: string) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", f), "utf8");
const PLAN_DEL_GRUPO = migracion("20261013200100_plan_del_grupo.sql");
/** La distancia pedida (20261025082031): «Aplicar» lee y escribe `planned_distance_m`. */
const DISTANCIA = migracion("20261025082031_distancia_en_huecos_del_grupo.sql");
const FICHA = migracion("20260803165059_athlete_injuries_ficha.sql");
const GESTION = migracion("20261022120000_gestion_de_lesiones.sql");

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const GRUPO = "20000000-0000-0000-0000-000000000001";
const PLAN = "30000000-0000-0000-0000-0000000000a1";
const MESO = "40000000-0000-0000-0000-0000000000b1";
const SEM = "50000000-0000-0000-0000-000000000001";
const LUNES = "2026-10-26";
const HOY = "2026-10-22";
const ANA = "a0000000-0000-0000-0000-00000000000a";
const LUIS = "a0000000-0000-0000-0000-00000000000b";
const JAVI = "a0000000-0000-0000-0000-00000000000c";
const ATLETAS = [ANA, LUIS, JAVI] as const;
const planDe = (a: string) => `3${a.slice(1)}`;
const mesoDe = (a: string) => `4${a.slice(1)}`;
const semDe = (a: string) => `5${a.slice(1)}`;
const lesionDe = (a: string) => `6${a.slice(1)}`;
const etapaDe = (a: string) => `7${a.slice(1)}`;

/** Series de carrera Z4 (601) y su equivalente en bici a su nivel (702); rodaje de bici (701). */
const CARRERA_Z4 = 601;
const BICI_Z4 = 702;
const BICI_Z2 = 701;

const BASE = `
create role anon; create role authenticated;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create or replace function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create table public.athletes (id uuid primary key, coach_id uuid not null references auth.users(id), first_name text, user_id uuid);
create table public.athlete_discipline_levels (athlete_id uuid, discipline_id int);
create table public.athlete_groups (id uuid primary key, coach_id uuid not null references auth.users(id), name text not null);
create function public.fn_grupo_del_entrenador(p uuid) returns boolean language sql stable as $$
  select exists (select 1 from public.athlete_groups g where g.id = p and g.coach_id = auth.uid())
$$;
create function public.fn_athlete_managed_by_coach(p uuid) returns boolean language sql stable as $$
  select exists (select 1 from public.athletes a where a.id = p and a.coach_id = auth.uid())
$$;
create function public.fn_athlete_is_self(p uuid) returns boolean language sql stable as $$
  select exists (select 1 from public.athletes a where a.id = p and a.user_id = auth.uid())
$$;
create table public.periodizations (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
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
insert into public.workouts values (${CARRERA_Z4}, '6x1000 Z4'), (${BICI_Z2}, 'Rodaje bici Z2'), (${BICI_Z4}, '5x8'' Z4 bici');
create table public.workout_assignments (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid references public.microcycles(id) on delete cascade,
  scheduled_date date not null,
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
create table public.workout_families (id uuid primary key, name text, discipline_id int);
create table public.carreras (id uuid primary key, nombre text, fecha date);
`;

const CARRERAS = `alter table public.group_plan_slots add column if not exists carrera_id uuid;`;

const DATOS = `
insert into auth.users values ('${COACH}');
insert into public.athletes values ('${ANA}', '${COACH}', 'Ana', null), ('${LUIS}', '${COACH}', 'Luis', null), ('${JAVI}', '${COACH}', 'Javi', null);
insert into public.athlete_groups values ('${GRUPO}', '${COACH}', 'Adarraga');
insert into public.periodizations (id, group_id, name) values ('${PLAN}', '${GRUPO}', 'Temporada');
insert into public.mesocycles (id, periodization_id) values ('${MESO}', '${PLAN}');
insert into public.microcycles (id, mesocycle_id, week_start) values ('${SEM}', '${MESO}', '${LUNES}');
${ATLETAS.map(
  (a) => `
insert into public.periodizations (id, athlete_id, group_plan_id) values ('${planDe(a)}', '${a}', '${PLAN}');
insert into public.mesocycles (id, periodization_id) values ('${mesoDe(a)}', '${planDe(a)}');
insert into public.microcycles (id, mesocycle_id, week_start) values ('${semDe(a)}', '${mesoDe(a)}', '${LUNES}');`,
).join("\n")}
-- Ana y Javi: rodilla, sin carrera (aguda desde el 20-oct). Ana con plan de gestión; Javi sin.
${[ANA, JAVI]
  .map(
    (a) => `
insert into public.athlete_injuries (id, athlete_id, body_zone, side, status, started_on, objetivo_gestion)
  values ('${lesionDe(a)}', '${a}', 'rodilla', 'der', 'activa', '2026-10-20', ${a === ANA ? "'mantener_forma'" : "null"});
insert into public.injury_stages (id, injury_id, athlete_id, orden, etapa, inicio_previsto, inicio_real, restrictions)
  values ('${etapaDe(a)}', '${lesionDe(a)}', '${a}', 1, 'aguda', '2026-10-20', '2026-10-20', '{sin:carrera}');
update public.athlete_injuries set etapa_actual_id = '${etapaDe(a)}' where id = '${lesionDe(a)}';`,
  )
  .join("\n")}
`;

const PARSERS = { 1082: (x: string) => x, 1700: (x: string) => Number(x) };

function bd(): Promise<PGlite> {
  return pgliteCon([BASE, PLAN_DEL_GRUPO, CARRERAS, DISTANCIA, FICHA, GESTION, DATOS], PARSERS);
}

/** Su catálogo: carrera Z4, bici Z2 y bici Z4, todos a su nivel (6). */
const INDEX: CatalogBlockRow[] = [
  { workoutId: CARRERA_Z4, disciplineId: 3, zoneId: 4, zoneCode: "Z4", objectiveId: 1, levelId: 6, estimatedTss: null },
  { workoutId: BICI_Z2, disciplineId: 2, zoneId: 2, zoneCode: "Z2", objectiveId: 1, levelId: 6, estimatedTss: null },
  { workoutId: BICI_Z4, disciplineId: 2, zoneId: 4, zoneCode: "Z4", objectiveId: 1, levelId: 6, estimatedTss: null },
];
const DISC = new Map([
  [1, "natacion"],
  [2, "ciclismo"],
  [3, "carrera"],
]);

function lesionEnMemoria(a: string, objetivo: "mantener_forma" | null): AthleteInjuryRow {
  return {
    id: lesionDe(a),
    athlete_id: a,
    body_zone: "rodilla",
    side: "der",
    status: "activa",
    severity: null,
    title: null,
    notes: null,
    started_on: "2026-10-20",
    resolved_on: null,
    source: "coach",
    created_at: "",
    updated_at: "",
    objetivo_gestion: objetivo,
    etapa_actual_id: etapaDe(a),
    etapas: [{ ...etapaDesdeEstado({ id: etapaDe(a), injuryId: lesionDe(a), status: "activa", started_on: "2026-10-20", resolved_on: null, restrictions: ["sin:carrera"] }) }],
  };
}

async function huecosDelPlan(c: SupabaseLike): Promise<HuecoDelGrupo[]> {
  const r = await leerHuecosDelGrupo(c, (q) => q.eq("periodization_id", PLAN));
  if (r.error) throw new Error(r.error.message);
  return (r.data as never[]).map((f) => aHueco(f, new Map([[SEM, LUNES]]))!);
}

async function filasDe(db: PGlite, atleta: string): Promise<Array<Record<string, unknown>>> {
  return (
    await db.query<Record<string, unknown>>(`select * from public.workout_assignments where microcycle_id = $1 order by scheduled_date`, [semDe(atleta)])
  ).rows;
}

async function atletaCargado(db: PGlite, atleta: string, nombre: string): Promise<AtletaCargado> {
  const filas: FilaDelAtleta[] = (await filasDe(db, atleta)).map((r) => ({
    id: String(r.id),
    fecha: String(r.scheduled_date),
    microcycleId: String(r.microcycle_id),
    disciplina: r.workout_id === CARRERA_Z4 ? "carrera" : "ciclismo",
    zona: "Z4",
    workoutId: (r.workout_id as number | null) ?? null,
    titulo: (r.custom_description as string | null) ?? null,
    status: r.status as FilaDelAtleta["status"],
    groupSlotId: (r.group_slot_id as string | null) ?? null,
    groupSlotRevision: (r.group_slot_revision as number | null) ?? null,
    duracionS: (r.planned_duration_s as number | null) ?? null,
  }));
  const ov = await db.query<{ slot_id: string; tipo: OverrideDelAtleta["tipo"]; assignment_id: string | null; revision_vista: number }>(
    `select slot_id, tipo, assignment_id, revision_vista from public.group_slot_overrides where athlete_id = $1`,
    [atleta],
  );
  const lesion = atleta === ANA ? lesionEnMemoria(ANA, "mantener_forma") : atleta === JAVI ? lesionEnMemoria(JAVI, null) : null;
  return {
    athleteId: atleta,
    nombre,
    semanas: [{ id: semDe(atleta), weekStart: LUNES, descarga: false }],
    niveles: { carrera: 6, ciclismo: 6, natacion: 6 },
    nivelPorDefecto: 6,
    diasDisponibles: null,
    filas,
    overrides: ov.rows.map((o) => ({ slotId: o.slot_id, tipo: o.tipo, assignmentId: o.assignment_id, revisionVista: o.revision_vista })),
    carreras: [],
    destino: { tipo: "vinculado", planId: planDe(atleta), nombre: "Plan" },
    semanaIdPorLunes: { [LUNES]: semDe(atleta) },
    ...(lesion ? { gestion: { lesiones: [lesion], diasDePiscina: null } } : {}),
  };
}

/** «Aplicar» a un atleta con el MISMO planificador y el MISMO escritor que la app. */
async function aplicarA(db: PGlite, atleta: string, nombre: string, porLesion?: Map<string, DecisionPorLesion>) {
  const c = clienteDe(db) as unknown as SupabaseLike;
  const huecos = await huecosDelPlan(c);
  const a = await atletaCargado(db, atleta, nombre);
  const datos = { plan: { id: PLAN, nombre: "Temporada", start_date: LUNES, end_date: LUNES } } as unknown as DatosParaAplicar;
  const plan = planificarAtleta(
    {
      huecos,
      semanasDelGrupo: [{ id: SEM, weekStart: LUNES, descarga: false }],
      atletas: [a],
      index: INDEX,
      niveles: { levelIdByN: new Map([[6, 6]]), nByLevelId: new Map([[6, 6]]) },
      hoy: HOY,
      discCodigoPorId: DISC,
      fases: new Map([[LUNES, { bloque: "especifico", porDisciplina: {}, limitadora: null }]]),
      decisionesPorLesion: porLesion,
    },
    a,
  );
  if (plan.escribe) {
    const r = await escribirAtleta(c, datos, a, plan, null, "test");
    if (!r.ok) throw new Error(r.error);
  }
  return plan;
}

/** Martes: series de carrera Z4 (tipo guardado); jueves: rodaje de bici. */
async function sembrar(db: PGlite): Promise<{ carrera: string; bici: string }> {
  const r = await db.query<{ id: string }>(
    `insert into public.group_plan_slots (periodization_id, microcycle_id, day_of_week, discipline, zone, workout_id, nivel_ref, revision, tipo_sesion)
       values ($1, $2, 2, 'carrera', 'Z4', ${CARRERA_Z4}, 6, 1, 'series'), ($1, $2, 4, 'ciclismo', 'Z2', ${BICI_Z2}, 6, 1, null) returning id, discipline`,
    [PLAN, SEM],
  );
  const rows = r.rows as Array<{ id: string; discipline: string }>;
  return { carrera: rows.find((x) => x.discipline === "carrera")!.id, bici: rows.find((x) => x.discipline === "ciclismo")!.id };
}

describe("«Aplicar» con un lesionado en el grupo", () => {
  it("la vista previa: Ana (con plan) → «por lesión» aceptada; Luis → lo del grupo; Javi (sin plan) → por decidir", async () => {
    const db = await bd();
    const s = await sembrar(db);
    const c = clienteDe(db) as unknown as SupabaseLike;
    const huecos = await huecosDelPlan(c);
    expect(huecos.find((h) => h.id === s.carrera)?.tipoSesion).toBe("series");
    const entrada = {
      huecos,
      semanasDelGrupo: [{ id: SEM, weekStart: LUNES, descarga: false }],
      index: INDEX,
      niveles: { levelIdByN: new Map([[6, 6]]), nByLevelId: new Map([[6, 6]]) },
      hoy: HOY,
      discCodigoPorId: DISC,
      fases: new Map([[LUNES, { bloque: "especifico", porDisciplina: {}, limitadora: null }]]),
    };
    const [ana, luis, javi] = await Promise.all([atletaCargado(db, ANA, "Ana"), atletaCargado(db, LUIS, "Luis"), atletaCargado(db, JAVI, "Javi")]);
    const pa = planificarAtleta({ ...entrada, atletas: [ana] }, ana);
    const pl = planificarAtleta({ ...entrada, atletas: [luis] }, luis);
    const pj = planificarAtleta({ ...entrada, atletas: [javi] }, javi);

    const deAna = pa.acciones.find((x) => x.huecoId === s.carrera)!;
    expect(deAna.tipo).toBe("por_lesion");
    if (deAna.tipo !== "por_lesion") throw new Error();
    expect(deAna.delGrupo.entreno.workoutId).toBe(CARRERA_Z4);
    expect(deAna.ajuste).toMatchObject({ accion: "sustituir", por: { workoutId: BICI_Z4, disciplina: "ciclismo" } });
    expect(deAna.ajuste.porque).toBe(
      "por lesión: rodilla derecha · aguda · series de carrera → series de bici en la misma zona (mantener la forma, bloque específico)",
    );
    expect(deAna.decision).toEqual({ tipo: "aceptar" });
    expect(pa.resumen).toMatchObject({ porLesion: 1, entran: 1 });
    // La bici de Ana no la toca la lesión.
    expect(pa.acciones.find((x) => x.huecoId === s.bici)?.tipo).toBe("crear");

    expect(pl.acciones.map((x) => x.tipo)).toEqual(["crear", "crear"]);

    const deJavi = pj.acciones.find((x) => x.huecoId === s.carrera)!;
    expect(deJavi).toMatchObject({ tipo: "por_lesion", decision: null, escritura: null });
    expect(pj.resumen.porLesionPorDecidir).toBe(1);
  });

  it("lo aceptado se escribe como SU cambio y un segundo «Aplicar» lo RESPETA; si el grupo cambia el hueco, conflicto", async () => {
    const db = await bd();
    const s = await sembrar(db);
    await aplicarA(db, ANA, "Ana");
    const filas = await filasDe(db, ANA);
    expect(filas.map((f) => f.workout_id).sort()).toEqual([BICI_Z2, BICI_Z4]);
    const ov = await db.query<{ tipo: string; revision_vista: number; antes: { workoutId: number } }>(
      "select tipo, revision_vista, antes from public.group_slot_overrides where athlete_id = $1",
      [ANA],
    );
    expect(ov.rows).toEqual([{ tipo: "cambiado", revision_vista: 1, antes: expect.objectContaining({ workoutId: CARRERA_Z4, disciplina: "carrera" }) }]);
    const aj = await db.query<{ accion: string; porque: string; stage_id: string; override_id: string | null }>(
      "select accion, porque, stage_id, override_id from public.injury_adjustments where athlete_id = $1",
      [ANA],
    );
    expect(aj.rows).toHaveLength(1);
    expect(aj.rows[0]).toMatchObject({ accion: "sustituir", stage_id: etapaDe(ANA) });
    expect(aj.rows[0]!.override_id).not.toBeNull();
    expect(aj.rows[0]!.porque).toMatch(/^por lesión: rodilla derecha · aguda/);

    const segunda = await aplicarA(db, ANA, "Ana");
    expect(segunda.acciones.find((x) => x.huecoId === s.carrera)?.tipo).toBe("respetado");
    expect((await filasDe(db, ANA)).map((f) => f.workout_id).sort()).toEqual([BICI_Z2, BICI_Z4]);

    await db.exec(`update public.group_plan_slots set revision = 2 where id = '${s.carrera}'`);
    const tercera = await aplicarA(db, ANA, "Ana");
    expect(tercera.acciones.find((x) => x.huecoId === s.carrera)?.tipo).toBe("conflicto");
  });

  it("sin plan de gestión NO se escribe la carrera; decidido «Quitar», no se crea nada y queda la lápida", async () => {
    const db = await bd();
    const s = await sembrar(db);
    await aplicarA(db, JAVI, "Javi");
    expect((await filasDe(db, JAVI)).map((f) => f.workout_id)).toEqual([BICI_Z2]);
    await aplicarA(db, JAVI, "Javi", new Map([[`${JAVI}:${s.carrera}`, { tipo: "quitar" }]]));
    expect((await filasDe(db, JAVI)).map((f) => f.workout_id)).toEqual([BICI_Z2]);
    const ov = await db.query<{ tipo: string; assignment_id: string | null }>("select tipo, assignment_id from public.group_slot_overrides where athlete_id = $1", [JAVI]);
    expect(ov.rows).toEqual([{ tipo: "quitado", assignment_id: null }]);
    const aj = await db.query<{ accion: string }>("select accion from public.injury_adjustments where athlete_id = $1", [JAVI]);
    expect(aj.rows).toEqual([{ accion: "quitar" }]);
  });

  it("«Como el grupo»: le llega la carrera del grupo, guardada como decisión suya (no se vuelve a adaptar sola)", async () => {
    const db = await bd();
    const s = await sembrar(db);
    await aplicarA(db, ANA, "Ana", new Map([[`${ANA}:${s.carrera}`, { tipo: "sin_adaptar" }]]));
    expect((await filasDe(db, ANA)).map((f) => f.workout_id).sort()).toEqual([CARRERA_Z4, BICI_Z2]);
    const otra = await aplicarA(db, ANA, "Ana");
    expect(otra.acciones.find((x) => x.huecoId === s.carrera)?.tipo).toBe("respetado");
  });
});

describe("«Aplicar» un hueco de TEXTO a un lesionado (29-oct: que elija él)", () => {
  const TEXTO = "Carrera\n12' Z1\n4x30\" Progresivos\n2x(3x100Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n10' suaves";

  async function sembrarTexto(db: PGlite): Promise<string> {
    const r = await db.query<{ id: string }>(
      `insert into public.group_plan_slots (periodization_id, microcycle_id, day_of_week, discipline, titulo, revision)
         values ($1, $2, 3, 'carrera', $3, 1) returning id`,
      [PLAN, SEM, TEXTO],
    );
    return r.rows[0]!.id;
  }

  it("ni con plan de gestión hay una por defecto: no se escribe hasta que elija", async () => {
    const db = await bd();
    const slot = await sembrarTexto(db);
    const plan = await aplicarA(db, ANA, "Ana");
    const a = plan.acciones.find((x) => x.huecoId === slot)!;
    expect(a.tipo).toBe("por_lesion");
    if (a.tipo !== "por_lesion") throw new Error();
    expect(a.ajuste.accion).toBe("elegir");
    // Sin carrera en su etapa: solo su sesión en bici (la recortada no cabe).
    expect(a.ajuste.alternativas.map((x) => x.id)).toEqual(["trasladar", "quitar"]);
    expect(a.decision).toBeNull();
    expect(a.escritura).toBeNull();
    expect(await filasDe(db, ANA)).toHaveLength(0);
  });

  it("lo que elige es lo que se escribe: su sesión en bici, como texto con su cabecera", async () => {
    const db = await bd();
    const slot = await sembrarTexto(db);
    await aplicarA(db, ANA, "Ana", new Map([[`${ANA}:${slot}`, { tipo: "alternativa", id: "trasladar" }]]));
    const filas = await filasDe(db, ANA);
    expect(filas).toHaveLength(1);
    expect(filas[0]!.workout_id).toBeNull();
    // Carrera → bici (investigación del 2-nov, C2): lo suave ×2, la calidad ×1.
    expect(String(filas[0]!.custom_description)).toMatch(/^Ciclismo\n24' Z1\n4x30" Progresivos\n2x\(3x\d+"Z8 r=2'\)R=5'Z1\n2x2'Z6\/2' suaves\n20' suaves$/);
  });
});
