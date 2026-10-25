// @vitest-environment node
/**
 * LA DISTANCIA PEDIDA en los huecos del grupo (migración
 * 20261025082031_distancia_en_huecos_del_grupo.sql), contra un Postgres DE
 * VERDAD en memoria (PGlite) con las migraciones REALES. Lo que se exige:
 *   · «Poner» con distancia la guarda y se lee en el modelo;
 *   · «Aplicar» la lleva a `planned_distance_m` de cada atleta (crear y
 *     reemplazar), y una fila al día sin ella se completa;
 *   · la migración es idempotente.
 * («Duplicar» la copia: `duplicar-huecos.test.ts`; la importación de TP la
 * trae: `lib/importacion-tp/comun-al-grupo.test.ts`.)
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, clienteDe, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { planificarAtleta, type FilaDelAtleta, type OverrideDelAtleta } from "./aplicar-plan";
import type { HuecoDelGrupo } from "./hueco";
import { cambiarHueco, escribirAtleta, ponerHueco } from "./plan-del-grupo-escritura";
import {
  aHueco,
  leerHuecosDelGrupo,
  type AtletaCargado,
  type DatosParaAplicar,
  type SupabaseLike,
} from "./plan-del-grupo-queries";

vi.setConfig(TIEMPOS_PGLITE);

const migracion = (f: string) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", f), "utf8");
const PLAN_DEL_GRUPO = migracion("20261013200100_plan_del_grupo.sql");
const MIGRACION = migracion("20261016200000_duracion_en_huecos_del_grupo.sql");
const DISTANCIA = migracion("20261025082031_distancia_en_huecos_del_grupo.sql");

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const GRUPO = "20000000-0000-0000-0000-000000000001";
const PLAN = "30000000-0000-0000-0000-0000000000a1";
const MESO = "40000000-0000-0000-0000-0000000000b1";
const SEM = "50000000-0000-0000-0000-000000000001";
const LUNES = "2026-10-19";
const HOY = "2026-10-16";
const ANA = "a0000000-0000-0000-0000-00000000000a";
const LUIS = "a0000000-0000-0000-0000-00000000000b";
const JAVI = "a0000000-0000-0000-0000-00000000000c";
const ATLETAS = [ANA, LUIS, JAVI] as const;
const planDe = (a: string) => `3${a.slice(1)}`;
const mesoDe = (a: string) => `4${a.slice(1)}`;
const semDe = (a: string) => `5${a.slice(1)}`;

/** Lo que las dos migraciones tocan, con sus nombres reales, y el `auth` de Supabase. */
const BASE = `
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
insert into public.workouts values (501, '5x8'' Z4'), (502, '4x10'' Z4');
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
`;

/** `carrera_id` es de 20261014100000 (carreras compartidas), que aquí no hace falta entera. */
const CARRERAS = `alter table public.group_plan_slots add column if not exists carrera_id uuid;`;

const DATOS = `
insert into auth.users values ('${COACH}');
insert into public.athletes values ('${ANA}', '${COACH}', 'Ana'), ('${LUIS}', '${COACH}', 'Luis'), ('${JAVI}', '${COACH}', 'Javi');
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
`;

const PARSERS = { 1082: (x: string) => x, 1700: (x: string) => Number(x) };

function bd(conMigracion: boolean): Promise<PGlite> {
  return pgliteCon([BASE, PLAN_DEL_GRUPO, CARRERAS, MIGRACION, ...(conMigracion ? [DISTANCIA] : []), DATOS], PARSERS);
}

/**
 * El cliente de prueba, con la única lectura embebida que estas escrituras
 * hacen (`semanaDelPlan`: `microcycles` con `mesocycles ( periodization_id )`)
 * respondida por un join de verdad.
 */
function cliente(db: PGlite): SupabaseLike {
  const base = clienteDe(db);
  return {
    from(tabla: string) {
      const q = base.from(tabla);
      if (tabla !== "microcycles") return q;
      return {
        select(cols: string, opts?: unknown) {
          if (!cols.includes("(")) return q.select(cols, opts as never);
          let id = "";
          const embebida = {
            eq: (_c: string, v: string) => ((id = v), embebida),
            maybeSingle: async () => {
              const r = await db.query<{ id: string; mesocycles: { periodization_id: string } }>(
                `select m.id, json_build_object('periodization_id', me.periodization_id) as mesocycles
                   from public.microcycles m join public.mesocycles me on me.id = m.mesocycle_id where m.id = $1`,
                [id],
              );
              return { data: r.rows[0] ?? null, error: null };
            },
          };
          return embebida;
        },
      };
    },
  };
}

async function hueco(db: PGlite, id: string) {
  return (
    await db.query<Record<string, unknown>>(`select * from public.group_plan_slots where id = $1`, [id])
  ).rows[0]!;
}

async function huecosDelPlan(c: SupabaseLike): Promise<HuecoDelGrupo[]> {
  const r = await leerHuecosDelGrupo(c, (q) => q.eq("periodization_id", PLAN));
  if (r.error) throw new Error(r.error.message);
  return (r.data as never[]).map((f) => aHueco(f, new Map([[SEM, LUNES]]))!);
}

async function filasDe(db: PGlite, atleta: string): Promise<Array<Record<string, unknown>>> {
  return (
    await db.query<Record<string, unknown>>(`select * from public.workout_assignments where microcycle_id = $1 order by scheduled_date`, [
      semDe(atleta),
    ])
  ).rows;
}

/** El atleta como lo carga `cargarParaAplicar` (su plan ya vinculado al del grupo). */
async function atletaCargado(db: PGlite, atleta: string, nombre: string): Promise<AtletaCargado> {
  const filas: FilaDelAtleta[] = (await filasDe(db, atleta)).map((r) => ({
    id: String(r.id),
    fecha: String(r.scheduled_date),
    microcycleId: String(r.microcycle_id),
    disciplina: "ciclismo",
    zona: "Z4",
    workoutId: (r.workout_id as number | null) ?? null,
    titulo: (r.custom_description as string | null) ?? null,
    status: r.status as FilaDelAtleta["status"],
    groupSlotId: (r.group_slot_id as string | null) ?? null,
    groupSlotRevision: (r.group_slot_revision as number | null) ?? null,
    duracionS: (r.planned_duration_s as number | null) ?? null,
    distanciaM: r.planned_distance_m != null ? Number(r.planned_distance_m) : null,
  }));
  const ov = await db.query<{ slot_id: string; tipo: OverrideDelAtleta["tipo"]; assignment_id: string | null; revision_vista: number }>(
    `select slot_id, tipo, assignment_id, revision_vista from public.group_slot_overrides where athlete_id = $1`,
    [atleta],
  );
  return {
    athleteId: atleta,
    nombre,
    semanas: [{ id: semDe(atleta), weekStart: LUNES, descarga: false }],
    niveles: {},
    nivelPorDefecto: 6,
    diasDisponibles: null,
    filas,
    overrides: ov.rows.map((o) => ({ slotId: o.slot_id, tipo: o.tipo, assignmentId: o.assignment_id, revisionVista: o.revision_vista })),
    carreras: [],
    destino: { tipo: "vinculado", planId: planDe(atleta), nombre: "Plan" },
    semanaIdPorLunes: { [LUNES]: semDe(atleta) },
  };
}

/** «Aplicar» a un atleta: el MISMO planificador y el MISMO escritor que la app. */
async function aplicarA(db: PGlite, c: SupabaseLike, atleta: string, nombre: string) {
  const huecos = await huecosDelPlan(c);
  const a = await atletaCargado(db, atleta, nombre);
  const datos = { plan: { id: PLAN, nombre: "Temporada", start_date: LUNES, end_date: LUNES } } as unknown as DatosParaAplicar;
  const plan = planificarAtleta(
    {
      huecos,
      semanasDelGrupo: [{ id: SEM, weekStart: LUNES, descarga: false }],
      atletas: [a],
      index: [],
      niveles: { levelIdByN: new Map(), nByLevelId: new Map() },
      hoy: HOY,
    },
    a,
  );
  const r = await escribirAtleta(c, datos, a, plan, null, "test");
  if (!r.ok) throw new Error(r.error);
  return plan;
}

async function sembrarHueco(db: PGlite, distancia: number | null, revision = 1): Promise<string> {
  const r = await db.query<{ id: string }>(
    `insert into public.group_plan_slots (periodization_id, microcycle_id, day_of_week, discipline, zone, workout_id, revision, distancia_pedida_m)
       values ($1, $2, 2, 'ciclismo', 'Z4', 501, $3, $4) returning id`,
    [PLAN, SEM, revision, distancia],
  );
  return r.rows[0]!.id;
}

describe("la distancia pedida del hueco", () => {
  it("«Poner» con distancia la guarda; sin ella, null; una que no vale no se pone", async () => {
    const db = await bd(true);
    const c = cliente(db);
    const r = await ponerHueco(c, { planId: PLAN, microcycleId: SEM, dia: 2, titulo: "Bici 60 km", disciplina: "ciclismo", distanciaPedidaM: 60000 });
    if (!r.ok) throw new Error(r.error);
    expect(Number((await hueco(db, r.data.id)).distancia_pedida_m)).toBe(60000);
    const sin = await ponerHueco(c, { planId: PLAN, microcycleId: SEM, dia: 4, titulo: "Rodaje", disciplina: "ciclismo" });
    if (!sin.ok) throw new Error(sin.error);
    expect((await hueco(db, sin.data.id)).distancia_pedida_m).toBeNull();
    expect((await huecosDelPlan(c)).map((h) => h.distanciaPedidaM ?? null).sort()).toEqual([60000, null]);
    const mal = await ponerHueco(c, { planId: PLAN, microcycleId: SEM, dia: 5, titulo: "x", disciplina: "ciclismo", distanciaPedidaM: -1 });
    expect(mal).toEqual({ ok: false, error: "Distancia no válida." });
  });

  it("«Aplicar» crea con `planned_distance_m` y reemplaza lo de una revisión vieja con ella", async () => {
    const db = await bd(true);
    const c = cliente(db);
    const id = await sembrarHueco(db, 3000, 2);
    await db.query(
      `insert into public.workout_assignments (microcycle_id, scheduled_date, workout_id, group_slot_id, group_slot_revision)
         values ($1, '2026-10-20', 502, $2, 1)`,
      [semDe(LUIS), id],
    );
    const pAna = await aplicarA(db, c, ANA, "Ana");
    const pLuis = await aplicarA(db, c, LUIS, "Luis");
    expect([pAna, pLuis].map((p) => p.acciones.map((a) => a.tipo))).toEqual([["crear"], ["reemplazar"]]);
    expect((await filasDe(db, ANA)).map((f) => Number(f.planned_distance_m))).toEqual([3000]);
    expect((await filasDe(db, LUIS)).map((f) => Number(f.planned_distance_m))).toEqual([3000]);
  });

  it("una fila al día SIN la distancia se completa; con ella, no se toca", async () => {
    const db = await bd(true);
    const c = cliente(db);
    const id = await sembrarHueco(db, 3000, 2);
    await db.query(
      `insert into public.workout_assignments (microcycle_id, scheduled_date, workout_id, group_slot_id, group_slot_revision)
         values ($1, '2026-10-20', 501, $2, 2)`,
      [semDe(LUIS), id],
    );
    await db.query(
      `insert into public.workout_assignments (microcycle_id, scheduled_date, workout_id, group_slot_id, group_slot_revision, planned_distance_m)
         values ($1, '2026-10-20', 501, $2, 2, 3000)`,
      [semDe(ANA), id],
    );
    expect((await aplicarA(db, c, LUIS, "Luis")).acciones.map((a) => a.tipo)).toEqual(["reemplazar"]);
    expect((await aplicarA(db, c, ANA, "Ana")).acciones.map((a) => a.tipo)).toEqual(["sin_cambio"]);
    expect((await filasDe(db, LUIS)).map((f) => Number(f.planned_distance_m))).toEqual([3000]);
  });

  it("la migración es idempotente", async () => {
    const db = await bd(true);
    await db.exec(DISTANCIA);
    const r = await db.query<{ n: number }>(
      `select count(*)::int as n from information_schema.columns where table_name = 'group_plan_slots' and column_name = 'distancia_pedida_m'`,
    );
    expect(r.rows[0]!.n).toBe(1);
  });
});

describe("el modal del hueco: cambiar lo que se edita entero", () => {
  it("la distancia, la hora y las notas", async () => {
    const db = await bd(true);
    const c = cliente(db);
    const id = await sembrarHueco(db, null);
    expect(await cambiarHueco(c, id, { distanciaPedidaM: 8740, hora: "07:30", notas: " ojo " })).toEqual({ ok: true, data: null });
    expect(await hueco(db, id)).toMatchObject({ scheduled_time: "07:30:00", notas: "ojo", revision: 2 });
    expect(Number((await hueco(db, id)).distancia_pedida_m)).toBe(8740);
    expect(await cambiarHueco(c, id, { distanciaPedidaM: null, hora: null })).toEqual({ ok: true, data: null });
    expect(await hueco(db, id)).toMatchObject({ scheduled_time: null, distancia_pedida_m: null });
    expect(await cambiarHueco(c, id, { hora: "25:00" })).toEqual({ ok: false, error: "Hora no válida." });
  });

  it("pasar a texto libre: sin entreno ni escalera, con su texto; y luego su deporte y su zona", async () => {
    const db = await bd(true);
    const c = cliente(db);
    const id = await sembrarHueco(db, null);
    // En uno de la biblioteca, el título, el deporte y la zona son los del entreno.
    expect((await cambiarHueco(c, id, { titulo: "x" })).ok).toBe(false);
    expect((await cambiarHueco(c, id, { disciplina: "carrera" })).ok).toBe(false);
    expect((await cambiarHueco(c, id, { sinEntreno: true, titulo: "  " })).ok).toBe(false);
    expect(await cambiarHueco(c, id, { sinEntreno: true, titulo: "Test en pista" })).toEqual({ ok: true, data: null });
    expect(await hueco(db, id)).toMatchObject({ workout_id: null, family_id: null, peldano: null, fijado: false, titulo: "Test en pista" });
    expect(await cambiarHueco(c, id, { titulo: "Test 3000", disciplina: "carrera", zona: "Z5" })).toEqual({ ok: true, data: null });
    expect(await hueco(db, id)).toMatchObject({ titulo: "Test 3000", discipline: "carrera", zone: "Z5" });
    expect((await cambiarHueco(c, id, { disciplina: "esqui" })).ok).toBe(false);
  });
});
