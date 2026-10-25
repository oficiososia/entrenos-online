import { describe, expect, it } from "vitest";

import type { CatalogBlockRow } from "@/lib/periodization/resolve-catalog-workout";
import { ajusteDeSemana, coordenadaDeEntreno, resolverHueco, textoDeEscalera, type FilaDelIndice } from "./hueco";

/**
 * El hueco del grupo → el entreno de CADA atleta (D1, D7). `levelId` distinto
 * de `n` a propósito (100+n): obliga a traducir de verdad.
 */

const levelIdByN = new Map<number, number>(Array.from({ length: 10 }, (_, i) => [i + 1, 100 + i + 1]));
const nByLevelId = new Map<number, number>([...levelIdByN.entries()].map(([n, id]) => [id, n]));
const niveles = { levelIdByN, nByLevelId };
const FAM = "aaaaaaaa-0000-4000-8000-00000000000a";

function rung(workoutId: number, n: number, vi: number, extra: Partial<CatalogBlockRow> = {}): CatalogBlockRow {
  return {
    workoutId,
    disciplineId: 3,
    zoneId: 50,
    zoneCode: "Z5",
    objectiveId: 1,
    levelId: levelIdByN.get(n)!,
    estimatedTss: 50,
    variationIndex: vi,
    familyId: FAM,
    ...extra,
  };
}

// Series Z5 de carrera: N5 con 6 peldaños, N3 con 4, N8 con 6. Sin N1.
const INDEX: CatalogBlockRow[] = [
  ...[1, 2, 3, 4, 5, 6].map((vi) => rung(500 + vi, 5, vi)),
  ...[1, 2, 3, 4].map((vi) => rung(300 + vi, 3, vi)),
  ...[1, 2, 3, 4, 5, 6].map((vi) => rung(800 + vi, 8, vi)),
  rung(999, 5, 1, { familyId: null }),
];

const huecoSeries = {
  workoutId: 503,
  titulo: null,
  fijado: false,
  familyId: FAM,
  peldano: 3,
  nivelRef: 5,
};

describe("coordenadaDeEntreno", () => {
  it("sitúa el entreno de referencia en su escalera: familia, peldaño, total y nivel", () => {
    expect(coordenadaDeEntreno(INDEX, 503, niveles)).toMatchObject({
      familyId: FAM,
      peldano: 3,
      totalPeldanos: 6,
      nivel: 5,
      zona: "Z5",
    });
  });
  it("sin familia: sin peldaño", () => {
    expect(coordenadaDeEntreno(INDEX, 999, niveles)).toMatchObject({ familyId: null, peldano: null });
  });
  it("fuera del índice: null", () => {
    expect(coordenadaDeEntreno(INDEX, 12345, niveles)).toBeNull();
  });
});

describe("resolverHueco — cada atleta, SU nivel", () => {
  it("el mismo peldaño de la misma escalera en el nivel del atleta", () => {
    const r = resolverHueco({ hueco: huecoSeries, index: INDEX, niveles, nivelDelAtleta: 8, nivelPorDefecto: 6 });
    expect(r).toMatchObject({ workoutId: 803, nivel: 8, peldano: 3, totalPeldanos: 6, motivo: "su_nivel" });
  });

  it("mismo nivel que la referencia → el mismo entreno", () => {
    const r = resolverHueco({ hueco: huecoSeries, index: INDEX, niveles, nivelDelAtleta: 5, nivelPorDefecto: 6 });
    expect(r).toMatchObject({ workoutId: 503, motivo: "mismo_nivel", nota: null });
  });

  it("escalera más corta en su nivel: el último peldaño, y se dice", () => {
    const r = resolverHueco({
      hueco: { ...huecoSeries, peldano: 6, workoutId: 506 },
      index: INDEX,
      niveles,
      nivelDelAtleta: 3,
      nivelPorDefecto: 6,
    });
    expect(r.workoutId).toBe(304);
    expect(r.nota).toMatch(/4 peldaños/);
  });

  it("sin la escalera en su nivel: se queda el de referencia y se AVISA (nunca inventa)", () => {
    const r = resolverHueco({ hueco: huecoSeries, index: INDEX, niveles, nivelDelAtleta: 1, nivelPorDefecto: 6 });
    expect(r).toMatchObject({ workoutId: 503, motivo: "sin_equivalente" });
    expect(r.nota).toMatch(/N1/);
  });

  it("sin nivel declarado: usa el nivel por defecto que le pasan", () => {
    const r = resolverHueco({ hueco: huecoSeries, index: INDEX, niveles, nivelDelAtleta: null, nivelPorDefecto: 8 });
    expect(r.workoutId).toBe(803);
  });

  it("fijado: el mismo entreno para todos, sin mirar niveles", () => {
    const r = resolverHueco({
      hueco: { ...huecoSeries, fijado: true },
      index: INDEX,
      niveles,
      nivelDelAtleta: 8,
      nivelPorDefecto: 6,
    });
    expect(r).toMatchObject({ workoutId: 503, motivo: "fijado" });
  });

  it("texto libre: llega tal cual", () => {
    const r = resolverHueco({
      hueco: { workoutId: null, titulo: "Fuerza: sentadilla y peso muerto", fijado: false, familyId: null, peldano: null, nivelRef: null },
      index: INDEX,
      niveles,
      nivelDelAtleta: 8,
      nivelPorDefecto: 6,
    });
    expect(r).toMatchObject({ workoutId: null, titulo: "Fuerza: sentadilla y peso muerto", motivo: "texto" });
  });

  it("D7 · su semana es de descarga y la del grupo no: un peldaño menos, dicho", () => {
    const r = resolverHueco({
      hueco: huecoSeries,
      index: INDEX,
      niveles,
      nivelDelAtleta: 8,
      nivelPorDefecto: 6,
      ajuste: ajusteDeSemana(false, true),
    });
    expect(r.workoutId).toBe(802);
    expect(r.nota).toMatch(/descarga/);
  });

  it("D7 · nunca baja del primer peldaño", () => {
    const r = resolverHueco({
      hueco: { ...huecoSeries, peldano: 1, workoutId: 501 },
      index: INDEX,
      niveles,
      nivelDelAtleta: 8,
      nivelPorDefecto: 6,
      ajuste: -1,
    });
    expect(r.workoutId).toBe(801);
  });
});

describe("ajusteDeSemana / textoDeEscalera", () => {
  it("va igual que el grupo → 0; descarga suya → −1; descarga del grupo → +1", () => {
    expect(ajusteDeSemana(false, false)).toBe(0);
    expect(ajusteDeSemana(true, true)).toBe(0);
    expect(ajusteDeSemana(false, true)).toBe(-1);
    expect(ajusteDeSemana(true, false)).toBe(1);
  });
  it("«peldaño 3/6 · N5»", () => {
    expect(textoDeEscalera(3, 6, 5)).toBe("peldaño 3/6 · N5");
    expect(textoDeEscalera(null, 0, null)).toBeNull();
  });
});

describe("resolverHueco — una alternativa colgada elegida para el hueco", () => {
  // La raíz (N5, la que guarda el hueco) cuelga de la escalera; las de N3 y N8, de la raíz.
  const colgada = (workoutId: number, n: number): FilaDelIndice => ({ ...rung(workoutId, n, 0), variationIndex: null, colgadaDe: 7005 });
  const CON_COLGADAS: FilaDelIndice[] = [...INDEX, colgada(7005, 5), colgada(7003, 3), colgada(7008, 8)];
  const huecoColgado = { workoutId: 7005, titulo: null, fijado: false, familyId: FAM, peldano: null, nivelRef: 5 };

  it("cada atleta recibe la colgada de SU nivel", () => {
    expect(resolverHueco({ hueco: huecoColgado, index: CON_COLGADAS, niveles, nivelDelAtleta: 8, nivelPorDefecto: 6 })).toMatchObject({
      workoutId: 7008,
      nivel: 8,
      peldano: null,
      motivo: "su_nivel",
    });
    expect(resolverHueco({ hueco: huecoColgado, index: CON_COLGADAS, niveles, nivelDelAtleta: 5, nivelPorDefecto: 6 })).toMatchObject({
      workoutId: 7005,
      motivo: "mismo_nivel",
    });
  });
  it("sin la de su nivel: la de referencia, y lo dice", () => {
    const r = resolverHueco({ hueco: huecoColgado, index: CON_COLGADAS, niveles, nivelDelAtleta: 1, nivelPorDefecto: 6 });
    expect(r).toMatchObject({ workoutId: 7005, motivo: "sin_equivalente" });
    expect(r.nota).toMatch(/N1/);
  });
  it("las colgadas nunca entran en la escalera", () => {
    expect(coordenadaDeEntreno(CON_COLGADAS, 503, niveles)).toMatchObject({ peldano: 3, totalPeldanos: 6 });
  });
  it("con su ciclo propio no baja de peldaño (no hay escalera) y lo dice", () => {
    const r = resolverHueco({ hueco: huecoColgado, index: CON_COLGADAS, niveles, nivelDelAtleta: 3, nivelPorDefecto: 6, ajuste: -1 });
    expect(r.workoutId).toBe(7003);
    expect(r.nota).toMatch(/sin escalera/);
  });
});
