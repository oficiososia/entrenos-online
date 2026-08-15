import { describe, it, expect } from "vitest";

import { verificarColumna, MAX_VALORES_DISTINTOS, type NivelColumna } from "@/lib/workouts/verificar-columna";

/**
 * Los casos son COLUMNAS REALES del catálogo, no inventadas:
 *  - `Z3_MAQUINA` es la única columna que ha producido `generateColumnProposal`
 *    en natación (bloques 524-532, los diez con `source='llm_variation'`).
 *    Tiene que fallar, y por las tres reglas que viola.
 *  - `Z6_SUYA` y `Z7_SUYA` son escaleras suyas del catálogo. Tienen que pasar.
 */

const NADO = { discipline_code: "natacion" as const, zone_code: "Z3" };

/** La columna de máquina: rampa suave, dos mecánicas y recupero como dial. */
const Z3_MAQUINA: NivelColumna[] = [
  { level_n: 1, text: `6x100Z3 c/2'30"` },
  { level_n: 2, text: `7x100Z3 c/2'20"` },
  { level_n: 3, text: `8x100Z3 c/2'15"` },
  { level_n: 4, text: `9x100Z3 c/2'5"` },
  { level_n: 5, text: `10x100Z3 c/2'` },
  { level_n: 6, text: `10x100Z3 c/1'55"` },
  { level_n: 7, text: `11x100Z3 c/1'45"` },
  { level_n: 8, text: `12x100Z3 c/1'40"` },
  { level_n: 9, text: `13x100Z3 c/1'35"` },
  { level_n: 10, text: `14x100Z3 c/1'30"` },
];

/** Escalonada como él las escribe: pocos escalones que se repiten. */
const ESCALONADA_BUENA: NivelColumna[] = [
  { level_n: 1, text: `6x100Z3 r=20"` },
  { level_n: 2, text: `6x100Z3 r=20"` },
  { level_n: 3, text: `6x100Z3 r=20"` },
  { level_n: 4, text: `8x100Z3 r=20"` },
  { level_n: 5, text: `8x100Z3 r=20"` },
  { level_n: 6, text: `10x100Z3 r=20"` },
  { level_n: 7, text: `10x100Z3 r=20"` },
  { level_n: 8, text: `12x100Z3 r=20"` },
  { level_n: 9, text: `12x100Z3 r=20"` },
  { level_n: 10, text: `14x100Z3 r=20"` },
];

const reglas = (h: { regla: string }[]) => new Set(h.map((x) => x.regla));

describe("la columna que generó la máquina", () => {
  const v = verificarColumna(Z3_MAQUINA, NADO);

  it("caza la RAMPA SUAVE: 10 entrenos distintos en 10 niveles", () => {
    expect(v.valoresDistintos).toBe(10);
    expect(reglas(v.hallazgos)).toContain("escalonado");
  });

  it("caza el RECUPERO usado como dial de escalado", () => {
    expect(reglas(v.hallazgos)).toContain("recupero_como_dial");
    // Es la regla más repetida: la salida se mueve en casi todos los escalones.
    const n = v.hallazgos.filter((h) => h.regla === "recupero_como_dial").length;
    expect(n).toBeGreaterThanOrEqual(7);
  });

  it("mide el volumen de los diez niveles", () => {
    expect(v.volumenPorNivel.map((x) => x.volumen)).toEqual([
      600, 700, 800, 900, 1000, 1000, 1100, 1200, 1300, 1400,
    ]);
  });

  it("los hallazgos vienen en castellano y dicen qué niveles", () => {
    for (const h of v.hallazgos) {
      expect(h.niveles.length).toBeGreaterThan(0);
      expect(h.detalle.length).toBeGreaterThan(20);
    }
  });
});

describe("una columna escalonada como las suyas", () => {
  const v = verificarColumna(ESCALONADA_BUENA, NADO);

  it("pasa: pocos escalones que se repiten", () => {
    expect(v.valoresDistintos).toBeLessThanOrEqual(MAX_VALORES_DISTINTOS);
    expect(reglas(v.hallazgos)).not.toContain("escalonado");
  });

  it("no la acusa de mover el recupero — está quieto en toda la columna", () => {
    expect(reglas(v.hallazgos)).not.toContain("recupero_como_dial");
  });

  it("no la acusa de mover dos mecánicas: solo cambian las repeticiones", () => {
    expect(reglas(v.hallazgos)).not.toContain("una_mecanica_por_escalon");
  });
});

describe("las demás reglas", () => {
  it("caza las DOS mecánicas movidas en el mismo escalón", () => {
    const v = verificarColumna(
      [
        { level_n: 1, text: `8x100Z3 r=20"` },
        { level_n: 2, text: `6x200Z3 r=20"` }, // cambian reps Y pieza
      ],
      NADO,
    );
    expect(reglas(v.hallazgos)).toContain("una_mecanica_por_escalon");
  });

  it("caza una distancia que no se puede nadar", () => {
    const v = verificarColumna([{ level_n: 1, text: `4x180Z3 r=20"` }], NADO);
    const h = v.hallazgos.find((x) => x.regla === "piscina");
    expect(h).toBeDefined();
    expect(h!.detalle).toContain("4x180");
  });

  it("caza el volumen que BAJA al subir de nivel", () => {
    const v = verificarColumna(
      [
        { level_n: 5, text: `10x100Z3 r=20"` },
        { level_n: 6, text: `8x100Z3 r=20"` },
      ],
      NADO,
    );
    expect(reglas(v.hallazgos)).toContain("volumen_no_monotono");
  });

  it("no se queja de dos niveles con el MISMO entreno — es lo que su doctrina pide", () => {
    const v = verificarColumna(
      [
        { level_n: 1, text: `8x100Z3 r=20"` },
        { level_n: 2, text: `8x100Z3 r=20"` },
      ],
      NADO,
    );
    expect(v.hallazgos.filter((h) => h.regla !== "no_parsea")).toHaveLength(0);
  });

  it("el tope de escalones es un parámetro, no una constante escondida", () => {
    const estricto = verificarColumna(Z3_MAQUINA, { ...NADO, maxValoresDistintos: 4 });
    expect(reglas(estricto.hallazgos)).toContain("escalonado");
    const laxo = verificarColumna(Z3_MAQUINA, { ...NADO, maxValoresDistintos: 10 });
    expect(reglas(laxo.hallazgos)).not.toContain("escalonado");
  });
});
