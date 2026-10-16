// @vitest-environment node
/**
 * La migración 20261014100000_carreras_compartidas.sql, ejecutada DE VERDAD
 * sobre un Postgres en memoria (PGlite) con un esquema mínimo que reproduce
 * las tablas que toca (athletes, grupos, athlete_goal_events, plan del grupo)
 * y el `auth` de Supabase (`auth.uid()` lee `request.jwt.claim.sub`).
 *
 * Comprueba: que migra los datos que ya hay sin perder nada (notas «clave:
 * valor» → campos, el texto libre se queda), que funde la misma carrera de
 * participantes distintos y no la del mismo, que el espejo se mantiene en las
 * dos direcciones, que una carrera compartida no se cambia en silencio desde
 * una participación, que la carrera nacida de una participación se va con la
 * última, y que es idempotente.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261014100000_carreras_compartidas.sql"),
  "utf8",
);

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const OTRO_COACH = "00000000-0000-0000-0000-0000000000c2";
const USER_ANA = "00000000-0000-0000-0000-0000000000a1";
const ANA = "10000000-0000-0000-0000-000000000001";
const LUIS = "10000000-0000-0000-0000-000000000002";
const JAVI = "10000000-0000-0000-0000-000000000003";
const GRUPO = "20000000-0000-0000-0000-000000000001";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create table public.athletes (
  id uuid primary key,
  coach_id uuid not null references auth.users(id),
  user_id uuid references auth.users(id),
  first_name text
);
create table public.athlete_groups (
  id uuid primary key,
  coach_id uuid not null references auth.users(id),
  name text not null
);
create table public.athlete_group_members (
  athlete_id uuid primary key references public.athletes(id) on delete cascade,
  group_id uuid not null references public.athlete_groups(id) on delete cascade,
  objetivos_propios boolean not null default false
);
create function public.fn_mis_grupos() returns setof uuid language sql stable security definer as $$
  select m.group_id from public.athlete_group_members m join public.athletes a on a.id = m.athlete_id
   where a.user_id = auth.uid();
$$;
create table public.periodizations (id uuid primary key default gen_random_uuid(), athlete_id uuid);
create table public.athlete_goal_events (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid references public.athletes(id) on delete cascade,
  event_date date not null,
  name text not null,
  priority text not null check (priority in ('A','B','C')),
  sport text,
  notes text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  distance text,
  periodization_id uuid references public.periodizations(id) on delete cascade,
  target_ctl numeric,
  tsb_target_race_day numeric not null default 20,
  group_id uuid references public.athlete_groups(id) on delete cascade,
  constraint athlete_goal_events_name_check check (char_length(name) between 1 and 120),
  constraint athlete_goal_events_dueno_unico check (num_nonnulls(athlete_id, group_id) = 1)
);
create trigger trg_athlete_goal_events_updated before update on public.athlete_goal_events
  for each row execute function public.set_updated_at();
create table public.group_plan_slots (id uuid primary key default gen_random_uuid(), titulo text);

insert into auth.users values ('${COACH}'), ('${OTRO_COACH}'), ('${USER_ANA}');
insert into public.athletes values
  ('${ANA}', '${COACH}', '${USER_ANA}', 'Ana'),
  ('${LUIS}', '${COACH}', null, 'Luis'),
  ('${JAVI}', '${COACH}', null, 'Javi');
insert into public.athlete_groups values ('${GRUPO}', '${COACH}', 'Adarraga');
insert into public.athlete_group_members values ('${ANA}', '${GRUPO}', false), ('${LUIS}', '${GRUPO}', false);
`;

/** Lo que ya hay en la base antes de la migración (el modelo de hoy). */
const DATOS_DE_HOY = `
insert into public.athlete_goal_events (id, athlete_id, group_id, event_date, name, priority, sport, distance, notes, created_at) values
  -- Una carrera del grupo como la escribe scripts/demo-grupo.ts.
  ('30000000-0000-0000-0000-000000000001', null, '${GRUPO}', '2027-01-30',
   'Liga · Cto. España Duatlón SuperSprint por Clubes + Relevos Mixtos', 'A', 'duathlon', 'custom',
   E'lugar: La Nucía\\nfin: 2027-01-31\\ndistancia real: supersprint\\nformato: por equipos / relevos\\nfuente: https://live2025.fetri.es/Calendar\\nalta: scripts/demo-grupo.ts',
   '2026-10-01'),
  -- La MISMA carrera dada de alta a dos atletas («Añadir también a…»).
  ('30000000-0000-0000-0000-000000000002', '${ANA}', null, '2027-04-03', 'Cto. España Duatlón', 'A', 'duathlon', 'sprint',
   'Llevar bici de repuesto', '2026-10-02'),
  ('30000000-0000-0000-0000-000000000003', '${JAVI}', null, '2027-04-03', 'Cto. España Duatlón', 'B', 'duathlon', 'sprint',
   null, '2026-10-03'),
  -- Dos filas iguales del MISMO atleta: siguen siendo dos.
  ('30000000-0000-0000-0000-000000000004', '${LUIS}', null, '2027-06-01', 'Popular', 'C', 'run', '10k', null, '2026-10-04'),
  ('30000000-0000-0000-0000-000000000005', '${LUIS}', null, '2027-06-01', 'Popular', 'C', 'run', '10k', null, '2026-10-05'),
  -- Una línea que no se entiende (fecha imposible) se queda en las notas.
  ('30000000-0000-0000-0000-000000000006', '${JAVI}', null, '2027-07-01', 'Rara', 'B', 'triathlon', 'olympic',
   E'fin: 2027-02-30\\nlugar: Sevilla\\ntexto libre', '2026-10-06');
`;

/** La base de hoy con la migración ya aplicada (construida una vez; cada test, su copia). */
function nuevaBase(): Promise<PGlite> {
  return pgliteCon([ESQUEMA, DATOS_DE_HOY, MIGRACION]);
}

async function filas<T>(db: PGlite, sql: string): Promise<T[]> {
  return (await db.query<T>(sql)).rows;
}

describe("migración 20261014100000_carreras_compartidas", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await nuevaBase();
  });

  it("convierte cada fila en carrera + participación y no deja ninguna sin carrera", async () => {
    const [{ sin }] = await filas<{ sin: number }>(
      db,
      "select count(*)::int as sin from athlete_goal_events where carrera_id is null",
    );
    expect(sin).toBe(0);
    const [{ total }] = await filas<{ total: number }>(db, "select count(*)::int as total from athlete_goal_events");
    expect(total).toBe(6);
    // 6 filas → 5 carreras: Ana y Javi comparten el Cto. de España; las dos de Luis no.
    const [{ carreras }] = await filas<{ carreras: number }>(db, "select count(*)::int as carreras from carreras");
    expect(carreras).toBe(5);
  });

  it("pasa las notas «clave: valor» de la carrera del grupo a sus campos y deja el resto", async () => {
    const [c] = await filas<Record<string, unknown>>(
      db,
      `select c.* , c.fecha_fin::text as fin, e.notes, e.distance as distancia_espejo from carreras c
         join athlete_goal_events e on e.carrera_id = c.id
        where e.id = '30000000-0000-0000-0000-000000000001'`,
    );
    expect(c.lugar).toBe("La Nucía");
    expect(c.fin).toBe("2027-01-31");
    expect(c.distancia_oficial).toBe("supersprint");
    expect(c.distancia).toBe("sprint");
    expect(c.distancia_espejo).toBe("sprint");
    expect(c.por_equipos).toBe(true);
    expect(c.fuente).toBe("https://live2025.fetri.es/Calendar");
    expect(c.alta).toBe("importacion");
    expect(c.alta_detalle).toBe("scripts/demo-grupo.ts");
    expect(c.notes).toBeNull();
  });

  it("funde la misma carrera de participantes distintos y conserva lo de cada uno", async () => {
    const r = await filas<{ id: string; carrera_id: string; priority: string; notes: string | null }>(
      db,
      `select id, carrera_id, priority, notes from athlete_goal_events
        where id in ('30000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000003') order by id`,
    );
    expect(r[0].carrera_id).toBe(r[1].carrera_id);
    expect(r.map((x) => x.priority)).toEqual(["A", "B"]);
    expect(r[0].notes).toBe("Llevar bici de repuesto");
    const luis = await filas<{ carrera_id: string }>(db, `select carrera_id from athlete_goal_events where athlete_id = '${LUIS}'`);
    expect(new Set(luis.map((x) => x.carrera_id)).size).toBe(2);
  });

  it("una línea que no se entiende se queda en las notas (nada se tira)", async () => {
    const [r] = await filas<{ notes: string; lugar: string; fecha_fin: string | null }>(
      db,
      `select e.notes, c.lugar, c.fecha_fin from athlete_goal_events e join carreras c on c.id = e.carrera_id
        where e.id = '30000000-0000-0000-0000-000000000006'`,
    );
    expect(r.lugar).toBe("Sevilla");
    expect(r.fecha_fin).toBeNull();
    expect(r.notes).toBe("fin: 2027-02-30\ntexto libre");
  });

  it("es idempotente: aplicarla otra vez no cambia nada", async () => {
    const antes = await filas(db, "select id, carrera_id, notes, distance from athlete_goal_events order by id");
    await db.exec(MIGRACION);
    const despues = await filas(db, "select id, carrera_id, notes, distance from athlete_goal_events order by id");
    expect(despues).toEqual(antes);
    const [{ carreras }] = await filas<{ carreras: number }>(db, "select count(*)::int as carreras from carreras");
    expect(carreras).toBe(5);
  });

  it("el alta de siempre (sin carrera) crea su carrera y la enlaza", async () => {
    await db.exec(
      `insert into athlete_goal_events (athlete_id, event_date, name, priority, sport, distance)
       values ('${LUIS}', '2027-09-25', 'Cto. España Triatlón', 'A', 'triathlon', 'olympic')`,
    );
    const [r] = await filas<{ nombre: string; alta: string; coach_id: string }>(
      db,
      `select c.nombre, c.alta, c.coach_id from athlete_goal_events e join carreras c on c.id = e.carrera_id
        where e.name = 'Cto. España Triatlón'`,
    );
    expect(r).toEqual({ nombre: "Cto. España Triatlón", alta: "participacion", coach_id: COACH });
  });

  it("apuntar a una carrera copia su espejo; cambiar la carrera lo propaga a todos", async () => {
    const [{ id: carreraId }] = await filas<{ id: string }>(
      db,
      `insert into carreras (coach_id, nombre, fecha, deporte, distancia, alta)
       values ('${COACH}', 'Copa del Rey', '2027-05-15', 'triathlon', 'sprint', 'calendario') returning id`,
    );
    await db.exec(
      `insert into athlete_goal_events (carrera_id, group_id, event_date, name, priority)
         values ('${carreraId}', '${GRUPO}', '1999-01-01', 'lo que sea', 'A');
       insert into athlete_goal_events (carrera_id, athlete_id, event_date, name, priority)
         values ('${carreraId}', '${JAVI}', '1999-01-01', 'lo que sea', 'B');`,
    );
    let espejo = await filas<{ name: string; event_date: string }>(
      db,
      `select name, event_date::text from athlete_goal_events where carrera_id = '${carreraId}'`,
    );
    expect(espejo).toHaveLength(2);
    expect(espejo.every((e) => e.name === "Copa del Rey" && e.event_date === "2027-05-15")).toBe(true);

    await db.exec(`update carreras set fecha = '2027-05-16', nombre = 'Copa del Rey y de la Reina' where id = '${carreraId}'`);
    espejo = await filas(db, `select name, event_date::text from athlete_goal_events where carrera_id = '${carreraId}'`);
    expect(espejo.every((e) => e.name === "Copa del Rey y de la Reina" && e.event_date === "2027-05-16")).toBe(true);
  });

  it("una carrera COMPARTIDA no se cambia desde una participación: error explícito", async () => {
    await expect(
      db.exec(`update athlete_goal_events set event_date = '2027-04-10' where id = '30000000-0000-0000-0000-000000000002'`),
    ).rejects.toThrow(/la comparten 1 participantes más/);
    // La prioridad (de cada participante) sí se cambia.
    await db.exec(`update athlete_goal_events set priority = 'B' where id = '30000000-0000-0000-0000-000000000002'`);
  });

  it("una carrera de UN solo participante se cambia desde su participación (el editar de siempre)", async () => {
    await db.exec(`update athlete_goal_events set name = 'Rara (cambiada)', event_date = '2027-07-02' where id = '30000000-0000-0000-0000-000000000006'`);
    const [c] = await filas<{ nombre: string; fecha: string }>(
      db,
      `select c.nombre, c.fecha::text from carreras c join athlete_goal_events e on e.carrera_id = c.id
        where e.id = '30000000-0000-0000-0000-000000000006'`,
    );
    expect(c).toEqual({ nombre: "Rara (cambiada)", fecha: "2027-07-02" });
  });

  it("borrar la última participación borra la carrera nacida de ella, no la del calendario", async () => {
    const [{ carrera_id }] = await filas<{ carrera_id: string }>(
      db,
      "select carrera_id from athlete_goal_events where id = '30000000-0000-0000-0000-000000000006'",
    );
    await db.exec("delete from athlete_goal_events where id = '30000000-0000-0000-0000-000000000006'");
    expect(await filas(db, `select 1 from carreras where id = '${carrera_id}'`)).toHaveLength(0);

    const [{ id }] = await filas<{ id: string }>(
      db,
      `insert into carreras (coach_id, nombre, fecha, alta) values ('${COACH}', 'Del calendario', '2027-08-01', 'calendario') returning id`,
    );
    await db.exec(`insert into athlete_goal_events (carrera_id, athlete_id, event_date, name, priority) values ('${id}', '${LUIS}', '2027-08-01', 'x', 'C')`);
    await db.exec(`delete from athlete_goal_events where carrera_id = '${id}'`);
    expect(await filas(db, `select 1 from carreras where id = '${id}'`)).toHaveLength(1);
  });

  it("borrar un atleta se lleva su carrera suelta (la cascada no deja huérfanas)", async () => {
    const [{ carrera_id }] = await filas<{ carrera_id: string }>(
      db,
      "select carrera_id from athlete_goal_events where id = '30000000-0000-0000-0000-000000000006'",
    );
    await db.exec(`delete from athletes where id = '${JAVI}'`);
    expect(await filas(db, `select 1 from carreras where id = '${carrera_id}'`)).toHaveLength(0);
  });

  it("no deja apuntar a una carrera de otro entrenador", async () => {
    const [{ id }] = await filas<{ id: string }>(
      db,
      `insert into carreras (coach_id, nombre, fecha) values ('${OTRO_COACH}', 'Ajena', '2027-08-01') returning id`,
    );
    await expect(
      db.exec(`insert into athlete_goal_events (carrera_id, athlete_id, event_date, name, priority) values ('${id}', '${LUIS}', '2027-08-01', 'x', 'C')`),
    ).rejects.toThrow(/no es del calendario/);
  });

  it("la baja de una carrera heredada no la quita el propio atleta, sí su entrenador", async () => {
    const [{ carrera_id }] = await filas<{ carrera_id: string }>(
      db,
      "select carrera_id from athlete_goal_events where id = '30000000-0000-0000-0000-000000000001'",
    );
    await db.exec(
      `insert into athlete_goal_events (carrera_id, athlete_id, event_date, name, priority, participa)
       values ('${carrera_id}', '${ANA}', '2000-01-01', 'x', 'A', false)`,
    );
    await db.exec(`select set_config('request.jwt.claim.sub', '${USER_ANA}', false)`);
    await expect(db.exec(`delete from athlete_goal_events where athlete_id = '${ANA}' and participa = false`)).rejects.toThrow(
      /la gestiona tu entrenador/,
    );
    // Tampoco puede «volver a apuntarse» dándole la vuelta a la baja (decisión 4: solo el entrenador).
    await expect(
      db.exec(`update athlete_goal_events set participa = true where athlete_id = '${ANA}' and participa = false`),
    ).rejects.toThrow(/la gestiona tu entrenador/);
    await db.exec(`select set_config('request.jwt.claim.sub', '${COACH}', false)`);
    await db.exec(`delete from athlete_goal_events where athlete_id = '${ANA}' and participa = false`);
  });

  it("una baja solo puede ser de un atleta y sin plan", async () => {
    const [{ carrera_id }] = await filas<{ carrera_id: string }>(
      db,
      "select carrera_id from athlete_goal_events where id = '30000000-0000-0000-0000-000000000001'",
    );
    await expect(
      db.exec(`update athlete_goal_events set participa = false where id = '30000000-0000-0000-0000-000000000001'`),
    ).rejects.toThrow(/baja_es_de_atleta/);
    expect(carrera_id).toBeTruthy();
  });

  it("el nombre admite hasta 200 caracteres, como el formulario", async () => {
    await db.exec(
      `insert into athlete_goal_events (athlete_id, event_date, name, priority) values ('${LUIS}', '2027-10-01', '${"x".repeat(200)}', 'C')`,
    );
  });

  it("un hueco del plan del grupo puede ser solo para los de una carrera, y esa carrera no se borra en silencio", async () => {
    const [{ carrera_id }] = await filas<{ carrera_id: string }>(
      db,
      "select carrera_id from athlete_goal_events where id = '30000000-0000-0000-0000-000000000001'",
    );
    await db.exec(`insert into group_plan_slots (titulo, carrera_id) values ('Específico', '${carrera_id}')`);
    await expect(db.exec(`delete from carreras where id = '${carrera_id}'`)).rejects.toThrow(/foreign key/i);
  });

  it("qué hacen los días de transición: en la carrera y en la participación, solo las dos palabras del entrenador", async () => {
    const [{ carrera_id }] = await filas<{ carrera_id: string }>(
      db,
      "select carrera_id from athlete_goal_events where id = '30000000-0000-0000-0000-000000000001'",
    );
    // Sin decir nada: null (= solo volumen, lo de antes).
    const [antes] = await filas<{ tipo_transicion: string | null }>(db, `select tipo_transicion from carreras where id = '${carrera_id}'`);
    expect(antes.tipo_transicion).toBeNull();
    await db.exec(`update carreras set tipo_transicion = 'volumen_e_intensidad' where id = '${carrera_id}'`);
    await db.exec(`update athlete_goal_events set tipo_transicion = 'volumen' where id = '30000000-0000-0000-0000-000000000002'`);
    await expect(db.exec(`update carreras set tipo_transicion = 'suave' where id = '${carrera_id}'`)).rejects.toThrow(/check/i);
    await expect(
      db.exec(`update athlete_goal_events set tipo_transicion = 'intensidad' where id = '30000000-0000-0000-0000-000000000002'`),
    ).rejects.toThrow(/check/i);
    const [r] = await filas<{ tipo_transicion: string }>(db, `select tipo_transicion from carreras where id = '${carrera_id}'`);
    expect(r.tipo_transicion).toBe("volumen_e_intensidad");
  });

  it("deja dicho en la columna que objetivos_propios queda sin uso (no la borra: el código desplegado la lee)", async () => {
    const [r] = await filas<{ c: string | null }>(
      db,
      `select col_description('public.athlete_group_members'::regclass,
         (select attnum from pg_attribute where attrelid = 'public.athlete_group_members'::regclass and attname = 'objetivos_propios')) as c`,
    );
    expect(r.c).toMatch(/SIN USO/);
  });

  it("afinamiento y transición: en la carrera y, como excepción, en la participación (con su rango)", async () => {
    const [{ carrera_id }] = await filas<{ carrera_id: string }>(
      db,
      "select carrera_id from athlete_goal_events where id = '30000000-0000-0000-0000-000000000001'",
    );
    await db.exec(`update carreras set dias_afinamiento = 4, dias_transicion = 0 where id = '${carrera_id}'`);
    await db.exec(`update athlete_goal_events set dias_afinamiento = 10 where id = '30000000-0000-0000-0000-000000000002'`);
    await expect(db.exec(`update carreras set dias_afinamiento = 43 where id = '${carrera_id}'`)).rejects.toThrow(/check/i);
    // Cambiar los días de la carrera no toca el espejo ni choca con «compartida».
    const [r] = await filas<{ dias_afinamiento: number }>(db, `select dias_afinamiento from carreras where id = '${carrera_id}'`);
    expect(r.dias_afinamiento).toBe(4);
  });
});
