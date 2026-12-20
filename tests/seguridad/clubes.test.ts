// @vitest-environment node
/**
 * CLUBES · fase 1 y super admin (20-dic-2026). Batería de la migración 20261220100000_clubes.sql.
 * Todo en PGlite, en proceso: no toca producción.
 *
 *   npx vitest run --config tests/seguridad/vitest.config.ts tests/seguridad/clubes.test.ts
 *
 * El «antes» son las políticas y funciones REALES de hoy: se cargan de la propia
 * REVERTIR_NO_APLICADA_clubes.sql (que las copia de sus migraciones). Las tablas son stubs con
 * solo las columnas que esas políticas usan. Luego se aplica la propuesta, se comprueba, se
 * revierte y se vuelve a aplicar.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const DIR = path.resolve(__dirname, "../../supabase/migrations");
const PROPUESTA = readFileSync(path.join(DIR, "20261220100000_clubes.sql"), "utf8");
const REVERTIR = readFileSync(path.join(DIR, "REVERTIR_NO_APLICADA_clubes.sql"), "utf8");
/** Funciones y políticas de antes: el cuerpo de la REVERTIR hasta que empieza a quitar clubes. */
const ANTES = REVERTIR.slice(
  REVERTIR.indexOf("begin;") + "begin;".length,
  REVERTIR.indexOf("drop trigger if exists athletes_club_id_derivado"),
);

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const DUENO = "9388b85d-83e4-49c9-8627-af64c789cb37"; // la cuenta del dueño: responsable y primer super admin
const RESP = u(11); // entrenador de Tritones al que se hace responsable
const ENTR = u(12); // entrenador del club Tritones
const OTRO = u(13); // entrenador que se pasa a otro club
const NUEVO = u(14); // entrenador sin atletas
const SUPER = u(15); // super admin (perfil sin rol de entrenador)
const ATL_R_U = u(21);
const ATL_E_U = u(22);
const ATL_O_U = u(23);
const SUELTO = u(24); // atleta sin entrenador: su fila apunta a sí mismo
const ATL_R = u(121);
const ATL_E = u(122);
const ATL_O = u(123);
const ATL_S = u(124);
const G_R = u(201);
const G_E = u(202);
const G_O = u(203);
const P = (n: number) => u(300 + n); // periodizaciones por atleta (1=R, 2=E, 3=O)
let TRITONES = ""; // lo crea la migración
const OTRO_CLUB = u(901);
const SERVICE = "service";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema private; create schema storage;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table public.profiles (id uuid primary key, role text not null, display_name text);
create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid, nombre text);
create table public.athlete_groups (id uuid primary key default gen_random_uuid(), coach_id uuid not null default auth.uid(), name text);
create table public.athlete_group_members (athlete_id uuid primary key, group_id uuid not null);
create table public.periodizations (id uuid primary key default gen_random_uuid(), athlete_id uuid, group_id uuid);
create table public.mesocycles (id uuid primary key default gen_random_uuid(), periodization_id uuid not null);
create table public.microcycles (id uuid primary key default gen_random_uuid(), mesocycle_id uuid not null);
create table public.workout_assignments (id uuid primary key default gen_random_uuid(), microcycle_id uuid not null);
create table public.athlete_discipline_levels (athlete_id uuid, nivel int);
create table public.athlete_family_progress (athlete_id uuid);
create table public.athlete_goal_events (athlete_id uuid, group_id uuid);
create table public.athlete_physiology (athlete_id uuid);
create table public.athlete_physiology_history (athlete_id uuid);
create table public.athlete_thresholds (athlete_id uuid, ftp int);
create table public.athlete_zone_overrides (athlete_id uuid);
create table public.coach_dial_overrides (plan_id uuid);
create table public.intervals_activities (id uuid primary key default gen_random_uuid(), athlete_id uuid, matched_assignment_id uuid);
create table public.intervals_activity_details (activity_id uuid);
create table public.lotes_automaticos (periodization_id uuid);
create table public.period_objectives (plan_id uuid);
create table public.plan_warnings (periodization_id uuid);
create table public.sugerencias_decisiones (periodization_id uuid);
create table public.coach_athlete_messages (athlete_id uuid, sender_role text, sender_user_id uuid, body text);
create table public.consentimientos (athlete_id uuid, tipo text, otorgado boolean, bloqueada_en timestamptz, version text, en timestamptz);
create table public.chat_carrera_mensajes (athlete_id uuid, created_at timestamptz default now(), texto text);
create table public.grupo_chat_mensajes (group_id uuid, solo_para_athlete_id uuid, texto text);
create table storage.objects (bucket_id text, name text, owner_id text);

create function public.fn_mis_atletas_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[]) from athletes a where a.user_id = (select auth.uid());
$$;
create function public.fn_mis_grupos_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(m.group_id), '{}'::uuid[]) from athlete_group_members m join athletes a on a.id = m.athlete_id where a.user_id = (select auth.uid());
$$;
create function public.fn_athlete_is_self(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p and a.user_id = (select auth.uid()));
$$;
create function public.fn_chat_path_athlete(p_name text) returns uuid language sql immutable as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f-]{36}$' then split_part(p_name, '/', 1)::uuid end;
$$;
-- Las centrales: se crean vacías y ANTES pone su texto real.
create function public.fn_athlete_managed_by_coach(p_athlete_id uuid) returns boolean language sql as $$ select false $$;
create function public.fn_mis_atletas_gestionados_ids() returns uuid[] language sql as $$ select '{}'::uuid[] $$;
create function public.fn_mis_grupos_gestionados_ids() returns uuid[] language sql as $$ select '{}'::uuid[] $$;
create function public.fn_grupo_del_entrenador(p_group_id uuid) returns boolean language sql as $$ select false $$;
create function public.fn_periodization_managed_by_coach(p_periodization_id uuid) returns boolean language sql as $$ select false $$;
create function public.fn_mesocycle_managed_by_coach(p_meso_id uuid) returns boolean language sql as $$ select false $$;
create function public.fn_microcycle_managed_by_coach(p_mc_id uuid) returns boolean language sql as $$ select false $$;
create function public.fn_assignment_managed_by_coach(p_assignment_id uuid) returns boolean language sql as $$ select false $$;
revoke all on function public.fn_athlete_managed_by_coach(uuid) from public;
grant execute on function public.fn_athlete_managed_by_coach(uuid) to anon, authenticated, service_role;
revoke all on function public.fn_mis_atletas_gestionados_ids() from public, anon;
grant execute on function public.fn_mis_atletas_gestionados_ids() to authenticated, service_role;

grant usage on schema public, storage to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant select, insert, update, delete on storage.objects to authenticated, service_role;

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename <> 'consentimientos' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
alter table storage.objects enable row level security;

-- Políticas que la migración NO toca (las que pasan por las centrales), como en producción.
create policy "athletes_owner" on public.athletes for all using (coach_id = auth.uid()) with check (coach_id = auth.uid());
create policy "athletes_self_read" on public.athletes for select using (user_id = auth.uid());
create policy athlete_groups_owner on public.athlete_groups for all to authenticated
  using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));
create policy periodizations_owner on public.periodizations for all
  using (public.fn_athlete_managed_by_coach(athlete_id)) with check (public.fn_athlete_managed_by_coach(athlete_id));
create policy periodizations_group_owner on public.periodizations for all
  using (group_id is not null and public.fn_grupo_del_entrenador(group_id))
  with check (group_id is not null and public.fn_grupo_del_entrenador(group_id));
create policy mesocycles_owner on public.mesocycles for all
  using (public.fn_periodization_managed_by_coach(periodization_id)) with check (public.fn_periodization_managed_by_coach(periodization_id));
create policy microcycles_owner on public.microcycles for all
  using (public.fn_mesocycle_managed_by_coach(mesocycle_id)) with check (public.fn_mesocycle_managed_by_coach(mesocycle_id));
create policy wa_owner on public.workout_assignments for all
  using (public.fn_microcycle_managed_by_coach(microcycle_id)) with check (public.fn_microcycle_managed_by_coach(microcycle_id));
create policy cam_athlete_read on public.coach_athlete_messages for select to authenticated
  using (public.fn_athlete_is_self(athlete_id));
`;

const DATOS = `
insert into public.profiles values
  ('${DUENO}', 'coach', 'Dueño'), ('${RESP}', 'coach', 'Responsable'), ('${ENTR}', 'coach', 'Entrenadora'), ('${OTRO}', 'coach', 'Otro club'),
  ('${NUEVO}', 'prueba', 'Nuevo'), ('${ATL_R_U}', 'athlete', null), ('${ATL_E_U}', 'athlete', null),
  ('${ATL_O_U}', 'athlete', null), ('${SUELTO}', 'athlete', null);
insert into public.athletes (id, coach_id, user_id, nombre) values
  ('${ATL_R}', '${RESP}', '${ATL_R_U}', 'de R'), ('${ATL_E}', '${ENTR}', '${ATL_E_U}', 'de E'),
  ('${ATL_O}', '${OTRO}', '${ATL_O_U}', 'de O'), ('${ATL_S}', '${SUELTO}', '${SUELTO}', 'suelto');
insert into public.athlete_groups (id, coach_id, name) values
  ('${G_R}', '${RESP}', 'G R'), ('${G_E}', '${ENTR}', 'G E'), ('${G_O}', '${OTRO}', 'G O');
insert into public.athlete_group_members values ('${ATL_R}', '${G_R}'), ('${ATL_E}', '${G_E}'), ('${ATL_O}', '${G_O}');
insert into public.periodizations (id, athlete_id) values ('${P(1)}', '${ATL_R}'), ('${P(2)}', '${ATL_E}'), ('${P(3)}', '${ATL_O}');
insert into public.mesocycles (id, periodization_id) values ('${P(11)}', '${P(1)}'), ('${P(12)}', '${P(2)}'), ('${P(13)}', '${P(3)}');
insert into public.microcycles (id, mesocycle_id) values ('${P(21)}', '${P(11)}'), ('${P(22)}', '${P(12)}'), ('${P(23)}', '${P(13)}');
insert into public.workout_assignments (id, microcycle_id) values ('${P(31)}', '${P(21)}'), ('${P(32)}', '${P(22)}'), ('${P(33)}', '${P(23)}');
insert into public.athlete_thresholds values ('${ATL_R}', 250), ('${ATL_E}', 200), ('${ATL_O}', 300);
insert into public.plan_warnings values ('${P(1)}'), ('${P(2)}'), ('${P(3)}');
insert into public.coach_athlete_messages values
  ('${ATL_R}', 'coach', '${RESP}', 'hola R'), ('${ATL_E}', 'coach', '${ENTR}', 'hola E'), ('${ATL_E}', 'athlete', '${ATL_E_U}', 'privado de E');
insert into public.consentimientos values ('${ATL_E}', 'terminos', true, null, 'terminos-2026-12-01.1', now() - interval '1 day');
insert into public.chat_carrera_mensajes (athlete_id, texto) values ('${ATL_E}', 'carrera de E');
insert into public.grupo_chat_mensajes (group_id, texto) values ('${G_E}', 'grupo de E'), ('${G_R}', 'grupo de R');
insert into storage.objects values ('chat-adjuntos', '${ATL_E}/foto.jpg', '${ATL_E_U}');
`;

/* ───────────────────────── arnés ───────────────────────── */

let db: PGlite;
type Quien = string | null;

async function poner(p: Quien) {
  const sub = p && p !== SERVICE ? p : "";
  const rol = p === SERVICE ? "service_role" : p ? "authenticated" : "anon";
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub}', false); set role ${rol};`);
}
async function admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  return (await db.query<T>(sql, params)).rows;
}
async function q<T = Record<string, unknown>>(p: Quien, sql: string, params: unknown[] = []): Promise<T[]> {
  await poner(p);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec(`reset role;`);
  }
}
async function falla(p: Quien, sql: string): Promise<string | null> {
  try {
    await q(p, sql);
    return null;
  } catch (e) {
    return (e as { code?: string }).code ?? "?";
  }
}
async function ids(p: Quien, sql: string): Promise<string[]> {
  return (await q<{ id: string }>(p, sql)).map((r) => r.id).sort();
}
const atletas = (p: Quien) => ids(p, `select id from public.athletes`);
const umbrales = (p: Quien) => ids(p, `select athlete_id as id from public.athlete_thresholds`);

/** RESP pasa a responsable de Tritones (además del dueño) y OTRO se va a un club suyo. */
async function repartir() {
  await admin(`update public.club_miembros set rol = 'responsable' where user_id = '${RESP}'`);
  await admin(`insert into public.clubs (id, slug, nombre) values ('${OTRO_CLUB}', 'otro-club', 'Otro club')`);
  await admin(`update public.club_miembros set club_id = '${OTRO_CLUB}', rol = 'responsable' where user_id = '${OTRO}'`);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(ANTES);
  await db.exec(DATOS);
});
afterAll(async () => {
  await db.close();
});

/* ───────────────────────── tests ───────────────────────── */

describe("antes de la migración (las reglas de hoy)", () => {
  it("cada entrenador ve solo los suyos", async () => {
    expect(await atletas(RESP)).toEqual([ATL_R]);
    expect(await atletas(ENTR)).toEqual([ATL_E]);
    expect(await umbrales(RESP)).toEqual([ATL_R]);
  });
});

describe("relleno: un solo club, Tritones Rioja", () => {
  beforeAll(async () => {
    await db.exec(PROPUESTA);
    TRITONES = (await admin<{ id: string }>(`select id from public.clubs where slug = 'tritones-rioja'`))[0]!.id;
  });

  it("hay un club, Tritones Rioja con su marca, y todos los entrenadores están en él", async () => {
    const clubes = await admin(`select slug, nombre, marca from public.clubs`);
    expect(clubes).toEqual([{ slug: "tritones-rioja", nombre: "Tritones Rioja", marca: "tritones-rioja" }]);
    const filas = await admin<{ user_id: string; rol: string }>(
      `select user_id, rol from public.club_miembros where club_id = '${TRITONES}' order by user_id`,
    );
    expect(filas).toEqual([
      { user_id: RESP, rol: "entrenador" },
      { user_id: ENTR, rol: "entrenador" },
      { user_id: OTRO, rol: "entrenador" },
      { user_id: NUEVO, rol: "entrenador" },
      { user_id: DUENO, rol: "responsable" },
    ]);
  });

  it("la cuenta del dueño es el primer super admin", async () => {
    expect(await admin(`select user_id from public.super_admins`)).toEqual([{ user_id: DUENO }]);
    expect(await q(DUENO, `select public.fn_es_super_admin() as si`)).toEqual([{ si: true }]);
  });

  it("atletas y grupos quedan en el club de su entrenador; el atleta suelto, en ninguno", async () => {
    const malos = await admin(
      `select a.id from public.athletes a left join public.club_miembros m on m.user_id = a.coach_id
        where a.club_id is distinct from m.club_id`,
    );
    expect(malos).toEqual([]);
    const suelto = await admin<{ club_id: string | null }>(`select club_id from public.athletes where id = '${ATL_S}'`);
    expect(suelto[0]!.club_id).toBeNull();
    const grupos = await admin(
      `select g.id from public.athlete_groups g join public.club_miembros m on m.user_id = g.coach_id
        where g.club_id is distinct from m.club_id`,
    );
    expect(grupos).toEqual([]);
  });

  it("los entrenadores (no responsables) siguen viendo solo lo suyo", async () => {
    expect(await atletas(RESP)).toEqual([ATL_R]);
    expect(await atletas(ENTR)).toEqual([ATL_E]);
    expect(await umbrales(OTRO)).toEqual([ATL_O]);
  });
});

describe("un club con responsable y entrenadores, y otro club aparte", () => {
  beforeAll(async () => {
    await repartir();
  });

  it("al mover a un entrenador de club, sus atletas y grupos se mueven con él", async () => {
    const a = await admin<{ club_id: string }>(`select club_id from public.athletes where id = '${ATL_O}'`);
    expect(a[0]!.club_id).toBe(OTRO_CLUB);
    const g = await admin<{ club_id: string }>(`select club_id from public.athlete_groups where id = '${G_O}'`);
    expect(g[0]!.club_id).toBe(OTRO_CLUB);
    const e = await admin<{ club_id: string }>(`select club_id from public.athlete_groups where id = '${G_E}'`);
    expect(e[0]!.club_id).toBe(TRITONES);
  });

  it("el entrenador ve los suyos y NO los de su compañero de club", async () => {
    expect(await atletas(ENTR)).toEqual([ATL_E]);
    expect(await umbrales(ENTR)).toEqual([ATL_E]);
    expect(await ids(ENTR, `select id from public.periodizations`)).toEqual([P(2)]);
    expect(await ids(ENTR, `select id from public.athlete_groups`)).toEqual([G_E]);
  });

  it("el responsable ve los de todo su club, y no los de otro club", async () => {
    expect(await atletas(RESP)).toEqual([ATL_R, ATL_E]);
    expect(await umbrales(RESP)).toEqual([ATL_R, ATL_E]);
    expect(await ids(RESP, `select id from public.periodizations`)).toEqual([P(1), P(2)]);
    expect(await ids(RESP, `select id from public.mesocycles`)).toEqual([P(11), P(12)]);
    expect(await ids(RESP, `select id from public.microcycles`)).toEqual([P(21), P(22)]);
    expect(await ids(RESP, `select id from public.workout_assignments`)).toEqual([P(31), P(32)]);
    expect(await ids(RESP, `select periodization_id as id from public.plan_warnings`)).toEqual([P(1), P(2)]);
    expect(await ids(RESP, `select id from public.athlete_groups`)).toEqual([G_R, G_E]);
    expect(await ids(RESP, `select athlete_id as id from public.athlete_group_members`)).toEqual([ATL_R, ATL_E]);
  });

  it("el responsable también escribe en los atletas de su club", async () => {
    await q(RESP, `update public.athlete_thresholds set ftp = 205 where athlete_id = '${ATL_E}'`);
    const f = await admin<{ ftp: number }>(`select ftp from public.athlete_thresholds where athlete_id = '${ATL_E}'`);
    expect(f[0]!.ftp).toBe(205);
    await q(RESP, `insert into public.mesocycles (periodization_id) values ('${P(2)}')`);
  });

  it("el responsable no escribe en otro club", async () => {
    await q(RESP, `update public.athlete_thresholds set ftp = 1 where athlete_id = '${ATL_O}'`);
    const f = await admin<{ ftp: number }>(`select ftp from public.athlete_thresholds where athlete_id = '${ATL_O}'`);
    expect(f[0]!.ftp).toBe(300);
    expect(await falla(RESP, `insert into public.mesocycles (periodization_id) values ('${P(3)}')`)).toBe("42501");
  });

  it("el otro club no ve nada de Tritones", async () => {
    expect(await atletas(OTRO)).toEqual([ATL_O]);
    expect(await ids(OTRO, `select id from public.clubs`)).not.toContain(TRITONES);
  });

  it("los chats se quedan del entrenador del atleta: el responsable no los lee", async () => {
    expect(await q(RESP, `select * from public.coach_athlete_messages where athlete_id = '${ATL_E}'`)).toEqual([]);
    expect(await q(RESP, `select * from public.chat_carrera_mensajes`)).toEqual([]);
    expect((await q<{ texto: string }>(RESP, `select texto from public.grupo_chat_mensajes`)).map((r) => r.texto)).toEqual([
      "grupo de R",
    ]);
    expect(await q(RESP, `select * from storage.objects`)).toEqual([]);
    expect(
      await falla(RESP, `insert into public.coach_athlete_messages values ('${ATL_E}', 'coach', '${RESP}', 'intruso')`),
    ).toBe("42501");
  });

  it("el entrenador sí sigue leyendo sus chats", async () => {
    expect((await q(ENTR, `select * from public.coach_athlete_messages`)).length).toBe(2);
    expect((await q(ENTR, `select * from public.chat_carrera_mensajes`)).length).toBe(1);
    expect((await q(ENTR, `select * from public.grupo_chat_mensajes`)).length).toBe(1);
    expect((await q(ENTR, `select * from storage.objects`)).length).toBe(1);
  });

  it("el atleta sigue viendo solo lo suyo y ningún club", async () => {
    expect(await atletas(ATL_E_U)).toEqual([ATL_E]);
    expect((await q(ATL_E_U, `select * from public.coach_athlete_messages`)).length).toBe(2);
    expect(await q(ATL_E_U, `select * from public.clubs`)).toEqual([]);
    expect(await q(ATL_E_U, `select * from public.club_miembros`)).toEqual([]);
  });

  it("los miembros ven su club y quién está; nadie escribe en clubes desde la app", async () => {
    expect(await ids(ENTR, `select id from public.clubs`)).toEqual([TRITONES]);
    expect(await ids(ENTR, `select user_id as id from public.club_miembros`)).toEqual([RESP, ENTR, NUEVO, DUENO].sort());
    expect(await falla(RESP, `insert into public.club_miembros values ('${TRITONES}', '${OTRO}', 'entrenador')`)).toBe(
      "42501",
    );
    expect(await falla(ENTR, `update public.club_miembros set rol = 'responsable' where user_id = '${ENTR}'`)).toBe(
      "42501",
    );
    expect(await falla(RESP, `update public.clubs set marca = 'nexo'`)).toBe("42501");
    expect(await falla(null, `select * from public.clubs`)).toBe("42501");
  });
});

describe("club_id lo pone la base, no el cliente", () => {
  it("un atleta nuevo cae en el club de su entrenador aunque mande otro", async () => {
    const otroClub = (await admin<{ club_id: string }>(`select club_id from public.club_miembros where user_id = '${OTRO}'`))[0]!
      .club_id;
    await q(ENTR, `insert into public.athletes (id, coach_id, nombre, club_id) values ('${u(130)}', '${ENTR}', 'nuevo', '${otroClub}')`);
    const f = await admin<{ club_id: string }>(`select club_id from public.athletes where id = '${u(130)}'`);
    expect(f[0]!.club_id).toBe(TRITONES);
  });

  it("no se puede cambiar club_id a mano a otro club", async () => {
    const otroClub = (await admin<{ club_id: string }>(`select club_id from public.club_miembros where user_id = '${OTRO}'`))[0]!
      .club_id;
    expect(await falla(ENTR, `update public.athletes set club_id = '${otroClub}' where id = '${ATL_E}'`)).toBe("42501");
  });

  it("un entrenador sin club entra en el club que ya existe (no uno suelto) al dar de alta su primer atleta", async () => {
    await admin(`delete from public.club_miembros where user_id = '${NUEVO}'`);
    const antes = await admin<{ n: number }>(`select count(*)::int as n from public.clubs`);
    await q(NUEVO, `insert into public.athletes (id, coach_id, nombre) values ('${u(140)}', '${NUEVO}', 'primero')`);
    const m = await admin<{ rol: string; club_id: string }>(`select rol, club_id from public.club_miembros where user_id = '${NUEVO}'`);
    expect(m[0]).toEqual({ rol: "entrenador", club_id: TRITONES });
    const a = await admin<{ club_id: string }>(`select club_id from public.athletes where id = '${u(140)}'`);
    expect(a[0]!.club_id).toBe(TRITONES);
    const despues = await admin<{ n: number }>(`select count(*)::int as n from public.clubs`);
    expect(despues[0]!.n).toBe(antes[0]!.n);
  });
});

describe("reasignar atletas", () => {
  it("el entrenador no puede pasar su atleta a otro", async () => {
    expect(await falla(ENTR, `update public.athletes set coach_id = '${RESP}' where id = '${u(130)}'`)).toBe("42501");
  });

  it("el responsable no puede pasar un atleta a un entrenador de otro club", async () => {
    expect(await falla(RESP, `update public.athletes set coach_id = '${OTRO}' where id = '${u(130)}'`)).toBe("42501");
  });

  it("el responsable sí reasigna dentro del club", async () => {
    await q(RESP, `update public.athletes set coach_id = '${RESP}' where id = '${u(130)}'`);
    const f = await admin<{ coach_id: string; club_id: string }>(`select coach_id, club_id from public.athletes where id = '${u(130)}'`);
    expect(f[0]).toEqual({ coach_id: RESP, club_id: TRITONES });
  });
});

describe("salir del club", () => {
  it("si un entrenador sale del club, el responsable deja de ver sus atletas", async () => {
    await admin(`delete from public.club_miembros where user_id = '${ENTR}'`);
    expect(await atletas(RESP)).toEqual([ATL_R, u(130), u(140)].sort());
    expect(await atletas(ENTR)).toEqual([ATL_E]);
    const f = await admin<{ club_id: string | null }>(`select club_id from public.athletes where id = '${ATL_E}'`);
    expect(f[0]!.club_id).toBeNull();
  });
});

describe("super admin", () => {
  beforeAll(async () => {
    await admin(`insert into public.profiles values ('${SUPER}', 'super', 'Super admin')`);
  });

  it("nadie se hace super admin desde la app; solo el servidor lo nombra", async () => {
    expect(await falla(SUPER, `insert into public.super_admins (user_id) values ('${SUPER}')`)).toBe("42501");
    expect(await falla(ENTR, `insert into public.super_admins (user_id) values ('${ENTR}')`)).toBe("42501");
    expect(await falla(ATL_E_U, `select public.fn_establecer_super_admin('${ATL_E_U}', true)`)).toBe("42501");
    expect(await falla(RESP, `update public.super_admins set user_id = '${RESP}'`)).toBe("42501");
    await q(SERVICE, `select public.fn_establecer_super_admin('${SUPER}', true, 'dueño')`);
    expect(await q(SUPER, `select public.fn_es_super_admin() as si`)).toEqual([{ si: true }]);
    expect(await q(ENTR, `select public.fn_es_super_admin() as si`)).toEqual([{ si: false }]);
  });

  it("el super admin ve todos los atletas y clubes, y los entrenadores siguen igual", async () => {
    const todos = await admin<{ id: string }>(`select id from public.athletes order by id`);
    expect(await atletas(SUPER)).toEqual(todos.map((r) => r.id).sort());
    const clubes = await admin<{ id: string }>(`select id from public.clubs`);
    expect((await ids(SUPER, `select id from public.clubs`)).length).toBe(clubes.length);
    expect(await atletas(ENTR)).toEqual([ATL_E]);
    expect(await q(SUPER, `select public.fn_athlete_managed_by_coach('${ATL_O}') as si`)).toEqual([{ si: true }]);
  });

  it("el super admin escribe en cualquier club", async () => {
    await q(SUPER, `update public.athlete_thresholds set ftp = 310 where athlete_id = '${ATL_O}'`);
    const f = await admin<{ ftp: number }>(`select ftp from public.athlete_thresholds where athlete_id = '${ATL_O}'`);
    expect(f[0]!.ftp).toBe(310);
  });

  it("el super admin lee los chats de todos", async () => {
    expect((await q(SUPER, `select * from public.coach_athlete_messages`)).length).toBe(3);
    expect((await q(SUPER, `select * from public.chat_carrera_mensajes`)).length).toBe(1);
    expect((await q(SUPER, `select * from public.grupo_chat_mensajes`)).length).toBe(2);
    expect((await q(SUPER, `select * from storage.objects`)).length).toBe(1);
  });

  it("crea clubes y nombra responsables; un entrenador no puede", async () => {
    expect(await falla(ENTR, `select public.fn_club_crear('club-falso', 'Falso')`)).toBe("42501");
    expect(await falla(RESP, `select public.fn_club_poner_miembro('${TRITONES}', '${OTRO}', 'entrenador')`)).toBe("42501");
    const r = await q<{ id: string }>(SUPER, `select public.fn_club_crear('club-nuevo', 'Club nuevo') as id`);
    await q(SUPER, `select public.fn_club_poner_miembro('${r[0]!.id}', '${OTRO}', 'responsable')`);
    const a = await admin<{ club_id: string }>(`select club_id from public.athletes where id = '${ATL_O}'`);
    expect(a[0]!.club_id).toBe(r[0]!.id);
    expect(await atletas(OTRO)).toEqual([ATL_O]);
  });

  it("edita el nombre, el slug y la marca de un club; nadie más puede", async () => {
    expect(await falla(RESP, `select public.fn_club_editar('${TRITONES}', null, 'Mío')`)).toBe("42501");
    expect(await falla(RESP, `update public.clubs set nombre = 'Mío'`)).toBe("42501");
    await q(SUPER, `select public.fn_club_editar('${TRITONES}', 'nexo-club', 'Nexo Club', 'nexo')`);
    expect(await admin(`select slug, nombre, marca from public.clubs where id = '${TRITONES}'`)).toEqual([
      { slug: "nexo-club", nombre: "Nexo Club", marca: "nexo" },
    ]);
    await q(SUPER, `select public.fn_club_editar('${TRITONES}', 'tritones-rioja', 'Tritones Rioja', 'tritones-rioja')`);
    expect(await falla(SUPER, `select public.fn_club_editar('${TRITONES}', 'Mal Slug')`)).toBe("23514");
  });

  it("no se puede quitar al último super admin", async () => {
    await q(SERVICE, `select public.fn_establecer_super_admin('${SUPER}', false)`);
    expect(await falla(SERVICE, `select public.fn_establecer_super_admin('${DUENO}', false)`)).toBe("23514");
    expect(await q(DUENO, `select public.fn_es_super_admin() as si`)).toEqual([{ si: true }]);
    await q(SERVICE, `select public.fn_establecer_super_admin('${SUPER}', true)`);
  });
});

describe("la migración inversa", () => {
  beforeAll(async () => {
    await db.exec(REVERTIR);
  });

  it("deja las reglas de antes: cada uno, solo lo suyo", async () => {
    expect(await atletas(RESP)).toEqual([ATL_R, u(130)]);
    expect(await atletas(DUENO)).toEqual([]);
    expect(await atletas(ENTR)).toEqual([ATL_E]);
    expect(await umbrales(RESP)).toEqual([ATL_R]);
    expect((await q(ENTR, `select * from public.coach_athlete_messages`)).length).toBe(2);
    const tablas = await admin(`select 1 from pg_tables where tablename in ('clubs', 'club_miembros', 'super_admins')`);
    expect(tablas).toEqual([]);
    expect(await admin(`select 1 from pg_policies where policyname = 'super_admin_todo'`)).toEqual([]);
    expect((await q(SUPER, `select * from public.coach_athlete_messages`)).length).toBe(0);
  });

  it("y la propuesta se puede volver a aplicar encima", async () => {
    await db.exec(PROPUESTA);
    const n = await admin<{ n: number }>(`select count(*)::int as n from public.clubs`);
    expect(n[0]!.n).toBe(1);
    expect(await admin(`select user_id from public.super_admins`)).toEqual([{ user_id: DUENO }]);
  });
});
