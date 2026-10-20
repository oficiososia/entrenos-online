// @vitest-environment node
/**
 * La migración 20261021110000_ritmo_de_los_ficheros_de_entreno.sql, ejecutada
 * DE VERDAD sobre Postgres en memoria (PGlite) detrás de las de
 * `trainingpeaks_activities` (20261014140000), `trainingpeaks_mmp`
 * (20261015150000) y `np_watts` (20261021100000), con el mismo esquema mínimo
 * que `migracion-mmp.test.ts`. Comprueba: una carrera sin MMP se guarda con su
 * ritmo; una fila sin ninguna de las dos no; la forma del ritmo; el entrenador
 * puede completar el ritmo que falta y ampliar la MMP (UPDATE solo de esas dos
 * columnas, y de las de nadie más); es idempotente.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

const migracion = (nombre: string) =>
  readFileSync(path.resolve(__dirname, `../../supabase/migrations/${nombre}`), "utf8");
const ACTIVIDADES = migracion("20261014140000_actividades_trainingpeaks.sql");
const MMP = migracion("20261015150000_trainingpeaks_mmp.sql");
const NP = migracion("20261021100000_np_de_los_ficheros_de_entreno.sql");
const RITMO = migracion("20261021110000_ritmo_de_los_ficheros_de_entreno.sql");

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

const guardar = (mmp: string | null, ritmo: string | null) =>
  `insert into public.trainingpeaks_mmp (actividad_id, importacion_id, mmp, ritmo) values ('${SESION_ANA}', '${IMP_FIT}', ${mmp ? `'${mmp}'` : "null"}, ${ritmo ? `'${ritmo}'` : "null"}) returning actividad_id`;

describe("migración 20261021110000 · el ritmo de las carreras de los ficheros", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = new PGlite();
    await db.exec(ESQUEMA);
    await db.exec(ACTIVIDADES);
    await db.exec(MMP);
    await db.exec(NP);
    await db.exec(RITMO);
    await db.exec(SESIONES);
  }, 30_000);

  it("una carrera sin MMP entra con su ritmo; sin ninguna de las dos, no", async () => {
    expect(await como(db, COACH, guardar(null, '{"400": 82, "5000": 1210}'))).toMatchObject({ ok: true, filas: 1 });
    await db.exec(`delete from public.trainingpeaks_mmp`);
    const nada = await como(db, COACH, guardar(null, null));
    expect(nada.ok).toBe(false);
    expect(nada.error).toMatch(/check constraint/);
  });

  it("la forma: un objeto no vacío de metros → segundos positivos", async () => {
    for (const mala of ["[]", "{}", '{"400": 0}', '{"400": "82"}', '{"medio": 82}', '{"0": 82}']) {
      const r = await como(db, COACH, guardar(null, mala));
      expect(r.ok, mala).toBe(false);
      expect(r.error, mala).toMatch(/check constraint/);
    }
  });

  it("completar lo que falta: UPDATE de `ritmo` y de `mmp` (ampliarla hasta 3 h) sí, del sello no", async () => {
    expect((await como(db, COACH, guardar('{"5": 300}', null))).ok).toBe(true);
    expect(await como(db, COACH, `update public.trainingpeaks_mmp set ritmo = '{"400": 82}' where ritmo is null returning actividad_id`)).toMatchObject({ ok: true, filas: 1 });
    expect(await como(db, COACH, `update public.trainingpeaks_mmp set mmp = '{"5": 300, "7200": 210}' returning actividad_id`)).toMatchObject({ ok: true, filas: 1 });
    // La MMP ampliada sigue con su forma (las CHECK de 20261015150000).
    expect((await como(db, COACH, `update public.trainingpeaks_mmp set mmp = '{}'`)).error).toMatch(/check constraint/);
    const sello = await como(db, COACH, `update public.trainingpeaks_mmp set importacion_id = importacion_id`);
    expect(sello.ok).toBe(false);
    expect(sello.error).toMatch(/permission denied/);
    // Otro entrenador no completa lo de Ana.
    expect(await como(db, OTRO, `update public.trainingpeaks_mmp set ritmo = '{"400": 60}' returning actividad_id`)).toMatchObject({ ok: true, filas: 0 });
    expect(await como(db, OTRO, `update public.trainingpeaks_mmp set mmp = '{"5": 1}' returning actividad_id`)).toMatchObject({ ok: true, filas: 0 });
  });

  it("no lleva ningún `drop` salvo el `drop not null` de la MMP (el que el MCP rechaza: la pega el dueño)", () => {
    const sentencias = RITMO.split(/\r?\n/).filter((l) => !l.trim().startsWith("--"));
    const conDrop = sentencias.filter((l) => /\bdrop\b/i.test(l));
    expect(conDrop.map((l) => l.trim())).toEqual(["alter column mmp drop not null;"]);
  });

  it("es idempotente", async () => {
    expect((await como(db, COACH, guardar(null, '{"400": 82}'))).ok).toBe(true);
    await db.exec(RITMO);
    const r = await db.query<{ n: number }>("select count(*)::int as n from public.trainingpeaks_mmp");
    expect(r.rows[0].n).toBe(1);
  });
});
