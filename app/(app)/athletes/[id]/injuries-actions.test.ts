/**
 * Tests de las server actions de la FICHA DEPORTIVA (F0).
 *
 * Patrón "fluent fake" de los hermanos (`lib/athletes/field-actions.test.ts`,
 * `app/(app)/chat/proposals-actions.test.ts`): se mockean `next/cache`,
 * `@/lib/auth` y `@/lib/supabase/server`, y el fake de Supabase devuelve lo
 * que le digamos por tabla.
 *
 * Lo que se fija aquí:
 *  - Los ALIAS del coach se compilan a primitivas ANTES del insert: en BD
 *    nunca baja un alias.
 *  - Las reglas del ciclo de vida se explican en español, no con un 23514.
 *  - Ownership: un coach ajeno no toca nada.
 *  - Fail-soft: con la migración sin aplicar, el error es entendible.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const { revalidateSpy, currentUserId } = vi.hoisted(() => ({
  revalidateSpy: vi.fn(),
  currentUserId: { value: "coach-1" },
}));

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidateSpy(...args),
}));

vi.mock("@/lib/auth", () => ({
  requireUser: async () => ({ id: currentUserId.value }),
  getCurrentUser: async () => ({ id: currentUserId.value }),
}));

/* -------------------------------------------------------------------------- */
/* Fake de Supabase                                                            */
/* -------------------------------------------------------------------------- */

type Row = Record<string, unknown>;

interface FakeState {
  athletes: Row[];
  athlete_injuries: Row[];
  athlete_discipline_levels: Row[];
  /** Tablas que responden "no existe" (migración sin aplicar). */
  missing: Set<string>;
  /** Últimas operaciones de escritura, para asertar el payload. */
  writes: Array<{ table: string; op: "insert" | "update" | "delete"; payload: unknown }>;
}

const state: FakeState = {
  athletes: [],
  athlete_injuries: [],
  athlete_discipline_levels: [],
  missing: new Set(),
  writes: [],
};

function makeChain(table: string) {
  const filters: Array<(r: Row) => boolean> = [];
  let op: "select" | "insert" | "update" | "delete" = "select";
  let payload: unknown = null;

  const rows = (): Row[] => (state as unknown as Record<string, Row[]>)[table] ?? [];

  const run = () => {
    if (state.missing.has(table)) {
      return { data: null, error: { code: "42P01", message: `relation "${table}" does not exist` } };
    }
    const matched = rows().filter((r) => filters.every((f) => f(r)));
    if (op !== "select") {
      state.writes.push({ table, op, payload });
      if (op === "update") {
        for (const r of matched) Object.assign(r, payload as Row);
      }
      return { data: matched, error: null };
    }
    return { data: matched, error: null };
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const chain: any = {
    select: () => chain,
    eq: (col: string, val: unknown) => {
      filters.push((r) => r[col] === val);
      return chain;
    },
    insert: (p: unknown) => {
      op = "insert";
      payload = p;
      return chain;
    },
    update: (p: unknown) => {
      op = "update";
      payload = p;
      return chain;
    },
    delete: () => {
      op = "delete";
      return chain;
    },
    maybeSingle: async () => {
      const r = run();
      return { data: (r.data as Row[] | null)?.[0] ?? null, error: r.error };
    },
    then: (onOk: (v: unknown) => unknown, onErr?: (e: unknown) => unknown) =>
      Promise.resolve(run()).then(onOk, onErr),
  };
  return chain;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => makeChain(table),
    rpc: async () => ({ data: null, error: { code: "22023", message: "campo no editable" } }),
  }),
}));

// El camino auditado de `upsertAthleteField` se ejercita en su propio test;
// aquí se mockea para poder comprobar el FALLBACK de material sin depender de
// la RPC remota.
const upsertFieldMock = vi.fn();
vi.mock("@/lib/athletes/field-actions", () => ({
  upsertAthleteField: (...args: unknown[]) => upsertFieldMock(...args),
}));

// ---------------------------------------------------------------------------
// Import después de los mocks
// ---------------------------------------------------------------------------

import {
  createAthleteInjury,
  deleteAthleteInjury,
  resolveAthleteInjury,
  saveAthleteEquipmentProfile,
  saveAthleteYearsExperience,
  updateAthleteInjury,
} from "./injuries-actions";

const ATH = "11111111-1111-4111-8111-111111111111";
const INJ = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  revalidateSpy.mockReset();
  upsertFieldMock.mockReset();
  currentUserId.value = "coach-1";
  state.athletes = [{ id: ATH, coach_id: "coach-1", equipment_profile: null }];
  state.athlete_injuries = [{ id: INJ, athlete_id: ATH, status: "activa" }];
  state.athlete_discipline_levels = [
    { athlete_id: ATH, discipline_id: 3, level_id: 5, years_experience: null },
  ];
  state.missing = new Set();
  state.writes = [];
});

function lastWrite(table: string) {
  return [...state.writes].reverse().find((w) => w.table === table);
}

const baseInjury = {
  athleteId: ATH,
  body_zone: "rodilla" as const,
  status: "activa" as const,
  restrictions: [] as string[],
};

/* -------------------------------------------------------------------------- */
/* Lesiones                                                                    */
/* -------------------------------------------------------------------------- */

describe("createAthleteInjury", () => {
  it("compila los ALIAS del coach a primitivas antes del insert", async () => {
    const r = await createAthleteInjury({
      ...baseInjury,
      restrictions: ["sin_series_carrera", "sin_impacto"],
    });
    expect(r.ok).toBe(true);
    const w = lastWrite("athlete_injuries");
    expect(w?.op).toBe("insert");
    expect((w?.payload as Row).restrictions).toEqual(["sin:carrera", "tope_zona:carrera:Z2"]);
  });

  it("marca source=coach (en F0 el atleta no escribe la ficha)", async () => {
    await createAthleteInjury(baseInjury);
    expect((lastWrite("athlete_injuries")?.payload as Row).source).toBe("coach");
  });

  it("rechaza una restricción inventada con motivo en español", async () => {
    const r = await createAthleteInjury({ ...baseInjury, restrictions: ["sin:parapente"] });
    expect(r).toEqual({ ok: false, error: '"sin:parapente" no es una restricción reconocida.' });
    expect(lastWrite("athlete_injuries")).toBeUndefined();
  });

  it("rechaza una zona corporal fuera del vocabulario", async () => {
    const r = await createAthleteInjury({
      ...baseInjury,
      // @ts-expect-error probando el guard de zod a propósito
      body_zone: "codo_izquierdo",
    });
    expect(r.ok).toBe(false);
  });

  it("histórica SIN fecha de alta → error explicado, no un 23514", async () => {
    const r = await createAthleteInjury({ ...baseInjury, status: "historica" });
    expect(r).toEqual({
      ok: false,
      error: "Una lesión histórica necesita fecha de resolución (¿cuándo le diste el alta?).",
    });
  });

  it("activa CON fecha de alta → también se explica", async () => {
    const r = await createAthleteInjury({
      ...baseInjury,
      status: "activa",
      resolved_on: "2026-03-01",
    });
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toContain("Solo las lesiones históricas");
  });

  it("fecha de inicio posterior al alta → error", async () => {
    const r = await createAthleteInjury({
      ...baseInjury,
      status: "historica",
      started_on: "2026-05-01",
      resolved_on: "2026-01-01",
    });
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toContain("no puede ser posterior");
  });

  it("un coach ajeno no puede escribir en la ficha", async () => {
    currentUserId.value = "coach-2";
    const r = await createAthleteInjury(baseInjury);
    expect(r).toEqual({ ok: false, error: "No tienes permiso para editar este atleta." });
    expect(lastWrite("athlete_injuries")).toBeUndefined();
  });

  it("FAIL-SOFT: sin la migración aplicada, el error es entendible", async () => {
    state.missing = new Set(["athlete_injuries"]);
    const r = await createAthleteInjury(baseInjury);
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toContain("todavía no está disponible");
  });

  it("revalida la ficha del atleta", async () => {
    await createAthleteInjury(baseInjury);
    expect(revalidateSpy).toHaveBeenCalledWith(`/athletes/${ATH}`, "page");
  });
});

describe("updateAthleteInjury", () => {
  it("normaliza las restricciones y limpia los textos vacíos", async () => {
    const r = await updateAthleteInjury(INJ, {
      ...baseInjury,
      title: "   ",
      restrictions: ["tope_bloque:carrera:8", "tope_bloque:carrera:8"],
    });
    expect(r.ok).toBe(true);
    const payload = lastWrite("athlete_injuries")?.payload as Row;
    expect(payload.title).toBeNull();
    expect(payload.restrictions).toEqual(["tope_bloque:carrera:8"]);
  });

  it("sin id no hace nada", async () => {
    const r = await updateAthleteInjury("", baseInjury);
    expect(r).toEqual({ ok: false, error: "Falta el id de la lesión." });
  });
});

describe("resolveAthleteInjury", () => {
  it("cierra la lesión con su fecha de alta", async () => {
    const r = await resolveAthleteInjury(INJ, ATH, "2026-08-03");
    expect(r.ok).toBe(true);
    expect(lastWrite("athlete_injuries")?.payload).toEqual({
      status: "historica",
      resolved_on: "2026-08-03",
    });
  });

  it("rechaza una fecha con formato raro", async () => {
    const r = await resolveAthleteInjury(INJ, ATH, "03/08/2026");
    expect(r.ok).toBe(false);
  });
});

describe("deleteAthleteInjury", () => {
  it("borra acotando por atleta (cinturón además de la RLS)", async () => {
    const r = await deleteAthleteInjury(INJ, ATH);
    expect(r.ok).toBe(true);
    expect(lastWrite("athlete_injuries")?.op).toBe("delete");
  });

  it("un coach ajeno no borra", async () => {
    currentUserId.value = "coach-2";
    const r = await deleteAthleteInjury(INJ, ATH);
    expect(r.ok).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Material                                                                    */
/* -------------------------------------------------------------------------- */

describe("saveAthleteEquipmentProfile", () => {
  it("camino preferente: pasa por el campo auditado", async () => {
    upsertFieldMock.mockResolvedValue({ ok: true, updated_by_role: "coach" });
    const r = await saveAthleteEquipmentProfile(ATH, { rodillo: true, pool_days: [2, 4] });
    expect(r.ok).toBe(true);
    expect(upsertFieldMock).toHaveBeenCalledWith({
      athleteId: ATH,
      field: "equipment_profile",
      value: { rodillo: true, pool_days: [2, 4] },
    });
    // No hizo falta el UPDATE directo.
    expect(lastWrite("athletes")).toBeUndefined();
  });

  it("un perfil sin nada declarado se guarda como null, no como {}", async () => {
    upsertFieldMock.mockResolvedValue({ ok: true, updated_by_role: "coach" });
    await saveAthleteEquipmentProfile(ATH, { pool_days: [] });
    expect(upsertFieldMock).toHaveBeenCalledWith(
      expect.objectContaining({ value: null }),
    );
  });

  it("FALLBACK: si la RPC de auditoría no conoce el campo, se escribe directo", async () => {
    upsertFieldMock.mockResolvedValue({ ok: false, error: "Campo no editable o valor inválido." });
    const r = await saveAthleteEquipmentProfile(ATH, { pool_length_m: 25 });
    expect(r.ok).toBe(true);
    expect(lastWrite("athletes")).toMatchObject({
      op: "update",
      payload: { equipment_profile: { pool_length_m: 25 } },
    });
  });

  it("rechaza un largo de piscina fuera de {25,33,50}", async () => {
    const r = await saveAthleteEquipmentProfile(ATH, {
      // @ts-expect-error probando el guard de zod a propósito
      pool_length_m: 30,
    });
    expect(r.ok).toBe(false);
  });

  it("rechaza días fuera de 1-7", async () => {
    const r = await saveAthleteEquipmentProfile(ATH, { pool_days: [0, 9] });
    expect(r.ok).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Experiencia por disciplina                                                  */
/* -------------------------------------------------------------------------- */

describe("saveAthleteYearsExperience", () => {
  it("guarda los años sobre la fila de nivel existente", async () => {
    const r = await saveAthleteYearsExperience(ATH, 3, 12);
    expect(r.ok).toBe(true);
    expect(lastWrite("athlete_discipline_levels")?.payload).toEqual({ years_experience: 12 });
  });

  it("null limpia el dato", async () => {
    const r = await saveAthleteYearsExperience(ATH, 3, null);
    expect(r.ok).toBe(true);
    expect(lastWrite("athlete_discipline_levels")?.payload).toEqual({ years_experience: null });
  });

  it("sin nivel declarado en esa disciplina, lo dice en vez de inventar una fila", async () => {
    const r = await saveAthleteYearsExperience(ATH, 1, 5);
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toContain("Declara antes el nivel");
  });

  it("rechaza años fuera de 0-80", async () => {
    expect((await saveAthleteYearsExperience(ATH, 3, 200)).ok).toBe(false);
    expect((await saveAthleteYearsExperience(ATH, 3, -1)).ok).toBe(false);
  });
});
