// @vitest-environment node
/**
 * «Últimos cambios» de una TEMPORADA (`lib/temporada/ultimos-cambios-queries.ts`)
 * con la cuenta super admin: la política `super_admin_todo` (migración
 * 20261220160000) le abre TODAS las filas de `ultimos_cambios`, así que las
 * consultas filtran por dueño además de por RLS. Vive aquí, y no junto a su
 * módulo, para no tocar `lib/temporada/` (otra rama de trabajo en curso).
 *
 * PGlite con la migración 20261220120000 (ultimos_cambios) y lo mínimo de
 * `periodizations` y `temporada_instantaneas` que lee el módulo.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, clienteDe, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { deshacerCambio, listarCambios } from "@/lib/temporada/ultimos-cambios-queries";

vi.setConfig(TIEMPOS_PGLITE);

const MIGRACION = readFileSync(path.resolve(__dirname, "../../supabase/migrations/20261220120000_ultimos_cambios.sql"), "utf8");

const ANA = "00000000-0000-0000-0000-0000000000a1"; // super admin
const LUIS = "00000000-0000-0000-0000-0000000000b2";
const PLAN = "30000000-0000-0000-0000-000000000001";
const INST = "70000000-0000-0000-0000-000000000001";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public to anon, authenticated;
insert into auth.users values ('${ANA}'), ('${LUIS}');
-- El super admin ve todas las temporadas (sin RLS aquí: lo que se prueba es ultimos_cambios).
create table public.periodizations (id uuid primary key, group_id uuid);
create table public.temporada_instantaneas (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null,
  contenido jsonb,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.periodizations, public.temporada_instantaneas to authenticated;
insert into public.periodizations values ('${PLAN}', null);
`;

const SUPER_ADMIN = `
create function public.fn_es_super_admin() returns boolean language sql stable as $$
  select (select auth.uid()) = '${ANA}'::uuid
$$;
create policy super_admin_todo on public.ultimos_cambios
  for all to authenticated
  using ((select public.fn_es_super_admin()))
  with check ((select public.fn_es_super_admin()));
`;

let db: PGlite;

async function apuntar(owner: string, que: string, haceDias = 0): Promise<string> {
  await db.exec("reset role");
  const r = await db.query<{ id: string }>(
    `insert into public.ultimos_cambios (owner_id, ambito, tipo, que, deshacer, created_at)
     values ($1, 'periodizacion', 'rellenar', $2, $3::jsonb, now() - make_interval(days => $4)) returning id`,
    [owner, que, JSON.stringify({ instantanea_id: INST, periodization_id: PLAN }), haceDias],
  );
  return r.rows[0]!.id;
}

async function comoAna(): Promise<void> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${ANA}', false); set role authenticated;`);
}

beforeEach(async () => {
  db = await pgliteCon([ESQUEMA, MIGRACION, SUPER_ADMIN]);
}, 30_000);

describe("temporada · el super admin solo ve y deshace lo SUYO", () => {
  it("la lista de la temporada no trae lo de otro entrenador, y la purga no borra lo suyo viejo", async () => {
    const suyo = await apuntar(ANA, "Rellenar la semana");
    await apuntar(LUIS, "Rellenar la semana");
    const viejoDeLuis = await apuntar(LUIS, "viejo", 40);
    await comoAna();
    const r = await listarCambios(clienteDe(db), PLAN, new Date(), ANA);
    expect(r.ok && r.data.map((x) => x.id)).toEqual([suyo]);
    const quedan = (await db.query<{ id: string }>(`select id::text from public.ultimos_cambios`)).rows.map((f) => f.id);
    expect(quedan).toContain(viejoDeLuis);
  });

  it("no deshace un cambio de otro entrenador: «No encuentro ese cambio», sin tocar nada", async () => {
    const deLuis = await apuntar(LUIS, "Rellenar la semana");
    await comoAna();
    expect(await deshacerCambio(clienteDe(db), deLuis, ANA)).toEqual({ ok: false, error: "No encuentro ese cambio." });
  });
});
