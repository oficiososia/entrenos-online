// @vitest-environment node
/**
 * La migración que deja al ATLETA VER LOS SEGMENTOS DE SU ENTRENADOR
 * (20261119110000_segmentos_del_entrenador.sql: una función y una policy de
 * lectura) ejecutada DE VERDAD sobre PGlite, encima de la de las trazas
 * (20261118110000) y la de los segmentos (20261119100000). Fija:
 *   · antes de ella, el atleta no ve el segmento de su entrenador; después, sí;
 *   · ve los de SU entrenador y no los de otro; un atleta de otro entrenador,
 *     tampoco los de este; `anon`, nada;
 *   · no puede cambiarlo, archivarlo ni borrarlo, ni crear uno a su nombre;
 *   · cada atleta sigue viendo SOLO sus pasos en él (nunca los de otro);
 *   · con su sesión puede medir SU actividad en ese segmento;
 *   · no trae ni un borrado y pegarla dos veces no rompe nada.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const leer = (nombre: string) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", nombre), "utf8");
const TRAZAS = leer("20261118110000_actividad_trazas.sql");
const SEGMENTOS = leer("20261119100000_mis_segmentos.sql");
const MIGRACION = leer("20261119110000_segmentos_del_entrenador.sql");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const OTRO_COACH = u(2);
const U_ANA = u(11);
const U_BEA = u(12);
const U_LUIS = u(13);
const A_ANA = u(21);
const A_BEA = u(22);
const A_LUIS = u(23); // de OTRO_COACH

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$
begin
  raise exception 'secreto no válido' using errcode = '42501';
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

insert into public.profiles values
  ('${COACH}', 'coach'), ('${OTRO_COACH}', 'coach'), ('${U_ANA}', 'athlete'), ('${U_BEA}', 'athlete'), ('${U_LUIS}', 'athlete');
insert into public.athletes values
  ('${A_ANA}', '${COACH}', '${U_ANA}'), ('${A_BEA}', '${COACH}', '${U_BEA}'), ('${A_LUIS}', '${OTRO_COACH}', '${U_LUIS}');
insert into public.intervals_activities values
  ('i100', '${A_ANA}', 'Ride', false, '2026-10-12T08:00:00Z'),
  ('i200', '${A_BEA}', 'Ride', false, '2026-10-12T09:00:00Z'),
  ('i300', '${A_LUIS}', 'Ride', false, '2026-10-12T10:00:00Z');
`;

const TRAZAS_DE_PRUEBA = `
insert into public.actividad_trazas (actividad_id, athlete_id, polilinea, canales, min_lat, min_lon, max_lat, max_lon) values
  ('i100', '${A_ANA}', '_p~iF~ps|U_ulLnnqC', '{"t_s":"?I","d_m":"?g@","mov_s":"?I"}', 40.5, -3.9, 40.8, -3.6),
  ('i200', '${A_BEA}', '_p~iF~ps|U_ulLnnqC', '{"t_s":"?I","d_m":"?g@","mov_s":"?I"}', 40.5, -3.9, 40.8, -3.6),
  ('i300', '${A_LUIS}', '_p~iF~ps|U_ulLnnqC', '{"t_s":"?I","d_m":"?g@","mov_s":"?I"}', 40.5, -3.9, 40.8, -3.6);
`;

let db: PGlite;

async function como(uid: string | null, rol: "authenticated" | "anon" = "authenticated") {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${rol};`);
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

const CREAR = `insert into public.segmentos
  (athlete_id, coach_id, nombre, deporte, tipo, puntos, largo_m, subida_m, pendiente_pct, min_lat, min_lon, max_lat, max_lon, origen)
  values ($1, $2, $3, 'bici', 'subida', '_p~iF~ps|U_ulLnnqC', 6900, 490, 7.1, 40.6, -3.8, 40.7, -3.7, 'actividad') returning id`;
const crear = async (athleteId: string | null, coachId: string | null, nombre: string) => (await q<{ id: string }>(CREAR, [athleteId, coachId, nombre]))[0].id;

const paso = (duracion: number) => ({
  indice: 1,
  inicio_at: "2026-10-12T08:20:00Z",
  t_inicio_s: 1200,
  duracion_s: duracion,
  pausa_s: 0,
  distancia_m: 6900,
  calidad: "ok",
});
const reemplazar = (segmentoId: string, actividad: string, pasos: unknown[]) =>
  q<{ n: number }>(`select public.segmento_pasos_reemplazar($1, $2, $3::jsonb) as n`, [segmentoId, actividad, JSON.stringify(pasos)]);
const nombres = async () => (await q<{ nombre: string }>(`select nombre from public.segmentos order by nombre`)).map((r) => r.nombre);

let segCoach: string;
let segOtro: string;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(TRAZAS);
  await db.exec(SEGMENTOS);
  await db.exec(TRAZAS_DE_PRUEBA);
  await como(COACH);
  segCoach = await crear(null, COACH, "Puerto del entrenador");
  await como(OTRO_COACH);
  segOtro = await crear(null, OTRO_COACH, "Cuesta del otro");
  await como(U_ANA);
  await crear(A_ANA, null, "El de Ana");
});

describe("antes de la migración", () => {
  it("la atleta no ve el segmento de su entrenador", async () => {
    await como(U_ANA);
    expect(await nombres()).toEqual(["El de Ana"]);
  });
});

describe("el atleta ve los segmentos de su entrenador", () => {
  beforeAll(async () => {
    await db.exec(`reset role;`);
    await db.exec(MIGRACION);
    await db.exec(MIGRACION);
  });

  it("ve los suyos y los de SU entrenador; no los de otro entrenador ni los de otra atleta", async () => {
    await como(U_ANA);
    expect(await nombres()).toEqual(["El de Ana", "Puerto del entrenador"]);
    await como(U_BEA);
    expect(await nombres()).toEqual(["Puerto del entrenador"]);
    await como(U_LUIS);
    expect(await nombres()).toEqual(["Cuesta del otro"]);
  });

  it("anon no ve nada y quien no es atleta de nadie, tampoco", async () => {
    await como(null, "anon");
    expect(await falla(`select id from public.segmentos`)).toMatch(/permission denied/);
    await como(u(99));
    expect(await nombres()).toEqual([]);
  });

  it("el entrenador sigue viendo los suyos y los de sus atletas", async () => {
    await como(COACH);
    expect(await nombres()).toEqual(["El de Ana", "Puerto del entrenador"]);
  });

  it("no puede renombrarlo, archivarlo ni borrarlo, ni crear uno a nombre de su entrenador", async () => {
    await como(U_ANA);
    await q(`update public.segmentos set nombre = 'Mío' where id = $1`, [segCoach]);
    await q(`update public.segmentos set archivado_at = now() where id = $1`, [segCoach]);
    await q(`delete from public.segmentos where id = $1`, [segCoach]);
    expect(await q(`select nombre, archivado_at from public.segmentos where id = $1`, [segCoach])).toEqual([
      { nombre: "Puerto del entrenador", archivado_at: null },
    ]);
    expect(await falla(CREAR, [null, COACH, "A su nombre"])).toMatch(/row-level security/);
  });

  it("cada atleta mide SU actividad en él y ve SOLO sus pasos", async () => {
    await como(U_ANA);
    expect(await reemplazar(segCoach, "i100", [paso(1290)])).toEqual([{ n: 1 }]);
    // La actividad de Bea no la ve Ana; el segmento del otro entrenador, tampoco.
    expect(await reemplazar(segCoach, "i200", [paso(1)])).toEqual([{ n: -1 }]);
    expect(await reemplazar(segOtro, "i100", [paso(1)])).toEqual([{ n: -1 }]);
    await como(U_BEA);
    expect(await reemplazar(segCoach, "i200", [paso(1340)])).toEqual([{ n: 1 }]);
    expect(await q(`select actividad_id, duracion_s from public.segmento_pasos`)).toEqual([{ actividad_id: "i200", duracion_s: 1340 }]);
    await como(U_ANA);
    expect(await q(`select actividad_id, duracion_s from public.segmento_pasos`)).toEqual([{ actividad_id: "i100", duracion_s: 1290 }]);
    // Su entrenador ve los de las dos.
    await como(COACH);
    expect((await q(`select actividad_id from public.segmento_pasos order by actividad_id`)).map((r) => r.actividad_id)).toEqual(["i100", "i200"]);
  });

  it("es una función y una policy de lectura, sin nombrar grupos", async () => {
    await db.exec(`reset role;`);
    const policies = await q<{ policyname: string; cmd: string; qual: string }>(
      `select policyname, cmd, qual from pg_policies where tablename = 'segmentos' and policyname = 'segmentos_athlete_select_del_entrenador'`,
    );
    expect(policies).toHaveLength(1);
    expect(policies[0].cmd).toBe("SELECT");
    expect(policies[0].qual).not.toMatch(/grupo|group/i);
    expect(await q(`select count(*)::int as n from pg_policies where tablename = 'segmentos'`)).toEqual([{ n: 9 }]);
    expect(await q(`select count(*)::int as n from pg_policies where tablename = 'segmento_pasos'`)).toEqual([{ n: 8 }]);
  });
});

describe("el texto de la migración", () => {
  it("solo crea: ni un borrado de objetos ni de filas (vale por el MCP de Supabase)", () => {
    const sinComentarios = MIGRACION.split("\n")
      .filter((l) => !l.trimStart().startsWith("--"))
      .join("\n");
    expect(sinComentarios).not.toMatch(/\bdrop\b/i);
    expect(sinComentarios).not.toMatch(/\bdelete\b/i);
    expect(sinComentarios).not.toMatch(/\btruncate\b/i);
    expect(sinComentarios).not.toMatch(/\balter\s+table\b/i);
  });
});
