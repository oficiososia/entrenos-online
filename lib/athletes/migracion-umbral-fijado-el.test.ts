// @vitest-environment node
/**
 * La migración 20261223120000_umbral_fijado_el.sql y su reversión, ejecutadas
 * DE VERDAD sobre un Postgres en memoria (PGlite) con lo mínimo que tocan
 * (`athletes`, `athlete_thresholds` y la lectura del atleta como en
 * producción) y el `auth.uid()` de Supabase.
 *
 * Comprueba: que las filas de antes se quedan sin fecha; que crear la fila y
 * cambiar el número ponen la fecha; que guardar sin cambiar el número (las
 * notas, el mismo valor, un upsert igual) la conserva y que no se puede
 * escribir a mano; que el atleta la lee en su fila; que aplicarla dos veces no
 * rompe nada; y que la reversión la quita sin tocar los umbrales.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const leer = (f: string) => readFileSync(path.resolve(__dirname, `../../supabase/migrations/${f}`), "utf8");
const MIGRACION = leer("20261223120000_umbral_fijado_el.sql");
const REVERTIR = leer("REVERTIR_NO_APLICADA_umbral_fijado_el.sql");

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const ANA_USER = "00000000-0000-0000-0000-0000000000a1";
const ANA = "10000000-0000-0000-0000-000000000001";
const LUIS = "10000000-0000-0000-0000-000000000002";

const ESQUEMA = `
create role anon; create role authenticated;
create schema auth;
grant usage on schema auth to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public to anon, authenticated;
create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid);
create function public.fn_athlete_is_self(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p and a.user_id = (select auth.uid()))
$$;
create table public.athlete_thresholds (
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  discipline_id smallint not null,
  threshold_pace_seconds int,
  threshold_cycling_decimal numeric(4,2),
  updated_at timestamptz not null default now(),
  notes text,
  primary key (athlete_id, discipline_id),
  check (threshold_pace_seconds is not null or threshold_cycling_decimal is not null)
);
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
alter table public.athlete_thresholds enable row level security;
create policy athlete_thresholds_athlete_read on public.athlete_thresholds for select to authenticated
  using (public.fn_athlete_is_self(athlete_id));

insert into public.athletes values ('${ANA}', '${COACH}', '${ANA_USER}'), ('${LUIS}', '${COACH}', null);
-- Una fila de ANTES de la migración: carrera de Ana a 3:40/km.
insert into public.athlete_thresholds (athlete_id, discipline_id, threshold_pace_seconds) values ('${ANA}', 3, 220);
`;

const FECHA_VIEJA = "2026-12-03 09:00:00+00";

async function fecha(db: PGlite, atleta: string, disciplina: number): Promise<string | null> {
  const r = await db.query<{ f: string | null }>(
    `select umbral_fijado_at::text as f from public.athlete_thresholds where athlete_id = $1 and discipline_id = $2`,
    [atleta, disciplina],
  );
  return r.rows[0]?.f ?? null;
}

/** Pone una fecha conocida saltándose el disparador (como si la hubiera puesto hace días). */
async function fecharA(db: PGlite, atleta: string, disciplina: number, cuando: string) {
  await db.exec(`alter table public.athlete_thresholds disable trigger athlete_thresholds_umbral_fijado_at;`);
  await db.query(
    `update public.athlete_thresholds set umbral_fijado_at = $3 where athlete_id = $1 and discipline_id = $2`,
    [atleta, disciplina, cuando],
  );
  await db.exec(`alter table public.athlete_thresholds enable trigger athlete_thresholds_umbral_fijado_at;`);
}

describe("20261223120000_umbral_fijado_el.sql", () => {
  it("las filas de antes se quedan sin fecha (no se inventa)", async () => {
    const db = await pgliteCon([ESQUEMA, MIGRACION]);
    expect(await fecha(db, ANA, 3)).toBeNull();
  });

  it("crear la fila pone la fecha", async () => {
    const db = await pgliteCon([ESQUEMA, MIGRACION]);
    await db.exec(`insert into public.athlete_thresholds (athlete_id, discipline_id, threshold_cycling_decimal) values ('${ANA}', 2, 4.10);`);
    expect(await fecha(db, ANA, 2)).not.toBeNull();
  });

  it("cambiar el número la pone a ahora; guardar sin cambiarlo la conserva", async () => {
    const db = await pgliteCon([ESQUEMA, MIGRACION]);
    await fecharA(db, ANA, 3, FECHA_VIEJA);
    const vieja = await fecha(db, ANA, 3);
    expect(vieja).toContain("2026-12-03");

    // Las notas, el mismo número otra vez y updated_at: no es fijar el umbral.
    await db.exec(`update public.athlete_thresholds set notes = 'test de 30 min', threshold_pace_seconds = 220, updated_at = now() where athlete_id = '${ANA}' and discipline_id = 3;`);
    expect(await fecha(db, ANA, 3)).toBe(vieja);

    // El upsert de guardar-umbral-core.ts con el mismo número, tampoco.
    await db.exec(`insert into public.athlete_thresholds (athlete_id, discipline_id, threshold_pace_seconds, notes)
      values ('${ANA}', 3, 220, 'otra nota')
      on conflict (athlete_id, discipline_id) do update set threshold_pace_seconds = excluded.threshold_pace_seconds, notes = excluded.notes;`);
    expect(await fecha(db, ANA, 3)).toBe(vieja);

    // Con otro número, sí.
    await db.exec(`insert into public.athlete_thresholds (athlete_id, discipline_id, threshold_pace_seconds)
      values ('${ANA}', 3, 215)
      on conflict (athlete_id, discipline_id) do update set threshold_pace_seconds = excluded.threshold_pace_seconds;`);
    const nueva = await fecha(db, ANA, 3);
    expect(nueva).not.toBeNull();
    expect(nueva).not.toBe(vieja);
  });

  it("el paso de W/kg a null en ciclismo también cuenta como cambio", async () => {
    const db = await pgliteCon([ESQUEMA, MIGRACION]);
    await db.exec(`insert into public.athlete_thresholds (athlete_id, discipline_id, threshold_pace_seconds, threshold_cycling_decimal) values ('${LUIS}', 2, 300, 3.80);`);
    await fecharA(db, LUIS, 2, FECHA_VIEJA);
    await db.exec(`update public.athlete_thresholds set threshold_cycling_decimal = null where athlete_id = '${LUIS}' and discipline_id = 2;`);
    expect(await fecha(db, LUIS, 2)).not.toContain("2026-12-03");
  });

  it("no se escribe a mano: lo que mande el cliente se ignora", async () => {
    const db = await pgliteCon([ESQUEMA, MIGRACION]);
    await fecharA(db, ANA, 3, FECHA_VIEJA);
    await db.exec(`update public.athlete_thresholds set umbral_fijado_at = '2000-01-01' where athlete_id = '${ANA}' and discipline_id = 3;`);
    expect(await fecha(db, ANA, 3)).toContain("2026-12-03");
    await db.exec(`insert into public.athlete_thresholds (athlete_id, discipline_id, threshold_pace_seconds, umbral_fijado_at) values ('${LUIS}', 3, 250, '2000-01-01');`);
    expect(await fecha(db, LUIS, 3)).not.toContain("2000-01-01");
  });

  it("el atleta lee la fecha de su fila y no la de otro", async () => {
    const db = await pgliteCon([ESQUEMA, MIGRACION]);
    await fecharA(db, ANA, 3, FECHA_VIEJA);
    await db.exec(`insert into public.athlete_thresholds (athlete_id, discipline_id, threshold_pace_seconds) values ('${LUIS}', 3, 250);`);
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ANA_USER}', false);`);
    const r = await db.query<{ athlete_id: string; f: string | null }>(
      `select athlete_id, umbral_fijado_at::text as f from public.athlete_thresholds`,
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]!.athlete_id).toBe(ANA);
    expect(r.rows[0]!.f).toContain("2026-12-03");
  });

  it("es idempotente: aplicarla dos veces no duplica ni pierde nada", async () => {
    const db = await pgliteCon([ESQUEMA, MIGRACION]);
    await fecharA(db, ANA, 3, FECHA_VIEJA);
    await db.exec(MIGRACION);
    expect(await fecha(db, ANA, 3)).toContain("2026-12-03");
    const t = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_trigger where tgname = 'athlete_thresholds_umbral_fijado_at'`,
    );
    expect(t.rows[0]!.n).toBe(1);
  });

  it("la reversión quita columna, disparador y función sin tocar los umbrales", async () => {
    const db = await pgliteCon([ESQUEMA, MIGRACION, REVERTIR]);
    const col = await db.query(
      `select 1 from information_schema.columns where table_name = 'athlete_thresholds' and column_name = 'umbral_fijado_at'`,
    );
    expect(col.rows).toHaveLength(0);
    const fn = await db.query(`select 1 from pg_proc where proname = 'fn_athlete_thresholds_umbral_fijado_at'`);
    expect(fn.rows).toHaveLength(0);
    const u = await db.query<{ p: number }>(
      `select threshold_pace_seconds as p from public.athlete_thresholds where athlete_id = '${ANA}' and discipline_id = 3`,
    );
    expect(u.rows[0]!.p).toBe(220);
    // Y se puede volver a aplicar después.
    await db.exec(MIGRACION);
    expect(await fecha(db, ANA, 3)).toBeNull();
  });
});
