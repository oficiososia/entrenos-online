// @vitest-environment node
/**
 * «Duplicar semana» del plan del GRUPO contra un Postgres DE VERDAD en memoria
 * (PGlite, `bd-pglite.ts`), con las tablas de la migración (sus checks, sus
 * claves ajenas y sus cascadas). Lo que se exige:
 *   · la vista previa no escribe, y la escritura escribe EXACTAMENTE lo que
 *     enseñó (y se niega si ya no es lo enseñado);
 *   · nunca pisa los huecos que ya pusiste en el destino sin la segunda
 *     confirmación; con ella los quita en blando SIN mover su revisión, y
 *     «Deshacer» lo deja todo exacto (las copias nunca aplicadas, borradas; lo
 *     sustituido, con su revisión y su `updated_at`);
 *   · un hueco con cambios individuales no se sustituye nunca: el ciclo
 *     Duplicar → Aplicar no le devuelve a nadie lo que le quitaste ni le dobla
 *     lo que le cambiaste;
 *   · si la segunda escritura falla, no queda nada a medias;
 *   · lo que ya pasó no se toca;
 *   · con «Progresar», lo que eliges en la tabla viaja a la vista previa y a
 *     la escritura igual, y si la biblioteca cambió entre medias, no escribe.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CatalogBlockRow } from "@/lib/periodization/resolve-catalog-workout";
import { TIEMPOS_PGLITE, bdEnMemoria, clienteDe, type ClienteDePrueba } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { planificarAtleta, type AtletaParaAplicar, type FilaDelAtleta, type OverrideDelAtleta } from "./aplicar-plan";
import {
  MENSAJE_HA_CAMBIADO,
  deshacerDuplicadoDeHuecos,
  duplicarHuecos,
  previsualizarDuplicadoDeHuecos,
  revisarDuplicadoConIA,
} from "./duplicar-huecos-escritura";
import type { HuecoDelGrupo } from "./hueco";
import { quitarHueco } from "./plan-del-grupo-escritura";
import { aHueco, huecosPendientes, leerHuecosDelGrupo } from "./plan-del-grupo-queries";
import { controlesDeLaCopia } from "./retoque-de-la-copia";
import { sesionDeLaCopia } from "@/lib/ai/progresion-semana-revision";
import type { LlamadaDelModelo } from "@/lib/ai/progresion-semana-modelo";

vi.setConfig(TIEMPOS_PGLITE);

// «Revisar con IA» se prueba con la llamada INYECTADA: si algo llegara a la de
// producción, revienta (orden del entrenador: ningún modelo de verdad en un test).
vi.mock("@/lib/ai/generate-object-guarded", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/generate-object-guarded")>()),
  generateTextGuarded: () => {
    throw new Error("PROHIBIDO: un test ha intentado llamar a un modelo de verdad");
  },
}));

const GRUPO ="20000000-0000-0000-0000-000000000001";
const PLAN = "30000000-0000-0000-0000-0000000000a1";
const MESO = "40000000-0000-0000-0000-0000000000b1";
// Seis semanas seguidas, lunes 19-oct … 23-nov.
const LUNES = ["2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"];
const SEM = LUNES.map((_, i) => `50000000-0000-0000-0000-00000000000${i + 1}`);
const ATLETA_A = "a0000000-0000-0000-0000-00000000000a";
const ATLETA_B = "a0000000-0000-0000-0000-00000000000b";
const ATLETA_C = "a0000000-0000-0000-0000-00000000000c";
/** Antes de cualquier escritura del test: el `updated_at` «de antes». */
const ANTES = "2026-09-01T10:00:00.000Z";

const ESQUEMA = `
create table public.periodizations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid,
  athlete_id uuid,
  name text not null default 'Plan'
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
create table public.workouts (id integer primary key, description text, source text);
insert into public.workouts values (501), (502), (777);
-- Su escalera de N5 del martes de series: p1..p6 = 510, 520, 501, 530, 540, 550; el p5 es de máquina.
update public.workouts set description = '8x400 Z4', source = 'coach_authored' where id = 501;
update public.workouts set description = 'Rodaje 50 min', source = 'coach_authored' where id = 502;
insert into public.workouts values
  (510, '6x400 Z4', 'coach_authored'), (520, '7x400 Z4', 'coach_authored'), (530, '9x400 Z4', 'coach_authored'),
  (540, '10x400 Z4', 'machine_generated'), (550, '11x400 Z4', 'coach_authored');
create table public.disciplines (id integer primary key, code text not null);
insert into public.disciplines values (3, 'carrera');
create table public.objectives (id integer primary key, code text not null);
insert into public.objectives values (1, 'desarrollo_generico');
create table public.athlete_levels (id integer primary key, n integer not null);
insert into public.athlete_levels values (55, 5);
create table public.group_plan_slots (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  microcycle_id uuid not null references public.microcycles(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 1 and 7),
  orden smallint not null default 0,
  scheduled_time time,
  discipline text not null check (char_length(discipline) between 1 and 40),
  zone text,
  family_id uuid,
  peldano smallint check (peldano is null or peldano between 1 and 50),
  workout_id integer references public.workouts(id) on delete set null,
  nivel_ref smallint check (nivel_ref is null or nivel_ref between 1 and 10),
  titulo text check (titulo is null or char_length(titulo) <= 200),
  fijado boolean not null default false,
  notas text check (notas is null or char_length(notas) <= 2000),
  revision integer not null default 1 check (revision >= 1),
  borrado_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  carrera_id uuid,
  distancia_pedida_m numeric,
  check (workout_id is not null or titulo is not null)
);
create table public.athlete_group_members (
  group_id uuid not null,
  athlete_id uuid not null,
  primary key (group_id, athlete_id)
);
create table public.workout_assignments (
  id uuid primary key default gen_random_uuid(),
  scheduled_date date not null,
  workout_id integer,
  custom_description text,
  status text not null default 'planned',
  group_slot_id uuid references public.group_plan_slots(id) on delete set null,
  group_slot_revision integer,
  planned_distance_m numeric
);
create table public.group_slot_overrides (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null,
  slot_id uuid not null references public.group_plan_slots(id) on delete cascade,
  tipo text not null check (tipo in ('quitado', 'cambiado', 'movido')),
  assignment_id uuid,
  revision_vista integer not null default 1,
  antes jsonb not null default '{}'::jsonb,
  despues jsonb,
  unique (athlete_id, slot_id)
);
insert into public.periodizations (id, group_id) values ('${PLAN}', '${GRUPO}');
insert into public.mesocycles (id, periodization_id) values ('${MESO}', '${PLAN}');
${LUNES.map((l, i) => `insert into public.microcycles (id, mesocycle_id, week_start) values ('${SEM[i]}', '${MESO}', '${l}');`).join("\n")}
`;

const FAMILIA = "60000000-0000-0000-0000-000000000001";

/** La semana 1 del grupo: martes doble (series + fuerza) y sábado de rodaje. */
async function sembrarOrigen(db: PGlite): Promise<void> {
  await db.exec(`
    insert into public.group_plan_slots (periodization_id, microcycle_id, day_of_week, orden, scheduled_time, discipline, zone, family_id, peldano, workout_id, nivel_ref, fijado, notas)
      values ('${PLAN}', '${SEM[0]}', 2, 0, '07:00', 'carrera', 'Z4', '${FAMILIA}', 3, 501, 5, false, 'en pista');
    insert into public.group_plan_slots (periodization_id, microcycle_id, day_of_week, orden, discipline, titulo, fijado)
      values ('${PLAN}', '${SEM[0]}', 2, 1, 'gimnasio', 'Fuerza A', true);
    insert into public.group_plan_slots (periodization_id, microcycle_id, day_of_week, orden, discipline, zone, workout_id, nivel_ref)
      values ('${PLAN}', '${SEM[0]}', 6, 0, 'carrera', 'Z2', 502, 5);
  `);
}

/** Lo que importa de un hueco, comparable entre vista previa y BD. */
type Huella = [string, number, number, string, string | null, number | null, number | null, string | null, boolean, string | null];
function huella(f: {
  microcycle_id: string;
  day_of_week: number;
  orden: number;
  discipline: string;
  zone: string | null;
  peldano: number | null;
  workout_id: number | null;
  titulo: string | null;
  fijado: boolean;
  notas: string | null;
}): Huella {
  return [f.microcycle_id, f.day_of_week, f.orden, f.discipline, f.zone, f.peldano, f.workout_id, f.titulo, f.fijado, f.notas];
}
const ordenar = (xs: Huella[]) => [...xs].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

interface FilaDeHueco {
  id: string;
  microcycle_id: string;
  day_of_week: number;
  orden: number;
  discipline: string;
  zone: string | null;
  peldano: number | null;
  workout_id: number | null;
  titulo: string | null;
  fijado: boolean;
  notas: string | null;
  scheduled_time: string | null;
  revision: number;
  borrado_en: Date | null;
  updated_at: Date;
}

async function vivosDe(db: PGlite, semana: string) {
  const r = await db.query<FilaDeHueco>(
    `select * from public.group_plan_slots where microcycle_id = $1 and borrado_en is null order by day_of_week, orden`,
    [semana],
  );
  return r.rows;
}

/** TODAS las filas (también las quitadas en blando) de unas semanas. */
async function todasDe(db: PGlite, semanas: readonly string[]) {
  const r = await db.query<FilaDeHueco>(`select * from public.group_plan_slots where microcycle_id = any($1::uuid[])`, [semanas]);
  return r.rows;
}

async function fila(db: PGlite, id: string): Promise<FilaDeHueco> {
  return (await db.query<FilaDeHueco>(`select * from public.group_plan_slots where id = $1`, [id])).rows[0]!;
}

let db: PGlite;
let cliente: ClienteDePrueba;

beforeEach(async () => {
  db = await bdEnMemoria(ESQUEMA);
  cliente = clienteDe(db);
  await sembrarOrigen(db);
});

describe("duplicarHuecos — vista previa == escritura", () => {
  it("la vista previa no escribe; la escritura crea EXACTAMENTE lo que enseñó", async () => {
    const pedido = { planId: PLAN, origenId: SEM[0]!, cuantas: 3, sustituir: false, hoy: "2026-10-01" };
    const previa = await previsualizarDuplicadoDeHuecos(cliente, pedido);
    if (!previa.ok) throw new Error(previa.error);
    expect(cliente.escrituras()).toBe(0);
    expect(previa.data.crea).toBe(9);

    const hecho = await duplicarHuecos(cliente, { ...pedido, huella: previa.data.huella });
    if (!hecho.ok) throw new Error(hecho.error);
    expect(hecho.data.creados).toHaveLength(9);

    const prometido = previa.data.destinos.flatMap((d) =>
      d.nuevos.map((h) =>
        huella({
          microcycle_id: h.microcycleId,
          day_of_week: h.dia,
          orden: h.orden,
          discipline: h.disciplina,
          zone: h.zona,
          peldano: h.peldano,
          workout_id: h.workoutId,
          titulo: h.titulo,
          fijado: h.fijado,
          notas: h.notas,
        }),
      ),
    );
    const escrito = (await Promise.all(SEM.slice(1, 4).map((s) => vivosDe(db, s)))).flat().map(huella);
    expect(ordenar(escrito)).toEqual(ordenar(prometido));
    // Y es la semana de origen tal cual (días dobles, hora, notas, fijado).
    const s2 = await vivosDe(db, SEM[1]!);
    expect(s2.map((f) => [f.day_of_week, f.orden, f.discipline, f.peldano, f.workout_id, f.titulo, f.fijado, f.scheduled_time])).toEqual([
      [2, 0, "carrera", 3, 501, null, false, "07:00:00"],
      [2, 1, "gimnasio", null, null, "Fuerza A", true, null],
      [6, 0, "carrera", null, 502, null, false, null],
    ]);
    // El origen no se toca.
    expect(await vivosDe(db, SEM[0]!)).toHaveLength(3);
  });

  it("si entre la vista previa y el clic cambió la semana, no escribe NADA y lo dice", async () => {
    const pedido = { planId: PLAN, origenId: SEM[0]!, cuantas: 2, sustituir: false, hoy: "2026-10-01" };
    const previa = await previsualizarDuplicadoDeHuecos(cliente, pedido);
    if (!previa.ok) throw new Error(previa.error);
    // Alguien pone otro hueco en la semana de origen.
    await db.exec(
      `insert into public.group_plan_slots (periodization_id, microcycle_id, day_of_week, discipline, workout_id) values ('${PLAN}', '${SEM[0]}', 4, 'natacion', 777)`,
    );
    const hecho = await duplicarHuecos(cliente, { ...pedido, huella: previa.data.huella });
    expect(hecho).toEqual({ ok: false, error: MENSAJE_HA_CAMBIADO });
    expect(cliente.escrituras()).toBe(0);
    expect(await todasDe(db, SEM.slice(1))).toHaveLength(0);
  });
});

describe("duplicarHuecos — lo tuyo en el destino", () => {
  async function ponerSuyo(): Promise<string> {
    const r = await db.query<{ id: string }>(
      `insert into public.group_plan_slots (periodization_id, microcycle_id, day_of_week, discipline, workout_id, revision, updated_at)
         values ($1, $2, 4, 'natacion', 777, 2, $3) returning id`,
      [PLAN, SEM[1], ANTES],
    );
    return r.rows[0]!.id;
  }

  it("sin la segunda confirmación, la semana que ya tiene huecos se salta entera", async () => {
    const suyo = await ponerSuyo();
    const hecho = await duplicarHuecos(cliente, { planId: PLAN, origenId: SEM[0]!, cuantas: 2, sustituir: false, hoy: "2026-10-01" });
    if (!hecho.ok) throw new Error(hecho.error);
    expect(hecho.data.plan.destinos.map((d) => d.estado)).toEqual(["ocupada", "copiar"]);
    const s2 = await vivosDe(db, SEM[1]!);
    expect(s2.map((f) => f.id)).toEqual([suyo]);
    expect((await vivosDe(db, SEM[2]!)).length).toBe(3);
    expect(hecho.data.quitados).toEqual([]);
  });

  it("con ella, la vista previa enseña las filas de la semana y lo que sale (con el texto de su entreno), sin escribir", async () => {
    await db.exec(`update public.workouts set description = '3000 Z1' where id = 777;`);
    await ponerSuyo();
    const previa = await previsualizarDuplicadoDeHuecos(cliente, { planId: PLAN, origenId: SEM[0]!, cuantas: 1, sustituir: true, hoy: "2026-10-01" });
    if (!previa.ok) throw new Error(previa.error);
    expect(cliente.escrituras()).toBe(0);
    const lineas = previa.data.lineas[SEM[1]!]!;
    // Las tres copias, y el nado del jueves (sin copia ese día) en su sitio.
    expect(lineas.map((l) => [l.fecha, l.sale ?? false, l.sale ? l.titulo : null])).toEqual([
      ["2026-10-27", false, null],
      ["2026-10-27", false, null],
      ["2026-10-29", true, "3000 Z1"],
      ["2026-10-31", false, null],
    ]);
    // Sin «Sustituir», la semana se queda como está: sin filas.
    const sin = await previsualizarDuplicadoDeHuecos(cliente, { planId: PLAN, origenId: SEM[0]!, cuantas: 1, sustituir: false, hoy: "2026-10-01" });
    if (!sin.ok) throw new Error(sin.error);
    expect(sin.data.lineas[SEM[1]!]).toBeUndefined();
  });

  it("con ella, sustituye SIN mover la revisión, y «Deshacer» lo deja EXACTO: copias borradas, lo suyo con su revisión y su fecha", async () => {
    const suyo = await ponerSuyo();
    const hecho = await duplicarHuecos(cliente, { planId: PLAN, origenId: SEM[0]!, cuantas: 2, sustituir: true, hoy: "2026-10-01" });
    if (!hecho.ok) throw new Error(hecho.error);
    expect(hecho.data.quitados.map((q) => q.id)).toEqual([suyo]);
    const s2 = await vivosDe(db, SEM[1]!);
    expect(s2).toHaveLength(3);
    expect(s2.some((f) => f.id === suyo)).toBe(false);
    const quitado = await fila(db, suyo);
    expect(quitado.borrado_en).not.toBeNull();
    expect(quitado.revision).toBe(2);

    const d = await deshacerDuplicadoDeHuecos(cliente, { planId: PLAN, creados: hecho.data.creados, quitados: hecho.data.quitados });
    if (!d.ok) throw new Error(d.error);
    expect(d.data).toEqual({ quitadas: 6, devueltos: 1 });
    // Las copias nunca llegaron a nadie: no queda ni rastro (ni en blando).
    const quedan = await todasDe(db, SEM.slice(1, 3));
    expect(quedan.map((f) => f.id)).toEqual([suyo]);
    const devuelto = quedan[0]!;
    expect(devuelto.borrado_en).toBeNull();
    expect(devuelto.revision).toBe(2);
    expect(new Date(devuelto.updated_at).toISOString()).toBe(ANTES);
    // Duplicar y deshacer = nada pendiente de aplicar.
    expect(
      huecosPendientes(
        quedan.map((f) => ({ borrado: f.borrado_en != null, actualizado: new Date(f.updated_at).toISOString() })),
        "2026-09-15T00:00:00.000Z",
      ),
    ).toBe(0);
  });

  it("«Deshacer» con una copia que YA llegó a un atleta: esa se quita en blando (Aplicar se la quitará) y el resto se borra", async () => {
    const suyo = await ponerSuyo();
    const hecho = await duplicarHuecos(cliente, { planId: PLAN, origenId: SEM[0]!, cuantas: 1, sustituir: true, hoy: "2026-10-01" });
    if (!hecho.ok) throw new Error(hecho.error);
    const aplicada = hecho.data.creados[0]!;
    await db.query(`insert into public.workout_assignments (scheduled_date, workout_id, group_slot_id, group_slot_revision) values ('2026-10-27', 501, $1, 1)`, [aplicada]);

    const d = await deshacerDuplicadoDeHuecos(cliente, { planId: PLAN, creados: hecho.data.creados, quitados: hecho.data.quitados });
    if (!d.ok) throw new Error(d.error);
    const quedan = await todasDe(db, [SEM[1]!]);
    expect(quedan.map((f) => f.id).sort()).toEqual([aplicada, suyo].sort());
    expect((await fila(db, aplicada)).borrado_en).not.toBeNull();
    const devuelto = await fila(db, suyo);
    expect(devuelto.borrado_en).toBeNull();
    expect(devuelto.revision).toBe(2);
    // Algo ya se había aplicado: lo devuelto queda pendiente de aplicar.
    expect(new Date(devuelto.updated_at).toISOString() > ANTES).toBe(true);
  });

  it("si quitar lo sustituido falla, las copias se borran y lo suyo queda intacto (revisión y fecha)", async () => {
    const suyo = await ponerSuyo();
    await db.exec(`
      create function public.falla_al_quitar() returns trigger language plpgsql as $$
      begin
        if new.borrado_en is not null and old.id = '${suyo}' then raise exception 'fallo provocado'; end if;
        return new;
      end $$;
      create trigger falla_al_quitar before update on public.group_plan_slots for each row execute function public.falla_al_quitar();
    `);
    const hecho = await duplicarHuecos(cliente, { planId: PLAN, origenId: SEM[0]!, cuantas: 2, sustituir: true, hoy: "2026-10-01" });
    expect(hecho.ok).toBe(false);
    const quedan = await todasDe(db, SEM.slice(1, 3));
    expect(quedan.map((f) => f.id)).toEqual([suyo]);
    const intacto = quedan[0]!;
    expect(intacto.borrado_en).toBeNull();
    expect(intacto.revision).toBe(2);
    expect(new Date(intacto.updated_at).toISOString()).toBe(ANTES);
  });

  it("«Deshacer» no toca huecos de otro plan aunque le lleguen sus ids", async () => {
    const otro = await db.query<{ id: string }>(
      `insert into public.periodizations (group_id) values ('${GRUPO}') returning id`,
    );
    const r = await deshacerDuplicadoDeHuecos(cliente, {
      planId: otro.rows[0]!.id,
      creados: (await vivosDe(db, SEM[0]!)).map((f) => f.id),
      quitados: [],
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.quitadas).toBe(0);
    expect(await vivosDe(db, SEM[0]!)).toHaveLength(3);
  });
});

describe("quitarHueco — quitar y devolver no mueven la revisión", () => {
  it("tras quitar y devolver, el hueco está como estaba para «Aplicar»", async () => {
    const [h] = await vivosDe(db, SEM[0]!);
    const antes = h!.revision;
    const q = await quitarHueco(cliente, h!.id);
    if (!q.ok) throw new Error(q.error);
    expect((await fila(db, h!.id)).revision).toBe(antes);
    expect((await fila(db, h!.id)).borrado_en).not.toBeNull();
    const d = await quitarHueco(cliente, h!.id, true);
    if (!d.ok) throw new Error(d.error);
    const despues = await fila(db, h!.id);
    expect(despues.borrado_en).toBeNull();
    expect(despues.revision).toBe(antes);
  });
});

describe("Duplicar → Aplicar: lo individual no se pisa (el ciclo entero)", () => {
  /**
   * En la semana 2 el grupo tiene el martes de series (H), ya aplicado: Ana lo
   * tiene tal cual; a Bea se lo QUITASTE; a Carla se lo CAMBIASTE por otro.
   * Duplicas la semana 1 sobre la 2 con «Sustituir». Al «Aplicar» después:
   * Bea no recupera el martes, Carla no acaba con dos sesiones, y los cambios
   * siguen a la vista sin conflictos fantasma.
   */
  async function sembrarLoIndividual(): Promise<{ h: string; filaCarla: string }> {
    await db.exec(`
      insert into public.athlete_group_members (group_id, athlete_id) values
        ('${GRUPO}', '${ATLETA_A}'), ('${GRUPO}', '${ATLETA_B}'), ('${GRUPO}', '${ATLETA_C}');
    `);
    const h = (
      await db.query<{ id: string }>(
        `insert into public.group_plan_slots (periodization_id, microcycle_id, day_of_week, discipline, zone, family_id, peldano, workout_id, nivel_ref)
           values ($1, $2, 2, 'carrera', 'Z4', $3, 3, 501, 5) returning id`,
        [PLAN, SEM[1], FAMILIA],
      )
    ).rows[0]!.id;
    await db.query(`insert into public.workout_assignments (scheduled_date, workout_id, group_slot_id, group_slot_revision) values ('2026-10-27', 501, $1, 1)`, [h]);
    const filaCarla = (
      await db.query<{ id: string }>(
        `insert into public.workout_assignments (scheduled_date, workout_id, group_slot_id, group_slot_revision) values ('2026-10-27', 777, $1, 1) returning id`,
        [h],
      )
    ).rows[0]!.id;
    await db.query(
      `insert into public.group_slot_overrides (athlete_id, slot_id, tipo, assignment_id, revision_vista, despues) values
         ($1, $3, 'quitado', null, 1, null),
         ($2, $3, 'cambiado', $4, 1, '{"fecha":"2026-10-27","titulo":null,"workoutId":777}'::jsonb)`,
      [ATLETA_B, ATLETA_C, h, filaCarla],
    );
    return { h, filaCarla };
  }

  /** «Aplicar»: el MISMO planificador que la escritura, con lo que hay en la BD. */
  async function aplicar(): Promise<Map<string, ReturnType<typeof planificarAtleta>>> {
    const hRes = await leerHuecosDelGrupo(cliente, (q) => q.eq("periodization_id", PLAN));
    if (hRes.error) throw new Error(hRes.error.message);
    const ws = new Map(SEM.map((s, i) => [s, LUNES[i]!] as const));
    const huecos = (hRes.data as Parameters<typeof aHueco>[0][]).map((r) => aHueco(r, ws)).filter((x): x is HuecoDelGrupo => x != null);
    const filas = (
      await db.query<{ id: string; scheduled_date: string; workout_id: number | null; status: string; group_slot_id: string | null; group_slot_revision: number | null }>(
        `select * from public.workout_assignments`,
      )
    ).rows;
    const overrides = (
      await db.query<{ athlete_id: string; slot_id: string; tipo: OverrideDelAtleta["tipo"]; assignment_id: string | null; revision_vista: number }>(
        `select * from public.group_slot_overrides`,
      )
    ).rows;
    const filaDe = (ids: string[]): FilaDelAtleta[] =>
      filas
        .filter((f) => ids.includes(f.id))
        .map((f) => ({
          id: f.id,
          fecha: f.scheduled_date,
          microcycleId: "su-semana",
          disciplina: "carrera",
          zona: "Z4",
          workoutId: f.workout_id,
          titulo: null,
          status: "planned",
          groupSlotId: f.group_slot_id,
          groupSlotRevision: f.group_slot_revision,
        }));
    const [filaAna, filaCarla] = [filas.find((f) => f.workout_id === 501)!.id, filas.find((f) => f.workout_id === 777)!.id];
    const atleta = (athleteId: string, nombre: string, suyas: string[]): AtletaParaAplicar => ({
      athleteId,
      nombre,
      semanas: LUNES.map((weekStart) => ({ id: null, weekStart, descarga: false })),
      niveles: {},
      nivelPorDefecto: 5,
      diasDisponibles: null,
      filas: filaDe(suyas),
      overrides: overrides
        .filter((o) => o.athlete_id === athleteId)
        .map((o) => ({ slotId: o.slot_id, tipo: o.tipo, assignmentId: o.assignment_id, revisionVista: o.revision_vista })),
      carreras: [],
      carrerasIds: [],
    });
    const entrada = {
      huecos,
      semanasDelGrupo: SEM.map((id, i) => ({ id, weekStart: LUNES[i]!, descarga: false })),
      atletas: [],
      index: [],
      niveles: { levelIdByN: new Map<number, number>(), nByLevelId: new Map<number, number>() },
      hoy: "2026-10-01",
    };
    return new Map([
      [ATLETA_A, planificarAtleta(entrada, atleta(ATLETA_A, "Ana", [filaAna]))],
      [ATLETA_B, planificarAtleta(entrada, atleta(ATLETA_B, "Bea", []))],
      [ATLETA_C, planificarAtleta(entrada, atleta(ATLETA_C, "Carla", [filaCarla]))],
    ]);
  }

  it("la vista previa cuenta los cambios individuales; el martes cambiado se queda y su copia no entra", async () => {
    const { h } = await sembrarLoIndividual();
    const previa = await previsualizarDuplicadoDeHuecos(cliente, { planId: PLAN, origenId: SEM[0]!, cuantas: 1, sustituir: false, hoy: "2026-10-01" });
    if (!previa.ok) throw new Error(previa.error);
    expect(previa.data.cambiosIndividuales).toBe(2);
    expect(previa.data.destinos[0]).toMatchObject({ estado: "ocupada", quitables: 0, cambiosIndividuales: 2 });

    const hecho = await duplicarHuecos(cliente, { planId: PLAN, origenId: SEM[0]!, cuantas: 1, sustituir: true, hoy: "2026-10-01" });
    if (!hecho.ok) throw new Error(hecho.error);
    expect(hecho.data.plan.destinos[0]).toMatchObject({ conservados: [h], aQuitar: [], chocan: 1 });
    const h2 = await fila(db, h);
    expect(h2.borrado_en).toBeNull();
    expect(h2.revision).toBe(1);
  });

  it("al Aplicar después: Bea no recupera lo que le quitaste, Carla no acaba con dos martes y Ana sigue igual", async () => {
    const { h } = await sembrarLoIndividual();
    const hecho = await duplicarHuecos(cliente, { planId: PLAN, origenId: SEM[0]!, cuantas: 1, sustituir: true, hoy: "2026-10-01" });
    if (!hecho.ok) throw new Error(hecho.error);

    const planes = await aplicar();
    const huecos = new Map(
      ((await leerHuecosDelGrupo(cliente, (q) => q.eq("periodization_id", PLAN))).data as Array<{ id: string; discipline: string }>).map(
        (x) => [x.id, x.discipline] as const,
      ),
    );
    /** Las sesiones de CARRERA que tendrá el martes 27 cada una tras aplicar. */
    const carreraDelMartes = (athleteId: string) =>
      planes
        .get(athleteId)!
        .acciones.filter((a) => a.fechaDelGrupo === "2026-10-27" && huecos.get(a.huecoId) === "carrera")
        .map((a) => a.tipo);

    expect(carreraDelMartes(ATLETA_B)).toEqual(["respetado"]);
    expect(carreraDelMartes(ATLETA_C)).toEqual(["respetado"]);
    expect(carreraDelMartes(ATLETA_A)).toEqual(["sin_cambio"]);
    for (const p of planes.values()) {
      expect(p.resumen.conflictos).toBe(0);
      expect(p.acciones.some((a) => a.huecoId === h && a.tipo === "quitar")).toBe(false);
    }
    // El resto de la semana copiada (el gimnasio del martes y el sábado) sí llega a todas.
    const entranEnLaSemana2 = (athleteId: string) =>
      planes.get(athleteId)!.acciones.filter((a) => a.tipo === "crear" && a.fechaDelGrupo >= LUNES[1]! && a.fechaDelGrupo < LUNES[2]!).length;
    for (const id of [ATLETA_A, ATLETA_B, ATLETA_C]) expect(entranEnLaSemana2(id)).toBe(2);
  });
});

describe("duplicarHuecos — lo que ya pasó no se toca", () => {
  it("la semana vivida se queda como está y en la semana en curso solo entra de hoy en adelante", async () => {
    // Hoy, miércoles 28-oct: la semana 2 está en curso (su martes ya pasó).
    const hoy = "2026-10-28";
    const hecho = await duplicarHuecos(cliente, { planId: PLAN, origenId: SEM[0]!, cuantas: 2, sustituir: false, hoy });
    if (!hecho.ok) throw new Error(hecho.error);
    const [enCurso, siguiente] = hecho.data.plan.destinos;
    expect(enCurso!.estado).toBe("copiar");
    expect(enCurso!.saltadosPorPasados).toBe(2);
    expect((await vivosDe(db, SEM[1]!)).map((f) => f.day_of_week)).toEqual([6]);
    expect(siguiente!.nuevos).toHaveLength(3);
  });

  it("una semana destino ya vivida entera no recibe nada", async () => {
    const hoy = "2026-11-04";
    const hecho = await duplicarHuecos(cliente, { planId: PLAN, origenId: SEM[0]!, cuantas: 3, sustituir: true, hoy });
    if (!hecho.ok) throw new Error(hecho.error);
    expect(hecho.data.plan.destinos.map((d) => d.estado)).toEqual(["pasada", "copiar", "copiar"]);
    expect(await vivosDe(db, SEM[1]!)).toHaveLength(0);
  });
});

describe("duplicarHuecos — lo que no se puede", () => {
  it("una semana sin huecos, una de otro plan o un número fuera de rango: error y nada escrito", async () => {
    const vacia = await duplicarHuecos(cliente, { planId: PLAN, origenId: SEM[1]!, cuantas: 1, sustituir: false, hoy: "2026-10-01" });
    expect(vacia.ok).toBe(false);
    const ajena = await duplicarHuecos(cliente, { planId: PLAN, origenId: "70000000-0000-0000-0000-000000000001", cuantas: 1, sustituir: false });
    expect(ajena.ok).toBe(false);
    const muchas = await duplicarHuecos(cliente, { planId: PLAN, origenId: SEM[0]!, cuantas: 13, sustituir: false });
    expect(muchas.ok).toBe(false);
    expect(cliente.escrituras()).toBe(0);
  });
});

describe("duplicarHuecos — «Progresar» con lo que eliges en la tabla", () => {
  /** El índice de su biblioteca: la escalera del martes (familia FAMILIA × N5). */
  const indice = (sinElPeldano?: number): CatalogBlockRow[] =>
    [510, 520, 501, 530, 540, 550]
      .map((workoutId, i) => ({
        workoutId,
        disciplineId: 3,
        zoneId: 4,
        zoneCode: "Z4",
        objectiveId: 1,
        levelId: 55,
        estimatedTss: 50,
        variationIndex: i + 1,
        familyId: FAMILIA,
        blockId: 70,
        source: workoutId === 540 ? "machine_generated" : "coach_authored",
      }))
      .filter((r) => r.workoutId !== sinElPeldano);
  // `training_phases` no está en este Postgres: la fase de cada bloque viaja con el catálogo.
  const CODIGO_DE_FASE = new Map<number, string>();
  const catalogo = (sinElPeldano?: number) => ({ index: indice(sinElPeldano), levelIdByN: new Map([[5, 55]]), codigoDeFase: CODIGO_DE_FASE });

  async function idDelMartes(): Promise<string> {
    const r = await db.query<{ id: string }>(
      `select id from public.group_plan_slots where microcycle_id = $1 and day_of_week = 2 and orden = 0`,
      [SEM[0]],
    );
    return r.rows[0]!.id;
  }

  it("la vista previa enseña la tabla con su elección (un peldaño de máquina, a mano) y la escritura escribe EXACTAMENTE eso", async () => {
    const martes = await idDelMartes();
    const elecciones = [{ semana: SEM[1]!, origen: martes, workoutId: 540 }];
    const pedido = { planId: PLAN, origenId: SEM[0]!, cuantas: 2, sustituir: false, progresar: true, hoy: "2026-10-01", elecciones };
    const previa = await previsualizarDuplicadoDeHuecos(cliente, { ...pedido, catalogo: catalogo() });
    if (!previa.ok) throw new Error(previa.error);
    expect(cliente.escrituras()).toBe(0);

    // La tabla de la semana 2: el martes con selector y su elección; el
    // gimnasio fijado y el sábado sin escalera, con su texto y sin selector.
    const tabla = previa.data.lineas[SEM[1]!]!;
    expect(tabla.map((l) => [l.fecha, l.workoutId, l.motivo, l.escalera != null, l.titulo])).toEqual([
      ["2026-10-27", 540, "elegido", true, null],
      ["2026-10-27", null, "fijado", false, "Fuerza A"],
      ["2026-10-31", 502, "sin_celda", false, "Rodaje 50 min"],
    ]);
    const escalera = previa.data.escaleras[tabla[0]!.escalera!]!;
    expect(escalera.peldanos.map((p) => [p.workoutId, p.texto, p.maquina])).toEqual([
      [510, "6x400 Z4", false],
      [520, "7x400 Z4", false],
      [501, "8x400 Z4", false],
      [530, "9x400 Z4", false],
      [540, "10x400 Z4", true],
      [550, "11x400 Z4", false],
    ]);
    // La semana 3 sigue desde su elección por SUS peldaños: el p6.
    expect(previa.data.lineas[SEM[2]!]![0]).toMatchObject({ workoutId: 550, motivo: "sube" });

    const hecho = await duplicarHuecos(cliente, { ...pedido, catalogo: catalogo(), huella: previa.data.huella });
    if (!hecho.ok) throw new Error(hecho.error);
    const prometido = previa.data.destinos.flatMap((d) =>
      d.nuevos.map((h) =>
        huella({
          microcycle_id: h.microcycleId,
          day_of_week: h.dia,
          orden: h.orden,
          discipline: h.disciplina,
          zone: h.zona,
          peldano: h.peldano,
          workout_id: h.workoutId,
          titulo: h.titulo,
          fijado: h.fijado,
          notas: h.notas,
        }),
      ),
    );
    const escrito = (await Promise.all(SEM.slice(1, 3).map((s) => vivosDe(db, s)))).flat().map(huella);
    expect(ordenar(escrito)).toEqual(ordenar(prometido));
    const martesS2 = (await vivosDe(db, SEM[1]!)).find((f) => f.day_of_week === 2 && f.orden === 0)!;
    expect([martesS2.peldano, martesS2.workout_id]).toEqual([5, 540]);
  });

  it("si la biblioteca cambió y su elección ya no es un peldaño de esa escalera, no escribe NADA y lo dice", async () => {
    const martes = await idDelMartes();
    const elecciones = [{ semana: SEM[1]!, origen: martes, workoutId: 540 }];
    const pedido = { planId: PLAN, origenId: SEM[0]!, cuantas: 2, sustituir: false, progresar: true, hoy: "2026-10-01", elecciones };
    const previa = await previsualizarDuplicadoDeHuecos(cliente, { ...pedido, catalogo: catalogo() });
    if (!previa.ok) throw new Error(previa.error);

    // Entre la vista previa y el clic, el peldaño 540 sale de su escalera.
    const conHuella = await duplicarHuecos(cliente, { ...pedido, catalogo: catalogo(540), huella: previa.data.huella });
    expect(conHuella).toEqual({ ok: false, error: MENSAJE_HA_CAMBIADO });
    // Y aunque no llegue la huella: lo elegido se comprueba siempre.
    const sinHuella = await duplicarHuecos(cliente, { ...pedido, catalogo: catalogo(540) });
    expect(sinHuella).toEqual({ ok: false, error: MENSAJE_HA_CAMBIADO });
    expect(cliente.escrituras()).toBe(0);
    expect(await todasDe(db, SEM.slice(1))).toHaveLength(0);
  });

  it("«Escribir otro»: su escalera trae la celda y el nivel de REFERENCIA del hueco, y el peldaño escrito ahí se elige, entra en la huella y se escribe tal cual", async () => {
    // Un objetivo de la rejilla de la biblioteca: sin él no hay dónde escribir otro.
    await db.exec(`update public.objectives set code = 'desarrollo_progresion' where id = 1;`);
    const martes = await idDelMartes();
    const base = { planId: PLAN, origenId: SEM[0]!, cuantas: 2, sustituir: false, progresar: true, hoy: "2026-10-01" };
    const antes = await previsualizarDuplicadoDeHuecos(cliente, { ...base, catalogo: catalogo() });
    if (!antes.ok) throw new Error(antes.error);
    const tabla = antes.data.lineas[SEM[1]!]!;
    const clave = tabla[0]!.escalera!;
    // El martes de series es un hueco de N5 (su `nivel_ref`): ahí se escribe.
    expect(antes.data.escaleras[clave]!.coordenada).toEqual({
      disciplina: "carrera",
      zona: "Z4",
      objetivo: "desarrollo_progresion",
      nivel: 5,
      blockId: 70,
    });
    // El fijado y el sábado sin escalera no tienen selector: ni «Escribir otro».
    expect(tabla.slice(1).map((l) => l.escalera)).toEqual([null, null]);

    // El panel guarda su peldaño nuevo en esa celda y ese nivel: el p7.
    await db.exec(`insert into public.workouts values (560, '12x400 Z4', 'coach_authored');`);
    const conElNuevo = {
      index: [...indice(), { ...indice()[0]!, workoutId: 560, variationIndex: 7 }],
      levelIdByN: new Map([[5, 55]]),
      codigoDeFase: CODIGO_DE_FASE,
    };
    const elecciones = [{ semana: SEM[1]!, origen: martes, workoutId: 560 }];
    const sinElegir = await previsualizarDuplicadoDeHuecos(cliente, { ...base, catalogo: conElNuevo });
    const previa = await previsualizarDuplicadoDeHuecos(cliente, { ...base, elecciones, catalogo: conElNuevo });
    if (!sinElegir.ok || !previa.ok) throw new Error("vista previa");
    expect(previa.data.lineas[SEM[1]!]![0]).toMatchObject({ workoutId: 560, motivo: "elegido", escalera: clave });
    expect(previa.data.escaleras[clave]!.peldanos.at(-1)).toEqual({ workoutId: 560, indice: 7, texto: "12x400 Z4", maquina: false });

    // La huella cubre su elección: con la de la tabla sin elegir no escribe nada.
    expect(previa.data.huella).not.toBe(sinElegir.data.huella);
    const otraHuella = await duplicarHuecos(cliente, { ...base, elecciones, catalogo: conElNuevo, huella: sinElegir.data.huella });
    expect(otraHuella).toEqual({ ok: false, error: MENSAJE_HA_CAMBIADO });
    expect(cliente.escrituras()).toBe(0);

    const hecho = await duplicarHuecos(cliente, { ...base, elecciones, catalogo: conElNuevo, huella: previa.data.huella });
    if (!hecho.ok) throw new Error(hecho.error);
    const martesS2 = (await vivosDe(db, SEM[1]!)).find((f) => f.day_of_week === 2 && f.orden === 0)!;
    expect([martesS2.peldano, martesS2.workout_id]).toEqual([7, 560]);
  });
});

describe("duplicarHuecos — la duración pedida («Pide un entreno»)", () => {
  const MIGRACION_DURACION = readFileSync(
    path.resolve(__dirname, "../../supabase/migrations/20261016200000_duracion_en_huecos_del_grupo.sql"),
    "utf8",
  );

  it("con la migración, cada copia lleva la duración de su hueco de origen (y el que no la tenía, sin ella)", async () => {
    await db.exec(MIGRACION_DURACION);
    await db.exec(
      `update public.group_plan_slots set duracion_pedida_s = 7200 where microcycle_id = '${SEM[0]}' and day_of_week = 2 and orden = 0`,
    );
    const hecho = await duplicarHuecos(clienteDe(db), { planId: PLAN, origenId: SEM[0]!, cuantas: 2, sustituir: false, hoy: "2026-10-01" });
    if (!hecho.ok) throw new Error(hecho.error);
    for (const s of SEM.slice(1, 3)) {
      const filas = (
        await db.query<{ day_of_week: number; orden: number; duracion_pedida_s: number | null }>(
          `select day_of_week, orden, duracion_pedida_s from public.group_plan_slots where microcycle_id = $1 order by day_of_week, orden`,
          [s],
        )
      ).rows;
      expect(filas.map((f) => [f.day_of_week, f.orden, f.duracion_pedida_s])).toEqual([
        [2, 0, 7200],
        [2, 1, null],
        [6, 0, null],
      ]);
    }
  });
});

describe("duplicarHuecos — los retoques rápidos de la vista previa (29-oct-2026)", () => {
  const MIGRACION_DURACION = readFileSync(
    path.resolve(__dirname, "../../supabase/migrations/20261016200000_duracion_en_huecos_del_grupo.sql"),
    "utf8",
  );

  it("lo que dejan los controles (series, zona, duración y otro día) es EXACTAMENTE lo que se escribe", async () => {
    await db.exec(MIGRACION_DURACION);
    // Su jueves de series y su domingo de rodaje, de texto (como los de TrainingPeaks).
    await db.exec(`
      insert into public.group_plan_slots (periodization_id, microcycle_id, day_of_week, orden, discipline, titulo, fijado, duracion_pedida_s)
        values ('${PLAN}', '${SEM[0]}', 4, 0, 'ciclismo', 'Ciclismo\n20''Z1 3x10''Z3/3''Z1 10''Z1', true, 3540),
               ('${PLAN}', '${SEM[0]}', 7, 0, 'carrera', 'Carrera\n45''Z1', true, 2700);
    `);
    const base = { planId: PLAN, origenId: SEM[0]!, cuantas: 1, sustituir: false, hoy: "2026-10-01" };
    const antes = await previsualizarDuplicadoDeHuecos(cliente, base);
    if (!antes.ok) throw new Error(antes.error);
    const lineas = antes.data.lineas[SEM[1]!]!;
    const jueves = lineas.find((l) => l.fecha === "2026-10-29")!;
    const domingo = lineas.find((l) => l.fecha === "2026-11-01")!;

    // El jueves: una serie más y a Z4. El domingo: 5’ más, y al sábado.
    const c1 = controlesDeLaCopia(jueves);
    const conUnaMas = c1.series!.mas!;
    const enZ4 = controlesDeLaCopia({ ...jueves, texto: conUnaMas.titulo, duracionS: conUnaMas.duracionS }).zona!.opciones.find((o) => o.zona === "Z4")!.retoque;
    expect(enZ4.titulo).toBe("Ciclismo\n20'Z1 4x10'Z4/3'Z1 10'Z1");
    const largo = controlesDeLaCopia(domingo).duracion!.mas!;
    expect(largo).toMatchObject({ titulo: "Carrera\n50'Z1", duracionS: 3000 });

    const ediciones = [
      { semana: SEM[1]!, origen: jueves.sourceId, accion: "texto" as const, titulo: enZ4.titulo, duracionS: enZ4.duracionS, distanciaM: enZ4.distanciaM },
      { semana: SEM[1]!, origen: domingo.sourceId, accion: "texto" as const, titulo: largo.titulo, duracionS: largo.duracionS, distanciaM: largo.distanciaM, dia: 6 },
    ];
    const previa = await previsualizarDuplicadoDeHuecos(cliente, { ...base, ediciones });
    if (!previa.ok) throw new Error(previa.error);
    expect(previa.data.huella).not.toBe(antes.data.huella);
    expect(cliente.escrituras()).toBe(0);
    // Sin las ediciones, la huella de la vista previa no vale.
    expect(await duplicarHuecos(cliente, { ...base, huella: previa.data.huella })).toEqual({ ok: false, error: MENSAJE_HA_CAMBIADO });

    const hecho = await duplicarHuecos(cliente, { ...base, ediciones, huella: previa.data.huella });
    if (!hecho.ok) throw new Error(hecho.error);
    const escritas = (
      await db.query<{ day_of_week: number; titulo: string | null; duracion_pedida_s: number | null }>(
        `select day_of_week, titulo, duracion_pedida_s from public.group_plan_slots
          where microcycle_id = $1 and borrado_en is null and titulo is not null and discipline <> 'gimnasio' order by day_of_week`,
        [SEM[1]],
      )
    ).rows;
    expect(escritas).toEqual([
      { day_of_week: 4, titulo: "Ciclismo\n20'Z1 4x10'Z4/3'Z1 10'Z1", duracion_pedida_s: enZ4.duracionS },
      { day_of_week: 6, titulo: "Carrera\n50'Z1", duracion_pedida_s: 3000 },
    ]);
    // Y es lo que prometió la vista previa, copia a copia.
    const prometidas = previa.data.destinos[0]!.nuevos
      .filter((n) => n.titulo != null && n.disciplina !== "gimnasio")
      .map((n) => ({ day_of_week: n.dia, titulo: n.titulo, duracion_pedida_s: n.duracionPedidaS ?? null }))
      .sort((a, b) => a.day_of_week - b.day_of_week);
    expect(escritas).toEqual(prometidas);
  });
});

describe("«Revisar con IA» (2-nov-2026): la corrección validada es una edición más, y vista previa == escritura", () => {
  const MIGRACION_DURACION = readFileSync(
    path.resolve(__dirname, "../../supabase/migrations/20261016200000_duracion_en_huecos_del_grupo.sql"),
    "utf8",
  );
  /** Su biblioteca: la escalera del martes (familia FAMILIA × N5). */
  const catalogo = () => ({
    index: [510, 520, 501, 530, 540, 550].map((workoutId, i) => ({
      workoutId,
      disciplineId: 3,
      zoneId: 4,
      zoneCode: "Z4",
      objectiveId: 1,
      levelId: 55,
      estimatedTss: 50,
      variationIndex: i + 1,
      familyId: FAMILIA,
      blockId: 70,
      source: workoutId === 540 ? "machine_generated" : "coach_authored",
    })) as CatalogBlockRow[],
    levelIdByN: new Map([[5, 55]]),
    codigoDeFase: new Map<number, string>(),
  });
  // Con «Progresar», sin mapa ni corpus ni repertorio (lo que el diálogo devuelve tras la primera vista previa).
  const pedido = {
    planId: PLAN,
    origenId: SEM[0]!,
    cuantas: 2,
    sustituir: false,
    progresar: true,
    hoy: "2026-10-01",
    horasDelMapa: null,
    frecuenciaDelGrupo: null,
    repertorio: null,
  };

  async function sembrarTextos() {
    await db.exec(MIGRACION_DURACION);
    // Su jueves de series en bici y su domingo de rodaje, de texto (como los de TrainingPeaks).
    await db.exec(`
      insert into public.group_plan_slots (periodization_id, microcycle_id, day_of_week, orden, discipline, titulo, fijado, duracion_pedida_s)
        values ('${PLAN}', '${SEM[0]}', 4, 0, 'ciclismo', 'Ciclismo\n20''Z1 3x10''Z3/3''Z1 10''Z1', true, 3540),
               ('${PLAN}', '${SEM[0]}', 7, 0, 'carrera', 'Carrera\n45''Z1', true, 2700);
    `);
  }

  it("el modelo corrige el domingo (+5' de rodaje, válido) y el jueves (a Z5, no): entra el domingo marcado «ia», se escribe EXACTAMENTE eso", async () => {
    await sembrarTextos();
    const delCodigo = await previsualizarDuplicadoDeHuecos(cliente, { ...pedido, catalogo: catalogo() });
    if (!delCodigo.ok) throw new Error(delCodigo.error);
    const copias = delCodigo.data.destinos[0]!.nuevos;
    const domingo = copias.find((n) => n.dia === 7)!;
    expect(domingo.titulo).toBe("Carrera\n45'Z1");

    // El modelo (falso): la semana del código, con el domingo a 50' y el jueves a Z5.
    const textos: Record<number, string> = { 501: "8x400 Z4", 502: "Rodaje 50 min" };
    const semana = copias.flatMap((n) => {
      const s = sesionDeLaCopia(n, (id) => textos[id]);
      if (!s) return [];
      if (n.dia === 7) return [{ ...s, texto: "50'Z1", duracion_s: 3000, cambio: "rodaje +5'" }];
      if (n.dia === 4) return [{ ...s, texto: "20'Z1 3x10'Z5/3'Z1 10'Z1", cambio: "más intensidad" }];
      return [{ ...s, cambio: "igual" }];
    });
    const llamar = vi.fn<LlamadaDelModelo>(async () => ({ text: JSON.stringify(semana), usage: { inputTokens: 9000, outputTokens: 1200 } }));
    const registrar = vi.fn(async () => null);
    const suya = { semana: SEM[2]!, origen: domingo.origenId, accion: "igual" as const };
    const r = await revisarDuplicadoConIA(cliente, { ...pedido, catalogo: catalogo(), ediciones: [suya] }, { llamar, registrar });
    if (!r.ok) throw new Error(r.error);
    // Del plan, nada: la única escritura es la propuesta en la retroalimentación
    // (aquí sin su tabla: no se registra y la revisión sigue igual).
    expect(cliente.escrituras()).toBe(1);
    expect(r.data.decisionId).toBeNull();

    // El prompt es el del banco, con la N y la propuesta del código.
    const prompt = llamar.mock.calls[0]![0];
    expect(prompt).toContain("### Semana N (la que se progresa) — lunes 2026-10-19");
    expect(prompt).toContain("## La propuesta del motor (código)");
    expect(registrar).toHaveBeenCalledWith(expect.objectContaining({ task: "week_progression_review" }));

    expect(r.data).toMatchObject({ estado: "corregida", semana: SEM[1], descartesPorMotivo: { doctrina: 1 } });
    expect(r.data.aceptadas).toEqual([expect.objectContaining({ origen: domingo.origenId, antes: "45'Z1", despues: "50'Z1" })]);
    expect(r.data.mensaje).toBe("La IA corrige 1 sesión (marcadas con «IA»). Quité 1 propuesta de la IA: 1 porque no respetaba la sesión de origen.");
    // Sus ediciones siguen, y la de la IA se suma.
    expect(r.data.ediciones).toEqual([
      suya,
      { semana: SEM[1]!, origen: domingo.origenId, accion: "texto", titulo: "Carrera\n50'Z1", duracionS: 3000, ia: true },
    ]);
    const nuevos = r.data.vista.destinos[0]!.nuevos;
    expect(nuevos.find((n) => n.dia === 7)).toMatchObject({ titulo: "Carrera\n50'Z1", duracionPedidaS: 3000, porQue: "ia", editado: "texto" });
    expect(nuevos.find((n) => n.dia === 4)!.titulo).toBe(copias.find((n) => n.dia === 4)!.titulo);
    expect(r.data.vista.lineas[SEM[1]!]!.find((l) => l.fecha === "2026-11-01")).toMatchObject({ porQue: "ia", texto: "Carrera\n50'Z1" });
    expect(r.data.vista.huella).not.toBe(delCodigo.data.huella);

    // Escribir con lo que devolvió: EXACTAMENTE la vista previa.
    const hecho = await duplicarHuecos(cliente, { ...pedido, catalogo: catalogo(), ediciones: r.data.ediciones, huella: r.data.vista.huella });
    if (!hecho.ok) throw new Error(hecho.error);
    const escritas = (
      await db.query<{ day_of_week: number; titulo: string | null; duracion_pedida_s: number | null }>(
        `select day_of_week, titulo, duracion_pedida_s from public.group_plan_slots
          where microcycle_id = $1 and borrado_en is null and titulo is not null and discipline <> 'gimnasio' order by day_of_week`,
        [SEM[1]],
      )
    ).rows;
    const prometidas = nuevos
      .filter((n) => n.titulo != null && n.disciplina !== "gimnasio")
      .map((n) => ({ day_of_week: n.dia, titulo: n.titulo, duracion_pedida_s: n.duracionPedidaS ?? null }))
      .sort((a, b) => a.day_of_week - b.day_of_week);
    expect(escritas).toEqual(prometidas);
    expect(escritas.find((f) => f.day_of_week === 7)).toEqual({ day_of_week: 7, titulo: "Carrera\n50'Z1", duracion_pedida_s: 3000 });
  });

  it("si el modelo falla, la vista previa es la del código, se dice y no se pierden sus ediciones (las de una IA anterior, fuera)", async () => {
    await sembrarTextos();
    const delCodigo = await previsualizarDuplicadoDeHuecos(cliente, { ...pedido, catalogo: catalogo() });
    if (!delCodigo.ok) throw new Error(delCodigo.error);
    const domingo = delCodigo.data.destinos[0]!.nuevos.find((n) => n.dia === 7)!;
    const deUnaIAAnterior = { semana: SEM[1]!, origen: domingo.origenId, accion: "texto" as const, titulo: "Carrera\n50'Z1", ia: true };
    const r = await revisarDuplicadoConIA(
      cliente,
      { ...pedido, catalogo: catalogo(), ediciones: [deUnaIAAnterior] },
      { llamar: async () => Promise.reject(new Error("503 del proveedor")), registrar: async () => null },
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.data).toMatchObject({ estado: "fallo", ediciones: [], aceptadas: [] });
    expect(r.data.mensaje).toMatch(/sigue como la propuso el código/);
    expect(r.data.vista.huella).toBe(delCodigo.data.huella);
    expect(cliente.escrituras()).toBe(0);
  });

  it("lo que se queda por cambios individuales va al modelo como FIJO, y lo que conteste sobre ello ni entra ni cuenta como descarte (Adarraga 9-nov)", async () => {
    await sembrarTextos();
    // El domingo de la N+1 ya tiene su rodaje, con un cambio individual de un atleta del grupo (p. ej. por lesión).
    await db.exec(`insert into public.athlete_group_members (group_id, athlete_id) values ('${GRUPO}', '${ATLETA_B}');`);
    const queda = (
      await db.query<{ id: string }>(
        `insert into public.group_plan_slots (periodization_id, microcycle_id, day_of_week, orden, discipline, titulo, fijado, duracion_pedida_s)
           values ($1, $2, 7, 0, 'carrera', 'Carrera\n40''Z1', true, 2400) returning id`,
        [PLAN, SEM[1]],
      )
    ).rows[0]!.id;
    await db.query(
      `insert into public.group_slot_overrides (athlete_id, slot_id, tipo, assignment_id, revision_vista, despues) values ($1, $2, 'quitado', null, 1, null)`,
      [ATLETA_B, queda],
    );
    // «Sustituir», como en el caso real: la N+1 ya tenía sus sesiones.
    const conSustituir = { ...pedido, sustituir: true };
    const delCodigo = await previsualizarDuplicadoDeHuecos(cliente, { ...conSustituir, catalogo: catalogo() });
    if (!delCodigo.ok) throw new Error(delCodigo.error);
    const destino = delCodigo.data.destinos[0]!;
    expect(destino.nuevos.some((n) => n.dia === 7)).toBe(false);
    expect(destino.conservadosDeLaVista).toEqual([expect.objectContaining({ id: queda, dia: 7, duracionPedidaS: 2400 })]);

    // El modelo (falso) devuelve la semana del código y, además, toca el domingo fijado.
    const semana = [
      ...destino.nuevos.flatMap((n) => {
        const s = sesionDeLaCopia(n, (id) => ({ 501: "8x400 Z4", 502: "Rodaje 50 min" })[id]);
        return s ? [{ ...s, cambio: "igual" }] : [];
      }),
      { dia: 7, disciplina: "carrera", texto: "60'Z1", duracion_s: 3600, distancia_m: null, cambio: "rodaje más largo" },
    ];
    const llamar = vi.fn<LlamadaDelModelo>(async () => ({ text: JSON.stringify(semana), usage: null }));
    const r = await revisarDuplicadoConIA(cliente, { ...conSustituir, catalogo: catalogo() }, { llamar, registrar: async () => null });
    if (!r.ok) throw new Error(r.error);

    const prompt = llamar.mock.calls[0]![0];
    expect(prompt).toContain("## Sesiones de la N+1 que ya están fijadas");
    expect(prompt).toContain("- **dia 7 (domingo) · carrera** · duracion_s 2400 (40')");
    expect(r.data).toMatchObject({ estado: "sin_cambios", aceptadas: [] });
    expect(r.data.descartadas.filter((d) => d.dia === 7)).toEqual([]);
    expect(cliente.escrituras()).toBe(0);
  });

  it("sin «Progresar» no hay nada que revisar (y no se llama al modelo)", async () => {
    const llamar = vi.fn();
    const r = await revisarDuplicadoConIA(cliente, { ...pedido, progresar: false }, { llamar });
    expect(r).toEqual({ ok: false, error: "«Revisar con IA» va con «Progresar»." });
    expect(llamar).not.toHaveBeenCalled();
  });
});
