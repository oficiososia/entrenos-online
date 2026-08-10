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
