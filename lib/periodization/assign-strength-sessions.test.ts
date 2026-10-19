import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import {
  assignStrengthSessions,
  diasDeGymDeLaMiniSemana,
  colocarGymDeLaMiniSemana,
  type SupabaseLike,
  type WeekSchedule,
} from "./assign-strength-sessions";
import { strengthDoseForStep } from "./strength-volume";
import { makeCannedChain } from "./test-helpers/fake-supabase";

/**
 * RELOJ CONGELADO (GUARDA DEL PASADO, J8): fixtures con fechas FIJAS de enero
 * de 2026 — sin reloj congelado, el tiempo real las vuelve semanas VIVIDAS y
 * la guarda de `assignStrengthSessions` (ni semana vivida ni día vivido) las
 * saltaría: los tests caducaban solos. Congelado antes del fixture, todo es
 * futuro y la colocación es la de siempre. Patrón de foto-fill-horizonte.
 */
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(2026, 0, 1, 12, 0, 0));
});
afterEach(() => {
  vi.useRealTimers();
});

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
  is_manual_override?: boolean;
}

interface FakeExistingRow {
  microcycle_id: string;
  scheduled_date: string;
  workout_id: number | null;
  session_id: string | null;
  custom_description: string | null;
  status: string;
}

/**
 * Chain fluent mínima — desde la cirugía de duplicación 2026-08-21 vive en
 * test-helpers/fake-supabase.ts; aquí solo queda la lista EXACTA de métodos
 * pass-through que tenía la copia local (con `is`, sin `neq`/`not`).
 */
const makeChain = (result: unknown) =>
  makeCannedChain(result, ["select", "eq", "in", "order", "range", "limit", "is"]);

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
  /** Mini semana PROPIA del bloque: sus sesiones de gym caen en estos días (F5). */
  miniSemanaGymDias?: number[];
  /** Sesiones de gym sembradas por semana. Por defecto 2 en la 1ª, 1 en la 2ª. */
  gymSessions?: Partial<Record<string, number>>;
  /** El despliegue no tiene la disciplina `gimnasio`. */
  withoutGymDiscipline?: boolean;
  /** Días entrenables del atleta. */
  availableDays?: number[] | null;
  /** `athletes.equipment_profile` (JSONB) — material del atleta (v3). */
  equipmentProfile?: Record<string, unknown> | null;
  /** `microcycles.microcycle_type` persistido por semana (ausente = NULL). */
  microcycleTypes?: Partial<Record<string, string>>;
  /** Asignaciones planificadas que ya existen en BD. */
  existing?: FakeExistingRow[];
  /** El catálogo de fuerza (v2) todavía no está desplegado en esta BD. */
  withoutStrengthCatalog?: boolean;
  /**
   * `training_phases.code` del mesociclo. Por defecto "base". "descarga" →
   * MotorPhase "taper" → `maxSessionsPerDay = 1`, que es donde la fuerza NO
   * puede compartir día con nada (la semana de afilar reduce frecuencia).
   */
  phaseCode?: string;
  /**
   * J1 · eventos del atleta (`athlete_goal_events`). `undefined` = la tabla NI
   * EXISTE (el default lanza) → camino fail-soft de `cargarReservasDeCarrera`:
   * la fuerza se coloca como siempre. Con array, responde normal.
   */
  goalEvents?: Array<{
    id: string;
    name: string;
    event_date: string;
    priority: string;
    distance: string | null;
    periodization_id: string | null;
    created_at: string;
  }>;
}

/** Una línea de ejercicio tal y como llega a `strength_session_items`. */
interface FakeItemRow {
  assignment_id: string;
  exercise_id: number;
  ord: number;
  sets: number;
  reps: number | null;
  duration_s: number | null;
  pct_1rm: number | null;
  rest_s: number;
  principal: boolean;
}

/**
 * Catálogo mínimo del fake — un ejercicio por régimen, suficiente para que
 * `buildStrengthSession` encuentre candidatos y para comprobar la invariante
 * del %1RM sin depender del seed real de 39 filas.
 */
const FAKE_EXERCISES = [
  { id: 101, code: "sentadilla_trasera" },
  { id: 102, code: "peso_muerto" },
  { id: 103, code: "peso_muerto_rumano" },
  { id: 104, code: "elevacion_talones_pie" },
  { id: 105, code: "plancha_frontal" },
  { id: 106, code: "salto_cajon" },
  { id: 107, code: "cmj" },
  { id: 108, code: "hip_thrust" },
  { id: 109, code: "press_banca" },
  { id: 110, code: "dominada" },
];

function makeFakeSupabase(opts: FakeOptions = {}): {
  supabase: SupabaseLike;
  inserted: FakeInsertedRow[];
  items: FakeItemRow[];
  deleteCalls: () => number;
} {
  const inserted: FakeInsertedRow[] = [];
  const items: FakeItemRow[] = [];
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
          // `phase_id`/`order_index` alimentan la fase de FUERZA (v2): fase 1 =
          // `base`, primer mesociclo del plan -> adaptación anatómica.
        {
          const chain = makeChain({
            data: [{ id: MESO_ID, phase_id: 1, order_index: 0 }],
            error: null,
          });
          // F5: `leerMiniSemanaDelMesociclo` pide `maybeSingle` (id + bandera).
          if (opts.miniSemanaGymDias) {
            chain.maybeSingle = () =>
              Promise.resolve({ data: { id: MESO_ID, semana_tipo_propia: true }, error: null });
          }
          return chain;
        }
        case "mesocycle_week_sessions":
          return makeChain({
            data: (opts.miniSemanaGymDias ?? []).map((d, i) => ({
              id: `50000000-0000-4000-8000-00000000000${i}`,
              mesocycle_id: MESO_ID,
              day_of_week: d,
              orden: 0,
              discipline: "gimnasio",
              tipo: "gym",
              zonas: null,
              caracter: null,
              duracion_s: null,
              nota: null,
            })),
            error: null,
          });
        case "training_phases":
          return makeChain({ data: [{ id: 1, code: opts.phaseCode ?? "base" }], error: null });
        case "microcycles":
          return makeChain({
            data: [
              {
                id: MICRO_1,
                week_start: WEEK_1,
                mesocycle_id: MESO_ID,
                microcycle_type: opts.microcycleTypes?.[MICRO_1] ?? null,
              },
              {
                id: MICRO_2,
                week_start: WEEK_2,
                mesocycle_id: MESO_ID,
                microcycle_type: opts.microcycleTypes?.[MICRO_2] ?? null,
              },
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
        case "athlete_goal_events":
          // `undefined` = tabla ausente (lanza como el default) → fail-soft.
          if (opts.goalEvents === undefined)
            throw new Error(`fake supabase: tabla no esperada en este test: "${table}"`);
          return makeChain({ data: opts.goalEvents, error: null });
        case "athletes":
          return makeChain({
            data: {
              available_days: opts.availableDays === undefined ? [1, 2, 3, 4, 5, 6, 7] : opts.availableDays,
              equipment_profile: opts.equipmentProfile ?? null,
            },
            error: null,
          });
        case "workout_assignments": {
          const chain = makeChain({ data: opts.existing ?? [], error: null });
          chain.insert = (rows: FakeInsertedRow[]) => {
            inserted.push(...rows);
            // El código pide `.select(...)` tras insertar para recuperar los ids
            // y colgar los ejercicios. Se devuelve un id derivado de la clave
            // natural para que el mapeo del test sea comprobable a ojo.
            const back = rows.map((r) => ({
              id: `assignment-${r.microcycle_id}-${r.scheduled_date}`,
              microcycle_id: r.microcycle_id,
              scheduled_date: r.scheduled_date,
            }));
            const insertChain: Record<string, unknown> = {
              select: () => Promise.resolve({ data: back, error: null }),
              then: (resolve: (v: unknown) => void) =>
                Promise.resolve({ data: back, error: null }).then(resolve),
            };
            return insertChain;
          };
          chain.delete = () => {
            deletes += 1;
            return makeChain({ error: null });
          };
          return chain;
        }
        case "strength_exercises":
          return makeChain(
            opts.withoutStrengthCatalog
              ? { data: null, error: { message: 'relation "strength_exercises" does not exist' } }
              : { data: FAKE_EXERCISES, error: null },
          );
        case "strength_session_items": {
          const chain = makeChain({ data: [], error: null });
          chain.insert = (rows: FakeItemRow[]) => {
            items.push(...rows);
            return Promise.resolve({ error: null });
          };
          return chain;
        }
        default:
          throw new Error(`fake supabase: tabla no esperada en este test: "${table}"`);
      }
    },
  };
  return { supabase, inserted, items, deleteCalls: () => deletes };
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
    // Las dos semanas son de CARGA (tipo persistido): sin tipar, la 2.ª de un
    // mesociclo de solo 2 semanas se derivaría como descarga y volvería al 0.
    const { supabase, inserted } = makeFakeSupabase({ microcycleTypes: { [MICRO_1]: "C", [MICRO_2]: "C" } });
    await assignStrengthSessions(supabase, PERIO_ID);

    const w1 = inserted.filter((r) => r.microcycle_id === MICRO_1);
    const w2 = inserted.filter((r) => r.microcycle_id === MICRO_2);
    // Base temprana = adaptación anatómica, que va siempre en CIRCUITO: el
    // título lleva su descanso de circuito (20" entre ejercicios / 3' entre
    // vueltas). El peldaño 1 es el 4x8 que se añadió con su corpus 2024-26.
    expect(w1.every((r) => r.custom_description === strengthDoseForStep(0, "circuito").title)).toBe(true);
    expect(w2.every((r) => r.custom_description === strengthDoseForStep(1, "circuito").title)).toBe(true);
    // Y es literalmente el título del entrenador.
    expect(w1[0]!.custom_description).toBe('3 x 8 (20) ~65% 1RM. R:20"/3m00');
    expect(w2[0]!.custom_description).toBe('4 x 8 (16) ~70% 1RM. R:20"/3m00');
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
    // Sin esta guarda, "no insertar nada" satisfacia el test.
    expect(inserted.length).toBeGreaterThan(0);
    for (const row of inserted) expect(allowed.has(row.scheduled_date)).toBe(true);
  });

  it("no escribe carga inventada: planned_tss y planned_duration_s van a null (v1 sin horas de gym)", async () => {
    const { supabase, inserted } = makeFakeSupabase();
    await assignStrengthSessions(supabase, PERIO_ID);
    expect(inserted.length).toBeGreaterThan(0);
    for (const row of inserted) {
      expect(row.planned_tss).toBeNull();
      expect(row.planned_duration_s).toBeNull();
    }
  });

  it("marca is_manual_override=true: la fuerza es contenido prescrito por el entrenador, nunca regenerable por el motor", async () => {
    const { supabase, inserted } = makeFakeSupabase();
    await assignStrengthSessions(supabase, PERIO_ID);
    expect(inserted.length).toBeGreaterThan(0);
    for (const row of inserted) {
      expect(row.is_manual_override).toBe(true);
    }
  });
});

describe("assignStrengthSessions — la DESCARGA vuelve al primer peldaño (decisión del entrenador 2026-10-19)", () => {
  it("semana REC de un mesociclo de carga → peldaño 0 (3x8 ~65%) en vez del de su posición", async () => {
    const { supabase, inserted } = makeFakeSupabase({ microcycleTypes: { [MICRO_1]: "C", [MICRO_2]: "REC" } });
    await assignStrengthSessions(supabase, PERIO_ID, HARD_TUE_THU);

    const w1 = inserted.filter((r) => r.microcycle_id === MICRO_1);
    const w2 = inserted.filter((r) => r.microcycle_id === MICRO_2);
    // La 2.ª semana ocupa la posición 1 (4x8 sin la regla); como es REC vuelve al 3x8.
    expect(w1.every((r) => r.custom_description === strengthDoseForStep(0, "circuito").title)).toBe(true);
    expect(w2.every((r) => r.custom_description === strengthDoseForStep(0, "circuito").title)).toBe(true);
    expect(w2[0]!.custom_description).toBe('3 x 8 (20) ~65% 1RM. R:20"/3m00');
  });

  it("título y ejercicios usan el MISMO peldaño: el principal de la semana REC lleva 3x8 al 65%", async () => {
    // En «específico» (mxs) el principal sí toma la escalera medida (en
    // adaptación anatómica lleva su banda de fase). Control: la misma semana
    // en carga lleva el peldaño 1 (4x8 al 70%).
    const rec = makeFakeSupabase({ phaseCode: "especifico", microcycleTypes: { [MICRO_1]: "C", [MICRO_2]: "REC" } });
    await assignStrengthSessions(rec.supabase, PERIO_ID);
    const carga = makeFakeSupabase({ phaseCode: "especifico", microcycleTypes: { [MICRO_1]: "C", [MICRO_2]: "C" } });
    await assignStrengthSessions(carga.supabase, PERIO_ID);

    const principalRec = rec.items.filter((i) => i.principal && i.assignment_id.includes(MICRO_2));
    const principalCarga = carga.items.filter((i) => i.principal && i.assignment_id.includes(MICRO_2));
    expect(principalRec.length).toBeGreaterThan(0);
    for (const it of principalRec) expect([it.sets, it.reps, it.pct_1rm]).toEqual([3, 8, 65]);
    expect(principalCarga.length).toBeGreaterThan(0);
    for (const it of principalCarga) expect([it.sets, it.reps, it.pct_1rm]).toEqual([4, 8, 70]);
  });

  it("el tipo AJUSTE también es descarga", async () => {
    const { supabase, inserted } = makeFakeSupabase({ microcycleTypes: { [MICRO_1]: "C", [MICRO_2]: "AJUSTE" } });
    await assignStrengthSessions(supabase, PERIO_ID);
    const w2 = inserted.filter((r) => r.microcycle_id === MICRO_2);
    expect(w2[0]!.custom_description).toBe(strengthDoseForStep(0, "circuito").title);
  });

  it("semana REC en MANTENIMIENTO (taper/carrera) → sin cambio: no se baja la carga", async () => {
    const { supabase, inserted } = makeFakeSupabase({
      phaseCode: "descarga",
      microcycleTypes: { [MICRO_1]: "C", [MICRO_2]: "REC" },
    });
    await assignStrengthSessions(supabase, PERIO_ID);
    const w2 = inserted.filter((r) => r.microcycle_id === MICRO_2);
    // Mantenimiento es acumulado: el peldaño de la posicion 1 (4x8 ~70%), intacto.
    expect(w2[0]!.custom_description).toBe(strengthDoseForStep(1, "acumulado").title);
  });

  it("una semana de CARGA con tipo persistido no se toca (la 2.ª sigue en el peldaño 1)", async () => {
    const { supabase, inserted } = makeFakeSupabase({ microcycleTypes: { [MICRO_1]: "C", [MICRO_2]: "C" } });
    await assignStrengthSessions(supabase, PERIO_ID);
    const w2 = inserted.filter((r) => r.microcycle_id === MICRO_2);
    expect(w2[0]!.custom_description).toBe(strengthDoseForStep(1, "circuito").title);
  });
});

describe("assignStrengthSessions — tope compartido de sesiones/dia (fix 'fuerza apilada')", () => {
  /**
   * Semana ADVERSARIAL (misma forma que el fixture equivalente de
   * strength-volume.test.ts): los dias 1, 4 y 7 YA tienen 2 sesiones de
   * endurance — el tope que `capSessionsByDays` aplico al sembrar la foto
   * (`seed-plan-volume-core.ts`, fase != taper → maxPerDay=2); 2, 3, 5 y 6
   * estan libres. El dia 7 es el mas alejado de la 1ª eleccion (dia 2), asi
   * que sin el tope el criterio de "separacion" ganaba y apilaba ahi una 3ª
   * sesion — el bug medido: 67 de 271 dias con "2 de catalogo + 1 de fuerza".
   */
  const DOS_DIAS_A_TOPE: WeekSchedule[] = [
    {
      microcycle_id: MICRO_1,
      days: [
        { day: 1, sessions: [{ zone: "Z2" }, { zone: "Z2" }] },
        { day: 2, sessions: [] },
        { day: 3, sessions: [] },
        { day: 4, sessions: [{ zone: "Z2" }, { zone: "Z2" }] },
        { day: 5, sessions: [] },
        { day: 6, sessions: [] },
        { day: 7, sessions: [{ zone: "Z2" }, { zone: "Z2" }] },
      ],
    },
  ];

  it("no apila una 3ª sesion en un dia ya a tope (2) si hay otro dia con hueco", async () => {
    const { supabase, inserted } = makeFakeSupabase({
      gymSessions: { [MICRO_1]: 2, [MICRO_2]: 0 },
    });
    await assignStrengthSessions(supabase, PERIO_ID, DOS_DIAS_A_TOPE);

    const w1 = inserted.filter((r) => r.microcycle_id === MICRO_1);
    expect(w1).toHaveLength(2);
    const yaATope = new Set([dateOf(WEEK_1, 1), dateOf(WEEK_1, 4), dateOf(WEEK_1, 7)]);
    for (const row of w1) {
      expect(yaATope.has(row.scheduled_date)).toBe(false);
    }
    // Y sigue sin apilarlas entre si (criterio de separacion de siempre).
    expect(new Set(w1.map((r) => r.scheduled_date)).size).toBe(2);
  });

  it("cuando TODOS los dias entrenables ya estan a tope, la fuerza se coloca igual (nunca se pierde una sesion)", async () => {
    const todosATope: WeekSchedule[] = [
      {
        microcycle_id: MICRO_1,
        days: [
          { day: 1, sessions: [{ zone: "Z2" }, { zone: "Z2" }] },
          { day: 2, sessions: [{ zone: "Z2" }, { zone: "Z2" }] },
        ],
      },
    ];
    const { supabase, inserted } = makeFakeSupabase({
      gymSessions: { [MICRO_1]: 2, [MICRO_2]: 0 },
      availableDays: [1, 2],
    });
    await assignStrengthSessions(supabase, PERIO_ID, todosATope);

    const w1 = inserted.filter((r) => r.microcycle_id === MICRO_1);
    // Semana genuinamente saturada: las 2 sesiones se crean de todos modos.
    expect(w1).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// COMPARTIR DIA (doctrina del entrenador 2026-08-16, reparto-gimnasio.ts)
//
// La siembra de la foto ya NO le reserva un hueco entero a la sesion de fuerza
// que se empareja con una de resistencia SUAVE: ese es el primer escalon del
// orden de cesion. Si la auditoria de aqui siguiera contando esa fuerza como
// "tope de dia superado", `calendario_ajustado` saltaria en TODO plan de un
// atleta con agenda justa — un aviso que salta siempre no informa de nada.
//
// Pero la excepcion NO es una amnistia: solo cubre 1 sesion de fuerza sobre un
// dia cuyas sesiones son TODAS Z1/Z2 y fuera del taper.
// ---------------------------------------------------------------------------

describe("assignStrengthSessions — la fuerza que COMPARTE dia con resistencia suave no es un desborde", () => {
  const dosZ2: WeekSchedule[] = [
    {
      microcycle_id: MICRO_1,
      days: [
        { day: 1, sessions: [{ zone: "Z2" }, { zone: "Z2" }] },
        { day: 2, sessions: [{ zone: "Z2" }, { zone: "Z2" }] },
      ],
    },
  ];

  it("dia con 2 sesiones Z2 + 1 de fuerza → NO cuenta como tope superado", async () => {
    const { supabase } = makeFakeSupabase({
      gymSessions: { [MICRO_1]: 2, [MICRO_2]: 0 },
      availableDays: [1, 2],
    });
    const res = await assignStrengthSessions(supabase, PERIO_ID, dosZ2);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.placementBreaches.overCapacity).toBe(0);
    expect(res.placementBreaches.details.some((d) => d.includes("se apilo"))).toBe(false);
  });

  it("pero con TEMPO (Z3) el dia SI cuenta: el corte esta en el umbral, no en el gusto", async () => {
    const conZ3: WeekSchedule[] = [
      {
        microcycle_id: MICRO_1,
        days: [
          { day: 1, sessions: [{ zone: "Z3" }, { zone: "Z2" }] },
          { day: 2, sessions: [{ zone: "Z3" }, { zone: "Z2" }] },
        ],
      },
    ];
    const { supabase } = makeFakeSupabase({
      gymSessions: { [MICRO_1]: 2, [MICRO_2]: 0 },
      availableDays: [1, 2],
    });
    const res = await assignStrengthSessions(supabase, PERIO_ID, conZ3);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.placementBreaches.overCapacity).toBeGreaterThan(0);
  });

  it("y una DURA (Z4+) sigue contando por su propio canal (interferencia demostrada)", async () => {
    const conDura: WeekSchedule[] = [
      {
        microcycle_id: MICRO_1,
        days: [
          { day: 1, sessions: [{ zone: "Z5" }, { zone: "Z2" }] },
          { day: 2, sessions: [{ zone: "Z5" }, { zone: "Z2" }] },
        ],
      },
    ];
    const { supabase } = makeFakeSupabase({
      gymSessions: { [MICRO_1]: 2, [MICRO_2]: 0 },
      availableDays: [1, 2],
    });
    const res = await assignStrengthSessions(supabase, PERIO_ID, conDura);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.placementBreaches.strengthWithHard).toBeGreaterThan(0);
    expect(res.placementBreaches.overCapacity).toBeGreaterThan(0);
  });

  it("un dia VACIO de resistencia no 'comparte' nada: si supera el tope, cuenta", async () => {
    // Taper (maxSessionsPerDay = 1): 1 sesion de resistencia + 1 de fuerza en
    // el unico dia disponible YA es desborde — en afilamiento no se comparte.
    const taper: WeekSchedule[] = [
      { microcycle_id: MICRO_1, days: [{ day: 1, sessions: [{ zone: "Z2" }] }] },
    ];
    const { supabase } = makeFakeSupabase({
      gymSessions: { [MICRO_1]: 1, [MICRO_2]: 0 },
      availableDays: [1],
      phaseCode: "descarga",
    });
    const res = await assignStrengthSessions(supabase, PERIO_ID, taper);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.placementBreaches.overCapacity).toBeGreaterThan(0);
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
    // Ninguna de las dos cuenta como fuerza (no se saltan por «ya hay fuerza»)…
    expect(res.skipped).toBe(0);
    // …pero las dos son del ENTRENADOR (semanas-del-entrenador.ts): la semana 1
    // es suya y la fuerza del motor no se suma encima. La semana 2 sí la recibe.
    expect(res.semanasDelEntrenadorExcluidas).toBe(1);
    expect(inserted.filter((r) => r.microcycle_id === MICRO_1)).toHaveLength(0);
    expect(inserted.filter((r) => r.microcycle_id === MICRO_2).length).toBeGreaterThan(0);
  });
});

describe("assignStrengthSessions — degradaciones seguras", () => {
  it("atleta sin gimnasio (sin filas de gym sembradas) → no crea nada", async () => {
    const { supabase, inserted } = makeFakeSupabase({ gymSessions: { [MICRO_1]: 0, [MICRO_2]: 0 } });
    const res = await assignStrengthSessions(supabase, PERIO_ID);
    expect(res).toEqual({
      ok: true,
      created: 0,
      skipped: 0,
      weeks: 0,
      items: 0,
      // GUARDA DEL PASADO (J8): campos nuevos del resultado, en 0 aqui — con
      // el reloj congelado antes del fixture no hay nada vivido que excluir.
      semanasVividasExcluidas: 0,
      semanasDelEntrenadorExcluidas: 0,
      diasVividosExcluidos: 0,
      // Auditoria de separacion (fuerza junto a dura / tope por dia): el
      // campo TIENE que estar aunque no se coloque nada — este test compara
      // la forma COMPLETA del resultado a proposito.
      placementBreaches: {
        twoHardSameDay: 0,
        overCapacity: 0,
        strengthWithHard: 0,
        sameSystemTooClose: 0,
        outsideAllowedDays: 0,
        details: [],
      },
    });
    expect(inserted).toHaveLength(0);
  });

  it("despliegue sin la disciplina gimnasio → no crea nada y no falla", async () => {
    const { supabase, inserted } = makeFakeSupabase({ withoutGymDiscipline: true });
    const res = await assignStrengthSessions(supabase, PERIO_ID);
    expect(res).toEqual({
      ok: true,
      created: 0,
      skipped: 0,
      weeks: 0,
      items: 0,
      // GUARDA DEL PASADO (J8): campos nuevos del resultado, en 0 aqui — con
      // el reloj congelado antes del fixture no hay nada vivido que excluir.
      semanasVividasExcluidas: 0,
      semanasDelEntrenadorExcluidas: 0,
      diasVividosExcluidos: 0,
      // Auditoria de separacion (fuerza junto a dura / tope por dia): el
      // campo TIENE que estar aunque no se coloque nada — este test compara
      // la forma COMPLETA del resultado a proposito.
      placementBreaches: {
        twoHardSameDay: 0,
        overCapacity: 0,
        strengthWithHard: 0,
        sameSystemTooClose: 0,
        outsideAllowedDays: 0,
        details: [],
      },
    });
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

// ---------------------------------------------------------------------------
// v2 — los EJERCICIOS llegan al calendario, no solo la dosis
// ---------------------------------------------------------------------------

describe("assignStrengthSessions — los ejercicios de cada sesión (catálogo v2)", () => {
  it("cada asignación creada se lleva sus líneas de ejercicio", async () => {
    const { supabase, inserted, items } = makeFakeSupabase();
    const res = await assignStrengthSessions(supabase, PERIO_ID, HARD_TUE_THU);

    expect(res.ok).toBe(true);
    expect(inserted).toHaveLength(3);
    expect(items.length).toBeGreaterThan(0);
    if (res.ok) expect(res.items).toBe(items.length);

    // Toda asignación insertada tiene al menos una línea, y ninguna línea
    // cuelga de una asignación que no se creó.
    const assignmentIds = new Set(
      inserted.map((r) => `assignment-${r.microcycle_id}-${r.scheduled_date}`),
    );
    const withItems = new Set(items.map((i) => i.assignment_id));
    expect(withItems).toEqual(assignmentIds);
  });

  it("LA INVARIANTE: solo las líneas con carga llevan %1RM; el resto va a null", async () => {
    const { supabase, items } = makeFakeSupabase();
    await assignStrengthSessions(supabase, PERIO_ID, HARD_TUE_THU);

    // Una plancha (isométrico) nunca puede llevar %1RM ni repeticiones.
    const planchas = items.filter((i) => i.exercise_id === 105);
    expect(planchas.length).toBeGreaterThan(0);
    for (const p of planchas) {
      expect(p.pct_1rm).toBeNull();
      expect(p.reps).toBeNull();
      expect(p.duration_s).toBeGreaterThan(0);
    }

    // Y ninguna línea puede tener reps y duración a la vez (el CHECK de la BD
    // lo rechazaría; aquí se verifica que el motor nunca lo intenta).
    for (const i of items) {
      expect(i.reps == null).not.toBe(i.duration_s == null);
    }
  });

  it("el orden `ord` es 1..n dentro de cada asignación, sin huecos ni repetidos", async () => {
    const { supabase, items } = makeFakeSupabase();
    await assignStrengthSessions(supabase, PERIO_ID, HARD_TUE_THU);

    const byAssignment = new Map<string, number[]>();
    for (const i of items) {
      const list = byAssignment.get(i.assignment_id) ?? [];
      list.push(i.ord);
      byAssignment.set(i.assignment_id, list);
    }
    expect(byAssignment.size).toBeGreaterThan(0);
    for (const [assignment, ords] of byAssignment) {
      const sorted = [...ords].sort((a, b) => a - b);
      expect(sorted, `orden roto en ${assignment}`).toEqual(
        sorted.map((_, idx) => idx + 1),
      );
    }
  });

  it("exactamente un principal por sesión — el que toma la escalera medida", async () => {
    const { supabase, items } = makeFakeSupabase();
    await assignStrengthSessions(supabase, PERIO_ID, HARD_TUE_THU);

    const byAssignment = new Map<string, number>();
    for (const i of items.filter((x) => x.principal)) {
      byAssignment.set(i.assignment_id, (byAssignment.get(i.assignment_id) ?? 0) + 1);
    }
    expect(byAssignment.size).toBeGreaterThan(0);
    for (const [assignment, n] of byAssignment) {
      expect(n, `${assignment} tiene ${n} principales`).toBe(1);
    }
  });

  it("dos sesiones en la misma semana NO repiten el movimiento principal", async () => {
    // MICRO_1 tiene 2 sesiones de gym: la rotación debe alternar rodilla/cadera.
    const { supabase, items } = makeFakeSupabase();
    await assignStrengthSessions(supabase, PERIO_ID, HARD_TUE_THU);

    const week1 = items.filter(
      (i) => i.principal && i.assignment_id.includes(MICRO_1),
    );
    expect(week1).toHaveLength(2);
    expect(week1[0]!.exercise_id).not.toBe(week1[1]!.exercise_id);
  });

  it("FAIL-SOFT: sin el catálogo desplegado la fuerza sigue llegando al calendario", async () => {
    const { supabase, inserted, items } = makeFakeSupabase({ withoutStrengthCatalog: true });
    const res = await assignStrengthSessions(supabase, PERIO_ID, HARD_TUE_THU);

    expect(res.ok).toBe(true);
    // Las asignaciones se crean igual (comportamiento de v1, intacto)...
    expect(inserted).toHaveLength(3);
    for (const r of inserted) expect(r.custom_description).toContain("1RM");
    // ...solo que sin detalle de ejercicios.
    expect(items).toHaveLength(0);
    if (res.ok) expect(res.items).toBe(0);
  });

  it("MATERIAL (v3): un atleta sin barra no recibe ejercicios de barra", async () => {
    // Solo mancuernas declaradas → `availableGymEquipment` = ["ninguno","mancuernas"].
    // sentadilla_trasera (101), peso_muerto (102), peso_muerto_rumano (103) y
    // elevacion_talones_pie (104) son de BARRA: el motor no debe elegirlos.
    const { supabase, items } = makeFakeSupabase({
      equipmentProfile: { mancuernas: true },
    });
    const res = await assignStrengthSessions(supabase, PERIO_ID, HARD_TUE_THU);

    expect(res.ok).toBe(true);
    // La regresion mas probable de "atleta sin barra" es NO generar ninguna
    // linea; sin esta guarda el bucle de abajo pasaba en vacio y lo tapaba.
    expect(items.length).toBeGreaterThan(0);
    const barraIds = new Set([101, 102, 103, 104, 109, 110]); // barra / barra_fija
    for (const i of items) {
      expect(barraIds.has(i.exercise_id), `exercise_id ${i.exercise_id} usa barra`).toBe(false);
    }
  });

  it("MATERIAL (v3): perfil vacío = gimnasio completo (sale la sentadilla de barra)", async () => {
    // Sin equipment_profile, el comportamiento es el de siempre: barra disponible.
    const { supabase, items } = makeFakeSupabase();
    await assignStrengthSessions(supabase, PERIO_ID, HARD_TUE_THU);
    // El principal de AA con material completo es la sentadilla trasera (101).
    expect(items.some((i) => i.exercise_id === 101)).toBe(true);
  });

  it("las asignaciones que ya existían no reciben líneas duplicadas", async () => {
    const dose = strengthDoseForStep(0);
    const { supabase, items } = makeFakeSupabase({
      gymSessions: { [MICRO_1]: 1, [MICRO_2]: 0 },
      existing: [
        {
          microcycle_id: MICRO_1,
          scheduled_date: WEEK_1,
          workout_id: null,
          session_id: null,
          custom_description: dose.title,
          status: "planned",
        },
      ],
    });
    await assignStrengthSessions(supabase, PERIO_ID, HARD_TUE_THU);
    // La semana ya estaba cubierta: no se crea asignación, luego no hay líneas.
    expect(items).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// F1 · LESIÓN — sin_fuerza (constraints.noStrength)
// ---------------------------------------------------------------------------

describe("assignStrengthSessions — F1 · sin_fuerza (EngineConstraints.noStrength)", () => {
  it("noStrength=true: NO crea NINGUNA sesión de fuerza nueva, aunque haya gym sembrado", async () => {
    const { supabase, inserted, items, deleteCalls } = makeFakeSupabase();

    const res = await assignStrengthSessions(supabase, PERIO_ID, undefined, { noStrength: true });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.created).toBe(0);
    expect(res.weeks).toBe(0);
    expect(inserted).toHaveLength(0);
    expect(items).toHaveLength(0);
    // Docblock: "nunca borra nada ajeno" — sigue siendo cierto con la lesión:
    // esta función no borra fuerza YA asignada de antes de la lesión.
    expect(deleteCalls()).toBe(0);
  });

  it("noStrength=false y ausente: comportamiento IDÉNTICO (un atleta sin sin_fuerza no nota F1)", async () => {
    const a = makeFakeSupabase();
    const b = makeFakeSupabase();

    const resSinOpcion = await assignStrengthSessions(a.supabase, PERIO_ID);
    const resConFalse = await assignStrengthSessions(b.supabase, PERIO_ID, undefined, { noStrength: false });

    expect(resSinOpcion).toEqual(resConFalse);
    expect(a.inserted).toEqual(b.inserted);
    expect(a.inserted.length).toBeGreaterThan(0);
  });
});

describe("J1 · la fuerza también respeta el día de carrera reservado y la víspera blindada", () => {
  /** Duras lunes-viernes: sin reserva, el finde libre es el sitio "bueno". */
  const HARD_ALL_WEEKDAYS: WeekSchedule[] = [
    {
      microcycle_id: MICRO_1,
      days: [1, 2, 3, 4, 5].map((day) => ({ day, sessions: [{ zone: "Z4" }] })),
    },
  ];
  const EVENTO_A = {
    id: "ev-a",
    name: "10k objetivo",
    event_date: "2026-01-11", // domingo de MICRO_1 (WEEK_1 = 2026-01-05)
    priority: "A",
    distance: "10k",
    periodization_id: PERIO_ID,
    created_at: "2026-01-01T00:00:00Z",
  };

  it("SIN evento, el colocador elige el sábado libre (línea base del par)", async () => {
    const { supabase, inserted } = makeFakeSupabase({
      gymSessions: { [MICRO_1]: 1, [MICRO_2]: 0 },
    });
    await assignStrengthSessions(supabase, PERIO_ID, HARD_ALL_WEEKDAYS);
    expect(inserted).toHaveLength(1);
    expect(inserted[0]!.scheduled_date).toBe(dateOf(WEEK_1, 6)); // 2026-01-10
  });

  it("CON evento el domingo: ni el día de la carrera ni su víspera reciben fuerza", async () => {
    const { supabase, inserted } = makeFakeSupabase({
      gymSessions: { [MICRO_1]: 1, [MICRO_2]: 0 },
      goalEvents: [EVENTO_A],
    });
    await assignStrengthSessions(supabase, PERIO_ID, HARD_ALL_WEEKDAYS);
    expect(inserted).toHaveLength(1);
    // El sábado (víspera blindada) y el domingo (carrera) quedan fuera: la
    // sesión cae en un día de entre semana aunque tenga dura al lado — mejor
    // eso (auditado por strengthWithHard) que fuerza la víspera de competir.
    expect([dateOf(WEEK_1, 6), dateOf(WEEK_1, 7)]).not.toContain(inserted[0]!.scheduled_date);
  });

  it("tabla de eventos vacía = comportamiento idéntico al de tabla ausente (bit a bit)", async () => {
    const sinTabla = makeFakeSupabase({ gymSessions: { [MICRO_1]: 2, [MICRO_2]: 1 } });
    const conTablaVacia = makeFakeSupabase({
      gymSessions: { [MICRO_1]: 2, [MICRO_2]: 1 },
      goalEvents: [],
    });
    const r1 = await assignStrengthSessions(sinTabla.supabase, PERIO_ID, HARD_TUE_THU);
    const r2 = await assignStrengthSessions(conTablaVacia.supabase, PERIO_ID, HARD_TUE_THU);
    expect(r2).toEqual(r1);
    expect(conTablaVacia.inserted).toEqual(sinTabla.inserted);
    expect(sinTabla.inserted.length).toBeGreaterThan(0);
  });
});

describe("assignStrengthSessions — F5: los días de gym los pone la mini semana (decisión 13)", () => {
  it("usa SUS días y no llama al colocador: dos de gym en lunes y viernes aunque haya duras", async () => {
    const { supabase, inserted } = makeFakeSupabase({
      miniSemanaGymDias: [1, 5],
      microcycleTypes: { [MICRO_1]: "C", [MICRO_2]: "C" },
    });
    const res = await assignStrengthSessions(supabase, PERIO_ID, HARD_TUE_THU);
    const w1 = inserted.filter((r) => r.microcycle_id === MICRO_1).map((r) => r.scheduled_date).sort();
    expect(w1).toEqual([dateOf(WEEK_1, 1), dateOf(WEEK_1, 5)]);
    expect(res.ok && res.semanasConGymDeLaMiniSemana).toBe(2);
  });

  it("manda sobre el número del sistema y avisa si lo supera (la 2.ª semana siembra 1 y ella pone 2)", async () => {
    const { supabase, inserted } = makeFakeSupabase({
      miniSemanaGymDias: [2, 6],
      microcycleTypes: { [MICRO_1]: "C", [MICRO_2]: "C" },
    });
    const res = await assignStrengthSessions(supabase, PERIO_ID);
    expect(inserted.filter((r) => r.microcycle_id === MICRO_2)).toHaveLength(2);
    expect(res.ok && res.semanasConGymSobreElTope).toBe(1);
  });

  it("I4: el peldaño y la dosis NO los toca: sigue la escalera (semana 1 → peldaño 0, 2 → peldaño 1)", async () => {
    const { supabase, inserted } = makeFakeSupabase({
      miniSemanaGymDias: [1, 5],
      microcycleTypes: { [MICRO_1]: "C", [MICRO_2]: "C" },
    });
    await assignStrengthSessions(supabase, PERIO_ID);
    expect(inserted.find((r) => r.microcycle_id === MICRO_1)!.custom_description).toBe('3 x 8 (20) ~65% 1RM. R:20"/3m00');
    expect(inserted.find((r) => r.microcycle_id === MICRO_2)!.custom_description).toBe('4 x 8 (16) ~70% 1RM. R:20"/3m00');
  });

  it("I3: un día de gym de la mini semana que el atleta no entrena no se coloca y se cuenta", async () => {
    const { supabase, inserted } = makeFakeSupabase({
      miniSemanaGymDias: [1, 5],
      availableDays: [1, 2, 3],
      microcycleTypes: { [MICRO_1]: "C", [MICRO_2]: "C" },
    });
    const res = await assignStrengthSessions(supabase, PERIO_ID);
    expect(inserted.filter((r) => r.microcycle_id === MICRO_1)).toHaveLength(1);
    expect(res.ok && res.gymDeLaMiniSemanaVetados).toBe(2);
  });

  it("sin mini semana propia: la colocación de siempre (nada cambia)", async () => {
    const { supabase } = makeFakeSupabase();
    const res = await assignStrengthSessions(supabase, PERIO_ID);
    expect(res.ok && res.semanasConGymDeLaMiniSemana).toBe(0);
  });
});

describe("diasDeGymDeLaMiniSemana / colocarGymDeLaMiniSemana (puras)", () => {
  it("solo gym, ordenados, y repite el día si pone dos", () => {
    expect(
      diasDeGymDeLaMiniSemana([
        { disciplina: "gimnasio", tipo: "gym", dia: 5 },
        { disciplina: "carrera", tipo: "suave", dia: 2 },
        { disciplina: "gimnasio", tipo: "gym", dia: 1 },
        { disciplina: "gimnasio", tipo: "gym", dia: 1 },
      ]),
    ).toEqual([1, 1, 5]);
  });
  it("quita los vetados y cuenta cuántos", () => {
    expect(colocarGymDeLaMiniSemana([1, 5], [1, 2, 3])).toEqual({ dias: [1], vetados: 1 });
  });
});
