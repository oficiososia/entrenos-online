// @vitest-environment node
/**
 * Importar de intervals.icu NUNCA pisa ni borra lo que el atleta subió a mano
 * (.FIT, `source = 'NEXO_FIT'`). La RPC del cron (`icu_traida_guardar`,
 * 20261024170000) DE VERDAD sobre PGlite: la subida, su sesión, su detalle y su
 * traza quedan byte a byte como estaban aunque llegue la misma salida, dos veces.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

import { emparejarSubidas } from "@/lib/actividades/gemelas";

const TRAIDA = readFileSync(path.resolve(__dirname, "../../supabase/migrations/20261024170000_icu_traida_automatica.sql"), "utf8");
const ANA = "10000000-0000-0000-0000-000000000001";
const SESION = "20000000-0000-0000-0000-000000000001";
/** Lo de la subida lleva «i» y 16 cifras (`fit/subida.ts` del atleta); lo de intervals.icu, 8 o 9. */
const SUBIDA = "i8052707780070870";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema private;
create function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$ begin end $$;
create table public.athletes (id uuid primary key, intervals_icu_athlete_id text);
insert into public.athletes values ('${ANA}', 'i1');
create table public.intervals_activities (
  id text primary key, athlete_id uuid not null, source text, external_id text, start_date timestamptz, start_date_local timestamptz not null,
  type text, name text, description text, distance_m numeric, moving_time_s integer, elapsed_time_s integer, total_elevation_gain numeric,
  average_speed numeric, average_heartrate integer, max_heartrate integer, average_watts integer, weighted_average_watts integer,
  average_cadence numeric, calories integer, pool_length numeric, trainer boolean, device_name text, training_load integer, intensity numeric,
  fetched_at timestamptz, max_speed numeric, max_watts integer, kilojoules numeric, has_heartrate boolean, device_watts boolean, commute boolean,
  perceived_exertion numeric, feel integer, trimp numeric, decoupling numeric, efficiency_factor numeric, polarization_index numeric,
  lap_count integer, timezone text, sub_type text, datos jsonb,
  matched_assignment_id uuid, manual_pair boolean not null default false, tss numeric, eco numeric, if_factor numeric
);
create table public.intervals_activity_details (
  activity_id text primary key references public.intervals_activities(id) on delete cascade,
  streams jsonb, laps jsonb, hr_zone_buckets jsonb, power_zone_buckets jsonb, pace_zone_times jsonb, updated_at timestamptz
);
insert into public.intervals_activities (id, athlete_id, source, start_date, start_date_local, type, name, moving_time_s, elapsed_time_s, distance_m, tss, matched_assignment_id, manual_pair, fetched_at)
values ('${SUBIDA}', '${ANA}', 'NEXO_FIT', '2026-12-10 07:00:00+00', '2026-12-10 08:00:00+00', 'Run', 'Mi carrera', 3600, 3700, 10000, 70, '${SESION}', true, '2026-12-10 12:00:00+00');
insert into public.intervals_activity_details values ('${SUBIDA}', '{"hr":[1,2,3]}', '[{"n":1}]', '[1,2]', null, null, '2026-12-10 12:00:00+00');
`;

let db: PGlite;
const subida = async () =>
  (
    await db.query(
      `select to_jsonb(ia) as fila, to_jsonb(d) as detalle from public.intervals_activities ia
         join public.intervals_activity_details d on d.activity_id = ia.id where ia.id = $1`,
      [SUBIDA],
    )
  ).rows;
const laMisma = {
  id: "i90000001", source: "GARMIN_CONNECT", start_date: "2026-12-10T07:00:12Z", start_date_local: "2026-12-10T08:00:12", type: "Run",
  name: "Carrera de mañana", moving_time_s: 3610, elapsed_time_s: 3700, distance_m: 10020,
};
const importa = () =>
  db.query(`select public.icu_traida_guardar('x', $1::uuid, $2::jsonb, $3::jsonb)`, [
    ANA,
    JSON.stringify([laMisma]),
    JSON.stringify([{ activity_id: laMisma.id, hr_zone_buckets: [9, 9] }]),
  ]);

beforeEach(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(TRAIDA);
}, 60_000);

describe("importar sobre lo que el atleta ya subió", () => {
  it("la subida, su sesión, su carga y su detalle no cambian, ni al repetir la importación", async () => {
    const antes = await subida();
    expect(antes).toHaveLength(1);
    await importa();
    await importa();
    expect(await subida()).toEqual(antes);
  });

  it("la importada entra aparte, sin sesión, y la app las reconoce como una", async () => {
    await importa();
    const filas = (
      await db.query<Parameters<typeof emparejarSubidas>[0][number] & { matched_assignment_id: string | null }>(
        `select id, athlete_id, source, type, start_date::text, start_date_local::text, moving_time_s, elapsed_time_s, matched_assignment_id
           from public.intervals_activities order by id`,
      )
    ).rows;
    expect(filas.map((f) => [f.id, f.matched_assignment_id])).toEqual([[SUBIDA, SESION], ["i90000001", null]]);
    expect([...emparejarSubidas(filas)]).toEqual([[SUBIDA, "i90000001"]]);
  });
});
