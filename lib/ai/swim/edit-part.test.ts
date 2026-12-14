/**
 * Tests de la EDICIÓN POR PARTES end-to-end (`lib/ai/swim/edit-part.ts`).
 *
 * Todos los especialistas se INYECTAN (proponedor de calentamientos, generador
 * de técnica, generador de bloques, transformador): aquí no hay LLM ni BD. Lo
 * que se prueba es el EMPALME, que es lo único nuevo:
 *
 *  1. La parte pedida cambia y NINGUNA otra se mueve — verificado, no prometido.
 *  2. Cada rol va a su especialista (el main se CONSTRUYE, no se improvisa).
 *  3. Las tres decisiones del coach: avisar-no-cascada, avisar-no-reescalar,
 *     y metros heredados de la parte que había.
 *  4. Cuando algo sale mal, la sesión se queda como estaba.
 */

import { describe, it, expect, vi } from "vitest";

vi.mock("ai", async (importOriginal) => ({
  // El resto del AI SDK real: `model-config` envuelve los modelos de Claude con `wrapLanguageModel`.
  ...(await importOriginal<typeof import("ai")>()), generateObject: vi.fn() }));
vi.mock("@ai-sdk/openai", () => ({ openai: () => ({}) }));
vi.mock("@/lib/ai/model-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/model-config")>()),
  modelFor: () => ({}),
}));
vi.mock("@/lib/knowledge/search", () => ({ searchKnowledge: vi.fn(async () => []) }));

import { editSwimPart, type EditPartDeps } from "@/lib/ai/swim/edit-part";
import type { SwimSegmentMeta } from "@/lib/ai/swim-generator";

const fakeSupabase = {} as never;

const SESSION: SwimSegmentMeta[] = [
  { role: "warmup", text: "400Z1", stroke: "crol", mode: "nado", note: "soltar" },
  { role: "drill", text: '4x50Z1 r=20"', mode: "tecnica", note: "catch-up — foco en el empuje" },
  { role: "main", text: "8x100Z3 c/1'40", stroke: "crol", mode: "nado" },
  { role: "cooldown", text: "200Z1", stroke: "espalda", mode: "nado" },
];

/* -------------------------------------------------------------------------- */
/* Dobles de los especialistas                                                 */
/* -------------------------------------------------------------------------- */

/** Proponedor de calentamientos: devuelve 3 variantes con los metros pedidos. */
function fakeWarmups(): NonNullable<EditPartDeps["proposeWarmups"]> {
  return (async (_db, params) => {
    const m = params.meters_m ?? 0;
    const mk = (id: string, label: string, text: string) => ({
      id,
      variant: id,
      variantLabel: label,
      name: `Calentamiento ${m} m · ${label}`,
      segments: [{ role: "warmup" as const, text, stroke: "crol" as const, mode: "nado", note: label }],
      structure: { version: 1 as const, pool_length_m: 25, steps: [] },
      text,
      totalVolumeM: m,
      rationale: `Calentamiento de ${m} m coherente con un main en ${params.mainZone}.`,
      signature: id,
      warnings: [],
      citations: [],
      comprobaciones: [],
    });
    return {
      status: "ok" as const,
      kind: params.kind ?? ("warmup" as const),
      metersM: m,
      poolLengthM: 25,
      mainZone: params.mainZone,
      mainVolumeM: params.mainVolumeM ?? 0,
      proposals: [
        mk("a", "Técnica + progresivos", `${m}Z1`),
        mk("b", "Aeróbico + activación", `${m}Z2`),
      ],
      warnings: [],
    };
  }) as NonNullable<EditPartDeps["proposeWarmups"]>;
}

/** Generador de técnica: devuelve un bloque con los metros pedidos. */
function fakeTechnique(spy?: (carencia: string) => void): NonNullable<EditPartDeps["generateTechnique"]> {
  return (async (_db, params) => {
    spy?.(params.carencia_text);
    const m = params.meters_m ?? 0;
    return {
      status: "ok" as const,
      carencia_text: params.carencia_text,
      carencia_code: "agarre_codo_caido" as const,
      carencia_label: "Agarre / codo caído",
      carencias_detected: ["agarre_codo_caido" as const],
      metersM: m,
      poolLengthM: 25,
      drills: [],
      structure: { version: 1 as const, pool_length_m: 25, steps: [] },
      segments: [
        {
          role: "drill" as const,
          text: `${m / 50}x50Z1 r=20"`,
          mode: "tecnica",
          note: "sculling frontal — foco en el apoyo del antebrazo",
        },
      ],
      text: "",
      total_volume_m: m,
      rationale: "Bloque de técnica para el agarre.",
      signature: "tech",
      achieved: true,
      unmet: [],
      invariants: [],
      attempts: 1,
      warnings: [],
      citations: [],
    };
  }) as NonNullable<EditPartDeps["generateTechnique"]>;
}

/** Transformador: aplica el material pedido sin tocar la notación. */
function fakeTransform(): NonNullable<EditPartDeps["transform"]> {
  return (async (_db, params) => {
    const base = params.baseSegments[0];
    return {
      structure: params.baseStructure,
      segments: [{ ...base, equipment: ["palas", "pull_buoy"], mode: "brazada" }],
      rationale: "Mismo entreno con palas y pull-buoy.",
      total_volume_m: 800,
      main_zone_volume_m: 800,
      main_signature: "x",
      warnings: [],
      citations: [],
      instruction: params.instruction,
      achieved: true,
      unmet: [],
      invariants: [],
      intent: {} as never,
      attempts: 1,
      base_total_volume_m: 800,
      base_main_zone: params.baseMainZone,
      base_architecture: "8x100",
    };
  }) as NonNullable<EditPartDeps["transform"]>;
}

const DEPS: EditPartDeps = {
  proposeWarmups: fakeWarmups(),
  generateTechnique: fakeTechnique(),
  transform: fakeTransform(),
};

/* -------------------------------------------------------------------------- */
/* 1. I1 — deja lo demás                                                       */
/* -------------------------------------------------------------------------- */

describe("I1 · el resto sale verbatim", () => {
  it("regenerar el calentamiento no toca ninguna otra parte", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      { baseSegments: SESSION, part: { role: "warmup" }, action: "regenerate", level_n: 5 },
      DEPS,
    );

    expect(res.status).toBe("ok");
    expect(res.achieved).toBe(true);
    expect(res.invariants.find((i) => i.id === "I1_verbatim")!.ok).toBe(true);
    // Las otras tres partes salen con su texto original, byte a byte.
    expect(res.untouched.map((p) => p.text)).toEqual([
      '4x50Z1 r=20"',
      "8x100Z3 c/1'40",
      "200Z1",
    ]);
  });

  it("regenerar el main deja el calentamiento que el coach ya había aprobado", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      { baseSegments: SESSION, part: { role: "main" }, action: "regenerate", level_n: 5 },
      DEPS,
    );

    expect(res.segments[0].text).toBe("400Z1");
    expect(res.segments[0].note).toBe("soltar");
    expect(res.segments[1].text).toBe('4x50Z1 r=20"');
    expect(res.segments[3].text).toBe("200Z1");
    // Y el main SÍ ha cambiado (si no, no habría servido de nada).
    expect(res.part_after!.text).not.toBe("8x100Z3 c/1'40");
  });

  it("el orden de las partes se conserva", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      { baseSegments: SESSION, part: { role: "drill" }, action: "regenerate", level_n: 5 },
      DEPS,
    );
    expect(res.segments.map((s) => s.role)).toEqual(["warmup", "drill", "main", "cooldown"]);
  });

  it("devuelve el antes y el después de la parte tocada (el diff de la card)", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      { baseSegments: SESSION, part: { role: "warmup" }, action: "regenerate", level_n: 5 },
      DEPS,
    );
    expect(res.part_before!.text).toBe("400Z1");
    expect(res.part_before!.volumeM).toBe(400);
    expect(res.part_after!.volumeM).toBe(400);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Cada rol a su especialista                                               */
/* -------------------------------------------------------------------------- */

describe("cada rol va a su especialista", () => {
  it("el MAIN se construye determinista (sin llamar a ningún LLM)", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      // Sin generateBlock inyectado: si el main llamara al generador de bloques
      // (que está mockeado a nivel de módulo 'ai'), esto reventaría.
      { baseSegments: SESSION, part: { role: "main" }, action: "regenerate", level_n: 6 },
      { proposeWarmups: fakeWarmups() },
    );
    expect(res.status).toBe("ok");
    expect(res.rationale).toMatch(/patrón/);
    expect(res.part_after!.zone).toBe("Z3"); // conserva la zona que había
  });

  it("keep_zone=false + new_zone CAMBIA la zona del main (y dispara stale parts)", async () => {
    // El main iba en Z3. keep_zone=false + new_zone=Z4 lo reconstruye en Z4:
    // ahora el calentamiento plano y el cooldown de 200 m quedan descolgados.
    const res = await editSwimPart(
      fakeSupabase,
      {
        baseSegments: SESSION,
        part: { role: "main" },
        action: "regenerate",
        keep_zone: false,
        new_zone: "Z4",
        level_n: 6,
      },
      { proposeWarmups: fakeWarmups() },
    );
    expect(res.status).toBe("ok");
    expect(res.part_before!.zone).toBe("Z3");
    expect(res.part_after!.zone).toBe("Z4");
    // El cambio de zona del main arrastra: se AVISA de las partes descolgadas,
    // pero NO se tocan (misma decisión del coach que en la transformación).
    expect(res.stale_parts.length).toBeGreaterThan(0);
    expect(res.warnings.join(" ")).toMatch(/PARTE AFECTADA/);
    expect(res.segments[0].text).toBe("400Z1");
    expect(res.segments[3].text).toBe("200Z1");
    expect(res.rationale).toMatch(/Z3 a Z4/);
  });

  it("keep_zone=true (default) conserva la zona del main y NO arrastra a nadie", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      { baseSegments: SESSION, part: { role: "main" }, action: "regenerate", level_n: 6 },
      { proposeWarmups: fakeWarmups() },
    );
    expect(res.part_after!.zone).toBe("Z3"); // misma que la que había
    expect(res.stale_parts.length).toBe(0);
  });

  it("keep_zone=false SIN new_zone conserva la vieja y AVISA (no inventa zona)", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      {
        baseSegments: SESSION,
        part: { role: "main" },
        action: "regenerate",
        keep_zone: false,
        level_n: 6,
      },
      { proposeWarmups: fakeWarmups() },
    );
    expect(res.part_after!.zone).toBe("Z3"); // se conserva, no se inventa
    expect(res.warnings.join(" ")).toMatch(/no me has dicho a cuál/);
    expect(res.stale_parts.length).toBe(0);
  });

  it("la TÉCNICA va al generador por carencia, con las palabras del coach", async () => {
    const seen: string[] = [];
    const res = await editSwimPart(
      fakeSupabase,
      {
        baseSegments: SESSION,
        part: { role: "drill" },
        action: "regenerate",
        instruction: "se le cae el codo en el agarre",
        level_n: 5,
      },
      { ...DEPS, generateTechnique: fakeTechnique((c) => seen.push(c)) },
    );
    expect(res.status).toBe("ok");
    expect(seen).toEqual(["se le cae el codo en el agarre"]);
  });

  it("sin instrucción, la técnica hereda el foco de la nota que ya tenía", async () => {
    const seen: string[] = [];
    await editSwimPart(
      fakeSupabase,
      { baseSegments: SESSION, part: { role: "drill" }, action: "regenerate", level_n: 5 },
      { ...DEPS, generateTechnique: fakeTechnique((c) => seen.push(c)) },
    );
    expect(seen[0]).toMatch(/catch-up/);
  });

  it("el CALENTAMIENTO devuelve las variantes descartadas como alternativas", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      { baseSegments: SESSION, part: { role: "warmup" }, action: "regenerate", level_n: 5 },
      DEPS,
    );
    expect(res.alternatives.length).toBe(1);
    expect(res.alternatives[0].label).toBe("Aeróbico + activación");
  });

  it("TRANSFORM usa el motor de invariantes con ámbito de un segmento", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      {
        baseSegments: SESSION,
        part: { role: "main" },
        action: "transform",
        instruction: "con palas y pull",
        level_n: 5,
      },
      DEPS,
    );
    expect(res.status).toBe("ok");
    expect(res.part_after!.equipment).toEqual(["palas", "pull_buoy"]);
    expect(res.segments[0].text).toBe("400Z1"); // el resto, intacto
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Quitar                                                                   */
/* -------------------------------------------------------------------------- */

describe("remove", () => {
  it("quita la parte y deja el resto intacto", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      { baseSegments: SESSION, part: { role: "drill" }, action: "remove", level_n: 5 },
      DEPS,
    );
    expect(res.segments.map((s) => s.role)).toEqual(["warmup", "main", "cooldown"]);
    expect(res.part_after).toBeNull();
    expect(res.part_before!.role).toBe("drill");
    expect(res.achieved).toBe(true);
  });

  it("el volumen baja exactamente lo que pesaba esa parte", async () => {
    const before = await editSwimPart(
      fakeSupabase,
      { baseSegments: SESSION, part: { role: "drill" }, action: "remove", level_n: 5 },
      DEPS,
    );
    expect(before.total_volume_m).toBe(400 + 800 + 200);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Las tres decisiones del coach                                            */
/* -------------------------------------------------------------------------- */

describe("decisiones del coach", () => {
  it("AVISA de la parte obsoleta y NO la toca (nunca cascada)", async () => {
    // El main pasa de Z3 a Z4: el calentamiento plano y el cooldown de 200 m
    // se quedan cortos.
    const res = await editSwimPart(
      fakeSupabase,
      {
        baseSegments: SESSION,
        part: { role: "main" },
        action: "transform",
        instruction: "súbelo a Z4",
        level_n: 5,
      },
      {
        ...DEPS,
        transform: (async (_db, params) => ({
          structure: params.baseStructure,
          segments: [{ role: "main" as const, text: "8x100Z4 c/1'40" }],
          rationale: "Main subido a Z4.",
          total_volume_m: 800,
          main_zone_volume_m: 800,
          main_signature: "x",
          warnings: [],
          citations: [],
          instruction: params.instruction,
          achieved: true,
          unmet: [],
          invariants: [],
          intent: {} as never,
          attempts: 1,
          base_total_volume_m: 800,
          base_main_zone: params.baseMainZone,
          base_architecture: "8x100",
        })) as NonNullable<EditPartDeps["transform"]>,
      },
    );

    expect(res.stale_parts.length).toBeGreaterThan(0);
    expect(res.warnings.join(" ")).toMatch(/PARTE AFECTADA/);
    expect(res.warnings.join(" ")).toMatch(/No la he tocado/);
    // Y efectivamente NO las ha tocado.
    expect(res.segments[0].text).toBe("400Z1");
    expect(res.segments[3].text).toBe("200Z1");
    // Una parte obsoleta no invalida la edición.
    expect(res.achieved).toBe(true);
  });

  it("AVISA del volumen fuera de rango y NO reescala nada", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      {
        baseSegments: SESSION,
        part: { role: "warmup" },
        action: "regenerate",
        meters_m: 2500, // dispara la sesión muy por encima del rango de N2
        level_n: 2,
      },
      DEPS,
    );

    expect(res.warnings.join(" ")).toMatch(/AVISO DE VOLUMEN/);
    expect(res.warnings.join(" ")).toMatch(/NO reescalo/);
    // El resto sigue intacto: no se ha recortado nada para "cuadrar".
    expect(res.untouched.map((p) => p.text)).toEqual([
      '4x50Z1 r=20"',
      "8x100Z3 c/1'40",
      "200Z1",
    ]);
    expect(res.achieved).toBe(true);
  });

  it("los metros se heredan de la parte que había cuando el coach no los dice", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      { baseSegments: SESSION, part: { role: "warmup" }, action: "regenerate", level_n: 5 },
      DEPS,
    );
    expect(res.part_after!.volumeM).toBe(400);
    expect(res.invariants.find((i) => i.id === "I2_metros_parte")!.ok).toBe(true);
  });

  it("el main determinista AVISA si el patrón cuantiza los metros, pero no falla", async () => {
    // Un "roto" de 5x(100+50) suma 750 aunque se pidan 800: la forma del patrón
    // no cuadra al metro. Reintentar daría exactamente lo mismo, así que esto
    // es un aviso, no una violación. (Salió en la sonda en vivo.)
    const res = await editSwimPart(
      fakeSupabase,
      { baseSegments: SESSION, part: { role: "main" }, action: "regenerate", level_n: 6 },
      { proposeWarmups: fakeWarmups() },
    );

    const i2 = res.invariants.find((i) => i.id === "I2_metros_parte")!;
    if (res.part_after!.volumeM !== res.part_before!.volumeM) {
      expect(res.warnings.join(" ")).toMatch(/AVISO DE METROS/);
      expect(i2.relaxed).toBe(true);
    }
    // Lo que NUNCA puede pasar: que cambiar el main se declare fallido por un
    // redondeo del propio constructor.
    expect(i2.ok).toBe(true);
    expect(res.achieved).toBe(true);
    expect(res.unmet).toEqual([]);
  });

  it("si el coach SÍ dice los metros, mandan los suyos", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      {
        baseSegments: SESSION,
        part: { role: "warmup" },
        action: "regenerate",
        meters_m: 800,
        level_n: 5,
      },
      DEPS,
    );
    expect(res.part_after!.volumeM).toBe(800);
    const i2 = res.invariants.find((i) => i.id === "I2_metros_parte")!;
    expect(i2.ok).toBe(true);
    expect(i2.relaxed).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Cuando algo va mal, la sesión no se rompe                                */
/* -------------------------------------------------------------------------- */

describe("cortes de seguridad", () => {
  it("un rol que no existe devuelve la pregunta y la sesión intacta", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      { baseSegments: SESSION, part: { role: "kick" }, action: "regenerate", level_n: 5 },
      DEPS,
    );
    expect(res.status).toBe("parte_no_encontrada");
    expect(res.question).toMatch(/no tiene ninguna parte/i);
    expect(res.segments.map((s) => s.text)).toEqual(SESSION.map((s) => s.text));
  });

  it("un rol ambiguo devuelve las candidatas en 0-based del motor", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      {
        baseSegments: [...SESSION, { role: "drill", text: '4x25Z1 r=15"', mode: "tecnica" }],
        part: { role: "drill" },
        action: "regenerate",
        level_n: 5,
      },
      DEPS,
    );
    expect(res.status).toBe("parte_no_encontrada");
    expect(res.candidates).toEqual([1, 4]);
  });

  it("transform sin instrucción pregunta antes de gastar una llamada", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      { baseSegments: SESSION, part: { role: "main" }, action: "transform", level_n: 5 },
      DEPS,
    );
    expect(res.status).toBe("parte_no_encontrada");
    expect(res.question).toMatch(/Qué le cambio/i);
  });

  it("si el especialista revienta, la sesión se queda como estaba", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      { baseSegments: SESSION, part: { role: "warmup" }, action: "regenerate", level_n: 5 },
      {
        ...DEPS,
        proposeWarmups: (async () => {
          throw new Error("el modelo no respondió");
        }) as NonNullable<EditPartDeps["proposeWarmups"]>,
      },
    );
    expect(res.status).toBe("parte_no_encontrada");
    // Lo que se prueba ya no es que el motivo crudo llegue a la pregunta —eso
    // era el fallo: con la cuenta de IA sin saldo, el coach leía el texto de
    // facturación de OpenAI en inglés—. Se prueba lo contrario: que el motivo
    // se queda en el registro y que la pregunta dice lo único que a él le
    // importa, que la sesión sigue intacta.
    expect(res.question).not.toMatch(/el modelo no respondió/);
    expect(res.question).toMatch(/No he podido rehacer esa parte/);
    expect(res.question).toMatch(/La sesión se queda como estaba\.$/);
    expect(res.segments.map((s) => s.text)).toEqual(SESSION.map((s) => s.text));
  });

  it("si la parte nueva no se puede leer, NO se aplica", async () => {
    const res = await editSwimPart(
      fakeSupabase,
      { baseSegments: SESSION, part: { role: "warmup" }, action: "regenerate", level_n: 5 },
      {
        ...DEPS,
        proposeWarmups: (async (_db, params) => ({
          status: "ok" as const,
          kind: "warmup" as const,
          metersM: params.meters_m ?? 0,
          poolLengthM: 25,
          mainZone: params.mainZone,
          mainVolumeM: 0,
          proposals: [
            {
              id: "a",
              variant: "a",
              variantLabel: "Rota",
              name: "Rota",
              segments: [{ role: "warmup" as const, text: "nadar suave un rato" }],
              structure: { version: 1 as const, pool_length_m: 25, steps: [] },
              text: "nadar suave un rato",
              totalVolumeM: 400,
              rationale: "",
              signature: "a",
              warnings: [],
              citations: [],
              comprobaciones: [],
            },
          ],
          warnings: [],
        })) as NonNullable<EditPartDeps["proposeWarmups"]>,
      },
    );
    expect(res.status).toBe("parte_no_encontrada");
    expect(res.segments.map((s) => s.text)).toEqual(SESSION.map((s) => s.text));
  });
});

/* -------------------------------------------------------------------------- */
/* Variedad: «cámbiame el main» lo CAMBIA aunque ya fuera el determinista      */
/* -------------------------------------------------------------------------- */

describe("regenerar el main da OTRA serie (18-oct-2026)", () => {
  it("regenerar dos veces seguidas no devuelve la misma serie principal", async () => {
    const primera = await editSwimPart(
      fakeSupabase,
      { baseSegments: SESSION, part: { role: "main" }, action: "regenerate", level_n: 6 },
      DEPS,
    );
    const segunda = await editSwimPart(
      fakeSupabase,
      { baseSegments: primera.segments, part: { role: "main" }, action: "regenerate", level_n: 6 },
      DEPS,
    );
    expect(segunda.status).toBe("ok");
    expect(segunda.part_after!.text).not.toBe(primera.part_after!.text);
    expect(segunda.part_after!.zone).toBe("Z3");
  });
});
