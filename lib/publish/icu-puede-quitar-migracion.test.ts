// @vitest-environment node
/**
 * La migración 20261223120000_icu_puede_quitar_sobrantes.sql (NO aplicada) y
 * su revertir, DE VERDAD sobre PGlite. Comprueba: sí solo para el entrenador
 * de la ficha y si nadie más publica en ese calendario; no para otro
 * entrenador, un responsable de club o una ficha sin intervals.icu; no si otra
 * ficha de OTRO entrenador apunta al mismo calendario (aunque cambien
 * mayúsculas o espacios); y el revertir la quita.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const sql = (n: string) => readFileSync(path.resolve(__dirname, `../../supabase/migrations/${n}`), "utf8");
const MIGRACION = sql("20261223120000_icu_puede_quitar_sobrantes.sql");
const REVERTIR = sql("REVERTIR_NO_APLICADA_icu_puede_quitar_sobrantes.sql");

const ANA = "00000000-0000-0000-0000-0000000000a1";
const LUIS = "00000000-0000-0000-0000-0000000000b2";
const SOLO = "10000000-0000-0000-0000-000000000001";
const COMPARTIDO = "10000000-0000-0000-0000-000000000002";
const COMPARTIDO_DE_LUIS = "10000000-0000-0000-0000-000000000003";
const SIN_ICU = "10000000-0000-0000-0000-000000000004";
const DOS_DE_ANA_1 = "10000000-0000-0000-0000-000000000005";
const DOS_DE_ANA_2 = "10000000-0000-0000-0000-000000000006";

const ESQUEMA = `
create role anon; create role authenticated;
create schema auth;
grant usage on schema auth to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public to anon, authenticated;
create table public.athletes (id uuid primary key, coach_id uuid not null, intervals_icu_athlete_id text);
insert into public.athletes values
  ('${SOLO}', '${ANA}', 'i1'),
  ('${COMPARTIDO}', '${ANA}', 'i2'),
  ('${COMPARTIDO_DE_LUIS}', '${LUIS}', ' I2 '),
  ('${SIN_ICU}', '${ANA}', '  '),
  ('${DOS_DE_ANA_1}', '${ANA}', 'i3'),
  ('${DOS_DE_ANA_2}', '${ANA}', 'i3');
`;

let db: PGlite;

async function puede(sub: string, atleta: string): Promise<boolean> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub}', false); set role authenticated;`);
  const r = await db.query<{ p: boolean }>(`select public.icu_puede_quitar_sobrantes('${atleta}') as p`);
  return r.rows[0]!.p;
}

beforeEach(async () => {
  db = await pgliteCon([ESQUEMA, MIGRACION]);
});

describe("migración 20261223120000_icu_puede_quitar_sobrantes", () => {
  it("sí: el entrenador de la ficha, solo él en ese calendario", async () => {
    expect(await puede(ANA, SOLO)).toBe(true);
    expect(await puede(ANA, DOS_DE_ANA_1)).toBe(true);
  });

  it("no: otro entrenador (o un responsable de club) no quita lo de otro", async () => {
    expect(await puede(LUIS, SOLO)).toBe(false);
  });

  it("no: el calendario lo comparte una ficha de otro entrenador", async () => {
    expect(await puede(ANA, COMPARTIDO)).toBe(false);
    expect(await puede(LUIS, COMPARTIDO_DE_LUIS)).toBe(false);
  });

  it("no: sin intervals.icu", async () => {
    expect(await puede(ANA, SIN_ICU)).toBe(false);
  });

  it("anon no puede llamarla; aplicarla dos veces no falla; el revertir la quita", async () => {
    await db.exec("reset role; set role anon;");
    await expect(db.query(`select public.icu_puede_quitar_sobrantes('${SOLO}')`)).rejects.toThrow();
    await db.exec(`reset role; ${MIGRACION}`);
    expect(await puede(ANA, SOLO)).toBe(true);
    await db.exec(`reset role; ${REVERTIR}`);
    const f = await db.query("select 1 from pg_proc where proname = 'icu_puede_quitar_sobrantes'");
    expect(f.rows).toHaveLength(0);
  });
});
