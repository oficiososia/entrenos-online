import { describe, it, expect } from "vitest";

import {
  verifySegments,
  exciseExecutionSpans,
  isAtLeastAsGood,
  parseWorkoutDescriptionWithAiAssist,
  type GenerateSegmentFn,
} from "@/lib/ai/segment-workout-text";
import { parseWorkoutDescription } from "@/lib/workouts/parser";

/* -------------------------------------------------------------------------- */
/* verifySegments — LA propiedad de seguridad: la IA no puede inventar texto  */
/* -------------------------------------------------------------------------- */

describe("verifySegments", () => {
  it("acepta tramos que SON subcadena literal del original, con sus offsets", () => {
    const original = "8x100 Z3 c/1'45 crol suave";
    const out = verifySegments(original, [
      { text: "8x100 Z3 c/1'45", kind: "estructura" },
      { text: "crol suave", kind: "ejecucion" },
    ]);
    expect(out.rejected).toEqual([]);
    expect(out.segments).toHaveLength(2);
    expect(out.segments[0]).toEqual({
      text: "8x100 Z3 c/1'45",
      kind: "estructura",
      start: original.indexOf("8x100 Z3 c/1'45"),
      end: original.indexOf("8x100 Z3 c/1'45") + "8x100 Z3 c/1'45".length,
    });
    expect(out.segments[1].text).toBe("crol suave");
  });

  it("RECHAZA un tramo que NO es subcadena literal del original (alucinación con un número distinto)", () => {
    // El original dice Z3; el modelo "recuerda" Z9. No existe como subcadena:
    // se descarta entero, no se intenta reparar ni buscar "lo más parecido".
    const original = "8x100 Z3 c/1'45";
    const out = verifySegments(original, [
      { text: "8x100 Z3 c/1'45", kind: "estructura" },
      { text: "8x100 Z9 c/1'45", kind: "estructura" },
    ]);
    expect(out.segments).toHaveLength(1);
    expect(out.segments[0].text).toBe("8x100 Z3 c/1'45");
    expect(out.rejected).toEqual(["8x100 Z9 c/1'45"]);
    // Ninguna de las cadenas verificadas contiene el número inventado.
    expect(out.segments.some((s) => s.text.includes("Z9"))).toBe(false);
  });

  it("RECHAZA texto casi idéntico pero no exacto (typo corregido, espacio de más): sin fuzzy matching", () => {
    const original = "10x50 Z2 r=15\"";
    const out = verifySegments(original, [
      { text: "10x50 Z2  r=15\"", kind: "estructura" }, // doble espacio: NO es la subcadena exacta
    ]);
    expect(out.segments).toHaveLength(0);
    expect(out.rejected).toEqual(["10x50 Z2  r=15\""]);
  });

  it("distingue ocurrencias repetidas EN ORDEN (no reclama dos veces el mismo trozo)", () => {
    const original = "Z1 Z1";
    const out = verifySegments(original, [
      { text: "Z1", kind: "estructura" },
      { text: "Z1", kind: "estructura" },
    ]);
    expect(out.segments).toHaveLength(2);
    expect(out.segments[0].start).toBe(0);
    expect(out.segments[1].start).toBe(3);
  });

  it("si el modelo devuelve los tramos FUERA de orden, el segundo se rechaza en vez de reordenar o adivinar", () => {
    // "Z2" solo existe ANTES de donde ya avanzó el cursor tras aceptar "Z1":
    // no hay más ocurrencia hacia delante. Comportamiento seguro: se
    // descarta, nunca se reordena ni se empareja con la ocurrencia anterior.
    const original = "Z2 400 Z1";
    const out = verifySegments(original, [
      { text: "Z1", kind: "estructura" },
      { text: "Z2", kind: "estructura" },
    ]);
    expect(out.segments).toHaveLength(1);
    expect(out.segments[0].text).toBe("Z1");
    expect(out.rejected).toEqual(["Z2"]);
  });

  it("RECHAZA un tramo 'ejecucion' que contiene una zona: la etiqueta es incoherente aunque el texto sea literal", () => {
    // Caso real descubierto en la verificación sobre los 163 (#320 del
    // catálogo): el modelo a veces agrupa de más y mete "400 … Z1" dentro de
    // un tramo "ejecucion" junto con "remadas/técnica/nado". El texto SIGUE
    // siendo subcadena literal (no hay alucinación), pero por definición del
    // prompt una zona es SIEMPRE estructura — así que se rechaza igual, y el
    // hueco queda sin excindir (camino conservador: no se toca).
    const original = "2x(2x(50/1'45 + 25 Z8/1')) + 400 remadas/técnica/nado Z1";
    const out = verifySegments(original, [
      { text: "2x(2x(50/1'45 + 25 Z8/1'))", kind: "estructura" },
      { text: "+ 400 remadas/técnica/nado Z1", kind: "ejecucion" }, // etiqueta incoherente: lleva "Z1"
    ]);
    expect(out.segments).toHaveLength(1);
    expect(out.segments[0].kind).toBe("estructura");
    expect(out.rejected).toEqual(["+ 400 remadas/técnica/nado Z1"]);
  });

  it("una 'ejecucion' con PZn (zona de potencia) también se rechaza", () => {
    const original = "6x2' PZ5 progresivo suave";
    const out = verifySegments(original, [
      { text: "6x2'", kind: "estructura" },
      { text: "PZ5 progresivo suave", kind: "ejecucion" },
    ]);
    expect(out.rejected).toEqual(["PZ5 progresivo suave"]);
  });

  it("una 'estructura' con zona NO se rechaza (la guarda solo mira tramos 'ejecucion')", () => {
    const original = "400 Z1";
    const out = verifySegments(original, [{ text: "400 Z1", kind: "estructura" }]);
    expect(out.segments).toHaveLength(1);
    expect(out.rejected).toEqual([]);
  });

  it("calcula los huecos no cubiertos (uncovered) entre y alrededor de los tramos", () => {
    const original = "AAA, BBB. CCC";
    const out = verifySegments(original, [
      { text: "AAA", kind: "estructura" },
      { text: "CCC", kind: "estructura" },
    ]);
    // Un único hueco entre los dos tramos verificados: todo lo que quedó sin
    // etiquetar en medio, recortado de espacios pero SIN tocar puntuación.
    expect(out.uncovered).toEqual([", BBB."]);
  });

  it("uncovered nunca fabrica texto: es siempre una subcadena real del original", () => {
    const original = "AAA, BBB. CCC";
    const out = verifySegments(original, [
      { text: "AAA", kind: "estructura" },
      { text: "CCC", kind: "estructura" },
    ]);
    for (const gap of out.uncovered) {
      expect(original.includes(gap)).toBe(true);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* exciseExecutionSpans — reconstrucción "solo estructura"                     */
/* -------------------------------------------------------------------------- */

describe("exciseExecutionSpans", () => {
  it("quita los tramos 'ejecucion' y conserva 'estructura' intacta y en orden", () => {
    const original = "cuesta arriba con el sillín bajado 6x3' Z4 r=2'";
    const { segments } = verifySegments(original, [
      { text: "cuesta arriba con el sillín bajado", kind: "ejecucion" },
      { text: "6x3' Z4 r=2'", kind: "estructura" },
    ]);
    const { cleanedText, prose } = exciseExecutionSpans(original, segments);
    expect(cleanedText).toBe("6x3' Z4 r=2'");
    expect(prose).toBe("cuesta arriba con el sillín bajado");
  });

  it("nunca pega dos tokens de estructura que quedaban separados por prosa", () => {
    const original = "100Z1 suave 200Z2";
    const { segments } = verifySegments(original, [
      { text: "100Z1", kind: "estructura" },
      { text: "suave", kind: "ejecucion" },
      { text: "200Z2", kind: "estructura" },
    ]);
    const { cleanedText } = exciseExecutionSpans(original, segments);
    // Si se pegaran sin espacio darían "100Z1200Z2" (basura numérica). Con el
    // espacio de por medio, `parseWorkoutDescription` los sigue viendo como
    // dos bloques distintos.
    expect(cleanedText).toBe("100Z1 200Z2");
    expect(cleanedText).not.toContain("Z1200");
  });

  it("sin tramos, devuelve el original recortado y prosa vacía", () => {
    const original = "  400 Z1  ";
    const { cleanedText, prose } = exciseExecutionSpans(original, []);
    expect(cleanedText).toBe("400 Z1");
    expect(prose).toBe("");
  });
});

/* -------------------------------------------------------------------------- */
/* isAtLeastAsGood — la guarda de "nunca empeora"                             */
/* -------------------------------------------------------------------------- */

describe("isAtLeastAsGood", () => {
  it("un status peor SIEMPRE pierde, aunque no se pueda medir volumen", () => {
    const baseline = parseWorkoutDescription("400 Z1", "natacion"); // parsed
    const candidate = parseWorkoutDescription("", "natacion"); // unparsed
    expect(isAtLeastAsGood(baseline, candidate)).toBe(false);
  });

  it("mismo status pero MENOS volumen medido pierde (el fantasma del metro)", () => {
    const baseline = parseWorkoutDescription("400 Z1 + 200 Z1", "natacion");
    const candidate = parseWorkoutDescription("400 Z1", "natacion");
    expect(baseline.status).toBe("parsed");
    expect(candidate.status).toBe("parsed");
    expect(isAtLeastAsGood(baseline, candidate)).toBe(false);
  });

  it("status mejor y volumen igual o mayor gana", () => {
    const baseline = parseWorkoutDescription("400 Z1", "natacion");
    const candidate = parseWorkoutDescription("400 Z1 + 200 Z1", "natacion");
    expect(isAtLeastAsGood(baseline, candidate)).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* parseWorkoutDescriptionWithAiAssist — camino puro (sin llm / ya parsed)     */
/* -------------------------------------------------------------------------- */

describe("parseWorkoutDescriptionWithAiAssist (sin IA)", () => {
  it("sin opts.llm, es un passthrough puro del parser determinista", async () => {
    const result = await parseWorkoutDescriptionWithAiAssist("400 Z1 + 200 Z1", "natacion");
    const direct = parseWorkoutDescription("400 Z1 + 200 Z1", "natacion");
    expect(result.source).toBe("parse");
    expect(result.status).toBe(direct.status);
    expect(result.structure).toEqual(direct.structure);
  });

  it("NO llama al modelo cuando el determinista ya da 'parsed' (coste cero)", async () => {
    let called = false;
    const generate: GenerateSegmentFn = async () => {
      called = true;
      return { segments: [{ text: "x", kind: "estructura" }] };
    };
    const result = await parseWorkoutDescriptionWithAiAssist("400 Z1", "natacion", {
      llm: { model: {} },
      generate,
    });
    expect(called).toBe(false);
    expect(result.source).toBe("parse");
  });

  it("NO llama al modelo si no hay opts.llm, aunque el resultado sea 'unparsed'", async () => {
    const result = await parseWorkoutDescriptionWithAiAssist(
      "cuesta arriba con el sillín bajado 6x3' Z4 r=2'",
      "ciclismo",
    );
    expect(result.source).toBe("parse");
    expect(result.status).toBe("unparsed");
  });
});

/* -------------------------------------------------------------------------- */
/* parseWorkoutDescriptionWithAiAssist — camino IA (stub inyectado)            */
/* -------------------------------------------------------------------------- */

describe("parseWorkoutDescriptionWithAiAssist (IA stub)", () => {
  it("caso real: prosa ANTES de la cadena de reps deja hoy el entreno entero en 'unparsed'", () => {
    // Confirma el punto de partida (sin IA) antes de probar que la mejora.
    const baseline = parseWorkoutDescription(
      "cuesta arriba con el sillín bajado 6x3' Z4 r=2'",
      "ciclismo",
    );
    expect(baseline.status).toBe("unparsed");
    expect(baseline.structure).toBeNull();
  });

  it("la IA separa estructura/ejecución y el reintento SUBE de unparsed a parsed, sin perder volumen", async () => {
    const text = "cuesta arriba con el sillín bajado 6x3' Z4 r=2'";
    let called = false;
    const generate: GenerateSegmentFn = async () => {
      called = true;
      return {
        segments: [
          { text: "cuesta arriba con el sillín bajado", kind: "ejecucion" },
          { text: "6x3' Z4 r=2'", kind: "estructura" },
        ],
      };
    };

    const result = await parseWorkoutDescriptionWithAiAssist(text, "ciclismo", {
      llm: { model: {} },
      generate,
    });

    expect(called).toBe(true);
    expect(result.source).toBe("ai_segmented");
    expect(result.status).toBe("parsed");
    expect(result.structure).not.toBeNull();
    // 6 repes de 3' (180s) en Z4 = 1080s de trabajo medible que antes era 0.
    const repeatStep = result.structure!.steps[0];
    expect(repeatStep.type).toBe("repeat");
    expect(repeatStep.reps).toBe(6);
    // La prosa NO se tira: va a executionNotes, literal.
    expect(result.executionNotes).toBe("cuesta arriba con el sillín bajado");
    // Cobertura: 1 tramo de estructura, 1 de ejecución, 0 rechazados.
    expect(result.segmentCoverage).toEqual({
      structureSegments: 1,
      executionSegments: 1,
      rejectedSegments: 0,
      unresolvedWarnings: [],
    });
  });

  it("una alucinación en un tramo NO puede filtrarse a la estructura final ni a los números", async () => {
    const text = "cuesta arriba con el sillín bajado 6x3' Z4 r=2'";
    const generate: GenerateSegmentFn = async () => ({
      segments: [
        { text: "cuesta arriba con el sillín bajado", kind: "ejecucion" },
        { text: "6x3' Z4 r=2'", kind: "estructura" },
        // Alucinación: el modelo "recuerda" una zona Z9 y una serie extra que
        // NUNCA estuvieron en el texto original.
        { text: "8x500 Z9 r=3'", kind: "estructura" },
      ],
    });

    const result = await parseWorkoutDescriptionWithAiAssist(text, "ciclismo", {
      llm: { model: {} },
      generate,
    });

    expect(result.source).toBe("ai_segmented");
    expect(result.segmentCoverage?.rejectedSegments).toBe(1);
    expect(result.segmentation?.rejected).toEqual(["8x500 Z9 r=3'"]);
    // El texto inventado no aparece en NINGUNA parte del resultado final.
    const serialized = JSON.stringify(result.structure);
    expect(serialized).not.toContain("Z9");
    expect(result.executionNotes ?? "").not.toContain("Z9");
    // Y el resultado es EXACTAMENTE el mismo que si el modelo nunca hubiera
    // devuelto el tramo alucinado (mismo volumen: 6x3'+6xr2' = 1800s).
    const totalDurationS =
      (result.structure!.steps[0].children ?? []).reduce(
        (sum, s) => sum + (s.duration_s ?? 0),
        0,
      ) * (result.structure!.steps[0].reps ?? 1);
    expect(totalDurationS).toBe((180 + 120) * 6);
  });

  it("si la IA etiqueta TODO como ejecución (mide menos que el determinista), se descarta y gana el determinista", async () => {
    // Caso real #263 del catálogo: hoy ya da 'partial' con 700 m medibles
    // (75x4 + 400). Un stub que se equivoca del todo y manda TODO a prosa
    // mediría 0 — no puede ganarle al determinista.
    const text = "2x(2x(75/2' Z8/1')) + 400 remadas/técnica/nado Z1";
    const baseline = parseWorkoutDescription(text, "natacion");
    expect(baseline.status).toBe("partial");
    expect(baseline.structure).not.toBeNull();

    const generate: GenerateSegmentFn = async () => ({
      segments: [{ text, kind: "ejecucion" }],
    });

    const result = await parseWorkoutDescriptionWithAiAssist(text, "natacion", {
      llm: { model: {} },
      generate,
    });

    expect(result.source).toBe("ai_no_improvement");
    // El resultado es el determinista de siempre, SIN alterar.
    expect(result.status).toBe(baseline.status);
    expect(result.structure).toEqual(baseline.structure);
    expect(result.executionNotes).toBe(baseline.executionNotes);
  });

  it("si la IA no devuelve NINGÚN tramo de estructura, no hay nada que reintentar", async () => {
    const text = "cuesta arriba con el sillín bajado 6x3' Z4 r=2'";
    const generate: GenerateSegmentFn = async () => ({
      segments: [{ text, kind: "ejecucion" }],
    });
    const result = await parseWorkoutDescriptionWithAiAssist(text, "ciclismo", {
      llm: { model: {} },
      generate,
    });
    expect(result.source).toBe("ai_no_improvement");
    expect(result.status).toBe("unparsed");
  });

  it("degrada con gracia si el modelo falla o hace timeout: nunca lanza, cae al determinista", async () => {
    const text = "cuesta arriba con el sillín bajado 6x3' Z4 r=2'";
    const generate: GenerateSegmentFn = async () => {
      throw new Error("boom de red");
    };
    const result = await parseWorkoutDescriptionWithAiAssist(text, "ciclismo", {
      llm: { model: {} },
      generate,
    });
    expect(result.source).toBe("ai_error");
    expect(result.status).toBe("unparsed"); // el determinista de siempre
    expect(result.warnings.some((w) => /segmentación ia no disponible/i.test(w))).toBe(true);
  });

  it("respeta el timeout inyectado: aborta y no cuelga el pipeline", async () => {
    const text = "cuesta arriba con el sillín bajado 6x3' Z4 r=2'";
    const generate: GenerateSegmentFn = async ({ abortSignal }) => {
      return await new Promise((resolve, reject) => {
        const t = setTimeout(
          () => resolve({ segments: [{ text, kind: "estructura" }] }),
          5_000,
        );
        abortSignal?.addEventListener("abort", () => {
          clearTimeout(t);
          reject(new Error("aborted"));
        });
      });
    };
    const result = await parseWorkoutDescriptionWithAiAssist(text, "ciclismo", {
      llm: { model: {} },
      generate,
      timeoutMs: 20,
    });
    expect(result.source).toBe("ai_error");
    expect(result.warnings.some((w) => /superó el presupuesto/i.test(w))).toBe(true);
  }, 2000);

  it("rechaza tramos rechazados aunque el resto de la segmentación sea válida (no fuzzy)", async () => {
    // Texto que HOY se queda en `unparsed` (ver el test de arriba), para que
    // el camino IA se ejercite de verdad y no corte antes por ya ir "parsed".
    const text = "cuesta arriba con el sillín bajado 6x3' Z4 r=2'";
    const generate: GenerateSegmentFn = async () => ({
      segments: [
        { text: "cuesta arriba con el sillín bajado", kind: "ejecucion" },
        { text: "6x3' Z4 r=2'", kind: "estructura" },
        // Caracteres cirílicos visualmente parecidos a "suave": NO es
        // subcadena literal de nada en el original — debe rechazarse.
        { text: "suавe", kind: "ejecucion" },
      ],
    });
    const result = await parseWorkoutDescriptionWithAiAssist(text, "ciclismo", {
      llm: { model: {} },
      generate,
    });
    expect(result.segmentation?.rejected).toEqual(["suавe"]);
    // Y el tramo corrupto no impide que el resto de la segmentación válida
    // siga arreglando el entreno.
    expect(result.status).toBe("parsed");
  });
});
