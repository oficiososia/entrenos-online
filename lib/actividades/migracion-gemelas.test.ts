// @vitest-environment node
/**
 * La migración 20261228160000_gemelas_una_vez.sql (SIN APLICAR) ejecutada DE
 * VERDAD sobre PGlite, encima de las del «hecho» (casar y carga nuestra): la
 * salida que el atleta subió a mano y la que intervals.icu trajo después son UNA
 * en la sesión del plan. Y que la regla de la base es la de `emparejarSubidas`.
 * La parte del grupo: lib/grupo-social/migracion-gemelas-en-el-grupo.test.ts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

import { ANA, ESQUEMA, MC_ANA } from "./esquema-del-hecho-pglite";
import { emparejarSubidas, FUENTE_SUBIDA } from "./gemelas";

const leer = (f: string) => readFileSync(path.resolve(__dirname, `../../supabase/migrations/${f}`), "utf8").replace(/\r\n/g, "\n");
const GEMELAS = leer("20261228160000_gemelas_una_vez.sql");
const REVERTIR = leer("REVERTIR_NO_APLICADA_gemelas_una_vez.sql");
/** La familia del deporte, tal cual está en su migración. */
const FAMILIA = leer("20261108150000_metas_con_trainingpeaks.sql").match(
  /create or replace function private\.grupo_familia_deporte[\s\S]*?\n\$\$;/,
)![0];

const MAS_ESQUEMA = `
create table public.trainingpeaks_activities (id text primary key, athlete_id uuid, tss numeric, if_factor numeric);
create table public.intervals_activity_details (activity_id text primary key, streams jsonb);
create table public.athlete_physiology (athlete_id uuid primary key, ftp_watts integer, threshold_hr integer, max_hr integer, threshold_pace_s_per_km integer, css_swim_s_per_100m integer);
create table public.athlete_physiology_history (athlete_id uuid, valid_from date, ftp_watts integer, threshold_hr integer, max_hr integer, threshold_pace_s_per_km integer, css_swim_s_per_100m integer);
create table public.athlete_physiology_temporadas (athlete_id uuid, desde date, hasta date, ftp_watts integer, threshold_hr integer, max_hr integer, threshold_pace_s_per_km integer, css_swim_s_per_100m integer);
alter table public.intervals_activities add column if_factor numeric, add column source text, add column start_date timestamptz;
create or replace function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$ begin end $$;
`;

let db: PGlite;

async function carrera(hora: string, minutos: number): Promise<string> {
  const r = await db.query<{ id: string }>(
    `insert into public.workout_assignments (microcycle_id, scheduled_date, scheduled_time, workout_id, planned_duration_s)
     values ($1, '2026-12-20', $2, 100, $3) returning id`,
    [MC_ANA, hora, minutos * 60],
  );
  return r.rows[0]!.id;
}
interface Alta {
  source?: string;
  inicio?: string;
  seg?: number;
  tss?: number | null;
  sesion?: string | null;
  manual?: boolean;
}
async function llega(id: string, c: Alta = {}) {
  await db.query(
    `insert into public.intervals_activities (id, athlete_id, source, start_date_local, type, moving_time_s, elapsed_time_s, tss, eco, matched_assignment_id, manual_pair)
     values ($1, $2, $3, $4, 'Run', $5, $5, $6, $6, $7, $8)`,
    [id, ANA, c.source ?? "GARMIN_CONNECT", c.inicio ?? "2026-12-20 08:00:00+00", c.seg ?? 3600, c.tss ?? null, c.sesion ?? null, c.manual ?? false],
  );
}
const SUBIDA = "i8052707780070870";
const sube = (c: Alta = {}) => llega(SUBIDA, { source: FUENTE_SUBIDA, ...c });
const casada = async (id: string) =>
  (await db.query<{ m: string | null }>(`select matched_assignment_id as m from public.intervals_activities where id = $1`, [id])).rows[0]!.m;
const sesion = async (id: string) =>
  (
    await db.query<{ status: string; tss: number | null; eco: number | null }>(
      `select status, actual_tss::float8 as tss, actual_eco::float8 as eco from public.workout_assignments where id = $1`,
      [id],
    )
  ).rows[0]!;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(MAS_ESQUEMA);
  await db.exec(leer("20261028120000_casar_actividades_con_libres.sql"));
  await db.exec(leer("20261028140000_carga_nuestra.sql"));
  await db.exec(FAMILIA);
  // Las funciones del grupo leen tablas que este esquema no tiene: aquí no se llaman.
  await db.exec("set check_function_bodies = off");
}, 60_000);

describe("la sesión del plan, con la salida subida y traída", () => {
  it("ANTES de la migración: el TSS sale doble y la traída se casa con la otra sesión del día", async () => {
    const manana = await carrera("08:00", 60);
    const tarde = await carrera("19:00", 60);
    await sube({ tss: 70 });
    await llega("i90000001", { seg: 3610, tss: 71 });
    expect(await casada(SUBIDA)).toBe(manana);
    expect(await casada("i90000001")).toBe(tarde);
    await db.query(`update public.intervals_activities set matched_assignment_id = $1, manual_pair = true where id = 'i90000001'`, [manana]);
    expect((await sesion(manana)).tss).toBe(141);
  });

  it("DESPUÉS: la traída no coge la otra sesión del día, que sigue pendiente", async () => {
    await db.exec(GEMELAS);
    const manana = await carrera("08:00", 60);
    const tarde = await carrera("19:00", 60);
    await sube({ tss: 70 });
    await llega("i90000001", { seg: 3610, tss: 71 });
    expect(await casada(SUBIDA)).toBe(manana);
    expect(await casada("i90000001")).toBeNull();
    expect((await sesion(tarde)).status).toBe("planned");
    // Y la carrera de la tarde de verdad sí se casa con la suya.
    await llega("i90000002", { inicio: "2026-12-20 19:02:00+00", tss: 50 });
    expect(await casada("i90000002")).toBe(tarde);
  });

  it("DESPUÉS: las dos en la misma sesión cuentan una vez, con la carga de la traída (o la de la subida si falta)", async () => {
    await db.exec(GEMELAS);
    const s = await carrera("08:00", 60);
    await sube({ tss: 70 });
    await llega("i90000001", { seg: 3610, sesion: s, manual: true });
    expect(await sesion(s)).toEqual({ status: "completed", tss: 70, eco: 70 });
    await db.exec(`update public.intervals_activities set tss = 71, eco = 72 where id = 'i90000001'`);
    expect(await sesion(s)).toEqual({ status: "completed", tss: 71, eco: 72 });
    // Dos carreras de verdad en la misma sesión se siguen sumando.
    await llega("i90000002", { inicio: "2026-12-20 09:30:00+00", seg: 1200, tss: 20, sesion: s, manual: true });
    expect((await sesion(s)).tss).toBe(91);
  });

  it("DESPUÉS: la que el atleta descasó a mano no vuelve por la traída", async () => {
    await db.exec(GEMELAS);
    const s = await carrera("08:00", 60);
    await sube({ manual: true });
    await llega("i90000001");
    expect(await casada("i90000001")).toBeNull();
    expect((await sesion(s)).status).toBe("planned");
  });

  it("DESPUÉS: el entrenador (rol authenticated) quita su corrección y vuelve el TSS, una vez", async () => {
    await db.exec(GEMELAS);
    const s = await carrera("08:00", 60);
    await sube({ tss: 70 });
    await llega("i90000001", { seg: 3610, tss: 71, sesion: s, manual: true });
    await db.exec(`grant usage on schema public, auth to authenticated; grant select, update on public.workout_assignments to authenticated`);
    await db.exec(`select set_config('request.jwt.claim.sub', '${ANA}', false); set role authenticated`);
    await db.query(`update public.workout_assignments set actual_tss = 100 where id = $1`, [s]);
    expect((await sesion(s)).tss).toBe(100);
    await db.query(`update public.workout_assignments set actual_tss = null where id = $1`, [s]);
    expect((await sesion(s)).tss).toBe(71);
    await db.exec("reset role");
  });

  it("sin subidas a mano, todo queda igual", async () => {
    await db.exec(GEMELAS);
    const manana = await carrera("08:00", 60);
    const tarde = await carrera("19:00", 60);
    await llega("i90000001", { tss: 70 });
    await llega("i90000002", { inicio: "2026-12-20 08:01:00+00", tss: 71 });
    expect([await casada("i90000001"), await casada("i90000002")]).toEqual([manana, tarde]);
  });

  it("nadie con sesión puede llamar a las funciones nuevas, y el fichero de vuelta atrás deja las de antes", async () => {
    await db.exec(GEMELAS);
    const permisos = await db.query<{ p: boolean }>(
      `select has_function_privilege(r, p.oid, 'execute') as p from pg_proc p, unnest(array['anon','authenticated']) r
        where p.proname in ('actividades_gemelas', 'actividades_repetidas', 'hecho_de_la_sesion')`,
    );
    expect(permisos.rows.map((x) => x.p)).toEqual([false, false, false, false, false, false]);
    await db.exec(REVERTIR);
    const s = await carrera("08:00", 60);
    await sube({ tss: 70 });
    await llega("i90000001", { tss: 71, sesion: s, manual: true });
    expect((await sesion(s)).tss).toBe(141);
    const quedan = await db.query(
      `select 1 from pg_proc where proname in ('actividades_gemelas', 'actividades_repetidas', 'hecho_de_la_sesion') or (proname = 'trg_hecho_coherente' and prosecdef)`,
    );
    expect(quedan.rows).toEqual([]);
  });
});

describe("la regla de la base es la de gemelas.ts", () => {
  it("las mismas parejas en 400 salidas al azar, con huecos de datos", async () => {
    await db.exec(GEMELAS);
    await db.exec("alter table public.intervals_activities disable trigger user");
    // Azar repetible (mulberry32).
    let semilla = 20261227;
    const azar = () => {
      semilla = (semilla + 0x6d2b79f5) | 0;
      let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const uno = <T,>(xs: readonly T[]): T => xs[Math.floor(azar() * xs.length)]!;
    const filas = Array.from({ length: 400 }, (_, n) => {
      // Pocos comienzos y pocas duraciones: que haya muchas parejas y empates.
      const t = Date.UTC(2026, 11, 1 + Math.floor(azar() * 12), 8) + Math.round((azar() * 14 - 7) * 60) * 1000;
      const mov = uno([null, 0, 90, 600, 1200, 1230, 3600, 3650, 3790]);
      return {
        id: `i${1000 + n}`,
        athlete_id: ANA,
        source: uno([FUENTE_SUBIDA, "GARMIN_CONNECT", null]),
        type: uno(["Run", "TrailRun", "Ride", "Swim", "Workout", null]),
        start_date_local: new Date(t).toISOString(),
        start_date: azar() < 0.5 ? new Date(t - 3_600_000).toISOString() : null,
        moving_time_s: mov,
        elapsed_time_s: azar() < 0.3 ? null : (mov ?? 600) + Math.floor(azar() * 300),
      };
    });
    await db.query(
      `insert into public.intervals_activities (id, athlete_id, source, type, start_date_local, start_date, moving_time_s, elapsed_time_s)
       select id, athlete_id, source, type, start_date_local, start_date, moving_time_s, elapsed_time_s
         from jsonb_populate_recordset(null::public.intervals_activities, $1::jsonb)`,
      [JSON.stringify(filas)],
    );
    const enBase = await db.query<{ s: string; i: string }>(
      `select subida_id as s, importada_id as i from private.actividades_gemelas(array[$1::uuid], '2026-01-01', '2027-01-01') order by 1`,
      [ANA],
    );
    const enTs = [...emparejarSubidas(filas)].map(([s, i]) => ({ s, i })).sort((a, b) => a.s.localeCompare(b.s));
    expect(enTs.length).toBeGreaterThan(40);
    expect(enBase.rows).toEqual(enTs);
  });
});
