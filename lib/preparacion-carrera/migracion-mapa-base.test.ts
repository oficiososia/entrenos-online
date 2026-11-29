// @vitest-environment node
/**
 * La migración de la base del mapa (20261129140000_carreras_mapa_base.sql)
 * ejecutada DE VERDAD sobre PGlite, encima de `carreras_catalogo` con sus dos
 * policies de lectura (como en 20261127100000). Fija: la columna existe y es
 * opcional, solo admite un objeto, la lee quien lee la fila, nadie con sesión la
 * escribe, pegarla dos veces no rompe nada y la copia del entregable es idéntica.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { COLUMNA_DEL_MAPA_BASE } from "./mapa/mapa-base-queries";

const SQL = readFileSync(path.resolve(__dirname, "../../supabase/migrations/20261129140000_carreras_mapa_base.sql"), "utf8");
const COPIA = readFileSync(path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase/38-mapa-base.sql"), "utf8");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const ATLETA = u(11);
const VISIBLE = u(31);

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
create table public.carreras_catalogo (id uuid primary key, clave text not null, visible boolean not null default true, extra jsonb);
alter table public.carreras_catalogo enable row level security;
create policy carreras_catalogo_leer on public.carreras_catalogo for select to anon, authenticated using (visible);
create policy carreras_catalogo_leer_entrenador on public.carreras_catalogo
  for select to authenticated using ((select public.fn_is_coach_or_admin()));
grant select on public.carreras_catalogo to anon, authenticated;
grant all on public.carreras_catalogo to service_role;
grant usage on schema public to anon, authenticated, service_role;
insert into public.profiles values ('${COACH}', 'coach'), ('${ATLETA}', 'atleta');
insert into public.carreras_catalogo (id, clave) values ('${VISIBLE}', 'maraton-valencia');
`;

let db: PGlite;

async function como<T>(rol: string, uid: string | null, f: () => Promise<T>): Promise<T> {
  await db.exec(`set role ${rol}; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  try {
    return await f();
  } finally {
    await db.exec("reset role;");
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(SQL);
  await db.exec(SQL); // dos veces
});

describe("migración: carreras_catalogo.mapa_base", () => {
  it("la copia del entregable es idéntica y el nombre de la columna es el del código", () => {
    expect(COPIA).toBe(SQL);
    expect(SQL).toContain(`add column if not exists ${COLUMNA_DEL_MAPA_BASE} jsonb`);
    expect(SQL.replace(/--.*$/gm, "")).not.toMatch(/\bdrop\b|\bdelete\b/i);
  });

  it("service_role la escribe; solo un objeto", async () => {
    await como("service_role", null, () => db.query(`update public.carreras_catalogo set mapa_base = '{"version":1,"mapas":{}}' where id = '${VISIBLE}'`));
    await expect(como("service_role", null, () => db.query(`update public.carreras_catalogo set mapa_base = '[1]' where id = '${VISIBLE}'`))).rejects.toThrow();
  });

  it("la lee quien lee la fila (anon, el atleta, el entrenador); nadie con sesión la cambia", async () => {
    for (const [rol, uid] of [
      ["anon", null],
      ["authenticated", ATLETA],
      ["authenticated", COACH],
    ] as const) {
      const r = await como(rol, uid, () => db.query<{ v: number }>(`select (mapa_base->>'version')::int as v from public.carreras_catalogo where id = '${VISIBLE}'`));
      expect(r.rows[0]?.v).toBe(1);
    }
    await expect(como("authenticated", COACH, () => db.query(`update public.carreras_catalogo set mapa_base = null where id = '${VISIBLE}'`))).rejects.toThrow();
  });
});
