// @vitest-environment node
/**
 * La migración 20261220100000_conocimiento_solo_su_dueno_lo_cambia.sql,
 * ejecutada DE VERDAD sobre un Postgres en memoria (PGlite) con las políticas
 * de `knowledge_documents` / `knowledge_chunks` como las dejaron
 * 20260723170309 (escritura) y 20261019180000 (lectura), y el `auth.uid()` de
 * Supabase (lee `request.jwt.claim.sub`):
 *  · sin ella, OTRO entrenador cambia y borra el documento de un entrenador
 *    (el fallo de docs/PENDIENTES.md);
 *  · con ella, no: ni el documento ni sus fragmentos; el dueño y el admin sí;
 *  · el catálogo global (coach_id null, todo lo de hoy) sigue como estaba;
 *  · la lectura sigue compartida entre entrenadores; `prueba` y el atleta,
 *    sin escribir;
 *  · lo que crea un entrenador queda a su nombre; no puede crear a nombre de otro;
 *  · es idempotente.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261220100000_conocimiento_solo_su_dueno_lo_cambia.sql"),
  "utf8",
);

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const OTRO = "00000000-0000-0000-0000-0000000000c2";
const ADMIN = "00000000-0000-0000-0000-0000000000ad";
const PRUEBA = "00000000-0000-0000-0000-0000000000b0";
const ATLETA = "00000000-0000-0000-0000-0000000000a1";
const GLOBAL = "10000000-0000-0000-0000-000000000001";
const DEL_COACH = "10000000-0000-0000-0000-000000000002";

/** Esquema mínimo + las políticas de hoy (20250623120000, 20260723170309, 20260810150225, 20261019180000). */
const ESQUEMA = `
create role anon; create role authenticated;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function auth.role() returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'authenticated')
$$;
create table public.profiles (id uuid primary key references auth.users(id), role text not null);

create table public.knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  title text not null, category text not null, description text, source text,
  methodology_code text, sport_code text, edition text, effective_on date,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create table public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid references public.knowledge_documents(id) on delete cascade,
  chunk_index int not null, content text not null, heading text,
  metadata jsonb default '{}', created_at timestamptz default now()
);

create or replace function public.fn_is_coach_or_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('coach', 'admin'));
$$;

alter table public.knowledge_documents enable row level security;
alter table public.knowledge_chunks enable row level security;
create policy knowledge_documents_read_coach on public.knowledge_documents for select to authenticated
  using (public.fn_is_coach_or_admin());
create policy knowledge_chunks_read_coach on public.knowledge_chunks for select to authenticated
  using (public.fn_is_coach_or_admin());
create policy "Service role manage knowledge_documents" on public.knowledge_documents for all
  using ((select auth.role()) = 'service_role');
create policy "Service role manage knowledge_chunks" on public.knowledge_chunks for all
  using ((select auth.role()) = 'service_role');
create policy knowledge_documents_write_coach on public.knowledge_documents for all to authenticated
  using (public.fn_is_coach_or_admin()) with check (public.fn_is_coach_or_admin());
create policy knowledge_chunks_write_coach on public.knowledge_chunks for all to authenticated
  using (public.fn_is_coach_or_admin()) with check (public.fn_is_coach_or_admin());
grant select, insert, update, delete on public.knowledge_documents to authenticated;
grant select, insert, update, delete on public.knowledge_chunks to authenticated;

insert into auth.users (id) values ('${COACH}'), ('${OTRO}'), ('${ADMIN}'), ('${PRUEBA}'), ('${ATLETA}');
insert into public.profiles (id, role) values
  ('${COACH}', 'coach'), ('${OTRO}', 'coach'), ('${ADMIN}', 'admin'), ('${PRUEBA}', 'prueba');
insert into public.knowledge_documents (id, title, category) values
  ('${GLOBAL}', 'FETRI general', 'reglamento'),
  ('${DEL_COACH}', 'Mis apuntes', 'metodologia');
insert into public.knowledge_chunks (document_id, chunk_index, content) values
  ('${GLOBAL}', 0, 'art. 1'), ('${DEL_COACH}', 0, 'apunte 1');
`;

/** Antes de la migración no hay dueño en la tabla: el de prueba es «de COACH» solo para el test. */
const DUENO_DE_PRUEBA = `update public.knowledge_documents set coach_id = '${COACH}' where id = '${DEL_COACH}';`;

async function filasComo(db: PGlite, usuario: string, sql: string): Promise<number> {
  try {
    await db.exec(`select set_config('request.jwt.claim.sub', '${usuario}', false); set role authenticated;`);
    const r = await db.query(sql);
    return r.rows.length;
  } finally {
    await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);");
  }
}

async function fallaComo(db: PGlite, usuario: string, sql: string): Promise<boolean> {
  try {
    await filasComo(db, usuario, sql);
    return false;
  } catch {
    return true;
  }
}

const editar = (id: string) => `update public.knowledge_documents set title = 'tocado' where id = '${id}' returning id`;
const borrar = (id: string) => `delete from public.knowledge_documents where id = '${id}' returning id`;
const borrarFragmentos = (id: string) => `delete from public.knowledge_chunks where document_id = '${id}' returning id`;
const anadirFragmento = (id: string) =>
  `insert into public.knowledge_chunks (document_id, chunk_index, content) values ('${id}', 9, 'x') returning id`;

describe("migración 20261220100000 · el documento de un entrenador solo lo cambia él", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await pgliteCon(ESQUEMA);
  });

  it("SIN ella, otro entrenador edita, reindexa y borra el documento de un entrenador (el fallo)", async () => {
    expect(await filasComo(db, OTRO, editar(DEL_COACH))).toBe(1);
    expect(await filasComo(db, OTRO, borrarFragmentos(DEL_COACH))).toBe(1);
    expect(await filasComo(db, OTRO, borrar(DEL_COACH))).toBe(1);
  });

  it("CON ella, otro entrenador no toca ni el documento ni sus fragmentos", async () => {
    await db.exec(MIGRACION);
    await db.exec(DUENO_DE_PRUEBA);
    expect(await filasComo(db, OTRO, editar(DEL_COACH))).toBe(0);
    expect(await filasComo(db, OTRO, borrar(DEL_COACH))).toBe(0);
    expect(await filasComo(db, OTRO, borrarFragmentos(DEL_COACH))).toBe(0);
    expect(await fallaComo(db, OTRO, anadirFragmento(DEL_COACH))).toBe(true);
    // no se lo puede quedar ni pasárselo a sí mismo
    expect(
      await filasComo(db, OTRO, `update public.knowledge_documents set coach_id = '${OTRO}' where id = '${DEL_COACH}' returning id`),
    ).toBe(0);
    const n = await db.query<{ n: number }>(`select count(*)::int as n from public.knowledge_chunks where document_id = '${DEL_COACH}'`);
    expect(n.rows[0]!.n).toBe(1);
  });

  it("CON ella, el dueño y el admin sí; el catálogo global lo siguen editando coach y admin", async () => {
    await db.exec(MIGRACION);
    await db.exec(DUENO_DE_PRUEBA);
    expect(await filasComo(db, COACH, editar(DEL_COACH))).toBe(1);
    expect(await filasComo(db, COACH, anadirFragmento(DEL_COACH))).toBe(1);
    expect(await filasComo(db, ADMIN, editar(DEL_COACH))).toBe(1);
    expect(await filasComo(db, OTRO, editar(GLOBAL))).toBe(1);
    expect(await filasComo(db, ADMIN, borrarFragmentos(GLOBAL))).toBe(1);
    expect(await filasComo(db, ADMIN, borrar(DEL_COACH))).toBe(1);
  });

  it("CON ella, `prueba` y el atleta siguen sin escribir; la lectura sigue compartida entre entrenadores", async () => {
    await db.exec(MIGRACION);
    await db.exec(DUENO_DE_PRUEBA);
    for (const quien of [PRUEBA, ATLETA]) {
      expect(await filasComo(db, quien, editar(GLOBAL))).toBe(0);
      expect(await filasComo(db, quien, editar(DEL_COACH))).toBe(0);
    }
    expect(await filasComo(db, OTRO, `select id from public.knowledge_documents`)).toBe(2);
    expect(await filasComo(db, OTRO, `select id from public.knowledge_chunks`)).toBe(2);
    expect(await filasComo(db, ATLETA, `select id from public.knowledge_documents`)).toBe(0);
  });

  it("CON ella, lo que crea un entrenador queda a su nombre, y no puede crear a nombre de otro", async () => {
    await db.exec(MIGRACION);
    const previos = await db.query<{ c: string | null }>(`select coach_id as c from public.knowledge_documents`);
    expect(previos.rows.every((r) => r.c === null)).toBe(true);
    expect(await filasComo(db, OTRO, `insert into public.knowledge_documents (title, category) values ('Nuevo', 'x') returning id`)).toBe(1);
    const nuevo = await db.query<{ c: string | null }>(`select coach_id as c from public.knowledge_documents where title = 'Nuevo'`);
    expect(nuevo.rows[0]!.c).toBe(OTRO);
    expect(
      await fallaComo(db, OTRO, `insert into public.knowledge_documents (title, category, coach_id) values ('Falso', 'x', '${COACH}')`),
    ).toBe(true);
  });

  it("CON ella, un entrenador no se queda un documento global ni cambia de dueño uno suyo; el admin sí", async () => {
    await db.exec(MIGRACION);
    await db.exec(DUENO_DE_PRUEBA);
    const ponerDueno = (id: string, dueno: string | null) =>
      `update public.knowledge_documents set coach_id = ${dueno ? `'${dueno}'` : "null"} where id = '${id}' returning id`;
    expect(await fallaComo(db, OTRO, ponerDueno(GLOBAL, OTRO))).toBe(true);
    expect(await fallaComo(db, COACH, ponerDueno(DEL_COACH, null))).toBe(true);
    const dueno = await db.query<{ c: string | null }>(`select coach_id as c from public.knowledge_documents where id = '${GLOBAL}'`);
    expect(dueno.rows[0]!.c).toBeNull();
    // editar lo demás sin tocar el dueño sigue valiendo
    expect(await filasComo(db, OTRO, editar(GLOBAL))).toBe(1);
    expect(await filasComo(db, ADMIN, ponerDueno(GLOBAL, COACH))).toBe(1);
    // la service role (scripts de siembra, sin sub en el JWT) también puede
    expect((await db.query(ponerDueno(GLOBAL, null).replace(" returning id", ""))).affectedRows).toBe(1);
  });

  it("es idempotente", async () => {
    await db.exec(MIGRACION);
    await db.exec(MIGRACION);
    await db.exec(DUENO_DE_PRUEBA);
    expect(await filasComo(db, OTRO, editar(DEL_COACH))).toBe(0);
    expect(await filasComo(db, COACH, editar(DEL_COACH))).toBe(1);
  });
});
