/**
 * TAREA 2 (separar "Preferencias del plan" de "Notas del plan"): antes,
 * `conversational-periodization.tsx` concatenaba `draft.preferences_text` +
 * `draft.notes` en un único string que aterrizaba en `periodizations.notes`
 * (createFromDraft) y la distinción entre "lo que gobierna al motor/IA" y "la
 * libreta del coach" se perdía para siempre. Ahora `createPeriodization`
 * escribe cada uno en SU columna: `notes` y la nueva `periodizations.preferences_text`
 * (migración 20260809125251_periodization_preferences_text.sql).
 *
 * Este test verifica la action en sí (la fuente de verdad de la escritura),
 * no el componente cliente: cubre tanto el camino feliz (columna desplegada)
 * como el defensivo (42703, columna aún sin desplegar — mismo patrón
 * `isMissingColumnError` que el resto del repo, ver
 * lib/periodization/validation-queue.ts).
 *
 * Estrategia de test: MISMO patrón que create-periodization-distance-band.test.ts
 * (mock de next/cache + cliente Supabase falso inyectado por
 * @/lib/supabase/server, camino REAL de createPeriodization sin mocks
 * intermedios). Sin methodology_id: no ejercita seedMicrocycleZoneTargets (ya
 * cubierto por el test hermano) — el foco aquí es únicamente notes vs.
 * preferences_text.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const ATHLETE_ID = "11111111-1111-4111-8111-111111111111";
const PERIODIZATION_ID = "55555555-5555-4555-8555-555555555555";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const PHASES = [{ id: 1, code: "base" }];

interface InsertLog {
  table: string;
  values: unknown;
}

interface Fx {
  inserts: InsertLog[];
  /**
   * Si es true, el INSERT de `periodizations` que INCLUYE `preferences_text`
   * falla con 42703 (columna ausente) — el camino defensivo debe reintentar
   * SIN ese campo y seguir creando el plan igual.
   */
  preferencesColumnMissing: boolean;
}

function makeFixture(over: Partial<Fx> = {}): Fx {
  return { inserts: [], preferencesColumnMissing: false, ...over };
}

let fx: Fx = makeFixture();

function makeSupabase(fixture: Fx) {
  return {
    from(table: string) {
      let insertValues: unknown = null;
      let isInsert = false;

      function resolve(): { data: unknown; error: unknown } {
        if (isInsert) {
          if (table === "periodizations") {
            const values = insertValues as Record<string, unknown>;
            if (
              fixture.preferencesColumnMissing &&
              Object.prototype.hasOwnProperty.call(values, "preferences_text")
            ) {
              return {
                data: null,
                error: {
                  code: "42703",
                  message:
                    'column "preferences_text" of relation "periodizations" does not exist',
                },
              };
            }
            fixture.inserts.push({ table, values: insertValues });
            return { data: { id: PERIODIZATION_ID }, error: null };
          }
          fixture.inserts.push({ table, values: insertValues });
          switch (table) {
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
                data: rows.map((r, i) => ({ id: `micro-${i}`, mesocycle_id: r.mesocycle_id })),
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
            return { data: [], error: null };
          case "athletes":
            return {
              data: {
                includes_gym: false,
                performance_limiter_swim: null,
                performance_limiter_bike: null,
                performance_limiter_run: null,
              },
              error: null,
            };
          case "athlete_discipline_levels":
            return { data: [], error: null };
          default:
            return { data: [], error: null };
        }
      }

      const api = {
        select() {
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
        upsert(values: unknown) {
          isInsert = true;
          insertValues = values;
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

function basePayload(over: Record<string, unknown> = {}) {
  return {
    athlete_id: ATHLETE_ID,
    name: "Plan de prueba",
    start_date: "2027-01-04",
    end_date: "2027-02-14",
    notes: null,
    methodology_id: null,
    mesocycles: [
      { phase_code: "base", start_date: "2027-01-04", end_date: "2027-02-14", notes: null, weekly_hours_target: null },
    ],
    ...over,
  };
}

function periodizationsInsertPayload(): Record<string, unknown> {
  const row = fx.inserts.find((i) => i.table === "periodizations");
  expect(row).toBeDefined();
  return row!.values as Record<string, unknown>;
}

beforeEach(() => {
  fx = makeFixture();
});

describe("createPeriodization — notes y preferences_text van a columnas SEPARADAS", () => {
  it("guarda notes Y preferences_text por separado, SIN concatenarlos", async () => {
    const res = await createPeriodization(
      basePayload({
        notes: "Notas del coach: revisar tras la primera semana.",
        preferences_text: "Priorizar rodillo entre semana, poco tiempo los martes.",
      }),
    );
    expect(res.ok).toBe(true);

    const inserted = periodizationsInsertPayload();
    expect(inserted.notes).toBe("Notas del coach: revisar tras la primera semana.");
    expect(inserted.preferences_text).toBe(
      "Priorizar rodillo entre semana, poco tiempo los martes.",
    );
    // Ninguno de los dos contiene al otro — si se hubieran concatenado en algún
    // punto, uno de los dos habría heredado el texto del otro.
    expect(String(inserted.notes)).not.toContain("Priorizar rodillo");
    expect(String(inserted.preferences_text)).not.toContain("Notas del coach");
  });

  it("preferences_text ausente en el payload → columna null (llamantes que no lo mandan: scripts, seeds, tests)", async () => {
    const res = await createPeriodization(basePayload({ notes: "Solo notas." }));
    expect(res.ok).toBe(true);

    const inserted = periodizationsInsertPayload();
    expect(inserted.notes).toBe("Solo notas.");
    expect(inserted.preferences_text).toBeNull();
  });

  it("ambos vacíos → ambas columnas null (no se inventa un string vacío)", async () => {
    const res = await createPeriodization(basePayload({ notes: null, preferences_text: null }));
    expect(res.ok).toBe(true);

    const inserted = periodizationsInsertPayload();
    expect(inserted.notes).toBeNull();
    expect(inserted.preferences_text).toBeNull();
  });

  it("DEFENSIVO: columna preferences_text aún sin desplegar (42703) → reintenta sin ella y el plan se crea igual", async () => {
    fx.preferencesColumnMissing = true;
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const res = await createPeriodization(
      basePayload({ notes: "Notas.", preferences_text: "Preferencias que se pierden esta vez." }),
    );

    expect(res.ok).toBe(true);
    const inserted = periodizationsInsertPayload();
    // El reintento (sin preferences_text) es el que queda registrado en fx.inserts
    // — el primer intento (con la columna) nunca llega a "insertarse" en el fixture.
    expect(Object.prototype.hasOwnProperty.call(inserted, "preferences_text")).toBe(false);
    expect(inserted.notes).toBe("Notas.");
    expect(warnSpy).toHaveBeenCalled();
  });
});
