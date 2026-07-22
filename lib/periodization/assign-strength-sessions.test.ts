import { describe, it, expect } from "vitest";

import {
  assignStrengthSessions,
  type SupabaseLike,
  type WeekSchedule,
} from "./assign-strength-sessions";
import { strengthDoseForStep } from "./strength-volume";

// ---------------------------------------------------------------------------
// Fake Supabase mínimo (mismo patrón que assign-catalog-workouts.test.ts): DOS
// semanas del MISMO mesociclo — así el peldaño de la escalera avanza de la 1ª a
// la 2ª— con sesiones de gym ya sembradas en `microcycle_plan_volume`, que es
// justo lo que seedPlanVolumeCore escribe cuando `athletes.includes_gym`.
// ---------------------------------------------------------------------------

interface FakeInsertedRow {
  microcycle_id: string;
  workout_id: number | null;
  scheduled_date: string;
  status: string;
  planned_tss: number | null;
  planned_duration_s: number | null;
  custom_description: string;
}

interface FakeExistingRow {
  microcycle_id: string;
  scheduled_date: string;
  workout_id: number | null;
  session_id: string | null;
  custom_description: string | null;
  status: string;
}

/** Chain fluent mínima: los métodos pass-through devuelven la misma chain y el
 *  `await` resuelve siempre al mismo `result` (cada tabla del fake sirve un
 *  único dataset fijo). */
function makeChain(result: unknown): Record<string, unknown> {
  const chain: Record<string, unknown> = {};
  const pass = () => chain;
  for (const m of ["select", "eq", "in", "order", "range", "limit", "is"]) chain[m] = pass;
  chain.single = () => Promise.resolve(result);
  chain.maybeSingle = () => Promise.resolve(result);
  chain.then = (resolve: (v: unknown) => void, reject?: (e: unknown) => void) =>
    Promise.resolve(result).then(resolve, reject);
  return chain;
}

const PERIO_ID = "10000000-0000-4000-8000-000000000001";
const ATHLETE_ID = "20000000-0000-4000-8000-000000000001";
const MESO_ID = "30000000-0000-4000-8000-000000000001";
const MICRO_1 = "40000000-0000-4000-8000-000000000001";
const MICRO_2 = "40000000-0000-4000-8000-000000000002";
const WEEK_1 = "2026-01-05"; // lunes
const WEEK_2 = "2026-01-12";
const DISC_CARRERA = 3;
const DISC_GYM = 4;

interface FakeOptions {
  /** Sesiones de gym sembradas por semana. Por defecto 2 en la 1ª, 1 en la 2ª. */
  gymSessions?: Partial<Record<string, number>>;
  /** El despliegue no tiene la disciplina `gimnasio`. */
  withoutGymDiscipline?: boolean;
  /** Días entrenables del atleta. */
  availableDays?: number[] | null;
  /** Asignaciones planificadas que ya existen en BD. */
  existing?: FakeExistingRow[];
}

function makeFakeSupabase(opts: FakeOptions = {}): {
  supabase: SupabaseLike;
  inserted: FakeInsertedRow[];
  deleteCalls: () => number;
} {
  const inserted: FakeInsertedRow[] = [];
  let deletes = 0;
  const gym = { [MICRO_1]: 2, [MICRO_2]: 1, ...(opts.gymSessions ?? {}) };

  const supabase: SupabaseLike = {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    from(table: string): any {
      switch (table) {
        case "disciplines":
          return makeChain({
            data: [
              { id: DISC_CARRERA, code: "carrera" },
              ...(opts.withoutGymDiscipline ? [] : [{ id: DISC_GYM, code: "gimnasio" }]),
            ],
            error: null,
          });
        case "mesocycles":
          return makeChain({ data: [{ id: MESO_ID }], error: null });
        case "microcycles":
          return makeChain({
            data: [
              { id: MICRO_1, week_start: WEEK_1, mesocycle_id: MESO_ID },
              { id: MICRO_2, week_start: WEEK_2, mesocycle_id: MESO_ID },
            ],
            error: null,
          });
        case "microcycle_plan_volume":
          return makeChain({
            data: [
              // Endurance: NO debe contarse como fuerza.
              { microcycle_id: MICRO_1, discipline_id: DISC_CARRERA, planned_sessions_count: 4 },
              { microcycle_id: MICRO_2, discipline_id: DISC_CARRERA, planned_sessions_count: 4 },
              { microcycle_id: MICRO_1, discipline_id: DISC_GYM, planned_sessions_count: gym[MICRO_1] },
              { microcycle_id: MICRO_2, discipline_id: DISC_GYM, planned_sessions_count: gym[MICRO_2] },
            ],
            error: null,
          });
        case "periodizations":
          return makeChain({ data: { athlete_id: ATHLETE_ID }, error: null });
        case "athletes":
          return makeChain({
            data: { available_days: opts.availableDays === undefined ? [1, 2, 3, 4, 5, 6, 7] : opts.availableDays },
            error: null,
          });
        case "workout_assignments": {
          const chain = makeChain({ data: opts.existing ?? [], error: null });
          chain.insert = (rows: FakeInsertedRow[]) => {
            inserted.push(...rows);
            return Promise.resolve({ error: null });
          };
          chain.delete = () => {
            deletes += 1;
            return makeChain({ error: null });
          };
          return chain;
        }
        default:
          throw new Error(`fake supabase: tabla no esperada en este test: "${table}"`);
      }
    },
  };
  return { supabase, inserted, deleteCalls: () => deletes };
}

/** Semana de endurance con las duras en martes (2) y jueves (4). */
const HARD_TUE_THU: WeekSchedule[] = [
  {
    microcycle_id: MICRO_1,
    days: [
      { day: 1, sessions: [{ zone: "Z2" }] },
      { day: 2, sessions: [{ zone: "Z4" }] },
      { day: 3, sessions: [] },
      { day: 4, sessions: [{ zone: "Z5" }] },
      { day: 5, sessions: [{ zone: "Z1" }] },
      { day: 6, sessions: [{ zone: "Z2" }] },
      { day: 7, sessions: [{ zone: "Z2" }] },
    ],
  },
];

/** ISO del día `day` (1=lunes) de la semana que empieza en `weekStart`. */
function dateOf(weekStart: string, day: number): string {
  const [y, m, d] = weekStart.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!) + (day - 1) * 86400000).toISOString().slice(0, 10);
}

describe("assignStrengthSessions — la fuerza llega al calendario (fase 2b)", () => {
  it("crea una asignación por sesión de gym sembrada, con workout_id null y la dosis en el título", async () => {
    const { supabase, inserted } = makeFakeSupabase();
    const res = await assignStrengthSessions(supabase, PERIO_ID);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.created).toBe(3); // 2 en la semana 1 + 1 en la semana 2
    expect(res.weeks).toBe(2);
    expect(inserted).toHaveLength(3);
    for (const row of inserted) {
      expect(row.workout_id).toBeNull();
      expect(row.status).toBe("planned");
      expect(row.custom_description).toMatch(/1RM/);
    }
  });

  it("la dosis PROGRESA por la escalera inversa: semana 1 → peldaño 0, semana 2 → peldaño 1", async () => {
    const { supabase, inserted } = makeFakeSupabase();
    await assignStrengthSessions(supabase, PERIO_ID);

    const w1 = inserted.filter((r) => r.microcycle_id === MICRO_1);
    const w2 = inserted.filter((r) => r.microcycle_id === MICRO_2);
    expect(w1.every((r) => r.custom_description === strengthDoseForStep(0).title)).toBe(true);
    expect(w2.every((r) => r.custom_description === strengthDoseForStep(1).title)).toBe(true);
    // Y es literalmente el título del entrenador.
    expect(w1[0]!.custom_description).toBe("3 x 8 (20) ~65% 1RM. R:1m30");
    expect(w2[0]!.custom_description).toBe("4 x 6 (12) ~75% 1RM. R:2m");
  });

  it("NO coloca la fuerza en los días duros del endurance (Robineau 2016)", async () => {
    const { supabase, inserted } = makeFakeSupabase();
    await assignStrengthSessions(supabase, PERIO_ID, HARD_TUE_THU);

    const w1 = inserted.filter((r) => r.microcycle_id === MICRO_1);
    expect(w1).toHaveLength(2);
    const hardDates = [dateOf(WEEK_1, 2), dateOf(WEEK_1, 4)];
    for (const row of w1) expect(hardDates).not.toContain(row.scheduled_date);
    // Ni las apila en el mismo día.
    expect(new Set(w1.map((r) => r.scheduled_date)).size).toBe(2);
  });

  it("respeta los días entrenables del atleta", async () => {
    const { supabase, inserted } = makeFakeSupabase({ availableDays: [1, 3, 5] });
    await assignStrengthSessions(supabase, PERIO_ID);

    const allowed = new Set([1, 3, 5].flatMap((d) => [dateOf(WEEK_1, d), dateOf(WEEK_2, d)]));
    for (const row of inserted) expect(allowed.has(row.scheduled_date)).toBe(true);
  });

  it("no escribe carga inventada: planned_tss y planned_duration_s van a null (v1 sin horas de gym)", async () => {
    const { supabase, inserted } = makeFakeSupabase();
    await assignStrengthSessions(supabase, PERIO_ID);
    for (const row of inserted) {
      expect(row.planned_tss).toBeNull();
      expect(row.planned_duration_s).toBeNull();
    }
  });
});

describe("assignStrengthSessions — idempotencia sin destruir nada ajeno", () => {
  it("no duplica: una semana que ya tiene su fuerza se salta entera", async () => {
    const existing: FakeExistingRow[] = [
      {
        microcycle_id: MICRO_1,
        scheduled_date: dateOf(WEEK_1, 3),
        workout_id: null,
        session_id: null,
        custom_description: strengthDoseForStep(0).title,
        status: "planned",
      },
      {
        microcycle_id: MICRO_1,
        scheduled_date: dateOf(WEEK_1, 5),
        workout_id: null,
        session_id: null,
        custom_description: strengthDoseForStep(0).title,
        status: "planned",
      },
    ];
    const { supabase, inserted } = makeFakeSupabase({ existing });
    const res = await assignStrengthSessions(supabase, PERIO_ID);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.skipped).toBe(2);
    // Solo se crea la de la semana 2, que no tenía ninguna.
    expect(inserted).toHaveLength(1);
    expect(inserted[0]!.microcycle_id).toBe(MICRO_2);
  });

  it("dos pasadas seguidas dejan el mismo número de asignaciones que una", async () => {
    const { supabase, inserted } = makeFakeSupabase();
    await assignStrengthSessions(supabase, PERIO_ID);
    const afterFirst = inserted.length;

    const second = makeFakeSupabase({
      existing: inserted.map((r) => ({
        microcycle_id: r.microcycle_id,
        scheduled_date: r.scheduled_date,
        workout_id: null,
        session_id: null,
        custom_description: r.custom_description,
        status: "planned",
      })),
    });
    await assignStrengthSessions(second.supabase, PERIO_ID);
    expect(second.inserted).toHaveLength(0);
    expect(afterFirst).toBe(3);
  });

  it("NUNCA borra: el texto libre del coach y las sesiones de biblioteca sobreviven", async () => {
    // Ambas tienen workout_id null — por eso el borrado por `workout_id is null`
    // sería destructivo y aquí no se hace ninguno.
    const existing: FakeExistingRow[] = [
      {
        microcycle_id: MICRO_1,
        scheduled_date: dateOf(WEEK_1, 3),
        workout_id: null,
        session_id: null,
        custom_description: "Rodaje suave, sin mirar el ritmo",
        status: "planned",
      },
      {
        microcycle_id: MICRO_1,
        scheduled_date: dateOf(WEEK_1, 5),
        workout_id: null,
        session_id: "90000000-0000-4000-8000-000000000001",
        custom_description: null,
        status: "planned",
      },
    ];
    const { supabase, inserted, deleteCalls } = makeFakeSupabase({ existing });
    const res = await assignStrengthSessions(supabase, PERIO_ID);

    expect(deleteCalls()).toBe(0);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    // Ninguna de las dos cuenta como fuerza → la semana 1 recibe sus 2 sesiones.
    expect(res.skipped).toBe(0);
    expect(inserted.filter((r) => r.microcycle_id === MICRO_1)).toHaveLength(2);
  });
});

describe("assignStrengthSessions — degradaciones seguras", () => {
  it("atleta sin gimnasio (sin filas de gym sembradas) → no crea nada", async () => {
    const { supabase, inserted } = makeFakeSupabase({ gymSessions: { [MICRO_1]: 0, [MICRO_2]: 0 } });
    const res = await assignStrengthSessions(supabase, PERIO_ID);
    expect(res).toEqual({ ok: true, created: 0, skipped: 0, weeks: 0 });
    expect(inserted).toHaveLength(0);
  });

  it("despliegue sin la disciplina gimnasio → no crea nada y no falla", async () => {
    const { supabase, inserted } = makeFakeSupabase({ withoutGymDiscipline: true });
    const res = await assignStrengthSessions(supabase, PERIO_ID);
    expect(res).toEqual({ ok: true, created: 0, skipped: 0, weeks: 0 });
    expect(inserted).toHaveLength(0);
  });

  it("sin `weekSchedules` (su hermana falló) la fuerza SIGUE colocándose", async () => {
    const { supabase, inserted } = makeFakeSupabase();
    const res = await assignStrengthSessions(supabase, PERIO_ID, []);
    expect(res.ok).toBe(true);
    expect(inserted).toHaveLength(3);
  });

  it("atleta sin available_days declarados → cae a los 7 días", async () => {
    const { supabase, inserted } = makeFakeSupabase({ availableDays: null });
    await assignStrengthSessions(supabase, PERIO_ID);
    expect(inserted).toHaveLength(3);
  });
});
