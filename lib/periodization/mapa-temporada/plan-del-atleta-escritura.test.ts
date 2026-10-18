// @vitest-environment node
/**
 * El plan de UN ATLETA desde el mapa de temporada — crear desde el borrador,
 * cambiar sus bloques con vista previa, deshacer — sobre un Postgres DE VERDAD
 * en memoria (PGlite, `bd-pglite.ts`): las claves ajenas y los `on delete
 * cascade` son los de Postgres, así que si algo se llevara un entreno por
 * cascada, aquí se ve. Nada de producción.
 *
 * Lo que el entrenador pidió (14-oct-2026):
 *   · crear nunca escribe de un clic: la vista previa no escribe, y crear
 *     escribe EXACTAMENTE los bloques del borrador;
 *   · nunca pisa lo tocado a mano: los entrenos (hechos o editados) se quedan
 *     en su semana al mover límites; quitar una semana con entrenos o un
 *     bloque con su modo a mano se bloquea;
 *   · deshacer deja los bloques como estaban;
 *   · si el plan viene del de un grupo, avisa y no escribe sin confirmar, y
 *     el vínculo sigue.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  alternarSemana,
  borradorEnBlanco,
  cambiarFin,
  dividirBloque,
  moverLimite,
  ponerCasilla,
  ponerFactorDescarga,
  ponerHorasDeSemana,
  ponerObjetivo,
  ponerPatron,
  unirConSiguiente,
  type BorradorDelMapa,
} from "./borrador";
import { borradorDesdeGuardado, planificarCambios, tiposDeSemanaDelBorrador } from "./cambios-de-bloques";
import { TIEMPOS_PGLITE, bdEnMemoria, clienteDe, type ClienteDePrueba } from "./bd-pglite";
import { MENSAJE_ENTRADA_PENDIENTE, escribirCambiosDeBloques } from "./escribir-cambios";
import { MENSAJE_FACTOR_DESCARGA_PENDIENTE } from "@/lib/periodization/factor-de-descarga-queries";
import { MENSAJE_HORAS_A_MANO_PENDIENTE } from "@/lib/periodization/horas-a-mano-queries";
import { leerPlanDelAtleta } from "./plan-del-atleta-queries";
import {
  antesDeDeshacerCreacionDelAtleta,
  borrarPlanDelAtleta,
  crearPlanDelAtleta,
  deshacerCreacionDelAtleta,
  guardarBloquesDelAtleta,
  renombrarPlanDelAtleta,
  vistaPreviaDeBloquesDelAtleta,
  vistaPreviaDeCreacion,
} from "./plan-del-atleta-escritura";

vi.setConfig(TIEMPOS_PGLITE);

const ANA ="10000000-0000-0000-0000-000000000001";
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

/** 12 semanas en 3 bloques (5 + 4 + 3), con casillas a mano y en blanco. */
function borradorDeAna(): BorradorDelMapa {
  let b = ok(borradorEnBlanco("2026-10-19", "2027-01-10"));
  b = ok(dividirBloque(b, 0, 5));
  b = ok(dividirBloque(b, 1, 4));
  b = ok(ponerObjetivo(b, 0, "Base"));
  b = ok(ponerObjetivo(b, 1, "Duatlón"));
  b = ok(ponerCasilla(b, 0, "natacion", { zona_foco: "Z4", carga: "sin_carga" }));
  b = ok(ponerCasilla(b, 1, "carrera", { fase: "especifico", zona_foco: "Z5", nota: "series en pista" }));
  b = ok(ponerCasilla(b, 1, "natacion", null));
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

/** Pone un entreno en la semana del lunes `lunes`. */
async function ponerEntreno(planId: string, lunes: string, extra = "'planned', false"): Promise<string> {
  const [s] = await filas<{ id: string }>(
    db,
    `select mc.id from microcycles mc join mesocycles m on m.id = mc.mesocycle_id where m.periodization_id = '${planId}' and mc.week_start = '${lunes}'`,
  );
  const [a] = await filas<{ id: string }>(
    db,
    `insert into workout_assignments (microcycle_id, scheduled_date, custom_description, status, is_manual_override)
     values ('${s!.id}', '${lunes}', 'Rodaje', ${extra}) returning id`,
  );
  return a!.id;
}

async function borradorGuardado(planId: string): Promise<BorradorDelMapa> {
  const [p] = await filas<{ id: string; name: string; start_date: string; end_date: string; athlete_id: string }>(
    db,
    `select id, name, start_date::text, end_date::text, athlete_id from periodizations where id = '${planId}'`,
  );
  const r = await leerPlanDelAtleta(sb, p!);
  if (!r.ok) throw new Error(r.error);
  // Con su ciclo (3, el de su ficha), como lo abre la pantalla.
  return borradorDesdeGuardado(r.data.guardado, 3);
}

/* -------------------------------------------------------------------------- */

describe("crear el plan del atleta desde el borrador", () => {
  it("la vista previa dice lo que se escribiría y no escribe nada", async () => {
    const r = await vistaPreviaDeCreacion(sb, ANA, borradorDeAna());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.semanas).toBe(12);
    expect(r.data.bloqueos).toEqual([]);
    expect(r.data.frases.filter((f) => f.startsWith("Nuevo bloque"))).toHaveLength(3);
    expect(sb.escrituras()).toBe(0);
    expect(await filas(db, "select 1 from periodizations")).toHaveLength(0);
  });

  it("escribe exactamente sus bloques, sus semanas y sus casillas", async () => {
    const planId = await crear();
    const [p] = await filas(db, `select athlete_id, group_id, name, start_date, end_date from periodizations where id = '${planId}'`);
    expect(p).toMatchObject({ athlete_id: ANA, group_id: null, name: "Ana 26-27", start_date: "2026-10-19", end_date: "2027-01-10" });
    const mesos = await filas<{ id: string; start_date: string; end_date: string; coach_block_objective: string | null; phase_id: number }>(
      db,
      `select id, start_date, end_date, coach_block_objective, phase_id from mesocycles order by start_date`,
    );
    expect(mesos.map((m) => [m.start_date, m.end_date, m.coach_block_objective])).toEqual([
      ["2026-10-19", "2026-11-22", "Base"],
      ["2026-11-23", "2026-12-20", "Duatlón"],
      ["2026-12-21", "2027-01-10", null],
    ]);
    // La fase guardada: la que él puso (específico en carrera) o base; nunca la del motor.
    expect(mesos.map((m) => m.phase_id)).toEqual([1, 2, 1]);
    expect(await filas(db, "select 1 from microcycles")).toHaveLength(12);
    const casillas = await filas<{ mesocycle_id: string; discipline_code: string; phase_code: string | null; focus_zone: string | null; load_mode: string | null }>(
      db,
      "select mesocycle_id, discipline_code, phase_code, focus_zone, load_mode from mesocycle_discipline_intent",
    );
    expect(casillas.find((c) => c.mesocycle_id === mesos[0]!.id && c.discipline_code === "natacion")).toMatchObject({ focus_zone: "Z4", load_mode: "sin_carga" });
    expect(casillas.find((c) => c.mesocycle_id === mesos[1]!.id && c.discipline_code === "carrera")).toMatchObject({ phase_code: "especifico", focus_zone: "Z5" });
    expect(casillas.filter((c) => c.mesocycle_id === mesos[2]!.id)).toEqual([]);
    // Ida y vuelta: lo que se escribe se lee igual.
    expect((await borradorGuardado(planId)).bloques.map((x) => x.tipos)).toEqual(borradorDeAna().bloques.map((x) => x.tipos));
  });

  it("no crea un plan que se solape con otro suyo", async () => {
    await crear();
    const antes = sb.escrituras();
    const r = await crearPlanDelAtleta(sb, ANA, { borrador: borradorDeAna() });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/Se solapa con «Ana 26-27»/);
    expect(sb.escrituras()).toBe(antes);
    expect(await filas(db, "select 1 from periodizations")).toHaveLength(1);
  });

  it("deshacer la creación borra el plan si aún no tiene entrenos; con uno, no", async () => {
    const planId = await crear();
    const entreno = await ponerEntreno(planId, "2026-10-26");
    const no = await deshacerCreacionDelAtleta(sb, planId);
    expect(no.ok).toBe(false);
    if (!no.ok) expect(no.error).toMatch(/ya tiene entrenos/);
    await db.exec(`delete from workout_assignments where id = '${entreno}'`);
    expect((await antesDeDeshacerCreacionDelAtleta(sb, planId)).ok).toBe(true);
    const si = await deshacerCreacionDelAtleta(sb, planId);
    expect(si.ok).toBe(true);
    expect(await filas(db, "select 1 from periodizations")).toHaveLength(0);
    expect(await filas(db, "select 1 from mesocycles")).toHaveLength(0);
  });
});

describe("cambiar los bloques de un plan del atleta", () => {
  it("mover un límite conserva las semanas y sus entrenos (hechos y a mano), y deshacer lo deja como estaba", async () => {
    const planId = await crear();
    const hecho = await ponerEntreno(planId, "2026-11-16", "'completed', false");
    const aMano = await ponerEntreno(planId, "2026-11-16", "'planned', true");
    const [antesSemana] = await filas<{ id: string; mesocycle_id: string }>(
      db,
      `select mc.id, mc.mesocycle_id from microcycles mc where week_start = '2026-11-16'`,
    );
    const actual = await borradorGuardado(planId);
    const movido = ok(moverLimite(actual, 0, -1)); // la semana del 16-nov pasa al bloque 2

    const escriturasAntes = sb.escrituras();
    const vista = await vistaPreviaDeBloquesDelAtleta(sb, planId, movido);
    expect(sb.escrituras()).toBe(escriturasAntes);
    expect(vista.ok).toBe(true);
    if (!vista.ok) return;
    expect(vista.data.bloqueos).toEqual([]);
    expect(vista.data.confirmarVinculo).toBe(false);
    expect(vista.data.frases.join(" ")).toMatch(/Los 2 entrenos ya puestos \(1 hecho, 1 tocado a mano\) se quedan en su día/);

    const g = await guardarBloquesDelAtleta(sb, planId, movido);
    expect(g.ok).toBe(true);
    if (!g.ok) return;
    const [despues] = await filas<{ id: string; mesocycle_id: string }>(
      db,
      `select mc.id, mc.mesocycle_id from microcycles mc where week_start = '2026-11-16'`,
    );
    expect(despues!.id).toBe(antesSemana!.id);
    expect(despues!.mesocycle_id).not.toBe(antesSemana!.mesocycle_id);
    const entrenos = await filas<{ id: string; microcycle_id: string; status: string }>(db, "select id, microcycle_id, status from workout_assignments order by status");
    expect(entrenos.map((e) => e.id).sort()).toEqual([hecho, aMano].sort());
    expect(entrenos.every((e) => e.microcycle_id === antesSemana!.id)).toBe(true);

    // Deshacer = guardar el borrador de antes.
    const d = await guardarBloquesDelAtleta(sb, planId, g.data.antes);
    expect(d.ok).toBe(true);
    const [vuelta] = await filas<{ id: string; mesocycle_id: string }>(db, `select id, mesocycle_id from microcycles where week_start = '2026-11-16'`);
    expect(vuelta).toEqual(antesSemana);
    expect(await filas(db, "select 1 from workout_assignments")).toHaveLength(2);
    expect((await borradorGuardado(planId)).bloques.map((x) => x.semanas)).toEqual([5, 4, 3]);
  });

  it("acortar el plan por una semana con entrenos se bloquea; por una vacía, sale", async () => {
    const planId = await crear();
    await ponerEntreno(planId, "2027-01-04");
    const actual = await borradorGuardado(planId);
    const corto = ok(cambiarFin(actual, "2027-01-03"));
    const vista = await vistaPreviaDeBloquesDelAtleta(sb, planId, corto);
    expect(vista.ok && vista.data.bloqueos[0]).toMatch(/La semana del .* tiene 1 entreno y saldría del plan: quítalo antes en Semanas/);
    const g = await guardarBloquesDelAtleta(sb, planId, corto);
    expect(g.ok).toBe(false);
    expect(await filas(db, "select 1 from microcycles")).toHaveLength(12);

    await db.exec("delete from workout_assignments");
    const g2 = await guardarBloquesDelAtleta(sb, planId, corto);
    expect(g2.ok).toBe(true);
    expect(await filas(db, "select 1 from microcycles")).toHaveLength(11);
    const [p] = await filas(db, `select end_date from periodizations where id = '${planId}'`);
    expect(p).toMatchObject({ end_date: "2027-01-03" });
  });

  it("quitar un bloque con su modo puesto a mano se bloquea", async () => {
    const planId = await crear();
    await db.exec(`update mesocycles set coach_block_mode = 'desarrollo' where coach_block_objective = 'Duatlón'`);
    const unido = ok(unirConSiguiente(await borradorGuardado(planId), 0)); // «Base» se come a «Duatlón»
    const vista = await vistaPreviaDeBloquesDelAtleta(sb, planId, unido);
    expect(vista.ok && vista.data.bloqueos.join(" ")).toMatch(/«Duatlón» tiene a mano su modo \(«desarrollo»\) y saldría del plan/);
    expect((await guardarBloquesDelAtleta(sb, planId, unido)).ok).toBe(false);
    expect(await filas(db, "select 1 from mesocycles")).toHaveLength(3);

    // Unirlo al revés (que se quede él) sí se puede.
    const alReves = ok(unirConSiguiente(await borradorGuardado(planId), 1));
    expect((await guardarBloquesDelAtleta(sb, planId, alReves)).ok).toBe(true);
    const [m] = await filas(db, `select coach_block_mode from mesocycles where coach_block_objective = 'Duatlón'`);
    expect(m).toMatchObject({ coach_block_mode: "desarrollo" });
  });

  it("si el plan viene del de un grupo, avisa, no escribe sin confirmar y el vínculo sigue", async () => {
    await db.exec(
      `insert into periodizations (id, group_id, name, start_date, end_date) values ('${PLAN_GRUPO}', '${GRUPO}', 'Adarraga 26-27', '2026-10-19', '2027-01-10')`,
    );
    const planId = await crear();
    await db.exec(`update periodizations set group_plan_id = '${PLAN_GRUPO}' where id = '${planId}'`);
    const movido = ok(moverLimite(await borradorGuardado(planId), 0, 1));

    const vista = await vistaPreviaDeBloquesDelAtleta(sb, planId, movido);
    expect(vista.ok).toBe(true);
    if (!vista.ok) return;
    expect(vista.data.confirmarVinculo).toBe(true);
    expect(vista.data.vinculo).toMatchObject({ planDelGrupoNombre: "Adarraga 26-27", grupoNombre: "Adarraga" });
    expect(vista.data.frases.join(" ")).toMatch(/viene del plan del grupo «Adarraga 26-27» \(Adarraga\)/);

    const antes = sb.escrituras();
    const sin = await guardarBloquesDelAtleta(sb, planId, movido);
    expect(sin).toMatchObject({ ok: false, confirmar: "vinculo" });
    expect(sb.escrituras()).toBe(antes);

    const con = await guardarBloquesDelAtleta(sb, planId, movido, { confirmarVinculo: true });
    expect(con.ok).toBe(true);
    const [p] = await filas(db, `select group_plan_id from periodizations where id = '${planId}'`);
    expect(p).toMatchObject({ group_plan_id: PLAN_GRUPO });
    expect((await borradorGuardado(planId)).bloques.map((x) => x.semanas)).toEqual([6, 3, 3]);
  });
});

describe("la escritura vuelve a mirar las semanas antes de quitarlas", () => {
  it("sin la comprobación, Postgres se llevaría el entreno por cascada; con ella, se para", async () => {
    const planId = await crear();
    const actual = await borradorGuardado(planId);
    const [p] = await filas<{ id: string; name: string; start_date: string; end_date: string; athlete_id: string }>(
      db,
      `select id, name, start_date::text, end_date::text, athlete_id from periodizations where id = '${planId}'`,
    );
    const leido = await leerPlanDelAtleta(sb, p!);
    if (!leido.ok) throw new Error(leido.error);
    // El plan de cambios se hizo con la semana vacía…
    const cambios = planificarCambios(leido.data.guardado, ok(cambiarFin(actual, "2027-01-03")), 3, { de: "atleta" });
    expect(cambios.semanasQueSeQuitan).toHaveLength(1);
    // …y entre medias alguien pone un entreno en ella.
    await ponerEntreno(planId, "2027-01-04");
    const r = await escribirCambiosDeBloques(sb, planId, cambios, {
      antesDeQuitarSemanas: async (ids) => {
        const n = await filas(db, `select 1 from workout_assignments where microcycle_id in (${ids.map((i) => `'${i}'`).join(",")})`);
        return n.length > 0 ? "ocupada" : null;
      },
    });
    expect(r).toEqual({ ok: false, error: "ocupada" });
    expect(await filas(db, "select 1 from workout_assignments")).toHaveLength(1);

    // Sin la comprobación, el borrado de la semana se lo lleva (por eso existe).
    const sinMirar = await escribirCambiosDeBloques(sb, planId, cambios);
    expect(sinMirar.ok).toBe(true);
    expect(await filas(db, "select 1 from workout_assignments")).toHaveLength(0);
  });
});

describe("la descarga en el plan del atleta (el mismo escritor que el grupo)", () => {
  it("guarda y lee el patrón de descarga de cada bloque y la semana puesta a mano en carga o descarga", async () => {
    let b = borradorDeAna();
    b = ok(ponerPatron(b, 1, "sin")); // «Duatlón» sin descarga
    b = ok(ponerPatron(b, 2, "2+1"));
    b = ok(alternarSemana(b, "2026-10-26", false)); // la 2.ª semana de «Base», a mano en descarga
    const planId = await crear(b);
    const mesos = await filas<{ order_index: number; loading_pattern: string | null }>(
      db,
      `select order_index, loading_pattern from mesocycles where periodization_id = '${planId}' order by order_index`,
    );
    expect(mesos.map((m) => m.loading_pattern)).toEqual([null, "custom", "2+1"]);
    const [semana] = await filas<{ microcycle_type: string }>(
      db,
      `select mc.microcycle_type from microcycles mc join mesocycles m on m.id = mc.mesocycle_id
       where m.periodization_id = '${planId}' and mc.week_start = '2026-10-26'`,
    );
    expect(semana!.microcycle_type).toBe("REC");
    const leido = await borradorGuardado(planId);
    expect(leido.bloques.map((x) => x.patron ?? null)).toEqual([null, "sin", "2+1"]);
    expect(leido.semanas_a_mano).toEqual({ "2026-10-26": "REC" });
  });

  it("cambiar los bloques no pisa el tipo de semana puesto a mano en la Foto", async () => {
    const planId = await crear();
    // «Duatlón» (23-nov … 20-dic): en la Foto, su 2.ª semana pasa a otro tipo de carga.
    const [antes] = await filas<{ id: string; microcycle_type: string }>(
      db,
      `select mc.id, mc.microcycle_type from microcycles mc join mesocycles m on m.id = mc.mesocycle_id
       where m.periodization_id = '${planId}' and mc.week_start = '2026-11-30'`,
    );
    const manual = antes!.microcycle_type === "IMPACTO" ? "CARGA" : "IMPACTO";
    await db.exec(`update microcycles set microcycle_type = '${manual}' where id = '${antes!.id}'`);
    // «Base» crece una semana: «Duatlón» empieza el 30-nov y su ciclo se recuenta.
    const movido = ok(moverLimite(await borradorGuardado(planId), 0, 1));
    expect(tiposDeSemanaDelBorrador(movido, 3).get("2026-11-30")).not.toBe(manual);
    const r = await guardarBloquesDelAtleta(sb, planId, movido);
    expect(r.ok).toBe(true);
    const [despues] = await filas<{ id: string; microcycle_type: string }>(db, `select id, microcycle_type from microcycles where id = '${antes!.id}'`);
    expect(despues!.microcycle_type).toBe(manual);
  });
});

describe("la semana de ENTRADA (17-oct-2026): carga suave, guardada como 'ENTRADA'", () => {
  /** El CHECK de la BD viva antes de 20261017180000_microcycle_type_entrada (leído el 17-oct-2026). */
  const CHECK_SIN_ENTRADA = `alter table public.microcycles add constraint microcycles_microcycle_type_check check (
    microcycle_type is null or microcycle_type = any (array['AJUSTE','CARGA','REC','IMPACTO','RECU']))`;
  const MIGRACION_ENTRADA = readFileSync(
    path.resolve(__dirname, "../../../supabase/migrations/20261017180000_microcycle_type_entrada.sql"),
    "utf8",
  );
  const tipoDe = async (planId: string, lunes: string) =>
    (
      await filas<{ microcycle_type: string }>(
        db,
        `select mc.microcycle_type from microcycles mc join mesocycles m on m.id = mc.mesocycle_id
         where m.periodization_id = '${planId}' and mc.week_start = '${lunes}'`,
      )
    )[0]!.microcycle_type;
  /** La 2.ª semana de «Base» puesta a mano en ENTRADA (dos toques). */
  const conEntrada = (b: BorradorDelMapa) => ok(alternarSemana(ok(alternarSemana(b, "2026-10-26", false)), "2026-10-26", true));

  it("con la migración: se guarda 'ENTRADA', vuelve como semana a mano y sin aviso", async () => {
    await db.exec(CHECK_SIN_ENTRADA);
    await db.exec(MIGRACION_ENTRADA);
    const r = await crearPlanDelAtleta(sb, ANA, { borrador: conEntrada(borradorDeAna()), nombre: "Ana 26-27" });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.aviso).toBeNull();
    expect(await tipoDe(r.data.planId, "2026-10-26")).toBe("ENTRADA");
    expect((await borradorGuardado(r.data.planId)).semanas_a_mano).toEqual({ "2026-10-26": "ENTRADA" });
  });

  it("sin la migración (23514): se guarda como CARGA y se avisa; aplicada, se guarda ENTRADA", async () => {
    await db.exec(CHECK_SIN_ENTRADA);
    // Semana nueva (insert).
    const r = await crearPlanDelAtleta(sb, ANA, { borrador: conEntrada(borradorDeAna()), nombre: "Ana 26-27" });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.aviso).toContain(MENSAJE_ENTRADA_PENDIENTE);
    expect(await tipoDe(r.data.planId, "2026-10-26")).toBe("CARGA");
    // Semana que ya existe (update): lo mismo.
    const leido = await borradorGuardado(r.data.planId);
    expect(leido.semanas_a_mano ?? {}).toEqual({});
    const otra = await guardarBloquesDelAtleta(sb, r.data.planId, conEntrada(leido));
    if (!otra.ok) throw new Error(otra.error);
    expect(otra.data.aviso).toBe(MENSAJE_ENTRADA_PENDIENTE);
    expect(await tipoDe(r.data.planId, "2026-10-26")).toBe("CARGA");
    // Con la migración aplicada, el mismo gesto la guarda como ENTRADA.
    await db.exec(MIGRACION_ENTRADA);
    const ya = await guardarBloquesDelAtleta(sb, r.data.planId, conEntrada(await borradorGuardado(r.data.planId)));
    if (!ya.ok) throw new Error(ya.error);
    expect(ya.data.aviso).toBeNull();
    expect(await tipoDe(r.data.planId, "2026-10-26")).toBe("ENTRADA");
  });
});

describe("el porcentaje de la descarga por bloque (17-oct-2026): mesocycles.deload_factor", () => {
  const MIGRACION_FACTOR = readFileSync(
    path.resolve(__dirname, "../../../supabase/migrations/20261017200000_mesocycles_deload_factor.sql"),
    "utf8",
  );
  const factores = async (planId: string) =>
    (
      await filas<{ f: string | null }>(db, `select deload_factor::text as f from mesocycles where periodization_id = '${planId}' order by start_date`)
    ).map((x) => (x.f == null ? null : Number(x.f)));

  it("con la migración: se guarda, se lee igual, y volver al defecto lo deja en null", async () => {
    await db.exec(MIGRACION_FACTOR);
    const r = await crearPlanDelAtleta(sb, ANA, { borrador: ok(ponerFactorDescarga(borradorDeAna(), 0, 0.8)), nombre: "Ana 26-27" });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.aviso).toBeNull();
    expect(await factores(r.data.planId)).toEqual([0.8, null, null]);
    const leido = await borradorGuardado(r.data.planId);
    expect(leido.bloques.map((x) => x.factor_descarga ?? null)).toEqual([0.8, null, null]);
    // Cambiar el porcentaje no recalcula ningún tipo de semana: solo sus horas.
    const tipos = () => filas(db, "select week_start::text, microcycle_type from microcycles order by week_start");
    const tiposAntes = await tipos();
    const g = await guardarBloquesDelAtleta(sb, r.data.planId, ok(ponerFactorDescarga(leido, 0, null)));
    if (!g.ok) throw new Error(g.error);
    expect(g.data.frases).toEqual(["«Base»: profundidad de la descarga 80 % → la del ciclo."]);
    expect(await tipos()).toEqual(tiposAntes);
    expect(await factores(r.data.planId)).toEqual([null, null, null]);
    // El CHECK de la migración: fuera de 0,60-0,95 no entra.
    await expect(db.exec(`update mesocycles set deload_factor = 0.5`)).rejects.toThrow();
  });

  it("sin la migración (42703): se guarda todo lo demás y se avisa; aplicada, se guarda", async () => {
    const r = await crearPlanDelAtleta(sb, ANA, { borrador: ok(ponerFactorDescarga(borradorDeAna(), 1, 0.9)), nombre: "Ana 26-27" });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.aviso).toContain(MENSAJE_FACTOR_DESCARGA_PENDIENTE);
    expect(await filas(db, `select 1 from mesocycles where periodization_id = '${r.data.planId}'`)).toHaveLength(3);
    expect(await filas(db, "select 1 from microcycles")).toHaveLength(12);
    // Se lee sin la columna (todos «la del ciclo»), sin fallar.
    const leido = await borradorGuardado(r.data.planId);
    expect(leido.bloques.map((x) => x.factor_descarga ?? null)).toEqual([null, null, null]);
    await db.exec(MIGRACION_FACTOR);
    const ya = await guardarBloquesDelAtleta(sb, r.data.planId, ok(ponerFactorDescarga(leido, 1, 0.9)));
    if (!ya.ok) throw new Error(ya.error);
    expect(ya.data.aviso).toBeNull();
    expect(await factores(r.data.planId)).toEqual([null, 0.9, null]);
  });
});

describe("las horas de una semana suelta a mano (18-oct-2026): microcycles.planned_hours_override", () => {
  const MIGRACION_HORAS = readFileSync(
    path.resolve(__dirname, "../../../supabase/migrations/20261018120000_microcycles_planned_hours_override.sql"),
    "utf8",
  );
  const horas = async (planId: string) =>
    Object.fromEntries(
      (
        await filas<{ l: string; h: string | null }>(
          db,
          `select mc.week_start::text as l, mc.planned_hours_override::text as h from microcycles mc join mesocycles m on m.id = mc.mesocycle_id
           where m.periodization_id = '${planId}' and mc.planned_hours_override is not null order by mc.week_start`,
        )
      ).map((x) => [x.l, Number(x.h)]),
    );
  const tipos = () => filas(db, "select week_start::text, microcycle_type from microcycles order by week_start");

  it("con la migración: se guardan, se leen igual, no tocan el tipo y vaciar las deja en null", async () => {
    await db.exec(MIGRACION_HORAS);
    const r = await crearPlanDelAtleta(sb, ANA, { borrador: ok(ponerHorasDeSemana(borradorDeAna(), "2026-11-09", 12.5)), nombre: "Ana 26-27" });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.aviso).toBeNull();
    expect(await horas(r.data.planId)).toEqual({ "2026-11-09": 12.5 });
    const leido = await borradorGuardado(r.data.planId);
    expect(leido.horas_a_mano).toEqual({ "2026-11-09": 12.5 });
    const tiposAntes = await tipos();
    // Otra semana (en otro bloque) y la primera de vuelta a lo calculado.
    let b = ok(ponerHorasDeSemana(leido, "2026-11-30", 6));
    b = ok(ponerHorasDeSemana(b, "2026-11-09", null));
    const g = await guardarBloquesDelAtleta(sb, r.data.planId, b);
    if (!g.ok) throw new Error(g.error);
    expect(g.data.frases).toEqual([
      "Semana del 9 nov: vuelve a las horas calculadas.",
      "Semana del 30 nov: 6 h a mano.",
    ]);
    expect(await tipos()).toEqual(tiposAntes);
    expect(await horas(r.data.planId)).toEqual({ "2026-11-30": 6 });
    // Sin tocar nada, no hay cambios.
    const otra = await guardarBloquesDelAtleta(sb, r.data.planId, await borradorGuardado(r.data.planId));
    if (!otra.ok) throw new Error(otra.error);
    expect(otra.data.frases).toEqual([]);
    // El CHECK de la migración: fuera de 0-40 no entra.
    await expect(db.exec(`update microcycles set planned_hours_override = 41`)).rejects.toThrow();
    await expect(db.exec(`update microcycles set planned_hours_override = -1`)).rejects.toThrow();
  });

  it("mover un límite conserva las horas de la semana (va con ella)", async () => {
    await db.exec(MIGRACION_HORAS);
    const planId = await crear(ok(ponerHorasDeSemana(borradorDeAna(), "2026-11-16", 9)));
    const g = await guardarBloquesDelAtleta(sb, planId, ok(moverLimite(await borradorGuardado(planId), 0, -1)));
    if (!g.ok) throw new Error(g.error);
    expect(await horas(planId)).toEqual({ "2026-11-16": 9 });
  });

  it("sin la migración (42703): se guarda todo lo demás y se avisa; aplicada, se guardan", async () => {
    const r = await crearPlanDelAtleta(sb, ANA, { borrador: ok(ponerHorasDeSemana(borradorDeAna(), "2026-10-26", 8)), nombre: "Ana 26-27" });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.aviso).toContain(MENSAJE_HORAS_A_MANO_PENDIENTE);
    expect(await filas(db, `select 1 from mesocycles where periodization_id = '${r.data.planId}'`)).toHaveLength(3);
    expect(await filas(db, "select 1 from microcycles")).toHaveLength(12);
    // Se lee sin la columna (todas calculadas), sin fallar.
    const leido = await borradorGuardado(r.data.planId);
    expect(leido.horas_a_mano).toBeUndefined();
    expect(leido.bloques).toHaveLength(3);
    await db.exec(MIGRACION_HORAS);
    const ya = await guardarBloquesDelAtleta(sb, r.data.planId, ok(ponerHorasDeSemana(leido, "2026-10-26", 8)));
    if (!ya.ok) throw new Error(ya.error);
    expect(ya.data.aviso).toBeNull();
    expect(await horas(r.data.planId)).toEqual({ "2026-10-26": 8 });
  });
});

describe("lo que el mapa no edita: el nombre del plan y borrarlo", () => {
  it("renombrar cambia solo el nombre (sin espacios de más) y no toca fechas ni bloques", async () => {
    const planId = await crear();
    const antes = await filas(db, `select start_date::text, end_date::text from periodizations where id = '${planId}'`);
    const bloques = await filas(db, `select id, start_date::text, end_date::text from mesocycles where periodization_id = '${planId}' order by start_date`);
    expect(await renombrarPlanDelAtleta(sb, planId, "  Ana · Ironman  ")).toEqual({ ok: true, data: { nombre: "Ana · Ironman" } });
    const [p] = await filas<{ name: string }>(db, `select name from periodizations where id = '${planId}'`);
    expect(p!.name).toBe("Ana · Ironman");
    expect(await filas(db, `select start_date::text, end_date::text from periodizations where id = '${planId}'`)).toEqual(antes);
    expect(await filas(db, `select id, start_date::text, end_date::text from mesocycles where periodization_id = '${planId}' order by start_date`)).toEqual(bloques);
  });

  it("un nombre vacío no se guarda", async () => {
    const planId = await crear();
    expect(await renombrarPlanDelAtleta(sb, planId, "   ")).toMatchObject({ ok: false });
    const [p] = await filas<{ name: string }>(db, `select name from periodizations where id = '${planId}'`);
    expect(p!.name).toBe("Ana 26-27");
  });

  it("borrar se lleva el plan con sus bloques, semanas y entrenos, y dice de quién era", async () => {
    const planId = await crear();
    await ponerEntreno(planId, "2026-10-19");
    expect(await borrarPlanDelAtleta(sb, planId)).toEqual({ ok: true, data: { athleteId: ANA } });
    expect(await filas(db, `select id from periodizations where id = '${planId}'`)).toEqual([]);
    expect(await filas(db, `select id from mesocycles where periodization_id = '${planId}'`)).toEqual([]);
    expect(await filas(db, "select id from workout_assignments")).toEqual([]);
  });

  it("un plan que no existe no se borra ni se renombra", async () => {
    const otro = "30000000-0000-0000-0000-0000000000ff";
    expect(await borrarPlanDelAtleta(sb, otro)).toMatchObject({ ok: false });
    expect(await renombrarPlanDelAtleta(sb, otro, "X")).toMatchObject({ ok: false });
  });
});
