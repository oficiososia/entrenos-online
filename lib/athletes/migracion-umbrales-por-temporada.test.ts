// @vitest-environment node
/**
 * La migración 20261020230000_umbrales_por_temporada.sql, ejecutada DE VERDAD
 * sobre PGlite con el esquema mínimo (`athletes`, los `fn_athlete_*` de
 * producción y `auth.uid()`): idempotente, sin `drop`, el entrenador escribe
 * las de SUS atletas, el atleta solo lee las suyas, y la ventana y las
 * columnas corregidas se validan en la base.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261020230000_umbrales_por_temporada.sql"),
  "utf8",
);

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const OTRO = "00000000-0000-0000-0000-0000000000c2";
const USER_ANA = "00000000-0000-0000-0000-0000000000a1";
const ANA = "10000000-0000-0000-0000-000000000001";
const LUIS = "10000000-0000-0000-0000-000000000002";

const ESQUEMA = `
create role anon; create role authenticated;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.athletes (
  id uuid primary key,
  coach_id uuid not null references auth.users(id),
  user_id uuid references auth.users(id)
);
create or replace function public.fn_athlete_managed_by_coach(p_athlete_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p_athlete_id and a.coach_id = (select auth.uid()));
$$;
create or replace function public.fn_athlete_is_self(p_athlete_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p_athlete_id and a.user_id = (select auth.uid()));
$$;
grant usage on schema public, auth to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
insert into auth.users values ('${COACH}'), ('${OTRO}'), ('${USER_ANA}');
insert into public.athletes values ('${ANA}', '${COACH}', '${USER_ANA}'), ('${LUIS}', '${OTRO}', null);
`;

async function como(db: PGlite, usuario: string, sql: string): Promise<{ ok: boolean; filas: number; error?: string }> {
  try {
    await db.exec(`select set_config('request.jwt.claim.sub', '${usuario}', false); set role authenticated;`);
    const r = await db.query(sql);
    return { ok: true, filas: r.rows.length || (r.affectedRows ?? 0) };
  } catch (e) {
    return { ok: false, filas: 0, error: e instanceof Error ? e.message : String(e) };
  } finally {
    await db.exec("reset role;");
  }
}

const insertar = (atleta: string, extra = "") =>
  `insert into public.athlete_physiology_temporadas (athlete_id, desde, hasta, ftp_watts, threshold_pace_s_per_km${extra ? ", corregidos" : ""})
   values ('${atleta}', '2024-11-01', '2025-10-31', 290, 199${extra ? `, ${extra}` : ""})`;

describe("migración 20261020230000 · umbrales por temporada", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = new PGlite();
    await db.exec(ESQUEMA);
    await db.exec(MIGRACION);
  });

  it("no lleva ningún `drop` y se puede aplicar dos veces", async () => {
    expect(MIGRACION.replace(/^\s*--.*$/gm, "")).not.toMatch(/\bdrop\b/i);
    await expect(db.exec(MIGRACION)).resolves.toBeDefined();
  });

  it("el entrenador escribe y lee las de su atleta; no las de otro", async () => {
    expect((await como(db, COACH, insertar(ANA))).ok).toBe(true);
    expect((await como(db, COACH, "select * from public.athlete_physiology_temporadas")).filas).toBe(1);
    expect((await como(db, COACH, insertar(LUIS))).ok).toBe(false);
  });

  it("el atleta lee las suyas y no puede escribirlas", async () => {
    await como(db, COACH, insertar(ANA));
    expect((await como(db, USER_ANA, "select * from public.athlete_physiology_temporadas")).filas).toBe(1);
    const upd = await como(db, USER_ANA, "update public.athlete_physiology_temporadas set ftp_watts = 400");
    expect(upd.ok && upd.filas > 0).toBe(false);
  });

  it("la ventana y las columnas corregidas se validan", async () => {
    const mal = await como(
      db,
      COACH,
      `insert into public.athlete_physiology_temporadas (athlete_id, desde, hasta) values ('${ANA}', '2025-11-01', '2025-10-01')`,
    );
    expect(mal.ok).toBe(false);
    expect((await como(db, COACH, insertar(ANA, "array['peso']::text[]"))).ok).toBe(false);
    expect((await como(db, COACH, insertar(ANA, "array['ftp_watts']::text[]"))).ok).toBe(true);
  });
});
