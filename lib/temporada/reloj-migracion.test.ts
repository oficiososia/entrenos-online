// @vitest-environment node
/**
 * La migración 20261220170000_reloj_envio_continuo.sql (NO aplicada, la cola
 * del reloj) y su revertir, DE VERDAD sobre PGlite, encima de la de la
 * periodización rediseñada (usa `horizonte_semanas`). La guarda del secreto
 * se sustituye por una de prueba (texto plano): aquí se prueba lo nuestro, no
 * `private.assert_webhook_secret`.
 *
 * Comprueba: cada entrenador solo ve y escribe lo preparado de SUS planes; el
 * cron solo ve con el secreto; solo de hoy al final del horizonte de su plan;
 * nada de atletas sin intervals.icu; lo preparado antes de un cambio de
 * lesiones no sale; mandado no vuelve a salir hasta que se prepara de nuevo;
 * cambiar o borrar una asignación invalida la cola de SU plan desde ese día
 * (B9), y lo que apunta el atleta no; y el revertir deja el esquema como estaba.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const sql = (n: string) => readFileSync(path.resolve(__dirname, `../../supabase/migrations/${n}`), "utf8");
const BASE = sql("20261220150000_periodizacion_rediseno.sql");
const MIGRACION = sql("20261220170000_reloj_envio_continuo.sql");
const REVERTIR = sql("REVERTIR_NO_APLICADA_reloj_envio_continuo.sql");

const ANA = "00000000-0000-0000-0000-0000000000a1";
const LUIS = "00000000-0000-0000-0000-0000000000b2";
const ATLETA = "10000000-0000-0000-0000-000000000001";
const ATLETA_DE_LUIS = "10000000-0000-0000-0000-000000000002";
const SIN_ICU = "10000000-0000-0000-0000-000000000003";
const PLAN = "30000000-0000-0000-0000-000000000001";
const PLAN_DE_LUIS = "30000000-0000-0000-0000-000000000002";
const PLAN_SIN_ICU = "30000000-0000-0000-0000-000000000003";
const MESO = "40000000-0000-0000-0000-000000000001";
const MESO_DE_LUIS = "40000000-0000-0000-0000-000000000002";
const MICRO = "50000000-0000-0000-0000-000000000001";
const MICRO_2 = "50000000-0000-0000-0000-000000000002";
const MICRO_DE_LUIS = "50000000-0000-0000-0000-000000000003";
const SESION = "60000000-0000-0000-0000-000000000001";
const SESION_DE_LUIS = "60000000-0000-0000-0000-000000000002";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create schema private;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table private.secretos_de_prueba (name text primary key, secreto text not null);
insert into private.secretos_de_prueba values ('reloj_cron', 'el-secreto');
create function private.assert_webhook_secret(p_name text, p_secret text) returns void
language plpgsql stable security definer as $$
begin
  if not exists (select 1 from private.secretos_de_prueba s where s.name = p_name and s.secreto = p_secret) then
    raise exception 'unauthorized' using errcode = '28000';
  end if;
end;
$$;
grant usage on schema public to anon, authenticated;
create table public.athletes (
  id uuid primary key,
  coach_id uuid not null references auth.users(id),
  intervals_icu_athlete_id text
);
create table public.athlete_groups (id uuid primary key, coach_id uuid not null references auth.users(id));
create table public.carreras (id uuid primary key);
create table public.periodizations (
  id uuid primary key,
  athlete_id uuid references public.athletes(id),
  group_id uuid references public.athlete_groups(id)
);
create table public.athlete_injuries (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id),
  updated_at timestamptz not null default now()
);
create table public.mesocycles (id uuid primary key, periodization_id uuid not null references public.periodizations(id) on delete cascade);
create table public.microcycles (id uuid primary key, mesocycle_id uuid not null references public.mesocycles(id) on delete cascade);
create table public.workout_assignments (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid not null references public.microcycles(id) on delete cascade,
  scheduled_date date not null,
  custom_description text,
  status text not null default 'planned',
  athlete_feedback text,
  athlete_rpe integer,
  completed_at timestamptz
);
create table public.group_plan_slots (id uuid primary key default gen_random_uuid(), periodization_id uuid not null references public.periodizations(id));
create table public.group_plan_applications (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id),
  version integer not null
);
create function public.fn_athlete_managed_by_coach(p_athlete_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p_athlete_id and a.coach_id = (select auth.uid()));
$$;
create function public.fn_periodization_managed_by_coach(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from periodizations p
      left join athletes a on a.id = p.athlete_id
      left join athlete_groups g on g.id = p.group_id
    where p.id = p_id and (a.coach_id = (select auth.uid()) or g.coach_id = (select auth.uid()))
  );
$$;
grant select, insert, update, delete on all tables in schema public to authenticated;
insert into auth.users values ('${ANA}'), ('${LUIS}');
insert into public.athletes values ('${ATLETA}', '${ANA}', 'i123'), ('${ATLETA_DE_LUIS}', '${LUIS}', 'i456'), ('${SIN_ICU}', '${ANA}', null);
insert into public.periodizations (id, athlete_id) values ('${PLAN}', '${ATLETA}'), ('${PLAN_DE_LUIS}', '${ATLETA_DE_LUIS}'), ('${PLAN_SIN_ICU}', '${SIN_ICU}');
insert into public.mesocycles values ('${MESO}', '${PLAN}'), ('${MESO_DE_LUIS}', '${PLAN_DE_LUIS}');
insert into public.microcycles values ('${MICRO}', '${MESO}'), ('${MICRO_2}', '${MESO}'), ('${MICRO_DE_LUIS}', '${MESO_DE_LUIS}');
insert into public.workout_assignments (id, microcycle_id, scheduled_date, custom_description) values
  ('${SESION}', '${MICRO}', '2026-12-23', 'rodaje'),
  ('${SESION_DE_LUIS}', '${MICRO_DE_LUIS}', '2026-12-23', 'series');
`;

let db: PGlite;

async function como(rol: "anon" | "authenticated" | "postgres", sub: string | null = null): Promise<void> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false);${rol === "postgres" ? "" : ` set role ${rol};`}`);
}

async function falla(q: string): Promise<string> {
  try {
    await db.exec(q);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  throw new Error(`debía fallar: ${q}`);
}

const preparar = (plan: string, id: string, fecha: string, cuando = "now()") =>
  `insert into reloj_preparados (periodization_id, external_id, fecha, evento, preparado_en)
   values ('${plan}', '${id}', '${fecha}', '{"name":"x"}'::jsonb, ${cuando})`;

async function porEnviar(hoy = "2026-12-21", secreto = "el-secreto"): Promise<string[]> {
  const r = await db.query<{ external_id: string }>(
    `select external_id from reloj_cron_por_enviar('${secreto}', '${hoy}'::date, 100)`,
  );
  return r.rows.map((x) => x.external_id);
}

beforeEach(async () => {
  db = await pgliteCon([ESQUEMA, BASE, MIGRACION]);
}, 30_000);

describe("migración 20261220170000_reloj_envio_continuo", () => {
  it("cada entrenador prepara y ve solo lo de SUS planes; anon nada", async () => {
    await como("authenticated", ANA);
    await db.exec(preparar(PLAN, "eo-1", "2026-12-22"));
    expect(await falla(preparar(PLAN_DE_LUIS, "eo-2", "2026-12-22"))).toMatch(/row-level security/i);
    await como("authenticated", LUIS);
    expect((await db.query(`select * from reloj_preparados`)).rows).toHaveLength(0);
    await como("anon");
    expect(await falla(`select * from reloj_preparados`)).toMatch(/permission denied/i);
  });

  it("el cron: con el secreto, de hoy al final del horizonte, solo con intervals.icu", async () => {
    await db.exec(`
      ${preparar(PLAN, "ayer", "2026-12-20")};
      ${preparar(PLAN, "hoy", "2026-12-21")};
      ${preparar(PLAN, "domingo-2", "2027-01-03")};
      ${preparar(PLAN, "semana-3", "2027-01-04")};
      ${preparar(PLAN_SIN_ICU, "sin-icu", "2026-12-22")};
    `);
    await como("anon");
    expect(await falla(`select * from reloj_cron_por_enviar('otro', '2026-12-21'::date, 100)`)).toMatch(/unauthorized/);
    expect(await porEnviar()).toEqual(["hoy", "domingo-2"]);
    // Con 3 semanas por delante entra la tercera.
    await como("postgres");
    await db.exec(`update periodizations set horizonte_semanas = 3 where id = '${PLAN}'`);
    await como("anon");
    expect(await porEnviar()).toEqual(["hoy", "domingo-2", "semana-3"]);
  });

  it("el límite acota la pasada", async () => {
    await db.exec(`${preparar(PLAN, "a", "2026-12-21")}; ${preparar(PLAN, "b", "2026-12-22")};`);
    const r = await db.query(`select * from reloj_cron_por_enviar('el-secreto', '2026-12-21'::date, 1)`);
    expect(r.rows).toHaveLength(1);
  });

  it("lo preparado antes de un cambio de lesiones no sale", async () => {
    await db.exec(`
      ${preparar(PLAN, "a", "2026-12-22", "now() - interval '1 hour'")};
      insert into athlete_injuries (athlete_id, updated_at) values ('${ATLETA}', now());
    `);
    expect(await porEnviar()).toEqual([]);
  });

  it("mandado no vuelve a salir hasta que se prepara de nuevo; lo re-preparado entre medias sigue pendiente", async () => {
    await db.exec(preparar(PLAN, "a", "2026-12-22", "now() - interval '1 hour'"));
    await como("anon");
    const n = await db.query<{ n: number }>(
      `select reloj_cron_enviados('el-secreto', '${PLAN}', array['a'], now() - interval '30 minutes') as n`,
    );
    expect(n.rows[0]!.n).toBe(1);
    expect(await porEnviar()).toEqual([]);
    await como("postgres");
    await db.exec(`update reloj_preparados set preparado_en = now() + interval '1 second'`);
    await como("anon");
    expect(await porEnviar()).toEqual(["a"]);
    const m = await db.query<{ n: number }>(
      `select reloj_cron_enviados('el-secreto', '${PLAN}', array['a'], now() - interval '30 minutes') as n`,
    );
    expect(m.rows[0]!.n).toBe(0);
  });

  describe("B9: cambiar el plan invalida la cola", () => {
    /** Lo preparado de los dos planes de Ana y Luis, en tres días. */
    async function cola(): Promise<string[]> {
      const r = await db.query<{ k: string }>(
        `select periodization_id::text || ':' || external_id as k from reloj_preparados order by fecha, external_id`,
      );
      return r.rows.map((x) => x.k.replace(PLAN_DE_LUIS, "luis").replace(PLAN, "ana"));
    }
    async function llenar(): Promise<void> {
      await db.exec(`
        ${preparar(PLAN, "antes", "2026-12-22")};
        ${preparar(PLAN, `eo-${SESION}`, "2026-12-23")};
        ${preparar(PLAN, "despues", "2026-12-28")};
        ${preparar(PLAN_DE_LUIS, `eo-${SESION_DE_LUIS}`, "2026-12-23")};
        ${preparar(PLAN_DE_LUIS, "luis-despues", "2026-12-28")};
      `);
    }

    it("cambiar una asignación quita lo de SU plan desde ese día; lo de antes y lo de otros planes no se toca", async () => {
      await llenar();
      await como("authenticated", ANA);
      await db.exec(`update workout_assignments set custom_description = 'otro rodaje' where id = '${SESION}'`);
      await como("postgres");
      expect(await cola()).toEqual(["ana:antes", `luis:eo-${SESION_DE_LUIS}`, "luis:luis-despues"]);
    });

    it("moverla a un día anterior invalida desde el nuevo día", async () => {
      await llenar();
      await db.exec(`update workout_assignments set scheduled_date = '2026-12-22' where id = '${SESION}'`);
      expect(await cola()).toEqual([`luis:eo-${SESION_DE_LUIS}`, "luis:luis-despues"]);
    });

    it("una asignación nueva invalida desde su día", async () => {
      await llenar();
      await db.exec(`insert into workout_assignments (microcycle_id, scheduled_date, custom_description) values ('${MICRO_2}', '2026-12-28', 'nueva')`);
      expect(await cola()).toEqual(["ana:antes", `ana:eo-${SESION}`, `luis:eo-${SESION_DE_LUIS}`, "luis:luis-despues"]);
    });

    it("borrarla (también en cascada, sin microciclo ya) la saca de la cola y no sale en el cron", async () => {
      await llenar();
      await db.exec(`delete from microcycles where id = '${MICRO}'`);
      expect(await cola()).toEqual(["ana:antes", `luis:eo-${SESION_DE_LUIS}`, "luis:luis-despues"]);
      await como("anon");
      expect(await porEnviar()).not.toContain(`eo-${SESION}`);
    });

    it("lo que apunta el atleta (hecho, RPE, comentario, estado) no invalida", async () => {
      await llenar();
      await db.exec(
        `update workout_assignments set status = 'completed', athlete_feedback = 'bien', athlete_rpe = 6, completed_at = now() where id = '${SESION}'`,
      );
      expect(await cola()).toHaveLength(5);
    });

    it("invalida aunque quien cambia no pueda escribir en la cola (security definer)", async () => {
      await llenar();
      await db.exec(`grant select, update on workout_assignments to anon`);
      await como("anon");
      await db.exec(`update workout_assignments set custom_description = 'x' where id = '${SESION_DE_LUIS}'`);
      await como("postgres");
      expect(await cola()).toEqual(["ana:antes", `ana:eo-${SESION}`, "ana:despues"]);
    });
  });

  it("el revertir deja el esquema como estaba", async () => {
    const esquema = async (d: PGlite) =>
      (
        await d.query<{ x: string }>(`
          select 'tabla ' || table_name as x from information_schema.tables where table_schema = 'public'
          union all select 'funcion ' || p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
          union all select 'trigger ' || tgrelid::regclass::text || ' ' || tgname from pg_trigger where not tgisinternal
          union all select 'indice ' || indexname from pg_indexes where schemaname = 'public'
          union all select 'politica ' || tablename || ' ' || policyname from pg_policies where schemaname = 'public'
          order by 1`)
      ).rows.map((r) => r.x);
    const sin = await pgliteCon([ESQUEMA, BASE]);
    const antes = await esquema(sin);
    expect(antes.some((x) => x.includes("reloj"))).toBe(false);
    await db.exec(REVERTIR);
    expect(await esquema(db)).toEqual(antes);
  });

  it("el revertir la quita limpia y se puede volver a aplicar", async () => {
    await db.exec(REVERTIR);
    const t = await db.query<{ n: number }>(
      `select count(*)::int as n from information_schema.tables where table_schema = 'public' and table_name = 'reloj_preparados'`,
    );
    expect(t.rows[0]!.n).toBe(0);
    const f = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_proc where proname in ('reloj_cron_por_enviar', 'reloj_cron_enviados')`,
    );
    expect(f.rows[0]!.n).toBe(0);
    await db.exec(MIGRACION);
  });
});
