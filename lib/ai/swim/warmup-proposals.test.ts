/**
 * Tests de la propuesta de CALENTAMIENTOS (`lib/ai/swim/warmup-proposals.ts`).
 *
 * Las tres reglas que pidió el coach, cada una con su candado:
 *  1. "si el entrenador dice los metros, con esos metros, y si no SE PREGUNTA"
 *     → sin metros NO se genera nada y se devuelve la pregunta.
 *  2. "variados" → dos propuestas de la misma tanda no pueden ser la misma
 *     pieza, y dos peticiones seguidas no arrancan por el mismo brief.
 *  3. coherentes con el entreno principal → si el main es Z4+, el brief exige
 *     el puente de activación (priming) hacia esa zona.
 *
 * El generador de bloques se INYECTA: aquí no hay LLM ni BD.
 */

import { describe, it, expect, vi } from "vitest";

vi.mock("ai", async (importOriginal) => ({
  // El resto del AI SDK real: `model-config` envuelve los modelos de Claude con `wrapLanguageModel`.
  ...(await importOriginal<typeof import("ai")>()), generateObject: vi.fn() }));
vi.mock("@ai-sdk/openai", () => ({ openai: () => ({}) }));
// Mock PARCIAL: solo `modelFor` se stubea. El resto de exports (p. ej.
// `MODEL_KEY_FOR_TASK`, que consume el registro de gasto) tiene que seguir vivo.
vi.mock("@/lib/ai/model-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/model-config")>()),
  modelFor: () => ({}),
}));
vi.mock("@/lib/knowledge/search", () => ({ searchKnowledge: vi.fn(async () => []) }));

import {
  proposeSwimWarmups,
  extractMetersFromText,
  missingMetersQuestion,
  pickVariantBriefs,
  warmupCoherenceBrief,
  cooldownCoherenceBrief,
  metersToleranceM,
  WARMUP_VARIANT_BRIEFS,
} from "@/lib/ai/swim/warmup-proposals";
import type { WarmupProposalDeps } from "@/lib/ai/swim/warmup-proposals";
import type { SwimBlockParams } from "@/lib/ai/swim-generator";
import type { WorkoutStructure } from "@/lib/workouts/structure";

type GenerateBlockFn = NonNullable<WarmupProposalDeps["generateBlock"]>;

const fakeSupabase = {} as never;

/* -------------------------------------------------------------------------- */
/* Doble del generador de bloques                                              */
/* -------------------------------------------------------------------------- */

function structureOf(volumeM: number): WorkoutStructure {
  return {
    version: 1,
    pool_length_m: 25,
    steps: [{ type: "interval", distance_m: volumeM, target: { zone: "Z1" }, stroke: "crol" }],
  };
}

/**
 * Doble que respeta el `total_volume_m` pedido y devuelve una firma DISTINTA
 * por llamada (simula un generador que sí varía). Guarda los params recibidos
 * para poder afirmar sobre lo que se le pidió.
 */
function makeGenerateBlock(opts: { sameSignature?: boolean; volumeM?: number } = {}) {
  const calls: SwimBlockParams[] = [];
  let n = 0;
  const fn: GenerateBlockFn = async (_db, params) => {
    calls.push(params);
    n += 1;
    const vol = opts.volumeM ?? params.total_volume_m ?? 500;
    return {
      role: params.role,
      structure: structureOf(vol),
      segments: [{ role: params.role, text: `${vol}Z1`, stroke: "crol" }],
      rationale: `Calentamiento ${n}.`,
      total_volume_m: vol,
      signature: opts.sameSignature ? "misma-firma" : `firma-${n}`,
      warnings: [],
      examples_used: 0,
      citations: [],
    };
  };
  return { fn, calls };
}

function baseParams(overrides: Record<string, unknown> = {}) {
  return {
    mainZone: "Z4",
    mainVolumeM: 2400,
    level_n: 5,
    pool_length_m: 25 as const,
    ...overrides,
  };
}

/* -------------------------------------------------------------------------- */
/* 1) Los metros                                                               */
/* -------------------------------------------------------------------------- */

describe("extractMetersFromText — los metros solo salen si el coach los dijo", () => {
  it("los reconoce con y sin unidad", () => {
    expect(extractMetersFromText("un calentamiento de 600 metros")).toBe(600);
    expect(extractMetersFromText("que sean 800m")).toBe(800);
    expect(extractMetersFromText("de unos 700")).toBe(700);
    expect(extractMetersFromText("1.200 metros")).toBe(1200);
  });

  it("NO confunde la serie del entreno con el metraje pedido", () => {
    expect(extractMetersFromText("para el entreno de 4x100m")).toBeNull();
    expect(extractMetersFromText("proponme un calentamiento")).toBeNull();
    expect(extractMetersFromText("")).toBeNull();
    expect(extractMetersFromText(null)).toBeNull();
  });

  it("descarta metrajes absurdos", () => {
    expect(extractMetersFromText("50 m")).toBeNull(); // por debajo del mínimo
    expect(extractMetersFromText("9000 metros")).toBeNull();
  });
});

describe("proposeSwimWarmups — sin metros, PREGUNTA", () => {
  it("no genera nada y devuelve la pregunta", async () => {
    const { fn, calls } = makeGenerateBlock();
    const out = await proposeSwimWarmups(fakeSupabase, baseParams(), {
      generateBlock: fn,
    });

    expect(out.status).toBe("faltan_metros");
    expect(out.proposals).toEqual([]);
    expect(calls).toHaveLength(0); // ni una llamada al generador
    expect(out.question).toMatch(/cu[aá]ntos metros/i);
    // La pregunta lleva la referencia útil (el volumen del entreno principal).
    expect(out.question).toContain("2400");
  });

  it("la pregunta se adapta a la pieza", () => {
    expect(missingMetersQuestion("warmup")).toMatch(/el calentamiento/);
    expect(missingMetersQuestion("cooldown")).toMatch(/la vuelta a la calma/);
  });

  it("los metros también se leen del texto libre del coach", async () => {
    const { fn, calls } = makeGenerateBlock();
    const out = await proposeSwimWarmups(
      fakeSupabase,
      baseParams({ instruction: "hazme uno de unos 600" }),
      { generateBlock: fn },
    );
    expect(out.status).toBe("ok");
    expect(out.metersM).toBe(600);
    expect(calls[0].total_volume_m).toBe(600);
  });
});

describe("proposeSwimWarmups — con metros, se RESPETAN", () => {
  it("pide al generador exactamente esos metros, en las 3 propuestas", async () => {
    const { fn, calls } = makeGenerateBlock();
    const out = await proposeSwimWarmups(
      fakeSupabase,
      baseParams({ meters_m: 600 }),
      { generateBlock: fn, rng: () => 0 },
    );

    expect(out.status).toBe("ok");
    expect(out.metersM).toBe(600);
    expect(out.proposals).toHaveLength(3);
    expect(calls.every((c) => c.total_volume_m === 600)).toBe(true);
    expect(out.proposals.every((p) => p.totalVolumeM === 600)).toBe(true);
    // Y el metraje pedido viaja también en la nota del coach, por si el
    // generador se despista.
    expect(calls[0].notes).toContain("600 m");
  });

  it("si el generador se desvía del metraje, se AVISA (no se oculta)", async () => {
    const { fn } = makeGenerateBlock({ volumeM: 1200 });
    const out = await proposeSwimWarmups(
      fakeSupabase,
      baseParams({ meters_m: 600, count: 2 }),
      { generateBlock: fn, rng: () => 0 },
    );
    expect(out.proposals[0].warnings.join(" ")).toMatch(/1200 m frente a los 600 m/);
  });

  /**
   * Cazado EN VIVO (run `warmups-82487`, gpt-5.6-terra): dos briefs distintos
   * ("Estilos mezclados" y "Patada + movilidad") devolvieron la misma notación
   * al carácter. El filtro de repetidas no las vio porque `blockSignature`
   * incluye stroke/mode —que sí diferían— y `stringifyStructure` no los emite.
   * Para el entrenador eran DOS PIEZAS IGUALES presentadas como variedad.
   */
  it("dos propuestas que se LEEN igual se declaran, aunque su firma difiera", async () => {
    const { fn } = makeGenerateBlock(); // firmas distintas, misma estructura
    const out = await proposeSwimWarmups(
      fakeSupabase,
      baseParams({ meters_m: 600, count: 2 }),
      { generateBlock: fn, rng: () => 0 },
    );
    // No se descarta ninguna (la diferencia de estilo/material es contenido
    // real), pero se dice que como variedad no cuentan como dos.
    expect(out.proposals).toHaveLength(2);
    expect(out.warnings.join(" ")).toMatch(/se LEEN idénticas/);
  });

  it("la tolerancia es el redondeo a piscina, no un cheque en blanco", () => {
    expect(metersToleranceM(600, 25)).toBe(30);
    expect(metersToleranceM(300, 25)).toBe(25);
    expect(metersToleranceM(600, 50)).toBe(50);
  });
});

/* -------------------------------------------------------------------------- */
/* 2) La variedad                                                              */
/* -------------------------------------------------------------------------- */

describe("pickVariantBriefs — variedad entre llamadas", () => {
  it("devuelve briefs DISTINTOS dentro de la misma tanda", () => {
    const picked = pickVariantBriefs("warmup", 3, () => 0);
    expect(new Set(picked.map((b) => b.id)).size).toBe(3);
  });

  it("dos llamadas con semilla distinta NO arrancan por el mismo brief", () => {
    const a = pickVariantBriefs("warmup", 3, () => 0);
    const b = pickVariantBriefs("warmup", 3, () => 0.5);
    expect(a[0].id).not.toBe(b[0].id);
  });

  it("el repertorio tiene briefs de FORMA de verdad distintos", () => {
    expect(WARMUP_VARIANT_BRIEFS.length).toBeGreaterThanOrEqual(4);
    expect(new Set(WARMUP_VARIANT_BRIEFS.map((b) => b.brief)).size).toBe(
      WARMUP_VARIANT_BRIEFS.length,
    );
  });
});

describe("proposeSwimWarmups — variedad real", () => {
  it("cada propuesta pide una FORMA distinta (el brief es la palanca de variedad)", async () => {
    const { fn, calls } = makeGenerateBlock();
    await proposeSwimWarmups(fakeSupabase, baseParams({ meters_m: 600 }), {
      generateBlock: fn,
      rng: () => 0,
    });
    expect(new Set(calls.map((c) => c.notes)).size).toBe(3);
  });

  it("las tres se generan EN PARALELO (en cadena tardaba ~250 s y abortaba)", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const { fn } = makeGenerateBlock();
    const tracked: GenerateBlockFn = async (db, params, opts) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      return fn(db, params, opts);
    };

    await proposeSwimWarmups(fakeSupabase, baseParams({ meters_m: 600 }), {
      generateBlock: tracked,
      rng: () => 0,
    });
    expect(maxInFlight).toBe(3);
  });

  it("todas parten de las firmas que traiga el coach de llamadas anteriores", async () => {
    const { fn, calls } = makeGenerateBlock();
    await proposeSwimWarmups(
      fakeSupabase,
      baseParams({ meters_m: 600, count: 2, avoid_signatures: ["de-antes"] }),
      { generateBlock: fn, rng: () => 0 },
    );
    expect(calls.every((c) => c.avoid_signatures?.includes("de-antes"))).toBe(true);
  });

  it("una variante que falla no tumba a las demás", async () => {
    const { fn } = makeGenerateBlock();
    let n = 0;
    const flaky: GenerateBlockFn = async (db, params, opts) => {
      n += 1;
      if (n === 2) throw new Error("This operation was aborted.");
      return fn(db, params, opts);
    };
    const out = await proposeSwimWarmups(
      fakeSupabase,
      baseParams({ meters_m: 600 }),
      { generateBlock: flaky, rng: () => 0 },
    );
    expect(out.proposals).toHaveLength(2);
    expect(out.warnings.join(" ")).toMatch(/No se pudo generar la variante/);
  });

  it("si dos salen idénticas, se descarta la repetida y se avisa", async () => {
    const { fn } = makeGenerateBlock({ sameSignature: true });
    const out = await proposeSwimWarmups(
      fakeSupabase,
      baseParams({ meters_m: 600 }),
      { generateBlock: fn, rng: () => 0 },
    );
    expect(out.proposals).toHaveLength(1);
    expect(out.warnings.join(" ")).toMatch(/repetida/i);
  });
});

/* -------------------------------------------------------------------------- */
/* 3) La coherencia con el entreno principal                                   */
/* -------------------------------------------------------------------------- */

describe("warmupCoherenceBrief — el calentamiento prepara ESE entreno", () => {
  it("main de umbral (Z4) → exige el puente de activación (priming)", () => {
    const brief = warmupCoherenceBrief("Z4", 5, 2400);
    expect(brief).toMatch(/PRIMING OBLIGATORIO/);
    expect(brief).toContain("Z4");
    expect(brief).toMatch(/preset/);
    // Y acota el puente: es breve, no medio calentamiento en zona dura.
    expect(brief).toMatch(/15%/);
  });

  it("main suave → sin puente, todo Z1-Z2", () => {
    const brief = warmupCoherenceBrief("Z2", 5);
    expect(brief).not.toMatch(/PRIMING OBLIGATORIO/);
    expect(brief).toMatch(/Z1-Z2/);
  });

  it("la vuelta a la calma escala con la intensidad del main", () => {
    expect(cooldownCoherenceBrief("Z5")).toMatch(/aclarar lactato/);
    expect(cooldownCoherenceBrief("Z2")).toMatch(/Z1 suave/);
  });

  it("el brief de coherencia llega al generador en las notas", async () => {
    const { fn, calls } = makeGenerateBlock();
    await proposeSwimWarmups(fakeSupabase, baseParams({ meters_m: 600, count: 2 }), {
      generateBlock: fn,
      rng: () => 0,
    });
    expect(calls[0].notes).toMatch(/PRIMING OBLIGATORIO/);
    expect(calls[0].role).toBe("warmup");
    // La zona del MAIN se pasa para anclar el RAG a la doctrina de ese esfuerzo.
    expect(calls[0].zone_code).toBe("Z4");
  });
});
