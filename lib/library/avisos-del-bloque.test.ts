import { describe, expect, it } from "vitest";

import { avisosDelBloque, tieneAlgoQueRevisar } from "@/lib/library/avisos-del-bloque";
import type { CatalogMapCell } from "@/lib/library/catalog-map";

function celda(o: Partial<CatalogMapCell>): CatalogMapCell {
  return {
    filledCount: 2,
    flatLevels: 0,
    peldanos: 4,
    colgadas: 0,
    provenance: { total: 4, notCoach: 0, unknown: 0 },
    ...o,
  } as CatalogMapCell;
}

describe("avisosDelBloque", () => {
  it("una escalera suya con variantes no tiene nada que revisar", () => {
    const c = celda({});
    expect(tieneAlgoQueRevisar(c)).toBe(false);
    expect(avisosDelBloque(c).map((a) => a.text)).toEqual(["4 peldaños"]);
  });
  it("sin variantes, o con peldaños de la IA, sí", () => {
    expect(tieneAlgoQueRevisar(celda({ flatLevels: 1 }))).toBe(true);
    expect(tieneAlgoQueRevisar(celda({ provenance: { total: 4, notCoach: 1, unknown: 1 } }))).toBe(true);
  });
  it("los «sin determinar» no se suman dos veces", () => {
    const a = avisosDelBloque(celda({ provenance: { total: 4, notCoach: 2, unknown: 1 } })).find((x) => x.key === "procedencia")!;
    expect(a.text).toBe("2 propuestos por la IA");
    expect(a.title).toContain("2 de 4 peldaños");
  });
});
