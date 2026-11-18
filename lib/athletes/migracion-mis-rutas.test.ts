// @vitest-environment node
/**
 * La migración de «MIS RUTAS» (20261118100000_mis_rutas.sql, la tabla
 * `athlete_routes` de Nexo) ejecutada DE VERDAD sobre PGlite. Fija:
 *   · cada atleta ve, crea, renombra y borra SOLO las suyas; el entrenador no
 *     las ve; `anon`, nada;
 *   · no se puede crear una ruta a nombre de otro ni pasársela;
 *   · las reglas de la fila: deporte y origen conocidos, los pueblos según el
 *     origen, la línea recta solo en las de pueblos, nombre de 1 a 80;
 *   · como mucho 50 por atleta; `updated_at` lo pone la base;
 *   · pegarla dos veces no rompe nada.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const MIGRACION = readFileSync(path.resolve(__dirname, "../../supabase/migrations/20261118100000_mis_rutas.sql"), "utf8");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const U_ANA = u(11);
const U_BEA = u(12);
const A_ANA = u(21);
const A_BEA = u(22);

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
insert into public.athletes values ('${A_ANA}', '${COACH}', '${U_ANA}'), ('${A_BEA}', '${COACH}', '${U_BEA}');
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

const PUEBLOS = JSON.stringify([
  { nombre: "Tres Cantos", lat: 40.6, lon: -3.71 },
  { nombre: "Soto del Real", lat: 40.75, lon: -3.78 },
]);
const INSERTAR = `insert into public.athlete_routes (athlete_id, nombre, deporte, origen, puntos, alturas, largo_m, subida_m, pueblos, en_linea_recta)
  values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10) returning id, created_at, updated_at`;
const gpx = (atleta: string, nombre = "Vuelta") => [atleta, nombre, "bici", "gpx", "_p~iF~ps|U_ulLnnqC", [600, 640, 610], 42_000, 380, null, false];

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(MIGRACION);
  await db.exec(MIGRACION);
});

describe("athlete_routes — cada uno, lo suyo", () => {
  it("el atleta crea y ve las suyas; la otra atleta, no", async () => {
    await como(U_ANA);
    const [r] = await q<{ id: string }>(INSERTAR, gpx(A_ANA));
    expect(r.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await q(`select nombre from public.athlete_routes`)).toEqual([{ nombre: "Vuelta" }]);
    await como(U_BEA);
    expect(await q(`select * from public.athlete_routes`)).toEqual([]);
    // Ni renombrarla ni borrarla: no la ve.
    await q(`update public.athlete_routes set nombre = 'Mía' where id = $1`, [r.id]);
    await q(`delete from public.athlete_routes where id = $1`, [r.id]);
    await como(U_ANA);
    expect(await q(`select nombre from public.athlete_routes where id = $1`, [r.id])).toEqual([{ nombre: "Vuelta" }]);
  });

  it("no se crea a nombre de otro ni se le pasa a otro", async () => {
    await como(U_BEA);
    expect(await falla(INSERTAR, gpx(A_ANA))).toMatch(/row-level security/);
    const [r] = await q<{ id: string }>(INSERTAR, gpx(A_BEA, "De Bea"));
    expect(await falla(`update public.athlete_routes set athlete_id = $1 where id = $2`, [A_ANA, r.id])).toMatch(/row-level security/);
  });

  it("el entrenador no las ve; anon, nada", async () => {
    await como(COACH);
    expect(await q(`select * from public.athlete_routes`)).toEqual([]);
    await como(null, "anon");
    expect(await falla(`select * from public.athlete_routes`)).toMatch(/permission denied/);
  });

  it("renombrar pone updated_at; borrar la quita", async () => {
    await como(U_ANA);
    const [r] = await q<{ id: string; updated_at: string }>(INSERTAR, gpx(A_ANA, "Para renombrar"));
    await db.exec(`select pg_sleep(0.01)`);
    const [d] = await q<{ updated_at: string; nombre: string }>(
      `update public.athlete_routes set nombre = 'Renombrada' where id = $1 returning nombre, updated_at`,
      [r.id],
    );
    expect(d.nombre).toBe("Renombrada");
    expect(new Date(d.updated_at).getTime()).toBeGreaterThan(new Date(r.updated_at).getTime());
    await q(`delete from public.athlete_routes where id = $1`, [r.id]);
    expect(await q(`select id from public.athlete_routes where id = $1`, [r.id])).toEqual([]);
  });
});

describe("athlete_routes — la fila", () => {
  it("una de pueblos lleva sus pueblos y puede ir en línea recta", async () => {
    await como(U_ANA);
    const [r] = await q<{ id: string }>(INSERTAR, [A_ANA, "Pueblos", "carrera", "pueblos", "_p~iF~ps|U_ulLnnqC", null, 19_000, 0, PUEBLOS, true]);
    expect(r.id).toBeTruthy();
  });

  it("rechaza lo que no cuadra", async () => {
    await como(U_ANA);
    const base = gpx(A_ANA);
    const con = (i: number, v: unknown) => base.map((x, j) => (j === i ? v : x));
    expect(await falla(INSERTAR, con(2, "natacion"))).toMatch(/check/);
    expect(await falla(INSERTAR, con(3, "strava"))).toMatch(/check/);
    expect(await falla(INSERTAR, con(1, "   "))).toMatch(/check/);
    expect(await falla(INSERTAR, con(1, "x".repeat(81)))).toMatch(/check/);
    // GPX con pueblos, o pueblos sin ellos.
    expect(await falla(INSERTAR, con(8, PUEBLOS))).toMatch(/pueblos_segun_origen/);
    expect(await falla(INSERTAR, [A_ANA, "P", "bici", "pueblos", "_p~iF~ps|U", null, 1000, 0, null, false])).toMatch(/pueblos_segun_origen/);
    // Línea recta en un GPX.
    expect(await falla(INSERTAR, con(9, true))).toMatch(/recta_solo_pueblos/);
    // Largo fuera de rango.
    expect(await falla(INSERTAR, con(6, 50))).toMatch(/check/);
  });

  it("como mucho 50 por atleta", async () => {
    await como(U_BEA);
    const [{ n }] = await q<{ n: number }>(`select count(*)::int as n from public.athlete_routes`);
    for (let i = n; i < 50; i++) await q(INSERTAR, gpx(A_BEA, `R${i}`));
    expect(await falla(INSERTAR, gpx(A_BEA, "La 51"))).toMatch(/Como mucho 50/);
    // A la otra no le cuenta.
    await como(U_ANA);
    expect((await q(INSERTAR, gpx(A_ANA, "Otra más"))).length).toBe(1);
  });
});
