// @vitest-environment node
/**
 * La migración de las RUTAS TRAZADAS EN EL MAPA (20261220300000_rutas_trazadas.sql)
 * y su revertir, ejecutadas DE VERDAD sobre PGlite encima de la de «Mis rutas». Fija:
 *   · `origen` admite 'trazada' y sigue rechazando lo desconocido;
 *   · `puntos_de_paso` solo en las trazadas, como lista de 2 a 30;
 *   · la atleta guarda la suya con RLS como las demás;
 *   · pegarla dos veces no rompe nada;
 *   · el revertir deja las trazadas como 'gpx', sin borrar ninguna.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const carpeta = path.resolve(__dirname, "../../supabase/migrations");
const MIS_RUTAS = readFileSync(path.join(carpeta, "20261118100000_mis_rutas.sql"), "utf8");
const TRAZADAS = readFileSync(path.join(carpeta, "20261220300000_rutas_trazadas.sql"), "utf8");
const REVERTIR = readFileSync(path.join(carpeta, "REVERTIR_NO_APLICADA_rutas_trazadas.sql"), "utf8");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const U_ANA = u(11);
const A_ANA = u(21);

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid);
alter table public.athletes enable row level security;
create policy athletes_propia on public.athletes for select to authenticated
  using (user_id = (select auth.uid()) or coach_id = (select auth.uid()));
grant usage on schema public to authenticated, anon;
grant select on public.athletes to authenticated;
insert into public.athletes values ('${A_ANA}', '${COACH}', '${U_ANA}');
`;

let db: PGlite;

async function comoAna() {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${U_ANA}', false); set role authenticated;`);
}
async function falla(sql: string, params: unknown[] = []): Promise<string> {
  try {
    await db.query(sql, params);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error(`no falló: ${sql}`);
}

const INSERTAR = `insert into public.athlete_routes (athlete_id, nombre, deporte, origen, puntos, largo_m, subida_m, puntos_de_paso)
  values ($1, $2, 'bici', $3, '_p~iF~ps|U_ulLnnqC', 42000, 380, $4::jsonb) returning id`;
const paso = (n: number) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ lat: 42.4 + i / 100, lon: -2.4 })));

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(MIS_RUTAS);
  await db.exec(TRAZADAS);
  await db.exec(TRAZADAS);
});

describe("athlete_routes — rutas trazadas", () => {
  it("la atleta guarda una trazada con sus puntos de paso", async () => {
    await comoAna();
    const { rows } = await db.query<{ id: string }>(INSERTAR, [A_ANA, "Por Navarrete", "trazada", paso(3)]);
    expect(rows[0].id).toMatch(/^[0-9a-f-]{36}$/);
    const { rows: leidas } = await db.query<{ puntos_de_paso: unknown[] }>(`select puntos_de_paso from public.athlete_routes where id = $1`, [rows[0].id]);
    expect(leidas[0].puntos_de_paso).toHaveLength(3);
  });

  it("una trazada sin puntos de paso también vale", async () => {
    await comoAna();
    await db.query(INSERTAR, [A_ANA, "Sin pasos", "trazada", null]);
  });

  it("los puntos de paso, solo en las trazadas y de 2 a 30", async () => {
    await comoAna();
    expect(await falla(INSERTAR, [A_ANA, "GPX con pasos", "gpx", paso(3)])).toMatch(/puntos_de_paso_check/);
    expect(await falla(INSERTAR, [A_ANA, "Uno solo", "trazada", paso(1)])).toMatch(/puntos_de_paso_check/);
    expect(await falla(INSERTAR, [A_ANA, "Demasiados", "trazada", paso(31)])).toMatch(/puntos_de_paso_check/);
    expect(await falla(INSERTAR, [A_ANA, "No es lista", "trazada", JSON.stringify({ lat: 1 })])).toMatch(/puntos_de_paso_check/);
  });

  it("un origen desconocido sigue sin entrar", async () => {
    await comoAna();
    expect(await falla(INSERTAR, [A_ANA, "Rara", "strava", null])).toMatch(/origen_check/);
  });

  it("el revertir deja las trazadas como gpx y no borra ninguna", async () => {
    await db.exec(`reset role;`);
    const antes = (await db.query<{ n: number }>(`select count(*)::int as n from public.athlete_routes`)).rows[0].n;
    await db.exec(REVERTIR);
    const { rows } = await db.query<{ origen: string; n: number }>(`select origen, count(*)::int as n from public.athlete_routes group by origen`);
    expect(rows).toEqual([{ origen: "gpx", n: antes }]);
    const { rows: columnas } = await db.query(`select 1 from information_schema.columns where table_name = 'athlete_routes' and column_name = 'puntos_de_paso'`);
    expect(columnas).toEqual([]);
    expect(await falla(`insert into public.athlete_routes (athlete_id, nombre, deporte, origen, puntos, largo_m) values ($1, 'x', 'bici', 'trazada', '_p~iF~ps|U', 1000)`, [A_ANA])).toMatch(/origen_check/);
  });
});
