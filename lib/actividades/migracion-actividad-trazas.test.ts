// @vitest-environment node
/**
 * La migración de LA TRAZA RESUMIDA (20261118110000_actividad_trazas.sql, la
 * tabla `actividad_trazas` y la RPC `icu_traida_traza`) ejecutada DE VERDAD
 * sobre PGlite, con el esquema mínimo que toca. Fija:
 *   · el atleta ve, guarda, cambia y borra SOLO las suyas; su entrenador, las
 *     de sus atletas; otro atleta, otro entrenador y `anon`, nada;
 *   · no se guarda la traza de una actividad que no existe o que es de otro,
 *     ni se le pone otro dueño;
 *   · la forma de la fila: el id de la fuente, los tres canales obligatorios
 *     como texto, la caja ordenada;
 *   · se borra con el atleta; `updated_at` lo pone la base;
 *   · la traída sin sesión guarda solo con el secreto y solo lo del atleta;
 *   · lo que arma `filaDeLaTraza` entra tal cual y vuelve igual;
 *   · pegarla dos veces no rompe nada.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import type { SerieActividad } from "./serie";
import { filaDeLaTraza, trazaDeLaFila, trazaResumidaDeLaSerie } from "./traza-resumida";

const MIGRACION = readFileSync(path.resolve(__dirname, "../../supabase/migrations/20261118110000_actividad_trazas.sql"), "utf8");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const OTRO_COACH = u(2);
const U_ANA = u(11);
const U_BEA = u(12);
const A_ANA = u(21);
const A_BEA = u(22);
const A_LUIS = u(23); // de OTRO_COACH, sin usuario
const TP_ANA = "tp-30000000-0000-4000-8000-000000000001";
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

create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid);
alter table public.athletes enable row level security;
create policy athletes_propia on public.athletes for select to authenticated
  using (user_id = (select auth.uid()) or coach_id = (select auth.uid()));

create table public.intervals_activities (id text primary key, athlete_id uuid not null references public.athletes(id) on delete cascade);
create table public.trainingpeaks_activities (id text primary key, athlete_id uuid not null references public.athletes(id) on delete cascade);
alter table public.intervals_activities enable row level security;
alter table public.trainingpeaks_activities enable row level security;
create policy ia_ver on public.intervals_activities for select to authenticated
  using (athlete_id in (select a.id from public.athletes a));
create policy tp_ver on public.trainingpeaks_activities for select to authenticated
  using (athlete_id in (select a.id from public.athletes a));

grant usage on schema public to authenticated, anon;
grant select on public.athletes, public.intervals_activities, public.trainingpeaks_activities to authenticated;

insert into public.athletes values
  ('${A_ANA}', '${COACH}', '${U_ANA}'), ('${A_BEA}', '${COACH}', '${U_BEA}'), ('${A_LUIS}', '${OTRO_COACH}', null);
insert into public.intervals_activities values ('i100', '${A_ANA}'), ('i101', '${A_ANA}'), ('i200', '${A_BEA}'), ('i300', '${A_LUIS}');
insert into public.trainingpeaks_activities values ('${TP_ANA}', '${A_ANA}');
`;

let db: PGlite;

async function como(uid: string | null, rol: "authenticated" | "anon" = "authenticated") {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${rol};`);
}
async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}
async function falla(sql: string, params: unknown[] = []): Promise<string> {
  try {
    await db.query(sql, params);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error(`no falló: ${sql}`);
}

const CANALES = JSON.stringify({ t_s: "?I", d_m: "?g@", mov_s: "?I" });
const INSERTAR = `insert into public.actividad_trazas (actividad_id, athlete_id, polilinea, canales, min_lat, min_lon, max_lat, max_lon)
  values ($1, $2, $3, $4::jsonb, $5, $6, $7, $8) returning created_at, updated_at`;
const fila = (actividad: string, atleta: string, canales = CANALES) => [actividad, atleta, "_p~iF~ps|U_ulLnnqC", canales, 40.5, -3.9, 40.8, -3.6];

/** Una salida corta inventada, para pasar una traza de verdad por la base. */
function salida(): SerieActividad {
  const n = 600;
  const t = Array.from({ length: n }, (_, i) => i);
  return {
    t,
    lat: t.map((i) => 40.6 + i * 0.00005 + 0.0003 * Math.sin(i / 20)),
    lng: t.map((i) => -3.7 + i * 0.00004),
    distancia: t.map((i) => i * 7),
    altitud: t.map((i) => 650 + Math.sin(i / 90) * 20),
    fc: t.map(() => 140),
    vatios: t.map((i) => 200 + (i % 50)),
    cadencia: t.map(() => 88),
  };
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(MIGRACION);
  await db.exec(MIGRACION);
});

describe("actividad_trazas — quién ve y guarda qué", () => {
  it("la atleta guarda la traza de SU actividad y la ve; la otra atleta, no", async () => {
    await como(U_ANA);
    await q(INSERTAR, fila("i100", A_ANA));
    expect(await q(`select actividad_id from public.actividad_trazas`)).toEqual([{ actividad_id: "i100" }]);
    await como(U_BEA);
    expect(await q(`select actividad_id from public.actividad_trazas`)).toEqual([]);
  });

  it("su entrenador las ve y las guarda; otro entrenador y anon, nada", async () => {
    await como(COACH);
    expect(await q(`select actividad_id from public.actividad_trazas`)).toEqual([{ actividad_id: "i100" }]);
    await q(INSERTAR, fila("i200", A_BEA));
    await q(INSERTAR, fila(TP_ANA, A_ANA));
    expect((await q(`select actividad_id from public.actividad_trazas order by 1`)).map((r) => r.actividad_id)).toEqual(["i100", "i200", TP_ANA]);

    await como(OTRO_COACH);
    expect(await q(`select actividad_id from public.actividad_trazas`)).toEqual([]);
    expect(await falla(INSERTAR, fila("i101", A_ANA))).toMatch(/row-level security/);

    await como(null, "anon");
    expect(await falla(`select 1 from public.actividad_trazas`)).toMatch(/permission denied/);
  });

  it("no se guarda la de una actividad ajena, inexistente, ni a nombre de otro", async () => {
    await como(U_BEA);
    // De Ana, a nombre de Ana: no es su ficha.
    expect(await falla(INSERTAR, fila("i101", A_ANA))).toMatch(/row-level security/);
    // De Ana, a nombre de Bea: la actividad no es de Bea.
    expect(await falla(INSERTAR, fila("i101", A_BEA))).toMatch(/row-level security/);
    // Una que no existe.
    expect(await falla(INSERTAR, fila("i999", A_BEA))).toMatch(/row-level security/);
    // Ni cambiarle el dueño a la suya, ni tocar la de otra.
    expect(await falla(`update public.actividad_trazas set athlete_id = $1 where actividad_id = 'i200'`, [A_ANA])).toMatch(/row-level security/);
    await q(`update public.actividad_trazas set polilinea = 'xxxx' where actividad_id = 'i100'`);
    await como(U_ANA);
    expect(await q(`select polilinea from public.actividad_trazas where actividad_id = 'i100'`)).toEqual([{ polilinea: "_p~iF~ps|U_ulLnnqC" }]);
  });

  it("cambiarla pone `updated_at`; borrarla, solo la propia", async () => {
    await como(U_ANA);
    const [antes] = await q<{ updated_at: Date }>(`select updated_at from public.actividad_trazas where actividad_id = 'i100'`);
    await q(`select pg_sleep(0.01)`);
    await q(`update public.actividad_trazas set polilinea = '_p~iF~ps|U' where actividad_id = 'i100'`);
    const [despues] = await q<{ updated_at: Date }>(`select updated_at from public.actividad_trazas where actividad_id = 'i100'`);
    expect(despues.updated_at.getTime()).toBeGreaterThan(antes.updated_at.getTime());
    await q(`delete from public.actividad_trazas where actividad_id in ('i100', 'i200')`);
    await como(COACH);
    expect((await q(`select actividad_id from public.actividad_trazas order by 1`)).map((r) => r.actividad_id)).toEqual(["i200", TP_ANA]);
  });
});

describe("actividad_trazas — la forma de la fila", () => {
  it("el id es el de una fuente, los canales obligatorios son texto y la caja va ordenada", async () => {
    await como(COACH);
    expect(await falla(INSERTAR, fila("strava-1", A_ANA))).toMatch(/actividad_trazas_id_valido|row-level security/);
    expect(await falla(INSERTAR, fila("i101", A_ANA, JSON.stringify({ t_s: "?I", d_m: "?g@" })))).toMatch(/actividad_trazas_canales_validos/);
    expect(await falla(INSERTAR, fila("i101", A_ANA, JSON.stringify({ t_s: [0, 5], d_m: "?g@", mov_s: "?I" })))).toMatch(/actividad_trazas_canales_validos/);
    expect(await falla(INSERTAR, fila("i101", A_ANA, "[]"))).toMatch(/actividad_trazas_canales_validos/);
    expect(await falla(INSERTAR, ["i101", A_ANA, "_p~iF~ps|U", CANALES, 40.8, -3.9, 40.5, -3.6])).toMatch(/actividad_trazas_caja_ordenada/);
    expect(await falla(INSERTAR, ["i101", A_ANA, "_p", CANALES, 40.5, -3.9, 40.8, -3.6])).toMatch(/polilinea/);
  });

  it("lo que arma `filaDeLaTraza` entra tal cual y vuelve igual", async () => {
    const traza = trazaResumidaDeLaSerie(salida())!;
    const f = filaDeLaTraza(traza, "i101", A_ANA);
    await como(U_ANA);
    await q(
      `insert into public.actividad_trazas (actividad_id, athlete_id, version, polilinea, canales, min_lat, min_lon, max_lat, max_lon)
       values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9)`,
      [f.actividad_id, f.athlete_id, f.version, f.polilinea, JSON.stringify(f.canales), f.min_lat, f.min_lon, f.max_lat, f.max_lon],
    );
    const [leida] = await q<Parameters<typeof trazaDeLaFila>[0]>(
      `select version, polilinea, canales, min_lat, min_lon, max_lat, max_lon from public.actividad_trazas where actividad_id = 'i101'`,
    );
    expect(trazaDeLaFila(leida)).toEqual(traza);
  });

  it("se borra con el atleta", async () => {
    await db.exec(`reset role; insert into public.athletes values ('${u(29)}', '${COACH}', null);
      insert into public.intervals_activities values ('i900', '${u(29)}');
      insert into public.actividad_trazas (actividad_id, athlete_id, polilinea, canales, min_lat, min_lon, max_lat, max_lon)
        values ('i900', '${u(29)}', '_p~iF~ps|U', '${CANALES}', 40, -4, 41, -3);
      delete from public.athletes where id = '${u(29)}';`);
    expect(await q(`select 1 from public.actividad_trazas where actividad_id = 'i900'`)).toEqual([]);
  });

  it("el índice por atleta y caja existe", async () => {
    await db.exec(`reset role;`);
    const [i] = await q<{ indexdef: string }>(`select indexdef from pg_indexes where indexname = 'actividad_trazas_atleta_caja'`);
    expect(i.indexdef).toMatch(/\(athlete_id, min_lat, max_lat\)/);
  });
});

describe("icu_traida_traza — la traída sin sesión", () => {
  const traza = (polilinea = "_p~iF~ps|U_ulLnnqC") =>
    JSON.stringify({ version: 1, polilinea, canales: JSON.parse(CANALES), min_lat: 40.5, min_lon: -3.9, max_lat: 40.8, max_lon: -3.6 });
  const LLAMAR = `select public.icu_traida_traza($1, $2, $3, $4::jsonb) as ok`;

  it("sin el secreto no guarda", async () => {
    await como(null, "anon");
    expect(await falla(LLAMAR, ["otro", A_ANA, "i100", traza()])).toMatch(/secreto no válido/);
  });

  it("con el secreto guarda la de ESE atleta y la sustituye al repetir", async () => {
    await como(null, "anon");
    expect(await q(LLAMAR, [SECRETO, A_ANA, "i100", traza()])).toEqual([{ ok: true }]);
    expect(await q(LLAMAR, [SECRETO, A_ANA, "i100", traza("_p~iF~ps|U")])).toEqual([{ ok: true }]);
    // La actividad es de Bea: no se guarda a nombre de Ana.
    expect(await q(LLAMAR, [SECRETO, A_ANA, "i200", traza()])).toEqual([{ ok: false }]);
    await como(U_ANA);
    expect(await q(`select polilinea, version from public.actividad_trazas where actividad_id = 'i100'`)).toEqual([{ polilinea: "_p~iF~ps|U", version: 1 }]);
  });

  it("una traza mal formada no entra", async () => {
    await como(null, "anon");
    expect(await falla(LLAMAR, [SECRETO, A_ANA, "i100", JSON.stringify({ polilinea: "_p~iF~ps|U" })])).toMatch(/null value|violates/);
  });
});
