// @vitest-environment node
/**
 * EL MARCO EDITADO en los huecos del grupo y en la fila del atleta (migración
 * 20261017210000_marco_editado.sql), contra un Postgres DE VERDAD en memoria
 * (PGlite) con las migraciones REALES del plan del grupo (20261013200100), de
 * la duración (20261016200000) y del marco encima de un esquema mínimo. Lo que
 * se exige:
 *   · «Poner» en el hueco con el marco lo guarda y se lee en el modelo;
 *   · «Aplicar» lo HEREDA cada atleta (`marco_editado` de su fila) alrededor
 *     de la principal de SU nivel (su `workout_id` es el suyo); una fila que no
 *     lo tiene se completa, y la siguiente vez no hay nada que hacer;
 *   · la fila del atleta («Poner» del pop-up del atleta) lo guarda;
 *   · SIN la migración nada se rompe: el hueco y la fila se ponen igual, sin
 *     el marco, y se devuelve el aviso de la migración pendiente;
 *   · la migración es idempotente.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, clienteDe, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { guardarMarcoEditado, MENSAJE_MARCO_PENDIENTE } from "@/lib/workouts/marco-editado-queries";
import { planificarAtleta, type FilaDelAtleta } from "./aplicar-plan";
import type { HuecoDelGrupo } from "./hueco";
import { escribirAtleta, ponerHueco } from "./plan-del-grupo-escritura";
import {
  aHueco,
  leerHuecosDelGrupo,
  sinMarcoEditado,
  type AtletaCargado,
  type DatosParaAplicar,
  type SupabaseLike,
} from "./plan-del-grupo-queries";

vi.setConfig(TIEMPOS_PGLITE);

const migracion = (f: string) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", f), "utf8");
const PLAN_DEL_GRUPO = migracion("20261013200100_plan_del_grupo.sql");
/** La distancia pedida (20261025082031): «Aplicar» lee y escribe `planned_distance_m`. */
const DISTANCIA = migracion("20261025082031_distancia_en_huecos_del_grupo.sql");
const DURACION = migracion("20261016200000_duracion_en_huecos_del_grupo.sql");
const MIGRACION = migracion("20261017210000_marco_editado.sql");

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const GRUPO = "20000000-0000-0000-0000-000000000001";
const PLAN = "30000000-0000-0000-0000-0000000000a1";
const MESO = "40000000-0000-0000-0000-0000000000b1";
const SEM = "50000000-0000-0000-0000-000000000001";
const LUNES = "2026-10-19";
const HOY = "2026-10-16";
const ANA = "a0000000-0000-0000-0000-00000000000a";
const LUIS = "a0000000-0000-0000-0000-00000000000b";
const ATLETAS = [ANA, LUIS] as const;
const planDe = (a: string) => `3${a.slice(1)}`;
const mesoDe = (a: string) => `4${a.slice(1)}`;
const semDe = (a: string) => `5${a.slice(1)}`;

/** Su caso del 17-oct: lo que va antes y después de «3x6' PZ4 r=4' PZ1». */
const MARCO = { antes: ["30’ Z1-Z2", "15’ progresivo"], despues: ["30’ Z1-Z2", "10’ Z1"] };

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
insert into public.workouts values (501, '3x6'' PZ4 r=4'' PZ1'), (502, '2x6'' PZ4 r=4'' PZ1');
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

const CARRERAS = `alter table public.group_plan_slots add column if not exists carrera_id uuid;`;

const DATOS = `
insert into auth.users values ('${COACH}');
insert into public.athletes values ('${ANA}', '${COACH}', 'Ana'), ('${LUIS}', '${COACH}', 'Luis');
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
  return pgliteCon([BASE, PLAN_DEL_GRUPO, CARRERAS, DURACION, DISTANCIA, ...(conMigracion ? [MIGRACION] : []), DATOS], PARSERS);
}

/** El cliente de prueba, con la lectura embebida de `semanaDelPlan` respondida por un join. */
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
  return (await db.query<Record<string, unknown>>(`select * from public.group_plan_slots where id = $1`, [id])).rows[0]!;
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

/** El atleta como lo carga `cargarParaAplicar` (con `marcoEditado` si la columna está). */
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
    ...("marco_editado" in r ? { marcoEditado: (r.marco_editado as FilaDelAtleta["marcoEditado"]) ?? null } : {}),
  }));
  return {
    athleteId: atleta,
    nombre,
    semanas: [{ id: semDe(atleta), weekStart: LUNES, descarga: false }],
    niveles: {},
    nivelPorDefecto: 6,
    diasDisponibles: null,
    filas,
    overrides: [],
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

/** Un hueco de catálogo en el martes, con su marco (o sin él). */
async function sembrarHueco(db: PGlite, marco: object | null, revision = 1): Promise<string> {
  const r = await db.query<{ id: string }>(
    `insert into public.group_plan_slots (periodization_id, microcycle_id, day_of_week, discipline, zone, workout_id, revision, duracion_pedida_s${marco ? ", marco_editado" : ""})
       values ($1, $2, 2, 'ciclismo', 'Z4', 501, $3, 7200${marco ? ", $4::jsonb" : ""}) returning id`,
    marco ? [PLAN, SEM, revision, JSON.stringify(marco)] : [PLAN, SEM, revision],
  );
  return r.rows[0]!.id;
}

describe("con la migración · el hueco guarda el marco", () => {
  it("«Poner» con el marco lo guarda y se lee en el modelo; sin él, null y sin aviso", async () => {
    const db = await bd(true);
    const c = cliente(db);
    const r = await ponerHueco(c, { planId: PLAN, microcycleId: SEM, dia: 2, titulo: "2 h bici series Z4", disciplina: "ciclismo", duracionPedidaS: 7200, marcoEditado: MARCO });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.aviso).toBeNull();
    expect((await hueco(db, r.data.id)).marco_editado).toEqual(MARCO);
    const sin = await ponerHueco(c, { planId: PLAN, microcycleId: SEM, dia: 4, titulo: "Rodaje", disciplina: "ciclismo" });
    if (!sin.ok) throw new Error(sin.error);
    expect((await hueco(db, sin.data.id)).marco_editado).toBeNull();
    const huecos = await huecosDelPlan(c);
    expect(huecos.find((h) => h.dia === 2)?.marcoEditado).toEqual(MARCO);
    expect(huecos.find((h) => h.dia === 4)?.marcoEditado).toBeNull();
    expect(sinMarcoEditado(c)).toBe(false);
  });

  it("un marco que no tiene la forma no se pone", async () => {
    const db = await bd(true);
    const r = await ponerHueco(cliente(db), {
      planId: PLAN,
      microcycleId: SEM,
      dia: 2,
      titulo: "x",
      disciplina: "ciclismo",
      marcoEditado: { antes: [""], despues: [] },
    });
    expect(r).toEqual({ ok: false, error: "Lo que se copia no es válido." });
  });
});

describe("con la migración · «Aplicar» lo hereda cada atleta", () => {
  it("crea con `marco_editado` alrededor de SU principal; una fila sin él se completa; luego, nada que hacer", async () => {
    const db = await bd(true);
    const c = cliente(db);
    const id = await sembrarHueco(db, MARCO, 2);
    // Luis ya lo tenía, al día, pero sin el marco (con su peldaño: el de su nivel).
    await db.query(
      `insert into public.workout_assignments (microcycle_id, scheduled_date, workout_id, group_slot_id, group_slot_revision, planned_duration_s)
         values ($1, '2026-10-20', 501, $2, 2, 7200)`,
      [semDe(LUIS), id],
    );
    const pAna = await aplicarA(db, c, ANA, "Ana");
    const pLuis = await aplicarA(db, c, LUIS, "Luis");
    expect([pAna, pLuis].map((p) => p.acciones.map((a) => a.tipo))).toEqual([["crear"], ["reemplazar"]]);
    expect(pAna.acciones[0]).toMatchObject({ tipo: "crear", marcoEditado: MARCO });

    for (const a of ATLETAS) {
      expect((await filasDe(db, a)).map((f) => [f.workout_id, f.planned_duration_s, f.marco_editado])).toEqual([[501, 7200, MARCO]]);
    }
    expect((await aplicarA(db, c, LUIS, "Luis")).acciones.map((a) => a.tipo)).toEqual(["sin_cambio"]);
  });

  it("un hueco sin marco deja la fila con el calculado (null)", async () => {
    const db = await bd(true);
    const c = cliente(db);
    await sembrarHueco(db, null, 1);
    await aplicarA(db, c, ANA, "Ana");
    expect((await filasDe(db, ANA)).map((f) => f.marco_editado)).toEqual([null]);
  });
});

describe("la fila del atleta guarda el marco", () => {
  it("con la columna lo escribe; sin marco no toca nada", async () => {
    const db = await bd(true);
    const r = await db.query<{ id: string }>(
      `insert into public.workout_assignments (microcycle_id, scheduled_date, workout_id) values ($1, '2026-10-20', 501) returning id`,
      [semDe(ANA)],
    );
    const id = r.rows[0]!.id;
    expect(await guardarMarcoEditado(clienteDe(db), "workout_assignments", id, MARCO)).toEqual({ ok: true, aviso: null });
    expect((await filasDe(db, ANA))[0]!.marco_editado).toEqual(MARCO);
    expect(await guardarMarcoEditado(clienteDe(db), "workout_assignments", id, null)).toEqual({ ok: true, aviso: null });
  });

  it("SIN la columna, la fila sigue puesta (sin el marco) y se avisa de la migración pendiente", async () => {
    const db = await bd(false);
    const r = await db.query<{ id: string }>(
      `insert into public.workout_assignments (microcycle_id, scheduled_date, workout_id) values ($1, '2026-10-20', 501) returning id`,
      [semDe(ANA)],
    );
    const res = await guardarMarcoEditado(clienteDe(db), "workout_assignments", r.rows[0]!.id, MARCO);
    expect(res).toEqual({ ok: true, aviso: MENSAJE_MARCO_PENDIENTE });
    expect(MENSAJE_MARCO_PENDIENTE).toContain("20261017210000_marco_editado");
    expect(await filasDe(db, ANA)).toHaveLength(1);
  });
});

describe("SIN la migración, todo como antes", () => {
  it("el hueco se pone sin el marco, con el aviso; se lee y se aplica sin él", async () => {
    const db = await bd(false);
    const c = cliente(db);
    const r = await ponerHueco(c, { planId: PLAN, microcycleId: SEM, dia: 2, titulo: "2 h bici series Z4", disciplina: "ciclismo", duracionPedidaS: 7200, marcoEditado: MARCO });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.aviso).toBe(MENSAJE_MARCO_PENDIENTE);
    expect(sinMarcoEditado(c)).toBe(true);
    const fila = await hueco(db, r.data.id);
    expect(fila).not.toHaveProperty("marco_editado");
    expect(fila.duracion_pedida_s).toBe(7200);
    expect((await huecosDelPlan(c)).map((h) => [h.titulo, h.marcoEditado])).toEqual([["2 h bici series Z4", null]]);
    await aplicarA(db, c, ANA, "Ana");
    expect((await filasDe(db, ANA)).map((f) => [f.custom_description, f.planned_duration_s])).toEqual([["Ciclismo\n2 h bici series Z4", 7200]]);
  });

  it("la lectura lo descubre sola con un cliente nuevo", async () => {
    const db = await bd(false);
    await sembrarHueco(db, null);
    const c = cliente(db);
    expect(sinMarcoEditado(c)).toBe(false);
    expect(await huecosDelPlan(c)).toHaveLength(1);
    expect(sinMarcoEditado(c)).toBe(true);
  });
});

describe("la migración", () => {
  it("es idempotente: dos veces, una columna jsonb en cada tabla", async () => {
    const db = await bd(true);
    await db.exec(MIGRACION);
    const r = await db.query<{ table_name: string; data_type: string }>(
      `select table_name, data_type from information_schema.columns where column_name = 'marco_editado' order by table_name`,
    );
    expect(r.rows).toEqual([
      { table_name: "group_plan_slots", data_type: "jsonb" },
      { table_name: "workout_assignments", data_type: "jsonb" },
    ]);
  });
});
