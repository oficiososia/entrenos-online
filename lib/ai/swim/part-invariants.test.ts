/**
 * Tests de los INVARIANTES DE LA EDICIÓN POR PARTES
 * (`lib/ai/swim/part-invariants.ts`).
 *
 * Módulo puro: sin LLM, sin BD, sin mocks. Lo que se protege:
 *  · I1 — "deja lo demás" es medible. Si el splicer tocase una parte que no
 *    tocaba, esto lo caza. Es el invariante que separa "por partes" de
 *    "regenera y cruza los dedos".
 *  · I2 — los metros de la parte nueva.
 *  · I3 — el volumen fuera de rango AVISA y no bloquea (decisión del coach).
 *  · I4 — las partes obsoletas se REPORTAN, nunca se corrigen en cascada
 *    (decisión del coach).
 *  · Y que un rol ambiguo no se resuelva a ciegas.
 */

import { describe, it, expect } from "vitest";

import {
  checkPartMeters,
  checkSessionVolume,
  checkVerbatim,
  detectStaleParts,
  partFingerprint,
  partMetersToleranceM,
  selectPart,
  sliceSegments,
  staleWarning,
  structureFromSlices,
  zoneOfSteps,
  type PartSlice,
} from "@/lib/ai/swim/part-invariants";
import { summarizeWorkload } from "@/lib/workouts/progression";
import type { SwimSegmentMeta } from "@/lib/ai/swim-generator";

/* -------------------------------------------------------------------------- */
/* Una sesión de verdad, con notación que el ensamblador sabe leer             */
/* -------------------------------------------------------------------------- */

const SESSION: SwimSegmentMeta[] = [
  { role: "warmup", text: "400Z1", stroke: "crol", mode: "nado", note: "soltar" },
  { role: "drill", text: '4x50Z1 r=20"', mode: "tecnica", note: "catch-up — foco en terminar el empuje" },
  { role: "main", text: "8x100Z4 c/1'40", stroke: "crol", mode: "nado" },
  { role: "cooldown", text: "200Z1", stroke: "espalda", mode: "nado" },
];

function sliced() {
  return sliceSegments(SESSION, 25);
}

/* -------------------------------------------------------------------------- */
/* Rebanado                                                                    */
/* -------------------------------------------------------------------------- */

describe("sliceSegments", () => {
  it("parte la sesión en tantas rebanadas como partes", () => {
    const { slices } = sliced();
    expect(slices.length).toBe(4);
    expect(slices.map((s) => s.segment.role)).toEqual(["warmup", "drill", "main", "cooldown"]);
  });

  it("cada rebanada trae SUS metros y SU zona", () => {
    const { slices } = sliced();
    expect(slices[0].volumeM).toBe(400);
    expect(slices[1].volumeM).toBe(200);
    expect(slices[2].volumeM).toBe(800);
    expect(slices[3].volumeM).toBe(200);
    expect(slices[2].zone).toBe("Z4");
    expect(slices[0].zone).toBe("Z1");
  });

  it("la suma de las partes es el volumen de la sesión", () => {
    const { slices } = sliced();
    const structure = structureFromSlices(slices, 25);
    expect(summarizeWorkload(structure).total_distance_m).toBe(
      slices.reduce((a, s) => a + s.volumeM, 0),
    );
  });

  it("una parte ilegible no tumba la sesión: se avisa y se deja fuera", () => {
    const { slices, warnings } = sliceSegments(
      [SESSION[0], { role: "main", text: "nadar un rato fuerte" }, SESSION[3]],
      25,
    );
    expect(slices.length).toBe(2);
    expect(warnings.join(" ")).toMatch(/no se pudo leer|no parseable/i);
  });

  it("la estructura recompuesta declara version y piscina", () => {
    const s = structureFromSlices(sliced().slices, 25);
    expect(s.version).toBe(1);
    expect(s.pool_length_m).toBe(25);
  });
});

describe("zoneOfSteps", () => {
  it("devuelve la zona con más metros, no la primera", () => {
    expect(
      zoneOfSteps([
        { type: "interval", distance_m: 100, target: { zone: "Z1" } },
        { type: "interval", distance_m: 800, target: { zone: "Z4" } },
      ]),
    ).toBe("Z4");
  });

  it("cuenta las repeticiones anidadas", () => {
    expect(
      zoneOfSteps([
        { type: "interval", distance_m: 300, target: { zone: "Z1" } },
        {
          type: "repeat",
          reps: 8,
          children: [{ type: "interval", distance_m: 100, target: { zone: "Z4" } }],
        },
      ]),
    ).toBe("Z4");
  });

  it("sin zonas devuelve null", () => {
    expect(zoneOfSteps([])).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Selección de la parte                                                       */
/* -------------------------------------------------------------------------- */

describe("selectPart", () => {
  it("encuentra la parte por rol", () => {
    const { slices } = sliced();
    expect(selectPart(slices, { role: "main" }).index).toBe(2);
  });

  it("encuentra la parte por posición", () => {
    const { slices } = sliced();
    expect(selectPart(slices, { position: 0 }).index).toBe(0);
  });

  it("la posición manda sobre el rol", () => {
    const { slices } = sliced();
    expect(selectPart(slices, { role: "main", position: 3 }).index).toBe(3);
  });

  it("un rol que no está devuelve null y lo explica", () => {
    const { slices } = sliced();
    const sel = selectPart(slices, { role: "kick" });
    expect(sel.index).toBeNull();
    expect(sel.detail).toMatch(/no tiene ninguna parte/i);
  });

  it("un rol AMBIGUO no se resuelve a ciegas: devuelve las candidatas", () => {
    const dos = sliceSegments(
      [SESSION[1], SESSION[2], { role: "drill", text: '4x25Z1 r=15"', mode: "tecnica" }],
      25,
    ).slices;
    const sel = selectPart(dos, { role: "drill" });
    expect(sel.index).toBeNull();
    expect(sel.ambiguous).toEqual([0, 2]);
    expect(sel.detail).toMatch(/dime cuál/i);
  });

  it("sin rol ni posición, pregunta", () => {
    const { slices } = sliced();
    expect(selectPart(slices, {}).index).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* I1 · Verbatim                                                               */
/* -------------------------------------------------------------------------- */

describe("I1 · checkVerbatim", () => {
  it("pasa cuando el resto sale idéntico", () => {
    const { slices } = sliced();
    const survivors = slices.filter((_, i) => i !== 2);
    expect(checkVerbatim(slices, survivors, [2]).ok).toBe(true);
  });

  it("caza un cambio de TEXTO en una parte que no se tocaba", () => {
    const { slices } = sliced();
    const survivors = slices
      .filter((_, i) => i !== 2)
      .map((s, i) =>
        i === 0 ? { ...s, segment: { ...s.segment, text: "300Z1" } } : s,
      );
    const res = checkVerbatim(slices, survivors, [2]);
    expect(res.ok).toBe(false);
    expect(res.brokenAt).toEqual([1]); // 1-based, como lo ve el coach
  });

  it("caza un cambio de MATERIAL aunque el texto no cambie", () => {
    const { slices } = sliced();
    const survivors = slices
      .filter((_, i) => i !== 2)
      .map((s, i) => (i === 0 ? { ...s, segment: { ...s.segment, equipment: ["palas" as const] } } : s));
    expect(checkVerbatim(slices, survivors, [2]).ok).toBe(false);
  });

  it("caza un cambio en los PASOS aunque el metadato sea igual", () => {
    const { slices } = sliced();
    const survivors = slices
      .filter((_, i) => i !== 2)
      .map((s, i) =>
        i === 0
          ? { ...s, steps: [{ type: "interval" as const, distance_m: 999, target: { zone: "Z1" } }] }
          : s,
      );
    expect(checkVerbatim(slices, survivors, [2]).ok).toBe(false);
  });

  it("caza que hayan desaparecido partes de más", () => {
    const { slices } = sliced();
    const res = checkVerbatim(slices, [slices[0]], [2]);
    expect(res.ok).toBe(false);
    expect(res.detail).toMatch(/parte\(s\) intacta\(s\)/);
  });
});

describe("partFingerprint", () => {
  it("no depende del ORDEN del material", () => {
    const base = sliced().slices[0];
    const a: PartSlice = { ...base, segment: { ...base.segment, equipment: ["palas", "pull_buoy"] } };
    const b: PartSlice = { ...base, segment: { ...base.segment, equipment: ["pull_buoy", "palas"] } };
    expect(partFingerprint(a)).toBe(partFingerprint(b));
  });
});

/* -------------------------------------------------------------------------- */
/* I2 · Metros de la parte                                                     */
/* -------------------------------------------------------------------------- */

describe("I2 · checkPartMeters", () => {
  it("pasa si la parte nueva conserva los metros de la vieja", () => {
    expect(checkPartMeters({ beforeM: 800, afterM: 800, poolLengthM: 25 }).ok).toBe(true);
  });

  it("admite el redondeo a piscina dentro de la tolerancia", () => {
    expect(checkPartMeters({ beforeM: 800, afterM: 825, poolLengthM: 25 }).ok).toBe(true);
  });

  it("falla si se va de la tolerancia", () => {
    const c = checkPartMeters({ beforeM: 800, afterM: 1200, poolLengthM: 25 });
    expect(c.ok).toBe(false);
    expect(c.detail).toMatch(/1200 m/);
  });

  it("si el coach pide OTROS metros, manda su número y el invariante se marca relajado", () => {
    const c = checkPartMeters({ beforeM: 800, afterM: 1200, requestedMetersM: 1200, poolLengthM: 25 });
    expect(c.ok).toBe(true);
    expect(c.relaxed).toBe(true);
  });

  it("la tolerancia nunca baja de un largo", () => {
    expect(partMetersToleranceM(100, 25)).toBe(25);
    expect(partMetersToleranceM(100, 50)).toBe(50);
    expect(partMetersToleranceM(2000, 25)).toBe(100);
  });
});

/* -------------------------------------------------------------------------- */
/* I3 · Volumen de sesión — AVISA, no reescala                                 */
/* -------------------------------------------------------------------------- */

describe("I3 · checkSessionVolume", () => {
  it("dentro de rango no avisa", () => {
    const { check, warning } = checkSessionVolume({ totalM: 2424, levelN: 5 });
    expect(check.ok).toBe(true);
    expect(warning).toBeNull();
  });

  it("fuera de rango AVISA pero NO bloquea — manda la palabra del coach", () => {
    const { check, warning } = checkSessionVolume({ totalM: 6000, levelN: 3 });
    // ok:true a propósito: es un aviso, no una violación.
    expect(check.ok).toBe(true);
    expect(check.relaxed).toBe(true);
    expect(warning).toMatch(/AVISO DE VOLUMEN/);
    expect(warning).toMatch(/NO reescalo/);
  });

  it("distingue pasarse de quedarse corto", () => {
    expect(checkSessionVolume({ totalM: 200, levelN: 8 }).warning).toMatch(/por debajo/);
    expect(checkSessionVolume({ totalM: 9000, levelN: 2 }).warning).toMatch(/por encima/);
  });
});

/* -------------------------------------------------------------------------- */
/* I4 · Partes obsoletas — se REPORTAN, no se corrigen                         */
/* -------------------------------------------------------------------------- */

describe("I4 · detectStaleParts", () => {
  /** La misma sesión pero con el main ya cambiado a la zona `zone`. */
  function withMainZone(zone: string, mainText: string) {
    return sliceSegments(
      [SESSION[0], SESSION[1], { role: "main", text: mainText }, SESSION[3]],
      25,
    ).slices;
  }

  it("subir el main a Z4 deja obsoleto el calentamiento sin puente", () => {
    const slices = withMainZone("Z4", "8x100Z4 c/1'40");
    const stale = detectStaleParts({
      slices,
      editedIndex: 2,
      previousZone: "Z2",
      nextZone: "Z4",
    });
    const warm = stale.find((s) => s.role === "warmup");
    expect(warm).toBeTruthy();
    expect(warm!.reason).toMatch(/en frío/);
    expect(warm!.suggestion).toMatch(/puente/);
  });

  it("y también deja corta la vuelta a la calma", () => {
    const slices = withMainZone("Z4", "8x100Z4 c/1'40");
    const stale = detectStaleParts({ slices, editedIndex: 2, previousZone: "Z2", nextZone: "Z4" });
    const cool = stale.find((s) => s.role === "cooldown");
    expect(cool).toBeTruthy();
    expect(cool!.reason).toMatch(/200 m/);
    expect(cool!.suggestion).toMatch(/300 m/);
  });

  it("si el calentamiento YA prepara esa zona, no se marca obsoleto", () => {
    const slices = sliceSegments(
      [
        { role: "warmup", text: '300Z1 + 4x25Z4 r=20"' },
        { role: "main", text: "8x100Z4 c/1'40" },
        { role: "cooldown", text: "400Z1" },
      ],
      25,
    ).slices;
    const stale = detectStaleParts({ slices, editedIndex: 1, previousZone: "Z2", nextZone: "Z4" });
    expect(stale.find((s) => s.role === "warmup")).toBeUndefined();
  });

  it("cambiar la TÉCNICA no arrastra a nadie", () => {
    const { slices } = sliced();
    expect(
      detectStaleParts({ slices, editedIndex: 1, previousZone: "Z1", nextZone: "Z2" }),
    ).toEqual([]);
  });

  it("si la zona del main NO cambia, no hay nada obsoleto", () => {
    const { slices } = sliced();
    expect(
      detectStaleParts({ slices, editedIndex: 2, previousZone: "Z4", nextZone: "Z4" }),
    ).toEqual([]);
  });

  it("el aviso deja claro que NO se ha tocado nada", () => {
    const slices = withMainZone("Z4", "8x100Z4 c/1'40");
    const [first] = detectStaleParts({
      slices,
      editedIndex: 2,
      previousZone: "Z2",
      nextZone: "Z4",
    });
    const w = staleWarning(first);
    expect(w).toMatch(/No la he tocado/);
    expect(w).toMatch(/tu trabajo no se pisa/i);
    expect(w).toMatch(/Propuesta:/);
  });
});
