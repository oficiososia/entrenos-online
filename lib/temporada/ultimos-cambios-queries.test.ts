// @vitest-environment node
/**
 * «Últimos cambios» de una temporada DE VERDAD sobre Postgres en memoria
 * (PGlite): esquema mínimo con los nombres de columna reales, la migración
 * 20261220150000 (temporada_instantaneas) y la de la biblioteca
 * 20261220120000 (ultimos_cambios), leída de su rama con `git show` (no se
 * copia a esta rama). Todo corre como `authenticated` con el `auth.uid()` del
 * entrenador, así que mandan la RLS y los GRANT.
 *
 * Comprueba: sin la tabla genérica no se apunta nada ni se lee la temporada;
 * apuntar + deshacer devuelve la temporada sin tocar lo hecho; deshacer uno
 * antiguo deshace los de encima; otro entrenador no puede; un grupo no se
 * apunta; los cambios a mano seguidos se juntan, pero otro apunte entre
 * medias (una aplicación del grupo) o un deshacer corta la racha (M10).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, clienteDe, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

import { apuntarAntesDe, apuntarCambioAMano, deshacerCambio, listarCambios } from "./ultimos-cambios-queries";

vi.setConfig(TIEMPOS_PGLITE);

const MIGRACION = readFileSync(path.resolve(__dirname, "../../supabase/migrations/20261220150000_periodizacion_rediseno.sql"), "utf8");

// La migración de `ultimos_cambios` ya vive en el repo (antes se leía de la
// rama de la biblioteca, que se fusionó y se borró: los tests se saltaban).
const CAMBIOS = readFileSync(path.resolve(__dirname, "../../supabase/migrations/20261220120000_ultimos_cambios.sql"), "utf8");

const ANA = "00000000-0000-0000-0000-0000000000a1";
const LUIS = "00000000-0000-0000-0000-0000000000b2";
const ATLETA = "10000000-0000-0000-0000-000000000001";
const GRUPO = "20000000-0000-0000-0000-000000000001";
const PLAN = "30000000-0000-0000-0000-000000000001";
const PLAN_GRUPO = "30000000-0000-0000-0000-000000000002";
const B1 = "40000000-0000-0000-0000-000000000001";
const B2 = "40000000-0000-0000-0000-000000000002";
const S1 = "50000000-0000-0000-0000-000000000001";
const S2 = "50000000-0000-0000-0000-000000000002";
const A1 = "60000000-0000-0000-0000-000000000001";
const HECHA = "60000000-0000-0000-0000-000000000002";
const GYM = "60000000-0000-0000-0000-000000000003";
const NUEVA = "60000000-0000-0000-0000-000000000004";
const NUEVA_HECHA = "60000000-0000-0000-0000-000000000005";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public to anon, authenticated;
create table public.athletes (id uuid primary key, coach_id uuid not null references auth.users(id));
create table public.athlete_groups (id uuid primary key, coach_id uuid not null references auth.users(id));
create table public.carreras (id uuid primary key);
create table public.periodizations (
  id uuid primary key,
  athlete_id uuid references public.athletes(id),
  group_id uuid references public.athlete_groups(id)
);
create table public.mesocycles (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  phase_id integer not null,
  order_index integer not null,
  start_date date not null,
  end_date date not null,
  weekly_hours_target numeric
);
create table public.microcycles (
  id uuid primary key default gen_random_uuid(),
  mesocycle_id uuid not null references public.mesocycles(id) on delete cascade,
  week_start date not null,
  materialized_at timestamptz
);
create table public.workout_assignments (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid references public.microcycles(id) on delete cascade,
  periodization_id uuid references public.periodizations(id),
  scheduled_date date,
  workout_id integer,
  session_id uuid,
  status text not null default 'planned' check (status in ('planned','completed','skipped')),
  athlete_rpe integer,
  is_manual_override boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.strength_session_items (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.workout_assignments(id) on delete cascade,
  exercise_id integer not null,
  ord integer not null,
  sets integer,
  reps integer,
  duration_s integer,
  pct_1rm numeric,
  rest_s integer,
  principal boolean,
  note text
);
create table public.intervals_activities (
  id uuid primary key default gen_random_uuid(),
  matched_assignment_id uuid references public.workout_assignments(id) on delete set null
);
create table public.group_plan_slots (id uuid primary key default gen_random_uuid(), periodization_id uuid not null references public.periodizations(id));
create table public.group_plan_applications (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id),
  version integer not null
);
create function public.fn_athlete_managed_by_coach(p_athlete_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p_athlete_id and a.coach_id = (select auth.uid()));
$$;
create function public.fn_periodization_managed_by_coach(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from periodizations p
      left join athletes a on a.id = p.athlete_id
      left join athlete_groups g on g.id = p.group_id
    where p.id = p_id and (a.coach_id = (select auth.uid()) or g.coach_id = (select auth.uid()))
  );
$$;
-- La temporada, de su entrenador (como en producción, por RLS).
alter table public.periodizations enable row level security;
create policy periodizations_coach on public.periodizations for all to authenticated using (public.fn_periodization_managed_by_coach(id));
grant select, insert, update, delete on all tables in schema public to authenticated;
insert into auth.users values ('${ANA}'), ('${LUIS}');
insert into public.athletes values ('${ATLETA}', '${ANA}');
insert into public.athlete_groups values ('${GRUPO}', '${ANA}');
insert into public.periodizations (id, athlete_id) values ('${PLAN}', '${ATLETA}');
insert into public.periodizations (id, group_id) values ('${PLAN_GRUPO}', '${GRUPO}');
insert into public.mesocycles (id, periodization_id, phase_id, order_index, start_date, end_date) values ('${B1}', '${PLAN}', 1, 0, '2027-01-04', '2027-01-17');
insert into public.microcycles (id, mesocycle_id, week_start) values ('${S1}', '${B1}', '2027-01-04');
insert into public.workout_assignments (id, microcycle_id, periodization_id, scheduled_date, workout_id, status) values
  ('${A1}', '${S1}', '${PLAN}', '2027-01-05', 10, 'planned'),
  ('${HECHA}', '${S1}', '${PLAN}', '2027-01-04', 11, 'completed');
insert into public.workout_assignments (id, microcycle_id, periodization_id, scheduled_date, status) values ('${GYM}', '${S1}', '${PLAN}', '2027-01-06', 'planned');
insert into public.strength_session_items (assignment_id, exercise_id, ord, sets) values ('${GYM}', 7, 1, 3);
insert into public.intervals_activities (matched_assignment_id) values ('${HECHA}');
`;

async function como(db: PGlite, sub: string): Promise<void> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub}', false); set role authenticated;`);
}

const uno = async <T>(db: PGlite, q: string) => (await db.query<T>(q)).rows;

describe("sin la tabla genérica ultimos_cambios", () => {
  it("apuntar no lee la temporada ni escribe, y la lista dice que está apagado", async () => {
    const db = await pgliteCon([ESQUEMA, MIGRACION]);
    await como(db, ANA);
    const c = clienteDe(db);
    expect(await apuntarAntesDe(c, { planId: PLAN, tipo: "rellenar" })).toBeNull();
    expect(c.escrituras()).toBe(0);
    expect(await uno(db, "select * from temporada_instantaneas")).toHaveLength(0);
    expect(await listarCambios(c, PLAN, new Date(), ANA)).toEqual({ ok: true, sinTabla: true, data: [] });
  });
});

describe("con ultimos_cambios (migración de la biblioteca)", () => {
  const abrir = async () => {
    const db = await pgliteCon([ESQUEMA, MIGRACION, CAMBIOS]);
    await como(db, ANA);
    return { db, c: clienteDe(db) };
  };

  it("apuntar + deshacer devuelve la temporada, sin tocar lo hecho ni lo hecho después", async () => {
    const { db, c } = await abrir();
    const id = await apuntarAntesDe(c, { planId: PLAN, tipo: "rellenar", donde: "Ana · Semana 1", detalle: "Semana tipo" });
    expect(id).toMatch(/^[0-9a-f-]{36}$/);

    // La escritura: mueve A1, borra el gimnasio, añade dos (una se hace luego), estira el bloque y añade otro.
    await db.exec(`
      update workout_assignments set scheduled_date = '2027-01-09' where id = '${A1}';
      delete from workout_assignments where id = '${GYM}';
      insert into workout_assignments (id, microcycle_id, periodization_id, scheduled_date, workout_id) values
        ('${NUEVA}', '${S1}', '${PLAN}', '2027-01-07', 12),
        ('${NUEVA_HECHA}', '${S1}', '${PLAN}', '2027-01-08', 13);
      update mesocycles set end_date = '2027-01-31' where id = '${B1}';
      insert into mesocycles (id, periodization_id, phase_id, order_index, start_date, end_date) values ('${B2}', '${PLAN}', 2, 1, '2027-02-01', '2027-02-07');
      insert into microcycles (id, mesocycle_id, week_start) values ('${S2}', '${B2}', '2027-02-01');
      insert into workout_assignments (microcycle_id, periodization_id, scheduled_date, workout_id) values ('${S2}', '${PLAN}', '2027-02-02', 14);
      update workout_assignments set status = 'completed', athlete_rpe = 6 where id = '${NUEVA_HECHA}';
    `);

    const lista = await listarCambios(c, PLAN, new Date(), ANA);
    expect(lista.ok && lista.data.map((x) => [x.que, x.donde, x.deshecho])).toEqual([["Rellenar la semana · Semana tipo", "Ana · Semana 1", false]]);

    const r = await deshacerCambio(c, id!, ANA);
    expect(r).toEqual({ ok: true, data: { planId: PLAN, puestas: 2, borradas: 2, conservadas: 1, deshechos: 1 } });

    const sesiones = await uno<{ id: string; scheduled_date: string; status: string }>(
      db,
      `select id::text, scheduled_date::text, status from workout_assignments order by id`,
    );
    expect(sesiones).toEqual([
      { id: A1, scheduled_date: "2027-01-05", status: "planned" },
      { id: HECHA, scheduled_date: "2027-01-04", status: "completed" },
      { id: GYM, scheduled_date: "2027-01-06", status: "planned" },
      { id: NUEVA_HECHA, scheduled_date: "2027-01-08", status: "completed" },
    ]);
    expect(await uno(db, `select exercise_id, ord, sets, reps from strength_session_items where assignment_id = '${GYM}'`)).toEqual([{ exercise_id: 7, ord: 1, sets: 3, reps: null }]);
    expect(await uno(db, `select id::text, end_date::text from mesocycles`)).toEqual([{ id: B1, end_date: "2027-01-17" }]);
    expect(await uno(db, `select id::text from microcycles`)).toEqual([{ id: S1 }]);
    // La actividad del reloj sigue vinculada a lo hecho.
    expect(await uno(db, `select matched_assignment_id::text as m from intervals_activities`)).toEqual([{ m: HECHA }]);

    const despues = await listarCambios(c, PLAN, new Date(), ANA);
    expect(despues.ok && despues.data[0]?.deshecho).toBe(true);
    expect(await deshacerCambio(c, id!, ANA)).toEqual({ ok: false, error: "Ese cambio ya estaba deshecho." });
  });

  it("deshacer uno antiguo vuelve a antes de él y marca deshechos los de encima (avisado en la lista)", async () => {
    const { db, c } = await abrir();
    const primero = await apuntarAntesDe(c, { planId: PLAN, tipo: "a_mano" });
    await db.exec(`update workout_assignments set scheduled_date = '2027-01-07' where id = '${A1}'`);
    const segundo = await apuntarAntesDe(c, { planId: PLAN, tipo: "duplicar" });
    await db.exec(`insert into workout_assignments (id, microcycle_id, periodization_id, scheduled_date, workout_id) values ('${NUEVA}', '${S1}', '${PLAN}', '2027-01-08', 12)`);

    const lista = await listarCambios(c, PLAN, new Date(), ANA);
    if (!lista.ok) throw new Error(lista.error);
    expect(lista.data.map((x) => x.id)).toEqual([segundo, primero]);
    expect(lista.data[0]!.aviso).toBeNull();
    expect(lista.data[1]!.aviso).toMatch(/el cambio posterior/);

    const r = await deshacerCambio(c, primero!, ANA);
    expect(r.ok && r.data.deshechos).toBe(2);
    expect(await uno(db, `select id::text, scheduled_date::text from workout_assignments where status = 'planned' order by id`)).toEqual([
      { id: A1, scheduled_date: "2027-01-05" },
      { id: GYM, scheduled_date: "2027-01-06" },
    ]);
    const tras = await listarCambios(c, PLAN, new Date(), ANA);
    expect(tras.ok && tras.data.every((x) => x.deshecho)).toBe(true);
  });

  it("otro entrenador no ve ni deshace el cambio; un grupo no se apunta", async () => {
    const { db, c } = await abrir();
    expect(await apuntarAntesDe(c, { planId: PLAN_GRUPO, tipo: "grupo" })).toBeNull();
    const id = await apuntarAntesDe(c, { planId: PLAN, tipo: "bloques" });
    await como(db, LUIS);
    expect(await apuntarAntesDe(c, { planId: PLAN, tipo: "a_mano" })).toBeNull();
    expect(await deshacerCambio(c, id!, LUIS)).toEqual({ ok: false, error: "No encuentro ese cambio." });
    expect(await listarCambios(c, PLAN, new Date(), LUIS)).toEqual({ ok: true, sinTabla: false, data: [] });
  });

  // `apuntarCambioAMano` busca la temporada con un select embebido que este
  // cliente no entiende: se contesta aquí con la temporada de la sesión.
  const conTemporada = (c: ReturnType<typeof clienteDe>) =>
    new Proxy(c, {
      get(t, k, r) {
        if (k !== "from") return Reflect.get(t, k, r);
        return (tabla: string) => {
          const q = t.from(tabla);
          if (tabla !== "workout_assignments") return q;
          return new Proxy(q, {
            get(qt, qk, qr) {
              if (qk !== "select") return Reflect.get(qt, qk, qr);
              return (cols?: string, ...resto: unknown[]) =>
                cols?.includes("(")
                  ? { eq: () => ({ maybeSingle: async () => ({ data: { microcycles: { mesocycles: { periodization_id: PLAN } } }, error: null }) }) }
                  : (qt as unknown as { select: (...a: unknown[]) => unknown }).select(cols, ...resto);
            },
          });
        };
      },
    });
  const minutos = (n: number) => new Date(Date.now() + n * 60_000);

  it("varios cambios a mano seguidos son uno solo", async () => {
    const { db, c } = await abrir();
    const cc = conTemporada(c);
    const uno1 = await apuntarCambioAMano(cc, { assignmentId: A1 }, minutos(0), ANA);
    expect(uno1).toMatch(/^[0-9a-f-]{36}$/);
    expect(await apuntarCambioAMano(cc, { assignmentId: A1 }, minutos(7), ANA)).toBe(uno1);
    expect(await uno(db, `select tipo from ultimos_cambios`)).toEqual([{ tipo: "a_mano" }]);
  });

  it("M10: una aplicación del grupo entre dos cambios a mano corta la racha (dos filas a_mano)", async () => {
    const { db, c } = await abrir();
    const cc = conTemporada(c);
    const primero = await apuntarCambioAMano(cc, { assignmentId: A1 }, minutos(0), ANA);
    const grupo = await apuntarAntesDe(c, { planId: PLAN, tipo: "grupo" });
    expect(grupo).toMatch(/^[0-9a-f-]{36}$/);
    const segundo = await apuntarCambioAMano(cc, { assignmentId: A1 }, minutos(7), ANA);
    expect(segundo).toMatch(/^[0-9a-f-]{36}$/);
    expect(segundo).not.toBe(primero);
    expect(await uno(db, `select count(*)::int as n from ultimos_cambios where tipo = 'a_mano'`)).toEqual([{ n: 2 }]);
  });

  it("un a mano deshecho no se reutiliza", async () => {
    const { c } = await abrir();
    const cc = conTemporada(c);
    const primero = await apuntarCambioAMano(cc, { assignmentId: A1 }, minutos(0), ANA);
    expect((await deshacerCambio(c, primero!, ANA)).ok).toBe(true);
    const segundo = await apuntarCambioAMano(cc, { assignmentId: A1 }, minutos(1), ANA);
    expect(segundo).toMatch(/^[0-9a-f-]{36}$/);
    expect(segundo).not.toBe(primero);
  });
});
