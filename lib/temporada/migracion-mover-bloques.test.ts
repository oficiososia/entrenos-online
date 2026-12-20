// @vitest-environment node
/**
 * La migración 20261221110000_mover_bloques_transaccional.sql (NO aplicada)
 * ejecutada DE VERDAD sobre PGlite, con el `auth` de Supabase y el rol
 * `authenticated` (SECURITY INVOKER: mandan los GRANT), detrás del código de
 * la app (`moverLosBloques`, `restaurarInstantanea`) con un `rpc` que llama a
 * Postgres como PostgREST.
 *
 * Comprueba: mover y deshacer ida y vuelta (bloques, semanas, sesiones y
 * fechas del plan, también hacia atrás con una semana quitada) y que la
 * instantánea y su apunte se guardan en la misma transacción; que un fallo a
 * mitad no deja NADA (ni el movimiento ni la instantánea); que un reintento
 * se niega; que un plan del grupo y otro entrenador no pueden; y que el
 * REVERTIR deja el esquema como estaba.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, bdEnMemoria, clienteDe } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const participaciones = vi.fn();
vi.mock("@/lib/carreras/leer-carreras", () => ({
  leerObjetivosEfectivos: (...a: unknown[]) => participaciones(...a),
}));

import { moverLosBloques } from "./ancla-mover";
import { leerLoQueSeMueve, MENSAJE_PLAN_DEL_GRUPO } from "./ancla-queries";
import { esContenidoDeInstantanea, type ContenidoDeInstantanea } from "./instantanea";
import { restaurarInstantanea } from "./instantanea-queries";
import { MENSAJES_DE_MOVER, moverEnUnaTransaccion } from "./temporada-transaccional";

const DIR = path.resolve(__dirname, "../../supabase/migrations");
const MIGRACION = readFileSync(path.join(DIR, "20261221110000_mover_bloques_transaccional.sql"), "utf8");
const REVERTIR = readFileSync(path.join(DIR, "REVERTIR_NO_APLICADA_mover_bloques_transaccional.sql"), "utf8");

const ANA = "00000000-0000-0000-0000-0000000000a1";
const EVA = "00000000-0000-0000-0000-0000000000e1";
const ATLETA = "10000000-0000-0000-0000-000000000001";
const PLAN = "30000000-0000-0000-0000-000000000001";
const GRUPO = "30000000-0000-0000-0000-0000000000f1";
const CARRERA = "50000000-0000-0000-0000-000000000001";
const B1 = "60000000-0000-0000-0000-000000000001";
const B2 = "60000000-0000-0000-0000-000000000002";
const s = (n: number) => `70000000-0000-0000-0000-00000000000${n}`;
const HOY = "2026-12-20";

const ESQUEMA_DE_LA_TEMPORADA = `
create role anon; create role authenticated;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public to anon, authenticated;

create table public.athletes (id uuid primary key, coach_id uuid not null);
create table public.carreras (id uuid primary key, nombre text not null, fecha date not null);
create table public.periodizations (
  id uuid primary key,
  athlete_id uuid references public.athletes(id),
  group_id uuid,
  group_plan_id uuid references public.periodizations(id) on delete set null,
  start_date date not null,
  end_date date not null,
  carrera_ancla_id uuid references public.carreras(id) on delete set null,
  carrera_ancla_fecha date,
  check (end_date > start_date),
  check (carrera_ancla_id is null or carrera_ancla_fecha is not null)
);
create table public.mesocycles (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  coach_block_objective text,
  check (end_date > start_date)
);
create table public.microcycles (
  id uuid primary key default gen_random_uuid(),
  mesocycle_id uuid not null references public.mesocycles(id) on delete cascade,
  week_start date not null,
  notes text,
  unique (mesocycle_id, week_start)
);
create table public.workout_assignments (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid not null references public.microcycles(id) on delete cascade,
  scheduled_date date not null,
  status text not null default 'planned',
  custom_description text,
  athlete_rpe int, athlete_feeling text, athlete_feedback text, actual_tss numeric,
  completed_at timestamptz,
  is_manual_override boolean not null default false
);
create table public.strength_session_items (
  id bigint generated always as identity primary key,
  assignment_id uuid not null references public.workout_assignments(id) on delete cascade,
  exercise_id bigint, ord smallint not null, sets smallint not null, reps int, duration_s int, pct_1rm numeric, rest_s int, principal boolean, note text
);
create table public.intervals_activities (id uuid primary key default gen_random_uuid(), matched_assignment_id uuid references public.workout_assignments(id) on delete set null);
create table public.microcycle_tests (id uuid primary key default gen_random_uuid(), microcycle_id uuid not null references public.microcycles(id) on delete cascade);
create table public.microcycle_zone_targets (microcycle_id uuid not null references public.microcycles(id) on delete cascade, is_manual_override boolean not null default false);
create table public.microcycle_plan_volume (microcycle_id uuid not null references public.microcycles(id) on delete cascade, is_manual_override boolean not null default false);
create table public.ai_workout_proposals (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid not null references public.microcycles(id) on delete cascade,
  scheduled_date date not null,
  status text not null default 'pending'
);
create table public.temporada_instantaneas (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  contenido jsonb not null check (jsonb_typeof(contenido) = 'object'),
  created_at timestamptz not null default now()
);
create table public.ultimos_cambios (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ambito text not null check (ambito in ('biblioteca', 'periodizacion')),
  tipo text not null,
  que text not null,
  donde text,
  deshacer jsonb,
  deshecho_at timestamptz,
  created_at timestamptz not null default now()
);
create function public.fn_periodization_managed_by_coach(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from periodizations pp join athletes a on a.id = pp.athlete_id where pp.id = p and a.coach_id = (select auth.uid()))
$$;
create function public.fn_protected_microcycle_ids(p_microcycle_ids uuid[]) returns uuid[] language sql stable as $$
  select coalesce(array_agg(distinct mc.id), '{}')
  from public.microcycles mc
  where mc.id = any(p_microcycle_ids)
    and (
      exists (select 1 from public.workout_assignments wa where wa.microcycle_id = mc.id and (
        wa.status <> 'planned' or wa.athlete_rpe is not null or wa.athlete_feeling is not null
        or wa.athlete_feedback is not null or wa.actual_tss is not null or wa.completed_at is not null or wa.is_manual_override))
      or exists (select 1 from public.microcycle_tests mt where mt.microcycle_id = mc.id)
      or exists (select 1 from public.microcycle_zone_targets zt where zt.microcycle_id = mc.id and zt.is_manual_override)
      or exists (select 1 from public.microcycle_plan_volume pv where pv.microcycle_id = mc.id and pv.is_manual_override)
    );
$$;
grant select, insert, update, delete on all tables in schema public to authenticated;
`;

/**
 * Hoy domingo 20-dic. Construcción (B1): 30-nov, 7-dic, 14-dic (hecha), 21-dic.
 * Específico (B2): 28-dic … 18-ene. La A se ancló el 24-ene y ahora es el 7-feb.
 */
const DATOS = `
insert into auth.users values ('${ANA}'), ('${EVA}');
insert into public.athletes values ('${ATLETA}', '${ANA}');
insert into public.carreras values ('${CARRERA}', 'Vitoria', '2027-02-07');
insert into public.periodizations (id, athlete_id, start_date, end_date, carrera_ancla_id, carrera_ancla_fecha)
  values ('${PLAN}', '${ATLETA}', '2026-11-30', '2027-01-24', '${CARRERA}', '2027-01-24');
insert into public.periodizations (id, athlete_id, group_id, start_date, end_date) values ('${GRUPO}', null, '${GRUPO}', '2026-11-30', '2027-01-24');
insert into public.mesocycles values
  ('${B1}', '${PLAN}', '2026-11-30', '2026-12-27', 'Construcción'),
  ('${B2}', '${PLAN}', '2026-12-28', '2027-01-24', 'Específico');
insert into public.microcycles (id, mesocycle_id, week_start) values
  ('${s(1)}', '${B1}', '2026-11-30'), ('${s(2)}', '${B1}', '2026-12-07'),
  ('${s(3)}', '${B1}', '2026-12-14'), ('${s(4)}', '${B1}', '2026-12-21'),
  ('${s(5)}', '${B2}', '2026-12-28'), ('${s(6)}', '${B2}', '2027-01-04'),
  ('${s(7)}', '${B2}', '2027-01-11'), ('${s(8)}', '${B2}', '2027-01-18');
insert into public.workout_assignments (microcycle_id, scheduled_date, status, completed_at, custom_description) values
  ('${s(3)}', '2026-12-15', 'completed', now(), 'hecha'),
  ('${s(3)}', '2026-12-17', 'planned', null, 'x'),
  ('${s(4)}', '2026-12-22', 'planned', null, 'x'),
  ('${s(4)}', '2026-12-24', 'planned', null, 'x'),
  ('${s(5)}', '2026-12-29', 'planned', null, 'x'),
  ('${s(8)}', '2027-01-23', 'planned', null, 'x');
insert into public.ai_workout_proposals (microcycle_id, scheduled_date) values ('${s(6)}', '2027-01-06');
`;

const JSONB = new Set(["p_mover", "p_nuevas", "p_bloques", "p_contenido", "p_apunte"]);
const ARRAYS = new Set(["p_quitadas", "p_microcycle_ids"]);

let db: PGlite;
let llamadas: Array<{ fn: string; args: Record<string, unknown> }>;

/** El cliente de la app sobre Postgres, con un `rpc` como el de PostgREST (errores con su `code`). */
function cliente() {
  const c = clienteDe(db);
  return {
    ...c,
    rpc: async (fn: string, args: Record<string, unknown>) => {
      llamadas.push({ fn, args });
      const ks = Object.keys(args);
      const sql = `select public.${fn}(${ks
        .map((k, i) => `${k} => $${i + 1}${JSONB.has(k) ? "::jsonb" : ARRAYS.has(k) ? "::uuid[]" : ""}`)
        .join(", ")}) as r`;
      const p = ks.map((k) => (JSONB.has(k) && args[k] != null ? JSON.stringify(args[k]) : args[k]));
      try {
        const r = await db.query<{ r: unknown }>(sql, p);
        return { data: r.rows[0]?.r ?? null, error: null };
      } catch (e) {
        const err = e as { code?: string; message?: string };
        return { data: null, error: { code: err.code, message: err.message ?? String(e) } };
      }
    },
  };
}

async function como(sub: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub}', false); set role authenticated;`);
}
async function comoDueno<T>(f: () => Promise<T>): Promise<T> {
  await db.exec("reset role;");
  try {
    return await f();
  } finally {
    await db.exec("set role authenticated;");
  }
}
const filas = async <T>(sql: string) => comoDueno(async () => (await db.query<T>(sql)).rows);
const ejecutar = (sql: string) => comoDueno(() => db.exec(sql));

/** Todo lo que «Mover» toca, para comparar antes y después. */
async function foto() {
  return {
    plan: await filas(`select start_date, end_date, carrera_ancla_id, carrera_ancla_fecha from public.periodizations where id = '${PLAN}'`),
    bloques: await filas("select id, start_date, end_date from public.mesocycles order by id"),
    semanas: await filas("select id, mesocycle_id, week_start from public.microcycles order by id"),
    sesiones: await filas("select id, microcycle_id, scheduled_date, status from public.workout_assignments order by id"),
    propuestas: await filas("select microcycle_id, scheduled_date from public.ai_workout_proposals order by id"),
  };
}

const historial = async () => ({
  instantaneas: await filas<{ id: string; contenido: ContenidoDeInstantanea }>("select id, contenido from public.temporada_instantaneas"),
  cambios: await filas<{ tipo: string; deshacer: { instantanea_id: string; periodization_id: string } }>("select tipo, deshacer from public.ultimos_cambios"),
});

const carreraEn = async (fecha: string) => {
  await filas(`update public.carreras set fecha = '${fecha}' where id = '${CARRERA}'`);
  participaciones.mockResolvedValue({ data: [{ carrera_id: CARRERA, event_date: fecha, name: "Vitoria", priority: "A" }], error: null });
};

/** «Mover» 2 semanas llamando a la función directamente con el plan que calcula la app. */
async function moverDirecto(c = cliente()) {
  const leido = await leerLoQueSeMueve(c, { planId: PLAN, plan: { inicio: "2026-11-30", fin: "2027-01-24" }, semanas: 2, hoy: HOY });
  if (!leido.ok) throw new Error(leido.error);
  return moverEnUnaTransaccion(c, {
    planId: PLAN,
    hoy: HOY,
    semanas: 2,
    anclaAntes: "2027-01-24",
    anclaNueva: "2027-02-07",
    plan: leido.data.plan,
    instantanea: null,
    apunte: null,
  });
}

beforeEach(async () => {
  db = await bdEnMemoria(ESQUEMA_DE_LA_TEMPORADA);
  await db.exec(DATOS);
  await db.exec(MIGRACION);
  await como(ANA);
  llamadas = [];
  participaciones.mockReset();
  participaciones.mockResolvedValue({ data: [{ carrera_id: CARRERA, event_date: "2027-02-07", name: "Vitoria", priority: "A" }], error: null });
});

describe("migración 20261221110000: mover y deshacer en una transacción", () => {
  it("ida y vuelta: mueve todo en UNA llamada con la instantánea y su apunte, y deshacer lo devuelve todo", async () => {
    const antes = await foto();
    const c = cliente();
    const m = await moverLosBloques(c, { planId: PLAN, coachId: ANA, hoy: HOY, semanasEsperadas: 2 });
    expect(m).toEqual({ ok: true, data: { semanas: 2, movidas: 5, respetadas: 1, quitadas: 0, nuevas: 2, sesiones: 4 } });
    expect(llamadas.map((l) => l.fn)).toContain("mover_bloques");
    expect(c.escrituras()).toBe(0); // nada por PostgREST: todo en la función

    const despues = await foto();
    expect(despues.plan).toEqual([{ start_date: "2026-11-30", end_date: "2027-02-07", carrera_ancla_id: CARRERA, carrera_ancla_fecha: "2027-02-07" }]);
    expect(despues.semanas.length).toBe(10);
    expect(despues.propuestas).toEqual([{ microcycle_id: s(6), scheduled_date: "2027-01-20" }]);

    const h = await historial();
    expect(h.instantaneas).toHaveLength(1);
    expect(esContenidoDeInstantanea(h.instantaneas[0]!.contenido)).toBe(true);
    expect(h.cambios).toEqual([{ tipo: "mover_bloques", deshacer: { instantanea_id: h.instantaneas[0]!.id, periodization_id: PLAN } }]);

    const c2 = cliente();
    const r = await restaurarInstantanea(c2, PLAN, h.instantaneas[0]!.contenido, h.instantaneas[0]!.id);
    expect(r).toEqual({ ok: true, data: { puestas: 4, borradas: 0, conservadas: 0 } });
    expect(llamadas.map((l) => l.fn)).toContain("restaurar_instantanea");
    expect(c2.escrituras()).toBe(0); // deshecho dentro de la función, no paso a paso
    const vuelta = await foto();
    expect({ ...vuelta, propuestas: [] }).toEqual({ ...antes, propuestas: [] });
  });

  it("hacia atrás, con la semana vacía quitada: deshacer la recrea en su lunes sin chocar", async () => {
    await ejecutar(`
      delete from public.workout_assignments where microcycle_id = '${s(3)}';
      update public.workout_assignments set scheduled_date = '2026-12-27' where microcycle_id = '${s(4)}';
    `);
    await carreraEn("2027-01-17");
    const antes = await foto();

    const m = await moverLosBloques(cliente(), { planId: PLAN, coachId: ANA, hoy: HOY, semanasEsperadas: -1 });
    expect(m.ok && m.data.quitadas).toBe(1);
    expect(llamadas.map((l) => l.fn)).toContain("mover_bloques");

    const [inst] = (await historial()).instantaneas;
    const c = cliente();
    const r = await restaurarInstantanea(c, PLAN, inst!.contenido, inst!.id);
    expect(r.ok).toBe(true);
    expect(c.escrituras()).toBe(0);
    expect({ ...(await foto()), propuestas: [] }).toEqual({ ...antes, propuestas: [] });
  });

  it("un fallo a mitad no deja NADA: ni semanas, ni sesiones, ni la instantánea", async () => {
    const antes = await foto();
    // Falla el ÚLTIMO paso (la temporada), con todo lo demás ya escrito.
    await ejecutar(`
      create function public.t_falla() returns trigger language plpgsql as $$ begin raise exception 'corte'; end $$;
      create trigger t_falla before update on public.periodizations for each row execute function public.t_falla();
    `);
    const m = await moverLosBloques(cliente(), { planId: PLAN, coachId: ANA, hoy: HOY, semanasEsperadas: 2 });
    expect(m).toEqual({ ok: false, error: "No se pudieron mover los bloques. No se ha cambiado nada." });
    expect(await foto()).toEqual(antes);
    expect(await historial()).toEqual({ instantaneas: [], cambios: [] });
  });

  it("un fallo a mitad del deshacer tampoco deja nada", async () => {
    const m = await moverLosBloques(cliente(), { planId: PLAN, coachId: ANA, hoy: HOY, semanasEsperadas: 2 });
    expect(m.ok).toBe(true);
    const movido = await foto();
    await ejecutar(`
      create function public.t_falla() returns trigger language plpgsql as $$ begin raise exception 'corte'; end $$;
      create trigger t_falla before update on public.periodizations for each row execute function public.t_falla();
    `);
    const [inst] = (await historial()).instantaneas;
    const r = await restaurarInstantanea(cliente(), PLAN, inst!.contenido, inst!.id);
    expect(r.ok).toBe(false);
    expect(await foto()).toEqual(movido);
  });

  it("el reintento con las semanas ya cambiadas se niega y no mueve dos veces", async () => {
    const primero = await moverDirecto();
    expect(primero.estado).toBe("hecho");
    const movido = await foto();

    // El mismo «Mover» otra vez (un doble clic, un reintento tras un corte).
    const args = llamadas.find((l) => l.fn === "mover_bloques")!.args;
    const otra = await cliente().rpc("mover_bloques", args);
    expect(otra.error?.message).toMatch(/mover:ya_movido/);
    const segundo = await moverDirecto();
    expect(segundo).toEqual({ estado: "error", error: MENSAJES_DE_MOVER.ya_movido });
    expect(await foto()).toEqual(movido);
  });

  it("un plan que recibe el del grupo se niega en SQL", async () => {
    await filas(`update public.periodizations set group_plan_id = '${GRUPO}' where id = '${PLAN}'`);
    const antes = await foto();
    expect(await moverDirecto()).toEqual({ estado: "error", error: MENSAJE_PLAN_DEL_GRUPO });
    expect(await foto()).toEqual(antes);
  });

  it("otro entrenador no puede mover ni deshacer", async () => {
    const m = await moverLosBloques(cliente(), { planId: PLAN, coachId: ANA, hoy: HOY, semanasEsperadas: 2 });
    expect(m.ok).toBe(true);
    const movido = await foto();
    const [inst] = (await historial()).instantaneas;

    await como(EVA);
    // Ella no ve la temporada: la app la para antes; y la función, si la llamara directamente.
    expect(await moverDirecto()).toEqual({ estado: "error", error: "Temporada no encontrada." });
    const r = await restaurarInstantanea(cliente(), PLAN, inst!.contenido, inst!.id);
    expect(r).toEqual({ ok: false, error: "Ya no está guardado cómo era la temporada antes de ese cambio." });
    expect(await foto()).toEqual(movido);
  });

  it("una sesión que caería antes de hoy se niega en SQL aunque la app no lo viera", async () => {
    const c = cliente();
    const leido = await leerLoQueSeMueve(c, { planId: PLAN, plan: { inicio: "2026-11-30", fin: "2027-01-24" }, semanas: 2, hoy: HOY });
    if (!leido.ok) throw new Error(leido.error);
    const t = await moverEnUnaTransaccion(c, {
      planId: PLAN,
      hoy: "2027-01-06", // la sesión del 22-dic iría al 5-ene, ya pasado
      semanas: 2,
      anclaAntes: "2027-01-24",
      anclaNueva: "2027-02-07",
      plan: leido.data.plan,
      instantanea: null,
      apunte: null,
    });
    expect(t).toEqual({ estado: "error", error: MENSAJES_DE_MOVER.al_pasado });
  });

  it("solo authenticated la ejecuta", async () => {
    await db.exec("reset role; set role anon;");
    await expect(db.query(`select public.restaurar_instantanea('${PLAN}')`)).rejects.toThrow(/permission denied/);
  });
});

describe("REVERTIR_NO_APLICADA_mover_bloques_transaccional.sql", () => {
  const esquema = async (d: PGlite) => ({
    funciones: (
      await d.query<{ f: string }>(
        `select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as f
           from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`,
      )
    ).rows.map((r) => r.f),
    restricciones: (
      await d.query<{ c: string }>(
        `select conrelid::regclass || ' ' || pg_get_constraintdef(oid) || ' ' || condeferrable as c
           from pg_constraint where connamespace = 'public'::regnamespace order by 1`,
      )
    ).rows.map((r) => r.c),
  });

  it("deja el esquema como estaba (y se puede volver a aplicar)", async () => {
    const limpia = await bdEnMemoria(ESQUEMA_DE_LA_TEMPORADA);
    const antes = await esquema(limpia);
    await limpia.exec(MIGRACION);
    expect((await esquema(limpia)).funciones).toEqual(
      expect.arrayContaining([expect.stringMatching(/^mover_bloques\(/), expect.stringMatching(/^restaurar_instantanea\(/)]),
    );
    await limpia.exec(REVERTIR);
    expect(await esquema(limpia)).toEqual(antes);
    await limpia.exec(MIGRACION);
    await limpia.exec(REVERTIR);
    expect(await esquema(limpia)).toEqual(antes);
  });
});
