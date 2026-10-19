// @vitest-environment node
/**
 * La MINI SEMANA en la migración 20261018190000 (reescrita el 19-oct-2026),
 * ejecutada DE VERDAD sobre un Postgres en memoria (PGlite) con el esquema
 * mínimo que toca (`mesocycles` de un plan de grupo y de uno de atleta,
 * `fn_mesocycle_managed_by_coach` como la dejó 20261013200100) y el
 * `auth.uid()` de Supabase. Y `mini-semana-queries.ts` contra ese Postgres.
 *
 * Comprueba: las reglas de `mesocycle_week_sessions` (enumerados, formato de
 * zonas, gimnasio ⇔ gym sin zona ni carácter, (día, orden) único pero
 * DIFERIBLE —un upsert que intercambia dos sesiones no choca—, la cascada con
 * el bloque); la RLS (entrenador del grupo y del atleta sí, otro no); que es
 * idempotente y que borra `mesocycle_day_preferences` si una BD vieja la
 * tuviera; y el código: sin la migración todo usa la de la temporada y
 * guardar lo dice; con ella, guardar, releer, derivar los pines y volver a la
 * de la temporada.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, bdEnMemoria, clienteDe } from "./mapa-temporada/bd-pglite";
import type { DayPreferenceItem } from "./day-preferences";
import type { SesionTipo } from "./mini-semana";
import {
  MENSAJE_MINI_SEMANA_PENDIENTE,
  guardarMiniSemana,
  leerMiniSemanaDelMesociclo,
  leerMiniSemanasDelPlan,
  leerMiniSemanasParaElMapa,
  usarLaSemanaTipoDeLaTemporada,
  type SupabaseLike,
} from "./mini-semana-queries";
import { cargarReglasDelDia } from "./sugeridor-de-huecos-datos";

vi.setConfig(TIEMPOS_PGLITE);

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261018190000_semana_tipo_y_tecnica_por_mesociclo.sql"),
  "utf8",
);

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const OTRO = "00000000-0000-0000-0000-0000000000c2";
const ANA = "10000000-0000-0000-0000-000000000001";
const GRUPO = "20000000-0000-0000-0000-000000000001";
const PLAN_GRUPO = "30000000-0000-0000-0000-000000000001";
const PLAN_ANA = "30000000-0000-0000-0000-000000000002";
const MESO_1 = "40000000-0000-0000-0000-000000000001";
const MESO_2 = "40000000-0000-0000-0000-000000000003";
const MESO_ANA = "40000000-0000-0000-0000-000000000002";
const uid = (n: number) => `50000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

const ESQUEMA = `
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.athletes (id uuid primary key, coach_id uuid not null);
create table public.athlete_groups (id uuid primary key, coach_id uuid not null, name text not null);
create table public.periodizations (
  id uuid primary key,
  athlete_id uuid references public.athletes(id),
  group_id uuid references public.athlete_groups(id)
);
create table public.mesocycles (
  id uuid primary key,
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  order_index integer not null,
  start_date date not null,
  end_date date not null,
  coach_block_objective text
);

create or replace function public.fn_mesocycle_managed_by_coach(p_meso_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (
    select 1 from mesocycles meso
      join periodizations p on p.id = meso.periodization_id
      left join athletes a on a.id = p.athlete_id
      left join athlete_groups g on g.id = p.group_id
    where meso.id = p_meso_id
      and (a.coach_id = (select auth.uid()) or g.coach_id = (select auth.uid()))
  );
$function$;

grant usage on schema public, auth to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
grant execute on function auth.uid() to authenticated;
grant execute on function public.fn_mesocycle_managed_by_coach(uuid) to authenticated;

insert into public.athletes values ('${ANA}', '${COACH}');
insert into public.athlete_groups values ('${GRUPO}', '${COACH}', 'Adarraga');
insert into public.periodizations values ('${PLAN_GRUPO}', null, '${GRUPO}'), ('${PLAN_ANA}', '${ANA}', null);
insert into public.mesocycles values
  ('${MESO_1}', '${PLAN_GRUPO}', 0, '2026-10-05', '2026-11-01', null),
  ('${MESO_2}', '${PLAN_GRUPO}', 1, '2026-11-02', '2026-11-29', null),
  ('${MESO_ANA}', '${PLAN_ANA}', 0, '2026-10-05', '2026-11-01', null);
`;

async function como(db: PGlite, usuario: string, sql: string): Promise<{ ok: boolean; error?: string; filas: number }> {
  try {
    await db.exec(`select set_config('request.jwt.claim.sub', '${usuario}', false); set role authenticated;`);
    const r = await db.query(sql);
    return { ok: true, filas: r.rows.length || (r.affectedRows ?? 0) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), filas: 0 };
  } finally {
    await db.exec("reset role;");
  }
}

async function intenta(db: PGlite, sql: string): Promise<string> {
  try {
    await db.query(sql);
    return "permitido";
  } catch {
    return "bloqueado";
  }
}

const fila = (meso: string, dia: number, orden: number, discipline: string, tipo: string, extra = "") =>
  `insert into public.mesocycle_week_sessions (mesocycle_id, day_of_week, orden, discipline, tipo${extra ? ", " + extra.split("=")[0] : ""}) values ('${meso}', ${dia}, ${orden}, '${discipline}', '${tipo}'${extra ? ", " + extra.split("=")[1] : ""})`;

/**
 * El cliente de PGlite con la semana tipo de la temporada servida aparte:
 * `leerDayPreferences` lee con un embebido (`disciplines(code)`) que el
 * cliente de prueba no entiende.
 */
function conTemporada(db: PGlite, prefs: DayPreferenceItem[] = []): SupabaseLike {
  const c = clienteDe(db);
  return {
    from: (t: string) => {
      if (t !== "periodization_day_preferences") return c.from(t);
      const filas = prefs.map((p) => ({ slot_kind: p.slotKind, day_of_week: p.dayOfWeek, disciplines: { code: p.disciplineCode } }));
      const q = { select: () => q, eq: () => q, then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: filas, error: null }).then(ok) };
      return q;
    },
  };
}

const ses = (over: Partial<SesionTipo> & Pick<SesionTipo, "id" | "dia">): SesionTipo => ({
  orden: 0,
  disciplina: "natacion",
  tipo: "suave",
  zonas: [],
  caracter: null,
  duracionS: null,
  nota: null,
  ...over,
});

describe("migración 20261018190000 · mesocycle_week_sessions", () => {
  it("las reglas de la sesión tipo", async () => {
    const db = await bdEnMemoria(ESQUEMA);
    await db.exec(MIGRACION);
    expect(await intenta(db, fila(MESO_1, 1, 0, "natacion", "larga", "zonas='Z2'"))).toBe("permitido");
    expect(await intenta(db, fila(MESO_1, 1, 1, "gimnasio", "gym"))).toBe("permitido");
    expect(await intenta(db, fila(MESO_1, 2, 0, "ciclismo", "series", "zonas='Z4,Z6'"))).toBe("permitido");
    // Mismo día y orden: no.
    expect(await intenta(db, fila(MESO_1, 1, 0, "carrera", "suave"))).toBe("bloqueado");
    expect(await intenta(db, fila(MESO_1, 8, 0, "carrera", "suave"))).toBe("bloqueado");
    expect(await intenta(db, fila(MESO_1, 3, 0, "carrera", "tempo"))).toBe("bloqueado");
    expect(await intenta(db, fila(MESO_1, 3, 0, "remo", "suave"))).toBe("bloqueado");
    expect(await intenta(db, fila(MESO_1, 3, 0, "carrera", "gym"))).toBe("bloqueado");
    expect(await intenta(db, fila(MESO_1, 3, 0, "gimnasio", "suave"))).toBe("bloqueado");
    expect(await intenta(db, fila(MESO_1, 3, 0, "gimnasio", "gym", "zonas='Z2'"))).toBe("bloqueado");
    expect(await intenta(db, fila(MESO_1, 3, 0, "carrera", "series", "zonas='Z4 Z6'"))).toBe("bloqueado");
    expect(await intenta(db, fila(MESO_1, 3, 0, "carrera", "series", "caracter='mixto'"))).toBe("bloqueado");
    expect(await intenta(db, fila(MESO_1, 3, 0, "carrera", "suave", "duracion_s=0"))).toBe("bloqueado");
    expect(await intenta(db, fila(MESO_1, 3, 0, "carrera", "suave", `nota='${"x".repeat(201)}'`))).toBe("bloqueado");
    expect(await intenta(db, fila(MESO_1, 3, 0, "carrera", "series", "caracter='especifico'"))).toBe("permitido");
  });

  it("(día, orden) diferible: un upsert que intercambia dos sesiones no choca; y se va con su bloque", async () => {
    const db = await bdEnMemoria(ESQUEMA);
    await db.exec(MIGRACION);
    await db.query(`insert into public.mesocycle_week_sessions (id, mesocycle_id, day_of_week, orden, discipline, tipo) values
      ('${uid(1)}', '${MESO_1}', 2, 0, 'ciclismo', 'suave'), ('${uid(2)}', '${MESO_1}', 2, 1, 'natacion', 'suave')`);
    expect(
      await intenta(
        db,
        `insert into public.mesocycle_week_sessions (id, mesocycle_id, day_of_week, orden, discipline, tipo) values
          ('${uid(1)}', '${MESO_1}', 2, 1, 'ciclismo', 'suave'), ('${uid(2)}', '${MESO_1}', 2, 0, 'natacion', 'suave')
          on conflict (id) do update set orden = excluded.orden`,
      ),
    ).toBe("permitido");
    await db.query(fila(MESO_ANA, 1, 0, "carrera", "suave"));
    await db.query(`delete from public.mesocycles where id = '${MESO_1}'`);
    const r = await db.query(`select mesocycle_id from public.mesocycle_week_sessions`);
    expect(r.rows).toEqual([{ mesocycle_id: MESO_ANA }]);
  });

  it("RLS: el entrenador (del grupo y del atleta) sí; otro entrenador no ve ni escribe nada", async () => {
    const db = await bdEnMemoria(ESQUEMA);
    await db.exec(MIGRACION);
    expect((await como(db, COACH, fila(MESO_1, 2, 0, "carrera", "series", "zonas='Z4'"))).ok).toBe(true);
    expect((await como(db, COACH, fila(MESO_ANA, 2, 0, "carrera", "series", "zonas='Z4'"))).ok).toBe(true);
    const otro = await como(db, OTRO, fila(MESO_1, 6, 0, "natacion", "larga"));
    expect(otro.ok).toBe(false);
    expect(otro.error).toMatch(/row-level security/);
    expect((await como(db, OTRO, "select * from public.mesocycle_week_sessions")).filas).toBe(0);
    expect((await como(db, COACH, "select * from public.mesocycle_week_sessions")).filas).toBe(2);
  });

  it("idempotente; y borra la tabla vieja de días si una BD la tuviera", async () => {
    const db = await bdEnMemoria(ESQUEMA);
    await db.exec(`create table public.mesocycle_day_preferences (id uuid primary key default gen_random_uuid(), mesocycle_id uuid)`);
    await db.exec(MIGRACION);
    await db.query(fila(MESO_1, 1, 0, "natacion", "larga"));
    await db.exec(MIGRACION);
    expect((await db.query(`select * from public.mesocycle_week_sessions`)).rows).toHaveLength(1);
    expect((await db.query(`select to_regclass('public.mesocycle_day_preferences') as t`)).rows).toEqual([{ t: null }]);
    const m = await db.query<{ semana_tipo_propia: boolean; tecnica_natacion: unknown }>(`select semana_tipo_propia, tecnica_natacion from public.mesocycles order by id`);
    expect(m.rows.every((x) => x.semana_tipo_propia === false && x.tecnica_natacion == null)).toBe(true);
  });
});

describe("mini-semana-queries contra Postgres", () => {
  const TEMPORADA: DayPreferenceItem[] = [{ disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 }];

  it("SIN la migración: todos los bloques usan la de la temporada y guardar dice que falta", async () => {
    const db = await bdEnMemoria(ESQUEMA);
    const c = conTemporada(db, TEMPORADA);
    const r = await leerMiniSemanasDelPlan(c, PLAN_GRUPO);
    expect(r).toMatchObject({ estado: "ok", pendiente: true, pinesDeLaTemporada: TEMPORADA });
    if (r.estado === "ok") expect(r.bloques.map((b) => [b.mesocicloId, b.propia])).toEqual([[MESO_1, false], [MESO_2, false]]);
    expect(await leerMiniSemanaDelMesociclo(c, MESO_1)).toEqual({ ok: true, miniSemana: null });
    // Para el mapa: sin la migración, fail-soft y sin mini semanas (el mapa de siempre).
    expect((await leerMiniSemanasParaElMapa(c, [PLAN_GRUPO, PLAN_ANA])).size).toBe(0);
    const g = await guardarMiniSemana(c, { planId: PLAN_GRUPO, mesocicloId: MESO_1, sesiones: [ses({ id: uid(1), dia: 1 })] });
    expect(g).toEqual({ ok: false, error: MENSAJE_MINI_SEMANA_PENDIENTE });
    expect(await usarLaSemanaTipoDeLaTemporada(c, { planId: PLAN_GRUPO, mesocicloId: MESO_1 })).toEqual({
      ok: false,
      error: MENSAJE_MINI_SEMANA_PENDIENTE,
    });
  });

  it("CON ella: guardar, releer, reordenar, derivar los pines (el «＋») y volver a la de la temporada", async () => {
    const db = await bdEnMemoria(ESQUEMA);
    await db.exec(MIGRACION);
    const c = conTemporada(db, TEMPORADA);
    const plan = { planId: PLAN_GRUPO, mesocicloId: MESO_2 };
    const suya = [
      ses({ id: uid(1), dia: 1, tipo: "larga", zonas: ["Z2"], duracionS: 5400 }),
      ses({ id: uid(2), dia: 1, orden: 1, disciplina: "gimnasio", tipo: "gym" }),
      ses({ id: uid(3), dia: 2, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"], caracter: "especifico" }),
      ses({ id: uid(4), dia: 2, orden: 1, tipo: "series", zonas: ["Z6"], nota: "salida 1'45" }),
    ];
    const g = await guardarMiniSemana(c, { ...plan, sesiones: suya });
    expect(g).toEqual({ ok: true, sesiones: suya });

    const r = await leerMiniSemanasDelPlan(c, PLAN_GRUPO);
    expect(r).toMatchObject({ estado: "ok", pendiente: false });
    if (r.estado === "ok") {
      expect(r.bloques.find((b) => b.mesocicloId === MESO_1)).toMatchObject({ propia: false, sesiones: [] });
      expect(r.bloques.find((b) => b.mesocicloId === MESO_2)).toMatchObject({ propia: true, sesiones: suya });
    }

    // El «＋» (grupo y atleta leen lo mismo), el día 2 del bloque 2: sus sesiones
    // (regla M) y NADA de la temporada (la regla S no se evalúa); el 2 del bloque 1: la temporada.
    const m2d2 = await cargarReglasDelDia(c, PLAN_GRUPO, 2, MESO_2);
    expect(m2d2.semanaTipo).toBeNull();
    expect(m2d2.miniSemanaDelDia?.map((x) => [x.disciplina, x.tipo])).toEqual([["ciclismo", "series"], ["natacion", "series"]]);
    expect((await cargarReglasDelDia(c, PLAN_GRUPO, 1, MESO_2)).miniSemanaDelDia?.map((x) => x.tipo)).toEqual(["larga", "gym"]);
    expect(await cargarReglasDelDia(c, PLAN_GRUPO, 3, MESO_2)).toEqual({ miniSemanaDelDia: [], semanaTipo: null });
    expect(await cargarReglasDelDia(c, PLAN_GRUPO, 2, MESO_1)).toEqual({
      miniSemanaDelDia: null,
      semanaTipo: { carrera: { larga: false, calidad: true } },
    });

    // Para el mapa: solo los planes con alguna mini semana propia, con sus bloques.
    const paraElMapa = await leerMiniSemanasParaElMapa(c, [PLAN_GRUPO, PLAN_ANA]);
    expect([...paraElMapa.keys()]).toEqual([PLAN_GRUPO]);
    expect(paraElMapa.get(PLAN_GRUPO)!.find((b) => b.mesocicloId === MESO_2)).toMatchObject({ propia: true, sesiones: suya });

    // Intercambiar las dos del martes y quitar el gym: una sola pasada.
    const despues = [suya[0]!, { ...suya[2]!, orden: 1 }, { ...suya[3]!, orden: 0 }];
    const g2 = await guardarMiniSemana(c, { ...plan, sesiones: despues });
    expect(g2.ok && g2.sesiones.map((s) => [s.id, s.dia, s.orden])).toEqual([
      [uid(1), 1, 0],
      [uid(4), 2, 0],
      [uid(3), 2, 1],
    ]);

    // Propia VACÍA: no hereda la temporada.
    expect(await guardarMiniSemana(c, { ...plan, sesiones: [] })).toEqual({ ok: true, sesiones: [] });
    expect(await cargarReglasDelDia(c, PLAN_GRUPO, 2, MESO_2)).toEqual({ miniSemanaDelDia: [], semanaTipo: null });

    expect(await usarLaSemanaTipoDeLaTemporada(c, plan)).toEqual({ ok: true });
    expect(await leerMiniSemanaDelMesociclo(c, MESO_2)).toEqual({ ok: true, miniSemana: null });
    expect(await cargarReglasDelDia(c, PLAN_GRUPO, 2, MESO_2)).toEqual({
      miniSemanaDelDia: null,
      semanaTipo: { carrera: { larga: false, calidad: true } },
    });
  });

  it("el bloque tiene que ser de ese plan; y lo que no valida no se escribe", async () => {
    const db = await bdEnMemoria(ESQUEMA);
    await db.exec(MIGRACION);
    const c = conTemporada(db);
    expect(await guardarMiniSemana(c, { planId: PLAN_ANA, mesocicloId: MESO_1, sesiones: [] })).toEqual({
      ok: false,
      error: "Ese bloque no es de este plan.",
    });
    const tresLargas = [1, 3, 5].map((d) => ses({ id: uid(d), dia: d, tipo: "larga" }));
    expect(await guardarMiniSemana(c, { planId: PLAN_ANA, mesocicloId: MESO_ANA, sesiones: tresLargas })).toEqual({
      ok: false,
      error: "Como mucho 2 largas de nado.",
    });
    expect((await db.query(`select * from public.mesocycle_week_sessions`)).rows).toHaveLength(0);
    // El plan de un atleta: igual que el del grupo.
    expect((await guardarMiniSemana(c, { planId: PLAN_ANA, mesocicloId: MESO_ANA, sesiones: tresLargas.slice(0, 2) })).ok).toBe(true);
  });
});
