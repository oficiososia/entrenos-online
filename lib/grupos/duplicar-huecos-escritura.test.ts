// @vitest-environment node
/**
 * «Duplicar semana» del plan del GRUPO contra un Postgres DE VERDAD en memoria
 * (PGlite, `bd-pglite.ts`), con la tabla `group_plan_slots` de la migración
 * (sus checks y sus claves ajenas). Lo que se exige:
 *   · la vista previa no escribe, y la escritura escribe EXACTAMENTE lo que
 *     enseñó;
 *   · nunca pisa los huecos que ya pusiste en el destino sin la segunda
 *     confirmación; con ella los quita en blando y «Deshacer» los devuelve;
 *   · lo que ya pasó no se toca.
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

import { bdEnMemoria, clienteDe, type ClienteDePrueba } from "@/lib/periodization/mapa-temporada/bd-pglite";
import {
  deshacerDuplicadoDeHuecos,
  duplicarHuecos,
  previsualizarDuplicadoDeHuecos,
} from "./duplicar-huecos-escritura";

const GRUPO = "20000000-0000-0000-0000-000000000001";
const PLAN = "30000000-0000-0000-0000-0000000000a1";
const MESO = "40000000-0000-0000-0000-0000000000b1";
// Seis semanas seguidas, lunes 19-oct … 23-nov.
const LUNES = ["2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"];
const SEM = LUNES.map((_, i) => `50000000-0000-0000-0000-00000000000${i + 1}`);

const ESQUEMA = `
create table public.periodizations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid,
  athlete_id uuid,
  name text not null default 'Plan'
);
create table public.mesocycles (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade
);
create table public.microcycles (
  id uuid primary key default gen_random_uuid(),
  mesocycle_id uuid not null references public.mesocycles(id) on delete cascade,
  week_start date not null,
  microcycle_type text
);
create table public.workouts (id integer primary key);
insert into public.workouts values (501), (502), (777);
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
  check (workout_id is not null or titulo is not null)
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

async function vivosDe(db: PGlite, semana: string) {
  const r = await db.query<{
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
  }>(`select * from public.group_plan_slots where microcycle_id = $1 and borrado_en is null order by day_of_week, orden`, [semana]);
  return r.rows;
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

    const hecho = await duplicarHuecos(cliente, pedido);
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
});

describe("duplicarHuecos — lo tuyo en el destino", () => {
  async function ponerSuyo(): Promise<string> {
    const r = await db.query<{ id: string }>(
      `insert into public.group_plan_slots (periodization_id, microcycle_id, day_of_week, discipline, workout_id, revision)
         values ($1, $2, 4, 'natacion', 777, 2) returning id`,
      [PLAN, SEM[1]],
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

  it("con ella, sustituye (borrado en blando) y «Deshacer» deja todo como estaba", async () => {
    const suyo = await ponerSuyo();
    const hecho = await duplicarHuecos(cliente, { planId: PLAN, origenId: SEM[0]!, cuantas: 2, sustituir: true, hoy: "2026-10-01" });
    if (!hecho.ok) throw new Error(hecho.error);
    expect(hecho.data.quitados).toEqual([suyo]);
    const s2 = await vivosDe(db, SEM[1]!);
    expect(s2).toHaveLength(3);
    expect(s2.some((f) => f.id === suyo)).toBe(false);
    const quitado = await db.query<{ borrado_en: string | null; revision: number }>(
      `select borrado_en, revision from public.group_plan_slots where id = $1`,
      [suyo],
    );
    expect(quitado.rows[0]!.borrado_en).not.toBeNull();
    expect(quitado.rows[0]!.revision).toBe(3);

    const d = await deshacerDuplicadoDeHuecos(cliente, { planId: PLAN, creados: hecho.data.creados, quitados: hecho.data.quitados });
    if (!d.ok) throw new Error(d.error);
    expect(d.data).toEqual({ quitadas: 6, devueltos: 1 });
    expect((await vivosDe(db, SEM[1]!)).map((f) => f.id)).toEqual([suyo]);
    expect(await vivosDe(db, SEM[2]!)).toHaveLength(0);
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
