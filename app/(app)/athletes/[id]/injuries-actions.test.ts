/**
 * Tests de las server actions de la FICHA DEPORTIVA (F0).
 *
 * Patrón "fluent fake" de los hermanos (`lib/athletes/field-actions.test.ts`,
 * `app/(app)/periodization/proposals-actions.test.ts`): se mockean `next/cache`,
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
  requireCoach: async () => ({ id: currentUserId.value }),
  requireCoachPage: async () => ({ id: currentUserId.value }),
  getCurrentCoach: async () => ({ id: currentUserId.value }),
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

// Las escrituras de una lesión con sus etapas viven en lib/ (probadas contra
// Postgres en lib/athletes/lesiones/lesiones-escritura.test.ts): aquí solo se
// comprueba que la acción valida y DELEGA.
const { crearLesionMock, actualizarLesionMock, darElAltaMock, pasarMock } = vi.hoisted(() => ({
  crearLesionMock: vi.fn(),
  actualizarLesionMock: vi.fn(),
  darElAltaMock: vi.fn(),
  pasarMock: vi.fn(),
}));
vi.mock("@/lib/athletes/lesiones/lesiones-escritura", () => ({
  crearLesion: (...a: unknown[]) => crearLesionMock(...a),
  actualizarLesion: (...a: unknown[]) => actualizarLesionMock(...a),
  darElAltaGuardada: (...a: unknown[]) => darElAltaMock(...a),
  pasarDeEtapaGuardada: (...a: unknown[]) => pasarMock(...a),
  decidirCarrera: async () => ({ ok: true, data: null }),
}));

// ---------------------------------------------------------------------------
// Import después de los mocks
// ---------------------------------------------------------------------------

import {
  createAthleteInjury,
  deleteAthleteInjury,
  pasarDeEtapaAction,
  resolveAthleteInjury,
  saveAthleteEquipmentProfile,
  updateAthleteInjury,
} from "./injuries-actions";

const ATH = "11111111-1111-4111-8111-111111111111";
const INJ = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  revalidateSpy.mockReset();
  for (const m of [crearLesionMock, actualizarLesionMock, darElAltaMock, pasarMock]) {
    m.mockReset();
    m.mockResolvedValue({ ok: true, data: { id: "nueva" } });
  }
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
};

const etapa = (over: Record<string, unknown> = {}) => ({
  etapa: "aguda" as const,
  inicio_previsto: "2026-10-20",
  fin_previsto: "2026-11-09",
  restrictions: [] as string[],
  ...over,
});

/* -------------------------------------------------------------------------- */
/* Lesiones: la acción es FINA (valida y delega en lesiones-escritura.ts)      */
/* -------------------------------------------------------------------------- */

describe("createAthleteInjury", () => {
  it("delega con sus etapas, su plan de gestión y la etapa actual", async () => {
    const r = await createAthleteInjury({
      ...baseInjury,
      tejido: "hueso",
      objetivo_gestion: "mantener_forma",
      etapas: [etapa({ restrictions: ["sin_impacto"] }), etapa({ etapa: "vuelta", inicio_previsto: "2026-11-10", fin_previsto: null })],
      actual: 1,
    });
    expect(r.ok).toBe(true);
    const v = crearLesionMock.mock.calls[0]![1];
    expect(v).toMatchObject({ athleteId: ATH, tejido: "hueso", objetivo_gestion: "mantener_forma", actual: 1 });
    expect(v.etapas).toHaveLength(2);
    // Los alias viajan tal cual: los compila `etapasParaGuardar` (lib), probado contra Postgres.
    expect(v.etapas[0].restrictions).toEqual(["sin_impacto"]);
  });

  it("sin etapas (el alta por cuestionario): UNA etapa desde su estado", async () => {
    await createAthleteInjury({ ...baseInjury, status: "historica", started_on: "2026-01-01", resolved_on: "2026-03-01" });
    const v = crearLesionMock.mock.calls[0]![1];
    expect(v.etapas).toHaveLength(1);
    expect(v.etapas[0]).toMatchObject({ etapa: "alta", inicio_previsto: "2026-01-01", fin_real: "2026-03-01" });
  });

  it("rechaza una zona corporal fuera del vocabulario", async () => {
    const r = await createAthleteInjury({
      ...baseInjury,
      // @ts-expect-error probando el guard de zod a propósito
      body_zone: "codo_izquierdo",
    });
    expect(r.ok).toBe(false);
    expect(crearLesionMock).not.toHaveBeenCalled();
  });

  it("histórica SIN fecha de alta → error explicado, no un 23514", async () => {
    const r = await createAthleteInjury({ ...baseInjury, status: "historica" });
    expect(r).toEqual({
      ok: false,
      error: "Una lesión histórica necesita fecha de resolución (¿cuándo le diste el alta?).",
    });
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
    expect(crearLesionMock).not.toHaveBeenCalled();
  });

  it("revalida la ficha del atleta", async () => {
    await createAthleteInjury(baseInjury);
    expect(revalidateSpy).toHaveBeenCalledWith(`/athletes/${ATH}`, "page");
  });

  it("el error de lib llega tal cual", async () => {
    crearLesionMock.mockResolvedValueOnce({ ok: false, error: '"sin:parapente" no es una restricción reconocida.' });
    const r = await createAthleteInjury({ ...baseInjury, etapas: [etapa({ restrictions: ["sin:parapente"] })] });
    expect(r).toEqual({ ok: false, error: '"sin:parapente" no es una restricción reconocida.' });
    expect(revalidateSpy).not.toHaveBeenCalled();
  });
});

describe("updateAthleteInjury", () => {
  it("limpia los textos vacíos y delega", async () => {
    const r = await updateAthleteInjury(INJ, { ...baseInjury, title: "   ", etapas: [etapa()] });
    expect(r.ok).toBe(true);
    expect(actualizarLesionMock.mock.calls[0]![1]).toBe(INJ);
    expect(actualizarLesionMock.mock.calls[0]![2].title).toBeNull();
  });

  it("sin id no hace nada", async () => {
    const r = await updateAthleteInjury("", baseInjury);
    expect(r).toEqual({ ok: false, error: "Falta el id de la lesión." });
  });
});

describe("resolveAthleteInjury («Dar el alta») y pasarDeEtapaAction", () => {
  it("da el alta en esa fecha", async () => {
    const r = await resolveAthleteInjury(INJ, ATH, "2026-08-03");
    expect(r.ok).toBe(true);
    expect(darElAltaMock.mock.calls[0]!.slice(1, 4)).toEqual([INJ, ATH, "2026-08-03"]);
  });

  it("rechaza una fecha con formato raro", async () => {
    const r = await resolveAthleteInjury(INJ, ATH, "03/08/2026");
    expect(r.ok).toBe(false);
  });

  it("pasar de etapa solo acepta sus tres gestos", async () => {
    expect((await pasarDeEtapaAction(INJ, ATH, "pasa")).ok).toBe(true);
    expect(pasarMock.mock.calls[0]![3]).toBe("pasa");
    // @ts-expect-error un gesto que no existe
    expect((await pasarDeEtapaAction(INJ, ATH, "saltar")).ok).toBe(false);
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

  it("FAIL-SOFT: sin la migración aplicada, el error es entendible", async () => {
    state.missing = new Set(["athlete_injuries"]);
    const r = await deleteAthleteInjury(INJ, ATH);
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toContain("todavía no está disponible");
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
    const r = await saveAthleteEquipmentProfile(ATH, { rodillo: true });
    expect(r.ok).toBe(true);
    expect(lastWrite("athletes")).toMatchObject({
      op: "update",
      payload: { equipment_profile: { rodillo: true } },
    });
  });

  it("el largo de piscina ya no se guarda en el JSON (vive en athletes.pool_length_m)", async () => {
    upsertFieldMock.mockResolvedValue({ ok: false, error: "x" });
    const r = await saveAthleteEquipmentProfile(ATH, {
      rodillo: true,
      // @ts-expect-error la clave ya no existe en el payload; zod la descarta
      pool_length_m: 50,
    });
    expect(r.ok).toBe(true);
    expect(lastWrite("athletes")).toMatchObject({
      payload: { equipment_profile: { rodillo: true } },
    });
    const escrito = (lastWrite("athletes") as { payload: { equipment_profile: Record<string, unknown> } }).payload
      .equipment_profile;
    expect(escrito).not.toHaveProperty("pool_length_m");
  });

  it("rechaza días fuera de 1-7", async () => {
    const r = await saveAthleteEquipmentProfile(ATH, { pool_days: [0, 9] });
    expect(r.ok).toBe(false);
  });
});

