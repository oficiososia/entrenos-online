// @vitest-environment node
/**
 * «Mover los bloques», «Dejarlos donde están» y «Anclar» (ancla-mover.ts)
 * DE VERDAD sobre un Postgres en memoria (PGlite) con lo mínimo de bloques,
 * semanas y sesiones —el `unique (mesocycle_id, week_start)` y la guarda
 * `fn_protected_microcycle_ids` reales—. Las carreras del atleta se simulan
 * (`leerObjetivosEfectivos`): aquí se prueba la escritura, no esa lectura.
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, bdEnMemoria, clienteDe } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const participaciones = vi.fn();
vi.mock("@/lib/carreras/leer-carreras", () => ({
  leerObjetivosEfectivos: (...a: unknown[]) => participaciones(...a),
}));

import { anclarLaTemporada, dejarLosBloquesDondeEstan, moverLosBloques } from "./ancla-mover";

const ANA = "00000000-0000-0000-0000-0000000000a1";
const LUIS = "00000000-0000-0000-0000-0000000000b2";
const ATLETA = "10000000-0000-0000-0000-000000000001";
const PLAN = "30000000-0000-0000-0000-000000000001";
const CARRERA = "50000000-0000-0000-0000-000000000001";
const CARRERA_B = "50000000-0000-0000-0000-000000000002";
const B1 = "60000000-0000-0000-0000-000000000001";
const B2 = "60000000-0000-0000-0000-000000000002";
const s = (n: number) => `70000000-0000-0000-0000-00000000000${n}`;
const HOY = "2026-12-20";

const ESQUEMA = `
create table public.athletes (id uuid primary key, coach_id uuid not null);
create table public.carreras (id uuid primary key, nombre text not null, fecha date not null);
create table public.periodizations (
  id uuid primary key,
  athlete_id uuid references public.athletes(id),
  start_date date not null,
  end_date date not null,
  carrera_ancla_id uuid references public.carreras(id) on delete set null,
  carrera_ancla_fecha date,
  check (end_date > start_date),
  check (carrera_ancla_id is null or carrera_ancla_fecha is not null)
);
create table public.mesocycles (
  id uuid primary key default gen_random_uuid(),
  periodization_id uuid not null references public.periodizations(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  coach_block_objective text,
  check (end_date > start_date)
);
create table public.microcycles (
  id uuid primary key default gen_random_uuid(),
  mesocycle_id uuid not null references public.mesocycles(id) on delete cascade,
  week_start date not null,
  unique (mesocycle_id, week_start)
);
create table public.workout_assignments (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid not null references public.microcycles(id) on delete cascade,
  scheduled_date date not null,
  status text not null default 'planned',
  athlete_rpe int, athlete_feeling text, athlete_feedback text, actual_tss numeric,
  completed_at timestamptz,
  is_manual_override boolean not null default false
);
create table public.microcycle_tests (id uuid primary key default gen_random_uuid(), microcycle_id uuid not null references public.microcycles(id) on delete cascade);
create table public.microcycle_zone_targets (microcycle_id uuid not null references public.microcycles(id) on delete cascade, is_manual_override boolean not null default false);
create table public.microcycle_plan_volume (microcycle_id uuid not null references public.microcycles(id) on delete cascade, is_manual_override boolean not null default false);
create table public.ai_workout_proposals (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid not null references public.microcycles(id) on delete cascade,
  scheduled_date date not null,
  status text not null default 'pending'
);
create function public.fn_protected_microcycle_ids(p_microcycle_ids uuid[]) returns uuid[] language sql stable as $$
  select coalesce(array_agg(distinct mc.id), '{}')
  from public.microcycles mc
  where mc.id = any(p_microcycle_ids)
    and (
      exists (select 1 from public.workout_assignments wa where wa.microcycle_id = mc.id and (
        wa.status <> 'planned' or wa.athlete_rpe is not null or wa.athlete_feeling is not null
        or wa.athlete_feedback is not null or wa.actual_tss is not null or wa.completed_at is not null or wa.is_manual_override))
      or exists (select 1 from public.microcycle_tests mt where mt.microcycle_id = mc.id)
      or exists (select 1 from public.microcycle_zone_targets zt where zt.microcycle_id = mc.id and zt.is_manual_override)
      or exists (select 1 from public.microcycle_plan_volume pv where pv.microcycle_id = mc.id and pv.is_manual_override)
    );
$$;
`;

/**
 * Hoy domingo 20-dic. Construcción (B1): 30-nov, 7-dic, 14-dic (hecha), 21-dic.
 * Específico (B2): 28-dic … 18-ene. La A se ancló el 24-ene y ahora es el 7-feb.
 */
const DATOS = `
insert into public.athletes values ('${ATLETA}', '${ANA}');
insert into public.carreras values ('${CARRERA}', 'Vitoria', '2027-02-07'), ('${CARRERA_B}', 'Logroño', '2027-01-10');
insert into public.periodizations values ('${PLAN}', '${ATLETA}', '2026-11-30', '2027-01-24', '${CARRERA}', '2027-01-24');
insert into public.mesocycles values
  ('${B1}', '${PLAN}', '2026-11-30', '2026-12-27', 'Construcción'),
  ('${B2}', '${PLAN}', '2026-12-28', '2027-01-24', 'Específico');
insert into public.microcycles values
  ('${s(1)}', '${B1}', '2026-11-30'), ('${s(2)}', '${B1}', '2026-12-07'),
  ('${s(3)}', '${B1}', '2026-12-14'), ('${s(4)}', '${B1}', '2026-12-21'),
  ('${s(5)}', '${B2}', '2026-12-28'), ('${s(6)}', '${B2}', '2027-01-04'),
  ('${s(7)}', '${B2}', '2027-01-11'), ('${s(8)}', '${B2}', '2027-01-18');
insert into public.workout_assignments (microcycle_id, scheduled_date, status, completed_at) values
  ('${s(3)}', '2026-12-15', 'completed', now()),
  ('${s(3)}', '2026-12-17', 'planned', null),
  ('${s(4)}', '2026-12-22', 'planned', null),
  ('${s(4)}', '2026-12-24', 'planned', null),
  ('${s(5)}', '2026-12-29', 'planned', null),
  ('${s(8)}', '2027-01-23', 'planned', null);
insert into public.ai_workout_proposals (microcycle_id, scheduled_date) values ('${s(6)}', '2027-01-06');
`;

let db: PGlite;
function cliente() {
  const c = clienteDe(db);
  return {
    ...c,
    rpc: async (fn: string, args: Record<string, unknown>) => {
      if (fn !== "fn_protected_microcycle_ids") return { data: null, error: { code: "PGRST202", message: "rpc desconocida" } };
      const r = await db.query<{ ids: string[] }>("select public.fn_protected_microcycle_ids($1::uuid[]) as ids", [args.p_microcycle_ids]);
      return { data: r.rows[0]?.ids ?? [], error: null };
    },
  };
}
const filas = async <T>(sql: string) => (await db.query<T>(sql)).rows;

beforeEach(async () => {
  db = await bdEnMemoria(ESQUEMA);
  await db.exec(DATOS);
  participaciones.mockReset();
  participaciones.mockResolvedValue({
    data: [
      { carrera_id: CARRERA, event_date: "2027-02-07", name: "Vitoria", priority: "A" },
      { carrera_id: CARRERA_B, event_date: "2027-01-10", name: "Logroño", priority: "B" },
    ],
    error: null,
  });
});

describe("moverLosBloques", () => {
  it("corre 2 semanas lo que no tiene rastro; lo hecho se queda; el bloque en curso gana las semanas", async () => {
    const r = await moverLosBloques(cliente(), { planId: PLAN, coachId: ANA, hoy: HOY, semanasEsperadas: 2 });
    expect(r).toEqual({ ok: true, data: { semanas: 2, movidas: 5, respetadas: 1, quitadas: 0, nuevas: 2, sesiones: 4 } });

    const semanas = await filas<{ id: string; mesocycle_id: string; week_start: string }>(
      "select id, mesocycle_id, week_start from public.microcycles order by week_start, mesocycle_id",
    );
    expect(semanas.map((x) => `${x.mesocycle_id === B1 ? "B1" : "B2"} ${x.week_start}`)).toEqual([
      "B1 2026-11-30",
      "B1 2026-12-07",
      "B1 2026-12-14",
      "B1 2026-12-21",
      "B1 2026-12-28",
      "B1 2027-01-04",
      "B2 2027-01-11",
      "B2 2027-01-18",
      "B2 2027-01-25",
      "B2 2027-02-01",
    ]);
    // La semana con la sesión hecha no se mueve (ni su sesión planificada).
    expect(semanas.find((x) => x.id === s(3))?.week_start).toBe("2026-12-14");

    const sesiones = await filas<{ microcycle_id: string; scheduled_date: string; status: string }>(
      "select microcycle_id, scheduled_date, status from public.workout_assignments order by scheduled_date",
    );
    expect(sesiones.map((x) => `${x.scheduled_date} ${x.status}`)).toEqual([
      "2026-12-15 completed",
      "2026-12-17 planned",
      "2027-01-05 planned",
      "2027-01-07 planned",
      "2027-01-12 planned",
      "2027-02-06 planned",
    ]);
    expect(await filas("select scheduled_date from public.ai_workout_proposals")).toEqual([{ scheduled_date: "2027-01-20" }]);

    expect(await filas("select id, start_date, end_date from public.mesocycles order by start_date")).toEqual([
      { id: B1, start_date: "2026-11-30", end_date: "2027-01-10" },
      { id: B2, start_date: "2027-01-11", end_date: "2027-02-07" },
    ]);
    expect(await filas("select start_date, end_date, carrera_ancla_fecha from public.periodizations")).toEqual([
      { start_date: "2026-11-30", end_date: "2027-02-07", carrera_ancla_fecha: "2027-02-07" },
    ]);
  });

  it("hacia atrás quita la semana vacía que no cabe y corre el resto", async () => {
    // Las sesiones de la semana que cae en la de hoy, el domingo: quedan hoy, no en el pasado.
    await db.exec(`
      delete from public.workout_assignments where microcycle_id = '${s(3)}';
      update public.workout_assignments set scheduled_date = '2026-12-27' where microcycle_id = '${s(4)}';
      update public.carreras set fecha = '2027-01-17' where id = '${CARRERA}';
    `);
    participaciones.mockResolvedValue({ data: [{ carrera_id: CARRERA, event_date: "2027-01-17", name: "Vitoria", priority: "A" }], error: null });
    const r = await moverLosBloques(cliente(), { planId: PLAN, coachId: ANA, hoy: HOY, semanasEsperadas: -1 });
    expect(r.ok && r.data).toMatchObject({ semanas: -1, quitadas: 1 });
    const semanas = await filas<{ week_start: string }>("select week_start from public.microcycles order by week_start");
    expect(semanas.map((x) => x.week_start)).toEqual([
      "2026-11-30",
      "2026-12-07",
      "2026-12-14",
      "2026-12-21",
      "2026-12-28",
      "2027-01-04",
      "2027-01-11",
    ]);
    expect(await filas("select count(*)::int as n from public.microcycles where id = '" + s(3) + "'")).toEqual([{ n: 0 }]);
  });

  it("hacia atrás no pone ninguna sesión planificada en un día ya pasado de esta semana (M8)", async () => {
    // s4 (21-dic) caería en la de hoy (14-dic): sus sesiones del 22 y el 24 irían al 15 y el 17, ya pasados.
    await db.exec(`
      delete from public.workout_assignments where microcycle_id = '${s(3)}';
      update public.carreras set fecha = '2027-01-17' where id = '${CARRERA}';
    `);
    participaciones.mockResolvedValue({ data: [{ carrera_id: CARRERA, event_date: "2027-01-17", name: "Vitoria", priority: "A" }], error: null });
    const c = cliente();
    const r = await moverLosBloques(c, { planId: PLAN, coachId: ANA, hoy: HOY, semanasEsperadas: -1 });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/días ya pasados/);
    expect(c.escrituras()).toBe(0);
    expect(await filas("select scheduled_date from public.workout_assignments where microcycle_id = '" + s(4) + "' order by 1")).toEqual([
      { scheduled_date: "2026-12-22" },
      { scheduled_date: "2026-12-24" },
    ]);
  });

  it("con un choque no escribe nada", async () => {
    // Un test en la primera semana del Específico: no se mueve, y la de antes caería encima.
    await db.exec(`insert into public.microcycle_tests (microcycle_id) values ('${s(5)}');
      update public.carreras set fecha = '2027-01-31' where id = '${CARRERA}';`);
    participaciones.mockResolvedValue({ data: [{ carrera_id: CARRERA, event_date: "2027-01-31", name: "Vitoria", priority: "A" }], error: null });
    const c = cliente();
    const r = await moverLosBloques(c, { planId: PLAN, coachId: ANA, hoy: HOY, semanasEsperadas: 1 });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/No se puede mover/);
    expect(c.escrituras()).toBe(0);
  });

  it("un plan que recibe el del grupo no se mueve: lo desharía el siguiente «Aplicar» (B4)", async () => {
    const DEL_GRUPO = "30000000-0000-0000-0000-000000000009";
    await db.exec(`
      alter table public.periodizations add column group_plan_id uuid references public.periodizations(id) on delete set null;
      insert into public.periodizations (id, start_date, end_date) values ('${DEL_GRUPO}', '2026-11-30', '2027-01-24');
      update public.periodizations set group_plan_id = '${DEL_GRUPO}' where id = '${PLAN}';
    `);
    const c = cliente();
    const r = await moverLosBloques(c, { planId: PLAN, coachId: ANA, hoy: HOY, semanasEsperadas: 2 });
    expect(r).toEqual({ ok: false, error: "Este plan viene del grupo: muévelo en el grupo." });
    expect(c.escrituras()).toBe(0);
    expect(await filas("select week_start from public.microcycles where id = '" + s(8) + "'")).toEqual([{ week_start: "2027-01-18" }]);
  });

  it("si la carrera ha vuelto a cambiar, o el plan es de otro entrenador, no mueve", async () => {
    const c = cliente();
    expect(await moverLosBloques(c, { planId: PLAN, coachId: ANA, hoy: HOY, semanasEsperadas: 3 })).toMatchObject({ ok: false });
    expect(await moverLosBloques(c, { planId: PLAN, coachId: LUIS, hoy: HOY, semanasEsperadas: 2 })).toEqual({
      ok: false,
      error: "Temporada no encontrada.",
    });
    expect(c.escrituras()).toBe(0);
  });
});

describe("dejar donde están y anclar", () => {
  it("«Dejarlos donde están» solo cambia la fecha del ancla", async () => {
    const r = await dejarLosBloquesDondeEstan(cliente(), { planId: PLAN, coachId: ANA });
    expect(r).toEqual({ ok: true, data: { fecha: "2027-02-07" } });
    expect(await filas("select carrera_ancla_fecha, end_date from public.periodizations")).toEqual([
      { carrera_ancla_fecha: "2027-02-07", end_date: "2027-01-24" },
    ]);
    expect(await filas("select week_start from public.microcycles where id = '" + s(8) + "'")).toEqual([{ week_start: "2027-01-18" }]);
  });

  it("ancla a una A del atleta con su fecha; una B no; null quita el ancla", async () => {
    expect(await anclarLaTemporada(cliente(), { planId: PLAN, coachId: ANA, carreraId: CARRERA_B })).toEqual({
      ok: false,
      error: "Solo se ancla a una carrera A.",
    });
    expect(await anclarLaTemporada(cliente(), { planId: PLAN, coachId: ANA, carreraId: null })).toEqual({ ok: true, data: { carreraId: null, fecha: null } });
    expect(await anclarLaTemporada(cliente(), { planId: PLAN, coachId: ANA, carreraId: CARRERA })).toEqual({
      ok: true,
      data: { carreraId: CARRERA, fecha: "2027-02-07" },
    });
    expect(await filas("select carrera_ancla_id, carrera_ancla_fecha from public.periodizations")).toEqual([
      { carrera_ancla_id: CARRERA, carrera_ancla_fecha: "2027-02-07" },
    ]);
    expect(await anclarLaTemporada(cliente(), { planId: PLAN, coachId: LUIS, carreraId: CARRERA })).toEqual({
      ok: false,
      error: "Temporada no encontrada.",
    });
  });

  it("sin la migración dice que no está disponible", async () => {
    await db.exec("alter table public.periodizations drop column carrera_ancla_id, drop column carrera_ancla_fecha");
    expect(await anclarLaTemporada(cliente(), { planId: PLAN, coachId: ANA, carreraId: CARRERA })).toEqual({
      ok: false,
      error: "Anclar la temporada a su carrera A aún no está disponible.",
    });
  });
});
