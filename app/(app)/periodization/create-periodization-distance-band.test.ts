/**
 * Regresión del 4º hermano de la clase evs[0]: el ALTA CONVERSACIONAL sembraba
 * `microcycle_zone_targets` con la plantilla GENÉRICA ("all") aunque el borrador
 * dijera "ironman".
 *
 * CAUSA (no era otra action): `/periodization/nueva` conversacional llama al
 * MISMO `createPeriodization` que el diálogo clásico
 * (components/periodization/conversational-periodization.tsx), pero la carrera se
 * escribe en `athlete_goal_events` DESPUÉS
 * (`upsertPeriodizationGoalEvent`, justo detrás de la creación). Dentro de
 * `createPeriodization` la consulta de eventos NO puede ver la carrera de ESTE
 * plan: para un atleta sin eventos previos devolvía [], `selectPlanTargetEvent`
 * → null y `distanceToBand(null)` → "all". Resultado en producción (plan
 * 2a7c6307): pico con Z5 5.8 / Z6 4.4 / Z7 1.5 en un IRONMAN (long/peak es
 * umbral, no VO2) y propuesta de objetivos con banda de calidad VO2 en los 4
 * bloques.
 *
 * FIX: el borrador YA sabe la distancia, así que viaja con el payload
 * (`event_distance`/`event_sport`, ver periodizationCreateSchema en lib/schemas)
 * y manda sobre la consulta de eventos.
 *
 * Estrategia de test: igual que app/(app)/periodization/actions.test.ts — mock de
 * next/cache + cliente Supabase falso inyectado por @/lib/supabase/server. El
 * camino ejercitado es el REAL de punta a punta dentro de la action: propuesta de
 * objetivos (proposeBlockObjectives) + siembra de zonas
 * (seedMicrocycleZoneTargets → applyBlockMode/applyZoneEmphasis) sin mocks
 * intermedios; solo se falsea la BD.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const ATHLETE_ID = "11111111-1111-4111-8111-111111111111";
const METHODOLOGY_ID = "22222222-2222-4222-8222-222222222222";
const PERIODIZATION_ID = "33333333-3333-4333-8333-333333333333";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

/** Catálogo REAL de `training_phases`: 20260524190000 sembró las 5 primeras; 20260617155322 añadió mantenimiento. */
const PHASES = [
  { id: 1, code: "base" },
  { id: 2, code: "especifico" },
  { id: 3, code: "pico" },
  { id: 4, code: "descarga" },
  { id: 5, code: "transicion" },
  { id: 6, code: "mantenimiento" },
];

/**
 * Plantillas de zona de la metodología, con las TRES bandas para la fase `peak`
 * (la que distingue el bug). Reproducen la forma real de
 * `methodology_zone_templates`:
 *   - "all"   → genérica: lleva Z5/Z6/Z7 (lo que se sembraba por error).
 *   - "long"  → Ironman/70.3: pico de UMBRAL, SIN nada por encima de Z4.
 *   - "short" → sprint/olímpico: el pico SÍ sube a Z5.
 */
const ZONE_TEMPLATES = [
  // banda genérica
  { phase_code: "base", zone_code: "Z1", target_pct: 60, distance_band: "all" },
  { phase_code: "base", zone_code: "Z2", target_pct: 25, distance_band: "all" },
  { phase_code: "base", zone_code: "Z3", target_pct: 10, distance_band: "all" },
  { phase_code: "base", zone_code: "Z4", target_pct: 5, distance_band: "all" },
  { phase_code: "peak", zone_code: "Z1", target_pct: 50, distance_band: "all" },
  { phase_code: "peak", zone_code: "Z2", target_pct: 20, distance_band: "all" },
  { phase_code: "peak", zone_code: "Z3", target_pct: 10, distance_band: "all" },
  { phase_code: "peak", zone_code: "Z4", target_pct: 8, distance_band: "all" },
  { phase_code: "peak", zone_code: "Z5", target_pct: 5.8, distance_band: "all" },
  { phase_code: "peak", zone_code: "Z6", target_pct: 4.4, distance_band: "all" },
  { phase_code: "peak", zone_code: "Z7", target_pct: 1.5, distance_band: "all" },
  { phase_code: "build", zone_code: "Z1", target_pct: 55, distance_band: "all" },
  { phase_code: "build", zone_code: "Z2", target_pct: 25, distance_band: "all" },
  { phase_code: "build", zone_code: "Z3", target_pct: 12, distance_band: "all" },
  { phase_code: "build", zone_code: "Z4", target_pct: 8, distance_band: "all" },
  // banda larga (Cejuela: el pico de larga es umbral)
  { phase_code: "base", zone_code: "Z1", target_pct: 65, distance_band: "long" },
  { phase_code: "base", zone_code: "Z2", target_pct: 25, distance_band: "long" },
  { phase_code: "base", zone_code: "Z3", target_pct: 7, distance_band: "long" },
  { phase_code: "base", zone_code: "Z4", target_pct: 3, distance_band: "long" },
  { phase_code: "peak", zone_code: "Z1", target_pct: 50, distance_band: "long" },
  { phase_code: "peak", zone_code: "Z2", target_pct: 25, distance_band: "long" },
  { phase_code: "peak", zone_code: "Z3", target_pct: 15, distance_band: "long" },
  { phase_code: "peak", zone_code: "Z4", target_pct: 10, distance_band: "long" },
  { phase_code: "build", zone_code: "Z1", target_pct: 58, distance_band: "long" },
  { phase_code: "build", zone_code: "Z2", target_pct: 25, distance_band: "long" },
  { phase_code: "build", zone_code: "Z3", target_pct: 11, distance_band: "long" },
  { phase_code: "build", zone_code: "Z4", target_pct: 6, distance_band: "long" },
  // banda corta (el VO2 SÍ es específico de la prueba)
  { phase_code: "base", zone_code: "Z1", target_pct: 60, distance_band: "short" },
  { phase_code: "base", zone_code: "Z2", target_pct: 22, distance_band: "short" },
  { phase_code: "base", zone_code: "Z3", target_pct: 10, distance_band: "short" },
  { phase_code: "base", zone_code: "Z4", target_pct: 8, distance_band: "short" },
  { phase_code: "peak", zone_code: "Z1", target_pct: 45, distance_band: "short" },
  { phase_code: "peak", zone_code: "Z2", target_pct: 20, distance_band: "short" },
  { phase_code: "peak", zone_code: "Z3", target_pct: 10, distance_band: "short" },
  { phase_code: "peak", zone_code: "Z4", target_pct: 10, distance_band: "short" },
  { phase_code: "peak", zone_code: "Z5", target_pct: 10, distance_band: "short" },
  { phase_code: "peak", zone_code: "Z6", target_pct: 5, distance_band: "short" },
  { phase_code: "build", zone_code: "Z1", target_pct: 55, distance_band: "short" },
  { phase_code: "build", zone_code: "Z2", target_pct: 22, distance_band: "short" },
  { phase_code: "build", zone_code: "Z3", target_pct: 12, distance_band: "short" },
  { phase_code: "build", zone_code: "Z4", target_pct: 11, distance_band: "short" },
];

interface InsertLog {
  table: string;
  values: unknown;
}

interface Fx {
  /** Eventos que devuelve `athlete_goal_events` (el camino de FALLBACK). */
  goalEvents: Array<{
    distance: string | null;
    periodization_id: string | null;
    sport: string | null;
    event_date: string | null;
    created_at?: string | null;
  }>;
  /** true si la action llegó a consultar `athlete_goal_events`. */
  goalEventsQueried: boolean;
  inserts: InsertLog[];
}

function makeFixture(): Fx {
  return { goalEvents: [], goalEventsQueried: false, inserts: [] };
}

let fx: Fx = makeFixture();

function makeSupabase(fixture: Fx) {
  return {
    from(table: string) {
      let selectCols = "";
      let insertValues: unknown = null;
      let isInsert = false;

      function resolve(): { data: unknown; error: unknown } {
        if (isInsert) {
          fixture.inserts.push({ table, values: insertValues });
          switch (table) {
            case "periodizations":
              return { data: { id: PERIODIZATION_ID }, error: null };
            case "mesocycles": {
              const rows = insertValues as Array<Record<string, unknown>>;
              return {
                data: rows.map((r, i) => ({
                  id: `meso-${i}`,
                  start_date: r.start_date,
                  end_date: r.end_date,
                  order_index: r.order_index,
                  coach_block_mode: r.coach_block_mode ?? null,
                })),
                error: null,
              };
            }
            case "microcycles": {
              const rows = insertValues as Array<{ mesocycle_id: string }>;
              return {
                data: rows.map((r, i) => ({
                  id: `micro-${i}`,
                  mesocycle_id: r.mesocycle_id,
                })),
                error: null,
              };
            }
            default:
              return { data: null, error: null };
          }
        }
        switch (table) {
          case "training_phases":
            return { data: PHASES, error: null };
          case "athlete_goal_events":
            fixture.goalEventsQueried = true;
            return { data: fixture.goalEvents, error: null };
          case "athletes":
            // Dos lecturas distintas de la misma tabla: se distinguen por columnas.
            return selectCols.includes("includes_gym")
              ? { data: { includes_gym: false }, error: null }
              : {
                  data: {
                    performance_limiter_swim: null,
                    performance_limiter_bike: null,
                    performance_limiter_run: null,
                  },
                  error: null,
                };
          case "athlete_discipline_levels":
            return { data: [], error: null };
          case "methodology_zone_templates":
            return { data: ZONE_TEMPLATES, error: null };
          default:
            return { data: [], error: null };
        }
      }

      const api = {
        select(cols?: string) {
          selectCols = cols ?? "";
          return api;
        },
        insert(values: unknown) {
          isInsert = true;
          insertValues = values;
          return api;
        },
        delete() {
          return api;
        },
        eq() {
          return api;
        },
        in() {
          return api;
        },
        async single() {
          return resolve();
        },
        async maybeSingle() {
          return resolve();
        },
        then<T>(
          onFulfilled?: (v: { data: unknown; error: unknown }) => T,
          onRejected?: (e: unknown) => T,
        ) {
          return Promise.resolve(resolve()).then(onFulfilled, onRejected);
        },
      };
      return api;
    },
  };
}

// La puerta de entrenador (`requireCoach`, auditoría oct-2026 A3): aquí
// siempre un entrenador; la puerta tiene sus propios tests en lib/auth.test.ts.
vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fx)),
}));

/* -------------------------------------------------------------------------- */
/* Import under test                                                          */
/* -------------------------------------------------------------------------- */

import { createPeriodization } from "./actions";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

const PLAN_START = "2026-01-05";
const PLAN_END = "2026-06-28";

/** 4 bloques: base → específico → PICO → descarga (el pico es el que delata la banda). */
const MESOCYCLES = [
  { phase_code: "base", start_date: "2026-01-05", end_date: "2026-02-15", notes: null, weekly_hours_target: null },
  { phase_code: "especifico", start_date: "2026-02-16", end_date: "2026-03-29", notes: null, weekly_hours_target: null },
  { phase_code: "pico", start_date: "2026-03-30", end_date: "2026-05-10", notes: null, weekly_hours_target: null },
  { phase_code: "descarga", start_date: "2026-05-11", end_date: "2026-06-28", notes: null, weekly_hours_target: null },
];

/** Payload del alta CONVERSACIONAL (lo que manda el lienzo tras el fix). */
function conversationalPayload(over: Record<string, unknown> = {}) {
  return {
    athlete_id: ATHLETE_ID,
    name: "Ironman 2026",
    start_date: PLAN_START,
    end_date: PLAN_END,
    notes: null,
    methodology_id: METHODOLOGY_ID,
    mesocycles: MESOCYCLES,
    ...over,
  };
}

function insertedRows(table: string): Array<Record<string, unknown>> {
  return fx.inserts
    .filter((i) => i.table === table)
    .flatMap((i) => (Array.isArray(i.values) ? i.values : [i.values]) as Array<Record<string, unknown>>);
}

/** microcycle_ids del mesociclo cuyo `order_index` es `idx` (0-based). */
function microIdsOfMeso(idx: number): Set<string> {
  const micros = insertedRows("microcycles");
  const ids = new Set<string>();
  micros.forEach((row, i) => {
    if (row.mesocycle_id === `meso-${idx}`) ids.add(`micro-${i}`);
  });
  return ids;
}

/** Zonas con % > 0 sembradas en los microciclos del mesociclo `idx`. */
function seededZonesOfMeso(idx: number): Set<string> {
  const ids = microIdsOfMeso(idx);
  const zones = new Set<string>();
  for (const row of insertedRows("microcycle_zone_targets")) {
    if (ids.has(row.microcycle_id as string) && (row.target_pct as number) > 0) {
      zones.add(row.zone_code as string);
    }
  }
  return zones;
}

const PICO_IDX = 2;
const HIGH_ZONES = ["Z5", "Z6", "Z7", "Z8"];

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

beforeEach(() => {
  fx = makeFixture();
});

describe("createPeriodization — banda de distancia desde el BORRADOR (alta conversacional)", () => {
  it("ironman: el PICO se siembra con la plantilla long — ni una zona por encima de Z4", async () => {
    const res = await createPeriodization(
      conversationalPayload({ event_sport: "triathlon", event_distance: "ironman" }),
    );
    expect(res.ok).toBe(true);

    const zones = seededZonesOfMeso(PICO_IDX);
    expect(zones.size).toBeGreaterThan(0); // se sembró algo (si no, el test no probaría nada)
    for (const z of HIGH_ZONES) expect(zones.has(z)).toBe(false);
    expect(zones.has("Z4")).toBe(true); // el pico de larga SÍ es umbral
  });

  it("ironman: la propuesta de objetivos sale con banda de calidad UMBRAL (mid) en todos los bloques", async () => {
    await createPeriodization(
      conversationalPayload({ event_sport: "triathlon", event_distance: "ironman" }),
    );

    const intents = insertedRows("mesocycle_discipline_intent");
    const endurance = intents.filter((r) => r.quality_band !== null);
    expect(endurance.length).toBeGreaterThan(0);
    expect(new Set(endurance.map((r) => r.quality_band))).toEqual(new Set(["mid"]));
    // Modalidad deducida del borrador (triathlon) → las 3 disciplinas.
    expect(new Set(intents.map((r) => r.discipline_code))).toEqual(
      new Set(["natacion", "ciclismo", "carrera"]),
    );
  });

  it("ironman: NI SIQUIERA consulta athlete_goal_events — la distancia sale del borrador", async () => {
    await createPeriodization(
      conversationalPayload({ event_sport: "triathlon", event_distance: "ironman" }),
    );
    expect(fx.goalEventsQueried).toBe(false);
  });

  it("olympic: banda short — el PICO sí lleva Z5 y la propuesta va a VO2 (high)", async () => {
    const res = await createPeriodization(
      conversationalPayload({
        name: "Olímpico 2026",
        event_sport: "triathlon",
        event_distance: "olympic",
      }),
    );
    expect(res.ok).toBe(true);

    expect(seededZonesOfMeso(PICO_IDX).has("Z5")).toBe(true);

    const endurance = insertedRows("mesocycle_discipline_intent").filter(
      (r) => r.quality_band !== null,
    );
    expect(new Set(endurance.map((r) => r.quality_band))).toEqual(new Set(["high"]));
  });

  it("marathon + sport=run: banda long y modalidad running (una sola disciplina)", async () => {
    await createPeriodization(
      conversationalPayload({ event_sport: "run", event_distance: "marathon" }),
    );

    for (const z of HIGH_ZONES) expect(seededZonesOfMeso(PICO_IDX).has(z)).toBe(false);
    expect(new Set(insertedRows("mesocycle_discipline_intent").map((r) => r.discipline_code))).toEqual(
      new Set(["carrera"]),
    );
  });

  it("el borrador MANDA: aunque el atleta tenga otra carrera en BD, se usa la del borrador", async () => {
    // Carrera vieja del atleta (olímpico) dentro de la ventana del plan: sin el
    // fix, selectPlanTargetEvent la elegiría y sembraría banda "short".
    fx.goalEvents = [
      {
        distance: "olympic",
        periodization_id: "otro-plan",
        sport: "triathlon",
        event_date: "2026-06-20",
      },
    ];

    await createPeriodization(
      conversationalPayload({ event_sport: "triathlon", event_distance: "ironman" }),
    );

    expect(fx.goalEventsQueried).toBe(false);
    for (const z of HIGH_ZONES) expect(seededZonesOfMeso(PICO_IDX).has(z)).toBe(false);
  });
});

describe("createPeriodization — fallback sin borrador (llamantes antiguos, compatibilidad)", () => {
  it("sin event_distance pero con la carrera YA en BD: sigue resolviendo la banda por proximidad (fix a2231b8)", async () => {
    fx.goalEvents = [
      {
        distance: "ironman",
        periodization_id: null,
        sport: "triathlon",
        event_date: "2026-06-28",
      },
    ];

    const res = await createPeriodization(conversationalPayload());
    expect(res.ok).toBe(true);
    expect(fx.goalEventsQueried).toBe(true);
    for (const z of HIGH_ZONES) expect(seededZonesOfMeso(PICO_IDX).has(z)).toBe(false);
  });

  it("BUG 'Olimpico Vitoria Prueba 2': varios candidatos comparten la MISMA event_date con DISTINTA distance — gana el creado más reciente, no el primero del array", async () => {
    // Reproduce el dato real (Supabase, athlete_id f9c80290…): 3 "Ironman de
    // Vitoria" duplicados (creados en fechas distintas, todos ANTES) + el
    // "Olimpico de Vitoria" real (creado el último), los 4 con la MISMA
    // event_date = fin del plan. La consulta los devuelve en orden de
    // inserción (Ironman primero) — sin el desempate por created_at,
    // `selectPlanTargetEvent` habría heredado ese orden y sembrado banda
    // "long" para un plan OLÍMPICO (cero Z5+ en el pico, taper de otra
    // distancia).
    fx.goalEvents = [
      { distance: "ironman", periodization_id: null, sport: "triathlon", event_date: PLAN_END, created_at: "2026-07-29T16:26:42.192Z" },
      { distance: "ironman", periodization_id: null, sport: "triathlon", event_date: PLAN_END, created_at: "2026-08-03T14:51:51.760Z" },
      { distance: "ironman", periodization_id: null, sport: "triathlon", event_date: PLAN_END, created_at: "2026-08-09T12:45:32.413Z" },
      { distance: "olympic", periodization_id: null, sport: "triathlon", event_date: PLAN_END, created_at: "2026-08-10T16:29:48.217Z" },
    ];

    const res = await createPeriodization(
      conversationalPayload({ name: "Olimpico Vitoria Prueba 2" }),
    );
    expect(res.ok).toBe(true);
    expect(fx.goalEventsQueried).toBe(true);

    // Banda SHORT (olímpico): el pico SÍ lleva Z5 — nunca la "long" del
    // Ironman que habría ganado por orden arbitrario.
    expect(seededZonesOfMeso(PICO_IDX).has("Z5")).toBe(true);
    const endurance = insertedRows("mesocycle_discipline_intent").filter(
      (r) => r.quality_band !== null,
    );
    expect(new Set(endurance.map((r) => r.quality_band))).toEqual(new Set(["high"]));
  });

  it("EL BUG que se arregla: sin borrador y sin eventos en BD, la banda cae a la genérica (pico con Z5+)", async () => {
    // Éste era el estado exacto del plan 2a7c6307 en producción: el alta
    // conversacional creaba el plan ANTES de escribir la carrera, así que la
    // consulta veía [] y se sembraba la plantilla "all".
    const res = await createPeriodization(conversationalPayload());
    expect(res.ok).toBe(true);
    expect(fx.goalEventsQueried).toBe(true);

    const zones = seededZonesOfMeso(PICO_IDX);
    expect(zones.has("Z5")).toBe(true);
    expect(zones.has("Z6")).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Mapeo code→id de las 6 fases del catálogo                                  */
/* -------------------------------------------------------------------------- */

/**
 * El mapeo `phase_code → phase_id` de createPeriodization se construye LEYENDO
 * `training_phases`, así que soporta cualquier fase del catálogo sin tocar
 * código. El único candado era el enum `phaseCode` de lib/schemas.ts, que
 * omitía `mantenimiento` (la fase existe en BD desde 20260617155322) y hacía
 * inalcanzable el camino A para las plantillas de offseason.
 */
describe("createPeriodization — mapeo code→id de las 6 fases del catálogo", () => {
  /** phase_id de los mesociclos insertados, en orden de order_index. */
  function insertedPhaseIds(): number[] {
    return insertedRows("mesocycles")
      .slice()
      .sort((a, b) => (a.order_index as number) - (b.order_index as number))
      .map((r) => r.phase_id as number);
  }

  it("las 5 fases de siempre siguen mapeando a su id", async () => {
    const res = await createPeriodization(
      conversationalPayload({ event_sport: "triathlon", event_distance: "ironman" }),
    );
    expect(res.ok).toBe(true);
    // base → 1, especifico → 2, pico → 3, descarga → 4.
    expect(insertedPhaseIds()).toEqual([1, 2, 3, 4]);
  });

  it("`mantenimiento` PASA el zod y mapea a su phase_id (6) — el camino A ya no lo rechaza", async () => {
    const res = await createPeriodization(
      conversationalPayload({
        event_sport: "triathlon",
        event_distance: "ironman",
        mesocycles: [
          ...MESOCYCLES,
          {
            phase_code: "mantenimiento",
            start_date: "2026-06-29",
            end_date: "2026-07-26",
            notes: null,
            weekly_hours_target: null,
          },
        ],
        end_date: "2026-07-26",
      }),
    );
    expect(res.ok).toBe(true);
    expect(insertedPhaseIds()).toEqual([1, 2, 3, 4, 6]);
  });

  it("`transicion` también mapea (5) — hermano de mantenimiento en el degradado a zonas de base", async () => {
    const res = await createPeriodization(
      conversationalPayload({
        event_sport: "triathlon",
        event_distance: "ironman",
        mesocycles: [
          ...MESOCYCLES,
          {
            phase_code: "transicion",
            start_date: "2026-06-29",
            end_date: "2026-07-26",
            notes: null,
            weekly_hours_target: null,
          },
        ],
        end_date: "2026-07-26",
      }),
    );
    expect(res.ok).toBe(true);
    expect(insertedPhaseIds()).toEqual([1, 2, 3, 4, 5]);
  });

  it("DOCTRINA: el bloque de mantenimiento se siembra con las zonas de BASE, sin inventar distribución", async () => {
    const res = await createPeriodization(
      conversationalPayload({
        event_sport: "triathlon",
        event_distance: "ironman",
        mesocycles: [
          ...MESOCYCLES,
          {
            phase_code: "mantenimiento",
            start_date: "2026-06-29",
            end_date: "2026-07-26",
            notes: null,
            weekly_hours_target: null,
          },
        ],
        end_date: "2026-07-26",
      }),
    );
    expect(res.ok).toBe(true);

    // mantenimiento → base (phase-map.ts) → plantilla `base` de la banda long:
    // MISMO juego de zonas que el bloque 0, que es base de verdad. Nunca sube
    // a la zona alta del pico.
    const mantenimiento = seededZonesOfMeso(4);
    expect(mantenimiento.size).toBeGreaterThan(0);
    expect(mantenimiento).toEqual(seededZonesOfMeso(0));
    for (const z of HIGH_ZONES) expect(mantenimiento.has(z)).toBe(false);
  });
});
