// @vitest-environment node
/**
 * La migración 20261111100000_grupo_chat.sql ejecutada DE VERDAD sobre PGlite,
 * encima de un esquema mínimo con lo que ya hay en producción (el grupo, el
 * tablón viejo, los ajustes sociales, los avisos enviados, push y los
 * ayudantes). Fija lo que no se negocia: nada de otro grupo, menores sin
 * escribir, silencio, moderación, tope de fijados, el tablón fundido, avisos
 * del sistema sin duplicar, logros solo con consentimiento, push agrupado y
 * nunca al JWT de un atleta, y la purga con su secreto.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261111100000_grupo_chat.sql"),
  "utf8",
);

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const COACH2 = u(2);
const U_ANA = u(11);
const U_LUIS = u(12);
const U_NINO = u(14);
const U_OTRO = u(15);
const ANA = u(21);
const LUIS = u(22);
const NINO = u(24);
const OTRO = u(25);
const G = u(31);
const G2 = u(32);
const T1 = u(41);
const T2 = u(42);
const SECRETO = "s3creto-del-grupo";
const SECRETO_RGPD = "s3creto-rgpd";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth; create schema private; create schema storage;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table auth.users (id uuid primary key);
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;

create table public.profiles (id uuid primary key, display_name text);
create table public.athletes (
  id uuid primary key, coach_id uuid not null, user_id uuid,
  first_name text not null, last_name text not null, birthdate date,
  is_active boolean not null default true
);
create table public.athlete_groups (id uuid primary key, coach_id uuid not null, name text not null);
create table public.athlete_group_members (
  athlete_id uuid primary key references public.athletes(id) on delete cascade,
  group_id uuid not null references public.athlete_groups(id) on delete cascade,
  added_at timestamptz not null default now()
);
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(), athlete_id uuid not null references public.athletes(id) on delete cascade,
  endpoint text not null unique, p256dh text not null, auth text not null
);
create table public.grupo_social_ajustes (
  athlete_id uuid primary key references public.athletes(id) on delete cascade,
  comparte_entrenos boolean not null default false, comparte_insignias boolean not null default false,
  en_rankings boolean not null default false, actualizado_en timestamptz not null default now()
);
create table public.grupo_avisos_enviados (
  id uuid primary key default gen_random_uuid(),
  destinatario_athlete_id uuid not null references public.athletes(id) on delete cascade,
  motivo text not null, item_tipo text, item_id text, autor_user_id uuid,
  enviado_en timestamptz not null default now(),
  constraint grupo_avisos_enviados_motivo_check check (motivo in ('aplauso', 'comentario', 'meta_mes', 'record_grupo', 'empujon_mes', 'cierre_mes'))
);
create table public.grupo_tablon (
  id uuid primary key default gen_random_uuid(), group_id uuid not null references public.athlete_groups(id) on delete cascade,
  coach_id uuid not null, cuerpo text not null default '', adjunto_path text, adjunto_mime text, adjunto_bytes integer,
  fijado boolean not null default false, creado_en timestamptz not null default now()
);
create function public.grupo_tablon_leer(p_group_id uuid default null, p_limite integer default 20) returns void language sql as $$ select $$;
create function public.grupo_push_destinos_grupo(p_group_id uuid) returns void language sql as $$ select $$;

create function public.fn_mis_atletas_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[]) from athletes a where a.user_id = (select auth.uid()) $$;
create function public.fn_grupo_path_group(p_name text) returns uuid language sql stable as $$
  select case when (storage.foldername(p_name))[1] ~ '^[0-9a-f-]{36}$' then ((storage.foldername(p_name))[1])::uuid end $$;
create function private.grupo_es_menor(p date) returns boolean language sql stable as $$
  select p is not null and p > (current_date - interval '16 years')::date $$;
create function private.grupo_nombre_visible(p_nombre text, p_apellidos text) returns text language sql immutable as $$
  select btrim(coalesce(p_nombre, '')) || coalesce(' ' || upper(left(nullif(btrim(coalesce(p_apellidos, '')), ''), 1)) || '.', '') $$;
create function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$
begin
  if not ((p_name = 'grupo_cron' and p_secret = '${SECRETO}') or (p_name = 'rgpd_purga' and p_secret = '${SECRETO_RGPD}')
          or (p_name = 'grupo_push' and p_secret = 's3creto-nexo')) then
    raise exception 'unauthorized' using errcode = '28000';
  end if;
end $$;

insert into storage.buckets values ('grupo-adjuntos', 'grupo-adjuntos', false);
insert into public.profiles values ('${COACH}', 'Borja');
insert into auth.users values ('${COACH}'), ('${COACH2}'), ('${U_ANA}'), ('${U_LUIS}'), ('${U_NINO}'), ('${U_OTRO}');
insert into public.athlete_groups values ('${G}', '${COACH}', 'Tritones'), ('${G2}', '${COACH2}', 'Otro grupo');
insert into public.athletes (id, coach_id, user_id, first_name, last_name, birthdate) values
  ('${ANA}', '${COACH}', '${U_ANA}', 'Ana', 'García López', '1990-01-01'),
  ('${LUIS}', '${COACH}', '${U_LUIS}', 'Luis', 'Pérez', null),
  ('${NINO}', '${COACH}', '${U_NINO}', 'Nino', 'Sanz', (current_date - interval '12 years')::date),
  ('${OTRO}', '${COACH2}', '${U_OTRO}', 'Otro', 'Díaz', '1980-01-01');
insert into public.athlete_group_members (athlete_id, group_id) values
  ('${ANA}', '${G}'), ('${LUIS}', '${G}'), ('${NINO}', '${G}'), ('${OTRO}', '${G2}');
insert into public.push_subscriptions (athlete_id, endpoint, p256dh, auth) values
  ('${ANA}', 'https://push/ana', 'k1', 'a1'), ('${LUIS}', 'https://push/luis', 'k2', 'a2'),
  ('${NINO}', 'https://push/nino', 'k4', 'a4'), ('${OTRO}', 'https://push/otro', 'k3', 'a3');
insert into public.grupo_social_ajustes (athlete_id, comparte_insignias) values ('${ANA}', true), ('${NINO}', true);
insert into storage.objects (bucket_id, name) values ('grupo-adjuntos', '${G}/foto-vieja.jpg');
insert into public.grupo_tablon (id, group_id, coach_id, cuerpo, adjunto_path, adjunto_mime, adjunto_bytes, fijado, creado_en) values
  ('${T1}', '${G}', '${COACH}', 'Bienvenidos al grupo', '${G}/foto-vieja.jpg', 'image/jpeg', 1000, true, now() - interval '3 days'),
  ('${T2}', '${G}', '${COACH}', 'Calendario de carreras', null, null, null, false, now() - interval '2 days');
`;

let db: PGlite;

async function como(uid: string | null): Promise<void> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ""]);
}
async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}
async function falla(sql: string, params: unknown[] = []): Promise<string> {
  try {
    await db.query(sql, params);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error(`no falló: ${sql}`);
}
async function enviar(uid: string, grupo: string | null, texto: string, extra = ""): Promise<string> {
  await como(uid);
  const r = await q<{ id: string }>(`select public.grupo_chat_enviar($1, $2${extra}) as id`, [grupo, texto]);
  return r[0]!.id;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(MIGRACION);
});

describe("el tablón se funde en el chat", () => {
  it("cada entrada es un mensaje del entrenador con su fecha, su foto y su fijado", async () => {
    await como(null);
    const filas = await q<{ cuerpo: string; adjunto_path: string | null; fijado_en: string | null; autor_athlete_id: string | null; clave_unica: string }>(
      `select cuerpo, adjunto_path, fijado_en, autor_athlete_id, clave_unica from public.grupo_chat_mensajes where group_id = $1 order by creado_en`,
      [G],
    );
    expect(filas.map((f) => f.cuerpo)).toEqual(["Bienvenidos al grupo", "Calendario de carreras"]);
    expect(filas[0]!.adjunto_path).toBe(`${G}/foto-vieja.jpg`);
    expect(filas[0]!.fijado_en).not.toBeNull();
    expect(filas[1]!.fijado_en).toBeNull();
    expect(filas.every((f) => f.autor_athlete_id === null)).toBe(true);
    expect(filas[0]!.clave_unica).toBe(`tablon:${T1}`);
  });

  it("el tablón viejo ya no existe (tabla, RPC y destinos)", async () => {
    const r = await q<{ t: string | null; f: number }>(
      `select to_regclass('public.grupo_tablon')::text as t,
              (select count(*)::int from pg_proc where proname in ('grupo_tablon_leer', 'grupo_push_destinos_grupo')) as f`,
    );
    expect(r[0]).toEqual({ t: null, f: 0 });
  });

  it("los anuncios fijados se leen del chat", async () => {
    await como(U_ANA);
    const f = await q<{ cuerpo: string }>(`select cuerpo from public.grupo_chat_fijados(null)`);
    expect(f.map((x) => x.cuerpo)).toEqual(["Bienvenidos al grupo"]);
  });
});

describe("escribir y leer", () => {
  it("un miembro escribe y su grupo lo lee con el nombre visible", async () => {
    await enviar(U_ANA, null, "¿Alguien rueda a las 19?");
    await como(U_LUIS);
    const r = await q<{ cuerpo: string; autor_nombre: string; es_mio: boolean }>(
      `select cuerpo, autor_nombre, es_mio from public.grupo_chat_leer(null, null, 10) where tipo = 'texto' order by creado_en desc limit 1`,
    );
    expect(r[0]).toEqual({ cuerpo: "¿Alguien rueda a las 19?", autor_nombre: "Ana G.", es_mio: false });
  });

  it("el entrenador escribe, fija y su nombre sale como entrenador", async () => {
    const id = await enviar(COACH, G, "Mañana piscina", ", null, null, null, null, true");
    await como(U_ANA);
    const r = await q<{ autor_nombre: string; autor_es_entrenador: boolean; fijado_en: string | null }>(
      `select autor_nombre, autor_es_entrenador, fijado_en from public.grupo_chat_leer(null) where id = $1`,
      [id],
    );
    expect(r[0]).toMatchObject({ autor_nombre: "Borja", autor_es_entrenador: true });
    expect(r[0]!.fijado_en).not.toBeNull();
  });

  it("nadie de otro grupo lee ni escribe (RPC y tabla)", async () => {
    await como(U_OTRO);
    expect(await falla(`select public.grupo_chat_enviar($1, 'hola')`, [G])).toMatch(/sin_grupo/);
    await db.exec("set role authenticated");
    const filas = await q(`select id from public.grupo_chat_mensajes where group_id = $1`, [G]);
    await db.exec("reset role");
    expect(filas).toHaveLength(0);
    await como(COACH2);
    expect(await falla(`select * from public.grupo_chat_leer($1)`, [G])).toMatch(/sin_grupo/);
  });

  it("la RLS deja leer la tabla a los miembros (Realtime)", async () => {
    await como(U_LUIS);
    await db.exec("set role authenticated");
    const filas = await q(`select id from public.grupo_chat_mensajes where group_id = $1`, [G]);
    await db.exec("reset role");
    expect(filas.length).toBeGreaterThan(0);
  });

  it("un menor de 16 lee pero no escribe", async () => {
    await como(U_NINO);
    expect(await falla(`select public.grupo_chat_enviar(null, 'hola')`)).toMatch(/menor_solo_lee/);
    const r = await q(`select id from public.grupo_chat_leer(null)`);
    expect(r.length).toBeGreaterThan(0);
  });

  it("texto vacío sin foto, o más de 2000 caracteres: no", async () => {
    await como(U_ANA);
    expect(await falla(`select public.grupo_chat_enviar(null, '   ')`)).toMatch(/texto_no_valido/);
    expect(await falla(`select public.grupo_chat_enviar(null, repeat('a', 2001))`)).toMatch(/texto_no_valido/);
  });

  it("un atleta no puede fijar", async () => {
    await como(U_ANA);
    expect(await falla(`select public.grupo_chat_enviar(null, 'fijo', null, null, null, null, true)`)).toMatch(/solo_entrenador/);
  });

  it("la foto tiene que estar subida en <grupo>/chat/", async () => {
    await como(U_ANA);
    expect(
      await falla(`select public.grupo_chat_enviar(null, '', $1, 'image/jpeg', 1000)`, [`${G}/chat/no-subida.jpg`]),
    ).toMatch(/adjunto_no_subido/);
    expect(await falla(`select public.grupo_chat_enviar(null, '', $1, 'image/jpeg', 1000)`, [`${G2}/chat/x.jpg`])).toMatch(
      /adjunto_no_valido/,
    );
    await como(null);
    await q(`insert into storage.objects (bucket_id, name) values ('grupo-adjuntos', $1)`, [`${G}/chat/sube.jpg`]);
    await como(U_ANA);
    const r = await q<{ id: string }>(`select public.grupo_chat_enviar(null, '', $1, 'image/jpeg', 1000) as id`, [`${G}/chat/sube.jpg`]);
    expect(r[0]!.id).toBeTruthy();
  });
});

describe("moderación", () => {
  it("el autor borra lo suyo; un compañero no", async () => {
    const id = await enviar(U_ANA, null, "me equivoqué");
    await como(U_LUIS);
    expect(await falla(`select public.grupo_chat_borrar($1)`, [id])).toMatch(/no_se_puede_borrar/);
    await como(U_ANA);
    await q(`select public.grupo_chat_borrar($1)`, [id]);
    const r = await q<{ cuerpo: string; borrado_en: string | null }>(`select cuerpo, borrado_en from public.grupo_chat_leer(null) where id = $1`, [id]);
    expect(r[0]!.cuerpo).toBe("");
    expect(r[0]!.borrado_en).not.toBeNull();
  });

  it("el entrenador borra lo de cualquiera y la foto pasa a la cola", async () => {
    await como(null);
    await q(`insert into storage.objects (bucket_id, name) values ('grupo-adjuntos', $1)`, [`${G}/chat/moderada.jpg`]);
    await como(U_LUIS);
    const r = await q<{ id: string }>(`select public.grupo_chat_enviar(null, 'mira', $1, 'image/jpeg', 500) as id`, [`${G}/chat/moderada.jpg`]);
    await como(COACH);
    await q(`select public.grupo_chat_borrar($1)`, [r[0]!.id]);
    await como(U_ANA);
    const m = await q<{ borrado_por_entrenador: boolean; adjunto_path: string | null }>(
      `select borrado_por_entrenador, adjunto_path from public.grupo_chat_leer(null) where id = $1`,
      [r[0]!.id],
    );
    expect(m[0]).toEqual({ borrado_por_entrenador: true, adjunto_path: null });
    await como(null);
    const cola = await q(`select 1 from private.grupo_fotos_por_quitar where path = $1`, [`${G}/chat/moderada.jpg`]);
    expect(cola).toHaveLength(1);
  });

  it("silenciar: no escribe, solo él ve el aviso, y se puede quitar", async () => {
    await como(COACH);
    await q(`select public.grupo_chat_silenciar($1, now() + interval '1 day')`, [LUIS]);
    await como(U_LUIS);
    expect(await falla(`select public.grupo_chat_enviar(null, 'hola')`)).toMatch(/silenciado/);
    const ctx = await q<{ silenciado_hasta: string | null }>(`select silenciado_hasta from public.grupo_chat_contexto(null)`);
    expect(ctx[0]!.silenciado_hasta).not.toBeNull();
    const avisoLuis = await q(`select id from public.grupo_chat_leer(null) where sistema_clave = 'silencio'`);
    expect(avisoLuis).toHaveLength(1);
    await como(U_ANA);
    expect(await q(`select id from public.grupo_chat_leer(null) where sistema_clave = 'silencio'`)).toHaveLength(0);
    await db.exec("set role authenticated");
    expect(await q(`select id from public.grupo_chat_mensajes where sistema_clave = 'silencio'`)).toHaveLength(0);
    await db.exec("reset role");
    await como(COACH);
    await q(`select public.grupo_chat_silenciar($1, null)`, [LUIS]);
    expect(await enviar(U_LUIS, null, "ya puedo")).toBeTruthy();
  });

  it("solo el entrenador de ESE grupo silencia", async () => {
    await como(COACH2);
    expect(await falla(`select public.grupo_chat_silenciar($1, now() + interval '1 day')`, [ANA])).toMatch(/solo_entrenador/);
    await como(U_ANA);
    expect(await falla(`select public.grupo_chat_silenciar($1, now() + interval '1 day')`, [LUIS])).toMatch(/solo_entrenador/);
  });

  it("como mucho 3 fijados", async () => {
    await como(COACH);
    const a = await enviar(COACH, G, "Anuncio 2", ", null, null, null, null, true");
    expect(a).toBeTruthy();
    expect(await falla(`select public.grupo_chat_enviar($1, 'Anuncio 4', null, null, null, null, true)`, [G])).toMatch(/demasiados_fijados/);
    const libre = await enviar(COACH, G, "suelto");
    expect(await falla(`select public.grupo_chat_fijar($1, true)`, [libre])).toMatch(/demasiados_fijados/);
    await q(`select public.grupo_chat_fijar($1, false)`, [a]);
    await q(`select public.grupo_chat_fijar($1, true)`, [libre]);
  });
});

describe("lecturas", () => {
  it("no leídos y «leído por N de M»", async () => {
    await como(U_ANA);
    await q(`select public.grupo_chat_marcar_leido(null)`);
    const id = await enviar(COACH, G, "nuevo para todos");
    await como(U_ANA);
    const nl = await q<{ group_id: string; no_leidos: number }>(`select * from public.grupo_chat_no_leidos()`);
    expect(nl).toEqual([{ group_id: G, no_leidos: 1 }]);
    await q(`select public.grupo_chat_marcar_leido(null)`);
    await como(COACH);
    const lp = await q<{ leidos: number; total: number }>(`select leidos, total from public.grupo_chat_leido_por($1, array[$2]::uuid[])`, [G, id]);
    expect(lp[0]!.leidos).toBeGreaterThanOrEqual(1);
    expect(lp[0]!.total).toBe(3);
    await como(U_ANA);
    expect(await falla(`select * from public.grupo_chat_leido_por($1, array[$2]::uuid[])`, [G, id])).toMatch(/solo_entrenador/);
  });
});

describe("citas", () => {
  let horario = "";
  it("el entrenador crea un horario y sale su aviso", async () => {
    await como(COACH);
    const r = await q<{ cita_id: string; mensaje_id: string }>(
      `select * from public.grupo_citas_guardar(null, $1, 'horario', 'Piscina', 'natacion', array[1,3,5]::smallint[], null,
         '07:00', 60::smallint, null, null, 'CN Alcobendas', 40.5432, -3.6411, false, '', 'vispera')`,
      [G],
    );
    horario = r[0]!.cita_id;
    await como(U_ANA);
    const c = await q<{ titulo: string; lugar_lat: string }>(`select titulo, lugar_lat from public.grupo_citas_leer(null)`);
    expect(c[0]!.titulo).toBe("Piscina");
    expect(Number(c[0]!.lugar_lat)).toBe(40.54);
    const m = await q<{ cuerpo: string }>(`select cuerpo from public.grupo_chat_leer(null) where sistema_clave = 'cita_nueva'`);
    expect(m[0]!.cuerpo).toBe("Nuevo horario: Piscina · L X V · 07:00 · CN Alcobendas");
  });

  it("un atleta no crea citas", async () => {
    await como(U_ANA);
    expect(
      await falla(
        `select * from public.grupo_citas_guardar(null, $1, 'quedada', 'x', 'carrera', null, current_date, '08:00', 60::smallint, null, null, '', null, null, true, '', 'vispera')`,
        [G],
      ),
    ).toMatch(/solo_entrenador/);
  });

  it("cancelar solo un día crea una excepción; mover otro también", async () => {
    await como(COACH);
    await q(`select public.grupo_citas_cancelar($1, '2030-01-07', 'cierre')`, [horario]);
    await q(`select public.grupo_citas_mover($1, '2030-01-09', '08:00', null, '')`, [horario]);
    await como(U_LUIS);
    const c = await q<{ excepciones: { estado: string }[] }>(`select excepciones from public.grupo_citas_leer(null)`);
    expect(c[0]!.excepciones.map((e) => e.estado)).toEqual(["cancelada", "movida"]);
    const avisos = await q<{ sistema_clave: string }>(
      `select sistema_clave from public.grupo_chat_leer(null) where cita_id = $1 order by creado_en`,
      [horario],
    );
    expect(avisos.map((a) => a.sistema_clave)).toEqual(["cita_nueva", "cita_cancelada", "cita_cambiada"]);
  });
});

describe("el cron", () => {
  it("sin secreto, nada", async () => {
    await como(null);
    expect(await falla(`select * from public.grupo_chat_cron_citas('mal')`)).toMatch(/unauthorized/);
    expect(await falla(`select * from public.grupo_chat_sistema('mal', '[]'::jsonb)`)).toMatch(/unauthorized/);
  });

  it("los avisos no se duplican y un logro solo con consentimiento y adulto", async () => {
    await como(null);
    const lote = JSON.stringify([
      { group_id: G, clave: "recordatorio", cuerpo: "Mañana: Piscina 07:00", clave_unica: "recordatorio:x:2030-01-07" },
      { clave: "logro_insignia", cuerpo: "{nombre} ha ganado Racha", clave_unica: "logro:ana:1", athlete_id: ANA },
      { group_id: G, clave: "logro_insignia", cuerpo: "Luis P. ha ganado Racha", clave_unica: "logro:luis:1", athlete_id: LUIS },
      { group_id: G, clave: "logro_insignia", cuerpo: "Nino S. ha ganado Racha", clave_unica: "logro:nino:1", athlete_id: NINO },
      { group_id: G, clave: "silencio", cuerpo: "colado", clave_unica: "colado:1" },
    ]);
    const r1 = await q<{ clave_unica: string }>(`select clave_unica from public.grupo_chat_sistema($1, $2::jsonb)`, [SECRETO, lote]);
    expect(r1.map((x) => x.clave_unica).sort()).toEqual(["logro:ana:1", "recordatorio:x:2030-01-07"]);
    const r2 = await q(`select * from public.grupo_chat_sistema($1, $2::jsonb)`, [SECRETO, lote]);
    expect(r2).toHaveLength(0);
    const logro = await q<{ cuerpo: string; group_id: string }>(`select cuerpo, group_id from public.grupo_chat_mensajes where clave_unica = 'logro:ana:1'`);
    expect(logro[0]).toEqual({ cuerpo: "Ana G. ha ganado Racha", group_id: G });
  });

  it("lee las citas vivas de todos los grupos", async () => {
    await como(null);
    const r = await q<{ grupo_nombre: string }>(`select grupo_nombre from public.grupo_chat_cron_citas($1)`, [SECRETO]);
    expect(r.map((x) => x.grupo_nombre)).toContain("Tritones");
  });
});

describe("push", () => {
  it("un atleta con su JWT no saca endpoints", async () => {
    const id = await enviar(U_ANA, null, "para push");
    await como(U_LUIS);
    expect(await falla(`select * from public.grupo_push_destinos_chat($1)`, [id])).toMatch(/solo_entrenador/);
  });

  it("compañero: a quien tiene «todo», nunca al autor, y como mucho uno cada 30 min", async () => {
    await como(U_LUIS);
    await q(`select public.grupo_chat_guardar_avisos('entrenador')`);
    const id1 = await enviar(U_ANA, null, "primero");
    await como(null);
    const d1 = await q<{ endpoint: string; autor_nombre: string }>(`select endpoint, autor_nombre from public.grupo_push_destinos_chat($1, $2)`, [id1, SECRETO]);
    expect(d1.map((d) => d.endpoint)).toEqual(["https://push/nino"]);
    expect(d1[0]!.autor_nombre).toBe("Ana G.");
    // Una vez por mensaje.
    expect(await q(`select * from public.grupo_push_destinos_chat($1, $2)`, [id1, SECRETO])).toHaveLength(0);
    // Agrupado: el segundo en 30 min no avisa a Nino otra vez.
    const id2 = await enviar(U_ANA, null, "segundo");
    await como(null);
    expect(await q(`select * from public.grupo_push_destinos_chat($1, $2)`, [id2, SECRETO])).toHaveLength(0);
  });

  it("Nexo con SU secreto: solo si quien pide es el autor", async () => {
    const id = await enviar(U_ANA, null, "desde Nexo");
    await como(U_ANA);
    expect(await falla(`select * from public.grupo_push_destinos_chat($1, 's3creto-nexo', $2)`, [id, U_LUIS])).toMatch(/no_es_suyo/);
    expect(await falla(`select * from public.grupo_push_destinos_chat($1, $2, $3)`, [id, SECRETO, U_ANA])).toMatch(/unauthorized/);
    const d = await q(`select * from public.grupo_push_destinos_chat($1, 's3creto-nexo', $2)`, [id, U_ANA]);
    expect(Array.isArray(d)).toBe(true);
  });

  it("entrenador: a todo y entrenador, nunca a nada; sin agrupar", async () => {
    await como(U_NINO);
    await q(`select public.grupo_chat_guardar_avisos('nada')`);
    const id = await enviar(COACH, G, "aviso del entrenador");
    await como(COACH);
    const d = await q<{ endpoint: string }>(`select endpoint from public.grupo_push_destinos_chat($1)`, [id]);
    expect(d.map((x) => x.endpoint).sort()).toEqual(["https://push/ana", "https://push/luis"]);
  });

  it("un entrenador ajeno no saca destinos", async () => {
    const id = await enviar(COACH, G, "otro aviso");
    await como(COACH2);
    expect(await falla(`select * from public.grupo_push_destinos_chat($1)`, [id])).toMatch(/solo_entrenador/);
  });
});

describe("la purga (RGPD)", () => {
  it("borra lo viejo, deja sin foto lo de 90 días, purga avisos y devuelve la cola", async () => {
    await como(null);
    await q(`insert into storage.objects (bucket_id, name) values ('grupo-adjuntos', $1)`, [`${G}/chat/vieja.jpg`]);
    await q(
      `insert into public.grupo_chat_mensajes (group_id, tipo, autor_user_id, autor_athlete_id, cuerpo, creado_en)
       values ($1, 'texto', $2, $3, 'de hace un año', now() - interval '13 months')`,
      [G, U_ANA, ANA],
    );
    await q(
      `insert into public.grupo_chat_mensajes (group_id, tipo, autor_user_id, autor_athlete_id, cuerpo, adjunto_path, adjunto_mime, adjunto_bytes, creado_en)
       values ($1, 'texto', $2, $3, 'foto vieja', $4, 'image/jpeg', 10, now() - interval '100 days')`,
      [G, U_ANA, ANA, `${G}/chat/vieja.jpg`],
    );
    await q(`insert into public.grupo_avisos_enviados (destinatario_athlete_id, motivo, enviado_en) values ($1, 'aplauso', now() - interval '100 days')`, [ANA]);
    expect(await falla(`select public.grupo_chat_purgar($1, now() - interval '12 months', now() - interval '90 days', now() - interval '90 days', now() - interval '90 days')`, [SECRETO])).toMatch(/unauthorized/);
    const r = await q<{ j: { mensajes: number; fotos: number; avisos: number; por_quitar: string[] } }>(
      `select public.grupo_chat_purgar($1, now() - interval '12 months', now() - interval '90 days', now() - interval '90 days', now() - interval '90 days') as j`,
      [SECRETO_RGPD],
    );
    expect(r[0]!.j.mensajes).toBe(1);
    expect(r[0]!.j.fotos).toBe(1);
    expect(r[0]!.j.avisos).toBe(1);
    expect(r[0]!.j.por_quitar).toContain(`${G}/chat/vieja.jpg`);
    const caducada = await q<{ foto_caducada: boolean; adjunto_path: string | null }>(
      `select foto_caducada, adjunto_path from public.grupo_chat_mensajes where cuerpo = 'foto vieja'`,
    );
    expect(caducada[0]).toEqual({ foto_caducada: true, adjunto_path: null });
  });

  it("un corte en el futuro se rechaza", async () => {
    await como(null);
    expect(await falla(`select public.grupo_chat_purgar($1, now(), now() - interval '90 days', now() - interval '90 days', now() - interval '90 days')`, [SECRETO_RGPD])).toMatch(/fuera de rango/);
  });

  it("al borrar un atleta se van sus mensajes y su foto a la cola", async () => {
    await como(null);
    await q(`insert into storage.objects (bucket_id, name) values ('grupo-adjuntos', $1)`, [`${G}/chat/luis.jpg`]);
    await q(
      `insert into public.grupo_chat_mensajes (group_id, tipo, autor_user_id, autor_athlete_id, cuerpo, adjunto_path, adjunto_mime, adjunto_bytes)
       values ($1, 'texto', $2, $3, 'mía', $4, 'image/jpeg', 10)`,
      [G, U_LUIS, LUIS, `${G}/chat/luis.jpg`],
    );
    await q(`delete from public.athletes where id = $1`, [LUIS]);
    expect(await q(`select 1 from public.grupo_chat_mensajes where autor_athlete_id = $1`, [LUIS])).toHaveLength(0);
    expect(await q(`select 1 from private.grupo_fotos_por_quitar where path = $1`, [`${G}/chat/luis.jpg`])).toHaveLength(1);
  });
});
