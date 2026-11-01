// @vitest-environment node
/**
 * La migración 20261101160000_grupo_social.sql ejecutada DE VERDAD sobre
 * PGlite, encima de un esquema mínimo con lo que ya hay en producción (las
 * tablas que lee y los ayudantes fn_*). Fija las reglas que no se negocian:
 * consentimiento y reciprocidad, menores fuera, Strava fuera, nada de otro
 * grupo, ni hora ni datos fisiológicos, el entrenador ve lo del grupo, y el
 * cron solo con su secreto.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { hoyEnMadrid, lunesDe, sumarDias } from "@/lib/grupo-social/semana";

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261101160000_grupo_social.sql"),
  "utf8",
);

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
// usuarios
const COACH = u(1);
const COACH2 = u(2);
const U_ANA = u(11);
const U_LUIS = u(12);
const U_EVA = u(13);
const U_NINO = u(14);
const U_OTRO = u(15);
// atletas
const ANA = u(21);
const LUIS = u(22);
const EVA = u(23);
const NINO = u(24);
const OTRO = u(25);
// grupos
const G = u(31);
const G2 = u(32);

const HOY = hoyEnMadrid();
const LUNES = lunesDe(HOY);
/** Un día de ESTA semana que ya ha llegado (el lunes). */
const DIA = LUNES;
const SEMANA_PASADA = sumarDias(LUNES, -7);

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth; create schema private; create schema storage;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table auth.users (id uuid primary key);

create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;

create table public.profiles (id uuid primary key, display_name text);
create table public.athletes (
  id uuid primary key, coach_id uuid not null, user_id uuid,
  first_name text not null, last_name text not null, birthdate date,
  is_active boolean not null default true, created_at timestamptz not null default now(),
  average_heartrate integer, body_weight_kg numeric
);
create table public.athlete_groups (id uuid primary key, coach_id uuid not null, name text not null);
create table public.athlete_group_members (
  athlete_id uuid primary key references public.athletes(id), group_id uuid not null references public.athlete_groups(id),
  added_at timestamptz not null default now()
);
create table public.periodizations (id uuid primary key default gen_random_uuid(), athlete_id uuid references public.athletes(id));
create table public.mesocycles (id uuid primary key default gen_random_uuid(), periodization_id uuid not null references public.periodizations(id));
create table public.microcycles (id uuid primary key default gen_random_uuid(), mesocycle_id uuid not null references public.mesocycles(id));
create table public.disciplines (id integer primary key, code text not null);
create table public.workout_blocks (id integer primary key, discipline_id integer, target_duration_seconds integer);
create table public.workouts (id integer primary key, block_id integer);
create table public.workout_sessions (id uuid primary key, name text, discipline_id integer, total_duration_estimate_s integer);
create table public.workout_assignments (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid not null references public.microcycles(id),
  scheduled_date date not null, scheduled_time time,
  workout_id integer, session_id uuid, custom_description text,
  status text not null default 'planned', generated_status text,
  planned_duration_s integer, planned_distance_m numeric,
  completed_at timestamptz, athlete_rpe integer, athlete_feeling text, athlete_feedback text
);
create table public.intervals_activities (
  id text primary key, athlete_id uuid not null, source text,
  start_date_local timestamptz not null, type text, name text,
  distance_m numeric, moving_time_s integer, average_heartrate integer, average_watts integer,
  matched_assignment_id uuid
);
create table public.athlete_injuries (
  id uuid primary key default gen_random_uuid(), athlete_id uuid not null, status text not null default 'activa',
  started_on date, resolved_on date, created_at timestamptz not null default now(), notes text
);
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(), athlete_id uuid not null, endpoint text not null unique,
  p256dh text not null, auth text not null
);

create function public.fn_athlete_is_self(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p and a.user_id = auth.uid()) $$;
create function public.fn_athlete_managed_by_coach(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p and a.coach_id = auth.uid()) $$;
create function public.fn_grupo_del_entrenador(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from athlete_groups g where g.id = p and g.coach_id = auth.uid()) $$;
create function public.fn_mis_grupos() returns setof uuid language sql stable security definer set search_path = public as $$
  select m.group_id from athlete_group_members m join athletes a on a.id = m.athlete_id where a.user_id = auth.uid() $$;

create function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$
begin
  if p_name <> 'grupo_cron' or p_secret is distinct from 's3creto-del-grupo' then
    raise exception 'unauthorized' using errcode = '28000';
  end if;
end $$;
create function private.disciplina_de_deporte(p text) returns text language sql immutable as $$
  select case p when 'Run' then 'carrera' when 'Ride' then 'ciclismo' when 'Swim' then 'natacion' else null end $$;

insert into public.disciplines values (1, 'natacion'), (2, 'ciclismo'), (3, 'carrera'), (4, 'gimnasio');
insert into public.workout_sessions values ('${u(901)}', 'Técnica de crol', 1, 3000);
insert into public.profiles values ('${COACH}', 'Borja');
insert into auth.users values ('${COACH}'), ('${COACH2}'), ('${U_ANA}'), ('${U_LUIS}'), ('${U_EVA}'), ('${U_NINO}'), ('${U_OTRO}');
insert into public.athlete_groups values ('${G}', '${COACH}', 'Grupo A'), ('${G2}', '${COACH2}', 'Grupo B');
insert into public.athletes (id, coach_id, user_id, first_name, last_name, birthdate) values
  ('${ANA}', '${COACH}', '${U_ANA}', 'Ana', 'García López', '1990-01-01'),
  ('${LUIS}', '${COACH}', '${U_LUIS}', 'Luis', 'Pérez', null),
  ('${EVA}', '${COACH}', '${U_EVA}', 'Eva', 'Ruiz', '1985-05-05'),
  ('${NINO}', '${COACH}', '${U_NINO}', 'Nino', 'Sanz', '2015-03-03'),
  ('${OTRO}', '${COACH2}', '${U_OTRO}', 'Otro', 'Diaz', '1980-01-01');
insert into public.athlete_group_members (athlete_id, group_id) values
  ('${ANA}', '${G}'), ('${LUIS}', '${G}'), ('${EVA}', '${G}'), ('${NINO}', '${G}'), ('${OTRO}', '${G2}');
insert into public.push_subscriptions (athlete_id, endpoint, p256dh, auth) values
  ('${ANA}', 'https://push/ana', 'k1', 'a1'), ('${LUIS}', 'https://push/luis', 'k2', 'a2'), ('${OTRO}', 'https://push/otro', 'k3', 'a3');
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

/** Un microciclo para el plan de un atleta. */
async function microciclo(atleta: string): Promise<string> {
  const r = await q<{ id: string }>(
    `with p as (insert into public.periodizations (athlete_id) values ($1) returning id),
          m as (insert into public.mesocycles (periodization_id) select id from p returning id)
     insert into public.microcycles (mesocycle_id) select id from m returning id`,
    [atleta],
  );
  return r[0]!.id;
}

async function sesion(mc: string, campos: Record<string, unknown>): Promise<string> {
  const cols = ["microcycle_id", ...Object.keys(campos)];
  const vals = [mc, ...Object.values(campos)];
  const r = await q<{ id: string }>(
    `insert into public.workout_assignments (${cols.join(", ")}) values (${vals.map((_, i) => `$${i + 1}`).join(", ")}) returning id`,
    vals,
  );
  return r[0]!.id;
}

const ids: Record<string, string> = {};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(MIGRACION);

  const mcAna = await microciclo(ANA);
  const mcLuis = await microciclo(LUIS);
  const mcEva = await microciclo(EVA);
  const mcNino = await microciclo(NINO);
  const mcOtro = await microciclo(OTRO);

  // ANA: un nado casado con Garmin (07:30), un Libre de bici, una sin hacer.
  ids.anaNado = await sesion(mcAna, { scheduled_date: DIA, session_id: u(901), status: "completed", completed_at: `${DIA} 09:00+00`, athlete_rpe: 9, athlete_feedback: "me dolió" });
  await q(
    `insert into public.intervals_activities (id, athlete_id, source, start_date_local, type, name, distance_m, moving_time_s, average_heartrate, matched_assignment_id)
     values ('i1', $1, 'GARMIN_CONNECT', $2, 'Swim', 'Piscina Madrid', 2510.4, 3300, 140, $3)`,
    [ANA, `${DIA} 07:30:00+00`, ids.anaNado],
  );
  ids.anaLibre = await sesion(mcAna, {
    scheduled_date: DIA,
    custom_description: "Ciclismo · RODILLO\r\n1h Z2",
    planned_duration_s: 3600,
    status: "completed",
  });
  ids.anaPendiente = await sesion(mcAna, { scheduled_date: DIA, session_id: u(901), status: "planned" });
  ids.anaPropuesta = await sesion(mcAna, { scheduled_date: DIA, session_id: u(901), status: "completed", generated_status: "pending" });
  // Actividades sueltas: una carrera de Garmin (19:00), una de Strava, un paseo.
  await q(
    `insert into public.intervals_activities (id, athlete_id, source, start_date_local, type, name, distance_m, moving_time_s) values
       ('i2', $1, 'GARMIN_CONNECT', $2, 'Run', 'Madrid Running', 10200, 3000),
       ('i3', $1, 'STRAVA', $2, 'Run', 'De Strava', 5000, 1500),
       ('i4', $1, 'GARMIN_CONNECT', $2, 'Walk', 'Paseo', 3000, 2400)`,
    [ANA, `${DIA} 19:00:00+00`],
  );
  // LUIS, EVA, NINO, OTRO: una sesión hecha cada uno.
  ids.luis = await sesion(mcLuis, { scheduled_date: DIA, session_id: u(901), status: "completed", scheduled_time: "21:30" });
  await sesion(mcLuis, { scheduled_date: DIA, session_id: u(901), status: "planned" });
  // Luis marcó a mano su nado y su reloj lo subió sin casar: la MISMA sesión.
  await q(
    `insert into public.intervals_activities (id, athlete_id, source, start_date_local, type, distance_m, moving_time_s)
     values ('i5', $1, 'GARMIN_CONNECT', $2, 'Swim', 2000, 2700)`,
    [LUIS, `${DIA} 21:40:00+00`],
  );
  ids.eva = await sesion(mcEva, { scheduled_date: DIA, session_id: u(901), status: "completed" });
  await sesion(mcEva, { scheduled_date: DIA, session_id: u(901), status: "completed" });
  ids.nino = await sesion(mcNino, { scheduled_date: DIA, session_id: u(901), status: "completed" });
  ids.otro = await sesion(mcOtro, { scheduled_date: DIA, session_id: u(901), status: "completed" });
  // Semana pasada de Ana: 2 de 2 (para la racha) y su lesión de hace un año ya cerrada.
  ids.anaPasada1 = await sesion(mcAna, { scheduled_date: SEMANA_PASADA, session_id: u(901), status: "completed" });
  ids.anaPasada2 = await sesion(mcAna, { scheduled_date: SEMANA_PASADA, session_id: u(901), status: "completed" });
  await q(`insert into public.athlete_injuries (athlete_id, started_on, resolved_on, status, notes) values ($1, '2025-01-01', '2025-02-01', 'historica', 'secreto')`, [ANA]);

  // Consentimientos.
  await como(U_ANA);
  await q(`select public.grupo_guardar_ajustes(true, true, true, '2026-11-01')`);
  await como(U_LUIS);
  await q(`select public.grupo_guardar_ajustes(true, false, true, '2026-11-01')`);
  await como(U_OTRO);
  await q(`select public.grupo_guardar_ajustes(true, true, true, '2026-11-01')`);
  await como(null);
}, 60_000);

describe("consentimiento", () => {
  it("apagado por defecto y guardado con su versión e historial", async () => {
    await como(U_EVA);
    const [eva] = await q<{ comparte_entrenos: boolean; group_id: string; es_menor: boolean }>(`select * from public.grupo_mis_ajustes()`);
    expect(eva).toMatchObject({ comparte_entrenos: false, group_id: G, es_menor: false });
    await como(U_ANA);
    const [ana] = await q<{ consentimiento_version: string; en_rankings: boolean }>(`select * from public.grupo_mis_ajustes()`);
    expect(ana).toMatchObject({ consentimiento_version: "2026-11-01", en_rankings: true });
    const hist = await q(`select * from public.grupo_consentimientos_historial where athlete_id = $1`, [ANA]);
    expect(hist).toHaveLength(1);
  });

  it("un menor no puede activar nada, pero sí dejarlo apagado", async () => {
    await como(U_NINO);
    expect(await falla(`select public.grupo_guardar_ajustes(true, false, false, '2026-11-01')`)).toContain("grupo_social: menor");
    await q(`select public.grupo_guardar_ajustes(false, false, false, null)`);
  });

  it("activar sin versión no vale", async () => {
    await como(U_EVA);
    expect(await falla(`select public.grupo_guardar_ajustes(true, false, false, '  ')`)).toContain("version_no_valida");
  });

  it("el entrenador ve quién ha consentido; otro entrenador no", async () => {
    await como(COACH);
    const filas = await q<{ nombre: string; comparte_entrenos: boolean; es_menor: boolean }>(`select * from public.grupo_consentimientos($1)`, [G]);
    expect(filas.map((f) => f.nombre)).toEqual(["Ana G.", "Eva R.", "Luis P.", "Nino S."]);
    expect(filas.find((f) => f.nombre === "Nino S.")!.es_menor).toBe(true);
    await como(COACH2);
    expect(await falla(`select * from public.grupo_consentimientos($1)`, [G])).toContain("solo_entrenador");
  });
});

type Fila = {
  item_tipo: string;
  item_id: string;
  athlete_id: string;
  nombre: string;
  es_mio: boolean;
  deporte: string | null;
  titulo: string | null;
  duracion_s: number | null;
  distancia_m: number | null;
  franja: string | null;
  n_aplausos: number;
  yo_aplaudi: boolean;
  n_comentarios: number;
  cursor_feed: string;
  insignia_clave: string | null;
};

describe("el feed", () => {
  it("lo hecho de quien comparte, sin Strava, sin paseos, sin hora ni datos fisiológicos", async () => {
    await como(U_ANA);
    const filas = await q<Fila>(`select * from public.grupo_feed()`);
    const porId = new Map(filas.map((f) => [f.item_id, f]));
    expect([...porId.keys()].sort()).toEqual([ids.anaLibre, ids.anaNado, ids.anaPasada1!, ids.anaPasada2!, ids.luis, "i2"].sort());

    const nado = porId.get(ids.anaNado)!;
    expect(nado).toMatchObject({ nombre: "Ana G.", es_mio: true, deporte: "natacion", titulo: "Técnica de crol", duracion_s: 3300, distancia_m: 2510, franja: "mañana" });
    const libre = porId.get(ids.anaLibre)!;
    expect(libre).toMatchObject({ deporte: "ciclismo", titulo: "Ciclismo · RODILLO", duracion_s: 3600, franja: null });
    const carrera = porId.get("i2")!;
    expect(carrera).toMatchObject({ item_tipo: "actividad", titulo: "Carrera", franja: "tarde", distancia_m: 10200 });
    expect(porId.get(ids.luis)).toMatchObject({ nombre: "Luis P.", es_mio: false, franja: "noche" });

    // Ni una sola columna con hora, pulso, rpe, notas o nombre de la actividad.
    const texto = JSON.stringify(filas);
    expect(texto).not.toMatch(/07:30|19:00|21:30|Piscina Madrid|Madrid Running|me dolió/);
    expect(Object.keys(filas[0]!)).not.toContain("average_heartrate");
  });

  it("una actividad suelta no sale si ese día ya hay una sesión hecha del mismo deporte", async () => {
    await como(U_ANA);
    const filas = await q<Fila>(`select * from public.grupo_feed()`);
    expect(filas.some((f) => f.item_id === "i5")).toBe(false);
    expect(filas.filter((f) => f.athlete_id === LUIS)).toHaveLength(1);
    expect(await falla(`select public.grupo_aplaudir('actividad', 'i5')`)).toContain("no_visible");
    // La carrera suelta de Ana sí sale: ese día no tiene ninguna sesión de carrera.
    expect(filas.some((f) => f.item_id === "i2")).toBe(true);
  });

  it("reciprocidad: quien no comparte no ve el feed", async () => {
    await como(U_EVA);
    expect(await falla(`select * from public.grupo_feed()`)).toContain("grupo_social: sin_consentimiento");
  });

  it("un menor no ve el feed", async () => {
    await como(U_NINO);
    expect(await falla(`select * from public.grupo_feed()`)).toContain("grupo_social: menor");
  });

  it("nadie ve el feed de otro grupo", async () => {
    await como(U_OTRO);
    expect(await falla(`select * from public.grupo_feed(null, 30, $1)`, [G])).toContain("sin_grupo");
    const suyo = await q<Fila>(`select * from public.grupo_feed()`);
    expect(suyo.map((f) => f.item_id)).toEqual([ids.otro]);
  });

  it("sin sesión, nada", async () => {
    await como(null);
    expect(await falla(`select * from public.grupo_feed()`)).toContain("sin_sesion");
  });

  it("el entrenador ve lo mismo que el grupo; otro entrenador no", async () => {
    await como(COACH);
    const filas = await q<Fila>(`select * from public.grupo_feed(null, 30, $1)`, [G]);
    expect(filas.map((f) => f.item_id).sort()).toEqual([ids.anaLibre, ids.anaNado, ids.anaPasada1!, ids.anaPasada2!, ids.luis, "i2"].sort());
    expect(filas.every((f) => !f.es_mio)).toBe(true);
    await como(COACH2);
    expect(await falla(`select * from public.grupo_feed(null, 30, $1)`, [G])).toContain("sin_grupo");
  });

  it("pagina con el cursor sin repetir ni saltarse nada", async () => {
    await como(U_ANA);
    const todas = await q<Fila>(`select * from public.grupo_feed()`);
    const vistos: string[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 10; i++) {
      const pagina: Fila[] = await q<Fila>(`select * from public.grupo_feed($1, 1)`, [cursor]);
      if (pagina.length === 0) break;
      vistos.push(pagina[0]!.item_id);
      cursor = pagina[0]!.cursor_feed;
    }
    expect(vistos).toEqual(todas.map((f) => f.item_id));
    expect(cursor).not.toMatch(/\d{2}:\d{2}/);
  });
});

describe("aplausos, comentarios y avisos", () => {
  it("aplaudir lo que ves; no lo tuyo; no si no compartes", async () => {
    await como(U_LUIS);
    expect((await q<{ n: number }>(`select public.grupo_aplaudir('sesion', $1) as n`, [ids.anaNado]))[0]!.n).toBe(1);
    expect((await q<{ n: number }>(`select public.grupo_aplaudir('sesion', $1) as n`, [ids.anaNado]))[0]!.n).toBe(1);
    expect(await falla(`select public.grupo_aplaudir('sesion', $1)`, [ids.luis])).toContain("propio");
    await como(U_ANA);
    expect(await falla(`select public.grupo_aplaudir('sesion', $1)`, [ids.eva])).toContain("no_visible");
    expect(await falla(`select public.grupo_aplaudir('actividad', 'i3')`)).toContain("no_visible"); // Strava
    expect(await falla(`select public.grupo_aplaudir('sesion', $1)`, [ids.otro])).toContain("no_visible");
    await como(U_EVA);
    expect(await falla(`select public.grupo_aplaudir('sesion', $1)`, [ids.anaNado])).toContain("sin_consentimiento");
    await como(COACH);
    expect(await falla(`select public.grupo_aplaudir('sesion', $1)`, [ids.anaNado])).toContain("solo_atletas");
  });

  it("el feed cuenta los aplausos y sabe si aplaudí", async () => {
    await como(U_LUIS);
    const f = (await q<Fila>(`select * from public.grupo_feed()`)).find((x) => x.item_id === ids.anaNado)!;
    expect(f).toMatchObject({ n_aplausos: 1, yo_aplaudi: true });
  });

  it("aviso de aplauso al dueño, agrupado: como mucho uno cada 3 h", async () => {
    await como(U_LUIS);
    const r = await q<{ athlete_id: string; endpoint: string; autores: string[]; total_autores: number }>(
      `select * from public.grupo_push_destinos_item('sesion', $1, 'aplauso')`,
      [ids.anaNado],
    );
    expect(r).toEqual([{ athlete_id: ANA, endpoint: "https://push/ana", p256dh: "k1", auth: "a1", autores: ["Luis P."], total_autores: 1 }]);
    await q(`select public.grupo_aplaudir('sesion', $1)`, [ids.anaLibre]);
    expect(await q(`select * from public.grupo_push_destinos_item('sesion', $1, 'aplauso')`, [ids.anaLibre])).toEqual([]);
  });

  it("sin haber aplaudido no se pide aviso", async () => {
    await como(U_ANA);
    expect(await falla(`select * from public.grupo_push_destinos_item('sesion', $1, 'aplauso')`, [ids.luis])).toContain("sin_accion");
  });

  it("quitar el aplauso", async () => {
    await como(U_LUIS);
    expect((await q<{ n: number }>(`select public.grupo_quitar_aplauso('sesion', $1) as n`, [ids.anaLibre]))[0]!.n).toBe(0);
  });

  it("comentar, avisar al dueño, y borrar: su autor o el entrenador", async () => {
    await como(U_LUIS);
    const [{ id }] = await q<{ id: string }>(`select public.grupo_comentar('sesion', $1, '  ¡Bien!  ') as id`, [ids.anaNado]);
    const aviso = await q<{ endpoint: string; autores: string[] }>(`select * from public.grupo_push_destinos_item('sesion', $1, 'comentario')`, [ids.anaNado]);
    expect(aviso.map((a) => [a.endpoint, a.autores])).toEqual([["https://push/ana", ["Luis P."]]]);
    expect(await falla(`select public.grupo_comentar('sesion', $1, '   ')`, [ids.anaNado])).toContain("texto_no_valido");
    expect(await falla(`select public.grupo_comentar('sesion', $1, $2)`, [ids.anaNado, "x".repeat(501)])).toContain("texto_no_valido");

    await como(COACH);
    await q(`select public.grupo_comentar('sesion', $1, 'Muy bien, Ana')`, [ids.anaNado]);

    await como(U_ANA);
    const coms = await q<{ autor_nombre: string; cuerpo: string; puedo_borrar: boolean; autor_es_entrenador: boolean }>(
      `select * from public.grupo_comentarios_de('sesion', $1)`,
      [ids.anaNado],
    );
    expect(coms.map((c) => [c.autor_nombre, c.cuerpo, c.puedo_borrar, c.autor_es_entrenador])).toEqual([
      ["Luis P.", "¡Bien!", false, false],
      ["Borja", "Muy bien, Ana", false, true],
    ]);
    expect((await q<{ b: boolean }>(`select public.grupo_borrar_comentario($1) as b`, [id]))[0]!.b).toBe(false);
    await como(COACH);
    expect((await q<{ b: boolean }>(`select public.grupo_borrar_comentario($1) as b`, [id]))[0]!.b).toBe(true);
    await como(U_ANA);
    const f = (await q<Fila>(`select * from public.grupo_feed()`)).find((x) => x.item_id === ids.anaNado)!;
    expect(f.n_comentarios).toBe(1);
  });
});

describe("rankings y meta", () => {
  type R = { ranking: string; puesto: number; nombre: string; valor: string; es_mio: boolean };

  it("el atleta en los rankings ve podio + su fila; solo entran los que consienten y son mayores", async () => {
    await como(U_ANA);
    const r = await q<R>(`select * from public.grupo_rankings_semana()`);
    const nombres = new Set(r.map((x) => x.nombre));
    expect(nombres.has("Eva R.")).toBe(false);
    expect(nombres.has("Nino S.")).toBe(false);
    const constancia = r.filter((x) => x.ranking === "constancia").map((x) => [x.nombre, Number(x.valor)]);
    // Ana: 2 hechas de 3 puestas (la propuesta sin aceptar no cuenta) = 67 %; Luis 1 de 2 = 50 %.
    expect(constancia).toEqual([["Ana G.", 67], ["Luis P.", 50]]);
    const anima = r.filter((x) => x.ranking === "anima").map((x) => [x.nombre, Number(x.valor)]);
    expect(anima).toEqual([["Luis P.", 1]]); // 1 aplauso vivo; su comentario lo borró el entrenador y no cuenta
    const racha = r.filter((x) => x.ranking === "racha").map((x) => [x.nombre, Number(x.valor)]);
    expect(racha).toEqual([["Ana G.", 1]]); // la semana pasada cumplida; ésta, en curso, no rompe
    const horas = r.filter((x) => x.ranking === "horas");
    expect(horas.find((x) => x.nombre === "Ana G.")?.es_mio).toBe(true);
  });

  it("quien no está en los rankings no los ve", async () => {
    await como(U_EVA);
    expect(await falla(`select * from public.grupo_rankings_semana()`)).toContain("sin_consentimiento");
  });

  it("el entrenador ve la tabla entera de su grupo", async () => {
    await como(COACH);
    const r = await q<R>(`select * from public.grupo_rankings_semana(null, $1)`, [G]);
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((x) => x.nombre === "Ana G." || x.nombre === "Luis P.")).toBe(true);
  });

  it("la meta común la ve cualquier miembro, y suma a todos los mayores", async () => {
    await como(U_EVA);
    const [m] = await q<{ planificadas: number; hechas: number; pct: number; meta_pct: number; alcanzada: boolean; participantes: number }>(
      `select * from public.grupo_meta_semana()`,
    );
    // Ana 3 (2 hechas) + Luis 2 (1) + Eva 2 (2); Nino fuera.
    expect(m).toMatchObject({ planificadas: 7, hechas: 5, pct: 71, meta_pct: 85, alcanzada: false, participantes: 3 });
  });

  it("en un grupo pequeño la meta no enseña cifras, solo si se alcanzó", async () => {
    await como(U_OTRO);
    const [m] = await q<{ planificadas: number | null; hechas: number | null; pct: number | null; meta_pct: number; alcanzada: boolean; participantes: number }>(
      `select * from public.grupo_meta_semana()`,
    );
    expect(m).toEqual({ semana: expect.anything(), planificadas: null, hechas: null, pct: null, meta_pct: 85, alcanzada: true, participantes: 1 });
  });

  it("la meta del grupo es configurable", async () => {
    await q(`update public.athlete_groups set meta_semanal_pct = 70 where id = $1`, [G]);
    await como(COACH);
    const [m] = await q<{ meta_pct: number; alcanzada: boolean }>(`select * from public.grupo_meta_semana(null, $1)`, [G]);
    expect(m).toMatchObject({ meta_pct: 70, alcanzada: true });
    await q(`update public.athlete_groups set meta_semanal_pct = null where id = $1`, [G]);
  });
});

describe("tablón", () => {
  it("publica el entrenador; lo leen los miembros sin consentir; nadie más publica", async () => {
    await como(COACH);
    const [{ id }] = await q<{ id: string }>(`select public.grupo_tablon_publicar($1, 'Sábado, salida larga', null, null, null, true) as id`, [G]);
    expect(await falla(`select public.grupo_tablon_publicar($1, '', $2, 'image/jpeg', 100)`, [G, `${G}/foto.jpg`])).toContain("adjunto_no_subido");
    await q(`insert into storage.objects (bucket_id, name) values ('grupo-adjuntos', $1)`, [`${G}/foto.jpg`]);
    const [{ id: conFoto }] = await q<{ id: string }>(`select public.grupo_tablon_publicar($1, '', $2, 'image/jpeg', 100) as id`, [G, `${G}/foto.jpg`]);
    expect(await falla(`select public.grupo_tablon_publicar($1, 'x', $2, 'image/jpeg', 100)`, [G, `${G2}/foto.jpg`])).toContain("adjunto_no_valido");

    await como(U_EVA);
    const t = await q<{ cuerpo: string; fijado: boolean; coach_nombre: string }>(`select * from public.grupo_tablon_leer()`);
    expect(t.map((x) => [x.cuerpo, x.fijado, x.coach_nombre])).toEqual([
      ["Sábado, salida larga", true, "Borja"],
      ["", false, "Borja"],
    ]);
    expect(await falla(`select public.grupo_tablon_publicar($1, 'hola')`, [G])).toContain("solo_entrenador");
    await como(U_OTRO);
    expect((await q(`select * from public.grupo_tablon_leer()`)).length).toBe(0);
    expect(await falla(`select * from public.grupo_tablon_leer($1)`, [G])).toContain("sin_grupo");

    await como(COACH2);
    expect(await falla(`select public.grupo_tablon_borrar($1)`, [id])).toContain("solo_entrenador");
    await como(COACH);
    expect((await q<{ p: string }>(`select public.grupo_tablon_borrar($1) as p`, [conFoto]))[0]!.p).toBe(`${G}/foto.jpg`);
    expect((await q<{ b: boolean }>(`select public.grupo_tablon_fijar($1, false) as b`, [id]))[0]!.b).toBe(true);
  });

  it("los destinos del tablón: los miembros del grupo, solo para su entrenador", async () => {
    await como(COACH);
    const d = await q<{ endpoint: string }>(`select * from public.grupo_push_destinos_grupo($1)`, [G]);
    expect(d.map((x) => x.endpoint).sort()).toEqual(["https://push/ana", "https://push/luis"]);
    await como(COACH2);
    expect(await q(`select * from public.grupo_push_destinos_grupo($1)`, [G])).toEqual([]);
  });
});

describe("insignias (cron con secreto)", () => {
  it("sin el secreto, nada", async () => {
    await como(null);
    expect(await falla(`select * from public.grupo_estadisticas_para_insignias('mal')`)).toContain("unauthorized");
    expect(await falla(`select * from public.grupo_otorgar_insignias('mal', '[]')`)).toContain("unauthorized");
  });

  it("estadísticas por atleta con sus semanas, meses, récords y lo ganado", async () => {
    await como(null);
    const filas = await q<{ athlete_id: string; group_id: string; semanas: Array<Record<string, unknown>>; meses: unknown[]; records: Array<Record<string, unknown>>; ganadas: unknown[] }>(
      `select * from public.grupo_estadisticas_para_insignias('s3creto-del-grupo', null, 2)`,
    );
    expect(filas.map((f) => f.athlete_id).sort()).toEqual([ANA, LUIS, EVA, NINO, OTRO].sort());
    const ana = filas.find((f) => f.athlete_id === ANA)!;
    expect(ana.group_id).toBe(G);
    expect(ana.semanas).toHaveLength(2);
    expect(ana.semanas[0]).toMatchObject({ semana: SEMANA_PASADA, planificadas: 2, hechas: 2, lesion: false });
    expect(ana.semanas[1]).toMatchObject({ semana: LUNES, planificadas: 3, hechas: 2, nados_hechos: 1, grupo_planificadas: 7, grupo_hechas: 5 });
    // Récords: la carrera de Garmin (no la de Strava) y el nado.
    expect(ana.records.map((r) => [r.deporte, r.metros])).toEqual(expect.arrayContaining([["carrera", 10200], ["natacion", 2510]]));
    expect(ana.records.some((r) => r.metros === 5000)).toBe(false);
  });

  it("otorga solo lo nuevo y lo devuelve; el feed enseña la de quien comparte insignias", async () => {
    await como(null);
    const lote = JSON.stringify([
      { athlete_id: ANA, clave: "primera_distancia", periodo: "carrera-10000", detalle: { metros: 10000 } },
      { athlete_id: LUIS, clave: "semana_cumplida", periodo: "2026-W45" },
    ]);
    const nuevas = await q<{ clave: string }>(`select * from public.grupo_otorgar_insignias('s3creto-del-grupo', $1::jsonb)`, [lote]);
    expect(nuevas).toHaveLength(2);
    expect(await q(`select * from public.grupo_otorgar_insignias('s3creto-del-grupo', $1::jsonb)`, [lote])).toEqual([]);
    expect(
      await falla(`select * from public.grupo_otorgar_insignias('s3creto-del-grupo', $1::jsonb)`, [JSON.stringify([{ athlete_id: ANA, clave: "inventada", periodo: "x" }])]),
    ).toMatch(/check/i);

    await como(U_LUIS);
    const feed = await q<Fila>(`select * from public.grupo_feed()`);
    const insignias = feed.filter((f) => f.item_tipo === "insignia");
    expect(insignias.map((f) => [f.nombre, f.insignia_clave])).toEqual([["Ana G.", "primera_distancia"]]); // la de Luis no: no comparte insignias
  });

  it("el atleta lee SUS estadísticas y su vitrina, pero no puede darse insignias", async () => {
    await como(U_ANA);
    const mias = await q<{ athlete_id: string }>(`select * from public.grupo_mis_estadisticas_para_insignias(null, 1)`);
    expect(mias.map((m) => m.athlete_id)).toEqual([ANA]);
    const vitrina = await q<{ clave: string }>(`select * from public.grupo_insignias_de()`);
    expect(vitrina.map((v) => v.clave)).toEqual(["primera_distancia"]);
    expect((await q(`select * from public.grupo_insignias_de($1)`, [LUIS])).length).toBe(0);
    expect(await falla(`select * from public.grupo_otorgar_insignias(null, '[]')`)).toContain("unauthorized");
  });

  it("destinos del cron con secreto", async () => {
    await como(null);
    const d = await q<{ endpoint: string }>(`select * from public.grupo_push_destinos_cron('s3creto-del-grupo', $1::uuid[])`, [[ANA]]);
    expect(d.map((x) => x.endpoint)).toEqual(["https://push/ana"]);
  });
});

describe("permisos", () => {
  it("anon no ejecuta las RPC del grupo; authenticated sí", async () => {
    await como(U_ANA);
    await db.exec(`grant usage on schema public to anon, authenticated`);
    await db.exec(`set role anon`);
    const err = await falla(`select * from public.grupo_feed()`);
    await db.exec(`reset role`);
    expect(err).toMatch(/permission denied/i);
    await db.exec(`set role authenticated`);
    const filas = await q(`select * from public.grupo_feed()`);
    await db.exec(`reset role`);
    expect(filas.length).toBeGreaterThan(0);
  });

  it("las tablas no se escriben directamente", async () => {
    await db.exec(`set role authenticated`);
    const err = await falla(`insert into public.grupo_aplausos (item_tipo, item_id, autor_athlete_id, dueno_athlete_id, group_id) values ('sesion', 'x', '${LUIS}', '${ANA}', '${G}')`);
    await db.exec(`reset role`);
    expect(err).toMatch(/permission denied/i);
  });
});
