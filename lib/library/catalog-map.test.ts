import { describe, it, expect } from "vitest";

import {
  buildCatalogMap,
  catalogMapCoverage,
  catalogMapKey,
  missingLevelRanges,
  formatMissingLevels,
} from "@/lib/library/catalog-map";
import { SCAFFOLD_OBJECTIVES } from "@/lib/library/catalog-scaffold";
import type { CatalogSheetRow } from "@/lib/library/queries";

const ACTIVAR = SCAFFOLD_OBJECTIVES[0]!.code;
const HABILIDAD = SCAFFOLD_OBJECTIVES[1]!.code;

interface RowOverrides {
  zone?: string;
  obj?: string;
  level: number;
  name?: string | null;
  peldanos?: string[];
  /** `workouts.source` de cada peldaño, en el mismo orden que `peldanos`. */
  sources?: Array<string | null>;
  colgadas?: number;
  meters?: number | null;
  hardness?: number | null;
}

/** Fila mínima de la hoja — solo lo que el mapa mira. */
function row(o: RowOverrides): CatalogSheetRow {
  const texts = o.peldanos ?? ["4×100 Z2"];
  return {
    id: o.level * 100,
    zone_code: o.zone ?? "Z2",
    zone_order: 2,
    parent_code: "desarrollo",
    obj_code: o.obj ?? ACTIVAR,
    obj_name: "Activar y recuperar",
    obj_order: 1,
    level_n: o.level,
    name: o.name === undefined ? null : o.name,
    description: texts[0] ?? null,
    peldanos: texts.map((text, i) => ({
      id: i + 1,
      idx: i + 1,
      text,
      source: o.sources ? (o.sources[i] ?? null) : "coach_authored",
      peldano_locked: false,
    })),
    colgadas: Array.from({ length: o.colgadas ?? 0 }, (_, i) => ({
      id: 900 + i,
    })),
    target_volume_meters: o.meters ?? null,
    target_duration_seconds: null,
    zone_volume_seconds: null,
    zone_volume_meters: o.meters ?? null,
    ladder_count: texts.length,
    family_id: null,
    level_locked: false,
    progression_mechanic: null,
    hardness_span: o.hardness ?? null,
  } as unknown as CatalogSheetRow;
}

describe("buildCatalogMap — el scaffold completo", () => {
  it("devuelve siempre las 40 coordenadas, llenas o vacías", () => {
    const cells = buildCatalogMap([]);
    expect(cells).toHaveLength(40);
    expect(cells.every((c) => c.filledCount === 0)).toBe(true);
  });

  it("no mezcla objetivos distintos de la misma zona", () => {
    const cells = buildCatalogMap([
      row({ level: 5, obj: ACTIVAR }),
      row({ level: 7, obj: HABILIDAD }),
    ]);
    const activar = cells.find((c) => c.key === catalogMapKey("Z2", ACTIVAR))!;
    const habilidad = cells.find((c) => c.key === catalogMapKey("Z2", HABILIDAD))!;

    expect(activar.filled[4]).toBe(true); // N5
    expect(activar.filled[6]).toBe(false); // N7 es de la otra
    expect(habilidad.filled[6]).toBe(true);
    expect(habilidad.filledCount).toBe(1);
  });
});

describe("buildCatalogMap — los 10 puntos de la celda", () => {
  it("marca el nivel exacto: N1 en el índice 0, N10 en el 9", () => {
    const cells = buildCatalogMap([row({ level: 1 }), row({ level: 10 })]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z2", ACTIVAR))!;
    expect(cell.filled[0]).toBe(true);
    expect(cell.filled[9]).toBe(true);
    expect(cell.filledCount).toBe(2);
  });

  it("el rango va del nivel más bajo al más alto que EXISTEN, no N1→N10", () => {
    const cells = buildCatalogMap([
      row({ level: 6, meters: 2000 }),
      row({ level: 3, meters: 1200 }),
      row({ level: 9, meters: 3000 }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z2", ACTIVAR))!;
    expect(cell.low?.level_n).toBe(3);
    expect(cell.high?.level_n).toBe(9);
    expect(cell.low?.zone_volume_meters).toBe(1200);
    expect(cell.high?.zone_volume_meters).toBe(3000);
  });

  it("celda vacía: sin extremos y sin nombre", () => {
    const cell = buildCatalogMap([])[0]!;
    expect(cell.low).toBeNull();
    expect(cell.high).toBeNull();
    expect(cell.name).toBeNull();
  });
});

describe("buildCatalogMap — el nombre lo pone el canónico", () => {
  it("gana el nivel más alto con nombre (la doctrina ata los 10 al canónico)", () => {
    const cells = buildCatalogMap([
      row({ level: 2, name: "Suave de piernas" }),
      row({ level: 10, name: "Activación larga" }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z2", ACTIVAR))!;
    expect(cell.name).toBe("Activación larga");
  });

  it("cae al nivel más alto que SÍ tenga nombre si el canónico no lo trae", () => {
    const cells = buildCatalogMap([
      row({ level: 4, name: "Suave de piernas" }),
      row({ level: 10, name: null }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z2", ACTIVAR))!;
    expect(cell.name).toBe("Suave de piernas");
  });

  it("un nombre en blanco no cuenta como nombre", () => {
    const cells = buildCatalogMap([
      row({ level: 3, name: "Técnica de brazos" }),
      row({ level: 8, name: "   " }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z2", ACTIVAR))!;
    expect(cell.name).toBe("Técnica de brazos");
  });
});

describe("buildCatalogMap — variantes y escaleras planas", () => {
  it("suma los peldaños de todos los niveles", () => {
    const cells = buildCatalogMap([
      row({ level: 1, peldanos: ["4×100 Z2", "5×100 Z2", "6×100 Z2"] }),
      row({ level: 2, peldanos: ["8×100 Z2", "9×100 Z2"] }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z2", ACTIVAR))!;
    expect(cell.peldanos).toBe(5);
  });

  it("cuenta como PLANO el nivel de un solo peldaño y el de peldaños idénticos", () => {
    const cells = buildCatalogMap([
      row({ level: 1, peldanos: ["4×100 Z2"] }),
      row({ level: 2, peldanos: ["8×100 Z2", "8×100 Z2"] }),
      row({ level: 3, peldanos: ["8×100 Z2", "10×100 Z2"] }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z2", ACTIVAR))!;
    expect(cell.flatLevels).toBe(2);
  });

  it("suma las colgadas de toda la agrupación", () => {
    const cells = buildCatalogMap([
      row({ level: 1, colgadas: 2 }),
      row({ level: 6, colgadas: 1 }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z2", ACTIVAR))!;
    expect(cell.colgadas).toBe(3);
  });

  it("la dureza sale del canónico, no del primer nivel que la traiga", () => {
    const cells = buildCatalogMap([
      row({ level: 2, hardness: 0.1 }),
      row({ level: 9, hardness: 0.7 }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z2", ACTIVAR))!;
    expect(cell.hardnessSpan).toBe(0.7);
  });
});

describe("catalogMapCoverage — los dos contadores", () => {
  it("cuenta coordenadas y peldaños de nivel por separado", () => {
    const cells = buildCatalogMap([
      row({ level: 1, obj: ACTIVAR }),
      row({ level: 2, obj: ACTIVAR }),
      row({ level: 5, obj: HABILIDAD }),
    ]);
    expect(catalogMapCoverage(cells)).toEqual({
      coordsFilled: 2,
      coordsTotal: 40,
      levelsFilled: 3,
      levelsTotal: 400,
    });
  });
});

describe("missingLevelRanges — dónde está el hueco", () => {
  const filledFrom = (levels: number[]) => ({
    filled: Array.from({ length: 10 }, (_, i) => levels.includes(i + 1)),
  });

  it("agrupa huecos consecutivos en un tramo", () => {
    expect(missingLevelRanges(filledFrom([4, 5, 6, 7, 8, 9, 10]))).toEqual([[1, 3]]);
  });

  it("separa tramos no contiguos", () => {
    expect(missingLevelRanges(filledFrom([1, 2, 3, 4, 5, 6, 8, 9, 10]))).toEqual([
      [7, 7],
    ]);
    expect(missingLevelRanges(filledFrom([4, 5, 6, 8, 9]))).toEqual([
      [1, 3],
      [7, 7],
      [10, 10],
    ]);
  });

  it("escalera completa = sin huecos", () => {
    expect(missingLevelRanges(filledFrom([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]))).toEqual([]);
  });

  it("lo dice en lenguaje del coach", () => {
    expect(formatMissingLevels([[1, 3], [7, 7]])).toBe("N1–N3 · N7");
    expect(formatMissingLevels([])).toBe("");
  });
});

/* -------------------------------------------------------------------------- */
/* Procedencia agregada                                                        */
/* -------------------------------------------------------------------------- */

describe("buildCatalogMap — procedencia de la celda", () => {
  it("una celda enteramente suya no levanta ninguna bandera", () => {
    const cells = buildCatalogMap([
      row({ level: 5, sources: ["coach_authored", "coach_imported", "coach_dictated"], peldanos: ["a", "b", "c"] }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z2", ACTIVAR))!;
    expect(cell.provenance).toEqual({ total: 3, notCoach: 0, unknown: 0 });
  });

  it("cuenta como NO suyo lo generado, y como suyo lo que él guardó tal cual", () => {
    // Su decisión del 15-oct: `coach_approved` (guardado sin tocar) es SUYO.
    const cells = buildCatalogMap([
      row({ level: 5, peldanos: ["a", "b", "c"], sources: ["coach_authored", "machine_generated", "coach_approved"] }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z2", ACTIVAR))!;
    expect(cell.provenance).toEqual({ total: 3, notCoach: 1, unknown: 0 });
  });

  it("`source` NULL cuenta como desconocido, no como suyo", () => {
    // La regresión de fondo: 90 filas sembradas por una migración pasaban por
    // del entrenador solo porque su `source` era NULL.
    const cells = buildCatalogMap([
      row({ level: 5, peldanos: ["a", "b"], sources: [null, "coach_authored"] }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z2", ACTIVAR))!;
    expect(cell.provenance).toEqual({ total: 2, notCoach: 1, unknown: 1 });
  });

  it("traduce el vocabulario heredado al agregar", () => {
    const cells = buildCatalogMap([
      row({ level: 5, peldanos: ["a", "b"], sources: ["llm_variation", "coach"] }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z2", ACTIVAR))!;
    // 'coach' heredado = coach_imported (suyo); 'llm_variation' = máquina.
    expect(cell.provenance).toEqual({ total: 2, notCoach: 1, unknown: 0 });
  });

  it("suma los peldaños de TODOS los niveles de la coordenada", () => {
    const cells = buildCatalogMap([
      row({ level: 3, peldanos: ["a"], sources: ["machine_generated"] }),
      row({ level: 8, peldanos: ["b", "c"], sources: ["coach_authored", null] }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z2", ACTIVAR))!;
    expect(cell.provenance).toEqual({ total: 3, notCoach: 2, unknown: 1 });
  });
});

/* -------------------------------------------------------------------------- */
/* Cascarones: fila sin un solo peldaño                                        */
/* -------------------------------------------------------------------------- */

describe("buildCatalogMap — un nivel SIN peldaños es un hueco, no un nivel lleno", () => {
  /* La avería que esto cierra (2026-08-30): `filled[i] = true` con que
     existiera la fila. Natación·Z5·activar tiene sus 10 filas y CERO peldaños
     —medido con `count(*)`: 26 cascarones en natación y 1 en ciclismo— y la
     barra del mapa lucía 10/10 llena mientras la hoja, dos clics más allá,
     ponía «· 0 peldaños» en cada casilla. */

  it("no marca el nivel ni lo cuenta", () => {
    const cells = buildCatalogMap([
      row({ zone: "Z5", level: 1, peldanos: [] }),
      row({ zone: "Z5", level: 2, peldanos: [] }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z5", ACTIVAR))!;
    expect(cell.filledCount).toBe(0);
    expect(cell.filled.some(Boolean)).toBe(false);
    expect(cell.peldanos).toBe(0);
  });

  it("la coordenada entera de cascarones NO suma en la cobertura", () => {
    const cells = buildCatalogMap(
      Array.from({ length: 10 }, (_, i) =>
        row({ zone: "Z5", level: i + 1, peldanos: [] }),
      ),
    );
    const cobertura = catalogMapCoverage(cells);
    expect(cobertura.coordsFilled).toBe(0);
    expect(cobertura.levelsFilled).toBe(0);
  });

  it("un cascarón entre niveles llenos sale como HUECO de la escalera", () => {
    const cells = buildCatalogMap([
      row({ zone: "Z5", level: 1, peldanos: ["1000 Z5"] }),
      row({ zone: "Z5", level: 2, peldanos: [] }),
      row({ zone: "Z5", level: 3, peldanos: ["1200 Z5"] }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z5", ACTIVAR))!;
    expect(cell.filledCount).toBe(2);
    expect(formatMissingLevels(missingLevelRanges(cell))).toBe("N2 · N4–N10");
  });

  it("un cascarón NO es una «escalera plana»: no hay escalera que juzgar", () => {
    // `summarizeLadder` devuelve `isDegenerate: true` con cero peldaños, y de
    // ahí salía el aviso rojo «sin variantes» sobre una coordenada vacía.
    const cells = buildCatalogMap([
      row({ zone: "Z5", level: 1, peldanos: [] }),
      row({ zone: "Z5", level: 2, peldanos: ["1000 Z5", "1200 Z5"] }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z5", ACTIVAR))!;
    expect(cell.flatLevels).toBe(0);
  });

  it("el extremo del arco no puede ser un nivel vacío", () => {
    const cells = buildCatalogMap([
      row({ zone: "Z5", level: 1, peldanos: ["1000 Z5"], meters: 1000 }),
      row({ zone: "Z5", level: 9, peldanos: [], meters: null }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z5", ACTIVAR))!;
    expect(cell.low?.level_n).toBe(1);
    expect(cell.high?.level_n).toBe(1);
  });
});

/* -------------------------------------------------------------------------- */
/* La MUESTRA — su notación, que es lo que el mapa no enseñaba                 */
/* -------------------------------------------------------------------------- */

describe("buildCatalogMap — la muestra del nivel canónico", () => {
  it("es el arco del PRIMER al ÚLTIMO peldaño, en su notación cruda", () => {
    const cells = buildCatalogMap([
      row({
        zone: "Z6",
        level: 10,
        peldanos: ['14x50/30" Z6', '10x75/45" Z6', '7x200/90"Z6'],
      }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z6", ACTIVAR))!;
    expect(cell.muestra?.texto).toBe('14x50/30" Z6 → 7x200/90"Z6');
    expect(cell.muestra?.nivel).toBe(10);
    expect(cell.muestra?.peldanos).toBe(3);
    expect(cell.muestra?.plana).toBe(false);
  });

  it("sin progresión (un solo peldaño) dice el texto UNA vez, sin flecha", () => {
    const cells = buildCatalogMap([
      row({ zone: "Z1", level: 10, peldanos: ["3000m continuo Z1"] }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z1", ACTIVAR))!;
    expect(cell.muestra?.texto).toBe("3000m continuo Z1");
    expect(cell.muestra?.plana).toBe(true);
  });

  it("con todos los peldaños iguales tampoco dibuja flecha: no progresa", () => {
    // Es la misma lectura que el aviso «peldaños repetidos». Si se calculara
    // aparte, la muestra podría pintar `X → X` al lado de un aviso que dice
    // que la escalera es plana.
    const cells = buildCatalogMap([
      row({ zone: "Z1", level: 10, peldanos: ["2000 Z1", "2000 Z1", "2000 Z1"] }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z1", ACTIVAR))!;
    expect(cell.muestra?.texto).toBe("2000 Z1");
    expect(cell.muestra?.plana).toBe(true);
  });

  it("sale del nivel MÁS ALTO con contenido, no del más alto a secas", () => {
    // Misma regla que el nombre y la dureza: un cascarón (N10 sin peldaños) no
    // le presta nada a la celda, tampoco la muestra.
    const cells = buildCatalogMap([
      row({ zone: "Z4", level: 3, peldanos: ["400 Z4"] }),
      row({ zone: "Z4", level: 7, peldanos: ["800 Z4", "1200 Z4"] }),
      row({ zone: "Z4", level: 10, peldanos: [] }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z4", ACTIVAR))!;
    expect(cell.muestra?.nivel).toBe(7);
    expect(cell.muestra?.texto).toBe("800 Z4 → 1200 Z4");
  });

  it("una coordenada vacía no tiene muestra", () => {
    const cells = buildCatalogMap([]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z2", HABILIDAD))!;
    expect(cell.muestra).toBeNull();
  });

  it("un peldaño de 76 caracteres —el más largo del catálogo— viaja entero", () => {
    // Medido el 2026-09-21 sobre los 3.416 peldaños: mediana 23 caracteres,
    // máximo 76. El recorte es cosa de la pantalla (`truncate` + `title`), no
    // del dato: aquí no se corta nada.
    const largo =
      "10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1’all out";
    expect(largo.length).toBe(76);
    const cells = buildCatalogMap([
      row({ zone: "Z6", level: 10, peldanos: [largo] }),
    ]);
    const cell = cells.find((c) => c.key === catalogMapKey("Z6", ACTIVAR))!;
    expect(cell.muestra?.texto).toBe(largo);
  });
});
