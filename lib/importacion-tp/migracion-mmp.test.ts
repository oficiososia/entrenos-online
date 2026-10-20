// @vitest-environment node
/**
 * La migración 20261015150000_trainingpeaks_mmp.sql, ejecutada DE VERDAD sobre
 * un Postgres en memoria (PGlite) detrás de la de `trainingpeaks_activities`
 * (20261014140000), con el esquema mínimo que tocan (`athletes`,
 * `tp_importaciones`, `fn_athlete_managed_by_coach` y `fn_athlete_is_self` como
 * en producción) y el `auth.uid()` de Supabase.
 *
 * Comprueba lo que la migración promete y ningún código de la app puede
 * comprobar por ella:
 *   · el entrenador guarda y lee la MMP de las sesiones de SUS atletas; otro
 *     entrenador y `anon`, nada; el atleta solo LEE la suya;
 *   · el sello no puede ser una importación ajena;
 *   · la forma: un objeto no vacío de segundos → vatios positivos;
 *   · una MMP por sesión, y no se edita (sin UPDATE): se inserta o se borra;
 *   · deshacer la importación que la guardó la borra aunque la sesión sea de
 *     otra; borrar la sesión se la lleva;
 *   · es idempotente.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

const migracion = (nombre: string) =>
  readFileSync(path.resolve(__dirname, `../../supabase/migrations/${nombre}`), "utf8");
const ACTIVIDADES = migracion("20261014140000_actividades_trainingpeaks.sql");
const MMP = migracion("20261015150000_trainingpeaks_mmp.sql");

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const OTRO = "00000000-0000-0000-0000-0000000000c2";
const USER_ANA = "00000000-0000-0000-0000-0000000000a1";
const ANA = "10000000-0000-0000-0000-000000000001";
const LUIS = "10000000-0000-0000-0000-000000000002";
const IMP_CSV = "20000000-0000-0000-0000-000000000001";
const IMP_FIT = "20000000-0000-0000-0000-000000000003";
const IMP_AJENA = "20000000-0000-0000-0000-000000000002";
const SESION_ANA = "tp-30000000-0000-4000-8000-000000000001";
const SESION_LUIS = "tp-30000000-0000-4000-8000-000000000002";

const ESQUEMA = `
create role anon; create role authenticated;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table public.athletes (
  id uuid primary key,
  coach_id uuid not null references auth.users(id),
  user_id uuid references auth.users(id)
);
alter table public.athletes enable row level security;
create policy athletes_coach on public.athletes for all to authenticated
  using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));

create or replace function public.fn_athlete_managed_by_coach(p_athlete_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from athletes a where a.id = p_athlete_id and a.coach_id = (select auth.uid()));
$function$;
create or replace function public.fn_athlete_is_self(p_athlete_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from athletes a where a.id = p_athlete_id and a.user_id = (select auth.uid()));
$function$;

create table public.tp_importaciones (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references auth.users(id) on delete cascade
);
alter table public.tp_importaciones enable row level security;
create policy tp_importaciones_owner on public.tp_importaciones for all to authenticated
  using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));

grant usage on schema public, auth to authenticated, anon;
grant select, insert, update, delete on public.athletes, public.tp_importaciones to authenticated;
grant execute on function auth.uid() to authenticated, anon;
grant execute on function public.fn_athlete_managed_by_coach(uuid), public.fn_athlete_is_self(uuid) to authenticated;

insert into auth.users values ('${COACH}'), ('${OTRO}'), ('${USER_ANA}');
insert into public.athletes values ('${ANA}', '${COACH}', '${USER_ANA}'), ('${LUIS}', '${OTRO}', null);
insert into public.tp_importaciones (id, coach_id) values
  ('${IMP_CSV}', '${COACH}'), ('${IMP_FIT}', '${COACH}'), ('${IMP_AJENA}', '${OTRO}');
`;

/** Las dos sesiones (una de Ana, del entrenador; otra de Luis, del otro), como superusuario. */
const SESIONES = `
insert into public.trainingpeaks_activities (id, athlete_id, importacion_id, huella, workout_day, sport_type, moving_time_s)
values ('${SESION_ANA}', '${ANA}', '${IMP_CSV}', 'h-ana', '2026-05-10', 'Ride', 3600),
       ('${SESION_LUIS}', '${LUIS}', '${IMP_AJENA}', 'h-luis', '2026-05-10', 'Ride', 3600);
`;

type Resultado = { ok: boolean; error?: string; filas: number };

async function como(db: PGlite, usuario: string | "anon", sql: string): Promise<Resultado> {
  try {
    if (usuario === "anon") await db.exec("select set_config('request.jwt.claim.sub', '', false); set role anon;");
    else await db.exec(`select set_config('request.jwt.claim.sub', '${usuario}', false); set role authenticated;`);
    const r = await db.query(sql);
    return { ok: true, filas: r.rows.length || (r.affectedRows ?? 0) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), filas: 0 };
  } finally {
    await db.exec("reset role;");
  }
}

async function cuenta(db: PGlite): Promise<number> {
  const r = await db.query<{ n: number }>("select count(*)::int as n from public.trainingpeaks_mmp");
  return r.rows[0].n;
}

const guardar = (sesion: string, importacion: string, mmp = '{"5": 812, "60": 455, "1200": 281}') =>
  `insert into public.trainingpeaks_mmp (actividad_id, importacion_id, mmp) values ('${sesion}', '${importacion}', '${mmp}') returning actividad_id`;

describe("migración 20261015150000 · la MMP de los ficheros de TrainingPeaks", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = new PGlite();
    await db.exec(ESQUEMA);
    await db.exec(ACTIVIDADES);
    await db.exec(MMP);
    await db.exec(SESIONES);
  }, 30_000);

  it("es idempotente: aplicarla otra vez no falla ni toca lo que hay", async () => {
    expect(await como(db, COACH, guardar(SESION_ANA, IMP_FIT))).toMatchObject({ ok: true, filas: 1 });
    await db.exec(MMP);
    expect(await cuenta(db)).toBe(1);
  });

  it("el entrenador guarda y lee la de su atleta; otro entrenador y anon no ven ni escriben nada", async () => {
    expect(await como(db, COACH, guardar(SESION_ANA, IMP_FIT))).toMatchObject({ ok: true, filas: 1 });
    expect(await como(db, COACH, "select mmp from public.trainingpeaks_mmp")).toMatchObject({ ok: true, filas: 1 });
    expect(await como(db, OTRO, "select mmp from public.trainingpeaks_mmp")).toMatchObject({ ok: true, filas: 0 });
    expect((await como(db, "anon", "select mmp from public.trainingpeaks_mmp")).ok).toBe(false);
    // El otro entrenador no puede colgar una MMP de una sesión de Ana, ni con su propio sello.
    const ajena = await como(db, OTRO, guardar(SESION_ANA, IMP_AJENA));
    expect(ajena.ok).toBe(false);
    expect(ajena.error).toMatch(/row-level security/);
  });

  it("el sello tiene que ser una importación del entrenador", async () => {
    const r = await como(db, COACH, guardar(SESION_ANA, IMP_AJENA));
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/row-level security/);
  });

  it("el atleta LEE la suya y no escribe ni borra", async () => {
    expect((await como(db, COACH, guardar(SESION_ANA, IMP_FIT))).ok).toBe(true);
    expect(await como(db, USER_ANA, "select mmp from public.trainingpeaks_mmp")).toMatchObject({ ok: true, filas: 1 });
    expect((await como(db, USER_ANA, guardar(SESION_ANA, IMP_FIT))).ok).toBe(false);
    expect(await como(db, USER_ANA, "delete from public.trainingpeaks_mmp returning actividad_id")).toMatchObject({ ok: true, filas: 0 });
    expect(await cuenta(db)).toBe(1);
  });

  it("una por sesión, y no se edita: el entrenador no tiene UPDATE", async () => {
    expect((await como(db, COACH, guardar(SESION_ANA, IMP_FIT))).ok).toBe(true);
    const otra = await como(db, COACH, guardar(SESION_ANA, IMP_CSV));
    expect(otra.ok).toBe(false);
    expect(otra.error).toMatch(/duplicate key|trainingpeaks_mmp_pkey/);
    const editar = await como(db, COACH, `update public.trainingpeaks_mmp set mmp = '{"5": 1}'`);
    expect(editar.ok).toBe(false);
    expect(editar.error).toMatch(/permission denied/);
  });

  it("la forma: un objeto no vacío de segundos → vatios positivos", async () => {
    for (const mala of ["[]", "{}", '{"5": 0}', '{"5": -3}', '{"5": "812"}', '{"cinco": 812}', '{"0": 812}']) {
      const r = await como(db, COACH, guardar(SESION_ANA, IMP_FIT, mala));
      expect(r.ok, mala).toBe(false);
      expect(r.error, mala).toMatch(/check constraint/);
    }
    expect(await cuenta(db)).toBe(0);
  });

  it("deshacer la importación de los ficheros la borra por SU sello, aunque la sesión sea de otra importación", async () => {
    expect((await como(db, COACH, guardar(SESION_ANA, IMP_FIT))).ok).toBe(true);
    // Lo que hace `borrarPotencias`: borrar por sello.
    expect(
      await como(db, COACH, `delete from public.trainingpeaks_mmp where importacion_id = '${IMP_FIT}' returning actividad_id`),
    ).toMatchObject({ ok: true, filas: 1 });
    // La sesión (de la importación del CSV) sigue ahí.
    const r = await db.query<{ n: number }>("select count(*)::int as n from public.trainingpeaks_activities");
    expect(r.rows[0].n).toBe(2);
  });

  it("borrar la sesión, o la importación que la selló, se la lleva (cascada)", async () => {
    expect((await como(db, COACH, guardar(SESION_ANA, IMP_FIT))).ok).toBe(true);
    await db.exec(`delete from public.tp_importaciones where id = '${IMP_FIT}'`);
    expect(await cuenta(db)).toBe(0);
    expect((await como(db, COACH, guardar(SESION_ANA, IMP_CSV))).ok).toBe(true);
    await db.exec(`delete from public.trainingpeaks_activities where id = '${SESION_ANA}'`);
    expect(await cuenta(db)).toBe(0);
  });
});

const NP = migracion("20261021100000_np_de_los_ficheros_de_entreno.sql");

describe("migración 20261021100000 · la NP de los ficheros, junto a su MMP", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = new PGlite();
    await db.exec(ESQUEMA);
    await db.exec(ACTIVIDADES);
    await db.exec(MMP);
    await db.exec(SESIONES);
    await db.exec(NP);
  }, 30_000);

  const conNp = (np: number | null) =>
    `insert into public.trainingpeaks_mmp (actividad_id, importacion_id, mmp, np_watts) values ('${SESION_ANA}', '${IMP_FIT}', '{"5": 812}', ${np ?? "null"}) returning actividad_id`;

  it("es idempotente y la MMP sin NP sigue entrando (lo guardado antes vale)", async () => {
    await db.exec(NP);
    expect(await como(db, COACH, guardar(SESION_ANA, IMP_FIT))).toMatchObject({ ok: true, filas: 1 });
  });

  it("guarda la NP con la MMP; una NP absurda no entra", async () => {
    for (const mala of [0, -5, 2500]) {
      const r = await como(db, COACH, conNp(mala));
      expect(r.ok, String(mala)).toBe(false);
      expect(r.error).toMatch(/check constraint/);
    }
    expect(await como(db, COACH, conNp(268))).toMatchObject({ ok: true, filas: 1 });
  });

  it("el entrenador COMPLETA la NP que falta, y nada más: la MMP sigue sin UPDATE; el atleta no la toca", async () => {
    expect((await como(db, COACH, guardar(SESION_ANA, IMP_FIT))).ok).toBe(true);
    expect(
      await como(db, COACH, `update public.trainingpeaks_mmp set np_watts = 268 where actividad_id = '${SESION_ANA}' and np_watts is null returning actividad_id`),
    ).toMatchObject({ ok: true, filas: 1 });
    const mmp = await como(db, COACH, `update public.trainingpeaks_mmp set mmp = '{"5": 1}'`);
    expect(mmp.ok).toBe(false);
    expect(mmp.error).toMatch(/permission denied/);
    expect(
      await como(db, USER_ANA, `update public.trainingpeaks_mmp set np_watts = 1 returning actividad_id`),
    ).toMatchObject({ ok: true, filas: 0 });
    expect(await como(db, OTRO, `update public.trainingpeaks_mmp set np_watts = 1 returning actividad_id`)).toMatchObject({ ok: true, filas: 0 });
    const r = await db.query<{ np_watts: number }>("select np_watts from public.trainingpeaks_mmp");
    expect(r.rows[0].np_watts).toBe(268);
  });
});
