/**
 * Tests del parseo de un entreno PEGADO (`lib/ai/swim/paste-parse.ts`).
 *
 * Lo que se prueba es la puerta de entrada de la transformación: si el pegado
 * se lee mal, todo lo de después transforma otro entreno. Cubre:
 *  - Camino DETERMINISTA con notación del coach (varias líneas, con etiquetas
 *    de rol y sin ellas).
 *  - Extracción del material/estilo/modo a los campos ESTRUCTURADOS (no como
 *    palabras dentro de `text`, que es lo que rompe el parser).
 *  - Inferencia de rol por léxico y, sin léxico, por posición + intensidad.
 *  - Fallback LLM: solo se usa cuando el determinista NO reconoce nada.
 *  - Pegado vacío / sin entreno → `unparsed`, sin inventar nada.
 */

import { describe, it, expect, vi } from "vitest";

// El módulo bajo prueba importa `swim-generator`, que arrastra el SDK de IA y
// el RAG. Se aíslan: aquí NO hay LLM ni red (el fallback se inyecta a mano).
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
  parsePastedSwimWorkout,
  extractSwimMeta,
  applyZoneHint,
  inferSegmentRole,
  splitPastedLines,
  assignFallbackRoles,
  type GeneratePasteFn,
} from "@/lib/ai/swim/paste-parse";

/* -------------------------------------------------------------------------- */
/* Helpers puros                                                               */
/* -------------------------------------------------------------------------- */

describe("splitPastedLines", () => {
  it("trocea por líneas y limpia viñetas y numeración", () => {
    const lines = splitPastedLines(`- 400 suave
• 4x50 r=15"
1) 8x100Z4 c/1'40
   `);
    expect(lines).toEqual(['400 suave', '4x50 r=15"', "8x100Z4 c/1'40"]);
  });

  it("texto vacío → sin líneas", () => {
    expect(splitPastedLines("")).toEqual([]);
    expect(splitPastedLines("   \n  ")).toEqual([]);
  });
});

describe("extractSwimMeta — el material sale del texto y entra en equipment[]", () => {
  it("saca pull-buoy y palas a equipment, y deja la notación limpia", () => {
    const meta = extractSwimMeta('8x100 Z4 c/1\'40 con pull-buoy y palas');
    expect(meta.equipment).toEqual(expect.arrayContaining(["pull_buoy", "palas"]));
    expect(meta.notation).toBe("8x100 Z4 c/1'40");
    // Lo crítico: NINGUNA palabra de material sobrevive en la notación.
    expect(meta.notation).not.toMatch(/pala|buoy/i);
  });

  it("saca el estilo a stroke", () => {
    expect(extractSwimMeta("200 espalda suave").stroke).toBe("espalda");
    expect(extractSwimMeta("400 crol").stroke).toBe("crol");
  });

  it("saca el modo a mode, y la tabla a equipment (no a modo)", () => {
    const meta = extractSwimMeta('6x50 patada con tabla r=20"');
    expect(meta.mode).toBe("patada");
    expect(meta.equipment).toEqual(["tabla"]);
    expect(meta.notation).toBe('6x50 r=20"');
  });

  it("conserva el separador de repeticiones suelto (10 x 50)", () => {
    expect(extractSwimMeta("10 x 50 Z3").notation).toBe("10 x 50 Z3");
  });

  it("la prosa que sobra va a note, no a la notación", () => {
    const meta = extractSwimMeta("4x50 puntos muertos");
    expect(meta.notation).toBe("4x50");
    expect(meta.note).toContain("puntos");
  });
});

/**
 * Un entreno pegado casi nunca trae "Z1": trae "suave", "a umbral", "fuerte".
 * Sin zona no hay objetivo que preservar (el invariante de zona de la
 * transformación no puede vigilar nada) y la revisión experta mide una vuelta
 * a la calma de "0 m". Estos casos vienen del primer end-to-end real.
 */
describe("intensidad en PALABRAS → zona", () => {
  it("traduce los adjetivos de intensidad del coach", () => {
    expect(extractSwimMeta("400 crol suave").zoneHint).toBe("Z1");
    expect(extractSwimMeta("8x100 a umbral").zoneHint).toBe("Z4");
    expect(extractSwimMeta("6x50 sprint").zoneHint).toBe("Z6");
    expect(extractSwimMeta("300 aeróbico").zoneHint).toBe("Z2");
  });

  it("la escribe en la notación, pegada a la distancia", () => {
    expect(extractSwimMeta("400 crol suave").notation).toBe("400Z1");
    expect(extractSwimMeta('4x50 suave r=15"').notation).toBe('4x50Z1 r=15"');
  });

  it("NO pisa una zona que el coach escribió explícitamente", () => {
    expect(applyZoneHint("8x100Z4 c/1'40", "Z1")).toBe("8x100Z4 c/1'40");
    expect(extractSwimMeta("8x100 Z4 fuerte").notation).not.toMatch(/Z5/);
  });

  it("sin palabra de intensidad no inventa zona", () => {
    expect(extractSwimMeta("4x50 r=15\"").zoneHint).toBeUndefined();
    expect(applyZoneHint("4x50", undefined)).toBe("4x50");
  });

  it("la zona deducida llega a la estructura del pegado", async () => {
    const out = await parsePastedSwimWorkout(
      `Calentamiento: 400 crol suave
Serie principal: 8x100 Z4 c/1'40
Vuelta a la calma: 200 espalda suave`,
      { poolLengthM: 25 },
    );
    // 400 + 200 en Z1: sin esto, la vuelta a la calma "no existía" para la
    // revisión experta.
    const cooldown = out.segments.find((s) => s.role === "cooldown");
    expect(cooldown?.text).toBe("200Z1");
    expect(out.mainZone).toBe("Z4");
  });
});

describe("inferSegmentRole", () => {
  it("reconoce las etiquetas del coach", () => {
    expect(inferSegmentRole("Calentamiento: 400 suave")).toBe("warmup");
    expect(inferSegmentRole("Vuelta a la calma: 200 suave")).toBe("cooldown");
    expect(inferSegmentRole("Serie principal: 8x100Z4")).toBe("main");
    expect(inferSegmentRole('4x50 técnica r=15"')).toBe("drill");
    expect(inferSegmentRole("6x50 patada con tabla")).toBe("kick");
  });

  it("pull-buoy es MATERIAL, no rol pull", () => {
    // El calentamiento con pull-buoy sigue siendo calentamiento.
    expect(inferSegmentRole("Calentamiento: 400 con pull-buoy")).toBe("warmup");
    // Sin otra pista, "pull" a secas sí es rol.
    expect(inferSegmentRole("8x100 pull")).toBe("pull");
  });

  it("sin pista alguna → null (lo resuelve la posición)", () => {
    expect(inferSegmentRole("8x100Z4 c/1'40")).toBeNull();
  });
});

describe("assignFallbackRoles — sin etiquetas, por posición e intensidad", () => {
  it("primero calentamiento, último vuelta a la calma si va suave, y el más duro es el main", () => {
    const roles = assignFallbackRoles([
      { role: null, zone: "Z1", volumeM: 400 },
      { role: null, zone: "Z4", volumeM: 800 },
      { role: null, zone: "Z1", volumeM: 200 },
    ]);
    expect(roles).toEqual(["warmup", "main", "cooldown"]);
  });

  it("respeta los roles ya declarados y cierra con la vuelta a la calma si va suave", () => {
    const roles = assignFallbackRoles([
      { role: "warmup", zone: "Z1", volumeM: 400 },
      { role: "main", zone: "Z4", volumeM: 800 },
      { role: null, zone: "Z2", volumeM: 300 },
    ]);
    expect(roles).toEqual(["warmup", "main", "cooldown"]);
  });

  it("un último segmento DURO no se etiqueta como vuelta a la calma", () => {
    const roles = assignFallbackRoles([
      { role: "warmup", zone: "Z1", volumeM: 400 },
      { role: "main", zone: "Z4", volumeM: 800 },
      { role: null, zone: "Z4", volumeM: 300 },
    ]);
    expect(roles[2]).toBe("drill");
  });
});

/* -------------------------------------------------------------------------- */
/* Camino determinista completo                                                */
/* -------------------------------------------------------------------------- */

describe("parsePastedSwimWorkout — camino determinista", () => {
  const PASTED = `Calentamiento: 400 crol suave
4x50 técnica r=15"
Serie principal: 8x100 Z4 c/1'40
Vuelta a la calma: 200 espalda suave`;

  it("lee el entreno pegado sin tocar el modelo", async () => {
    const out = await parsePastedSwimWorkout(PASTED, { poolLengthM: 25 });
    expect(out.source).toBe("parse");
    expect(out.status).toBe("parsed");
    expect(out.segments.map((s) => s.role)).toEqual([
      "warmup",
      "drill",
      "main",
      "cooldown",
    ]);
  });

  it("mide el volumen y detecta la zona objetivo", async () => {
    const out = await parsePastedSwimWorkout(PASTED, { poolLengthM: 25 });
    // 400 + 4x50 + 8x100 + 200 = 400 + 200 + 800 + 200 = 1600
    expect(out.totalVolumeM).toBe(1600);
    expect(out.mainZone).toBe("Z4");
    expect(out.mainZoneVolumeM).toBe(800);
  });

  it("el estilo del pegado viaja a los pasos, no al texto", async () => {
    const out = await parsePastedSwimWorkout(PASTED, { poolLengthM: 25 });
    const warmup = out.segments.find((s) => s.role === "warmup");
    expect(warmup?.stroke).toBe("crol");
    expect(warmup?.text).not.toMatch(/crol/i);
  });

  it("una línea que no es notación se reporta, no se inventa", async () => {
    const out = await parsePastedSwimWorkout(
      `Hoy toca calidad, a tope
Serie principal: 8x100 Z4 c/1'40`,
      { poolLengthM: 25 },
    );
    expect(out.status).toBe("partial");
    expect(out.warnings.join(" ")).toMatch(/no reconocida/i);
    expect(out.segments).toHaveLength(1);
  });

  it("pegado vacío → unparsed, sin estructura", async () => {
    const out = await parsePastedSwimWorkout("", {});
    expect(out.status).toBe("unparsed");
    expect(out.structure).toBeNull();
    expect(out.totalVolumeM).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* Fallback LLM                                                                */
/* -------------------------------------------------------------------------- */

describe("parsePastedSwimWorkout — fallback LLM", () => {
  it("NO llama al modelo si el determinista ya reconoció el entreno", async () => {
    const generate = vi.fn<GeneratePasteFn>();
    const out = await parsePastedSwimWorkout("8x100Z4 c/1'40", {
      llm: { model: {} },
      generate,
    });
    expect(generate).not.toHaveBeenCalled();
    expect(out.source).toBe("parse");
  });

  it("cae al modelo cuando el pegado no tiene notación reconocible", async () => {
    const generate: GeneratePasteFn = vi.fn(async () => ({
      pool_length_m: 25,
      segments: [
        {
          role: "warmup" as const,
          text: "400Z1",
          stroke: "crol" as const,
          mode: null,
          equipment: null,
          note: null,
        },
        {
          role: "main" as const,
          text: "8x100Z4 c/1'40",
          stroke: "crol" as const,
          mode: null,
          equipment: null,
          note: null,
        },
      ],
    }));

    const out = await parsePastedSwimWorkout(
      "cuatrocientos suaves y luego ocho por cien a umbral saliendo cada minuto cuarenta",
      { llm: { model: {} }, generate },
    );
    expect(generate).toHaveBeenCalledOnce();
    expect(out.source).toBe("llm");
    expect(out.totalVolumeM).toBe(1200);
    expect(out.mainZone).toBe("Z4");
  });

  it("si el modelo falla, no revienta: devuelve unparsed con el aviso", async () => {
    const generate: GeneratePasteFn = vi.fn(async () => {
      throw new Error("timeout");
    });
    const out = await parsePastedSwimWorkout("blablablá", {
      llm: { model: {} },
      generate,
    });
    expect(out.status).toBe("unparsed");
    // El aviso sigue estando (el fallo no se traga), pero sin el motivo crudo:
    // ése va al registro. Aquí llegaba en inglés desde el proveedor de IA.
    const aviso = out.warnings.join(" ");
    expect(aviso).not.toMatch(/timeout/);
    expect(aviso).toMatch(/El modelo no pudo interpretar el pegado/);
  });
});
