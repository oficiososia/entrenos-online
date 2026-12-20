// @vitest-environment node
/**
 * DESHACER un «Mover los bloques» (B1/B2) DE VERDAD sobre Postgres en memoria
 * (PGlite), con el `unique (mesocycle_id, week_start)` real: la instantánea
 * de antes (`instantaneaDe(leerTemporada)`), el «Mover» de verdad
 * (`moverLosBloques`) y `restaurarInstantanea`. Comprueba que las semanas
 * vuelven a sus lunes sin chocar (también cuando «Mover» creó semanas en el
 * hueco), que vuelven las fechas y el ancla de la temporada, y que si no se
 * puede sin pisar, no se escribe NADA.
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, bdEnMemoria, clienteDe } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const participaciones = vi.fn();
vi.mock("@/lib/carreras/leer-carreras", () => ({
  leerObjetivosEfectivos: (...a: unknown[]) => participaciones(...a),
}));

import { moverLosBloques } from "./ancla-mover";
import { instantaneaDe, type ContenidoDeInstantanea } from "./instantanea";
import { MENSAJE_PISA_SEMANAS, leerTemporada, restaurarInstantanea } from "./instantanea-queries";

const ANA = "00000000-0000-0000-0000-0000000000a1";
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

/** Todo lo que «Mover» toca, para comparar antes y después. */
async function foto() {
  return {
    plan: await filas("select start_date, end_date, carrera_ancla_id, carrera_ancla_fecha from public.periodizations"),
    bloques: await filas("select id, start_date, end_date from public.mesocycles order by id"),
    semanas: await filas("select id, mesocycle_id, week_start from public.microcycles order by id"),
    sesiones: await filas("select id, microcycle_id, scheduled_date, status from public.workout_assignments order by id"),
  };
}

async function instantanea(): Promise<ContenidoDeInstantanea> {
  const t = await leerTemporada(cliente(), PLAN);
  if (!t) throw new Error("no se leyó la temporada");
  return instantaneaDe(t);
}

const carreraEn = async (fecha: string) => {
  await db.exec(`update public.carreras set fecha = '${fecha}' where id = '${CARRERA}'`);
  participaciones.mockResolvedValue({ data: [{ carrera_id: CARRERA, event_date: fecha, name: "Vitoria", priority: "A" }], error: null });
};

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

describe("deshacer «Mover los bloques»", () => {
  it("hacia delante, con semanas nuevas en el hueco: todo vuelve, también las fechas y el ancla de la temporada", async () => {
    const antes = await foto();
    const contenido = await instantanea();
    expect(contenido.temporada).toEqual({ start_date: "2026-11-30", end_date: "2027-01-24", carrera_ancla_id: CARRERA, carrera_ancla_fecha: "2027-01-24" });

    const m = await moverLosBloques(cliente(), { planId: PLAN, coachId: ANA, hoy: HOY, semanasEsperadas: 2 });
    expect(m.ok && m.data.nuevas).toBe(2);
    expect(await foto()).not.toEqual(antes);

    const r = await restaurarInstantanea(cliente(), PLAN, contenido);
    expect(r).toEqual({ ok: true, data: { puestas: 4, borradas: 0, conservadas: 0 } });
    expect(await foto()).toEqual(antes);
  });

  it("hacia atrás, con la semana vacía quitada: vuelve a su lunes sin chocar con la que ocupó su sitio", async () => {
    await db.exec(`
      delete from public.workout_assignments where microcycle_id = '${s(3)}';
      update public.workout_assignments set scheduled_date = '2026-12-27' where microcycle_id = '${s(4)}';
    `);
    await carreraEn("2027-01-17");
    const antes = await foto();
    const contenido = await instantanea();

    const m = await moverLosBloques(cliente(), { planId: PLAN, coachId: ANA, hoy: HOY, semanasEsperadas: -1 });
    expect(m.ok && m.data.quitadas).toBe(1);

    const r = await restaurarInstantanea(cliente(), PLAN, contenido);
    expect(r.ok).toBe(true);
    expect(await foto()).toEqual(antes);
  });

  it("si una semana nueva ya tiene una sesión (no se puede quitar antes), se niega sin escribir nada", async () => {
    const contenido = await instantanea();
    const m = await moverLosBloques(cliente(), { planId: PLAN, coachId: ANA, hoy: HOY, semanasEsperadas: 2 });
    expect(m.ok).toBe(true);
    // El entrenador pone una sesión en la semana nueva del 21-dic (donde tiene que volver s4).
    await db.exec(`
      insert into public.workout_assignments (microcycle_id, scheduled_date)
      select id, '2026-12-23' from public.microcycles where mesocycle_id = '${B1}' and week_start = '2026-12-21';
    `);
    const despues = await foto();

    const c = cliente();
    const r = await restaurarInstantanea(c, PLAN, contenido);
    expect(r).toEqual({ ok: false, error: MENSAJE_PISA_SEMANAS });
    expect(c.escrituras()).toBe(0);
    expect(await foto()).toEqual(despues);
  });

  it("una instantánea vieja (sin la temporada) no toca las fechas del plan", async () => {
    const vieja: ContenidoDeInstantanea = { ...(await instantanea()) };
    delete vieja.temporada;
    const m = await moverLosBloques(cliente(), { planId: PLAN, coachId: ANA, hoy: HOY, semanasEsperadas: 2 });
    expect(m.ok).toBe(true);
    const r = await restaurarInstantanea(cliente(), PLAN, vieja);
    expect(r.ok).toBe(true);
    expect(await filas("select end_date, carrera_ancla_fecha from public.periodizations")).toEqual([{ end_date: "2027-02-07", carrera_ancla_fecha: "2027-02-07" }]);
  });
});
