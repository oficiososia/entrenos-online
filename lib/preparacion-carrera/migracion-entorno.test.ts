// @vitest-environment node
/**
 * La migración de entorno y logística (20261128100000_entorno_y_logistica.sql)
 * ejecutada DE VERDAD sobre PGlite, encima de `carreras_catalogo` con SUS DOS
 * policies de lectura copiadas de 20261127100000 (visible para todos; todo
 * para el entrenador/administrador). Fija:
 *   · se lee lo mismo que su carrera del catálogo: `anon` y el atleta, solo lo
 *     de las visibles; el entrenador, todo;
 *   · nadie con sesión ni sin ella escribe, cambia ni borra; `service_role`, sí;
 *   · la clave única es la del upsert del importador y los CHECK cortan lo raro;
 *   · borrar la carrera del catálogo se lleva su entorno;
 *   · pegarla dos veces no rompe nada;
 *   · el nombre de la tabla y los tipos coinciden con entorno-del-informe.ts;
 *   · `referencia` solo admite salida o sede, y por defecto es sede;
 *   · `carreras_catalogo.logistica` existe, es opcional y solo admite un objeto.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { TABLA_DEL_ENTORNO, TIPOS_DEL_ENTORNO } from "./entorno-del-informe";

const SQL = readFileSync(path.resolve(__dirname, "../../supabase/migrations/20261128100000_entorno_y_logistica.sql"), "utf8");
const COPIA = readFileSync(path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase/26-entorno-y-logistica.sql"), "utf8");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const ATLETA = u(11);
const CAT_VISIBLE = u(31);
const CAT_OCULTA = u(33);
const CAT_BORRAR = u(34);

const ESQUEMA = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.profiles (id uuid primary key, role text not null);
create function public.fn_is_coach_or_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles p where p.id = (select auth.uid()) and p.role in ('coach', 'admin'));
$$;
create table public.carreras_catalogo (id uuid primary key, clave text not null, visible boolean not null default true);
alter table public.carreras_catalogo enable row level security;
-- Las dos de lectura, como en 20261127100000.
create policy carreras_catalogo_leer on public.carreras_catalogo for select to anon, authenticated using (visible);
create policy carreras_catalogo_leer_entrenador on public.carreras_catalogo
  for select to authenticated using ((select public.fn_is_coach_or_admin()));
grant select on public.carreras_catalogo to anon, authenticated;
grant all on public.carreras_catalogo to service_role;
grant usage on schema public to anon, authenticated, service_role;

insert into public.profiles values ('${COACH}', 'coach'), ('${ATLETA}', 'atleta');
insert into public.carreras_catalogo values
  ('${CAT_VISIBLE}', 'maraton-sevilla', true), ('${CAT_OCULTA}', 'oculta', false), ('${CAT_BORRAR}', 'borrar', true);
`;

let db: PGlite;

async function como(rol: "anon" | "authenticated" | "service_role", uid: string | null = null) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${rol};`);
}
async function filas(): Promise<string[]> {
  return (await db.query<{ nombre: string }>(`select nombre from public.carreras_entorno order by nombre`)).rows.map((r) => r.nombre);
}
async function falla(sql: string): Promise<string> {
  try {
    await db.query(sql);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error(`no falló: ${sql}`);
}
const fila = (carrera: string, osmId: number, nombre: string, extra = "") =>
  `insert into public.carreras_entorno (carrera_id, tipo, osm_tipo, osm_id, nombre, lat, lon, distancia_m, subtipo, datos${extra ? ", actualizado_at" : ""})
   values ('${carrera}', 'hotel', 'node', ${osmId}, '${nombre}', 37.39, -5.98, 250, 'hotel', '{"estrellas": 4}'${extra ? `, ${extra}` : ""})`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(SQL);
  await db.exec(SQL); // dos veces
  await como("service_role");
  await db.exec(`${fila(CAT_VISIBLE, 1, "Hotel Visible")}; ${fila(CAT_OCULTA, 2, "Hotel Oculto")}; ${fila(CAT_BORRAR, 3, "Hotel Borrar")};`);
});

describe("migración 20261128100000 · entorno y logística", () => {
  it("la copia de aplicar-en-supabase es idéntica", () => {
    expect(COPIA).toBe(SQL);
  });

  it("solo crea: ni drop ni delete", () => {
    const sinComentarios = SQL.replace(/--.*$/gm, "");
    // `on delete cascade` es la clave ajena, no una orden.
    expect(sinComentarios.replace(/on delete cascade/gi, "")).not.toMatch(/\bdrop\b|\bdelete\b|\btruncate\b/i);
  });

  it("el nombre y los tipos son los de entorno-del-informe.ts", async () => {
    expect(SQL).toContain(`public.${TABLA_DEL_ENTORNO}`);
    const check = SQL.match(/tipo text not null check \(tipo in \(([^)]+)\)\)/)![1]!;
    expect(check.split(",").map((t) => t.trim().replace(/'/g, ""))).toEqual([...TIPOS_DEL_ENTORNO]);
  });

  it("se lee como su carrera del catálogo", async () => {
    await como("anon");
    expect(await filas()).toEqual(["Hotel Borrar", "Hotel Visible"]);
    await como("authenticated", ATLETA);
    expect(await filas()).toEqual(["Hotel Borrar", "Hotel Visible"]);
    await como("authenticated", COACH);
    expect(await filas()).toEqual(["Hotel Borrar", "Hotel Oculto", "Hotel Visible"]);
  });

  it("nadie con sesión ni sin ella escribe", async () => {
    for (const [rol, uid] of [["anon", null], ["authenticated", ATLETA], ["authenticated", COACH]] as const) {
      await como(rol, uid);
      expect(await falla(fila(CAT_VISIBLE, 9, "Intruso"))).toMatch(/permission denied/);
      expect(await falla(`update public.carreras_entorno set nombre = 'x'`)).toMatch(/permission denied/);
      expect(await falla(`delete from public.carreras_entorno`)).toMatch(/permission denied/);
    }
  });

  it("el upsert del importador va por la clave única y refresca actualizado_at", async () => {
    await como("service_role");
    await db.exec(`${fila(CAT_VISIBLE, 1, "Hotel Visible Renombrado", "'2030-06-01T00:00:00Z'")}
      on conflict (carrera_id, osm_tipo, osm_id, tipo) do update set nombre = excluded.nombre, actualizado_at = excluded.actualizado_at`);
    const r = await db.query<{ nombre: string; n: number; a: Date }>(
      `select nombre, count(*) over () as n, actualizado_at as a from public.carreras_entorno where carrera_id = '${CAT_VISIBLE}'`,
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]!.nombre).toBe("Hotel Visible Renombrado");
    expect(new Date(r.rows[0]!.a).getUTCFullYear()).toBe(2030);
    // El mismo objeto de OSM puede estar en dos tipos (un castillo-hotel).
    await db.exec(`insert into public.carreras_entorno (carrera_id, tipo, osm_tipo, osm_id, nombre, lat, lon, distancia_m)
      values ('${CAT_VISIBLE}', 'atraccion', 'node', 1, 'Castillo-hotel', 37.39, -5.98, 250)`);
  });

  it("los CHECK cortan lo raro", async () => {
    await como("service_role");
    const base = (cambio: Record<string, string>) => {
      const v = { tipo: "'hotel'", osm_tipo: "'node'", osm_id: "77", nombre: "'X'", lat: "37", lon: "-5", distancia_m: "10", datos: "'{}'", ...cambio };
      return `insert into public.carreras_entorno (carrera_id, ${Object.keys(v).join(", ")}) values ('${CAT_VISIBLE}', ${Object.values(v).join(", ")})`;
    };
    expect(await falla(base({ tipo: "'restaurante'" }))).toMatch(/check/);
    expect(await falla(base({ osm_tipo: "'area'" }))).toMatch(/check/);
    expect(await falla(base({ osm_id: "0" }))).toMatch(/check/);
    expect(await falla(base({ nombre: "'  '" }))).toMatch(/check/);
    expect(await falla(base({ lat: "95" }))).toMatch(/check/);
    expect(await falla(base({ distancia_m: "-1" }))).toMatch(/check/);
    expect(await falla(base({ datos: "'[]'" }))).toMatch(/check/);
    expect(await falla(base({ referencia: "'meta'" }))).toMatch(/check/);
    await db.exec(base({ osm_id: "78", referencia: "'salida'" }));
    await db.exec(base({ osm_id: "79" }));
    const r = await db.query<{ osm_id: string; referencia: string }>(
      `select osm_id::text, referencia from public.carreras_entorno where osm_id in (78, 79) order by osm_id`,
    );
    expect(r.rows).toEqual([{ osm_id: "78", referencia: "salida" }, { osm_id: "79", referencia: "sede" }]);
  });

  it("carreras_catalogo.logistica: opcional, solo un objeto y con tope de tamaño", async () => {
    await db.exec(`reset role`);
    await db.exec(`update public.carreras_catalogo set logistica = '{"salida": {"lugar": "Avenida de María Luisa", "lat": 37.377, "lon": -5.99}}' where id = '${CAT_VISIBLE}'`);
    await db.exec(`update public.carreras_catalogo set logistica = null where id = '${CAT_OCULTA}'`);
    expect(await falla(`update public.carreras_catalogo set logistica = '[]' where id = '${CAT_OCULTA}'`)).toMatch(/check/);
    expect(await falla(`update public.carreras_catalogo set logistica = '"texto"' where id = '${CAT_OCULTA}'`)).toMatch(/check/);
    const grande = JSON.stringify({ transporte: { nota: "x".repeat(17_000) } });
    expect(await falla(`update public.carreras_catalogo set logistica = '${grande}' where id = '${CAT_OCULTA}'`)).toMatch(/check/);
    // Se lee con los permisos del catálogo (aquí, sin sesión, lo visible).
    await como("anon");
    const l = await db.query<{ lugar: string }>(`select logistica->'salida'->>'lugar' as lugar from public.carreras_catalogo where id = '${CAT_VISIBLE}'`);
    expect(l.rows[0]!.lugar).toBe("Avenida de María Luisa");
  });

  it("borrar la carrera del catálogo se lleva su entorno", async () => {
    await como("service_role");
    await db.exec(`reset role; delete from public.carreras_catalogo where id = '${CAT_BORRAR}'`);
    const r = await db.query<{ n: number }>(`select count(*)::int as n from public.carreras_entorno where carrera_id = '${CAT_BORRAR}'`);
    expect(r.rows[0]!.n).toBe(0);
  });
});
