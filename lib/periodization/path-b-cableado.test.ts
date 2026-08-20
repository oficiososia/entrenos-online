/**
 * path-b-cableado.test.ts — EL CABLEADO del PATH B (generación on-demand)
 * dentro del motor VIVO (`assignCatalogWorkouts`).
 *
 * Lo que estos tests tienen que demostrar, y en este orden:
 *   (a) INTERRUPTOR APAGADO ⇒ el plan es EXACTAMENTE el de hoy (degradar a la
 *       zona vecina), sin una sola llamada al generador.
 *   (b) INTERRUPTOR ENCENDIDO + hueco Z4+ ⇒ se GENERA en la zona CORRECTA en
 *       vez de degradar, y la sesión queda VISIBLE y REVISABLE.
 *   (c) generador que FALLA o DECLINA ⇒ se degrada como siempre, sin romper.
 *   (d) las TRES disciplinas pasan por el mismo camino.
 *
 * El fixture es propio (no el de `assign-catalog-workouts.test.ts`) porque
 * necesita algo que aquel no tiene: TRES disciplinas y un hueco en Z5 (por
 * encima del mínimo de doctrina para generar), no en Z3.
 */

import { describe, it, expect } from "vitest";

import {
  assignCatalogWorkouts,
  isEngineSeededAssignment,
  GENERATED_MARKER,
  GENERATED_NEW_MARKER,
  type SupabaseLike,
} from "./assign-catalog-workouts";
import { makeGenerateOnMissHook, hasVolumeInZone } from "./generate-on-miss-hook";
import type { DisciplineSessionGenerator } from "./generate-on-miss-hook";
import { isPathBEnabled, PATH_B_ENV_FLAG } from "./path-b-config";
import { resolveOrGenerateAsync, type CatalogBlockRow } from "./resolve-catalog-workout";
import type { WorkoutStructure } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Fixture                                                                     */
/* -------------------------------------------------------------------------- */

const PERIO_ID = "11000000-0000-4000-8000-000000000001";
const ATHLETE_ID = "21000000-0000-4000-8000-000000000001";
const MESO_ID = "31000000-0000-4000-8000-000000000001";
const MICRO_ID = "41000000-0000-4000-8000-000000000001";
const PHASE_ID = 2;
const LEVEL_ID = 100;

const DISC = { natacion: 1, ciclismo: 2, carrera: 3 } as const;
type DiscCode = keyof typeof DISC;
const DISC_CODES: DiscCode[] = ["natacion", "ciclismo", "carrera"];

const ZONE_Z2 = 20;
/** Hueco REAL: ninguna disciplina tiene catálogo aquí, y 5 >= el mínimo (4). */
const ZONE_Z5 = 50;

/** Dos workouts de Z2 por disciplina: así el degradado tiene de dónde elegir
 * sin chocar con la sesión Z2 real de la misma semana. */
const catalogWorkouts = DISC_CODES.flatMap((code, i) => [
  {
    id: 1000 + i * 10 + 1,
    workout_blocks: { discipline_id: DISC[code], zone_id: ZONE_Z2, objective_id: 1, level_id: LEVEL_ID, estimated_tss: 40 },
  },
  {
    id: 1000 + i * 10 + 2,
    workout_blocks: { discipline_id: DISC[code], zone_id: ZONE_Z2, objective_id: 1, level_id: LEVEL_ID, estimated_tss: 45 },
  },
]);

interface FakeRow {
  microcycle_id: string;
  workout_id: number | null;
  scheduled_date: string;
  status: string;
  planned_tss: number | null;
  planned_duration_s: number | null;
  custom_description: string | null;
  generated_status?: "pending" | null;
  is_manual_override?: boolean;
}

function makeChain(result: unknown) {
  const chain: Record<string, unknown> = {};
  const pass = () => chain;
  for (const m of ["select", "eq", "neq", "not", "in", "order", "range", "limit"]) chain[m] = pass;
  chain.single = () => Promise.resolve(result);
  chain.maybeSingle = () => Promise.resolve(result);
  chain.then = (resolve: (v: unknown) => void, reject?: (e: unknown) => void) =>
    Promise.resolve(result).then(resolve, reject);
  return chain;
}

function makeFilteredChain<T extends Record<string, unknown>>(rows: readonly T[]) {
  let current = [...rows];
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "order", "range", "limit"]) chain[m] = () => chain;
  chain.eq = (column: string, value: unknown) => {
    current = current.filter((r) => r[column] === value);
    return chain;
  };
  chain.in = (column: string, values: readonly unknown[]) => {
    const allowed = new Set(values);
    current = current.filter((r) => allowed.has(r[column]));
    return chain;
  };
  chain.neq = (column: string, value: unknown) => {
    current = current.filter((r) => r[column] !== value);
    return chain;
  };
  chain.not = (column: string, op: string, value: unknown) => {
    if (op === "is" && value === null) current = current.filter((r) => r[column] != null);
    return chain;
  };
  chain.single = () => Promise.resolve({ data: current[0] ?? null, error: null });
  chain.maybeSingle = () => Promise.resolve({ data: current[0] ?? null, error: null });
  chain.then = (resolve: (v: unknown) => void, reject?: (e: unknown) => void) =>
    Promise.resolve({ data: current, error: null }).then(resolve, reject);
  return chain;
}

/** Zona del hueco: Z5 por defecto (>= mínimo de doctrina), Z3 para probar el gate. */
function makeFakeSupabase(opts: { holeZoneId?: number; holeZoneCode?: string } = {}): {
  supabase: SupabaseLike;
  insertedRows: FakeRow[];
} {
  const holeZoneId = opts.holeZoneId ?? ZONE_Z5;
  const holeZoneCode = opts.holeZoneCode ?? "Z5";
  const insertedRows: FakeRow[] = [];
  const supabase: SupabaseLike = {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    from(table: string): any {
      switch (table) {
        case "disciplines":
          return makeChain({
            data: DISC_CODES.map((code) => ({ id: DISC[code], code })),
            error: null,
          });
        case "zones":
          return makeChain({
            data: [
              { id: ZONE_Z2, code: "Z2" },
              { id: holeZoneId, code: holeZoneCode },
            ],
            error: null,
          });
        case "athlete_levels":
          return makeChain({ data: [{ id: LEVEL_ID, n: 6 }], error: null });
        case "objectives":
          return makeChain({ data: [{ id: 1, code: "desarrollo_progresion" }], error: null });
        case "periodization_day_preferences":
          return makeChain({ data: [], error: null });
        case "periodizations":
          return makeChain({ data: { athlete_id: ATHLETE_ID }, error: null });
        case "athletes":
          return makeChain({ data: { available_days: [1, 2, 3, 4, 5, 6, 7] }, error: null });
        case "workouts":
          return makeChain({ data: catalogWorkouts, error: null });
        case "mesocycles":
          return makeChain({ data: [{ id: MESO_ID, phase_id: PHASE_ID }], error: null });
        case "training_phases":
          return makeChain({ data: [{ id: PHASE_ID, code: "especifico" }], error: null });
        case "microcycles":
          return makeChain({
            data: [
              {
                id: MICRO_ID,
                week_start: "2026-01-05",
                microcycle_type: "CARGA",
                mesocycle_id: MESO_ID,
                target_tss: 300,
              },
            ],
            error: null,
          });
        case "microcycle_zone_distribution":
          return makeFilteredChain(
            DISC_CODES.flatMap((code) => [
              { microcycle_id: MICRO_ID, zone_id: ZONE_Z2, discipline_id: DISC[code], planned_sessions_count: 1 },
              { microcycle_id: MICRO_ID, zone_id: holeZoneId, discipline_id: DISC[code], planned_sessions_count: 1 },
            ]),
          );
        case "microcycle_plan_volume":
          return makeFilteredChain(
            DISC_CODES.map((code) => ({
              microcycle_id: MICRO_ID,
              discipline_id: DISC[code],
              planned_duration_s: 4 * 3600,
              planned_sessions_count: 2,
            })),
          );
        case "workout_assignments":
          return {
            select: () => makeFilteredChain([] as Array<Record<string, unknown>>),
            delete: () => {
              const chain: Record<string, unknown> = {};
              chain.in = () => makeChain({ error: null });
              chain.eq = () => chain;
              chain.then = (resolve: (v: unknown) => void) => Promise.resolve({ error: null }).then(resolve);
              return chain;
            },
            insert: (rows: FakeRow[]) => {
              insertedRows.push(...rows);
              return Promise.resolve({ error: null });
            },
          };
        default:
          throw new Error(`fake supabase: tabla no esperada: "${table}"`);
      }
    },
  };
  return { supabase, insertedRows };
}

/* -------------------------------------------------------------------------- */
/* Generadores falsos (sin LLM)                                                */
/* -------------------------------------------------------------------------- */

function structureInZone(zoneCode: string): WorkoutStructure {
  return {
    version: 1,
    steps: [
      {
        type: "repeat",
        reps: 4,
        children: [
          { type: "interval", duration_s: 300, target: { zone: zoneCode } },
          { type: "rest", duration_s: 60 },
        ],
      },
    ],
  };
}

/** Generador que SÍ produce la sesión pedida, en la zona pedida. */
function fakeGenerator(calls: string[]): DisciplineSessionGenerator {
  return async (req) => {
    calls.push(`${req.disciplineCode}|${req.zoneCode}|${req.objectiveCode}|N${req.levelN}`);
    return {
      structure: structureInZone(req.zoneCode),
      zoneCode: req.zoneCode,
      objectiveId: req.objectiveId,
      levelId: req.levelId,
      estimatedTss: null,
      meta: { rationale: `sesión de prueba de ${req.disciplineCode}` },
    };
  };
}

/** Fábrica lista para `AssignCatalogOptions.makeGenerateOnMiss`. */
function makeFactory(
  generatorFor: (code: string) => DisciplineSessionGenerator | undefined,
  timeoutMs = 1_000,
) {
  return (lookups: {
    disciplineCodeById: ReadonlyMap<number, string>;
    objectiveCodeById: ReadonlyMap<number, string>;
    levelNById: ReadonlyMap<number, number>;
  }) => {
    const generators: Record<string, DisciplineSessionGenerator> = {};
    for (const code of DISC_CODES) {
      const g = generatorFor(code);
      if (g) generators[code] = g;
    }
    return makeGenerateOnMissHook({ generators, ...lookups, timeoutMs });
  };
}

const isHoleRow = (r: FakeRow) => r.custom_description?.startsWith(GENERATED_MARKER) === true;
const isGeneratedNewRow = (r: FakeRow) =>
  r.custom_description?.startsWith(GENERATED_NEW_MARKER) === true;

/* -------------------------------------------------------------------------- */
/* (a) INTERRUPTOR APAGADO                                                     */
/* -------------------------------------------------------------------------- */

describe("PATH B — (a) con el interruptor APAGADO el plan es el de hoy", () => {
  it("el default de `isPathBEnabled` es NO, y solo lo enciende la variable de entorno", () => {
    expect(isPathBEnabled({})).toBe(false);
    expect(isPathBEnabled({ [PATH_B_ENV_FLAG]: "" })).toBe(false);
    expect(isPathBEnabled({ [PATH_B_ENV_FLAG]: "0" })).toBe(false);
    expect(isPathBEnabled({ [PATH_B_ENV_FLAG]: "false" })).toBe(false);
    expect(isPathBEnabled({ [PATH_B_ENV_FLAG]: "1" })).toBe(true);
    expect(isPathBEnabled({ [PATH_B_ENV_FLAG]: "true" })).toBe(true);
  });

  it("sin `makeGenerateOnMiss`, el hueco de Z5 DEGRADA a la zona vecina: todas las filas llevan workout del catálogo", async () => {
    const { supabase, insertedRows } = makeFakeSupabase();

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // 3 disciplinas × 2 sesiones (Z2 + el hueco Z5).
    expect(insertedRows).toHaveLength(6);
    expect(insertedRows.every((r) => typeof r.workout_id === "number")).toBe(true);
    // Las 3 del hueco salen ADAPTADAS de la zona vecina, no generadas.
    const adaptadas = insertedRows.filter(isHoleRow);
    expect(adaptadas).toHaveLength(3);
    expect(adaptadas.every((r) => r.custom_description!.includes("adaptado de Z2 para Z5"))).toBe(true);
    expect(insertedRows.some(isGeneratedNewRow)).toBe(false);
    expect(result.generated).toBe(3);
    expect(result.generatedNew).toBe(0);
  });

  it("el resultado APAGADO es idéntico, fila a fila, al de pasar el hook y que TODAS las disciplinas declinen", async () => {
    const apagado = makeFakeSupabase();
    await assignCatalogWorkouts(apagado.supabase, PERIO_ID, 6);

    // Hook presente pero SIN generadores: declina siempre ⇒ mismo camino.
    const declinando = makeFakeSupabase();
    await assignCatalogWorkouts(declinando.supabase, PERIO_ID, 6, undefined, {
      makeGenerateOnMiss: makeFactory(() => undefined),
    });

    expect(declinando.insertedRows).toEqual(apagado.insertedRows);
  });
});

/* -------------------------------------------------------------------------- */
/* (b) + (d) INTERRUPTOR ENCENDIDO, TRES DISCIPLINAS                           */
/* -------------------------------------------------------------------------- */

describe("PATH B — (b)(d) encendido: el hueco Z5 se GENERA en la zona correcta, en las TRES disciplinas", () => {
  it("genera una sesión por disciplina, en Z5, en vez de degradar a Z2", async () => {
    const calls: string[] = [];
    const { supabase, insertedRows } = makeFakeSupabase();

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6, undefined, {
      makeGenerateOnMiss: makeFactory(() => fakeGenerator(calls)),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // El generador se llamó una vez por disciplina, SIEMPRE con la zona pedida.
    expect(calls).toHaveLength(3);
    expect(new Set(calls.map((c) => c.split("|")[0]))).toEqual(new Set(DISC_CODES));
    expect(calls.every((c) => c.includes("|Z5|"))).toBe(true);
    // Y el nivel/objetivo viajaron traducidos a códigos, no como ids.
    expect(calls.every((c) => c.endsWith("|N6"))).toBe(true);
    expect(calls.every((c) => c.includes("desarrollo_progresion"))).toBe(true);

    expect(result.generatedNew).toBe(3);
    // NO suma al contador de "adaptado de zona vecina": son cosas distintas.
    expect(result.generated).toBe(0);

    const nuevas = insertedRows.filter(isGeneratedNewRow);
    expect(nuevas).toHaveLength(3);
    // Ninguna degradó: no queda ni una fila "adaptado de Z2 para Z5".
    expect(insertedRows.some((r) => r.custom_description?.includes("adaptado de Z2 para Z5"))).toBe(false);
  });

  it("la sesión generada queda VISIBLE y REVISABLE: sin workout_id, con la sesión escrita, en la cola 'Por validar'", async () => {
    const { supabase, insertedRows } = makeFakeSupabase();
    await assignCatalogWorkouts(supabase, PERIO_ID, 6, undefined, {
      makeGenerateOnMiss: makeFactory(() => fakeGenerator([])),
    });

    const nuevas = insertedRows.filter(isGeneratedNewRow);
    expect(nuevas).toHaveLength(3);
    for (const row of nuevas) {
      // No está en el catálogo: no hay id que enlazar.
      expect(row.workout_id).toBeNull();
      // Entra por la cola de validación que el coach YA usa.
      expect(row.generated_status).toBe("pending");
      // El motor la reconoce como suya (regenerable, no trabajo del coach).
      expect(row.is_manual_override).toBe(false);
      // Y el marcador nuevo sigue siendo reconocible por el fallback de texto
      // de siempre (`isGeneratedPendingAssignment` pre-migración).
      expect(row.custom_description!.startsWith(GENERATED_MARKER)).toBe(true);
      // La sesión va escrita dentro, no solo anunciada.
      expect(row.custom_description!.split("\n").length).toBeGreaterThan(1);
      expect(row.custom_description).toContain("Z5");
      // …y escrita en la NOTACIÓN DEL COACH (4 repeticiones), no en JSON.
      expect(row.custom_description).toContain("4x");
      // Y lleva carga (si no, la siguiente pasada no la reconocería como suya).
      expect(row.planned_tss).not.toBeNull();
    }
  });

  it("IDEMPOTENCIA: la fila generada la reconoce `isEngineSeededAssignment` (si no, se acumularían en cada regeneración)", async () => {
    const { supabase, insertedRows } = makeFakeSupabase();
    await assignCatalogWorkouts(supabase, PERIO_ID, 6, undefined, {
      makeGenerateOnMiss: makeFactory(() => fakeGenerator([])),
    });
    const nueva = insertedRows.find(isGeneratedNewRow)!;

    expect(
      isEngineSeededAssignment({
        workout_id: nueva.workout_id,
        session_id: null,
        scheduled_time: null,
        custom_description: nueva.custom_description,
        planned_tss: nueva.planned_tss,
        generated_status: nueva.generated_status ?? null,
        override_warmup_session_id: null,
        override_cooldown_session_id: null,
        is_manual_override: false,
      }),
    ).toBe(true);
  });

  it("la excepción de propiedad es ESTRECHA: sin workout_id y sin ese texto sigue PROTEGIDA", () => {
    const base = {
      workout_id: null,
      session_id: null,
      scheduled_time: null,
      planned_tss: 50,
      generated_status: null,
      override_warmup_session_id: null,
      override_cooldown_session_id: null,
      is_manual_override: false,
    };
    // Fuerza / texto libre del coach: sin workout y sin la firma del motor.
    expect(isEngineSeededAssignment({ ...base, custom_description: "Gimnasio · fuerza máxima" })).toBe(false);
    expect(isEngineSeededAssignment({ ...base, custom_description: null })).toBe(false);
    // Aunque lleve la firma, si alguien la marcó como trabajo del coach, protegida.
    expect(
      isEngineSeededAssignment({
        ...base,
        custom_description: `${GENERATED_NEW_MARKER} de natación en Z4`,
        is_manual_override: true,
      }),
    ).toBe(false);
  });

  it("el mínimo de zona es doctrina: un hueco de Z3 NO se genera aunque el interruptor esté encendido", async () => {
    const calls: string[] = [];
    const { supabase, insertedRows } = makeFakeSupabase({ holeZoneId: 30, holeZoneCode: "Z3" });

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6, undefined, {
      makeGenerateOnMiss: makeFactory(() => fakeGenerator(calls)),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(calls).toHaveLength(0);
    expect(result.generatedNew).toBe(0);
    expect(result.generated).toBe(3);
    expect(insertedRows.some(isGeneratedNewRow)).toBe(false);
  });

  it("el PRESUPUESTO acota las llamadas: con tope 1, se genera una y las otras dos degradan", async () => {
    const calls: string[] = [];
    const { supabase, insertedRows } = makeFakeSupabase();

    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6, undefined, {
      makeGenerateOnMiss: makeFactory(() => fakeGenerator(calls)),
      maxGeneratedSessions: 1,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(calls).toHaveLength(1);
    expect(result.generatedNew).toBe(1);
    expect(insertedRows.filter(isGeneratedNewRow)).toHaveLength(1);
    // Las otras dos NO se quedan sin resolver: degradan como siempre.
    expect(result.unresolved).toBe(0);
    expect(insertedRows).toHaveLength(6);
  });
});

/* -------------------------------------------------------------------------- */
/* (c) EL GENERADOR FALLA O DECLINA                                            */
/* -------------------------------------------------------------------------- */

describe("PATH B — (c) el hook NUNCA lanza: fallo, timeout o sesión vacía DEGRADAN", () => {
  const casos: Array<[string, DisciplineSessionGenerator]> = [
    [
      "el generador LANZA (fallo del LLM)",
      async () => {
        throw new Error("el modelo ha reventado");
      },
    ],
    ["el generador DECLINA (null)", async () => null],
    [
      "la sesión sale SIN volumen en la zona pedida",
      async (req) => ({
        structure: structureInZone("Z1"), // ← Z1, no la Z5 pedida
        zoneCode: req.zoneCode,
        objectiveId: req.objectiveId,
        levelId: req.levelId,
        estimatedTss: null,
      }),
    ],
    [
      "la sesión sale VACÍA",
      async (req) => ({
        structure: { version: 1, steps: [] },
        zoneCode: req.zoneCode,
        objectiveId: req.objectiveId,
        levelId: req.levelId,
        estimatedTss: null,
      }),
    ],
  ];

  for (const [nombre, generador] of casos) {
    it(`${nombre} ⇒ se degrada, el plan sale entero y no se rompe nada`, async () => {
      const referencia = makeFakeSupabase();
      await assignCatalogWorkouts(referencia.supabase, PERIO_ID, 6);

      const { supabase, insertedRows } = makeFakeSupabase();
      const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6, undefined, {
        makeGenerateOnMiss: makeFactory(() => generador),
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.generatedNew).toBe(0);
      // Y el plan es EXACTAMENTE el de con el interruptor apagado.
      expect(insertedRows).toEqual(referencia.insertedRows);
    });
  }

  it("un generador que NUNCA responde vence por timeout y degrada (no cuelga el plan)", async () => {
    const referencia = makeFakeSupabase();
    await assignCatalogWorkouts(referencia.supabase, PERIO_ID, 6);

    const { supabase, insertedRows } = makeFakeSupabase();
    const result = await assignCatalogWorkouts(supabase, PERIO_ID, 6, undefined, {
      makeGenerateOnMiss: makeFactory(() => () => new Promise(() => {}), 20),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.generatedNew).toBe(0);
    expect(insertedRows).toEqual(referencia.insertedRows);
  });

  it("una telemetría `onDecline` que lanza tampoco puede tumbar la generación", async () => {
    const hook = makeGenerateOnMissHook({
      generators: {},
      disciplineCodeById: new Map([[1, "natacion"]]),
      objectiveCodeById: new Map(),
      levelNById: new Map(),
      onDecline: () => {
        throw new Error("telemetría rota");
      },
    });
    await expect(
      hook({ disciplineId: 1, zoneId: 50, zoneCode: "Z5", levelId: null, objectiveId: null, variationSeed: 0 }),
    ).resolves.toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Guardas del hook, sueltas                                                   */
/* -------------------------------------------------------------------------- */

describe("hasVolumeInZone — la guarda de 'sesión vacía en la zona'", () => {
  it("ve el volumen dentro de un repeat anidado", () => {
    expect(hasVolumeInZone(structureInZone("Z4"), "Z4")).toBe(true);
    expect(hasVolumeInZone(structureInZone("Z4"), "z4")).toBe(true);
    expect(hasVolumeInZone(structureInZone("Z4"), "Z5")).toBe(false);
  });

  it("no cuenta el descanso ni los pasos sin tamaño", () => {
    expect(
      hasVolumeInZone({ version: 1, steps: [{ type: "rest", duration_s: 600, target: { zone: "Z4" } }] }, "Z4"),
    ).toBe(false);
    expect(
      hasVolumeInZone({ version: 1, steps: [{ type: "interval", target: { zone: "Z4" } }] }, "Z4"),
    ).toBe(false);
  });

  it("null / estructura sin pasos ⇒ false", () => {
    expect(hasVolumeInZone(null, "Z4")).toBe(false);
    expect(hasVolumeInZone({ version: 1, steps: [] }, "Z4")).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* El resolver: lo que el cableado NO puede perder                             */
/* -------------------------------------------------------------------------- */

describe("resolveOrGenerateAsync — exclusión semanal y tope de zona VIAJAN (si no, el cableado sería una regresión)", () => {
  const index: CatalogBlockRow[] = [
    { workoutId: 1, disciplineId: 1, zoneId: 20, zoneCode: "Z2", objectiveId: 1, levelId: 100, estimatedTss: 40 },
    { workoutId: 2, disciplineId: 1, zoneId: 20, zoneCode: "Z2", objectiveId: 1, levelId: 100, estimatedTss: 40 },
  ];

  it("respeta `excludeWorkoutIds` (el P0 'dos días el mismo entreno')", async () => {
    const res = await resolveOrGenerateAsync(index, 1, 20, "Z2", 100, 1, 0, {
      excludeWorkoutIds: new Set([1]),
    });
    expect(res?.block?.workoutId).toBe(2);
  });

  it("respeta `maxZoneNumber` (F1 · lesión): no sirve la zona vetada", async () => {
    const conZ5: CatalogBlockRow[] = [
      ...index,
      { workoutId: 9, disciplineId: 1, zoneId: 50, zoneCode: "Z5", objectiveId: 1, levelId: 100, estimatedTss: 90 },
    ];
    const res = await resolveOrGenerateAsync(conZ5, 1, 50, "Z5", 100, 1, 0, { maxZoneNumber: 2 });
    expect(res?.block?.zoneCode).toBe("Z2");
  });

  it("NUNCA genera por encima del tope de zona de la ficha, aunque haya hook y hueco", async () => {
    let llamado = false;
    const res = await resolveOrGenerateAsync(index, 1, 50, "Z5", 100, 1, 0, {
      maxZoneNumber: 2,
      generateOnMiss: async () => {
        llamado = true;
        return { structure: structureInZone("Z5"), zoneCode: "Z5", objectiveId: 1, levelId: 100, estimatedTss: null };
      },
    });
    expect(llamado).toBe(false);
    expect(res?.source).toBe("adapted");
    expect(res?.block?.zoneCode).toBe("Z2");
  });

  it("NO llama al generador por una colisión de exclusión semanal (eso no es un hueco de catálogo)", async () => {
    let llamado = false;
    const res = await resolveOrGenerateAsync(index, 1, 20, "Z2", 100, 1, 0, {
      minZone: 1,
      excludeWorkoutIds: new Set([1, 2]),
      generateOnMiss: async () => {
        llamado = true;
        return null;
      },
    });
    expect(llamado).toBe(false);
    // Se reintenta sin exclusión y se marca `repeated` — el aviso del coach sigue vivo.
    expect(res?.repeated).toBe(true);
  });
});
