/**
 * Tests para los server actions del block detail page:
 *
 *   - acceptProgressionRules (accept-as-is + edit-and-accept)
 *   - rejectProgressionRules
 *   - requestAiProgressionProposal
 *
 * Mocks:
 *   - requireUser (siempre user-123)
 *   - createClient (fake supabase fluent client)
 *   - generateAllVariations (lo stubeamos para no tocar resolveBlockFor)
 *   - global.fetch (para requestAiProgressionProposal)
 *   - next/cache (no-op)
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-123" })),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));

let fixture: Fixture = emptyFixture();
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fixture)),
}));

const generateAllVariationsMock = vi.fn();
vi.mock("@/lib/library/variation-cache", () => ({
  generateAllVariations: (...args: unknown[]) =>
    generateAllVariationsMock(...args),
}));

import {
  acceptProgressionRules,
  rejectProgressionRules,
  requestAiProgressionProposal,
  updateBlockWarmupCooldown,
} from "./actions";

/* -------------------------------------------------------------------------- */
/* Fake supabase                                                                */
/* -------------------------------------------------------------------------- */

interface BlockRow {
  id: number;
  owner_user_id: string | null;
  structure: unknown;
  progression_rules: unknown;
  progression_proposal_source: string | null;
  progression_rules_accepted_at: string | null;
}

interface Fixture {
  blocks: BlockRow[];
  updates: Array<{ id: number; values: Record<string, unknown> }>;
  variationDeletes: number[];
  /**
   * Bloques que se LEEN pero no se dejan ESCRIBIR — lo que hace RLS de verdad.
   * No es un caso inventado: en producción la única policy de UPDATE de
   * `workout_blocks` es `workout_blocks_update_own` (`owner_user_id =
   * auth.uid()`), que a un bloque canónico no le deja pasar, mientras que la de
   * SELECT es `true`. Y Postgres no da error: deja la sentencia en cero filas.
   */
  escrituraBloqueada: number[];
  /** Llamadas a la puerta de los canónicos, con sus argumentos tal cual. */
  rpcs: Array<{ fn: string; args: Record<string, unknown> }>;
  /**
   * Bloques para los que la puerta devuelve `null` — su forma de decir «esa
   * fila no es un bloque canónico» sin levantar la voz. Un `null` NO es un
   * éxito, y esto existe para poder probarlo.
   */
  puertaDevuelveNull: number[];
}

function emptyFixture(): Fixture {
  return {
    blocks: [],
    updates: [],
    variationDeletes: [],
    escrituraBloqueada: [],
    rpcs: [],
    puertaDevuelveNull: [],
  };
}

function makeSupabase(fx: Fixture) {
  function builder(table: string) {
    const filters: Array<{ col: string; val: unknown }> = [];
    let pendingUpdate: Record<string, unknown> | null = null;
    let isDelete = false;

    function findBlock(): BlockRow | null {
      const idFilter = filters.find((f) => f.col === "id");
      if (!idFilter) return null;
      return fx.blocks.find((b) => b.id === idFilter.val) ?? null;
    }

    const exec = async () => {
      if (table === "workout_blocks") {
        if (pendingUpdate) {
          const block = findBlock();
          if (!block) return { data: null, error: { message: "no rows" } };
          if (fx.escrituraBloqueada.includes(block.id)) {
            // RLS: cero filas y NINGÚN error. Es el caso que hacía mentir a la
            // action.
            return { data: [], error: null };
          }
          fx.updates.push({ id: block.id, values: pendingUpdate });
          Object.assign(block, pendingUpdate);
          // Devuelve las FILAS ESCRITAS, como hace `.update().select()` de
          // verdad. `updateBlockWarmupCooldown` las mira porque RLS no da error
          // al no dejar escribir: deja la sentencia en cero filas y responde
          // 200. Si aquí se devolviera `null`, el fake diría «no se escribió
          // nada» en todas las pruebas.
          return { data: [{ id: block.id }], error: null };
        }
        // SELECT
        const block = findBlock();
        return { data: block, error: null };
      }
      if (table === "workout_variations") {
        if (isDelete) {
          const idFilter = filters.find((f) => f.col === "block_id");
          if (idFilter) fx.variationDeletes.push(idFilter.val as number);
          return { data: null, error: null };
        }
        return { data: null, error: null };
      }
      return { data: null, error: null };
    };

    const api = {
      select(_cols?: string) {
        void _cols;
        return api;
      },
      eq(col: string, val: unknown) {
        filters.push({ col, val });
        return api;
      },
      update(values: Record<string, unknown>) {
        pendingUpdate = values;
        return api;
      },
      delete() {
        isDelete = true;
        return api;
      },
      async single() {
        return exec();
      },
      async maybeSingle() {
        return exec();
      },
      then(onFulfilled?: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) {
        return Promise.resolve(exec()).then(onFulfilled, onRejected);
      },
    };
    return api;
  }

  /**
   * LA PUERTA DE LOS CANÓNICOS — `colgar_piezas_en_bloque_canonico`
   * (migración 20260829180205). Se simula lo que de verdad hace, que es lo
   * único que esta action necesita saber de ella:
   *   · escribe SOLO los dos punteros, y solo los que se le piden;
   *   · en un bloque que no es canónico devuelve `null` sin escribir nada.
   * Quién puede llamarla lo decide la base mirando `profiles.role`, no esto.
   */
  async function rpc(fn: string, args: Record<string, unknown>) {
    fx.rpcs.push({ fn, args });
    if (fn !== "colgar_piezas_en_bloque_canonico") {
      return { data: null, error: { message: `rpc no simulada: ${fn}` } };
    }
    const id = args.p_block_id as number;
    const block = fx.blocks.find((b) => b.id === id) ?? null;
    if (!block || block.owner_user_id !== null || fx.puertaDevuelveNull.includes(id)) {
      return { data: null, error: null };
    }
    const values: Record<string, unknown> = {};
    if (args.p_tocar_calentamiento === true) {
      values.default_warmup_session_id = args.p_calentamiento_id;
    }
    if (args.p_tocar_vuelta === true) {
      values.default_cooldown_session_id = args.p_vuelta_id;
    }
    fx.updates.push({ id, values });
    Object.assign(block, values);
    return { data: id, error: null };
  }

  return { from: (table: string) => builder(table), rpc };
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                      */
/* -------------------------------------------------------------------------- */

const SAMPLE_RULES = {
  weeks: 4,
  deload_week: 4,
  deload_pct: 0.6,
  dimension: "reps" as const,
  by_level: {
    N1: { base: 2, increment: 1 },
    N5: { base: 5, increment: 1 },
    N10: { base: 8, increment: 1 },
  },
};

function ownedBlock(overrides: Partial<BlockRow> = {}): BlockRow {
  return {
    id: 100,
    owner_user_id: "user-123",
    structure: { blocks: [{ reps: 4, zone: "Z4", duration_s: 480, volume_m: null }] },
    progression_rules: null,
    progression_proposal_source: null,
    progression_rules_accepted_at: null,
    ...overrides,
  };
}

/* -------------------------------------------------------------------------- */
/* beforeEach                                                                   */
/* -------------------------------------------------------------------------- */

beforeEach(() => {
  fixture = emptyFixture();
  generateAllVariationsMock.mockReset();
  generateAllVariationsMock.mockResolvedValue({ generated: 40, blockId: 100, combinations: 40 });
});

/* -------------------------------------------------------------------------- */
/* acceptProgressionRules                                                       */
/* -------------------------------------------------------------------------- */

describe("acceptProgressionRules — accept as-is", () => {
  it("acepta las reglas pendientes (source='ai') y deja source intacto", async () => {
    fixture.blocks.push(
      ownedBlock({
        progression_rules: SAMPLE_RULES,
        progression_proposal_source: "ai",
        progression_rules_accepted_at: null,
      }),
    );

    const res = await acceptProgressionRules({ blockId: 100 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.variations_generated).toBe(40);

    const upd = fixture.updates[0];
    expect(upd.id).toBe(100);
    expect(upd.values.progression_rules_accepted_at).toBeTruthy();
    // Sin rules en el input → no se reescribe la columna rules
    expect(upd.values.progression_rules).toBeUndefined();
    // Source no se reescribe (queda 'ai')
    expect(upd.values.progression_proposal_source).toBeUndefined();

    expect(generateAllVariationsMock).toHaveBeenCalledWith(100);
  });

  it("falla si no hay reglas en la fila", async () => {
    fixture.blocks.push(ownedBlock({ progression_rules: null }));
    const res = await acceptProgressionRules({ blockId: 100 });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.toLowerCase()).toContain("propuesta");
  });
});

describe("acceptProgressionRules — edit & accept", () => {
  it("persiste reglas editadas como source='coach' y accepted_at=now()", async () => {
    fixture.blocks.push(
      ownedBlock({
        progression_rules: SAMPLE_RULES,
        progression_proposal_source: "ai",
      }),
    );

    const edited = { ...SAMPLE_RULES, deload_pct: 0.7 };
    const res = await acceptProgressionRules({ blockId: 100, rules: edited });
    expect(res.ok).toBe(true);

    const upd = fixture.updates[0];
    expect(upd.values.progression_rules).toEqual(edited);
    expect(upd.values.progression_proposal_source).toBe("coach");
    expect(upd.values.progression_rules_accepted_at).toBeTruthy();
    expect(generateAllVariationsMock).toHaveBeenCalledWith(100);
  });

  it("P0 fix: una regla con mode:\"relative\" sobrevive el parseo (antes progressionRulesSchema la descartaba en silencio)", async () => {
    fixture.blocks.push(
      ownedBlock({
        progression_rules: SAMPLE_RULES,
        progression_proposal_source: "ai",
      }),
    );

    const relativeRules = { ...SAMPLE_RULES, mode: "relative" as const };
    const res = await acceptProgressionRules({
      blockId: 100,
      rules: relativeRules,
    });
    expect(res.ok).toBe(true);

    const upd = fixture.updates[0];
    // Antes del fix, `progressionRulesSchema` no declaraba `mode`, así que
    // `acceptInputSchema.safeParse(input)` lo eliminaba en silencio (un
    // z.object sin .passthrough() descarta claves no declaradas) antes de
    // llegar al UPDATE — `resolveWithRule` (block-resolver.ts) trataba
    // entonces la regla como "absolute".
    expect(upd.values.progression_rules).toEqual(relativeRules);
    expect(
      (upd.values.progression_rules as { mode?: string }).mode,
    ).toBe("relative");
  });
});

describe("acceptProgressionRules — ownership", () => {
  it("rechaza bloques canónicos (owner_user_id null)", async () => {
    fixture.blocks.push(
      ownedBlock({ owner_user_id: null, progression_rules: SAMPLE_RULES }),
    );
    const res = await acceptProgressionRules({ blockId: 100 });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("canónicos");
    expect(generateAllVariationsMock).not.toHaveBeenCalled();
  });

  it("rechaza bloques de otro coach", async () => {
    fixture.blocks.push(
      ownedBlock({ owner_user_id: "other-user", progression_rules: SAMPLE_RULES }),
    );
    const res = await acceptProgressionRules({ blockId: 100 });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("permisos");
  });

  it("404 si el bloque no existe", async () => {
    const res = await acceptProgressionRules({ blockId: 999 });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("encontrado");
  });
});

/* -------------------------------------------------------------------------- */
/* rejectProgressionRules                                                       */
/* -------------------------------------------------------------------------- */

describe("rejectProgressionRules", () => {
  it("limpia rules/source/accepted_at y borra variaciones cacheadas", async () => {
    fixture.blocks.push(
      ownedBlock({
        progression_rules: SAMPLE_RULES,
        progression_proposal_source: "ai",
        progression_rules_accepted_at: "2026-01-01T00:00:00Z",
      }),
    );

    const res = await rejectProgressionRules({ blockId: 100 });
    expect(res.ok).toBe(true);

    const upd = fixture.updates[0];
    expect(upd.values.progression_rules).toBeNull();
    expect(upd.values.progression_proposal_source).toBeNull();
    expect(upd.values.progression_rules_accepted_at).toBeNull();

    expect(fixture.variationDeletes).toContain(100);
  });

  it("rechaza si no es del coach", async () => {
    fixture.blocks.push(ownedBlock({ owner_user_id: "other" }));
    const res = await rejectProgressionRules({ blockId: 100 });
    expect(res.ok).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* requestAiProgressionProposal                                                 */
/* -------------------------------------------------------------------------- */

describe("requestAiProgressionProposal", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  it("persiste rules con source='ai' y accepted_at=NULL en éxito", async () => {
    fixture.blocks.push(ownedBlock());
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ proposed: SAMPLE_RULES, rationale: "..." }),
    });

    const res = await requestAiProgressionProposal({ blockId: 100 });
    expect(res.ok).toBe(true);

    const upd = fixture.updates[0];
    expect(upd.values.progression_rules).toEqual(SAMPLE_RULES);
    expect(upd.values.progression_proposal_source).toBe("ai");
    expect(upd.values.progression_rules_accepted_at).toBeNull();
  });

  it("propaga error legible cuando el endpoint responde !ok", async () => {
    fixture.blocks.push(ownedBlock());
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 502,
      text: async () => "boom",
    });

    const res = await requestAiProgressionProposal({ blockId: 100 });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.toLowerCase()).toContain("ia");
  });

  it("captura errores de red", async () => {
    fixture.blocks.push(ownedBlock());
    (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("ECONN"));

    const res = await requestAiProgressionProposal({ blockId: 100 });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.toLowerCase()).toContain("red");
  });

  it("rechaza si el bloque no es del coach", async () => {
    fixture.blocks.push(ownedBlock({ owner_user_id: "other" }));
    const res = await requestAiProgressionProposal({ blockId: 100 });
    expect(res.ok).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* updateBlockWarmupCooldown                                                    */
/* -------------------------------------------------------------------------- */

const WU_UUID = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
const CD_UUID = "b2c3d4e5-f6a7-8901-bcde-f12345678901";

describe("updateBlockWarmupCooldown", () => {
  it("persiste default_warmup_session_id en el bloque", async () => {
    fixture.blocks.push(ownedBlock());

    const res = await updateBlockWarmupCooldown({
      blockId: 100,
      default_warmup_session_id: WU_UUID,
    });
    expect(res.ok).toBe(true);

    const upd = fixture.updates[0];
    expect(upd.id).toBe(100);
    expect(upd.values.default_warmup_session_id).toBe(WU_UUID);
    expect(upd.values.default_cooldown_session_id).toBeUndefined();
  });

  it("persiste default_cooldown_session_id en el bloque", async () => {
    fixture.blocks.push(ownedBlock());

    const res = await updateBlockWarmupCooldown({
      blockId: 100,
      default_cooldown_session_id: CD_UUID,
    });
    expect(res.ok).toBe(true);

    const upd = fixture.updates[0];
    expect(upd.values.default_cooldown_session_id).toBe(CD_UUID);
    expect(upd.values.default_warmup_session_id).toBeUndefined();
  });

  it("persiste ambos campos a la vez", async () => {
    fixture.blocks.push(ownedBlock());

    const res = await updateBlockWarmupCooldown({
      blockId: 100,
      default_warmup_session_id: WU_UUID,
      default_cooldown_session_id: CD_UUID,
    });
    expect(res.ok).toBe(true);

    const upd = fixture.updates[0];
    expect(upd.values.default_warmup_session_id).toBe(WU_UUID);
    expect(upd.values.default_cooldown_session_id).toBe(CD_UUID);
  });

  it("limpia (null) un campo al pasar null", async () => {
    fixture.blocks.push(ownedBlock());

    const res = await updateBlockWarmupCooldown({
      blockId: 100,
      default_warmup_session_id: null,
    });
    expect(res.ok).toBe(true);

    const upd = fixture.updates[0];
    expect(upd.values.default_warmup_session_id).toBeNull();
  });

  it("no hace nada (no update) si no se pasan campos", async () => {
    fixture.blocks.push(ownedBlock());

    const res = await updateBlockWarmupCooldown({ blockId: 100 });
    expect(res.ok).toBe(true);
    expect(fixture.updates).toHaveLength(0);
  });

  /* ── UNA ESCRITURA QUE NO ESCRIBE NO PUEDE CONTESTAR «ok» ────────────────
     RLS no da error al negar un UPDATE: deja la sentencia en cero filas y
     responde 200. Medido en producción el 2026-08-29: el reparto escribió 116
     bloques de natación, la pantalla dijo «Listo: 116» y 30 no se habían
     tocado —los 30 canónicos, con los 20 de natación·Z4 dentro—. La action los
     contaba como hechos porque solo miraba `error`. */

  it("devuelve ERROR si la escritura no toca ninguna fila (RLS)", async () => {
    fixture.blocks.push(ownedBlock());
    fixture.escrituraBloqueada.push(100);

    const res = await updateBlockWarmupCooldown({
      blockId: 100,
      default_warmup_session_id: WU_UUID,
    });

    expect(res.ok).toBe(false);
    expect(fixture.updates).toHaveLength(0);
  });

  it("un `null` de la puerta canónica NO se cuenta como guardado", async () => {
    // La puerta devuelve `null` cuando esa fila no es un bloque canónico. Es la
    // misma trampa que el cero-filas de RLS: silencio que parece un éxito.
    fixture.blocks.push({ ...ownedBlock(), owner_user_id: null });
    fixture.puertaDevuelveNull.push(100);

    const res = await updateBlockWarmupCooldown({
      blockId: 100,
      default_warmup_session_id: WU_UUID,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/catálogo compartido/i);
    expect(fixture.updates).toHaveLength(0);
  });

  /* ── «Este bloque es el entreno completo» (2026-08-29) ──────────────────
     La marca y las piezas no pueden contradecirse: la restricción
     `workout_blocks_entreno_completo_sin_piezas` lo impide en la base, y la
     action mantiene la coherencia para que esa restricción no llegue a saltar
     nunca con un error que nadie sabría leer. */

  it("marcarlo como el entreno completo SUELTA las dos piezas", async () => {
    fixture.blocks.push(ownedBlock());

    const res = await updateBlockWarmupCooldown({
      blockId: 100,
      is_whole_workout: true,
    });
    expect(res.ok).toBe(true);

    const upd = fixture.updates[0];
    expect(upd.values.is_whole_workout).toBe(true);
    expect(upd.values.default_warmup_session_id).toBeNull();
    expect(upd.values.default_cooldown_session_id).toBeNull();
  });

  it("desmarcarlo NO le pone ninguna pieza: solo deja de afirmar", async () => {
    fixture.blocks.push(ownedBlock());

    const res = await updateBlockWarmupCooldown({
      blockId: 100,
      is_whole_workout: false,
    });
    expect(res.ok).toBe(true);

    const upd = fixture.updates[0];
    expect(upd.values.is_whole_workout).toBe(false);
    expect(upd.values).not.toHaveProperty("default_warmup_session_id");
    expect(upd.values).not.toHaveProperty("default_cooldown_session_id");
  });

  it("elegir un calentamiento DESMARCA el bloque", async () => {
    // Elegir una pieza ES decir que no es el entreno completo. Obligarle a
    // apagar antes un interruptor sería pedirle que diga dos veces lo mismo.
    fixture.blocks.push(ownedBlock());

    const res = await updateBlockWarmupCooldown({
      blockId: 100,
      default_warmup_session_id: WU_UUID,
    });
    expect(res.ok).toBe(true);
    expect(fixture.updates[0]?.values.is_whole_workout).toBe(false);
  });

  it("quitar la pieza (null) NO marca nada: sigue siendo un hueco", async () => {
    // La diferencia entera del arco: dejarlo sin calentamiento no es lo mismo
    // que declarar que no lo lleva.
    fixture.blocks.push(ownedBlock());

    const res = await updateBlockWarmupCooldown({
      blockId: 100,
      default_warmup_session_id: null,
    });
    expect(res.ok).toBe(true);
    expect(fixture.updates[0]?.values).not.toHaveProperty("is_whole_workout");
  });

  it("pedir las dos cosas a la vez se rechaza sin escribir", async () => {
    fixture.blocks.push(ownedBlock());

    const res = await updateBlockWarmupCooldown({
      blockId: 100,
      is_whole_workout: true,
      default_warmup_session_id: WU_UUID,
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("entreno completo");
    expect(fixture.updates).toHaveLength(0);
  });

  /**
   * ANTES rechazaba los canónicos, y ése era el motivo de que 50 bloques de
   * natación no pudieran recibir calentamiento (medido en BD el 2026-08-17). El
   * veto de aplicación se quitó ese día; el de la BASE no se abrió hasta el
   * 2026-08-29, con `colgar_piezas_en_bloque_canonico`. Por eso estas pruebas
   * comprueban DOS cosas: que entra, y que entra POR LA PUERTA — no por la
   * política, que sigue sin dejar escribir un canónico.
   */
  it("SÍ deja colgar el calentamiento de un bloque canónico (owner_user_id null)", async () => {
    fixture.blocks.push(ownedBlock({ owner_user_id: null }));
    const res = await updateBlockWarmupCooldown({
      blockId: 100,
      default_warmup_session_id: WU_UUID,
    });
    expect(res.ok).toBe(true);
    expect(fixture.updates[0]?.values.default_warmup_session_id).toBe(WU_UUID);
    expect(fixture.rpcs[0]?.fn).toBe("colgar_piezas_en_bloque_canonico");
    expect(fixture.rpcs[0]?.args).toMatchObject({
      p_block_id: 100,
      p_tocar_calentamiento: true,
      p_calentamiento_id: WU_UUID,
      // No se pidió tocar la vuelta a la calma: la puerta no la escribe.
      p_tocar_vuelta: false,
    });
  });

  it("y la vuelta a la calma también", async () => {
    fixture.blocks.push(ownedBlock({ owner_user_id: null }));
    const res = await updateBlockWarmupCooldown({
      blockId: 100,
      default_cooldown_session_id: CD_UUID,
    });
    expect(res.ok).toBe(true);
    expect(fixture.updates[0]?.values.default_cooldown_session_id).toBe(CD_UUID);
    expect(fixture.rpcs[0]?.args).toMatchObject({
      p_tocar_calentamiento: false,
      p_tocar_vuelta: true,
      p_vuelta_id: CD_UUID,
    });
  });

  it("quitarle la pieza a un canónico (null) también entra por la puerta", async () => {
    fixture.blocks.push(ownedBlock({ owner_user_id: null }));
    const res = await updateBlockWarmupCooldown({
      blockId: 100,
      default_warmup_session_id: null,
    });
    expect(res.ok).toBe(true);
    // `null` con `p_tocar_*` en true es «quítasela»; sin el booleano sería
    // indistinguible de «no toques esto».
    expect(fixture.rpcs[0]?.args).toMatchObject({
      p_tocar_calentamiento: true,
      p_calentamiento_id: null,
    });
    expect(fixture.updates[0]?.values.default_warmup_session_id).toBeNull();
  });

  it("la puerta NO escribe `is_whole_workout` en un canónico, y se dice", async () => {
    // Decir «este bloque es el entreno completo» es cambiar lo que él ha
    // AFIRMADO del catálogo compartido: no cabe por una puerta de dos punteros.
    fixture.blocks.push(ownedBlock({ owner_user_id: null }));
    const res = await updateBlockWarmupCooldown({ blockId: 100, is_whole_workout: true });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/catálogo compartido/i);
    expect(fixture.rpcs).toHaveLength(0);
    expect(fixture.updates).toHaveLength(0);
  });

  it("en un canónico, elegir pieza NO arrastra un `is_whole_workout: false`", async () => {
    // En un bloque suyo sí se escribe (desmarcar es efecto de elegir pieza).
    // En un canónico no hay forma de escribirlo, y por eso no se finge que la
    // haya: la puerta recibe exactamente los dos punteros y nada más.
    fixture.blocks.push(ownedBlock({ owner_user_id: null }));
    const res = await updateBlockWarmupCooldown({
      blockId: 100,
      default_warmup_session_id: WU_UUID,
    });
    expect(res.ok).toBe(true);
    expect(Object.keys(fixture.rpcs[0]?.args ?? {}).sort()).toEqual([
      "p_block_id",
      "p_calentamiento_id",
      "p_tocar_calentamiento",
      "p_tocar_vuelta",
      "p_vuelta_id",
    ]);
    expect(fixture.updates[0]?.values.is_whole_workout).toBeUndefined();
  });

  it("pero el contenido del canónico sigue intocable", async () => {
    // La excepción es de la asociación, no del fichero: aceptar/rechazar reglas
    // de progresión escriben en el bloque y siguen rechazando los canónicos.
    fixture.blocks.push(ownedBlock({ owner_user_id: null }));
    const res = await rejectProgressionRules({ blockId: 100 });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("canónicos");
  });

  it("rechaza bloques de otro coach", async () => {
    fixture.blocks.push(ownedBlock({ owner_user_id: "other" }));
    const res = await updateBlockWarmupCooldown({
      blockId: 100,
      default_warmup_session_id: WU_UUID,
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("permisos");
  });

  it("rechaza si el bloque no existe", async () => {
    const res = await updateBlockWarmupCooldown({
      blockId: 999,
      default_warmup_session_id: WU_UUID,
    });
    expect(res.ok).toBe(false);
  });

  it("rechaza UUID inválido", async () => {
    fixture.blocks.push(ownedBlock());
    const res = await updateBlockWarmupCooldown({
      blockId: 100,
      default_warmup_session_id: "not-a-uuid",
    });
    expect(res.ok).toBe(false);
  });
});
