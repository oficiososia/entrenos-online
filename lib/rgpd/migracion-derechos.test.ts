// @vitest-environment node
/**
 * La migración 20261110110000_derechos_copiloto_y_descarga.sql ejecutada DE
 * VERDAD sobre PGlite, encima de la cadena del alta, del borrado RGPD
 * (20261101180000) y de los consentimientos (20261110100000). Fija:
 *   · copia idéntica en docs/entregables/aplicar-en-supabase/14-derechos.sql;
 *   · al borrar al atleta (R-06): se borran los mensajes del copiloto que
 *     leyeron sus datos (su id en herramientas, citas o texto) y su nombre
 *     completo sale del resto (mensajes, títulos, voz, propuestas); lo de otros
 *     atletas, intacto; el resto del borrado igual que antes;
 *   · la prueba del consentimiento queda BLOQUEADA (no borrada) y el
 *     cuestionario del alta se borra: coherente con la política §9;
 *   · `rgpd_mis_datos_privados`: el atleta lee SOLO lo suyo, por páginas y en
 *     orden; ni anon ni una tabla fuera de la lista;
 *   · es idempotente.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const RAIZ = path.resolve(__dirname, "../..");
const leer = (p: string) => readFileSync(path.join(RAIZ, p), "utf8");
const ALTAS = [
  "supabase/migrations/20261020120000_alta_de_atletas.sql",
  "supabase/migrations/20261020200000_alta_de_atletas_auditoria.sql",
  "supabase/migrations/20261020220000_alta_completar_y_grupo.sql",
  "supabase/migrations/20261024200000_alta_en_grupo_manda_el_grupo.sql",
].map(leer);
const RGPD = leer("supabase/migrations/20261101180000_rgpd_borrado_y_plazos.sql");
const CONSENTIMIENTOS = leer("supabase/migrations/20261110100000_consentimientos.sql");
const MIGRACION = leer("supabase/migrations/20261110110000_derechos_copiloto_y_descarga.sql");
const ENTREGABLE = leer("docs/entregables/aplicar-en-supabase/14-derechos.sql");

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const U_ANA = "00000000-0000-0000-0000-0000000000a1";
const U_EVA = "00000000-0000-0000-0000-0000000000e1";
const ANA = "10000000-0000-0000-0000-000000000001";
const EVA = "10000000-0000-0000-0000-000000000002";
const CONV = "50000000-0000-0000-0000-000000000001";
const LESION_ANA = "60000000-0000-0000-0000-000000000001";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create schema private;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$
begin
  if p_name <> 'rgpd_purga' or p_secret is distinct from 'secreto-de-prueba-largo' then
    raise exception 'secreto no válido' using errcode = '42501';
  end if;
end $$;

create schema storage;
grant usage on schema storage to anon, authenticated;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit int, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text);
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;
alter table storage.objects enable row level security;
insert into storage.buckets values ('athlete-photos', 'athlete-photos', false, null, null), ('chat-adjuntos', 'chat-adjuntos', false, null, null);

grant usage on schema public to anon, authenticated;
create table public.profiles (id uuid primary key references auth.users(id) on delete cascade);
create table public.athletes (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id),
  user_id uuid unique references auth.users(id) on delete set null,
  first_name text not null,
  last_name text not null,
  email text,
  photo_path text,
  is_active boolean not null default true
);
create table public.athlete_groups (id uuid primary key default gen_random_uuid(), coach_id uuid not null references auth.users(id), name text not null);
create table public.athlete_group_members (athlete_id uuid, group_id uuid);
create table public.coach_athlete_messages (id uuid primary key default gen_random_uuid(), athlete_id uuid not null references public.athletes(id) on delete cascade, body text not null default '', attachment_path text);
create table public.athlete_goal_events (id uuid primary key default gen_random_uuid(), athlete_id uuid not null references public.athletes(id) on delete cascade, created_by uuid references auth.users(id));
create function public.fn_athlete_is_self(p_athlete_id uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p_athlete_id and a.user_id = (select auth.uid()))
$$;
create function public.fn_mis_atletas_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[]) from athletes a where a.user_id = (select auth.uid());
$$;
create function public.fn_mis_atletas_gestionados_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[]) from athletes a where a.coach_id = (select auth.uid());
$$;

-- El copiloto (cuelga del usuario del entrenador, no de la ficha).
create table public.ai_conversations (id uuid primary key, user_id uuid references auth.users(id) on delete cascade, title text);
create table public.ai_messages (id uuid primary key default gen_random_uuid(), conversation_id uuid references public.ai_conversations(id) on delete cascade, role text, content text, tool_calls jsonb, citations jsonb);
create table public.ai_voice_transcripts (id uuid primary key default gen_random_uuid(), user_id uuid, conversation_id uuid, text text);
create table public.ai_workout_proposals (id uuid primary key default gen_random_uuid(), user_id uuid, conversation_id uuid, rationale text);

-- Tablas sin lectura del atleta (las que lee rgpd_mis_datos_privados).
create table public.athlete_injuries (id uuid primary key, athlete_id uuid not null references public.athletes(id) on delete cascade, title text);
create table public.injury_adjustments (id uuid primary key default gen_random_uuid(), athlete_id uuid references public.athletes(id) on delete cascade, porque text);
create table public.injury_race_decisions (injury_id uuid, athlete_id uuid references public.athletes(id) on delete cascade, carrera_id uuid, decision text);
create table public.athlete_family_progress (id uuid primary key default gen_random_uuid(), athlete_id uuid references public.athletes(id) on delete cascade);
create table public.group_slot_overrides (id uuid primary key default gen_random_uuid(), athlete_id uuid references public.athletes(id) on delete cascade);
create table public.sugerencias_decisiones (id uuid primary key default gen_random_uuid(), athlete_id uuid references public.athletes(id) on delete cascade);
create table public.corpus_identidad (perfil_id uuid, athlete_id uuid references public.athletes(id) on delete cascade);
create table public.grupo_avisos_enviados (id uuid primary key default gen_random_uuid(), destinatario_athlete_id uuid references public.athletes(id) on delete cascade, motivo text);
create table private.grupo_metas_referencias (group_id uuid, mes date, clave text, athlete_id uuid references public.athletes(id) on delete cascade, referencia numeric);

grant select, insert, update, delete on all tables in schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
alter table public.athlete_injuries enable row level security;

insert into auth.users values ('${COACH}'), ('${U_ANA}'), ('${U_EVA}');
insert into public.profiles values ('${COACH}');
insert into public.athletes (id, coach_id, user_id, first_name, last_name) values
  ('${ANA}', '${COACH}', '${U_ANA}', 'Ana', 'Ruiz (Pérez)'),
  ('${EVA}', '${COACH}', '${U_EVA}', 'Eva', 'Sanz');
`;

const DATOS = `
insert into public.ai_conversations values ('${CONV}', '${COACH}', 'Plan de ana ruiz (pérez)');
insert into public.ai_messages (role, content, tool_calls, citations) values
  ('assistant', 'Perfil leído', '[{"type":"tool-get_athlete_profile","input":{"athleteId":"${ANA}"},"output":{"lesiones":["rodilla"]}}]', null),
  ('assistant', 'Citado', null, '[{"athlete_id":"${ANA}"}]'),
  ('user', 'Prepara algo para Ana Ruiz (Pérez) y para Eva Sanz', null, null),
  ('assistant', 'Perfil de Eva', '[{"input":{"athleteId":"${EVA}"}}]', null),
  ('user', 'Ana sola no basta para encontrarla', null, null);
update public.ai_messages set conversation_id = '${CONV}';
insert into public.ai_voice_transcripts (user_id, conversation_id, text) values ('${COACH}', '${CONV}', 'dictado sobre ANA RUIZ (Pérez)');
insert into public.ai_workout_proposals (user_id, conversation_id, rationale) values ('${COACH}', '${CONV}', 'Para Ana Ruiz (Pérez), suave');

insert into public.athlete_injuries values
  ('${LESION_ANA}', '${ANA}', 'Rodilla'),
  ('60000000-0000-0000-0000-000000000002', '${ANA}', 'Tobillo'),
  ('60000000-0000-0000-0000-000000000003', '${EVA}', 'Hombro');
insert into public.grupo_avisos_enviados (destinatario_athlete_id, motivo) values ('${ANA}', 'empujon'), ('${EVA}', 'resumen');

-- Su alta con el cuestionario y su consentimiento (la puerta de 4 argumentos).
insert into public.alta_invitaciones (id, codigo, coach_id, tipo, caduca_en) values
  ('30000000-0000-0000-0000-000000000001', 'aaaa00000001', '${COACH}', 'individual', now() + interval '10 days');
select public.enviar_alta('aaaa00000001', '{"first_name":"Ana","last_name":"Ruiz","lesiones":"rodilla"}'::jsonb, true, 'salud-2026-10-24.1');
update public.altas_pendientes set estado = 'creado', athlete_id = '${ANA}', resuelta_en = now();
`;

function nuevaBase(): Promise<PGlite> {
  // Dos veces la migración: es idempotente.
  return pgliteCon([ESQUEMA, ...ALTAS, RGPD, CONSENTIMIENTOS, MIGRACION, MIGRACION, DATOS]);
}

async function como(db: PGlite, rol: "anon" | "authenticated" | null, sub: string | null = null): Promise<void> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false);`);
  if (rol) await db.exec(`set role ${rol};`);
}

async function valor<T>(db: PGlite, sql: string, params: unknown[] = []): Promise<T> {
  const r = await db.query<{ v: T }>(sql, params);
  return r.rows[0]!.v;
}

describe("migración 20261110110000_derechos_copiloto_y_descarga", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await nuevaBase();
  });

  it("la copia para pegar en Supabase es idéntica", () => {
    expect(ENTREGABLE).toBe(MIGRACION);
  });

  it("al borrar a Ana: fuera los mensajes del copiloto que leyeron sus datos y su nombre del resto; lo de Eva, intacto", async () => {
    await como(db, "authenticated", COACH);
    const r = await valor<{ borrado: boolean; usuario: string; copiloto: { mensajes_borrados: number; textos_anonimizados: number } }>(
      db,
      "select public.rgpd_borrar_atleta($1) as v",
      [ANA],
    );
    expect(r.borrado).toBe(true);
    expect(r.usuario).toBe("borrado");
    expect(r.copiloto).toEqual({ mensajes_borrados: 2, textos_anonimizados: 4 });

    await como(db, null);
    const textos = await valor<string[]>(db, "select array_agg(content order by content) as v from public.ai_messages");
    expect(textos).toEqual([
      "Ana sola no basta para encontrarla",
      "Perfil de Eva",
      "Prepara algo para [atleta borrado] y para Eva Sanz",
    ]);
    expect(await valor(db, "select title as v from public.ai_conversations")).toBe("Plan de [atleta borrado]");
    expect(await valor(db, "select text as v from public.ai_voice_transcripts")).toBe("dictado sobre [atleta borrado]");
    expect(await valor(db, "select rationale as v from public.ai_workout_proposals")).toBe("Para [atleta borrado], suave");
    // Nada de su id queda en el copiloto.
    expect(await valor(db, `select count(*)::int as v from public.ai_messages where tool_calls::text like '%${ANA}%' or citations::text like '%${ANA}%'`)).toBe(0);
    // El resto del borrado, como antes: ficha, cascada y usuario.
    expect(await valor(db, `select count(*)::int as v from public.athletes where id = '${ANA}'`)).toBe(0);
    expect(await valor(db, `select count(*)::int as v from public.athlete_injuries where athlete_id = '${ANA}'`)).toBe(0);
    expect(await valor(db, `select count(*)::int as v from auth.users where id = '${U_ANA}'`)).toBe(0);
  });

  it("la prueba del consentimiento queda bloqueada (no borrada) y el cuestionario del alta se borra", async () => {
    await como(db, "authenticated", COACH);
    await db.query("select public.rgpd_borrar_atleta($1)", [ANA]);
    await como(db, null);
    expect(await valor(db, "select count(*)::int as v from public.altas_pendientes")).toBe(0);
    const prueba = await db.query<{ tipo: string; version: string; bloqueada: boolean }>(
      `select tipo, version, bloqueada_en is not null as bloqueada from public.consentimientos where athlete_id = '${ANA}'`,
    );
    expect(prueba.rows).toEqual([{ tipo: "salud", version: "salud-2026-10-24.1", bloqueada: true }]);
  });

  it("rgpd_mis_datos_privados: Ana lee solo lo suyo, por páginas y en orden", async () => {
    await como(db, "authenticated", U_ANA);
    const pag = (desde: number, n: number) =>
      valor<Array<{ id: string; athlete_id: string }>>(
        db,
        "select coalesce(jsonb_agg(f), '[]'::jsonb) as v from public.rgpd_mis_datos_privados('athlete_injuries', $1, $2) f",
        [desde, n],
      );
    const todas = await pag(0, 1000);
    expect(todas.map((f) => f.athlete_id)).toEqual([ANA, ANA]);
    expect((await pag(0, 1)).map((f) => f.id)).toEqual([LESION_ANA]);
    expect((await pag(1, 1)).map((f) => f.id)).toEqual(["60000000-0000-0000-0000-000000000002"]);
    // Pedir más de 1000 se recorta a 1000; menos de 1, a 1.
    expect(await pag(0, 0)).toHaveLength(1);

    const avisos = await valor<Array<{ motivo: string }>>(
      db,
      "select jsonb_agg(f) as v from public.rgpd_mis_datos_privados('grupo_avisos_enviados', 0, 1000) f",
    );
    expect(avisos.map((a) => a.motivo)).toEqual(["empujon"]);

    // Su RLS directa sigue cerrada (no hay policy del atleta en lesiones).
    expect(await valor(db, "select count(*)::int as v from public.athlete_injuries")).toBe(0);
    // Una tabla fuera de la lista, no.
    await expect(db.query("select * from public.rgpd_mis_datos_privados('ai_messages', 0, 10)")).rejects.toThrow(/no permitida/);
  });

  it("el cron (anon + secreto) puede purgar la prueba vencida; sin secreto, no", async () => {
    await como(db, "authenticated", COACH);
    await db.query("select public.rgpd_borrar_atleta($1)", [ANA]);
    await como(db, null);
    await db.exec("update public.consentimientos set bloqueada_en = now() - interval '4 years'");
    await como(db, "anon");
    await expect(
      db.query("select public.consentimientos_purgar('malo', now() - interval '3 years')"),
    ).rejects.toThrow(/secreto/);
    expect(
      await valor(db, "select public.consentimientos_purgar('secreto-de-prueba-largo', now() - interval '3 years') as v"),
    ).toBe(1);
  });

  it("sin sesión no se puede llamar", async () => {
    await como(db, "anon");
    await expect(db.query("select * from public.rgpd_mis_datos_privados('athlete_injuries', 0, 10)")).rejects.toThrow();
  });
});
