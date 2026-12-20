// @vitest-environment node
/**
 * La migración 20261220120000_ultimos_cambios.sql (NO aplicada), ejecutada DE
 * VERDAD sobre un Postgres en memoria (PGlite) con un `auth` mínimo de
 * Supabase (`auth.uid()` lee `request.jwt.claim.sub`). Comprueba que cada
 * entrenador ve y apunta SOLO lo suyo, que de una fila solo se cambia
 * `deshecho_at`, y que el «revertir» la quita limpia.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const sql = (n: string) => readFileSync(path.resolve(__dirname, `../../supabase/migrations/${n}`), "utf8");
const MIGRACION = sql("20261220120000_ultimos_cambios.sql");
const REVERTIR = sql("REVERTIR_NO_APLICADA_ultimos_cambios.sql");

const ANA = "00000000-0000-0000-0000-0000000000a1";
const LUIS = "00000000-0000-0000-0000-0000000000b2";

const AUTH = `
create role anon; create role authenticated; create role service_role;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public to anon, authenticated;
insert into auth.users values ('${ANA}'), ('${LUIS}');
`;

let db: PGlite;

async function como(rol: "anon" | "authenticated", sub: string | null = null): Promise<void> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false); set role ${rol};`);
}

async function apuntar(que: string, extra = ""): Promise<string> {
  const r = await db.query<{ id: string }>(
    `insert into public.ultimos_cambios (ambito, tipo, que, donde, deshacer${extra ? ", owner_id" : ""})
     values ('biblioteca', 'escribir_entreno', $1, 'Z6 · Desarrollo · N10', '{"zone_code":"Z6"}'::jsonb${extra ? `, '${extra}'` : ""})
     returning id`,
    [que],
  );
  return r.rows[0]!.id;
}

beforeEach(async () => {
  db = await pgliteCon([AUTH, MIGRACION]);
}, 30_000);

describe("migración 20261220120000_ultimos_cambios", () => {
  it("apunta con su dueño por defecto y cada uno ve SOLO lo suyo", async () => {
    await como("authenticated", ANA);
    await apuntar("Guardado en N10 como #4");
    await como("authenticated", LUIS);
    await apuntar("Guardado en N9 como #2");
    expect((await db.query(`select * from public.ultimos_cambios`)).rows).toHaveLength(1);
    await como("authenticated", ANA);
    const r = await db.query<{ que: string; owner_id: string }>(`select que, owner_id from public.ultimos_cambios`);
    expect(r.rows).toEqual([{ que: "Guardado en N10 como #4", owner_id: ANA }]);
  });

  it("no se puede apuntar en nombre de otro", async () => {
    await como("authenticated", ANA);
    await expect(apuntar("x", LUIS)).rejects.toThrow(/row-level security/);
  });

  it("de una fila solo se cambia `deshecho_at`; lo de otro, ni eso", async () => {
    await como("authenticated", ANA);
    const id = await apuntar("Guardado en N10 como #4");
    await db.query(`update public.ultimos_cambios set deshecho_at = now() where id = $1`, [id]);
    await expect(db.query(`update public.ultimos_cambios set que = 'otra cosa' where id = $1`, [id])).rejects.toThrow(
      /permission denied/,
    );
    await como("authenticated", LUIS);
    const r = await db.query(`update public.ultimos_cambios set deshecho_at = null where id = $1`, [id]);
    expect(r.affectedRows).toBe(0);
    await como("authenticated", ANA);
    const f = await db.query<{ d: boolean }>(`select deshecho_at is not null d from public.ultimos_cambios where id = $1`, [id]);
    expect(f.rows[0]!.d).toBe(true);
  });

  it("anon no ve ni apunta nada", async () => {
    await como("anon");
    await expect(db.query(`select * from public.ultimos_cambios`)).rejects.toThrow(/permission denied/);
  });

  it("los ámbitos y los tipos están acotados", async () => {
    await como("authenticated", ANA);
    await expect(
      db.query(`insert into public.ultimos_cambios (ambito, tipo, que) values ('otro', 'escribir_entreno', 'x')`),
    ).rejects.toThrow(/check/);
    await expect(
      db.query(`insert into public.ultimos_cambios (ambito, tipo, que) values ('periodizacion', 'Mal Tipo', 'x')`),
    ).rejects.toThrow(/check/);
  });

  it("el revertir la quita limpia", async () => {
    await db.exec(`reset role; ${REVERTIR}`);
    const r = await db.query<{ n: number }>(
      `select count(*)::int n from information_schema.tables where table_schema = 'public' and table_name = 'ultimos_cambios'`,
    );
    expect(r.rows[0]!.n).toBe(0);
  });
});
