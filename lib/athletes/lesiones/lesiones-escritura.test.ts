// @vitest-environment node
/**
 * La gestión de lesiones contra un Postgres DE VERDAD (PGlite):
 *  · la migración 20261022120000_gestion_de_lesiones.sql sobre la tabla de
 *    lesiones que había (20260803165059): migra cada fila a UNA etapa con sus
 *    restricciones de hoy, es idempotente, sus CHECK y su RLS (el entrenador
 *    todo, el atleta lee sus etapas, otro entrenador nada);
 *  · y lo que lo que hoy respeta la lesión SALE IGUAL con la fila migrada
 *    (no-regresión: `parseRestrictions` sobre la fila vieja y sobre la migrada);
 *  · las escrituras (`lesiones-escritura.ts`): guardar con etapas, pasar de
 *    etapa, dar el alta y decidir una carrera con su efecto;
 *  · y la migración aparte 20261022120100 que retira `restrictions`.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, bdEnMemoria, clienteDe } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { parseRestrictions, type AthleteInjuryRow } from "@/lib/athletes/injuries";
import { leerLesionesConEtapas } from "@/lib/athletes/injuries-queries";
import { etapaDesdeEstado } from "./etapas";
import { actualizarLesion, crearLesion, darElAltaGuardada, decidirCarrera, pasarDeEtapaGuardada, type EtapaAGuardar } from "./lesiones-escritura";

vi.setConfig(TIEMPOS_PGLITE);

const leer = (f: string) => readFileSync(path.resolve(__dirname, `../../../supabase/migrations/${f}`), "utf8");
const FICHA = leer("20260803165059_athlete_injuries_ficha.sql");
const MIGRACION = leer("20261022120000_gestion_de_lesiones.sql");
const RETIRA = leer("20261022120100_lesiones_retira_restrictions.sql");

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const OTRO = "00000000-0000-0000-0000-00000000c0ad";
const ANA_USER = "00000000-0000-0000-0000-0000000000a1";
const ANA = "10000000-0000-0000-0000-000000000001";
const INJ_ACTIVA = "20000000-0000-0000-0000-000000000001";
const INJ_RECUP = "20000000-0000-0000-0000-000000000002";
const INJ_HIST = "20000000-0000-0000-0000-000000000003";
const CARRERA = "30000000-0000-0000-0000-000000000001";

const ESQUEMA = `
create role anon; create role authenticated;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;
create or replace function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid);
create table public.athlete_discipline_levels (athlete_id uuid, discipline_id int);
create or replace function public.fn_athlete_managed_by_coach(p_athlete_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p_athlete_id and a.coach_id = (select auth.uid()));
$$;
create or replace function public.fn_athlete_is_self(p_athlete_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes a where a.id = p_athlete_id and a.user_id = (select auth.uid()));
$$;
grant execute on function public.fn_athlete_managed_by_coach(uuid), public.fn_athlete_is_self(uuid) to authenticated;
create table public.workout_families (id uuid primary key, name text, discipline_id int);
create table public.carreras (id uuid primary key, nombre text not null, fecha date not null);
create table public.athlete_goal_events (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid, group_id uuid, periodization_id uuid,
  carrera_id uuid not null references public.carreras(id),
  name text not null, event_date date not null, priority text not null,
  participa boolean not null default true, created_by uuid
);
create table public.workout_assignments (id uuid primary key);
create table public.group_plan_slots (id uuid primary key);
create table public.group_slot_overrides (id uuid primary key);
create table public.group_plan_applications (id uuid primary key);
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
insert into auth.users values ('${COACH}'), ('${OTRO}'), ('${ANA_USER}');
insert into public.athletes values ('${ANA}', '${COACH}', '${ANA_USER}');
insert into public.carreras values ('${CARRERA}', 'Media de Sevilla', '2026-11-15');
`;

/** Las tres lesiones como las dejaba el modelo viejo (estado + una lista). */
const FILAS_VIEJAS = `
insert into public.athlete_injuries (id, athlete_id, body_zone, side, status, restrictions, started_on, resolved_on, title)
values
  ('${INJ_ACTIVA}', '${ANA}', 'rodilla', 'der', 'activa', '{sin:carrera,sin_cuestas}', '2026-10-01', null, 'Rotuliana'),
  ('${INJ_RECUP}', '${ANA}', 'gemelo_soleo', null, 'recuperandose', '{tope_zona:carrera:Z2}', '2026-09-01', null, null),
  ('${INJ_HIST}', '${ANA}', 'hombro', 'izq', 'historica', '{sin:natacion}', '2026-01-01', '2026-03-01', null);
`;

function base(conMigracion = true): Promise<PGlite> {
  return bdEnMemoria([ESQUEMA, FICHA, FILAS_VIEJAS, ...(conMigracion ? [MIGRACION] : [])].join("\n"));
}

async function como(db: PGlite, sub: string | null): Promise<void> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false); ${sub ? "set role authenticated;" : ""}`);
}

const HOY = "2026-10-22";

describe("migración 20261022120000 · gestión de lesiones", () => {
  it("cada lesión vieja pasa a UNA etapa con sus restricciones de hoy (activa → aguda; recuperándose → vuelta con todo solo aviso; histórica → alta)", async () => {
    const db = await base();
    const r = await db.query<{ injury_id: string; orden: number; etapa: string; restrictions: string[]; solo_aviso: string[]; inicio_previsto: string; fin_previsto: string | null }>(
      "select injury_id, orden, etapa, restrictions, solo_aviso, inicio_previsto, fin_previsto from public.injury_stages order by injury_id",
    );
    expect(r.rows).toEqual([
      { injury_id: INJ_ACTIVA, orden: 1, etapa: "aguda", restrictions: ["sin:carrera", "sin_cuestas"], solo_aviso: [], inicio_previsto: "2026-10-01", fin_previsto: null },
      { injury_id: INJ_RECUP, orden: 1, etapa: "vuelta", restrictions: ["tope_zona:carrera:Z2"], solo_aviso: ["tope_zona:carrera:Z2"], inicio_previsto: "2026-09-01", fin_previsto: null },
      { injury_id: INJ_HIST, orden: 1, etapa: "alta", restrictions: ["sin:natacion"], solo_aviso: [], inicio_previsto: "2026-01-01", fin_previsto: "2026-03-01" },
    ]);
    const a = await db.query<{ n: number }>("select count(*)::int n from public.athlete_injuries where etapa_actual_id is null");
    expect(a.rows[0]!.n).toBe(0);
  });

  it("es idempotente (y sin `drop`)", async () => {
    const db = await base();
    await db.exec(MIGRACION);
    const r = await db.query<{ n: number }>("select count(*)::int n from public.injury_stages");
    expect(r.rows[0]!.n).toBe(3);
    const sinComentarios = MIGRACION.split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n");
    expect(sinComentarios).not.toMatch(/\bdrop\b/i);
  });

  it("NO-REGRESIÓN: lo que imponía la lesión vieja lo impone igual la migrada", async () => {
    const db = await base();
    const viejas = await db.query<AthleteInjuryRow & { restrictions: string[] }>(
      "select id, athlete_id, body_zone, side, status, severity, title, notes, restrictions, started_on, resolved_on, source, created_at, updated_at from public.athlete_injuries",
    );
    // Como las leía el modelo viejo: UNA lista por lesión, con la regla de entonces.
    const comoAntes = parseRestrictions(
      viejas.rows.map((v) => ({ ...v, etapas: [etapaDesdeEstado({ id: `${v.id}-x`, injuryId: v.id, status: v.status, started_on: v.started_on, resolved_on: v.resolved_on, restrictions: v.restrictions })] })),
      null,
    );
    const migradas = await leerLesionesConEtapas(clienteDe(db), (q) => q.eq("athlete_id", ANA));
    expect(migradas.error).toBeNull();
    const ahora = parseRestrictions(migradas.rows, null);
    expect([...ahora.excludedDisciplines]).toEqual([...comoAntes.excludedDisciplines]);
    expect([...ahora.zoneCapByDiscipline]).toEqual([...comoAntes.zoneCapByDiscipline]);
    expect(ahora.adviceOnly.map((x) => x.code).sort()).toEqual(comoAntes.adviceOnly.map((x) => x.code).sort());
    expect([...ahora.excludedDisciplines]).toEqual(["carrera"]);
  });

  it("CHECK: solo aviso tiene que ser de sus restricciones, y el vocabulario es el de siempre", async () => {
    const db = await base();
    await expect(
      db.exec(`update public.injury_stages set solo_aviso = '{sin:ciclismo}' where injury_id = '${INJ_ACTIVA}'`),
    ).rejects.toThrow(/injury_stages_solo_aviso_chk/);
    await expect(
      db.exec(`update public.injury_stages set restrictions = '{sin:parapente}' where injury_id = '${INJ_ACTIVA}'`),
    ).rejects.toThrow(/injury_stages_restrictions_vocab_chk/);
  });

  it("RLS: su entrenador ve y escribe; el atleta LEE sus etapas; otro entrenador no ve nada", async () => {
    const db = await base();
    await como(db, COACH);
    expect((await db.query("select * from public.injury_stages")).rows).toHaveLength(3);
    await db.exec(`update public.injury_stages set criterio_paso = 'sin dolor' where injury_id = '${INJ_ACTIVA}'`);
    await como(db, ANA_USER);
    expect((await db.query("select * from public.injury_stages")).rows).toHaveLength(3);
    const upd = await db.query(`update public.injury_stages set criterio_paso = 'yo' where injury_id = '${INJ_ACTIVA}' returning id`);
    expect(upd.rows).toHaveLength(0);
    expect((await db.query("select * from public.injury_race_decisions")).rows).toHaveLength(0);
    await como(db, OTRO);
    expect((await db.query("select * from public.injury_stages")).rows).toHaveLength(0);
    await como(db, null);
  });
});

/* -------------------------------------------------------------------------- */
/* Las escrituras                                                              */
/* -------------------------------------------------------------------------- */

const etapa = (over: Partial<EtapaAGuardar>): EtapaAGuardar => ({
  etapa: "aguda",
  inicio_previsto: null,
  fin_previsto: null,
  inicio_real: null,
  fin_real: null,
  restrictions: [],
  solo_aviso: [],
  politica: { excepciones: [] },
  vuelta_family_id: null,
  vuelta_peldano_inicial: null,
  vuelta_ritmo: null,
  umbral_dolor: null,
  criterio_paso: null,
  ...over,
});

const LESION = {
  athleteId: ANA,
  body_zone: "tobillo",
  side: "izq",
  severity: null,
  title: null,
  notes: null,
  started_on: "2026-10-20",
  tejido: "hueso" as const,
  inicio: null,
  objetivo_gestion: "mantener_forma" as const,
  nota_para_atleta: "Si va bien, a correr en noviembre",
  etapas: [
    etapa({ etapa: "aguda", inicio_previsto: "2026-10-20", fin_previsto: "2026-11-02", inicio_real: "2026-10-20", restrictions: ["sin_impacto"] }),
    etapa({ etapa: "vuelta", inicio_previsto: "2026-11-03", fin_previsto: "2026-11-30", restrictions: ["sin_series_carrera"], solo_aviso: ["tope_zona:carrera:Z2", "sin:ciclismo"] }),
    etapa({ etapa: "alta", inicio_previsto: "2026-12-01" }),
  ],
  actual: 1,
};

describe("lesiones-escritura · guardar, pasar de etapa, dar el alta", () => {
  it("crea la lesión con sus etapas: alias compilados, solo aviso acotado, estado y alta prevista DERIVADOS de la etapa", async () => {
    const db = await base();
    const r = await crearLesion(clienteDe(db), LESION, HOY);
    expect(r.ok).toBe(true);
    const id = (r as { data: { id: string } }).data.id;
    const l = await db.query<{ status: string; alta_prevista: string; etapa_actual_id: string; resolved_on: string | null }>(
      `select status, alta_prevista, etapa_actual_id, resolved_on from public.athlete_injuries where id = '${id}'`,
    );
    expect(l.rows[0]).toMatchObject({ status: "activa", alta_prevista: "2026-12-01", resolved_on: null });
    const e = await db.query<{ id: string; orden: number; restrictions: string[]; solo_aviso: string[] }>(
      `select id, orden, restrictions, solo_aviso from public.injury_stages where injury_id = '${id}' order by orden`,
    );
    expect(e.rows.map((x) => x.restrictions)).toEqual([["sin:carrera"], ["tope_zona:carrera:Z2"], []]);
    // «sin:ciclismo» no es de esa etapa: no se guarda como aviso.
    expect(e.rows[1]!.solo_aviso).toEqual(["tope_zona:carrera:Z2"]);
    expect(l.rows[0]!.etapa_actual_id).toBe(e.rows[0]!.id);
  });

  it("editar conserva los ids de las etapas que siguen y quita las que sobran", async () => {
    const db = await base();
    const c = clienteDe(db);
    const id = ((await crearLesion(c, LESION, HOY)) as { data: { id: string } }).data.id;
    const antes = await db.query<{ id: string }>(`select id from public.injury_stages where injury_id = '${id}' and orden = 1`);
    const r = await actualizarLesion(c, id, { ...LESION, etapas: LESION.etapas.slice(0, 2) }, HOY);
    expect(r.ok).toBe(true);
    const despues = await db.query<{ id: string; orden: number }>(`select id, orden from public.injury_stages where injury_id = '${id}' order by orden`);
    expect(despues.rows.map((x) => x.orden)).toEqual([1, 2]);
    expect(despues.rows[0]!.id).toBe(antes.rows[0]!.id);
  });

  it("«Pasa»: la siguiente empieza hoy, las de después se mueven lo mismo, y el estado sale de la etapa", async () => {
    const db = await base();
    const c = clienteDe(db);
    const id = ((await crearLesion(c, LESION, HOY)) as { data: { id: string } }).data.id;
    const r = await pasarDeEtapaGuardada(c, id, ANA, "pasa", "2026-10-27");
    expect(r.ok).toBe(true);
    const e = await db.query<{ orden: number; inicio_previsto: string; inicio_real: string | null; fin_real: string | null }>(
      `select orden, inicio_previsto, inicio_real, fin_real from public.injury_stages where injury_id = '${id}' order by orden`,
    );
    expect(e.rows[0]).toMatchObject({ fin_real: "2026-10-26" });
    expect(e.rows[1]).toMatchObject({ inicio_previsto: "2026-10-27", inicio_real: "2026-10-27" });
    // Adelantada una semana: el alta también.
    expect(e.rows[2]).toMatchObject({ inicio_previsto: "2026-11-24" });
    const l = await db.query<{ status: string; alta_prevista: string }>(`select status, alta_prevista from public.athlete_injuries where id = '${id}'`);
    expect(l.rows[0]).toEqual({ status: "recuperandose", alta_prevista: "2026-11-24" });
  });

  it("«Dar el alta»: pasa a la etapa de alta en esa fecha (historica + resolved_on, el CHECK de siempre)", async () => {
    const db = await base();
    const c = clienteDe(db);
    const r = await darElAltaGuardada(c, INJ_ACTIVA, ANA, "2026-10-22", HOY);
    expect(r.ok).toBe(true);
    const l = await db.query<{ status: string; resolved_on: string }>(`select status, resolved_on from public.athlete_injuries where id = '${INJ_ACTIVA}'`);
    expect(l.rows[0]).toEqual({ status: "historica", resolved_on: "2026-10-22" });
    const e = await db.query<{ etapa: string }>(`select etapa from public.injury_stages where injury_id = '${INJ_ACTIVA}' order by orden`);
    expect(e.rows.map((x) => x.etapa)).toEqual(["aguda", "alta"]);
  });
});

describe("lesiones-escritura · una carrera de dentro de la lesión", () => {
  it("«no va» la da de baja en SU participación; volver a «se mantiene» la devuelve como estaba", async () => {
    const db = await base();
    const c = clienteDe(db);
    await db.exec(`insert into public.athlete_goal_events (athlete_id, carrera_id, name, event_date, priority) values ('${ANA}', '${CARRERA}', 'Media de Sevilla', '2026-11-15', 'A')`);
    const a = { coachId: COACH, athleteId: ANA, injuryId: INJ_ACTIVA, carreraId: CARRERA };
    expect((await decidirCarrera(c, { ...a, decision: "no_va" })).ok).toBe(true);
    let p = await db.query<{ priority: string; participa: boolean }>("select priority, participa from public.athlete_goal_events");
    expect(p.rows).toEqual([{ priority: "A", participa: false }]);
    expect((await decidirCarrera(c, { ...a, decision: "sin_objetivo" })).ok).toBe(true);
    p = await db.query("select priority, participa from public.athlete_goal_events");
    expect(p.rows).toEqual([{ priority: "C", participa: true }]);
    expect((await decidirCarrera(c, { ...a, decision: "mantener" })).ok).toBe(true);
    p = await db.query("select priority, participa from public.athlete_goal_events");
    expect(p.rows).toEqual([{ priority: "A", participa: true }]);
    const d = await db.query<{ decision: string }>("select decision from public.injury_race_decisions");
    expect(d.rows).toEqual([{ decision: "mantener" }]);
  });

  it("una carrera del GRUPO sin fila suya: «sin objetivo» le crea la suya en C, y «pendiente» la quita", async () => {
    const db = await base();
    const c = clienteDe(db);
    const a = { coachId: COACH, athleteId: ANA, injuryId: INJ_ACTIVA, carreraId: CARRERA };
    await decidirCarrera(c, { ...a, decision: "sin_objetivo" });
    expect((await db.query("select priority, participa from public.athlete_goal_events where athlete_id is not null")).rows).toEqual([
      { priority: "C", participa: true },
    ]);
    await decidirCarrera(c, { ...a, decision: "pendiente" });
    expect((await db.query("select * from public.athlete_goal_events where athlete_id is not null")).rows).toHaveLength(0);
  });
});

describe("migración 20261022120100 · se retira athlete_injuries.restrictions", () => {
  it("pasa a su etapa lo que el código viejo escribió entre medias y quita la columna; el código nuevo sigue leyendo", async () => {
    const db = await base();
    // El código viejo, después de la migración 1: una lesión nueva SIN etapas.
    await db.exec(`insert into public.athlete_injuries (id, athlete_id, body_zone, status, restrictions, started_on) values ('20000000-0000-0000-0000-000000000009', '${ANA}', 'cadera', 'activa', '{sin:ciclismo}', '2026-10-21')`);
    await db.exec(RETIRA);
    const col = await db.query("select 1 from information_schema.columns where table_name = 'athlete_injuries' and column_name = 'restrictions'");
    expect(col.rows).toHaveLength(0);
    const r = await leerLesionesConEtapas(clienteDe(db), (q) => q.eq("athlete_id", ANA));
    expect(r.error).toBeNull();
    const nueva = r.rows.find((x) => x.id === "20000000-0000-0000-0000-000000000009")!;
    expect(nueva.etapas.map((e) => e.restrictions)).toEqual([["sin:ciclismo"]]);
    expect([...parseRestrictions(r.rows, null).excludedDisciplines].sort()).toEqual(["carrera", "ciclismo"]);
    // Idempotente.
    await db.exec(RETIRA);
  });

  it("sin la migración 1, leer las lesiones dice «no desplegada» (la ficha pinta su pista, nada se rompe)", async () => {
    const db = await base(false);
    const r = await leerLesionesConEtapas(clienteDe(db), (q) => q.eq("athlete_id", ANA));
    expect(r.noDesplegada).toBe(true);
  });
});
