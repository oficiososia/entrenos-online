// @vitest-environment node
/**
 * LA DURACIÓN PEDIDA en los huecos del grupo (migración
 * 20261016200000_duracion_en_huecos_del_grupo.sql), contra un Postgres DE
 * VERDAD en memoria (PGlite) con las migraciones REALES del plan del grupo
 * (20261013200100) y de la duración encima de un esquema mínimo de lo que
 * esas tocan. Lo que se exige:
 *   · «Poner» con duración la guarda; «cambiar» la cambia y sube la revisión;
 *   · «Aplicar» la lleva a `planned_duration_s` de cada atleta (crear y
 *     reemplazar), y lo cambiado a mano en un atleta NO se pisa;
 *   · una fila aplicada sin la duración (revisión al día) se completa;
 *   · SIN la migración nada se rompe: se pone, se lee y se aplica como antes,
 *     y cambiar SOLO la duración no sube la revisión (no reemplazaría a nadie);
 *   · la migración es idempotente y su ensayo lleva el cuerpo LITERAL,
 *     termina en error con el resultado y no deja nada.
 * («Duplicar semana» copia la duración: `duplicar-huecos-escritura.test.ts`.)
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
  sinDuracionPedida,
  type AtletaCargado,
  type DatosParaAplicar,
  type SupabaseLike,
} from "./plan-del-grupo-queries";

vi.setConfig(TIEMPOS_PGLITE);

const migracion = (f: string) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", f), "utf8");
const PLAN_DEL_GRUPO = migracion("20261013200100_plan_del_grupo.sql");
/** La distancia pedida (20261025082031): «Aplicar» lee y escribe `planned_distance_m`. */
const DISTANCIA = migracion("20261025082031_distancia_en_huecos_del_grupo.sql");
const MIGRACION = migracion("20261016200000_duracion_en_huecos_del_grupo.sql");
const ENSAYO = migracion("ENSAYO_20261016200000_duracion_en_huecos_del_grupo.sql");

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
  return pgliteCon([BASE, PLAN_DEL_GRUPO, CARRERAS, DISTANCIA, ...(conMigracion ? [MIGRACION] : []), DATOS], PARSERS);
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

/** Un hueco de catálogo puesto en el martes, con su duración (o sin ella). */
async function sembrarHueco(db: PGlite, duracion: number | null, revision = 1): Promise<string> {
  const cols = duracion != null ? ", duracion_pedida_s" : "";
  const vals = duracion != null ? `, ${duracion}` : "";
  const r = await db.query<{ id: string }>(
    `insert into public.group_plan_slots (periodization_id, microcycle_id, day_of_week, discipline, zone, workout_id, revision${cols})
       values ($1, $2, 2, 'ciclismo', 'Z4', 501, $3${vals}) returning id`,
    [PLAN, SEM, revision],
  );
  return r.rows[0]!.id;
}

describe("con la migración · poner y cambiar", () => {
  it("«Poner» con la duración pedida la guarda; sin ella, null", async () => {
    const db = await bd(true);
    const c = cliente(db);
    const r = await ponerHueco(c, { planId: PLAN, microcycleId: SEM, dia: 2, titulo: "2 h bici series Z4", disciplina: "ciclismo", duracionPedidaS: 7200 });
    if (!r.ok) throw new Error(r.error);
    expect((await hueco(db, r.data.id)).duracion_pedida_s).toBe(7200);
    const sin = await ponerHueco(c, { planId: PLAN, microcycleId: SEM, dia: 4, titulo: "Rodaje", disciplina: "ciclismo" });
    if (!sin.ok) throw new Error(sin.error);
    expect((await hueco(db, sin.data.id)).duracion_pedida_s).toBeNull();
    // Y se lee en el modelo.
    expect((await huecosDelPlan(c)).map((h) => h.duracionPedidaS).sort()).toEqual([7200, null]);
    expect(sinDuracionPedida(c)).toBe(false);
  });

  it("una duración que no vale no se pone", async () => {
    const db = await bd(true);
    const r = await ponerHueco(cliente(db), { planId: PLAN, microcycleId: SEM, dia: 2, titulo: "x", disciplina: "ciclismo", duracionPedidaS: 0 });
    expect(r).toEqual({ ok: false, error: "Duración no válida." });
  });

  it("cambiar la duración la guarda y SUBE la revisión (es un cambio que llevar a todos); null la quita", async () => {
    const db = await bd(true);
    const c = cliente(db);
    const id = await sembrarHueco(db, 7200);
    expect(await cambiarHueco(c, id, { duracionPedidaS: 5400 })).toEqual({ ok: true, data: null });
    expect(await hueco(db, id)).toMatchObject({ duracion_pedida_s: 5400, revision: 2 });
    expect(await cambiarHueco(c, id, { duracionPedidaS: null })).toEqual({ ok: true, data: null });
    expect(await hueco(db, id)).toMatchObject({ duracion_pedida_s: null, revision: 3 });
    // Cambiar otra cosa no la toca.
    await cambiarHueco(c, id, { duracionPedidaS: 3600 });
    await cambiarHueco(c, id, { dia: 3 });
    expect(await hueco(db, id)).toMatchObject({ duracion_pedida_s: 3600, day_of_week: 3 });
  });
});

describe("con la migración · «Aplicar» la lleva a cada atleta", () => {
  it("crea con `planned_duration_s`, reemplaza lo de una revisión vieja con ella, y lo cambiado a mano se queda", async () => {
    const db = await bd(true);
    const c = cliente(db);
    const id = await sembrarHueco(db, 7200, 2);
    // Luis lo tenía de la revisión 1 (sin duración).
    await db.query(
      `insert into public.workout_assignments (microcycle_id, scheduled_date, workout_id, group_slot_id, group_slot_revision)
         values ($1, '2026-10-20', 502, $2, 1)`,
      [semDe(LUIS), id],
    );
    // A Javi se lo cambiaste a mano (1 h) y el grupo no ha vuelto a tocar el hueco.
    const javi = await db.query<{ id: string }>(
      `insert into public.workout_assignments (microcycle_id, scheduled_date, workout_id, group_slot_id, group_slot_revision, planned_duration_s)
         values ($1, '2026-10-20', 502, $2, 2, 3600) returning id`,
      [semDe(JAVI), id],
    );
    await db.query(
      `insert into public.group_slot_overrides (athlete_id, slot_id, tipo, assignment_id, revision_vista) values ($1, $2, 'cambiado', $3, 2)`,
      [JAVI, id, javi.rows[0]!.id],
    );

    const pAna = await aplicarA(db, c, ANA, "Ana");
    const pLuis = await aplicarA(db, c, LUIS, "Luis");
    const pJavi = await aplicarA(db, c, JAVI, "Javi");
    expect([pAna, pLuis, pJavi].map((p) => p.acciones.map((a) => a.tipo))).toEqual([["crear"], ["reemplazar"], ["respetado"]]);

    expect((await filasDe(db, ANA)).map((f) => [f.workout_id, f.planned_duration_s, f.group_slot_revision])).toEqual([[501, 7200, 2]]);
    expect((await filasDe(db, LUIS)).map((f) => [f.workout_id, f.planned_duration_s, f.group_slot_revision])).toEqual([[501, 7200, 2]]);
    expect((await filasDe(db, JAVI)).map((f) => [f.workout_id, f.planned_duration_s])).toEqual([[502, 3600]]);
  });

  it("una fila aplicada SIN la duración (revisión al día) se completa; con ella, no se toca", async () => {
    const db = await bd(true);
    const c = cliente(db);
    const id = await sembrarHueco(db, 7200, 2);
    await db.query(
      `insert into public.workout_assignments (microcycle_id, scheduled_date, workout_id, group_slot_id, group_slot_revision)
         values ($1, '2026-10-20', 501, $2, 2)`,
      [semDe(LUIS), id],
    );
    expect((await aplicarA(db, c, LUIS, "Luis")).acciones.map((a) => a.tipo)).toEqual(["reemplazar"]);
    expect((await filasDe(db, LUIS)).map((f) => f.planned_duration_s)).toEqual([7200]);
    // Y la siguiente vez ya está igual: nada que hacer.
    expect((await aplicarA(db, c, LUIS, "Luis")).acciones.map((a) => a.tipo)).toEqual(["sin_cambio"]);
  });

  it("un hueco sin duración pedida no le quita la que tenga a una fila al día", async () => {
    const db = await bd(true);
    const c = cliente(db);
    const id = await sembrarHueco(db, null, 2);
    await db.query(
      `insert into public.workout_assignments (microcycle_id, scheduled_date, workout_id, group_slot_id, group_slot_revision, planned_duration_s)
         values ($1, '2026-10-20', 501, $2, 2, 4500)`,
      [semDe(LUIS), id],
    );
    expect((await aplicarA(db, c, LUIS, "Luis")).acciones.map((a) => a.tipo)).toEqual(["sin_cambio"]);
    expect((await filasDe(db, LUIS)).map((f) => f.planned_duration_s)).toEqual([4500]);
  });
});

describe("SIN la migración, todo como antes", () => {
  it("se pone (sin la duración), se lee, se aplica sin `planned_duration_s`, y queda anotado para este cliente", async () => {
    const db = await bd(false);
    const c = cliente(db);
    const r = await ponerHueco(c, { planId: PLAN, microcycleId: SEM, dia: 2, titulo: "2 h bici series Z4", disciplina: "ciclismo", duracionPedidaS: 7200 });
    if (!r.ok) throw new Error(r.error);
    expect(sinDuracionPedida(c)).toBe(true);
    expect(await hueco(db, r.data.id)).not.toHaveProperty("duracion_pedida_s");
    const huecos = await huecosDelPlan(c);
    expect(huecos.map((h) => [h.titulo, h.duracionPedidaS])).toEqual([["2 h bici series Z4", null]]);

    await aplicarA(db, c, ANA, "Ana");
    expect((await filasDe(db, ANA)).map((f) => [f.custom_description, f.planned_duration_s])).toEqual([["Ciclismo\n2 h bici series Z4", null]]);
  });

  it("la lectura lo descubre sola con un cliente nuevo (y no confunde la falta de la duración con «pendiente de activar»)", async () => {
    const db = await bd(false);
    await sembrarHueco(db, null);
    const c = cliente(db);
    expect(sinDuracionPedida(c)).toBe(false);
    expect(await huecosDelPlan(c)).toHaveLength(1);
    expect(sinDuracionPedida(c)).toBe(true);
  });

  it("cambiar SOLO la duración no toca nada (ni la revisión); con otra cosa, cambia esa", async () => {
    const db = await bd(false);
    const id = await sembrarHueco(db, null);
    // Cliente nuevo: lo descubre en la propia escritura.
    const c = cliente(db);
    expect(await cambiarHueco(c, id, { duracionPedidaS: 5400 })).toEqual({ ok: true, data: null });
    expect(await hueco(db, id)).toMatchObject({ revision: 1, day_of_week: 2 });
    // Ya anotado: tampoco.
    expect(await cambiarHueco(c, id, { duracionPedidaS: 5400 })).toEqual({ ok: true, data: null });
    expect(await hueco(db, id)).toMatchObject({ revision: 1 });
    // Con otra cosa, esa sí (y la revisión sube por ella).
    expect(await cambiarHueco(cliente(db), id, { dia: 3, duracionPedidaS: 5400 })).toEqual({ ok: true, data: null });
    expect(await hueco(db, id)).toMatchObject({ revision: 2, day_of_week: 3 });
  });
});

describe("la migración y su ensayo", () => {
  it("es idempotente: dos veces, una columna y un CHECK; y el CHECK rechaza 0", async () => {
    const db = await bd(true);
    await db.exec(MIGRACION);
    const n = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_constraint where conrelid = 'public.group_plan_slots'::regclass and contype = 'c'
         and pg_get_constraintdef(oid) like '%duracion_pedida_s%'`,
    );
    expect(n.rows[0]!.n).toBe(1);
    await expect(
      db.query(
        `insert into public.group_plan_slots (periodization_id, microcycle_id, day_of_week, discipline, titulo, duracion_pedida_s)
           values ($1, $2, 2, 'ciclismo', 'x', 0)`,
        [PLAN, SEM],
      ),
    ).rejects.toThrow(/check/i);
  });

  it("el ensayo lleva el cuerpo de la migración LITERAL", () => {
    const sinCr = MIGRACION.replace(/\r\n/g, "\n");
    const cuerpo = sinCr.slice(sinCr.indexOf("alter table public.group_plan_slots\n  add column")).trim();
    expect(cuerpo.length).toBeGreaterThan(100);
    expect(ENSAYO.replace(/\r\n/g, "\n")).toContain(cuerpo);
  });

  it("el ensayo termina en error con el resultado en el mensaje, y no deja NADA", async () => {
    const db = await bd(false);
    await sembrarHueco(db, null);
    let mensaje = "";
    try {
      await db.exec(ENSAYO);
    } catch (e) {
      mensaje = e instanceof Error ? e.message : String(e);
    }
    expect(mensaje).toBe("ENSAYO (nada se ha guardado): columna=1 check=1 filas_con_duracion=0 politicas_iguales=1 idempotente=1");
    const n = await db.query<{ n: number }>(
      `select count(*)::int as n from information_schema.columns where table_name = 'group_plan_slots' and column_name = 'duracion_pedida_s'`,
    );
    expect(n.rows[0]!.n).toBe(0);
  });
});
