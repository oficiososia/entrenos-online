// @vitest-environment node
/**
 * La migración 56 (20261204100000_guias_publicas.sql) ejecutada DE VERDAD
 * sobre PGlite, encima de un `storage` mínimo con la forma del de Supabase
 * (buckets con sus límites y `objects` con la RLS encendida y sin políticas).
 * Fija lo que no se negocia: el bucket `guias` es público, con 15 MB y solo
 * HTML y PDF; es idempotente; no trae `drop` ni ninguna política, así que
 * `anon` y `authenticated` no pueden escribir (solo el `service_role`, que salta
 * la RLS); y la copia para pegar en Supabase es la misma, byte a byte.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const RAIZ = path.resolve(__dirname, "../..");
const MIGRACION = readFileSync(path.join(RAIZ, "supabase/migrations/20261204100000_guias_publicas.sql"), "utf8");
const PARA_PEGAR = readFileSync(path.join(RAIZ, "docs/entregables/aplicar-en-supabase/56-guias-publicas.sql"), "utf8");

const ESQUEMA = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema storage;
create table storage.buckets (
  id text primary key, name text not null, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
`;

let db: PGlite;

async function como<T>(rol: "anon" | "authenticated" | "service_role", fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role ${rol}`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}

async function falla(sql: string): Promise<string> {
  try {
    await db.query(sql);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error(`no falló: ${sql}`);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(MIGRACION);
});

describe("56 · el bucket público de las guías", () => {
  it("público, 15 MB, solo HTML y PDF", async () => {
    const r = await db.query<{ name: string; public: boolean; file_size_limit: number; allowed_mime_types: string[] }>(
      `select name, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'guias'`,
    );
    expect(r.rows).toEqual([{ name: "guias", public: true, file_size_limit: 15728640, allowed_mime_types: ["text/html", "application/pdf"] }]);
  });

  it("idempotente: pasarla otra vez no falla ni duplica", async () => {
    await db.exec(MIGRACION);
    const r = await db.query<{ n: number }>(`select count(*)::int as n from storage.buckets where id = 'guias'`);
    expect(r.rows[0]!.n).toBe(1);
  });

  it("sin `drop` (el MCP lo rechaza) y sin ninguna política", async () => {
    const sinComentarios = MIGRACION.replace(/--.*$/gm, "");
    expect(sinComentarios).not.toMatch(/\bdrop\b/i);
    expect(sinComentarios).not.toMatch(/\bpolicy\b/i);
    const p = await db.query<{ n: number }>(`select count(*)::int as n from pg_policies where schemaname = 'storage'`);
    expect(p.rows[0]!.n).toBe(0);
  });

  it("anon y authenticated NO escriben en el bucket; el service_role sí (salta la RLS)", async () => {
    for (const rol of ["anon", "authenticated"] as const) {
      const msg = await como(rol, () => falla(`insert into storage.objects (bucket_id, name) values ('guias', 'borja/media-sevilla/guia.html')`));
      expect(msg, rol).toMatch(/row-level security/i);
    }
    await como("service_role", () => db.query(`insert into storage.objects (bucket_id, name) values ('guias', 'borja/media-sevilla/guia.html')`));
    for (const rol of ["anon", "authenticated"] as const) {
      // Sin política de update ni delete, la RLS no les deja ver la fila: no tocan nada.
      const u = await como(rol, () => db.query(`update storage.objects set name = 'x' where bucket_id = 'guias'`));
      const d = await como(rol, () => db.query(`delete from storage.objects where bucket_id = 'guias'`));
      expect([u.affectedRows, d.affectedRows], rol).toEqual([0, 0]);
    }
    const r = await db.query<{ name: string }>(`select name from storage.objects where bucket_id = 'guias'`);
    expect(r.rows).toEqual([{ name: "borja/media-sevilla/guia.html" }]);
  });

  it("la copia para pegar en Supabase es la misma, byte a byte", () => {
    expect(PARA_PEGAR).toBe(MIGRACION);
  });
});
