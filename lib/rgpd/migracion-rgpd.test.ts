// @vitest-environment node
/**
 * La migración RGPD (20261101180000_rgpd_borrado_y_plazos.sql), ejecutada DE
 * VERDAD sobre un Postgres en memoria (PGlite) encima de las migraciones del
 * alta, con lo mínimo de lo que toca (athletes, profiles, mensajes, carreras) y
 * un `auth` y un `storage` de Supabase de mentira (`auth.uid()` lee
 * `request.jwt.claim.sub`; `storage.objects` con su RLS).
 *
 * Comprueba qué se borra: la ficha y su cascada, sus invitaciones y altas (no
 * la invitación de grupo), su usuario de auth (no si es entrenador), y que sus
 * ficheros quedan en la cola que la policy de Storage deja ver y borrar SOLO a
 * la sesión que pidió el borrado (nunca a anon ni a otra sesión) y solo en su
 * ventana, y que lo que encola el cron no lo puede tocar nadie por la API; quién puede borrar (su entrenador o él, nadie más); los plazos del
 * cron (altas resueltas vaciadas conservando la prueba del consentimiento,
 * bajas vencidas borradas, el resto intacto); la fecha de la baja; su lectura
 * de consentimientos; y que es idempotente.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const leer = (f: string) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", f), "utf8");
const ALTAS = [
  leer("20261020120000_alta_de_atletas.sql"),
  leer("20261020200000_alta_de_atletas_auditoria.sql"),
  leer("20261020220000_alta_completar_y_grupo.sql"),
];
const RGPD = leer("20261101180000_rgpd_borrado_y_plazos.sql");
const FOTOS_PRIVADAS = leer("20261101190000_fotos_de_atleta_privadas.sql");

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const EXTRANO = "00000000-0000-0000-0000-0000000000e1";
const U_ANA = "00000000-0000-0000-0000-0000000000a1";
const ANA = "10000000-0000-0000-0000-000000000001";
const EVA = "10000000-0000-0000-0000-000000000002";
const COACH_ATLETA = "10000000-0000-0000-0000-000000000003";
const GRUPO = "20000000-0000-0000-0000-000000000001";
const SECRETO = "secreto-bueno-de-veinticuatro";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create schema storage;
grant usage on schema storage to anon, authenticated;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit int, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text);
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to anon, authenticated;
insert into storage.buckets values ('athlete-photos', 'athlete-photos', true, null, null), ('chat-adjuntos', 'chat-adjuntos', false, null, null);

create schema private;
create function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$
begin
  if p_name <> 'rgpd_purga' or p_secret is distinct from '${SECRETO}' then
    raise exception 'unauthorized' using errcode = '28000';
  end if;
end $$;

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
create table public.athlete_groups (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id),
  name text not null
);
create table public.coach_athlete_messages (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  body text not null default '',
  attachment_path text
);
create table public.athlete_weather_places (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  nombre text
);
create table public.athlete_goal_events (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  created_by uuid references auth.users(id)
);
create function public.fn_athlete_is_self(p_athlete_id uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p_athlete_id and a.user_id = (select auth.uid()))
$$;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
`;

const DATOS = `
insert into auth.users values ('${COACH}'), ('${EXTRANO}'), ('${U_ANA}');
insert into public.profiles values ('${COACH}'), ('${EXTRANO}');
insert into public.athlete_groups values ('${GRUPO}', '${COACH}', 'Grupo');
insert into public.athletes (id, coach_id, user_id, first_name, last_name, photo_path) values
  ('${ANA}', '${COACH}', '${U_ANA}', 'Ana', 'Ruiz', '${COACH}/${ANA}/avatar.jpg'),
  ('${EVA}', '${COACH}', null, 'Eva', 'Sanz', null),
  ('${COACH_ATLETA}', '${COACH}', '${COACH}', 'Yo', 'Mismo', null);
insert into public.coach_athlete_messages (athlete_id, body, attachment_path) values
  ('${ANA}', '', '${ANA}/11111111-1111-1111-1111-111111111111.jpg'),
  ('${EVA}', 'hola', null);
insert into public.athlete_weather_places (athlete_id, nombre) values ('${ANA}', 'Alcobendas');
insert into public.athlete_goal_events (athlete_id, created_by) values ('${EVA}', '${U_ANA}');
insert into storage.objects (bucket_id, name, owner_id) values
  ('chat-adjuntos', '${ANA}/11111111-1111-1111-1111-111111111111.jpg', '${U_ANA}'),
  ('chat-adjuntos', '${ANA}/22222222-2222-2222-2222-222222222222.m4a', '${COACH}'),
  ('chat-adjuntos', '${EVA}/33333333-3333-3333-3333-333333333333.jpg', '${COACH}'),
  ('athlete-photos', '${COACH}/${ANA}/avatar.jpg', '${COACH}'),
  ('athlete-photos', '${COACH}/${EVA}/avatar.png', '${COACH}');
-- Ana entró por una invitación individual; la de grupo sirve a otros.
insert into public.alta_invitaciones (id, codigo, coach_id, tipo, grupo_id) values
  ('30000000-0000-0000-0000-000000000001', 'aaaa00000001', '${COACH}', 'individual', null),
  ('30000000-0000-0000-0000-000000000002', 'aaaa00000002', '${COACH}', 'grupo', '${GRUPO}'),
  ('30000000-0000-0000-0000-000000000003', 'aaaa00000003', '${COACH}', 'individual', null),
  ('30000000-0000-0000-0000-000000000004', 'aaaa00000004', '${COACH}', 'individual', null);
insert into public.alta_invitaciones (id, codigo, coach_id, tipo, athlete_id) values
  ('30000000-0000-0000-0000-000000000005', 'aaaa00000005', '${COACH}', 'completar', '${ANA}');
insert into public.altas_pendientes (id, invitacion_id, coach_id, datos, consentimiento_salud, consentimiento_salud_en,
                                     consentimiento_version, estado, athlete_id, resuelta_en) values
  ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '${COACH}', '{"first_name":"Ana"}',
   true, now() - interval '60 days', 'salud-2026-10-24.1', 'creado', '${ANA}', now() - interval '40 days'),
  ('40000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000003', '${COACH}', '{"first_name":"Eva"}',
   true, now() - interval '5 days', 'salud-2026-10-24.1', 'creado', '${EVA}', now() - interval '5 days'),
  ('40000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000004', '${COACH}', '{"first_name":"Pepe"}',
   true, now() - interval '90 days', 'salud-2026-10-24.1', 'pendiente', null, null);
`;

function nuevaBase(): Promise<PGlite> {
  return pgliteCon([ESQUEMA, ...ALTAS, RGPD, DATOS]);
}

async function como(db: PGlite, rol: "anon" | "authenticated" | null, sub: string | null = null): Promise<void> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false);`);
  if (rol) await db.exec(`set role ${rol};`);
}

async function valor<T>(db: PGlite, sql: string, params: unknown[] = []): Promise<T> {
  const r = await db.query<{ v: T }>(sql, params);
  return r.rows[0]!.v;
}

async function borrar(db: PGlite, atleta: string): Promise<{ usuario: string; ficheros: Array<{ bucket: string; path: string }> }> {
  return valor(db, "select public.rgpd_borrar_atleta($1) as v", [atleta]);
}

describe("migración 20261101180000_rgpd_borrado_y_plazos", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await nuevaBase();
  });

  it("el entrenador borra al atleta POR COMPLETO: ficha, cascada, altas, invitaciones propias, usuario y ficheros a la cola", async () => {
    await como(db, "authenticated", COACH);
    const r = await borrar(db, ANA);
    expect(r.usuario).toBe("borrado");
    expect(r.ficheros).toEqual([
      { bucket: "athlete-photos", path: `${COACH}/${ANA}/avatar.jpg` },
      { bucket: "chat-adjuntos", path: `${ANA}/11111111-1111-1111-1111-111111111111.jpg` },
      { bucket: "chat-adjuntos", path: `${ANA}/22222222-2222-2222-2222-222222222222.m4a` },
    ]);

    await como(db, null);
    expect(await valor(db, `select count(*)::int as v from public.athletes where id = '${ANA}'`)).toBe(0);
    expect(await valor(db, `select count(*)::int as v from public.coach_athlete_messages where athlete_id = '${ANA}'`)).toBe(0);
    expect(await valor(db, `select count(*)::int as v from public.athlete_weather_places`)).toBe(0);
    expect(await valor(db, `select count(*)::int as v from public.altas_pendientes where id = '40000000-0000-0000-0000-000000000001'`)).toBe(0);
    expect(
      await valor(db, `select array_agg(codigo order by codigo) as v from public.alta_invitaciones`),
    ).toEqual(["aaaa00000002", "aaaa00000003", "aaaa00000004"]);
    expect(await valor(db, `select count(*)::int as v from auth.users where id = '${U_ANA}'`)).toBe(0);
    // La carrera que Ana había creado en la ficha de Eva sigue, sin autor.
    expect(await valor(db, `select created_by as v from public.athlete_goal_events where athlete_id = '${EVA}'`)).toBeNull();
    // Lo de Eva, intacto.
    expect(await valor(db, `select count(*)::int as v from public.coach_athlete_messages where athlete_id = '${EVA}'`)).toBe(1);
  });

  it("el propio atleta puede borrarse; un extraño no, y no se borra nada", async () => {
    await como(db, "authenticated", EXTRANO);
    await expect(borrar(db, ANA)).rejects.toThrow(/sin permiso/);
    await como(db, "anon");
    await expect(borrar(db, ANA)).rejects.toThrow();
    await como(db, null);
    expect(await valor(db, `select count(*)::int as v from public.athletes where id = '${ANA}'`)).toBe(1);

    await como(db, "authenticated", U_ANA);
    expect((await borrar(db, ANA)).usuario).toBe("borrado");
  });

  it("una cuenta mixta (el entrenador es también atleta) conserva su usuario", async () => {
    await como(db, "authenticated", COACH);
    expect((await borrar(db, COACH_ATLETA)).usuario).toBe("conservado_entrenador");
    await como(db, null);
    expect(await valor(db, `select count(*)::int as v from auth.users where id = '${COACH}'`)).toBe(1);
  });

  it("Storage deja ver y borrar los ficheros condenados SOLO a quien pidió el borrado, y solo en su ventana", async () => {
    await como(db, "authenticated", COACH);
    await borrar(db, ANA);
    const chat = "select count(*)::int as v from storage.objects where bucket_id = 'chat-adjuntos'";

    // Ni la clave pública ni otra sesión ven nada.
    await como(db, "anon");
    expect(await valor(db, "select count(*)::int as v from storage.objects")).toBe(0);
    await db.exec(`delete from storage.objects`);
    await como(db, "authenticated", EXTRANO);
    expect(await valor(db, "select count(*)::int as v from storage.objects")).toBe(0);
    await db.exec(`delete from storage.objects`);
    await como(db, null);
    expect(await valor(db, "select count(*)::int as v from storage.objects")).toBe(5);

    // Pasada la ventana, ni quien borró.
    await db.exec("update private.rgpd_ficheros_por_borrar set hasta = now() - interval '1 minute'");
    await como(db, "authenticated", COACH);
    expect(await valor(db, chat)).toBe(0);
    await como(db, null);
    await db.exec("update private.rgpd_ficheros_por_borrar set hasta = now() + interval '15 minutes'");

    // Dentro de ella, quien borró sí: los dos de Ana, no el de Eva.
    await como(db, "authenticated", COACH);
    expect(await valor(db, chat)).toBe(2);
    await db.exec(`delete from storage.objects where bucket_id = 'chat-adjuntos'`);
    await como(db, null);
    expect(await valor(db, `select array_agg(name) as v from storage.objects where bucket_id = 'chat-adjuntos'`)).toEqual([
      `${EVA}/33333333-3333-3333-3333-333333333333.jpg`,
    ]);
  });

  it("si se borra el propio atleta, sus ficheros los quita su sesión (y no la del entrenador)", async () => {
    await como(db, "authenticated", U_ANA);
    await borrar(db, ANA);
    expect(await valor(db, "select count(*)::int as v from storage.objects where bucket_id = 'chat-adjuntos'")).toBe(2);
    await como(db, "authenticated", COACH);
    expect(await valor(db, "select count(*)::int as v from storage.objects where bucket_id = 'chat-adjuntos'")).toBe(0);
  });

  it("la baja lleva fecha: se pone al desactivar y se vacía al reactivar", async () => {
    await como(db, null);
    await db.exec(`update public.athletes set is_active = false where id = '${EVA}'`);
    const fecha = await valor<string>(db, `select inactivo_desde::text as v from public.athletes where id = '${EVA}'`);
    expect(fecha).not.toBeNull();
    await db.exec(`update public.athletes set first_name = 'Eva M.' where id = '${EVA}'`);
    expect(await valor(db, `select inactivo_desde::text as v from public.athletes where id = '${EVA}'`)).toBe(fecha);
    await db.exec(`update public.athletes set inactivo_desde = null where id = '${EVA}'`);
    expect(await valor(db, `select inactivo_desde::text as v from public.athletes where id = '${EVA}'`)).toBe(fecha);
    await db.exec(`update public.athletes set is_active = true where id = '${EVA}'`);
    expect(await valor(db, `select inactivo_desde as v from public.athletes where id = '${EVA}'`)).toBeNull();
  });

  it("la purga: altas resueltas vacías con su prueba de consentimiento, bajas vencidas borradas, lo demás intacto", async () => {
    await como(db, null);
    await db.exec(`update public.athletes set is_active = false where id in ('${ANA}', '${EVA}')`);
    // El disparador no deja mover la fecha a mano: se fuerza sin él.
    await db.exec("alter table public.athletes disable trigger trg_athletes_inactivo_desde");
    await db.exec(`update public.athletes set inactivo_desde = now() - interval '13 months' where id = '${ANA}'`);
    await db.exec("alter table public.athletes enable trigger trg_athletes_inactivo_desde");

    const purga = (secreto: string, baja: string, alta: string) =>
      valor<{ altas_vaciadas: number; atletas_borrados: number; pendientes: unknown[] }>(
        db,
        `select public.rgpd_purga($1, now() - $2::interval, now() - $3::interval) as v`,
        [secreto, baja, alta],
      );

    await como(db, "anon");
    await expect(purga("malo", "12 months", "30 days")).rejects.toThrow(/unauthorized/);
    await expect(purga(SECRETO, "1 hour", "30 days")).rejects.toThrow(/fuera de rango/);
    await como(db, "authenticated", COACH);
    await expect(purga(SECRETO, "12 months", "30 days")).rejects.toThrow();

    await como(db, "anon");
    const r = await purga(SECRETO, "12 months", "30 days");
    expect(r.atletas_borrados).toBe(1);
    expect(r.pendientes).toHaveLength(3);
    // Lo que encola el cron no lo ve nadie por la API: ni anon ni el entrenador.
    expect(await valor(db, "select count(*)::int as v from storage.objects where bucket_id = 'chat-adjuntos'")).toBe(0);
    await como(db, "authenticated", COACH);
    expect(await valor(db, "select count(*)::int as v from storage.objects where bucket_id = 'chat-adjuntos'")).toBe(0);
    await db.exec("delete from storage.objects where bucket_id = 'chat-adjuntos'");

    await como(db, null);
    expect(await valor(db, `select array_agg(first_name order by first_name) as v from public.athletes`)).toEqual(["Eva", "Yo"]);
    expect(await valor(db, `select count(*)::int as v from auth.users where id = '${U_ANA}'`)).toBe(0);
    // El alta de Ana se fue con ella; la de Eva (5 días) y la pendiente, intactas.
    expect(await valor(db, `select datos->>'first_name' as v from public.altas_pendientes where athlete_id = '${EVA}'`)).toBe("Eva");
    expect(await valor(db, `select datos->>'first_name' as v from public.altas_pendientes where estado = 'pendiente'`)).toBe("Pepe");

    // Pasados 30 días, se vacía la de Eva y queda la prueba del consentimiento.
    await como(db, "anon");
    const r2 = await purga(SECRETO, "12 months", "1 day");
    expect(r2.altas_vaciadas).toBe(1);
    await como(db, null);
    const alta = await valor<Record<string, unknown>>(
      db,
      `select to_jsonb(a) as v from public.altas_pendientes a where athlete_id = '${EVA}'`,
    );
    expect(alta).toMatchObject({ datos: {}, consentimiento_salud: true, consentimiento_version: "salud-2026-10-24.1", estado: "creado" });
    expect(alta.datos_borrados_en).not.toBeNull();
    expect(await valor(db, `select datos->>'first_name' as v from public.altas_pendientes where estado = 'pendiente'`)).toBe("Pepe");
  });

  it("el atleta lee su prueba de consentimiento; otro no ve la suya", async () => {
    await como(db, "authenticated", U_ANA);
    const r = await db.query<{ consentimiento_version: string; datos: unknown }>(
      "select * from public.rgpd_mis_consentimientos()",
    );
    expect(r.rows).toMatchObject([{ consentimiento_version: "salud-2026-10-24.1", datos: { first_name: "Ana" } }]);
    await como(db, "authenticated", EXTRANO);
    expect((await db.query("select * from public.rgpd_mis_consentimientos()")).rows).toEqual([]);
  });

  it("la foto se lee firmada: su entrenador y él, nadie más; y el bucket se cierra", async () => {
    await como(db, "authenticated", COACH);
    expect(await valor(db, "select count(*)::int as v from storage.objects where bucket_id = 'athlete-photos'")).toBe(2);
    await como(db, "authenticated", U_ANA);
    expect(await valor(db, "select array_agg(name) as v from storage.objects where bucket_id = 'athlete-photos'")).toEqual([
      `${COACH}/${ANA}/avatar.jpg`,
    ]);
    await como(db, "authenticated", EXTRANO);
    expect(await valor(db, "select count(*)::int as v from storage.objects where bucket_id = 'athlete-photos'")).toBe(0);

    await como(db, null);
    await db.exec(FOTOS_PRIVADAS);
    expect(await valor(db, "select public as v from storage.buckets where id = 'athlete-photos'")).toBe(false);
  });

  it("es idempotente", async () => {
    await como(db, null);
    await db.exec(RGPD);
    await db.exec(RGPD);
    await como(db, "authenticated", COACH);
    expect((await borrar(db, ANA)).usuario).toBe("borrado");
  });
});
