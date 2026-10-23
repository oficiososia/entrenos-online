// @vitest-environment node
/**
 * LA TEMPORADA CONTINUA contra un Postgres de verdad en memoria (PGlite,
 * `bd-pglite.ts`): `asegurarSemanas` en el calendario de UN ATLETA — nace el
 * contenedor si no hay, se alarga con semanas vacías y sin bloque, cruza el
 * 1-nov naciendo el de la temporada siguiente, no toca lo que ya hay (ni los
 * bloques ni los entrenos) y no pide confirmar el vínculo con el grupo. El
 * esquema es el de `plan-del-atleta-escritura.test.ts`.
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { borradorEnBlanco, dividirBloque, ponerObjetivo, type BorradorDelMapa } from "@/lib/periodization/mapa-temporada/borrador";
import { TIEMPOS_PGLITE, bdEnMemoria, clienteDe, type ClienteDePrueba } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { crearPlanDelAtleta } from "@/lib/periodization/mapa-temporada/plan-del-atleta-escritura";
import { asegurarSemana, asegurarSemanas, asegurarSemanasDelDuenoDe, duenoDeLaSemana } from "./semanas-del-dueno-escritura";

vi.setConfig(TIEMPOS_PGLITE);

const ANA = "10000000-0000-0000-0000-000000000001";
const GRUPO = "20000000-0000-0000-0000-000000000001";
const PLAN_GRUPO = "30000000-0000-0000-0000-0000000000a1";

const ESQUEMA = `
create table public.athletes (id uuid primary key, first_name text, last_name text, recovery_cycle_weeks int);
create table public.athlete_groups (id uuid primary key, name text not null);
create table public.training_phases (id int primary key, code text not null unique);
insert into public.training_phases values (1,'base'),(2,'especifico'),(3,'pico'),(4,'descarga'),(5,'transicion'),(6,'mantenimiento');
create table public.periodizations (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid references public.athletes(id) on delete cascade,
  group_id uuid references public.athlete_groups(id) on delete cascade,
  group_plan_id uuid references public.periodizations(id) on delete set null,
  name text not null,
  start_date date not null,
  end_date date not null,
  methodology_id uuid,
  recovery_cycle_weeks_override int
);
create table public.mesocycles (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  phase_id int not null references public.training_phases(id),
  start_date date not null,
  end_date date not null,
  order_index smallint not null,
  loading_pattern text,
  coach_block_objective text,
  weekly_hours_target numeric,
  coach_block_mode text,
  coach_limiter_discipline text,
  coach_block_adjusted boolean not null default false,
  check (end_date > start_date)
);
create table public.microcycles (
  id uuid primary key default gen_random_uuid(),
  mesocycle_id uuid not null references public.mesocycles(id) on delete cascade,
  week_start date not null,
  microcycle_type text,
  unique (mesocycle_id, week_start)
);
create table public.workout_assignments (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid not null references public.microcycles(id) on delete cascade,
  scheduled_date date not null,
  custom_description text,
  status text not null default 'planned',
  is_manual_override boolean not null default false
);
create table public.mesocycle_discipline_intent (
  mesocycle_id uuid not null references public.mesocycles(id) on delete cascade,
  discipline_code text not null,
  intent_text text,
  quality_emphasis smallint not null default 0,
  phase_code text,
  focus_zone text,
  load_mode text,
  primary key (mesocycle_id, discipline_code)
);
insert into public.athletes values ('${ANA}', 'Ana', 'Ruiz', 3);
insert into public.athlete_groups values ('${GRUPO}', 'Adarraga');
`;

function ok<T>(r: { ok: true; borrador: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.borrador;
}

/** Dos bloques con nombre (5 semanas + el resto). */
function borradorDeAna(inicio = "2026-10-19", fin = "2027-01-10"): BorradorDelMapa {
  let b = ok(borradorEnBlanco(inicio, fin));
  b = ok(dividirBloque(b, 0, 5));
  b = ok(ponerObjetivo(b, 0, "Base"));
  b = ok(ponerObjetivo(b, 1, "Duatlón"));
  return b;
}

async function filas<T = Record<string, unknown>>(db: PGlite, sql: string): Promise<T[]> {
  return (await db.query<T>(sql)).rows;
}

let db: PGlite;
let sb: ClienteDePrueba;

beforeEach(async () => {
  db = await bdEnMemoria(ESQUEMA);
  sb = clienteDe(db);
});

async function crear(b = borradorDeAna()): Promise<string> {
  const r = await crearPlanDelAtleta(sb, ANA, { borrador: b, nombre: "Ana 26-27" });
  if (!r.ok) throw new Error(r.error);
  return r.data.planId;
}

const ANA_DUENO = { tipo: "atleta" as const, id: ANA };

async function bloques(planId: string) {
  return filas<{ start_date: string; end_date: string; coach_block_objective: string | null; semanas: number }>(
    db,
    `select m.start_date::text, m.end_date::text, m.coach_block_objective,
       (select count(*)::int from microcycles mc where mc.mesocycle_id = m.id) as semanas
     from mesocycles m where m.periodization_id = '${planId}' order by m.order_index`,
  );
}

describe("asegurar semanas en el calendario de un atleta", () => {
  it("sin ningún plan: nace el contenedor de su temporada con esa semana, vacía y sin bloque", async () => {
    const r = await asegurarSemana(sb, ANA_DUENO, "2026-11-12");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toMatchObject({ lunes: "2026-11-09", creada: true });
    const [p] = await filas(db, `select name, start_date::text, end_date::text from periodizations where id = '${r.data.planId}'`);
    expect(p).toEqual({ name: "Ana Ruiz · temporada 26/27", start_date: "2026-11-09", end_date: "2026-11-15" });
    expect(await bloques(r.data.planId)).toEqual([{ start_date: "2026-11-09", end_date: "2026-11-15", coach_block_objective: null, semanas: 1 }]);
  });

  it("tras el fin: alarga con UN bloque en blanco hasta la última pedida, sin tocar los suyos ni sus entrenos", async () => {
    const planId = await crear();
    const [s] = await filas<{ id: string }>(
      db,
      `select mc.id from microcycles mc join mesocycles m on m.id = mc.mesocycle_id where m.periodization_id = '${planId}' and mc.week_start = '2027-01-04'`,
    );
    await db.exec(`insert into workout_assignments (microcycle_id, scheduled_date, custom_description) values ('${s!.id}', '2027-01-05', 'Rodaje')`);
    const antes = await bloques(planId);

    const r = await asegurarSemanas(sb, ANA_DUENO, ["2027-01-20", "2027-02-03"]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.creadas).toBe(4);
    expect(r.data.semanas.map((x) => x.lunes)).toEqual(["2027-01-18", "2027-02-01"]);
    expect(r.data.semanas.every((x) => x.planId === planId)).toBe(true);

    const despues = await bloques(planId);
    expect(despues.slice(0, 2)).toEqual(antes);
    expect(despues[2]).toEqual({ start_date: "2027-01-11", end_date: "2027-02-07", coach_block_objective: null, semanas: 4 });
    const [p] = await filas(db, `select end_date::text from periodizations where id = '${planId}'`);
    expect(p).toEqual({ end_date: "2027-02-07" });
    expect(await filas(db, "select custom_description from workout_assignments")).toEqual([{ custom_description: "Rodaje" }]);
  });

  it("lo que ya existe no se toca: pedirlo otra vez no escribe nada", async () => {
    const planId = await crear();
    const r1 = await asegurarSemanas(sb, ANA_DUENO, ["2027-01-20"]);
    const escritas = sb.escrituras();
    const r2 = await asegurarSemanas(sb, ANA_DUENO, ["2027-01-20", "2026-11-04"]);
    expect(r1.ok && r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) return;
    expect(r2.data.creadas).toBe(0);
    expect(sb.escrituras()).toBe(escritas);
    expect(r2.data.semanas.find((x) => x.lunes === "2027-01-18")!.microcycleId).toBe(r1.data.semanas[0]!.microcycleId);
    expect(r2.data.semanas.every((x) => x.planId === planId)).toBe(true);
  });

  it("antes del inicio, en su temporada: adelanta el inicio con un bloque en blanco delante", async () => {
    const planId = await crear();
    const r = await asegurarSemana(sb, ANA_DUENO, "2026-10-06");
    expect(r.ok).toBe(true);
    const [p] = await filas(db, `select start_date::text from periodizations where id = '${planId}'`);
    expect(p).toEqual({ start_date: "2026-10-05" });
    expect((await bloques(planId))[0]).toEqual({ start_date: "2026-10-05", end_date: "2026-10-18", coach_block_objective: null, semanas: 2 });
  });

  it("al pasar del 31-oct al 1-nov nace el contenedor de la temporada siguiente, sin costura", async () => {
    const planId = await crear(borradorDeAna("2027-02-01", "2027-10-24"));
    const r = await asegurarSemanas(sb, ANA_DUENO, ["2027-10-25", "2027-11-01", "2027-11-08"]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [octubre, n1, n2] = r.data.semanas;
    expect(octubre).toMatchObject({ lunes: "2027-10-25", planId });
    expect(n1!.planId).not.toBe(planId);
    expect(n2!.planId).toBe(n1!.planId);
    const [nuevo] = await filas(db, `select name, start_date::text, end_date::text from periodizations where id = '${n1!.planId}'`);
    expect(nuevo).toEqual({ name: "Ana Ruiz · temporada 27/28", start_date: "2027-11-01", end_date: "2027-11-14" });
  });

  it("su plan viene del de su grupo: alarga sin pedir confirmación, y el vínculo sigue", async () => {
    await db.exec(
      `insert into periodizations (id, group_id, name, start_date, end_date) values ('${PLAN_GRUPO}', '${GRUPO}', 'Adarraga 26-27', '2026-10-19', '2027-01-10')`,
    );
    const planId = await crear();
    await db.exec(`update periodizations set group_plan_id = '${PLAN_GRUPO}' where id = '${planId}'`);
    const r = await asegurarSemana(sb, ANA_DUENO, "2027-01-12");
    expect(r.ok).toBe(true);
    const [p] = await filas(db, `select group_plan_id, end_date::text from periodizations where id = '${planId}'`);
    expect(p).toEqual({ group_plan_id: PLAN_GRUPO, end_date: "2027-01-17" });
  });

  it("sin fechas, nada", async () => {
    expect(await asegurarSemanas(sb, ANA_DUENO, [])).toEqual({ ok: true, data: { semanas: [], creadas: 0 } });
  });
});

describe("asegurar desde una semana (Duplicar semana más allá del fin)", () => {
  it("el dueño sale de la semana, y las que pasan del fin se crean en su calendario", async () => {
    const planId = await crear();
    const [s] = await filas<{ id: string }>(
      db,
      `select mc.id from microcycles mc join mesocycles m on m.id = mc.mesocycle_id where m.periodization_id = '${planId}' order by mc.week_start limit 1`,
    );
    expect(await duenoDeLaSemana(sb, s!.id)).toEqual({ ok: true, data: ANA_DUENO });
    const r = await asegurarSemanasDelDuenoDe(sb, s!.id, ["2027-01-04", "2027-01-11", "2027-01-18"]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.semanas.map((x) => [x.lunes, x.planId])).toEqual([
      ["2027-01-04", planId],
      ["2027-01-11", planId],
      ["2027-01-18", planId],
    ]);
    expect(r.data.creadas).toBe(2);
  });

  it("una semana que no existe no crea nada", async () => {
    const r = await asegurarSemanasDelDuenoDe(sb, "30000000-0000-0000-0000-0000000000ff", ["2026-11-02"]);
    expect(r).toMatchObject({ ok: false });
    expect(await filas(db, "select id from periodizations")).toEqual([]);
  });
});
