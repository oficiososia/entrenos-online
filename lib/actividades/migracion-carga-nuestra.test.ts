// @vitest-environment node
/**
 * La migración 20261028140000_carga_nuestra.sql, ejecutada DE VERDAD sobre
 * PGlite encima de lo que hay en producción el 28-oct (el esquema mínimo y
 * 20261028120000_casar_actividades_con_libres.sql). Fija la decisión del
 * dueño: la sesión hecha lleva NUESTRO TSS y NUESTRO ECO, y la carga de
 * intervals.icu (`training_load`) no entra en ningún sitio. Y las dos RPC de
 * la carga sin sesión (el cron).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

import { ANA, ESQUEMA, LUIS, MC_ANA } from "./esquema-del-hecho-pglite";

const migracion = (nombre: string) =>
  readFileSync(path.resolve(__dirname, `../../supabase/migrations/${nombre}`), "utf8");
const CASAR = migracion("20261028120000_casar_actividades_con_libres.sql");
const CARGA = migracion("20261028140000_carga_nuestra.sql");

/** Lo que la migración nueva lee además del esquema del hecho. */
const MAS_ESQUEMA = `
create table public.trainingpeaks_activities (id text primary key, athlete_id uuid, tss numeric, if_factor numeric);
create table public.intervals_activity_details (activity_id text primary key, streams jsonb);
create table public.athlete_physiology (athlete_id uuid primary key, ftp_watts integer, threshold_hr integer, max_hr integer, threshold_pace_s_per_km integer, css_swim_s_per_100m integer);
create table public.athlete_physiology_history (athlete_id uuid, valid_from date, ftp_watts integer, threshold_hr integer, max_hr integer, threshold_pace_s_per_km integer, css_swim_s_per_100m integer);
create table public.athlete_physiology_temporadas (athlete_id uuid, desde date, hasta date, ftp_watts integer, threshold_hr integer, max_hr integer, threshold_pace_s_per_km integer, css_swim_s_per_100m integer);
alter table public.intervals_activities add column if_factor numeric;
-- El secreto: aquí, «s3creto».
create or replace function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$
begin
  if p_secret is distinct from 's3creto' then raise exception 'secreto no válido'; end if;
end $$;
`;

let db: PGlite;

async function sesion(campos: Record<string, string | number | null>): Promise<string> {
  const cols = ["microcycle_id", ...Object.keys(campos)];
  const vals = [MC_ANA, ...Object.values(campos)];
  const r = await db.query<{ id: string }>(
    `insert into public.workout_assignments (${cols.join(", ")}) values (${vals.map((_, i) => `$${i + 1}`).join(", ")}) returning id`,
    vals,
  );
  return r.rows[0]!.id;
}

async function actividad(
  id: string,
  c: { tipo: string; inicio: string; min: number; tss?: number | null; eco?: number | null; carga?: number | null; atleta?: string },
): Promise<void> {
  await db.query(
    `insert into public.intervals_activities (id, athlete_id, start_date_local, type, moving_time_s, tss, eco, training_load)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, c.atleta ?? ANA, `${c.inicio}+00`, c.tipo, c.min * 60, c.tss ?? null, c.eco ?? null, c.carga ?? null],
  );
}

const asignacion = async (id: string) =>
  (
    await db.query<{ status: string; actual_tss: string | null; actual_tss_source: string | null; actual_eco: string | null }>(
      `select status, actual_tss, actual_tss_source, actual_eco from public.workout_assignments where id = $1`,
      [id],
    )
  ).rows[0]!;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  await db.exec(MAS_ESQUEMA);
  await db.exec(CASAR);
  await db.exec(CARGA);
});

describe("el hecho lleva NUESTRA carga y nunca la de intervals.icu", () => {
  it("la carrera de Gonzalo del 26-oct (training_load 10, sin TSS nuestro): casada y hecha, SIN TSS", async () => {
    const libre = await sesion({ scheduled_date: "2026-10-26", custom_description: "Carrera\n45'Z1", planned_duration_s: 2700 });
    await actividad("i201822434", { tipo: "Run", inicio: "2026-10-26 10:44:41", min: 46, carga: 10 });
    expect(await asignacion(libre)).toMatchObject({ status: "completed", actual_tss: null, actual_tss_source: null, actual_eco: null });
  });

  it("con nuestro TSS y ECO, la sesión los recoge; y cuando llegan después, también", async () => {
    const libre = await sesion({ scheduled_date: "2026-10-26", custom_description: "Carrera\n45'Z1" });
    await actividad("i1", { tipo: "Run", inicio: "2026-10-26 10:44:41", min: 46, carga: 10 });
    await db.exec(`update public.intervals_activities set tss = 34.6, eco = 46 where id = 'i1'`);
    expect(await asignacion(libre)).toMatchObject({ actual_tss: "34.6", actual_tss_source: "actividad", actual_eco: "46" });
    // Que cambie SOLO el ECO también rehace el hecho.
    await db.exec(`update public.intervals_activities set eco = 50 where id = 'i1'`);
    expect((await asignacion(libre)).actual_eco).toBe("50");
  });

  it("cambiar la carga de intervals.icu ya no toca nada", async () => {
    const libre = await sesion({ scheduled_date: "2026-10-26", custom_description: "Carrera\n45'Z1" });
    await actividad("i1", { tipo: "Run", inicio: "2026-10-26 10:44:41", min: 46, tss: 34.6, eco: 46, carga: 10 });
    await db.exec(`update public.intervals_activities set training_load = 99 where id = 'i1'`);
    expect((await asignacion(libre)).actual_tss).toBe("34.6");
  });

  it("quitar la corrección del entrenador devuelve NUESTRO TSS, no la carga de intervals.icu", async () => {
    const libre = await sesion({ scheduled_date: "2026-10-26", custom_description: "Carrera\n45'Z1" });
    await actividad("i1", { tipo: "Run", inicio: "2026-10-26 10:44:41", min: 46, carga: 30 });
    await db.exec(`update public.workout_assignments set actual_tss = 50 where id = '${libre}'`);
    expect(await asignacion(libre)).toMatchObject({ actual_tss: "50", actual_tss_source: "coach" });
    await db.exec(`update public.workout_assignments set actual_tss = null where id = '${libre}'`);
    expect(await asignacion(libre)).toMatchObject({ actual_tss: null, actual_tss_source: null });
  });

  it("soltar la actividad retira también su ECO", async () => {
    const libre = await sesion({ scheduled_date: "2026-10-26", custom_description: "Carrera\n45'Z1" });
    await actividad("i1", { tipo: "Run", inicio: "2026-10-26 10:44:41", min: 46, tss: 34.6, eco: 46 });
    await db.exec(`delete from public.intervals_activities where id = 'i1'`);
    expect(await asignacion(libre)).toMatchObject({ status: "planned", actual_tss: null, actual_eco: null });
  });

  it("`tss_de_actividad` ya no puede devolver la carga de intervals.icu", async () => {
    const r = await db.query<{ v: string | null }>(`select private.tss_de_actividad(null, 10) v`);
    expect(r.rows[0]!.v).toBeNull();
  });
});

describe("la carga sin sesión (el cron): las dos RPC con secreto", () => {
  it("el contexto trae umbrales, fotos, temporadas y SOLO los streams de ese atleta", async () => {
    await db.exec(`insert into public.athlete_physiology values ('${ANA}', 351, 171, 188, 188, 69)`);
    await db.exec(`insert into public.athlete_physiology_history values ('${ANA}', '1900-01-01', null, 171, 188, null, null)`);
    await actividad("i-ana", { tipo: "Run", inicio: "2026-10-26 10:00:00", min: 46 });
    await actividad("i-luis", { tipo: "Run", inicio: "2026-10-26 10:00:00", min: 46, atleta: LUIS });
    await db.exec(`insert into public.intervals_activity_details values ('i-ana', '{"bucket_s":1,"sampled_at_s":[0]}'), ('i-luis', '{"bucket_s":1,"sampled_at_s":[0]}')`);
    const r = await db.query<{ c: Record<string, unknown> }>(
      `select public.icu_traida_contexto_carga('s3creto', '${ANA}', array['i-ana','i-luis']) c`,
    );
    const c = r.rows[0]!.c as { actuales: Record<string, unknown>; fotos: unknown[]; temporadas: unknown[]; streams: Record<string, unknown> };
    expect(c.actuales).toMatchObject({ ftp_watts: 351, threshold_pace_s_per_km: 188 });
    expect(c.fotos).toHaveLength(1);
    expect(c.temporadas).toEqual([]);
    expect(Object.keys(c.streams)).toEqual(["i-ana"]);
  });

  it("guardar la carga solo toca filas de ese atleta, y rehace el hecho", async () => {
    const libre = await sesion({ scheduled_date: "2026-10-26", custom_description: "Carrera\n45'Z1" });
    await actividad("i-ana", { tipo: "Run", inicio: "2026-10-26 10:00:00", min: 46 });
    await actividad("i-luis", { tipo: "Run", inicio: "2026-10-26 10:00:00", min: 46, atleta: LUIS });
    const cargas = JSON.stringify([
      { id: "i-ana", tss: 34.6, if_factor: 0.67, eco: 46, carga_base: "pace·streams", carga_motivo: null },
      { id: "i-luis", tss: 99, if_factor: 1, eco: 99, carga_base: "pace·streams", carga_motivo: null },
    ]);
    const r = await db.query<{ n: number }>(`select public.icu_traida_carga('s3creto', '${ANA}', $1::jsonb) n`, [cargas]);
    expect(r.rows[0]!.n).toBe(1);
    const filas = await db.query<{ id: string; tss: string | null; carga_base: string | null }>(
      `select id, tss, carga_base from public.intervals_activities order by id`,
    );
    expect(filas.rows).toEqual([
      { id: "i-ana", tss: "34.6", carga_base: "pace·streams" },
      { id: "i-luis", tss: null, carga_base: null },
    ]);
    expect(await asignacion(libre)).toMatchObject({ actual_tss: "34.6", actual_eco: "46" });
  });

  it("sin el secreto, nada", async () => {
    await expect(db.query(`select public.icu_traida_carga('otro', '${ANA}', '[]'::jsonb)`)).rejects.toThrow(/secreto/);
    await expect(db.query(`select public.icu_traida_contexto_carga('otro', '${ANA}', '{}')`)).rejects.toThrow(/secreto/);
  });
});
