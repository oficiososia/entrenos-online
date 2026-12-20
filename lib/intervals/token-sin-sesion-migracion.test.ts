// @vitest-environment node
/**
 * La migración 20261222100000_icu_token_sin_sesion.sql (NO aplicada) y su
 * revertir, DE VERDAD sobre PGlite. La guarda del secreto se sustituye por una
 * de prueba: aquí se prueba lo nuestro (cada función con SU secreto, el token
 * del atleta o NULL), no `private.assert_webhook_secret`.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const sql = (n: string) => readFileSync(path.resolve(__dirname, `../../supabase/migrations/${n}`), "utf8");
const MIGRACION = sql("20261222100000_icu_token_sin_sesion.sql");
const REVERTIR = sql("REVERTIR_NO_APLICADA_icu_token_sin_sesion.sql");

const CON_TOKEN = "10000000-0000-0000-0000-000000000001";
const MANUAL = "10000000-0000-0000-0000-000000000002";
const SIN_FILA = "10000000-0000-0000-0000-000000000003";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema private;
create table private.secretos_de_prueba (name text primary key, secreto text not null);
insert into private.secretos_de_prueba values ('icu_traida', 'secreto-traida'), ('reloj_cron', 'secreto-reloj');
create function private.assert_webhook_secret(p_name text, p_secret text) returns void
language plpgsql stable security definer as $$
begin
  if not exists (select 1 from private.secretos_de_prueba s where s.name = p_name and s.secreto = p_secret) then
    raise exception 'unauthorized' using errcode = '28000';
  end if;
end;
$$;
grant usage on schema public to anon, authenticated;
grant usage on schema private to anon, authenticated;
create table public.athletes (id uuid primary key);
create table public.intervals_icu_connections (athlete_id uuid primary key references public.athletes(id), access_token text);
revoke all on public.intervals_icu_connections from anon, authenticated;
insert into public.athletes values ('${CON_TOKEN}'), ('${MANUAL}'), ('${SIN_FILA}');
insert into public.intervals_icu_connections values ('${CON_TOKEN}', 'tok-123'), ('${MANUAL}', null);
`;

let db: PGlite;

beforeEach(async () => {
  db = await pgliteCon([ESQUEMA, MIGRACION]);
}, 30_000);

async function token(fn: string, secreto: string, atleta: string): Promise<string | null> {
  await db.exec("reset role; set role anon;");
  const r = await db.query<{ t: string | null }>(`select public.${fn}('${secreto}', '${atleta}'::uuid) as t`);
  return r.rows[0]!.t;
}

async function fallaCon(fn: string, secreto: string): Promise<string> {
  try {
    await token(fn, secreto, CON_TOKEN);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  throw new Error("debía fallar");
}

describe("migración 20261222100000_icu_token_sin_sesion", () => {
  it("con su secreto, cada una da el token del atleta (como anon: sin sesión)", async () => {
    expect(await token("icu_traida_token", "secreto-traida", CON_TOKEN)).toBe("tok-123");
    expect(await token("reloj_cron_token", "secreto-reloj", CON_TOKEN)).toBe("tok-123");
  });

  it("enlace manual o sin fila: NULL (sin token no se le habla)", async () => {
    expect(await token("icu_traida_token", "secreto-traida", MANUAL)).toBeNull();
    expect(await token("icu_traida_token", "secreto-traida", SIN_FILA)).toBeNull();
  });

  it("cada una solo con SU secreto", async () => {
    expect(await fallaCon("icu_traida_token", "secreto-reloj")).toMatch(/unauthorized/);
    expect(await fallaCon("reloj_cron_token", "secreto-traida")).toMatch(/unauthorized/);
    expect(await fallaCon("icu_traida_token", "")).toMatch(/unauthorized/);
  });

  it("el revertir las quita", async () => {
    await db.exec("reset role;");
    await db.exec(REVERTIR);
    const r = await db.query(`select proname from pg_proc where proname in ('icu_traida_token', 'reloj_cron_token')`);
    expect(r.rows).toHaveLength(0);
  });
});
