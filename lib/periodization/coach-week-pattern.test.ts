/**
 * Tests de coach-week-pattern.ts — la semana tipo del COACH como default
 * reutilizable.
 *
 * Lo PURO (mergeDefaultsIntoPlan, disciplinesForModality) se testea sin mocks:
 * es el contrato "propone, no pisa" de la siembra. La parte con DB
 * (fetchCoachWeekPattern, seedDayPreferencesFromCoachPattern) usa un supabase
 * falso mínimo por fixture — mismo estilo que
 * app/(app)/periodization/create-periodization-distance-band.test.ts — con
 * especial atención al camino DEPLOY-GATED: la tabla `coach_week_pattern` (o la
 * destino `periodization_day_preferences`) aún sin desplegar (42P01) degrada a
 * null / {seeded:0} sin lanzar jamás.
 */

import { describe, it, expect, vi, afterEach } from "vitest";

import {
  disciplinesForModality,
  fetchCoachWeekPattern,
  mergeDefaultsIntoPlan,
  seedDayPreferencesFromCoachPattern,
  type CoachWeekPatternItem,
} from "./coach-week-pattern";

/* -------------------------------------------------------------------------- */
/* Puro                                                                        */
/* -------------------------------------------------------------------------- */

const DEFAULTS: CoachWeekPatternItem[] = [
  { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 },
  { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 },
  { disciplineCode: "natacion", slotKind: "calidad", dayOfWeek: 4 },
];

describe("mergeDefaultsIntoPlan", () => {
  it("copia el default completo cuando el plan entrena esas disciplinas y no hay pines previos", () => {
    const rows = mergeDefaultsIntoPlan({
      coachDefaults: DEFAULTS,
      planDisciplines: ["natacion", "ciclismo", "carrera"],
    });
    expect(rows).toEqual([
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 },
      { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 },
      { disciplineCode: "natacion", slotKind: "calidad", dayOfWeek: 4 },
    ]);
  });

  it("filtra las disciplinas que el plan NO entrena (plan solo-carrera sin el pin de bici)", () => {
    const rows = mergeDefaultsIntoPlan({
      coachDefaults: DEFAULTS,
      planDisciplines: ["carrera"],
    });
    expect(rows).toEqual([{ disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 }]);
  });

  it("NO pisa un par (disciplina, slot) ya fijado en el plan — preferencia explícita gana", () => {
    const rows = mergeDefaultsIntoPlan({
      coachDefaults: DEFAULTS,
      planDisciplines: ["natacion", "ciclismo", "carrera"],
      existingPlanPreferences: [
        // El coach (u otro flujo del alta) ya fijó la calidad de carrera al jueves.
        { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 4 },
      ],
    });
    expect(rows).toEqual([
      { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 },
      { disciplineCode: "natacion", slotKind: "calidad", dayOfWeek: 4 },
    ]);
  });

  it("un pin existente de OTRO slot de la misma disciplina no bloquea el default del slot libre", () => {
    const rows = mergeDefaultsIntoPlan({
      coachDefaults: [
        { disciplineCode: "carrera", slotKind: "larga", dayOfWeek: 6 },
        { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 },
      ],
      planDisciplines: ["carrera"],
      existingPlanPreferences: [{ disciplineCode: "carrera", slotKind: "larga", dayOfWeek: 7 }],
    });
    expect(rows).toEqual([{ disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 }]);
  });

  it("descarta filas malformadas (slot desconocido, día fuera de 1-7 o no entero)", () => {
    const rows = mergeDefaultsIntoPlan({
      coachDefaults: [
        { disciplineCode: "carrera", slotKind: "tempo" as never, dayOfWeek: 2 },
        { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 0 },
        { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 8 },
        { disciplineCode: "natacion", slotKind: "calidad", dayOfWeek: 2.5 },
        { disciplineCode: "ciclismo", slotKind: "calidad", dayOfWeek: 3 },
      ],
      planDisciplines: ["natacion", "ciclismo", "carrera"],
    });
    expect(rows).toEqual([{ disciplineCode: "ciclismo", slotKind: "calidad", dayOfWeek: 3 }]);
  });

  it("MULTI-CALIDAD: varios días de calidad de la misma disciplina se siembran TODOS (hasta 3)", () => {
    const rows = mergeDefaultsIntoPlan({
      coachDefaults: [
        { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 5 },
        { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 },
      ],
      planDisciplines: ["carrera"],
    });
    // Ambos días viajan; el orden de salida es determinista (disc, slot, día).
    expect(rows).toEqual([
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 },
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 5 },
    ]);
  });

  it("multi-calidad: el MISMO día repetido se deduplica y el tope es 3 por disciplina (gana el orden de aparición)", () => {
    const rows = mergeDefaultsIntoPlan({
      coachDefaults: [
        { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 },
        { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 }, // día repetido → fuera
        { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 4 },
        { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 6 },
        { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 7 }, // 4º día → fuera (tope 3)
      ],
      planDisciplines: ["carrera"],
    });
    expect(rows).toEqual([
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 },
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 4 },
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 6 },
    ]);
  });

  it("la LARGA sigue única por disciplina: un duplicado de larga conserva la primera aparición", () => {
    const rows = mergeDefaultsIntoPlan({
      coachDefaults: [
        { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 },
        { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 6 },
      ],
      planDisciplines: ["ciclismo"],
    });
    expect(rows).toEqual([{ disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 }]);
  });

  it("un pin explícito de calidad en el plan bloquea el PAR entero: no se le añaden más días de calidad del default", () => {
    const rows = mergeDefaultsIntoPlan({
      coachDefaults: [
        { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 },
        { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 5 },
      ],
      planDisciplines: ["carrera"],
      existingPlanPreferences: [{ disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 4 }],
    });
    expect(rows).toEqual([]);
  });

  it("default vacío → nada que sembrar", () => {
    expect(
      mergeDefaultsIntoPlan({ coachDefaults: [], planDisciplines: ["carrera"] }),
    ).toEqual([]);
  });
});

describe("disciplinesForModality", () => {
  it("mapea cada modalidad a sus disciplinas de resistencia", () => {
    expect(disciplinesForModality("triathlon")).toEqual(["natacion", "ciclismo", "carrera"]);
    expect(disciplinesForModality("duathlon")).toEqual(["ciclismo", "carrera"]);
    expect(disciplinesForModality("running")).toEqual(["carrera"]);
    expect(disciplinesForModality("cycling")).toEqual(["ciclismo"]);
    expect(disciplinesForModality("swimming")).toEqual(["natacion"]);
  });
});

/* -------------------------------------------------------------------------- */
/* Con DB falsa                                                                */
/* -------------------------------------------------------------------------- */

const MISSING_PATTERN_TABLE = {
  code: "42P01",
  message: 'relation "public.coach_week_pattern" does not exist',
};
const MISSING_PREFS_TABLE = {
  code: "42P01",
  message: 'relation "public.periodization_day_preferences" does not exist',
};

interface UpsertLog {
  table: string;
  values: unknown;
  options: unknown;
}

interface Fx {
  /** Filas crudas que devuelve el SELECT de coach_week_pattern (o error). */
  patternRows: unknown[];
  patternError: { code?: string; message: string } | null;
  /** Filas de periodization_day_preferences ya presentes en el plan. */
  existingPrefRows: unknown[];
  /** Error del upsert de siembra (null = éxito). */
  seedUpsertError: { code?: string; message: string } | null;
  /**
   * Cola de errores para upserts SUCESIVOS de siembra (multi-calidad: el
   * primer intento con el árbitro nuevo puede fallar con 42P10 y reintentarse
   * con el viejo). Si está vacía, cae a `seedUpsertError`.
   */
  seedUpsertErrorQueue: Array<{ code?: string; message: string } | null>;
  upserts: UpsertLog[];
}

function makeFixture(over: Partial<Fx> = {}): Fx {
  return {
    patternRows: [],
    patternError: null,
    existingPrefRows: [],
    seedUpsertError: null,
    seedUpsertErrorQueue: [],
    upserts: [],
    ...over,
  };
}

/**
 * Supabase falso mínimo: cada tabla resuelve su SELECT con datos del fixture y
 * registra los upserts. Encadenable y thenable (mismo truco que los tests
 * hermanos de actions).
 */
function makeSupabase(fx: Fx) {
  return {
    from(table: string) {
      const api = {
        select(_cols?: string) {
          void _cols;
          return api;
        },
        eq(_col?: string, _val?: unknown) {
          void _col;
          void _val;
          return api;
        },
        in(_col?: string, _vals?: unknown) {
          void _col;
          void _vals;
          return api;
        },
        upsert(values: unknown, options?: unknown) {
          fx.upserts.push({ table, values, options });
          const error =
            table === "periodization_day_preferences"
              ? fx.seedUpsertErrorQueue.length > 0
                ? fx.seedUpsertErrorQueue.shift()!
                : fx.seedUpsertError
              : null;
          return Promise.resolve({ data: null, error });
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

      function resolve(): { data: unknown; error: unknown } {
        switch (table) {
          case "coach_week_pattern":
            return fx.patternError
              ? { data: null, error: fx.patternError }
              : { data: fx.patternRows, error: null };
          case "periodization_day_preferences":
            return { data: fx.existingPrefRows, error: null };
          case "disciplines":
            return {
              data: [
                { id: 1, code: "natacion" },
                { id: 2, code: "ciclismo" },
                { id: 3, code: "carrera" },
              ],
              error: null,
            };
          default:
            return { data: [], error: null };
        }
      }

      return api;
    },
  };
}

describe("fetchCoachWeekPattern", () => {
  afterEach(() => vi.restoreAllMocks());

  it("mapea filas (embed objeto o array) a items y descarta slot_kind fuera de dominio", async () => {
    const fx = makeFixture({
      patternRows: [
        { slot_kind: "larga", day_of_week: 7, disciplines: { code: "ciclismo" } },
        { slot_kind: "calidad", day_of_week: 2, disciplines: [{ code: "carrera" }] },
        { slot_kind: "tempo", day_of_week: 3, disciplines: { code: "natacion" } },
        { slot_kind: "larga", day_of_week: 6, disciplines: null },
      ],
    });
    const items = await fetchCoachWeekPattern(makeSupabase(fx));
    expect(items).toEqual([
      { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 },
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 },
    ]);
  });

  it("tabla existente pero sin pines → [] (la UI ofrece 'Definir mi semana tipo')", async () => {
    const items = await fetchCoachWeekPattern(makeSupabase(makeFixture()));
    expect(items).toEqual([]);
  });

  it("DEPLOY-GATED: tabla sin desplegar (42P01) → null, sin lanzar y sin console.error", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fx = makeFixture({ patternError: MISSING_PATTERN_TABLE });
    const items = await fetchCoachWeekPattern(makeSupabase(fx));
    expect(items).toBeNull();
    expect(errSpy).not.toHaveBeenCalled();
  });

  it("otro error de lectura → también null (la feature solo se muestra con estado positivo)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fx = makeFixture({ patternError: { code: "57014", message: "statement timeout" } });
    expect(await fetchCoachWeekPattern(makeSupabase(fx))).toBeNull();
  });
});

describe("seedDayPreferencesFromCoachPattern", () => {
  afterEach(() => vi.restoreAllMocks());

  const PLAN_ID = "99999999-9999-4999-8999-999999999999";

  it("siembra el default (resolviendo discipline_id) con ON CONFLICT DO NOTHING", async () => {
    const fx = makeFixture({
      patternRows: [
        { slot_kind: "larga", day_of_week: 7, disciplines: { code: "ciclismo" } },
        { slot_kind: "calidad", day_of_week: 2, disciplines: { code: "carrera" } },
      ],
    });
    const result = await seedDayPreferencesFromCoachPattern(makeSupabase(fx), {
      periodizationId: PLAN_ID,
      planDisciplines: ["natacion", "ciclismo", "carrera"],
    });

    expect(result).toEqual({ seeded: 2 });
    const seedOp = fx.upserts.find((u) => u.table === "periodization_day_preferences");
    expect(seedOp).toBeDefined();
    expect(seedOp?.values).toEqual([
      { periodization_id: PLAN_ID, discipline_id: 3, slot_kind: "calidad", day_of_week: 2 },
      { periodization_id: PLAN_ID, discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
    ]);
    // Árbitro del ON CONFLICT = el UNIQUE multi-calidad (con day_of_week).
    expect(seedOp?.options).toEqual({
      onConflict: "periodization_id,discipline_id,slot_kind,day_of_week",
      ignoreDuplicates: true,
    });
  });

  it("MULTI-CALIDAD: un default con dos días de calidad de la misma disciplina siembra las DOS filas", async () => {
    const fx = makeFixture({
      patternRows: [
        { slot_kind: "calidad", day_of_week: 2, disciplines: { code: "carrera" } },
        { slot_kind: "calidad", day_of_week: 4, disciplines: { code: "carrera" } },
      ],
    });
    const result = await seedDayPreferencesFromCoachPattern(makeSupabase(fx), {
      periodizationId: PLAN_ID,
      planDisciplines: ["carrera"],
    });
    expect(result).toEqual({ seeded: 2 });
    const seedOp = fx.upserts.find((u) => u.table === "periodization_day_preferences");
    expect(seedOp?.values).toEqual([
      { periodization_id: PLAN_ID, discipline_id: 3, slot_kind: "calidad", day_of_week: 2 },
      { periodization_id: PLAN_ID, discipline_id: 3, slot_kind: "calidad", day_of_week: 4 },
    ]);
  });

  it("FAIL-SOFT 42P10 (migración multi-calidad pendiente): reintenta con el árbitro viejo — degrada a 1 pin por par, no rompe el alta", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fx = makeFixture({
      patternRows: [
        { slot_kind: "calidad", day_of_week: 2, disciplines: { code: "carrera" } },
        { slot_kind: "calidad", day_of_week: 4, disciplines: { code: "carrera" } },
      ],
      // 1º intento (árbitro nuevo) → 42P10; 2º (árbitro viejo) → éxito.
      seedUpsertErrorQueue: [
        { code: "42P10", message: "there is no unique or exclusion constraint matching the ON CONFLICT specification" },
        null,
      ],
    });
    const result = await seedDayPreferencesFromCoachPattern(makeSupabase(fx), {
      periodizationId: PLAN_ID,
      planDisciplines: ["carrera"],
    });
    expect(result).toEqual({ seeded: 2 });
    const seedOps = fx.upserts.filter((u) => u.table === "periodization_day_preferences");
    expect(seedOps).toHaveLength(2);
    expect(seedOps[0]?.options).toEqual({
      onConflict: "periodization_id,discipline_id,slot_kind,day_of_week",
      ignoreDuplicates: true,
    });
    expect(seedOps[1]?.options).toEqual({
      onConflict: "periodization_id,discipline_id,slot_kind",
      ignoreDuplicates: true,
    });
    expect(warnSpy).toHaveBeenCalled();
  });

  it("respeta las disciplinas del plan: solo-carrera no recibe el pin de bici", async () => {
    const fx = makeFixture({
      patternRows: [
        { slot_kind: "larga", day_of_week: 7, disciplines: { code: "ciclismo" } },
        { slot_kind: "calidad", day_of_week: 2, disciplines: { code: "carrera" } },
      ],
    });
    const result = await seedDayPreferencesFromCoachPattern(makeSupabase(fx), {
      periodizationId: PLAN_ID,
      planDisciplines: ["carrera"],
    });
    expect(result).toEqual({ seeded: 1 });
    const seedOp = fx.upserts.find((u) => u.table === "periodization_day_preferences");
    expect(seedOp?.values).toEqual([
      { periodization_id: PLAN_ID, discipline_id: 3, slot_kind: "calidad", day_of_week: 2 },
    ]);
  });

  it("NO pisa un pin explícito ya presente en el plan (mismo par → se omite)", async () => {
    const fx = makeFixture({
      patternRows: [
        { slot_kind: "calidad", day_of_week: 2, disciplines: { code: "carrera" } },
      ],
      existingPrefRows: [
        { slot_kind: "calidad", day_of_week: 5, disciplines: { code: "carrera" } },
      ],
    });
    const result = await seedDayPreferencesFromCoachPattern(makeSupabase(fx), {
      periodizationId: PLAN_ID,
      planDisciplines: ["carrera"],
    });
    expect(result).toEqual({ seeded: 0 });
    expect(fx.upserts.filter((u) => u.table === "periodization_day_preferences")).toEqual([]);
  });

  it("DEPLOY-GATED: coach_week_pattern sin desplegar → {seeded:0} sin escribir nada", async () => {
    const fx = makeFixture({ patternError: MISSING_PATTERN_TABLE });
    const result = await seedDayPreferencesFromCoachPattern(makeSupabase(fx), {
      periodizationId: PLAN_ID,
      planDisciplines: ["carrera"],
    });
    expect(result).toEqual({ seeded: 0 });
    expect(fx.upserts).toEqual([]);
  });

  it("sin patrón declarado (tabla existe, 0 filas) → {seeded:0} sin escribir nada", async () => {
    const result = await seedDayPreferencesFromCoachPattern(makeSupabase(makeFixture()), {
      periodizationId: PLAN_ID,
      planDisciplines: ["carrera"],
    });
    expect(result).toEqual({ seeded: 0 });
  });

  it("tabla destino sin desplegar (42P01 en el upsert) → {seeded:0} con console.warn, sin lanzar", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fx = makeFixture({
      patternRows: [
        { slot_kind: "calidad", day_of_week: 2, disciplines: { code: "carrera" } },
      ],
      seedUpsertError: MISSING_PREFS_TABLE,
    });
    const result = await seedDayPreferencesFromCoachPattern(makeSupabase(fx), {
      periodizationId: PLAN_ID,
      planDisciplines: ["carrera"],
    });
    expect(result).toEqual({ seeded: 0 });
    expect(warnSpy).toHaveBeenCalled();
  });

  it("un supabase que lanza (fallo inesperado) tampoco tumba el alta", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const broken = {
      from() {
        throw new Error("boom");
      },
    };
    const result = await seedDayPreferencesFromCoachPattern(broken, {
      periodizationId: PLAN_ID,
      planDisciplines: ["carrera"],
    });
    expect(result).toEqual({ seeded: 0 });
  });
});
