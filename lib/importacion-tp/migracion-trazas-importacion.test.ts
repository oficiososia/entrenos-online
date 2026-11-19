// @vitest-environment node
/**
 * La migración del SELLO DE LA IMPORTACIÓN EN LAS TRAZAS
 * (20261119120000_actividad_trazas_importacion.sql) ejecutada DE VERDAD sobre
 * PGlite, encima de la de las trazas (20261118110000) y la de los segmentos
 * (20261119100000), con el esquema mínimo que tocan. Fija:
 *   · las trazas que ya había (las de intervals.icu) siguen igual, con el
 *     sello VACÍO, y la traída sin sesión sigue guardando sin él;
 *   · el entrenador guarda la traza `tp-…` de una sesión de SU atleta con el
 *     sello de su importación; no la de un atleta ajeno;
 *   · el sello tiene que ser de una importación que exista;
 *   · DESHACER: borrar por el sello quita esas trazas y los pasos que colgaban
 *     de ellas, y no toca ni una traza de intervals.icu ni sus pasos;
 *   · si la importación se borra, sus trazas se van con ella (cascada);
 *   · pegarla dos veces no rompe nada.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const leer = (nombre: string) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", nombre), "utf8");
const TRAZAS = leer("20261118110000_actividad_trazas.sql");
const SEGMENTOS = leer("20261119100000_mis_segmentos.sql");
const MIGRACION = leer("20261119120000_actividad_trazas_importacion.sql");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const OTRO_COACH = u(2);
const U_ANA = u(11);
const A_ANA = u(21);
const A_LUIS = u(23); // de OTRO_COACH
const IMPORTACION = u(31);
const OTRA_IMPORTACION = u(32);
const TP = (n: number) => `tp-30000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SECRETO = "s3creto";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$
begin
  if p_name <> 'icu_traida' or p_secret is distinct from '${SECRETO}' then
    raise exception 'secreto no válido' using errcode = '42501';
  end if;
end $$;

create table public.profiles (id uuid primary key, role text not null default 'coach');
create function public.fn_is_coach_or_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles p where p.id = (select auth.uid()) and p.role in ('coach', 'admin'))
$$;

create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid);
alter table public.athletes enable row level security;
create policy athletes_propia on public.athletes for select to authenticated
  using (user_id = (select auth.uid()) or coach_id = (select auth.uid()));

create table public.tp_importaciones (id uuid primary key, coach_id uuid not null);
create table public.intervals_activities (
  id text primary key, athlete_id uuid not null references public.athletes(id) on delete cascade,
  type text, trainer boolean, start_date timestamptz);
create table public.trainingpeaks_activities (id text primary key, athlete_id uuid not null references public.athletes(id) on delete cascade);
alter table public.intervals_activities enable row level security;
alter table public.trainingpeaks_activities enable row level security;
create policy ia_ver on public.intervals_activities for select to authenticated
  using (athlete_id in (select a.id from public.athletes a));
create policy tp_ver on public.trainingpeaks_activities for select to authenticated
  using (athlete_id in (select a.id from public.athletes a));

grant usage on schema public to authenticated, anon;
grant select on public.athletes, public.intervals_activities, public.trainingpeaks_activities to authenticated;

insert into public.profiles values ('${COACH}', 'coach'), ('${OTRO_COACH}', 'coach'), ('${U_ANA}', 'athlete');
insert into public.athletes values ('${A_ANA}', '${COACH}', '${U_ANA}'), ('${A_LUIS}', '${OTRO_COACH}', null);
insert into public.tp_importaciones values ('${IMPORTACION}', '${COACH}'), ('${OTRA_IMPORTACION}', '${COACH}');
insert into public.intervals_activities values ('i100', '${A_ANA}', 'Ride', false, '2026-10-12T08:00:00Z'), ('i101', '${A_ANA}', 'Ride', false, '2026-10-13T08:00:00Z');
insert into public.trainingpeaks_activities values ('${TP(1)}', '${A_ANA}'), ('${TP(2)}', '${A_ANA}'), ('${TP(3)}', '${A_ANA}'), ('${TP(9)}', '${A_LUIS}');
`;

const CANALES = `{"t_s":"?I","d_m":"?g@","mov_s":"?I"}`;
const traza = (id: string, atleta: string, sello: string | null) =>
  `insert into public.actividad_trazas (actividad_id, athlete_id, polilinea, canales, min_lat, min_lon, max_lat, max_lon${sello === undefined ? "" : ", importacion_id"})
   values ('${id}', '${atleta}', '_p~iF~ps|U_ulLnnqC', '${CANALES}', 40.5, -3.9, 40.8, -3.6, ${sello ? `'${sello}'` : "null"})`;

let db: PGlite;

async function como(uid: string | null, rol: "authenticated" | "anon" = "authenticated") {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${rol};`);
}
async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}
async function falla(sql: string): Promise<string> {
  try {
    await db.query(sql);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error(`no falló: ${sql}`);
}
const ids = async () => (await q<{ actividad_id: string }>("select actividad_id from public.actividad_trazas order by actividad_id")).map((f) => f.actividad_id);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(TRAZAS);
  await db.exec(SEGMENTOS);
  // Lo que ya había ANTES de la migración: dos trazas de intervals.icu.
  await db.exec(`
    insert into public.actividad_trazas (actividad_id, athlete_id, polilinea, canales, min_lat, min_lon, max_lat, max_lon) values
      ('i100', '${A_ANA}', '_p~iF~ps|U_ulLnnqC', '${CANALES}', 40.5, -3.9, 40.8, -3.6),
      ('i101', '${A_ANA}', '_p~iF~ps|U_ulLnnqC', '${CANALES}', 40.5, -3.9, 40.8, -3.6);
  `);
  await db.exec(MIGRACION);
});

describe("el sello de la importación en `actividad_trazas`", () => {
  it("las trazas que ya había siguen ahí, con el sello vacío", async () => {
    await como(null);
    await db.exec("reset role");
    expect(await q("select actividad_id, importacion_id from public.actividad_trazas order by actividad_id")).toEqual([
      { actividad_id: "i100", importacion_id: null },
      { actividad_id: "i101", importacion_id: null },
    ]);
  });

  it("pegarla dos veces no rompe nada", async () => {
    await db.exec("reset role");
    await db.exec(MIGRACION);
    expect(await ids()).toEqual(["i100", "i101"]);
  });

  it("el entrenador guarda la traza `tp-…` de una sesión de SU atleta con el sello de su importación", async () => {
    await como(COACH);
    await db.exec(traza(TP(1), A_ANA, IMPORTACION));
    await db.exec(traza(TP(2), A_ANA, IMPORTACION));
    await db.exec(traza(TP(3), A_ANA, OTRA_IMPORTACION));
    expect(await q("select count(*)::int as n from public.actividad_trazas where importacion_id = $1", [IMPORTACION])).toEqual([{ n: 2 }]);
    // La de un atleta de otro entrenador, no (la RLS de 20261118110000 no cambia).
    expect(await falla(traza(TP(9), A_LUIS, IMPORTACION))).toMatch(/row-level security/);
  });

  it("el sello tiene que ser de una importación que exista", async () => {
    await db.exec("reset role");
    await db.exec(`insert into public.trainingpeaks_activities values ('${TP(4)}', '${A_ANA}')`);
    await como(COACH);
    expect(await falla(traza(TP(4), A_ANA, u(99)))).toMatch(/foreign key|violates/);
  });

  it("la traída sin sesión sigue guardando las de intervals.icu, sin sello", async () => {
    await db.exec("reset role");
    await db.exec(`insert into public.intervals_activities values ('i102', '${A_ANA}', 'Run', false, '2026-10-14T08:00:00Z')`);
    await como(null, "anon");
    const fila = JSON.stringify({ version: 1, polilinea: "_p~iF~ps|U_ulLnnqC", canales: JSON.parse(CANALES), min_lat: 40.5, min_lon: -3.9, max_lat: 40.8, max_lon: -3.6 });
    expect(await q("select public.icu_traida_traza($1, $2, 'i102', $3::jsonb) as ok", [SECRETO, A_ANA, fila])).toEqual([{ ok: true }]);
    await db.exec("reset role");
    expect(await q("select importacion_id from public.actividad_trazas where actividad_id = 'i102'")).toEqual([{ importacion_id: null }]);
  });

  it("DESHACER: borrar por el sello quita esas trazas y sus pasos, y no toca ni una de intervals.icu", async () => {
    // Un segmento de Ana con un paso por una traza de icu y otro por una de TrainingPeaks.
    await db.exec("reset role");
    const [{ id: segmento }] = await q<{ id: string }>(
      `insert into public.segmentos (athlete_id, nombre, deporte, puntos, largo_m, min_lat, min_lon, max_lat, max_lon, origen)
       values ($1, 'Cuesta', 'bici', '_p~iF~ps|U_ulLnnqC', 1500, 40.5, -3.9, 40.8, -3.6, 'actividad') returning id`,
      [A_ANA],
    );
    const paso = (actividad: string) =>
      db.query(
        `insert into public.segmento_pasos (segmento_id, segmento_version, athlete_id, actividad_id, indice, inicio_at, t_inicio_s, duracion_s, distancia_m)
         values ($1, 1, $2, $3, 1, '2026-10-12T08:02:00Z', 120, 300, 1500)`,
        [segmento, A_ANA, actividad],
      );
    await paso("i100");
    await paso(TP(1));
    await paso(TP(3));

    // Lo que hace `borrarTrazas` (lib/importacion-tp/trazas-core.ts), con la sesión del entrenador.
    await como(COACH);
    await db.exec(`delete from public.actividad_trazas where importacion_id = '${IMPORTACION}'`);
    await db.exec("reset role");
    expect(await ids()).toEqual(["i100", "i101", "i102", TP(3)]);
    expect((await q<{ actividad_id: string }>("select actividad_id from public.segmento_pasos order by actividad_id")).map((f) => f.actividad_id)).toEqual(["i100", TP(3)]);
  });

  it("si la importación se borra, sus trazas se van con ella; las demás, no", async () => {
    await db.exec("reset role");
    await db.exec(`delete from public.tp_importaciones where id = '${OTRA_IMPORTACION}'`);
    expect(await ids()).toEqual(["i100", "i101", "i102"]);
  });
});
