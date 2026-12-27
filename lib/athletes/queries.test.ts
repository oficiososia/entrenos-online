/**
 * Tests de `fetchAthletesList` (lib/athletes/queries.ts) centrados en la
 * visibilidad de los atletas de prueba (`athletes.is_test`) en /athletes:
 * ocultos por defecto, revelables con `includeTest`, contadores de cabecera
 * coherentes con lo que se lista, y degradación limpia cuando la migración
 * `20260717120000_athletes_is_test.sql` todavía no se ha aplicado.
 *
 * Patrón "fluent fake" (igual que roster-queries.test.ts): `.from(tabla)`
 * devuelve un builder encadenable y thenable, con las respuestas declaradas EN
 * ORDEN DE LLAMADA por tabla. `fetchAthletesList` consulta `athletes` así:
 *   0) listado   1) total activos   2) total todos   3) total de prueba
 */
import { describe, it, expect, vi } from "vitest";

type FakeResult = {
  // `unknown` (no `unknown[]`): las respuestas de listado usan un array, pero
  // `fetchAthleteById` termina en `.maybeSingle()` y su fixture es UN objeto.
  data?: unknown;
  error?: { code?: string; message?: string } | null;
  count?: number | null;
};

type EqCall = { column: string; value: unknown };

const callIndex: Record<string, number> = {};
const eqCalls: Record<string, EqCall[][]> = {};
let responses: Record<string, FakeResult[]> = {};

function makeBuilder(result: FakeResult, recorded: EqCall[]) {
  const builder: Record<string, unknown> = {
    select: () => builder,
    eq: (column: string, value: unknown) => {
      recorded.push({ column, value });
      return builder;
    },
    or: () => builder,
    order: () => builder,
    limit: () => builder,
    // `fetchAthleteById` usa `.maybeSingle()` — el fake solo necesita
    // devolver la MISMA respuesta configurada (single vs list es un detalle
    // de forma que decide quien construye `responses`, no este builder).
    maybeSingle: () => Promise.resolve(result),
    then(
      onFulfilled?: (v: FakeResult) => unknown,
      onRejected?: (e: unknown) => unknown,
    ) {
      return Promise.resolve(result).then(onFulfilled, onRejected);
    },
  };
  return builder;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from(table: string) {
      const idx = callIndex[table] ?? 0;
      callIndex[table] = idx + 1;
      const list = responses[table] ?? [{ data: [], error: null, count: 0 }];
      const result = list[idx] ?? list[list.length - 1];
      const perCall = (eqCalls[table] ??= []);
      perCall[idx] = [];
      return makeBuilder(result, perCall[idx]);
    },
  }),
}));

vi.mock("@/lib/athletes/photo", () => ({
  getAthletePhotoUrl: async () => null,
  firmarFotosDeAtletas: async () => new Map(),
}));

import { fetchAthleteById, fetchAthletesList } from "@/lib/athletes/queries";

function setup(next: Record<string, FakeResult[]>) {
  for (const k of Object.keys(callIndex)) delete callIndex[k];
  for (const k of Object.keys(eqCalls)) delete eqCalls[k];
  responses = next;
}

/** `.eq()` de la n-ésima consulta a `athletes` (0 = listado, 1..3 = contadores). */
function athletesEq(nth: number): EqCall[] {
  return eqCalls.athletes?.[nth] ?? [];
}

const MISSING_COLUMN_ERROR = {
  code: "42703",
  message: "column athletes.is_test does not exist",
};

const REAL_ATHLETE = {
  id: "a1",
  first_name: "Miguel",
  last_name: "Benito",
  email: null,
  birthdate: null,
  notes: null,
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
  available_days: null,
  weekly_hours_target: null,
  photo_path: null,
  athlete_discipline_levels: [],
};

const BASE_FILTERS = { q: "", onlyActive: true };

describe("fetchAthletesList — visibilidad de atletas de prueba", () => {
  it("por defecto pide is_test=false en el listado Y en los contadores", async () => {
    setup({
      athletes: [
        { data: [REAL_ATHLETE], error: null },
        { count: 1, error: null }, // activos visibles
        { count: 1, error: null }, // total visibles
        { count: 13, error: null }, // de prueba (ocultos)
      ],
    });

    const result = await fetchAthletesList(BASE_FILTERS);

    expect(result.rows.map((r) => r.id)).toEqual(["a1"]);
    expect(athletesEq(0)).toContainEqual({ column: "is_test", value: false });
    expect(athletesEq(1)).toContainEqual({ column: "is_test", value: false });
    expect(athletesEq(2)).toContainEqual({ column: "is_test", value: false });
    // El contador del interruptor cuenta los OCULTOS, no los visibles.
    expect(athletesEq(3)).toContainEqual({ column: "is_test", value: true });
    expect(result.totalTest).toBe(13);
  });

  it("los contadores cuadran con lo que se ve (1 atleta, no 14)", async () => {
    setup({
      athletes: [
        { data: [REAL_ATHLETE], error: null },
        { count: 1, error: null },
        { count: 1, error: null },
        { count: 13, error: null },
      ],
    });

    const result = await fetchAthletesList(BASE_FILTERS);

    expect(result.rows).toHaveLength(1);
    expect(result.totalActive).toBe(1);
    expect(result.totalAll).toBe(1);
  });

  it("includeTest:true no filtra ni el listado ni los contadores", async () => {
    setup({
      athletes: [
        { data: [REAL_ATHLETE], error: null },
        { count: 14, error: null },
        { count: 14, error: null },
        { count: 13, error: null },
      ],
    });

    const result = await fetchAthletesList({
      ...BASE_FILTERS,
      includeTest: true,
    });

    expect(athletesEq(0)).not.toContainEqual({ column: "is_test", value: false });
    expect(athletesEq(1)).not.toContainEqual({ column: "is_test", value: false });
    expect(result.totalActive).toBe(14);
  });

  it("degrada a 'sin filtrar' si la columna is_test aún no existe (pre-deploy)", async () => {
    setup({
      // El listado y los tres contadores salen A LA VEZ (con filtro, los cuatro
      // fallan); después llegan los reintentos sin filtro —el del listado y los
      // de activos y total—, en el orden en que contesta cada uno: por eso las
      // tres respuestas de reintento sirven para cualquiera de ellos.
      athletes: [
        { data: null, error: MISSING_COLUMN_ERROR }, // listado con filtro → falla
        { count: null, error: MISSING_COLUMN_ERROR }, // activos con filtro
        { count: null, error: MISSING_COLUMN_ERROR }, // total con filtro
        { count: null, error: MISSING_COLUMN_ERROR }, // de prueba → 0, sin reintento
        { data: [REAL_ATHLETE], count: 14, error: null }, // reintentos sin filtro → OK
        { data: [REAL_ATHLETE], count: 14, error: null },
        { data: [REAL_ATHLETE], count: 14, error: null },
      ],
    });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await fetchAthletesList(BASE_FILTERS);

    expect(result.rows.map((r) => r.id)).toEqual(["a1"]);
    // Sin columna no hay nada que ocultar → el interruptor no debe aparecer.
    expect(result.totalTest).toBe(0);
    // Es un estado esperado pre-deploy, no un bug: nada de console.error.
    expect(errorSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });

  it("PROPAGA (no devuelve totales a 0) ante un error genuino — bugfix audit/errores-tragados-como-vacio", async () => {
    setup({
      athletes: [{ data: null, error: { code: "500", message: "boom" } }],
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    // Antes: `fetchAthletesList` devolvía `{rows: [], totalActive: 0, ...}`
    // ante CUALQUIER error — indistinguible de "no tienes atletas" para un
    // coach que sí los tiene (el bug PRIORITARIO que vio en vivo). Ahora se
    // propaga como excepción, para que `/athletes` caiga en
    // `app/(app)/error.tsx` con un mensaje honesto y "Reintentar" en vez del
    // empty state de onboarding.
    await expect(fetchAthletesList(BASE_FILTERS)).rejects.toThrow();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("PROPAGA con el código 57014 (statement timeout) intacto en el mensaje", async () => {
    setup({
      athletes: [
        { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } },
      ],
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(fetchAthletesList(BASE_FILTERS)).rejects.toThrow(/57014/);
    errorSpy.mockRestore();
  });

  it("PROPAGA ante un fallo de conexión (sin código Postgres)", async () => {
    setup({
      athletes: [{ data: null, error: { message: "fetch failed" } }],
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(fetchAthletesList(BASE_FILTERS)).rejects.toThrow(/fetch failed/);
    errorSpy.mockRestore();
  });
});

describe("fetchAthleteById", () => {
  const DETAIL_ATHLETE = {
    id: "a1",
    first_name: "Miguel",
    last_name: "Benito",
    email: null,
    birthdate: null,
    notes: null,
    athlete_coach_notes: { notes: "Prefiere madrugar." },
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    available_days: null,
    weekly_hours_target: null,
    recovery_cycle_weeks: null,
    min_weekly_hours: null,
    max_weekly_hours: null,
    modality: null,
    includes_gym: null,
    photo_path: null,
    body_weight_kg: null,
    performance_limiter_swim: null,
    performance_limiter_bike: null,
    performance_limiter_run: null,
    gender: null,
    menstrual_cycle_tracking: null,
    intervals_icu_athlete_id: null,
    athlete_discipline_levels: [],
  };

  it("devuelve la ficha cuando la fila existe", async () => {
    setup({ athletes: [{ data: DETAIL_ATHLETE, error: null }] });
    const athlete = await fetchAthleteById("a1");
    expect(athlete?.id).toBe("a1");
    expect(athlete?.first_name).toBe("Miguel");
    // Las notas privadas llegan de su tabla (athlete_coach_notes).
    expect(athlete?.coach_notes).toBe("Prefiere madrugar.");
  });

  it("id inexistente (o RLS): data null SIN error → null (no lanza)", async () => {
    setup({ athletes: [{ data: null, error: null }] });
    await expect(fetchAthleteById("no-existe")).resolves.toBeNull();
  });

  it("PROPAGA (no devuelve null) ante un error genuino 57014 — antes producía notFound() para un atleta real", async () => {
    setup({
      athletes: [
        { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } },
      ],
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(fetchAthleteById("a1")).rejects.toThrow(/57014/);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("PROPAGA ante un fallo de conexión (sin código Postgres)", async () => {
    setup({ athletes: [{ data: null, error: { message: "connection refused" } }] });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(fetchAthleteById("a1")).rejects.toThrow(/connection refused/);
    errorSpy.mockRestore();
  });
});
