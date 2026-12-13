// @vitest-environment node
/**
 * B3 (auditoría 13-dic-2026): la PROPUESTA
 * `PROPUESTA_NO_APLICADA_group_slot_overrides_slot_propio.sql`, ejecutada de
 * verdad sobre PGlite con la RLS del entrenador: un override de SU atleta ya no
 * se puede apuntar contra el hueco de un plan AJENO; el suyo sí. Y el REVERTIR
 * vuelve a lo de antes.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

const migracion = (nombre: string) =>
  readFileSync(path.resolve(__dirname, `../../supabase/migrations/${nombre}`), "utf8");
const PROPUESTA = migracion("PROPUESTA_NO_APLICADA_group_slot_overrides_slot_propio.sql");
const REVERTIR = migracion("REVERTIR_NO_APLICADA_group_slot_overrides_slot_propio.sql");

const YO = "00000000-0000-0000-0000-00000000000a";
const OTRO = "00000000-0000-0000-0000-00000000000b";
const MI_ATLETA = "10000000-0000-0000-0000-000000000001";
const SU_ATLETA = "10000000-0000-0000-0000-000000000002";
const MI_GRUPO = "20000000-0000-0000-0000-000000000001";
const SU_GRUPO = "20000000-0000-0000-0000-000000000002";
const MI_PLAN = "30000000-0000-0000-0000-000000000001";
const SU_PLAN = "30000000-0000-0000-0000-000000000002";
const MI_HUECO = "40000000-0000-0000-0000-000000000001";
const SU_HUECO = "40000000-0000-0000-0000-000000000002";

// El esquema mínimo, con la política de 20261013200100_plan_del_grupo.sql.
const ESQUEMA = `
create schema auth;
create table auth.users (id uuid primary key);
create role anon; create role authenticated;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.athletes (id uuid primary key, coach_id uuid not null);
create table public.athlete_groups (id uuid primary key, coach_id uuid not null);
create table public.periodizations (id uuid primary key, athlete_id uuid, group_id uuid);
create table public.group_plan_slots (id uuid primary key, periodization_id uuid not null references public.periodizations(id));
create table public.group_slot_overrides (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id),
  slot_id uuid not null references public.group_plan_slots(id),
  tipo text not null
);
create function public.fn_athlete_managed_by_coach(p uuid) returns boolean
  language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from athletes a where a.id = p and a.coach_id = (select auth.uid()))
$$;
create function public.fn_periodization_managed_by_coach(p_periodization_id uuid) returns boolean
  language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from periodizations p
      left join athletes a on a.id = p.athlete_id
      left join athlete_groups g on g.id = p.group_id
    where p.id = p_periodization_id
      and (a.coach_id = (select auth.uid()) or g.coach_id = (select auth.uid())))
$$;
alter table public.group_slot_overrides enable row level security;
create policy group_slot_overrides_coach on public.group_slot_overrides
  for all
  using (public.fn_athlete_managed_by_coach(athlete_id))
  with check (public.fn_athlete_managed_by_coach(athlete_id));
alter table public.group_plan_slots enable row level security;
create policy group_plan_slots_coach on public.group_plan_slots
  for all
  using (public.fn_periodization_managed_by_coach(periodization_id))
  with check (public.fn_periodization_managed_by_coach(periodization_id));
grant usage on schema public, auth to authenticated, anon;
grant select, insert, update, delete on public.group_slot_overrides, public.group_plan_slots to authenticated;
grant execute on function auth.uid() to authenticated, anon;

insert into auth.users values ('${YO}'), ('${OTRO}');
insert into public.athletes values ('${MI_ATLETA}', '${YO}'), ('${SU_ATLETA}', '${OTRO}');
insert into public.athlete_groups values ('${MI_GRUPO}', '${YO}'), ('${SU_GRUPO}', '${OTRO}');
insert into public.periodizations values ('${MI_PLAN}', null, '${MI_GRUPO}'), ('${SU_PLAN}', null, '${SU_GRUPO}');
insert into public.group_plan_slots values ('${MI_HUECO}', '${MI_PLAN}'), ('${SU_HUECO}', '${SU_PLAN}');
`;

let db: PGlite;

async function comoYo<T>(fn: () => Promise<T>): Promise<T> {
  await db.exec(`select set_config('request.jwt.claim.sub', '${YO}', false); set role authenticated;`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role;");
  }
}

const apuntar = (slot: string) =>
  comoYo(() =>
    db.query(`insert into public.group_slot_overrides (athlete_id, slot_id, tipo) values ($1, $2, 'quitado')`, [MI_ATLETA, slot]),
  );

beforeEach(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
});

describe("group_slot_overrides: el hueco tiene que ser de un plan suyo (B3)", () => {
  it("HOY (sin la propuesta) se cuela el hueco ajeno", async () => {
    await expect(apuntar(SU_HUECO)).resolves.toBeTruthy();
  });

  it("con la propuesta: el hueco ajeno se rechaza; el suyo entra", async () => {
    await db.exec(PROPUESTA);
    await expect(apuntar(SU_HUECO)).rejects.toThrow(/row-level security/);
    await expect(apuntar(MI_HUECO)).resolves.toBeTruthy();
    // Con un atleta ajeno sigue rechazándose como antes.
    await expect(
      comoYo(() =>
        db.query(`insert into public.group_slot_overrides (athlete_id, slot_id, tipo) values ($1, $2, 'quitado')`, [SU_ATLETA, MI_HUECO]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("el REVERTIR vuelve a la política de antes", async () => {
    await db.exec(PROPUESTA);
    await db.exec(REVERTIR);
    await expect(apuntar(SU_HUECO)).resolves.toBeTruthy();
  });
});
