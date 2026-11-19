// @vitest-environment node
/**
 * La migración de LOS SEGMENTOS (20261119100000_mis_segmentos.sql: las tablas
 * `segmentos` y `segmento_pasos`, sus triggers y sus cuatro funciones)
 * ejecutada DE VERDAD sobre PGlite, encima de la de las trazas
 * (20261118110000) y con el esquema mínimo que tocan. Fija:
 *   · un atleta ve y cambia SOLO sus segmentos; su entrenador los ve y no los
 *     cambia; el entrenador crea los suyos; otro atleta, otro entrenador y
 *     `anon`, nada;
 *   · exactamente un dueño; los topes de la forma; como mucho 100 por atleta;
 *   · los pasos solo entran por una traza de ESE atleta, en un segmento suyo o
 *     de su entrenador y con la versión vigente;
 *   · `segmento_pasos_reemplazar` sustituye, borra con la lista vacía y no
 *     escribe si lo que hay ya es lo mismo;
 *   · cambiar la tolerancia sube la versión y borra los pasos; renombrar, no;
 *   · se borran con la traza, con el segmento y con el atleta;
 *   · la traída sin sesión: solo con el secreto y solo lo de ese atleta;
 *   · pegarla dos veces no rompe nada.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { segmentoConFormaDeFila, type FilaDeSegmento } from "./segmento";

const leer = (nombre: string) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", nombre), "utf8");
const TRAZAS = leer("20261118110000_actividad_trazas.sql");
const MIGRACION = leer("20261119100000_mis_segmentos.sql");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const OTRO_COACH = u(2);
const U_ANA = u(11);
const U_BEA = u(12);
const A_ANA = u(21);
const A_BEA = u(22);
const A_LUIS = u(23); // de OTRO_COACH, sin usuario
const SECRETO = "s3creto";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$
begin
  if p_name <> 'icu_traida' or p_secret is distinct from '${SECRETO}' then
    raise exception 'secreto no válido' using errcode = '42501';
  end if;
end $$;

create table public.profiles (id uuid primary key, role text not null default 'coach');
create function public.fn_is_coach_or_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles p where p.id = (select auth.uid()) and p.role in ('coach', 'admin'))
$$;

create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid);
alter table public.athletes enable row level security;
create policy athletes_propia on public.athletes for select to authenticated
  using (user_id = (select auth.uid()) or coach_id = (select auth.uid()));

create table public.intervals_activities (
  id text primary key, athlete_id uuid not null references public.athletes(id) on delete cascade,
  type text, trainer boolean, start_date timestamptz);
create table public.trainingpeaks_activities (id text primary key, athlete_id uuid not null references public.athletes(id) on delete cascade);
alter table public.intervals_activities enable row level security;
alter table public.trainingpeaks_activities enable row level security;
create policy ia_ver on public.intervals_activities for select to authenticated
  using (athlete_id in (select a.id from public.athletes a));
create policy tp_ver on public.trainingpeaks_activities for select to authenticated
  using (athlete_id in (select a.id from public.athletes a));

grant usage on schema public to authenticated, anon;
grant select on public.athletes, public.intervals_activities, public.trainingpeaks_activities to authenticated;

insert into public.profiles values ('${COACH}', 'coach'), ('${OTRO_COACH}', 'coach'), ('${U_ANA}', 'athlete'), ('${U_BEA}', 'athlete');
insert into public.athletes values
  ('${A_ANA}', '${COACH}', '${U_ANA}'), ('${A_BEA}', '${COACH}', '${U_BEA}'), ('${A_LUIS}', '${OTRO_COACH}', null);
insert into public.intervals_activities values
  ('i100', '${A_ANA}', 'Ride', false, '2026-10-12T08:00:00Z'), ('i101', '${A_ANA}', 'Run', false, '2026-10-13T08:00:00Z'),
  ('i200', '${A_BEA}', 'Ride', false, '2026-10-12T09:00:00Z'), ('i300', '${A_LUIS}', 'Ride', false, '2026-10-12T10:00:00Z');
`;

const TRAZAS_DE_PRUEBA = `
insert into public.actividad_trazas (actividad_id, athlete_id, polilinea, canales, min_lat, min_lon, max_lat, max_lon) values
  ('i100', '${A_ANA}', '_p~iF~ps|U_ulLnnqC', '{"t_s":"?I","d_m":"?g@","mov_s":"?I"}', 40.5, -3.9, 40.8, -3.6),
  ('i101', '${A_ANA}', '_p~iF~ps|U_ulLnnqC', '{"t_s":"?I","d_m":"?g@","mov_s":"?I"}', 40.5, -3.9, 40.8, -3.6),
  ('i200', '${A_BEA}', '_p~iF~ps|U_ulLnnqC', '{"t_s":"?I","d_m":"?g@","mov_s":"?I"}', 40.5, -3.9, 40.8, -3.6),
  ('i300', '${A_LUIS}', '_p~iF~ps|U_ulLnnqC', '{"t_s":"?I","d_m":"?g@","mov_s":"?I"}', 40.5, -3.9, 40.8, -3.6);
`;

let db: PGlite;

async function como(uid: string | null, rol: "authenticated" | "anon" = "authenticated") {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${rol};`);
}
async function deRaiz() {
  await db.exec(`reset role;`);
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

/** Un segmento válido; `extra` cambia columnas. */
function segmento(dueno: { athlete_id?: string; coach_id?: string }, extra: Record<string, unknown> = {}) {
  const fila: Record<string, unknown> = {
    athlete_id: dueno.athlete_id ?? null,
    coach_id: dueno.coach_id ?? null,
    nombre: "Alto del León",
    deporte: "bici",
    tipo: "subida",
    puntos: "_p~iF~ps|U_ulLnnqC",
    alturas: null,
    largo_m: 6900,
    subida_m: 490,
    pendiente_pct: 7.1,
    min_lat: 40.6,
    min_lon: -3.8,
    max_lat: 40.7,
    max_lon: -3.7,
    origen: "actividad",
    origen_ref: "i100",
    ...extra,
  };
  const columnas = Object.keys(fila);
  return {
    sql: `insert into public.segmentos (${columnas.join(", ")}) values (${columnas.map((_, i) => `$${i + 1}`).join(", ")}) returning id, version`,
    params: Object.values(fila),
  };
}
async function crear(dueno: { athlete_id?: string; coach_id?: string }, extra: Record<string, unknown> = {}): Promise<string> {
  const s = segmento(dueno, extra);
  const [fila] = await q<{ id: string }>(s.sql, s.params);
  return fila.id;
}

const paso = (indice: number, duracion: number, extra: Record<string, unknown> = {}) => ({
  indice,
  inicio_at: "2026-10-12T08:20:00Z",
  t_inicio_s: 1200 + indice,
  duracion_s: duracion,
  pausa_s: 0,
  distancia_m: 6900,
  potencia_w: 251,
  np_w: 255,
  fc_media: 158,
  cadencia: 82,
  velocidad_ms: 5.2,
  vam_mh: 1326,
  calidad: "ok",
  ...extra,
});
const REEMPLAZAR = `select public.segmento_pasos_reemplazar($1, $2, $3::jsonb) as n`;
const reemplazar = (segmentoId: string, actividad: string, pasos: unknown[]) => q<{ n: number }>(REEMPLAZAR, [segmentoId, actividad, JSON.stringify(pasos)]);

let segAna: string;
let segBea: string;
let segCoach: string;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(TRAZAS);
  await db.exec(MIGRACION);
  await db.exec(MIGRACION);
  await db.exec(TRAZAS_DE_PRUEBA);
});

describe("segmentos — quién ve y cambia qué", () => {
  it("la atleta crea el suyo y lo ve; la otra atleta, no", async () => {
    await como(U_ANA);
    segAna = await crear({ athlete_id: A_ANA });
    expect((await q(`select id from public.segmentos`)).map((r) => r.id)).toEqual([segAna]);
    await como(U_BEA);
    expect(await q(`select id from public.segmentos`)).toEqual([]);
    segBea = await crear({ athlete_id: A_BEA }, { nombre: "Cuesta del cementerio", deporte: "carrera" });
  });

  it("no se crea a nombre de otro atleta, ni de un entrenador, ni sin dueño, ni con dos", async () => {
    await como(U_BEA);
    const ajeno = segmento({ athlete_id: A_ANA });
    expect(await falla(ajeno.sql, ajeno.params)).toMatch(/row-level security/);
    const deCoach = segmento({ coach_id: COACH });
    expect(await falla(deCoach.sql, deCoach.params)).toMatch(/row-level security/);
    const dos = segmento({ athlete_id: A_BEA, coach_id: COACH });
    expect(await falla(dos.sql, dos.params)).toMatch(/segmentos_un_dueno|row-level security/);
    await deRaiz();
    const ninguno = segmento({});
    expect(await falla(ninguno.sql, ninguno.params)).toMatch(/segmentos_un_dueno/);
  });

  it("el entrenador VE los de sus atletas y no los cambia ni los borra; crea los suyos", async () => {
    await como(COACH);
    expect((await q(`select id from public.segmentos order by nombre`)).map((r) => r.id)).toEqual([segAna, segBea]);
    await q(`update public.segmentos set nombre = 'Cambiado' where id = $1`, [segAna]);
    await q(`delete from public.segmentos where id = $1`, [segAna]);
    expect(await q(`select nombre from public.segmentos where id = $1`, [segAna])).toEqual([{ nombre: "Alto del León" }]);
    segCoach = await crear({ coach_id: COACH }, { nombre: "Puerto del entrenador" });
    // No puede crear uno a nombre de su atleta.
    const deAtleta = segmento({ athlete_id: A_ANA });
    expect(await falla(deAtleta.sql, deAtleta.params)).toMatch(/row-level security/);
  });

  it("un atleta no puede crear como entrenador; otro entrenador y anon no ven nada", async () => {
    await como(U_ANA);
    const comoCoach = segmento({ coach_id: U_ANA });
    expect(await falla(comoCoach.sql, comoCoach.params)).toMatch(/row-level security/);
    // Ni ve el del entrenador (todavía: decisión D2, paso 3).
    expect((await q(`select id from public.segmentos`)).map((r) => r.id)).toEqual([segAna]);

    await como(OTRO_COACH);
    expect(await q(`select id from public.segmentos`)).toEqual([]);
    await q(`update public.segmentos set nombre = 'x' where id = $1`, [segAna]);
    await como(null, "anon");
    expect(await falla(`select 1 from public.segmentos`)).toMatch(/permission denied/);
    expect(await falla(`select 1 from public.segmento_pasos`)).toMatch(/permission denied/);
    expect(await falla(REEMPLAZAR, [segAna, "i100", "[]"])).toMatch(/permission denied/);
  });

  it("la atleta renombra y borra el suyo; `updated_at` lo pone la base", async () => {
    await como(U_ANA);
    const [antes] = await q<{ updated_at: Date }>(`select updated_at from public.segmentos where id = $1`, [segAna]);
    await q(`select pg_sleep(0.01)`);
    await q(`update public.segmentos set nombre = 'Alto del León (N-VI)' where id = $1`, [segAna]);
    const [despues] = await q<{ updated_at: Date; nombre: string; version: number }>(`select updated_at, nombre, version from public.segmentos where id = $1`, [segAna]);
    expect(despues.nombre).toBe("Alto del León (N-VI)");
    expect(despues.version).toBe(1);
    expect(despues.updated_at.getTime()).toBeGreaterThan(antes.updated_at.getTime());
    // No le puede cambiar el dueño.
    expect(await falla(`update public.segmentos set athlete_id = $2 where id = $1`, [segAna, A_BEA])).toMatch(/row-level security/);
    const otro = await crear({ athlete_id: A_ANA }, { nombre: "De usar y tirar" });
    await q(`delete from public.segmentos where id = $1`, [otro]);
    expect(await q(`select 1 from public.segmentos where id = $1`, [otro])).toEqual([]);
  });
});

describe("segmentos — la forma de la fila", () => {
  it("el largo, la tolerancia, la caja, el deporte y el nombre tienen sus topes", async () => {
    await como(U_ANA);
    const mal = async (extra: Record<string, unknown>) => {
      const s = segmento({ athlete_id: A_ANA }, extra);
      return falla(s.sql, s.params);
    };
    expect(await mal({ largo_m: 150 })).toMatch(/largo_m/);
    expect(await mal({ largo_m: 100001 })).toMatch(/largo_m/);
    expect(await mal({ tolerancia_m: 10 })).toMatch(/tolerancia_m/);
    expect(await mal({ tolerancia_m: 80 })).toMatch(/tolerancia_m/);
    expect(await mal({ min_lat: 41, max_lat: 40 })).toMatch(/segmentos_caja_ordenada/);
    expect(await mal({ deporte: "natacion" })).toMatch(/deporte/);
    expect(await mal({ tipo: "puerto" })).toMatch(/tipo/);
    expect(await mal({ origen: "strava" })).toMatch(/origen/);
    expect(await mal({ nombre: "   " })).toMatch(/nombre/);
    expect(await mal({ pendiente_pct: 55 })).toMatch(/pendiente_pct|numeric field overflow/);
    expect(await mal({ alturas: [600] })).toMatch(/alturas/);
  });

  it("como mucho 100 por atleta", async () => {
    await deRaiz();
    await db.exec(`insert into public.athletes values ('${u(29)}', '${COACH}', null);`);
    await db.exec(`
      insert into public.segmentos (athlete_id, nombre, deporte, puntos, largo_m, min_lat, min_lon, max_lat, max_lon, origen)
      select '${u(29)}', 'S' || g, 'bici', '_p~iF~ps|U_ulLnnqC', 1000, 40, -4, 41, -3, 'actividad' from generate_series(1, 100) g;`);
    const uno = segmento({ athlete_id: u(29) });
    expect(await falla(uno.sql, uno.params)).toMatch(/Como mucho 100 segmentos/);
    // Se van con el atleta.
    await db.exec(`delete from public.athletes where id = '${u(29)}';`);
    expect(await q(`select 1 from public.segmentos where athlete_id = $1`, [u(29)])).toEqual([]);
  });
});

describe("segmento_pasos — escribirlos y leerlos", () => {
  it("la atleta guarda los pasos de SU actividad por SU segmento y los ve", async () => {
    await como(U_ANA);
    expect(await reemplazar(segAna, "i100", [paso(1, 1330), paso(2, 1264)])).toEqual([{ n: 2 }]);
    const filas = await q(`select indice, duracion_s, athlete_id, segmento_version, calidad from public.segmento_pasos where segmento_id = $1 order by indice`, [segAna]);
    expect(filas).toEqual([
      { indice: 1, duracion_s: 1330, athlete_id: A_ANA, segmento_version: 1, calidad: "ok" },
      { indice: 2, duracion_s: 1264, athlete_id: A_ANA, segmento_version: 1, calidad: "ok" },
    ]);
    // La otra atleta no ve los pasos ni puede escribir en ese segmento ni con esa actividad.
    await como(U_BEA);
    expect(await q(`select 1 from public.segmento_pasos`)).toEqual([]);
    expect(await reemplazar(segAna, "i200", [paso(1, 1000)])).toEqual([{ n: -1 }]);
    expect(await reemplazar(segBea, "i100", [paso(1, 1000)])).toEqual([{ n: -1 }]);
  });

  it("repetir lo mismo no escribe; cambiarlo sustituye; la lista vacía borra", async () => {
    await como(U_ANA);
    const antes = await q<{ id: string }>(`select id from public.segmento_pasos where segmento_id = $1 order by indice`, [segAna]);
    expect(await reemplazar(segAna, "i100", [paso(1, 1330), paso(2, 1264)])).toEqual([{ n: 2 }]);
    expect(await q(`select id from public.segmento_pasos where segmento_id = $1 order by indice`, [segAna])).toEqual(antes);

    expect(await reemplazar(segAna, "i100", [paso(1, 1330), paso(2, 1264, { calidad: "con_pausa", pausa_s: 40 }), paso(3, 1400)])).toEqual([{ n: 3 }]);
    const despues = await q<{ id: string; calidad: string }>(`select id, calidad from public.segmento_pasos where segmento_id = $1 order by indice`, [segAna]);
    expect(despues.map((r) => r.calidad)).toEqual(["ok", "con_pausa", "ok"]);
    expect(despues[0].id).not.toBe(antes[0].id);

    expect(await reemplazar(segAna, "i100", [])).toEqual([{ n: 0 }]);
    expect(await q(`select 1 from public.segmento_pasos where segmento_id = $1`, [segAna])).toEqual([]);
    expect(await falla(REEMPLAZAR, [segAna, "i100", JSON.stringify(Array.from({ length: 51 }, (_, i) => paso(i + 1, 100)))])).toMatch(/50 pasos/);
    expect(await falla(REEMPLAZAR, [segAna, "i100", "{}"])).toMatch(/lista/);
  });

  it("un paso solo entra con una traza de ese atleta, en un segmento suyo y con la versión vigente", async () => {
    await como(U_ANA);
    const INSERTAR = `insert into public.segmento_pasos (segmento_id, segmento_version, athlete_id, actividad_id, indice, inicio_at, t_inicio_s, duracion_s, distancia_m)
      values ($1, $2, $3, $4, 1, now(), 10, 600, 3000)`;
    // La traza es de Bea (y Ana no es Bea).
    expect(await falla(INSERTAR, [segAna, 1, A_ANA, "i200"])).toMatch(/no es de ese atleta/);
    // A nombre de Bea, en el segmento de Ana: lo para el trigger antes que la RLS.
    expect(await falla(INSERTAR, [segAna, 1, A_BEA, "i200"])).toMatch(/ni de su entrenador|row-level security/);
    // Otra versión.
    expect(await falla(INSERTAR, [segAna, 7, A_ANA, "i100"])).toMatch(/hay que volver a medir/);
    // Una actividad sin traza.
    expect(await falla(INSERTAR, [segAna, 1, A_ANA, "i999"])).toMatch(/no es de ese atleta|foreign key/);
    await deRaiz();
    // El segmento es de Bea: ni saltándose la RLS entra un paso de Ana.
    expect(await falla(INSERTAR, [segBea, 1, A_ANA, "i100"])).toMatch(/ni de su entrenador/);
    // El del entrenador de Ana sí vale para Ana, y no para Luis (otro entrenador).
    await q(INSERTAR, [segCoach, 1, A_ANA, "i101"]);
    expect(await falla(INSERTAR, [segCoach, 1, A_LUIS, "i300"])).toMatch(/ni de su entrenador/);
    await db.exec(`delete from public.segmento_pasos where segmento_id = '${segCoach}';`);
  });

  it("el entrenador ve los pasos de sus atletas y puede medirlos; otro entrenador, no", async () => {
    await como(U_ANA);
    await reemplazar(segAna, "i100", [paso(1, 1330)]);
    await como(COACH);
    expect(await q(`select athlete_id, duracion_s from public.segmento_pasos`)).toEqual([{ athlete_id: A_ANA, duracion_s: 1330 }]);
    expect(await reemplazar(segAna, "i101", [paso(1, 1500)])).toEqual([{ n: 1 }]);
    // Sus atletas, por SU segmento.
    expect(await reemplazar(segCoach, "i200", [paso(1, 900)])).toEqual([{ n: 1 }]);
    await como(OTRO_COACH);
    expect(await q(`select 1 from public.segmento_pasos`)).toEqual([]);
    expect(await reemplazar(segAna, "i100", [])).toEqual([{ n: -1 }]);
    // La atleta ve SU paso en el segmento del entrenador aunque aún no vea el segmento.
    await como(U_BEA);
    expect(await q(`select segmento_id, duracion_s from public.segmento_pasos`)).toEqual([{ segmento_id: segCoach, duracion_s: 900 }]);
  });
});

describe("la versión del segmento", () => {
  it("cambiar la tolerancia sube la versión, borra los pasos y deja la búsqueda a medias; renombrar, no", async () => {
    await como(U_ANA);
    await q(`update public.segmentos set buscado_at = now(), nombre = 'Alto del León' where id = $1`, [segAna]);
    expect((await q(`select 1 from public.segmento_pasos where segmento_id = $1`, [segAna])).length).toBe(2);
    expect(await q(`select version, buscado_at is not null as buscado from public.segmentos where id = $1`, [segAna])).toEqual([{ version: 1, buscado: true }]);

    await q(`update public.segmentos set tolerancia_m = 40 where id = $1`, [segAna]);
    expect(await q(`select version, buscado_at is not null as buscado from public.segmentos where id = $1`, [segAna])).toEqual([{ version: 2, buscado: false }]);
    expect(await q(`select 1 from public.segmento_pasos where segmento_id = $1`, [segAna])).toEqual([]);
    // La versión no se pone a mano.
    await q(`update public.segmentos set version = 9 where id = $1`, [segAna]);
    expect(await q(`select version from public.segmentos where id = $1`, [segAna])).toEqual([{ version: 2 }]);
    // Los pasos nuevos llevan la versión nueva.
    await reemplazar(segAna, "i100", [paso(1, 1300)]);
    expect(await q(`select segmento_version from public.segmento_pasos where segmento_id = $1`, [segAna])).toEqual([{ segmento_version: 2 }]);
  });

  it("los pasos se van con la traza y con el segmento", async () => {
    await como(U_ANA);
    await q(`delete from public.actividad_trazas where actividad_id = 'i100'`);
    expect(await q(`select 1 from public.segmento_pasos where segmento_id = $1`, [segAna])).toEqual([]);
    await deRaiz();
    await db.exec(`insert into public.actividad_trazas (actividad_id, athlete_id, polilinea, canales, min_lat, min_lon, max_lat, max_lon)
      values ('i100', '${A_ANA}', '_p~iF~ps|U_ulLnnqC', '{"t_s":"?I","d_m":"?g@","mov_s":"?I"}', 40.5, -3.9, 40.8, -3.6);`);
    await como(U_BEA);
    await reemplazar(segBea, "i200", [paso(1, 222)]);
    await q(`delete from public.segmentos where id = $1`, [segBea]);
    expect(await q(`select 1 from public.segmento_pasos where duracion_s = 222`)).toEqual([]);
  });
});

describe("la traída sin sesión", () => {
  it("sin el secreto no hay nada", async () => {
    await como(null, "anon");
    expect(await falla(`select public.icu_traida_segmentos('otro', $1)`, [A_ANA])).toMatch(/secreto no válido/);
    expect(await falla(`select public.icu_traida_trazas_recientes('otro', $1, now() - interval '2 days')`, [A_ANA])).toMatch(/secreto no válido/);
    expect(await falla(`select public.icu_traida_pasos('otro', $1, $2, 'i100', '[]'::jsonb)`, [A_ANA, segAna])).toMatch(/secreto no válido/);
  });

  it("los segmentos que le tocan: los suyos y los de su entrenador, sin los archivados ni los de otros", async () => {
    await como(U_ANA);
    const archivado = await crear({ athlete_id: A_ANA }, { nombre: "Archivado", archivado_at: "2026-11-01T00:00:00Z" });
    await como(null, "anon");
    const [{ s }] = await q<{ s: Array<{ id: string; puntos: string; tolerancia_m: number; version: number; alturas?: unknown }> }>(
      `select public.icu_traida_segmentos($1, $2) as s`,
      [SECRETO, A_ANA],
    );
    expect(s.map((x) => x.id).sort()).toEqual([segAna, segCoach].sort());
    expect(s.map((x) => x.id)).not.toContain(archivado);
    const suyo = s.find((x) => x.id === segAna)!;
    expect(suyo).toMatchObject({ puntos: "_p~iF~ps|U_ulLnnqC", tolerancia_m: 40, version: 2, deporte: "bici", tipo: "subida", subida_m: 490 });
    expect(suyo.alturas).toBeUndefined();
    // Lo que devuelve es la fila que entiende la app (`segmento.ts`): con ella mide `segmentosSinSesion`.
    expect(segmentoConFormaDeFila(suyo as unknown as FilaDeSegmento)).toMatchObject({ id: segAna, deporte: "bici", tipo: "subida", toleranciaM: 40, subidaM: 490, pendientePct: 7.1 });
    // Luis es de otro entrenador y no tiene ninguno.
    expect(await q(`select public.icu_traida_segmentos($1, $2) as s`, [SECRETO, A_LUIS])).toEqual([{ s: [] }]);
  });

  it("las trazas recientes de ESE atleta, con el deporte y el comienzo de su actividad", async () => {
    await deRaiz();
    await db.exec(`alter table public.actividad_trazas disable trigger actividad_trazas_actualizada;
      update public.actividad_trazas set updated_at = now() - interval '5 days' where actividad_id = 'i101';
      alter table public.actividad_trazas enable trigger actividad_trazas_actualizada;`);
    await como(null, "anon");
    const [{ t }] = await q<{ t: Array<Record<string, unknown>> }>(
      `select public.icu_traida_trazas_recientes($1, $2, now() - interval '2 days') as t`,
      [SECRETO, A_ANA],
    );
    expect(t.map((x) => x.actividad_id)).toEqual(["i100"]);
    expect(t[0]).toMatchObject({ tipo: "Ride", rodillo: false, version: 1, polilinea: "_p~iF~ps|U_ulLnnqC", min_lat: 40.5 });
    expect(new Date(t[0].inicio as string).toISOString()).toBe("2026-10-12T08:00:00.000Z");
    expect((t[0].canales as Record<string, string>).t_s).toBe("?I");
  });

  it("guarda los pasos de ese atleta en un segmento que le toca, y nada de otro", async () => {
    await como(null, "anon");
    const PASOS = `select public.icu_traida_pasos($1, $2, $3, $4, $5::jsonb) as n`;
    expect(await q(PASOS, [SECRETO, A_ANA, segAna, "i100", JSON.stringify([paso(1, 1290)])])).toEqual([{ n: 1 }]);
    // El del entrenador le toca a Ana.
    expect(await q(PASOS, [SECRETO, A_ANA, segCoach, "i100", JSON.stringify([paso(1, 880), paso(2, 870)])])).toEqual([{ n: 2 }]);
    // La actividad es de Bea; el segmento de Ana no le toca a Bea; Luis no es de ese entrenador.
    expect(await q(PASOS, [SECRETO, A_ANA, segAna, "i200", JSON.stringify([paso(1, 1)])])).toEqual([{ n: -1 }]);
    expect(await q(PASOS, [SECRETO, A_BEA, segAna, "i200", JSON.stringify([paso(1, 1)])])).toEqual([{ n: -1 }]);
    expect(await q(PASOS, [SECRETO, A_LUIS, segCoach, "i300", JSON.stringify([paso(1, 1)])])).toEqual([{ n: -1 }]);
    await como(U_ANA);
    expect(await q(`select segmento_id, indice, duracion_s from public.segmento_pasos where actividad_id = 'i100' order by duracion_s`)).toEqual([
      { segmento_id: segCoach, indice: 2, duracion_s: 870 },
      { segmento_id: segCoach, indice: 1, duracion_s: 880 },
      { segmento_id: segAna, indice: 1, duracion_s: 1290 },
    ]);
  });
});

describe("la forma de lo creado", () => {
  it("los índices y las ocho policies de cada tabla existen", async () => {
    await deRaiz();
    const indices = (await q<{ indexname: string }>(`select indexname from pg_indexes where tablename in ('segmentos', 'segmento_pasos')`)).map((i) => i.indexname);
    for (const i of ["segmentos_del_atleta", "segmentos_del_entrenador", "segmento_pasos_del_segmento", "segmento_pasos_de_la_actividad", "segmento_pasos_del_atleta", "segmento_pasos_unico"]) {
      expect(indices).toContain(i);
    }
    const policies = await q<{ tablename: string; n: number }>(
      `select tablename, count(*)::int as n from pg_policies where tablename in ('segmentos', 'segmento_pasos') group by 1 order by 1`,
    );
    expect(policies).toEqual([{ tablename: "segmento_pasos", n: 8 }, { tablename: "segmentos", n: 8 }]);
    // Ninguna nombra grupos.
    const textos = await q<{ t: string }>(`select coalesce(qual, '') || coalesce(with_check, '') as t from pg_policies where tablename in ('segmentos', 'segmento_pasos')`);
    for (const { t } of textos) expect(t).not.toMatch(/grupo|group/i);
  });
});
