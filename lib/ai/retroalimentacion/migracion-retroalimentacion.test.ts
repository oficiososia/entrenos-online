// @vitest-environment node
/**
 * La retroalimentación del entrenador contra un Postgres DE VERDAD (PGlite):
 *  · la migración PROPUESTA_NO_APLICADA_retroalimentacion_fase1.sql sobre la
 *    tabla vieja del «＋» (20261012100000): migra lo decidido, NO lo
 *    `mostrada`, y retira la tabla vieja (D1);
 *  · sus CHECK, su RLS (el entrenador lo suyo; otro entrenador y el atleta,
 *    nada) y los permisos por columna (la propuesta no se reescribe);
 *  · el registro (`registro-queries.ts`): proponer, decidir con la diferencia
 *    calculada en el servidor, descartar con motivo, deshacer y la regla de
 *    los 7 días; y SIN la tabla, nada lanza y todo devuelve null;
 *  · la purga RGPD (`decisiones_purgar`) y la descarga de Nexo con el nombre
 *    viejo de la sección;
 *  · y que el REVERTIR deja la base como estaba.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, bdEnMemoria, clienteDe } from "@/lib/periodization/mapa-temporada/bd-pglite";

import {
  decidir,
  descartar,
  deshacer,
  leerDecididas,
  marcarPorFuente,
  ponerMotivo,
  registrarDecision,
  registrarPropuesta,
} from "./registro-queries";

vi.setConfig(TIEMPOS_PGLITE);

const leer = (f: string) => readFileSync(path.resolve(__dirname, `../../../supabase/migrations/${f}`), "utf8");
const VIEJA = leer("20261012100000_sugerencias_decisiones.sql");
const MIGRACION = leer("PROPUESTA_NO_APLICADA_retroalimentacion_fase1.sql");
const REVERTIR = leer("REVERTIR_NO_APLICADA_retroalimentacion_fase1.sql");

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const OTRO = "00000000-0000-0000-0000-00000000c0ad";
const ANA_USER = "00000000-0000-0000-0000-0000000000a1";
const ANA = "10000000-0000-0000-0000-000000000001";
const BEA = "10000000-0000-0000-0000-000000000002";
const PLAN = "20000000-0000-0000-0000-000000000001";
const MICRO = "30000000-0000-0000-0000-000000000001";
const SESION = "40000000-0000-0000-0000-000000000001";
const GRUPO = "50000000-0000-0000-0000-000000000001";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth; create schema private;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
create table public.entrenadores (id uuid primary key);
create function public.fn_es_entrenador() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from entrenadores where id = (select auth.uid()))
$$;
create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid);
create function public.fn_mis_atletas_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(id), '{}') from athletes where user_id = (select auth.uid())
$$;
create table public.athlete_groups (id uuid primary key, coach_id uuid not null);
create table public.periodizations (id uuid primary key, athlete_id uuid references public.athletes(id));
create table public.microcycles (id uuid primary key);
create table public.workouts (id integer primary key);
create table public.workout_assignments (id uuid primary key);
create table public.consentimientos_vigentes (athlete_id uuid, tipo text, otorgado boolean);
create function private.assert_webhook_secret(p_nombre text, p_secret text) returns void language plpgsql as $$
begin if p_secret is distinct from 'bien' then raise exception 'secreto' using errcode = '42501'; end if; end $$;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
insert into auth.users values ('${COACH}'), ('${OTRO}'), ('${ANA_USER}');
insert into public.entrenadores values ('${COACH}'), ('${OTRO}');
insert into public.athletes values ('${ANA}', '${COACH}', '${ANA_USER}'), ('${BEA}', '${OTRO}', null);
insert into public.athlete_groups values ('${GRUPO}', '${COACH}');
insert into public.periodizations values ('${PLAN}', '${ANA}');
insert into public.microcycles values ('${MICRO}');
insert into public.workouts values (72), (73);
insert into public.workout_assignments values ('${SESION}');
`;

/** Lo que había en producción: filas `mostrada` y, por si acaso, una decidida de cada clase. */
const FILAS_VIEJAS = `
insert into public.sugerencias_decisiones (periodization_id, athlete_id, microcycle_id, coach_id, fecha, dia_semana, disciplina, fase, regla, workout_id, familia, porque, desenlace, assignment_id, decidido_en)
values
  ('${PLAN}', '${ANA}', '${MICRO}', '${COACH}', '2026-10-20', 2, 'natacion', 'BASE', 'nivel', 72, 'w:72', 'a su nivel', 'mostrada', null, null),
  ('${PLAN}', '${ANA}', '${MICRO}', '${COACH}', '2026-10-20', 2, 'natacion', 'BASE', 'nivel', 73, 'w:73', 'a su nivel', 'mostrada', null, null),
  ('${PLAN}', '${ANA}', '${MICRO}', '${COACH}', '2026-10-21', 3, 'carrera', 'BASE', 'fase_y_semana', 72, 'w:72', 'mapa', 'puesta', '${SESION}', now()),
  ('${PLAN}', '${ANA}', '${MICRO}', '${COACH}', '2026-10-22', 4, 'carrera', 'BASE', 'nivel', 73, 'w:73', 'x', 'quitada', null, now());
`;

async function como(db: PGlite, sub: string | null): Promise<void> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false); ${sub ? "set role authenticated;" : ""}`);
}

const conMigracion = () => bdEnMemoria([ESQUEMA, VIEJA, FILAS_VIEJAS, MIGRACION].join("\n"));

const PROPUESTO = { entrenos: [{ texto: "4x8' Z4 r=2' Z1", disciplina: "ciclismo", zona: "Z4" }] };
const GUARDADO = { entrenos: [{ texto: "4x10' Z4 r=2' Z1", disciplina: "ciclismo", zona: "Z4" }] };

describe("migración · absorber sugerencias_decisiones (D1)", () => {
  it("migra lo decidido con su traducción, no lo mostrado, y retira la tabla vieja", async () => {
    const db = await conMigracion();
    const r = await db.query<{ punto: string; origen: string; desenlace: string; fuente_tabla: string | null; diferencia: unknown; entrada: Record<string, unknown> }>(
      "select punto, origen, desenlace, fuente_tabla, diferencia, entrada from public.decisiones_del_entrenador order by desenlace",
    );
    expect(r.rows.map((x) => [x.punto, x.origen, x.desenlace, x.fuente_tabla])).toEqual([
      ["sugeridor_hueco", "regla", "aceptada", "workout_assignments"],
      ["sugeridor_hueco", "regla", "deshecha", null],
    ]);
    expect(r.rows[1]!.diferencia).toEqual({ quitada: true, antes_de_deshacer: "aceptada" });
    expect(r.rows[0]!.entrada).toMatchObject({ periodization_id: PLAN, fase: "BASE", regla: "fase_y_semana" });
    const vieja = await db.query<{ t: string | null }>("select to_regclass('public.sugerencias_decisiones')::text as t");
    expect(vieja.rows[0]!.t).toBeNull();
  });

  it("el REVERTIR vuelve a la tabla vieja con lo decidido y quita la nueva", async () => {
    const db = await conMigracion();
    await db.exec(REVERTIR);
    const r = await db.query<{ desenlace: string; assignment_id: string | null }>("select desenlace, assignment_id from public.sugerencias_decisiones order by desenlace");
    expect(r.rows).toEqual([
      { desenlace: "puesta", assignment_id: SESION },
      { desenlace: "quitada", assignment_id: null },
    ]);
    const nueva = await db.query<{ t: string | null }>("select to_regclass('public.decisiones_del_entrenador')::text as t");
    expect(nueva.rows[0]!.t).toBeNull();
  });
});

describe("decisiones_del_entrenador · CHECK, RLS y permisos", () => {
  it("salud sin consentimiento, un punto inventado o un desenlace sin fecha no caben", async () => {
    const db = await conMigracion();
    const ins = (extra: string) =>
      db.query(`insert into public.decisiones_del_entrenador (coach_id, punto, propuesto${extra ? ", " + extra.split("=")[0] : ""}) values ('${COACH}', 'pedido_entreno', '{}'${extra ? ", " + extra.split("=").slice(1).join("=") : ""})`);
    await expect(ins(`entrada='{"salud": {"rpe": 9}}'`)).rejects.toThrow(/decisiones_salud_coherente/);
    await expect(ins(`desenlace='aceptada'`)).rejects.toThrow(/decisiones_fecha_coherente/);
    await expect(db.query(`insert into public.decisiones_del_entrenador (coach_id, punto, propuesto) values ('${COACH}', 'inventado', '{}')`)).rejects.toThrow();
  });

  it("el entrenador ve y decide lo suyo; otro entrenador no lo ve; la propuesta no se reescribe; el atleta no registra", async () => {
    const db = await conMigracion();
    await como(db, COACH);
    const c = clienteDe(db);
    const id = await registrarPropuesta(c, { punto: "pedido_entreno", athlete_id: ANA, propuesto: PROPUESTO });
    expect(id).toEqual(expect.any(String));
    await expect(db.query(`update public.decisiones_del_entrenador set propuesto = '{}' where id = '${id}'`)).rejects.toThrow(/permission denied/);
    // Un atleta que no es suyo: la RLS lo rechaza (y el registro devuelve null, no lanza).
    expect(await registrarPropuesta(c, { punto: "pedido_entreno", athlete_id: BEA, propuesto: PROPUESTO })).toBeNull();
    await como(db, OTRO);
    expect((await db.query("select id from public.decisiones_del_entrenador where punto = 'pedido_entreno'")).rows).toEqual([]);
    await como(db, ANA_USER);
    expect(await registrarPropuesta(clienteDe(db), { punto: "pedido_entreno", propuesto: PROPUESTO })).toBeNull();
  });
});

describe("registro-queries contra la tabla", () => {
  it("decidir calcula la diferencia en el servidor; descartar con motivo; deshacer guarda el desenlace previo", async () => {
    const db = await conMigracion();
    await como(db, COACH);
    const c = clienteDe(db);
    const id = (await registrarPropuesta(c, { punto: "pedido_entreno", propuesto: PROPUESTO }))!;
    expect(await decidir(c, id, { guardado: GUARDADO, fuente: { tabla: "workouts", id: "72" } })).toBe("editada");
    const f = (await db.query<{ desenlace: string; distancia: number; diferencia: { tipo: string }; fuente_id: string }>(`select desenlace, distancia, diferencia, fuente_id from public.decisiones_del_entrenador where id = '${id}'`)).rows[0]!;
    expect(f).toMatchObject({ desenlace: "editada", fuente_id: "72", diferencia: { tipo: "entrenos" } });
    expect(f.distancia).toBeGreaterThan(0);

    await deshacer(c, id);
    const d = (await db.query<{ desenlace: string; diferencia: Record<string, unknown> }>(`select desenlace, diferencia from public.decisiones_del_entrenador where id = '${id}'`)).rows[0]!;
    expect(d.desenlace).toBe("deshecha");
    expect(d.diferencia.antes_de_deshacer).toBe("editada");

    const otra = (await registrarPropuesta(c, { punto: "alternativa_hueco", grupo_id: GRUPO, propuesto: { texto: "x" } }))!;
    expect(await descartar(c, otra)).toBe(true);
    expect(await ponerMotivo(c, otra, { codigo: "muy_duro" })).toBe(true);
    expect(await ponerMotivo(c, otra, { codigo: null, texto: "  demasiadas series  " })).toBe(true);
    const m = (await db.query<{ desenlace: string; motivo_codigo: string; motivo: string }>(`select desenlace, motivo_codigo, motivo from public.decisiones_del_entrenador where id = '${otra}'`)).rows[0]!;
    expect(m).toEqual({ desenlace: "descartada", motivo_codigo: "otro", motivo: "demasiadas series" });

    const deChat = await registrarDecision(c, { punto: "copiloto_biblioteca", propuesto: PROPUESTO, guardado: PROPUESTO, desenlace: "aceptada" });
    expect((await db.query<{ desenlace: string; distancia: number }>(`select desenlace, distancia from public.decisiones_del_entrenador where id = '${deChat}'`)).rows[0]).toEqual({ desenlace: "aceptada", distancia: 0 });

    const decididas = await leerDecididas<{ desenlace: string }>(c, "alternativa_hueco", "desenlace");
    expect(decididas).toEqual([{ desenlace: "descartada" }]);
  });

  it("la regla de los 7 días: editar dentro corrige la decisión; fuera, no", async () => {
    const db = await conMigracion();
    await como(db, COACH);
    const c = clienteDe(db);
    const dentro = (await registrarPropuesta(c, { punto: "pedido_entreno", propuesto: PROPUESTO }))!;
    await decidir(c, dentro, { guardado: PROPUESTO, fuente: { tabla: "workouts", id: "72" } });
    const fuera = (await registrarPropuesta(c, { punto: "copiloto_natacion", propuesto: PROPUESTO }))!;
    await decidir(c, fuera, { guardado: PROPUESTO, fuente: { tabla: "workouts", id: "73" } });
    await db.exec(`reset role; update public.decisiones_del_entrenador set decidido_en = now() - interval '8 days' where id = '${fuera}';`);
    await como(db, COACH);

    await marcarPorFuente(c, { tabla: "workouts", id: "72" }, { guardado: GUARDADO });
    await marcarPorFuente(c, { tabla: "workouts", id: "73" }, { guardado: GUARDADO });
    const r = await db.query<{ id: string; desenlace: string }>("select id, desenlace from public.decisiones_del_entrenador where punto in ('pedido_entreno', 'copiloto_natacion')");
    expect(Object.fromEntries(r.rows.map((x) => [x.id, x.desenlace]))).toEqual({ [dentro]: "editada", [fuera]: "aceptada" });

    await marcarPorFuente(c, { tabla: "workouts", id: "72" }, { quitada: true });
    expect((await db.query<{ desenlace: string }>(`select desenlace from public.decisiones_del_entrenador where id = '${dentro}'`)).rows[0]!.desenlace).toBe("deshecha");
  });

  it("«Pide un entreno»: reescribir la base dentro del plazo cambia SOLO ese paso de lo guardado", async () => {
    const db = await conMigracion();
    await como(db, COACH);
    const c = clienteDe(db);
    const dos = { entrenos: [PROPUESTO.entrenos[0]!, { texto: "5x8' Z4 r=2' Z1", disciplina: "ciclismo", zona: "Z4" }] };
    const id = (await registrarPropuesta(c, { punto: "pedido_entreno", propuesto: dos }))!;
    expect(await decidir(c, id, { guardado: { ...dos, base: 1 }, fuente: { tabla: "workouts", id: "73" } })).toBe("aceptada");
    await marcarPorFuente(c, { tabla: "workouts", id: "73" }, { entreno: { texto: "5x10' Z4 r=2' Z1", disciplina: "ciclismo", zona: "Z4" } });
    const f = (await db.query<{ desenlace: string; guardado: { entrenos: { texto: string }[]; base: number } }>(`select desenlace, guardado from public.decisiones_del_entrenador where id = '${id}'`)).rows[0]!;
    expect(f.desenlace).toBe("editada");
    expect(f.guardado.entrenos.map((e) => e.texto)).toEqual(["4x8' Z4 r=2' Z1", "5x10' Z4 r=2' Z1"]);
    expect(f.guardado.base).toBe(1);
  });

  it("«Revisar con IA»: lo guardado se arma desde lo propuesto (guardadoDe); quitar una corrección la edita", async () => {
    const db = await conMigracion();
    await como(db, COACH);
    const c = clienteDe(db);
    const propuesto = { huecos: [{ clave: "s2:h1", texto: "50'Z1", disciplina: "carrera", zona: null }, { clave: "s2:h2", texto: "60'Z1", disciplina: "carrera", zona: null }] };
    const id = (await registrarPropuesta(c, { punto: "revision_semana", grupo_id: GRUPO, propuesto }))!;
    const desenlace = await decidir(c, id, {
      guardadoDe: (p) => ({ huecos: (p as typeof propuesto).huecos.slice(0, 1), otras_ediciones: 0 }),
    });
    expect(desenlace).toBe("editada");
    const f = (await db.query<{ distancia: number; diferencia: { tipo: string } }>(`select distancia, diferencia from public.decisiones_del_entrenador where id = '${id}'`)).rows[0]!;
    expect(f.diferencia.tipo).toBe("semana");
    expect(f.distancia).toBe(0.5);
  });

  it("SIN la tabla (migración sin aplicar): nada lanza y todo devuelve null o vacío", async () => {
    const db = await bdEnMemoria(ESQUEMA);
    await como(db, COACH);
    const c = clienteDe(db);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await registrarPropuesta(c, { punto: "pedido_entreno", propuesto: PROPUESTO })).toBeNull();
    expect(await registrarDecision(c, { punto: "copiloto_biblioteca", propuesto: PROPUESTO, desenlace: "descartada" })).toBeNull();
    expect(await decidir(c, "60000000-0000-0000-0000-000000000001", { guardado: GUARDADO })).toBeNull();
    expect(await descartar(c, "60000000-0000-0000-0000-000000000001")).toBe(false);
    await deshacer(c, "60000000-0000-0000-0000-000000000001");
    await marcarPorFuente(c, { tabla: "workouts", id: "72" }, { quitada: true });
    expect(await leerDecididas(c, "sugeridor_hueco", "desenlace")).toEqual([]);
    // Ausencia de tabla no es un error que haya que gritar.
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});

describe("RGPD", () => {
  it("decisiones_purgar: lo viejo, lo nunca decidido y la salud sin consentimiento; con el secreto", async () => {
    const db = await conMigracion();
    await db.exec(`
      insert into public.decisiones_del_entrenador (coach_id, athlete_id, punto, propuesto, creado_en, entrada, con_salud, desenlace, decidido_en) values
        ('${COACH}', '${ANA}', 'pedido_entreno', '{}', now() - interval '25 months', null, false, 'aceptada', now() - interval '25 months'),
        ('${COACH}', '${ANA}', 'pedido_entreno', '{}', now() - interval '40 days', null, false, 'mostrada', null),
        ('${COACH}', '${ANA}', 'pedido_entreno', '{}', now(), '{"pedido": "x", "salud": {"rpe": 9}}', true, 'aceptada', now());
    `);
    await expect(db.query("select public.decisiones_purgar('mal', now(), now())")).rejects.toThrow(/secreto/);
    const r = await db.query<{ r: Record<string, number> }>(
      "select public.decisiones_purgar('bien', now() - interval '24 months', now() - interval '30 days') as r",
    );
    expect(r.rows[0]!.r).toEqual({ viejas: 1, mostradas: 1, salud_quitada: 1 });
    const queda = await db.query<{ entrada: Record<string, unknown>; con_salud: boolean }>(
      "select entrada, con_salud from public.decisiones_del_entrenador where punto = 'pedido_entreno'",
    );
    expect(queda.rows).toEqual([{ entrada: { pedido: "x" }, con_salud: false }]);
  });

  it("con ia_salud vigente la salud se queda", async () => {
    const db = await conMigracion();
    await db.exec(`
      insert into public.consentimientos_vigentes values ('${ANA}', 'ia_salud', true);
      insert into public.decisiones_del_entrenador (coach_id, athlete_id, punto, propuesto, entrada, con_salud) values
        ('${COACH}', '${ANA}', 'pedido_entreno', '{}', '{"salud": {"rpe": 9}}', true);
    `);
    const r = await db.query<{ r: Record<string, number> }>("select public.decisiones_purgar('bien', now() - interval '24 months', now() - interval '30 days') as r");
    expect(r.rows[0]!.r.salud_quitada).toBe(0);
  });

  it("«Descargar mis datos»: el atleta baja sus decisiones con el nombre nuevo y con el viejo", async () => {
    const db = await conMigracion();
    await como(db, ANA_USER);
    for (const tabla of ["decisiones_del_entrenador", "sugerencias_decisiones"]) {
      const r = await db.query<{ d: { athlete_id: string } }>(`select public.rgpd_mis_datos_privados('${tabla}', 0, 100) as d`);
      expect(r.rows.length).toBe(2);
      expect(r.rows.every((x) => x.d.athlete_id === ANA)).toBe(true);
    }
  });

  it("borrar al atleta borra sus decisiones (cascada)", async () => {
    const db = await conMigracion();
    await db.exec(`delete from public.periodizations; delete from public.athletes where id = '${ANA}';`);
    expect((await db.query("select 1 from public.decisiones_del_entrenador where athlete_id is not null")).rows).toEqual([]);
  });
});
