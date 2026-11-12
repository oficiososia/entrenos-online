// @vitest-environment node
/**
 * La migración 20261112100000_lesiones_recuperacion.sql ejecutada DE VERDAD
 * sobre PGlite con lo mínimo que toca y el `auth` de Supabase, cambiando de
 * ROL para que manden la RLS y los GRANT (docs/specs/lesiones/REVISION.md §3.1).
 *
 * Comprueba: que el atleta marca y deshace «Me he recuperado» solo en SU
 * lesión abierta (no en la de otro ni en una cerrada); que lo lee por
 * `fn_mis_lesiones()` sin `notes`; que el entrenador no puede poner la
 * petición, pero sí borrarla con su «Aún no»; que el atleta no puede poner el
 * «Aún no»; que un alta nueva nace sin petición; que `anon` no la ejecuta; y
 * que la migración es idempotente.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const MIGRACION = readFileSync(path.resolve(__dirname, "../../../supabase/migrations/20261112100000_lesiones_recuperacion.sql"), "utf8");

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const ANA_USER = "00000000-0000-0000-0000-0000000000a1";
const EVA_USER = "00000000-0000-0000-0000-0000000000e1";
const ANA = "10000000-0000-0000-0000-000000000001";
const EVA = "10000000-0000-0000-0000-000000000002";
const LESION_ANA = "30000000-0000-0000-0000-000000000001";
const LESION_EVA = "30000000-0000-0000-0000-000000000002";
const CERRADA_ANA = "30000000-0000-0000-0000-000000000003";

const ESQUEMA = `
create role anon; create role authenticated;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public to anon, authenticated;
create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid);
create function public.fn_mis_atletas_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[]) from athletes a where a.user_id = (select auth.uid())
$$;
create function public.fn_athlete_managed_by_coach(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p and a.coach_id = (select auth.uid()))
$$;
create table public.athlete_injuries (
  id uuid primary key, athlete_id uuid not null references public.athletes(id),
  body_zone text not null, side text, status text not null, severity text, title text, notes text,
  tejido text, started_on date, resolved_on date, alta_prevista date, etapa_actual_id uuid, nota_para_atleta text,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
alter table public.athlete_injuries enable row level security;
create policy athlete_injuries_coach_all on public.athlete_injuries for all to authenticated
  using (public.fn_athlete_managed_by_coach(athlete_id)) with check (public.fn_athlete_managed_by_coach(athlete_id));

insert into auth.users values ('${COACH}'), ('${ANA_USER}'), ('${EVA_USER}');
insert into public.athletes values ('${ANA}', '${COACH}', '${ANA_USER}'), ('${EVA}', '${COACH}', '${EVA_USER}');
insert into public.athlete_injuries (id, athlete_id, body_zone, side, status, notes, tejido, started_on) values
  ('${LESION_ANA}', '${ANA}', 'rodilla', 'der', 'activa', 'NO SE CUIDA', 'tendon', '2026-10-01'),
  ('${LESION_EVA}', '${EVA}', 'hombro', 'izq', 'activa', 'privado', 'tendon', '2026-10-01'),
  ('${CERRADA_ANA}', '${ANA}', 'tobillo', 'izq', 'historica', null, 'otro', '2026-01-01');
`;

async function como(db: PGlite, sub: string): Promise<void> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub}', false); set role authenticated;`);
}

async function falla(db: PGlite, sql: string, params: unknown[] = []): Promise<boolean> {
  try {
    await db.query(sql, params);
    return false;
  } catch {
    return true;
  }
}

async function fila(db: PGlite, id: string) {
  await db.exec("reset role;");
  return (
    await db.query<{ recuperacion_pedida_en: string | null; recuperacion_rechazada_en: string | null }>(
      "select recuperacion_pedida_en, recuperacion_rechazada_en from public.athlete_injuries where id = $1",
      [id],
    )
  ).rows[0]!;
}

describe("migración 20261112100000: la recuperación de una lesión", () => {
  let db: PGlite;

  beforeEach(async () => {
    db = await pgliteCon(ESQUEMA);
    await db.exec(MIGRACION);
  });

  it("el atleta marca «Me he recuperado» en su lesión abierta y lo lee sin notes", async () => {
    await como(db, ANA_USER);
    const r = await db.query<{ f: string | null }>("select public.fn_me_he_recuperado($1) as f", [LESION_ANA]);
    expect(r.rows[0]!.f).not.toBeNull();
    const mias = await db.query<Record<string, unknown>>("select * from public.fn_mis_lesiones()");
    expect(mias.rows.map((x) => x.id).sort()).toEqual([LESION_ANA, CERRADA_ANA].sort());
    const suya = mias.rows.find((x) => x.id === LESION_ANA)!;
    expect(suya.recuperacion_pedida_en).not.toBeNull();
    expect("notes" in suya).toBe(false);
  });

  it("no puede en la de otro ni en una cerrada; y deshace la suya", async () => {
    await como(db, ANA_USER);
    expect(await falla(db, "select public.fn_me_he_recuperado($1)", [LESION_EVA])).toBe(true);
    expect(await falla(db, "select public.fn_me_he_recuperado($1)", [CERRADA_ANA])).toBe(true);
    await db.query("select public.fn_me_he_recuperado($1)", [LESION_ANA]);
    await como(db, ANA_USER);
    await db.query("select public.fn_me_he_recuperado($1, false)", [LESION_ANA]);
    expect((await fila(db, LESION_ANA)).recuperacion_pedida_en).toBeNull();
    expect((await fila(db, LESION_EVA)).recuperacion_pedida_en).toBeNull();
  });

  it("el entrenador no la pone, pero dice «Aún no» (la borra y anota cuándo)", async () => {
    await como(db, COACH);
    await db.query("update public.athlete_injuries set recuperacion_pedida_en = now() where id = $1", [LESION_ANA]);
    expect((await fila(db, LESION_ANA)).recuperacion_pedida_en).toBeNull();

    await como(db, ANA_USER);
    await db.query("select public.fn_me_he_recuperado($1)", [LESION_ANA]);
    await como(db, COACH);
    await db.query("update public.athlete_injuries set recuperacion_pedida_en = null, recuperacion_rechazada_en = now() where id = $1", [LESION_ANA]);
    let f = await fila(db, LESION_ANA);
    expect(f.recuperacion_pedida_en).toBeNull();
    expect(f.recuperacion_rechazada_en).not.toBeNull();

    // Al volver a pedirlo, el «Aún no» se borra.
    await como(db, ANA_USER);
    await db.query("select public.fn_me_he_recuperado($1)", [LESION_ANA]);
    f = await fila(db, LESION_ANA);
    expect(f.recuperacion_pedida_en).not.toBeNull();
    expect(f.recuperacion_rechazada_en).toBeNull();
  });

  it("el atleta no escribe athlete_injuries directamente ni pone el «Aún no»", async () => {
    await como(db, ANA_USER);
    const u = await db.query("update public.athlete_injuries set recuperacion_rechazada_en = now(), notes = 'x' where id = $1", [LESION_ANA]);
    expect(u.affectedRows ?? 0).toBe(0);
    expect((await fila(db, LESION_ANA)).recuperacion_rechazada_en).toBeNull();
  });

  it("un alta nueva nace sin petición; anon no ejecuta la función", async () => {
    await como(db, COACH);
    await db.query(
      "insert into public.athlete_injuries (id, athlete_id, body_zone, status, recuperacion_pedida_en, recuperacion_rechazada_en) values ($1, $2, 'cadera', 'activa', now(), now())",
      ["30000000-0000-0000-0000-000000000009", ANA],
    );
    const f = await fila(db, "30000000-0000-0000-0000-000000000009");
    expect(f.recuperacion_pedida_en).toBeNull();
    expect(f.recuperacion_rechazada_en).toBeNull();
    await db.exec("reset role; set role anon;");
    expect(await falla(db, "select public.fn_me_he_recuperado($1)", [LESION_ANA])).toBe(true);
  });

  it("es idempotente", async () => {
    await db.exec("reset role;");
    await db.exec(MIGRACION);
    await como(db, ANA_USER);
    expect((await db.query("select * from public.fn_mis_lesiones()")).rows).toHaveLength(2);
  });
});
