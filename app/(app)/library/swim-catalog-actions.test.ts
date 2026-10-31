/**
 * Tests para `saveSwimSessionToLibrary` (server action — bug F6).
 *
 * Bug: una SESIÓN COMPLETA de natación generada por el copiloto
 * (`generate_swim_session`, sin `granularity` ni entreno referenciado) no
 * cumplía ninguna de las dos rutas de guardado existentes (`parseSwimBlockSave`
 * exige `granularity==='block'`; `parseSwimApplyTarget` exige `kind==='vary'` +
 * `target_workout_id`), así que la card solo ofrecía "Copiar para
 * TrainingPeaks". Esta action persiste la sesión como `workout_sessions`
 * (kind='session') + un `session_segments` por segmento del proposal,
 * reutilizando el mismo modelo que `app/(app)/sessions/actions.ts`
 * (`createSession`).
 *
 * Mockeamos:
 *  - `requireUser` → siempre devuelve user-123
 *  - `createClient` (supabase server) → fake fluent client parametrizable
 *  - `next/cache` → no-op
 *
 * Casos cubiertos:
 *  - Guarda workout_sessions (kind='session', discipline_id de natación) + un
 *    session_segments por segmento, en orden.
 *  - Mapeo de rol → segment_kind: warmup/drill/preset/kick→'warmup',
 *    main/pull→'main', cooldown→'cooldown'.
 *  - Rol desconocido → segment_kind='free' (fallback defensivo).
 *  - Nombre por defecto derivado del volumen si no se da `name`.
 *  - `rationale` se guarda como `notes` de la sesión.
 *  - stroke/mode/equipment/note del segmento se guardan en `session_segments.notes`.
 *  - Sin segmentos → error de validación legible, sin tocar la BD.
 *  - Fallo al resolver la disciplina → error legible.
 *  - Fallo al insertar `workout_sessions` → error legible.
 *  - Fallo al insertar `session_segments` → rollback (borra la sesión) + error legible.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "user-123" })),
  requireCoachPage: vi.fn(async () => ({ id: "user-123" })),
  getCurrentCoach: vi.fn(async () => ({ id: "user-123" })),
  requireUser: vi.fn(async () => ({ id: "user-123" })),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));

// Fixture global, mutado por cada test.
let supabaseFixture: SupabaseFixture = emptyFixture();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(supabaseFixture)),
}));

/* -------------------------------------------------------------------------- */
/* Import under test (after vi.mock calls)                                      */
/* -------------------------------------------------------------------------- */

import {
  saveSwimSessionToLibrary,
  type SaveSwimSessionInput,
} from "./swim-catalog-actions";

/* -------------------------------------------------------------------------- */
/* Fake Supabase                                                               */
/* -------------------------------------------------------------------------- */

interface InsertCall {
  table: string;
  values: unknown;
}

interface SupabaseFixture {
  /** id de la disciplina "natacion". null → la búsqueda no encuentra fila. */
  disciplineId: number | null;
  nextSessionId: string;
  inserts: InsertCall[];
  deletes: Array<{ table: string; col: string; val: unknown }>;
  /** Si true, el INSERT en workout_sessions falla. */
  failSessionInsert: boolean;
  /** Si true, el INSERT en session_segments falla. */
  failSegmentsInsert: boolean;
}

function emptyFixture(): SupabaseFixture {
  return {
    disciplineId: 7,
    nextSessionId: "session-uuid-1",
    inserts: [],
    deletes: [],
    failSessionInsert: false,
    failSegmentsInsert: false,
  };
}

interface QueryFilter {
  col: string;
  val: unknown;
}

function makeSupabase(fx: SupabaseFixture) {
  function builder(table: string) {
    const filters: QueryFilter[] = [];
    let pendingInsert: unknown = null;
    let isDelete = false;

    const exec = async () => {
      // INSERT path
      if (pendingInsert !== null) {
        if (table === "workout_sessions") {
          if (fx.failSessionInsert) {
            return { data: null, error: { message: "DB error on workout_sessions" } };
          }
          fx.inserts.push({ table, values: pendingInsert });
          return { data: { id: fx.nextSessionId }, error: null };
        }
        if (table === "session_segments") {
          if (fx.failSegmentsInsert) {
            return { data: null, error: { message: "DB error on session_segments" } };
          }
          fx.inserts.push({ table, values: pendingInsert });
          return { data: null, error: null };
        }
        fx.inserts.push({ table, values: pendingInsert });
        return { data: null, error: null };
      }

      // DELETE path
      if (isDelete) {
        for (const f of filters) {
          fx.deletes.push({ table, col: f.col, val: f.val });
        }
        return { data: null, error: null };
      }

      // SELECT path — disciplines lookup
      if (table === "disciplines") {
        if (fx.disciplineId == null) return { data: [], error: null };
        let rows: Record<string, unknown>[] = [
          { id: fx.disciplineId, code: "natacion" },
        ];
        for (const f of filters) {
          rows = rows.filter((r) => r[f.col] === f.val);
        }
        return { data: rows, error: null };
      }

      return { data: [], error: null };
    };

    const api = {
      select() {
        return api;
      },
      eq(col: string, val: unknown) {
        filters.push({ col, val });
        return api;
      },
      insert(values: unknown) {
        pendingInsert = values;
        return api;
      },
      delete() {
        isDelete = true;
        return api;
      },
      async single() {
        const r = await exec();
        if (Array.isArray(r.data)) {
          const row = r.data[0] ?? null;
          return {
            data: row,
            error: row ? null : { message: "no rows" },
          };
        }
        return r;
      },
      then(
        onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) {
        return Promise.resolve(exec()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return { from: (table: string) => builder(table) };
}

/* -------------------------------------------------------------------------- */
/* Fixtures de input                                                           */
/* -------------------------------------------------------------------------- */

function sessionInput(
  overrides: Partial<SaveSwimSessionInput> = {},
): SaveSwimSessionInput {
  return {
    pool_length_m: 25,
    total_volume_m: 3200,
    rationale: "Sesión de umbral con foco en técnica de respiración.",
    segments: [
      { role: "warmup", text: "400 suave" },
      { role: "drill", text: "4x50 técnica c/15\"" },
      { role: "main", text: "8x200 Z4 c/30\"", stroke: "crol" },
      { role: "cooldown", text: "200 suave" },
    ],
    ...overrides,
  };
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

beforeEach(() => {
  supabaseFixture = emptyFixture();
});

describe("saveSwimSessionToLibrary — caso feliz", () => {
  it("inserta workout_sessions con kind='session' y discipline_id de natación", async () => {
    const result = await saveSwimSessionToLibrary(sessionInput());
    expect(result.ok).toBe(true);

    const sessionInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workout_sessions",
    );
    expect(sessionInsert).toBeDefined();
    const v = sessionInsert!.values as Record<string, unknown>;
    expect(v.kind).toBe("session");
    expect(v.discipline_id).toBe(7);
    expect(v.owner_user_id).toBe("user-123");
  });

  it("devuelve el session_id de la sesión creada", async () => {
    const result = await saveSwimSessionToLibrary(sessionInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data?.session_id).toBe("session-uuid-1");
  });

  it("inserta un session_segments por cada segmento, en orden (position 1..N)", async () => {
    await saveSwimSessionToLibrary(sessionInput());
    const segInsert = supabaseFixture.inserts.find(
      (i) => i.table === "session_segments",
    );
    expect(segInsert).toBeDefined();
    const rows = segInsert!.values as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => r.position)).toEqual([1, 2, 3, 4]);
    expect(rows.every((r) => r.session_id === "session-uuid-1")).toBe(true);
    expect(rows.every((r) => r.workout_id === null)).toBe(true);
  });

  it("custom_description = texto del segmento (notación)", async () => {
    await saveSwimSessionToLibrary(sessionInput());
    const segInsert = supabaseFixture.inserts.find(
      (i) => i.table === "session_segments",
    );
    const rows = segInsert!.values as Array<Record<string, unknown>>;
    expect(rows[0]!.custom_description).toBe("400 suave");
    expect(rows[2]!.custom_description).toBe("8x200 Z4 c/30\"");
  });

  it("guarda el rationale como notes de la sesión", async () => {
    // pool_length_m=null para aislar el rationale (si no, se le añade la
    // línea informativa de la piscina — ver siguiente test).
    await saveSwimSessionToLibrary(sessionInput({ pool_length_m: null }));
    const sessionInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workout_sessions",
    );
    const v = sessionInsert!.values as Record<string, unknown>;
    expect(v.notes).toBe("Sesión de umbral con foco en técnica de respiración.");
  });

  it("añade la longitud de piscina como línea informativa en notes (no hay columna dedicada)", async () => {
    await saveSwimSessionToLibrary(sessionInput({ pool_length_m: 25 }));
    const sessionInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workout_sessions",
    );
    const v = sessionInsert!.values as Record<string, unknown>;
    expect(v.notes).toBe(
      "Sesión de umbral con foco en técnica de respiración.\n\nPiscina: 25 m",
    );
  });

  it("sin rationale ni pool_length_m → notes=null", async () => {
    await saveSwimSessionToLibrary(
      sessionInput({ rationale: null, pool_length_m: null }),
    );
    const sessionInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workout_sessions",
    );
    const v = sessionInsert!.values as Record<string, unknown>;
    expect(v.notes).toBeNull();
  });

  it("stroke/mode/equipment/note del segmento se guardan en session_segments.notes", async () => {
    await saveSwimSessionToLibrary(
      sessionInput({
        segments: [
          {
            role: "main",
            text: "8x200 Z4",
            stroke: "crol",
            mode: "patada",
            equipment: ["palas", "aletas"],
            note: "vigila la respiración",
          },
        ],
      }),
    );
    const segInsert = supabaseFixture.inserts.find(
      (i) => i.table === "session_segments",
    );
    const rows = segInsert!.values as Array<Record<string, unknown>>;
    expect(rows[0]!.notes).toBe("crol · patada · palas, aletas · vigila la respiración");
  });

  it("segmento sin metadatos extra → notes=null", async () => {
    await saveSwimSessionToLibrary(
      sessionInput({ segments: [{ role: "warmup", text: "400 suave" }] }),
    );
    const segInsert = supabaseFixture.inserts.find(
      (i) => i.table === "session_segments",
    );
    const rows = segInsert!.values as Array<Record<string, unknown>>;
    expect(rows[0]!.notes).toBeNull();
  });
});

describe("saveSwimSessionToLibrary — mapeo rol → segment_kind", () => {
  const cases: Array<[string, string]> = [
    ["warmup", "warmup"],
    ["drill", "warmup"],
    ["preset", "warmup"],
    ["kick", "warmup"],
    ["main", "main"],
    ["pull", "main"],
    ["cooldown", "cooldown"],
  ];

  for (const [role, expectedKind] of cases) {
    it(`rol '${role}' → segment_kind='${expectedKind}'`, async () => {
      await saveSwimSessionToLibrary(
        sessionInput({ segments: [{ role, text: "texto de prueba" }] }),
      );
      const segInsert = supabaseFixture.inserts.find(
        (i) => i.table === "session_segments",
      );
      const rows = segInsert!.values as Array<Record<string, unknown>>;
      expect(rows[0]!.segment_kind).toBe(expectedKind);
    });
  }

  it("rol desconocido → segment_kind='free' (fallback defensivo)", async () => {
    await saveSwimSessionToLibrary(
      sessionInput({ segments: [{ role: "misterioso", text: "texto de prueba" }] }),
    );
    const segInsert = supabaseFixture.inserts.find(
      (i) => i.table === "session_segments",
    );
    const rows = segInsert!.values as Array<Record<string, unknown>>;
    expect(rows[0]!.segment_kind).toBe("free");
  });
});

describe("saveSwimSessionToLibrary — nombre por defecto", () => {
  it("usa el nombre dado si se pasa uno", async () => {
    await saveSwimSessionToLibrary(sessionInput({ name: "Mi sesión de umbral" }));
    const sessionInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workout_sessions",
    );
    const v = sessionInsert!.values as Record<string, unknown>;
    expect(v.name).toBe("Mi sesión de umbral");
  });

  it("deriva un nombre del volumen total si no se da uno", async () => {
    await saveSwimSessionToLibrary(sessionInput({ name: undefined, total_volume_m: 3200 }));
    const sessionInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workout_sessions",
    );
    const v = sessionInsert!.values as Record<string, unknown>;
    expect(v.name).toBe("Sesión de natación · 3200 m");
  });

  it("nombre genérico si no hay volumen ni nombre", async () => {
    await saveSwimSessionToLibrary(
      sessionInput({ name: undefined, total_volume_m: null }),
    );
    const sessionInsert = supabaseFixture.inserts.find(
      (i) => i.table === "workout_sessions",
    );
    const v = sessionInsert!.values as Record<string, unknown>;
    expect(v.name).toBe("Sesión de natación");
  });
});

describe("saveSwimSessionToLibrary — validación de input", () => {
  it("rechaza sesión sin segmentos, sin tocar la BD", async () => {
    const result = await saveSwimSessionToLibrary(sessionInput({ segments: [] }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBeTruthy();
    expect(supabaseFixture.inserts).toHaveLength(0);
  });

  it("rechaza un segmento con texto vacío", async () => {
    const result = await saveSwimSessionToLibrary(
      sessionInput({ segments: [{ role: "main", text: "   " }] }),
    );
    expect(result.ok).toBe(false);
  });
});

describe("saveSwimSessionToLibrary — errores", () => {
  it("disciplina de natación no resuelve → error legible, sin insertar nada", async () => {
    supabaseFixture.disciplineId = null;
    const result = await saveSwimSessionToLibrary(sessionInput());
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBeTruthy();
    expect(supabaseFixture.inserts).toHaveLength(0);
  });

  it("fallo al insertar workout_sessions → error legible", async () => {
    supabaseFixture.failSessionInsert = true;
    const result = await saveSwimSessionToLibrary(sessionInput());
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBeTruthy();
  });

  it("fallo al insertar session_segments → rollback (borra la sesión) + error legible", async () => {
    supabaseFixture.failSegmentsInsert = true;
    const result = await saveSwimSessionToLibrary(sessionInput());
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBeTruthy();

    const deleteCall = supabaseFixture.deletes.find(
      (d) => d.table === "workout_sessions",
    );
    expect(deleteCall).toBeDefined();
    expect(deleteCall?.col).toBe("id");
    expect(deleteCall?.val).toBe("session-uuid-1");
  });
});
