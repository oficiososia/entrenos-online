// @vitest-environment node
/**
 * La migración 20261028120000_casar_actividades_con_libres.sql, ejecutada DE
 * VERDAD sobre un Postgres en memoria (PGlite), encima del esquema mínimo que
 * toca y de las piezas que deja en pie 20261024180000_retira_strava.sql
 * (`asignacion_ocupada`, los dos triggers de `intervals_activities` y el de
 * «hecho coherente»), tal como están en producción el 28-oct.
 *
 * Comprueba la regla única (mismo atleta, mismo día, mismo deporte; la de
 * duración más parecida), que un Libre se casa por su cabecera, el TSS de
 * respaldo de intervals.icu, lo que no se pisa (manual_pair, lo marcado por el
 * atleta, el TSS del entrenador), el recasado al crear o mover una sesión, y
 * el recasado en bloque de lo ya guardado.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

const migracion = (nombre: string) =>
  readFileSync(path.resolve(__dirname, `../../supabase/migrations/${nombre}`), "utf8");
const CASAR = migracion("20261028120000_casar_actividades_con_libres.sql");
const RECASAR = migracion("PROPUESTA_NO_APLICADA_recasar_actividades_sueltas.sql");

const ANA = "10000000-0000-0000-0000-000000000001";
const LUIS = "10000000-0000-0000-0000-000000000002";
const MC_ANA = "30000000-0000-0000-0000-000000000001";
const MC_LUIS = "30000000-0000-0000-0000-000000000002";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table public.athletes (id uuid primary key);
create table public.periodizations (id uuid primary key default gen_random_uuid(), athlete_id uuid not null references public.athletes(id));
create table public.mesocycles (id uuid primary key default gen_random_uuid(), periodization_id uuid not null references public.periodizations(id));
create table public.microcycles (id uuid primary key, mesocycle_id uuid not null references public.mesocycles(id));
create table public.disciplines (id integer primary key, code text not null);
create table public.workout_blocks (id integer primary key, discipline_id integer references public.disciplines(id), target_duration_seconds integer);
create table public.workouts (id integer primary key, block_id integer references public.workout_blocks(id));
create table public.workout_sessions (id uuid primary key, discipline_id integer references public.disciplines(id), total_duration_estimate_s integer);
create table public.workout_assignments (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid references public.microcycles(id) on delete cascade,
  scheduled_date date not null,
  scheduled_time time,
  workout_id integer references public.workouts(id),
  session_id uuid references public.workout_sessions(id),
  custom_description text,
  status text not null default 'planned',
  generated_status text,
  planned_duration_s integer,
  actual_tss numeric,
  actual_tss_source text,
  completed_at timestamptz,
  completed_by text,
  created_at timestamptz not null default now()
);
create table public.strength_session_items (id uuid primary key default gen_random_uuid(), assignment_id uuid references public.workout_assignments(id) on delete cascade);
create table public.intervals_activities (
  id text primary key,
  athlete_id uuid references public.athletes(id) on delete cascade,
  start_date_local timestamptz,
  type text,
  moving_time_s integer,
  elapsed_time_s integer,
  tss numeric,
  training_load integer,
  manual_pair boolean not null default false,
  matched_assignment_id uuid references public.workout_assignments(id) on delete set null
);

insert into public.disciplines values (1, 'natacion'), (2, 'ciclismo'), (3, 'carrera'), (4, 'gimnasio');
insert into public.workout_blocks values (10, 3, 3600), (20, 2, 5400);
insert into public.workouts values (100, 10), (200, 20);
insert into public.athletes values ('${ANA}'), ('${LUIS}');
with p as (insert into public.periodizations (athlete_id) values ('${ANA}') returning id),
     m as (insert into public.mesocycles (periodization_id) select id from p returning id)
insert into public.microcycles select '${MC_ANA}', id from m;
with p as (insert into public.periodizations (athlete_id) values ('${LUIS}') returning id),
     m as (insert into public.mesocycles (periodization_id) select id from p returning id)
insert into public.microcycles select '${MC_LUIS}', id from m;

-- Lo que hay en producción el 28-oct (20261024180000_retira_strava.sql).
create or replace function private.asignacion_ocupada(p_assignment_id uuid, p_excepto_intervals text)
returns boolean language sql stable security definer set search_path to 'public', 'pg_catalog' as $function$
  select exists (
    select 1 from public.intervals_activities ia
     where ia.matched_assignment_id = p_assignment_id
       and ia.id is distinct from p_excepto_intervals
  )
$function$;
create or replace function private.asignacion_libre(p_athlete_id uuid, p_fecha date, p_disciplina text, p_excepto_intervals text)
returns uuid language sql stable as $$ select null::uuid $$;
create or replace function private.trg_intervals_auto_match()
returns trigger language plpgsql security definer set search_path to 'public', 'pg_catalog' as $function$
begin
  perform private.auto_match_intervals_activity(new.id);
  return null;
end;
$function$;
create or replace function private.trg_sincronizar_hecho()
returns trigger language plpgsql security definer set search_path to 'public', 'pg_catalog' as $function$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform private.sincronizar_hecho(old.matched_assignment_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE')
     and new.matched_assignment_id is distinct from
         (case when tg_op = 'UPDATE' then old.matched_assignment_id end) then
    perform private.sincronizar_hecho(new.matched_assignment_id);
  end if;
  return null;
end;
$function$;
-- Se crean aquí para que existan los triggers; la migración las reemplaza.
create or replace function private.auto_match_intervals_activity(p_activity_id text) returns void language sql as $$ select $$;
create or replace function private.sincronizar_hecho(p_assignment_id uuid) returns void language sql as $$ select $$;
create or replace function private.trg_hecho_coherente() returns trigger language plpgsql as $$ begin return new; end $$;

create trigger intervals_activities_auto_match
  after insert or update of type, start_date_local, athlete_id, manual_pair
  on public.intervals_activities
  for each row execute function private.trg_intervals_auto_match();
create trigger intervals_activities_sincronizar_hecho
  after insert or delete or update of matched_assignment_id, tss, start_date_local
  on public.intervals_activities
  for each row execute function private.trg_sincronizar_hecho();
create trigger workout_assignments_hecho_coherente
  before insert or update on public.workout_assignments
  for each row execute function private.trg_hecho_coherente();
`;

let db: PGlite;

async function sesion(campos: Record<string, string | number | null>, mc = MC_ANA): Promise<string> {
  const cols = ["microcycle_id", ...Object.keys(campos)];
  const vals = [mc, ...Object.values(campos)];
  const r = await db.query<{ id: string }>(
    `insert into public.workout_assignments (${cols.join(", ")}) values (${vals.map((_, i) => `$${i + 1}`).join(", ")}) returning id`,
    vals,
  );
  return r.rows[0]!.id;
}

async function actividad(
  id: string,
  campos: { tipo: string; inicio: string; min: number; tss?: number | null; carga?: number | null; atleta?: string },
): Promise<void> {
  await db.query(
    `insert into public.intervals_activities (id, athlete_id, start_date_local, type, moving_time_s, tss, training_load)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [id, campos.atleta ?? ANA, `${campos.inicio}+00`, campos.tipo, campos.min * 60, campos.tss ?? null, campos.carga ?? null],
  );
}

const casada = async (id: string) =>
  (await db.query<{ m: string | null }>(`select matched_assignment_id m from public.intervals_activities where id = $1`, [id]))
    .rows[0]!.m;

const asignacion = async (id: string) =>
  (
    await db.query<{ status: string; actual_tss: string | null; actual_tss_source: string | null; completed_by: string | null }>(
      `select status, actual_tss, actual_tss_source, completed_by from public.workout_assignments where id = $1`,
      [id],
    )
  ).rows[0]!;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(CASAR);
});

describe("la regla única: mismo atleta, mismo día, mismo deporte", () => {
  it("un Libre de «Aplicar» («Carrera\\n45'Z1») se casa por su cabecera, queda hecho y con la carga de intervals.icu", async () => {
    const libre = await sesion({ scheduled_date: "2026-10-26", custom_description: "Carrera\n45'Z1", planned_duration_s: 2700 });
    await actividad("i201822434", { tipo: "Run", inicio: "2026-10-26 10:44:41", min: 46, carga: 10 });

    expect(await casada("i201822434")).toBe(libre);
    expect(await asignacion(libre)).toMatchObject({
      status: "completed",
      completed_by: "actividad",
      actual_tss: "10",
      actual_tss_source: "actividad",
    });
  });

  it("el TSS nuestro manda sobre la carga de intervals.icu", async () => {
    const libre = await sesion({ scheduled_date: "2026-10-24", custom_description: "Ciclismo\n170'Z1" });
    await actividad("i1", { tipo: "Ride", inicio: "2026-10-24 09:47:48", min: 240, tss: 173.9, carga: 145 });
    expect((await asignacion(libre)).actual_tss).toBe("173.9");
  });

  it("si hay varias del mismo deporte, la de duración más parecida; la segunda actividad, la que queda", async () => {
    const corta = await sesion({ scheduled_date: "2026-10-27", custom_description: "Carrera · Rodaje\n30'", planned_duration_s: 1800 });
    const larga = await sesion({ scheduled_date: "2026-10-27", custom_description: "Carrera\n90'Z1", planned_duration_s: 5400 });
    await actividad("i-larga", { tipo: "Run", inicio: "2026-10-27 08:00:00", min: 85 });
    await actividad("i-corta", { tipo: "TrailRun", inicio: "2026-10-27 19:00:00", min: 85 });
    expect(await casada("i-larga")).toBe(larga);
    expect(await casada("i-corta")).toBe(corta);
  });

  it("ni otro deporte, ni otro día, ni otro atleta, ni una saltada, ni un Libre sin cabecera, ni una propuesta", async () => {
    await sesion({ scheduled_date: "2026-10-26", custom_description: "Natación\n3200" });
    await sesion({ scheduled_date: "2026-10-25", custom_description: "Carrera\n45'" });
    await sesion({ scheduled_date: "2026-10-26", custom_description: "Carrera\n45'" }, MC_LUIS);
    await sesion({ scheduled_date: "2026-10-26", custom_description: "Carrera\n45'", status: "skipped" });
    await sesion({ scheduled_date: "2026-10-26", custom_description: "Carrera suave 40'" });
    await sesion({ scheduled_date: "2026-10-26", custom_description: "Carrera\n45'", generated_status: "pending" });
    await actividad("i-run", { tipo: "Run", inicio: "2026-10-26 18:32:04", min: 45 });
    expect(await casada("i-run")).toBeNull();
  });

  it("las del catálogo y las sesiones compuestas siguen casando, por su bloque o su sesión", async () => {
    const cat = await sesion({ scheduled_date: "2026-10-26", workout_id: 200 });
    await db.exec(`insert into public.workout_sessions values ('40000000-0000-0000-0000-000000000001', 1, 3000)`);
    const comp = await sesion({ scheduled_date: "2026-10-26", session_id: "40000000-0000-0000-0000-000000000001" });
    await actividad("i-bici", { tipo: "VirtualRide", inicio: "2026-10-26 07:00:00", min: 90 });
    await actividad("i-nado", { tipo: "OpenWaterSwim", inicio: "2026-10-26 20:00:00", min: 50 });
    expect(await casada("i-bici")).toBe(cat);
    expect(await casada("i-nado")).toBe(comp);
  });

  it("la fuerza: un Libre «Fuerza · …» con una actividad de WeightTraining", async () => {
    const fuerza = await sesion({ scheduled_date: "2026-10-26", custom_description: "Fuerza · 3 x 8 (20) ~65% 1RM" });
    await actividad("i-gym", { tipo: "WeightTraining", inicio: "2026-10-26 12:00:00", min: 45 });
    expect(await casada("i-gym")).toBe(fuerza);
  });

  it("traer otra vez una actividad casada no la cambia de sesión", async () => {
    const primera = await sesion({ scheduled_date: "2026-10-27", custom_description: "Ciclismo\n60'", planned_duration_s: 3600 });
    await actividad("i-b", { tipo: "Ride", inicio: "2026-10-27 10:00:00", min: 100 });
    expect(await casada("i-b")).toBe(primera);
    // Llega otra sesión del mismo día más parecida y se vuelve a guardar la actividad.
    await sesion({ scheduled_date: "2026-10-27", custom_description: "Ciclismo\n100'", planned_duration_s: 6000 });
    await db.exec(`update public.intervals_activities set type = 'Ride', moving_time_s = 6001 where id = 'i-b'`);
    expect(await casada("i-b")).toBe(primera);
  });
});

describe("lo que no se pisa", () => {
  it("una actividad casada o descasada a mano (manual_pair) no la toca nadie", async () => {
    const libre = await sesion({ scheduled_date: "2026-10-26", custom_description: "Carrera\n45'" });
    await db.exec(`
      insert into public.intervals_activities (id, athlete_id, start_date_local, type, moving_time_s, manual_pair)
      values ('i-manual', '${ANA}', '2026-10-26 10:00:00+00', 'Run', 2700, true)`);
    expect(await casada("i-manual")).toBeNull();
    await db.exec(`update public.workout_assignments set scheduled_date = '2026-10-26' where id = '${libre}'`);
    expect(await casada("i-manual")).toBeNull();
    expect((await asignacion(libre)).status).toBe("planned");
  });

  it("el atleta marcó «hecho sin datos» y luego llega la actividad: queda CON la actividad y sigue siendo suya", async () => {
    const nado = await sesion({
      scheduled_date: "2026-10-26",
      custom_description: "Natación\n6x100",
      status: "completed",
      completed_by: "athlete",
    });
    await actividad("i-swim", { tipo: "Swim", inicio: "2026-10-26 07:30:00", min: 55, carga: 40 });
    expect(await casada("i-swim")).toBe(nado);
    expect(await asignacion(nado)).toMatchObject({ status: "completed", completed_by: "athlete", actual_tss: "40" });
  });

  it("el TSS corregido por el entrenador manda", async () => {
    const libre = await sesion({ scheduled_date: "2026-10-26", custom_description: "Carrera\n45'" });
    await db.exec(`update public.workout_assignments set actual_tss = 55, actual_tss_source = 'coach' where id = '${libre}'`);
    await actividad("i-r", { tipo: "Run", inicio: "2026-10-26 10:00:00", min: 45, carga: 30 });
    expect(await asignacion(libre)).toMatchObject({ actual_tss: "55", actual_tss_source: "coach", status: "completed" });
  });

  it("si la carga llega después, el TSS de la sesión la recoge", async () => {
    const libre = await sesion({ scheduled_date: "2026-10-26", custom_description: "Carrera\n45'" });
    await actividad("i-r", { tipo: "Run", inicio: "2026-10-26 10:00:00", min: 45 });
    expect((await asignacion(libre)).actual_tss).toBeNull();
    await db.exec(`update public.intervals_activities set training_load = 36 where id = 'i-r'`);
    expect((await asignacion(libre)).actual_tss).toBe("36");
  });
});

describe("recasar al crear o mover una sesión", () => {
  it("un plan aplicado DESPUÉS de entrenar casa la actividad que ya estaba", async () => {
    await actividad("i-antes", { tipo: "Ride", inicio: "2026-10-27 15:39:54", min: 102, carga: 70 });
    expect(await casada("i-antes")).toBeNull();
    const libre = await sesion({ scheduled_date: "2026-10-27", custom_description: "Ciclismo\n100'Z1", planned_duration_s: 6000 });
    expect(await casada("i-antes")).toBe(libre);
    expect(await asignacion(libre)).toMatchObject({ status: "completed", actual_tss: "70" });
  });

  it("re-aplicar (borrar y crear) vuelve a casar con la nueva", async () => {
    const vieja = await sesion({ scheduled_date: "2026-10-27", custom_description: "Ciclismo\n100'" });
    await actividad("i-x", { tipo: "Ride", inicio: "2026-10-27 10:00:00", min: 100 });
    expect(await casada("i-x")).toBe(vieja);
    await db.exec(`delete from public.workout_assignments where id = '${vieja}'`);
    expect(await casada("i-x")).toBeNull();
    const nueva = await sesion({ scheduled_date: "2026-10-27", custom_description: "Ciclismo\n100'" });
    expect(await casada("i-x")).toBe(nueva);
  });

  it("mover la sesión de día suelta su actividad y casa la del día nuevo", async () => {
    const libre = await sesion({ scheduled_date: "2026-10-26", custom_description: "Carrera\n45'" });
    await actividad("i-26", { tipo: "Run", inicio: "2026-10-26 10:00:00", min: 45 });
    await actividad("i-28", { tipo: "Run", inicio: "2026-10-28 10:00:00", min: 45 });
    expect(await casada("i-26")).toBe(libre);
    await db.exec(`update public.workout_assignments set scheduled_date = '2026-10-28' where id = '${libre}'`);
    expect(await casada("i-26")).toBeNull();
    expect(await casada("i-28")).toBe(libre);
    expect((await asignacion(libre)).status).toBe("completed");
  });

  it("cuando la actividad se suelta, lo que puso el emparejado se retira", async () => {
    const libre = await sesion({ scheduled_date: "2026-10-26", custom_description: "Carrera\n45'" });
    await actividad("i-26", { tipo: "Run", inicio: "2026-10-26 10:00:00", min: 45, carga: 20 });
    await db.exec(`update public.workout_assignments set custom_description = 'Natación\n2000' where id = '${libre}'`);
    expect(await casada("i-26")).toBeNull();
    expect(await asignacion(libre)).toMatchObject({ status: "planned", actual_tss: null, completed_by: null });
  });
});

describe("recasar lo ya guardado (PROPUESTA_NO_APLICADA_recasar_actividades_sueltas.sql)", () => {
  /** Lo que había el 28-oct: actividades sueltas porque el casado no veía los Libres. */
  async function comoEnProduccion() {
    await db.exec(`alter table public.intervals_activities disable trigger intervals_activities_auto_match`);
    await db.exec(`alter table public.workout_assignments disable trigger workout_assignments_recasar`);
    const run = await sesion({ scheduled_date: "2026-10-26", custom_description: "Carrera\n45'Z1", planned_duration_s: 2700 });
    const bici = await sesion({ scheduled_date: "2026-10-27", custom_description: "Ciclismo\n100'Z1", status: "completed", completed_by: "athlete" });
    await actividad("i-run", { tipo: "Run", inicio: "2026-10-26 10:44:41", min: 46, carga: 10 });
    await actividad("i-bici", { tipo: "Ride", inicio: "2026-10-27 10:32:53", min: 129, carga: 56 });
    await actividad("i-suelta", { tipo: "Run", inicio: "2026-10-30 10:00:00", min: 30 });
    await db.exec(`alter table public.intervals_activities enable trigger intervals_activities_auto_match`);
    await db.exec(`alter table public.workout_assignments enable trigger workout_assignments_recasar`);
    return { run, bici };
  }

  /** Los trozos del fichero, por su marcador «-- [PASO n]». */
  const paso = (n: number) => {
    const m = RECASAR.split(/^-- \[PASO (\d)\][^\n]*$/m);
    const i = m.indexOf(String(n));
    return m[i + 1]!;
  };

  it("la vista previa cuenta lo que casaría, el UPDATE lo casa y el deshacer lo devuelve como estaba", async () => {
    const { run, bici } = await comoEnProduccion();

    const previa = await db.query<{ actividad: string; sesion: string }>(paso(1));
    expect(previa.rows.map((r) => [r.actividad, r.sesion])).toEqual([
      ["i-run", run],
      ["i-bici", bici],
    ]);

    await db.exec(paso(2));
    expect(await casada("i-run")).toBe(run);
    expect(await casada("i-bici")).toBe(bici);
    expect(await casada("i-suelta")).toBeNull();
    expect(await asignacion(run)).toMatchObject({ status: "completed", completed_by: "actividad", actual_tss: "10" });
    expect(await asignacion(bici)).toMatchObject({ status: "completed", completed_by: "athlete", actual_tss: "56" });

    await db.exec(paso(3));
    expect(await casada("i-run")).toBeNull();
    expect(await casada("i-bici")).toBeNull();
    expect(await asignacion(run)).toMatchObject({ status: "planned", actual_tss: null });
    // Lo que marcó el atleta sigue marcado; solo se le quita el TSS de la actividad.
    expect(await asignacion(bici)).toMatchObject({ status: "completed", completed_by: "athlete", actual_tss: null });
  });
});
