import { describe, expect, it } from "vitest";

import { entrenosDelPegado, queHace, type EntrenoDelLote } from "./varios";
import type { PeldanoDelNivel } from "./peldanos-del-nivel";

const csv = (filas: Array<[string, string, string]>) =>
  [
    `"Title","WorkoutType","WorkoutDescription","PlannedDuration","WorkoutDay"`,
    ...filas.map(([t, tipo, d]) => [t, tipo, d, "1", "2026-08-17"].map((s) => `"${s.replace(/"/g, '""')}"`).join(",")),
  ].join("\n");

const p = (indice: number, texto: string, extra: Partial<PeldanoDelNivel> = {}): PeldanoDelNivel => ({
  workout_id: 100 + indice,
  indice,
  texto,
  suyo: true,
  en_uso: false,
  candado: false,
  ...extra,
});

describe("varios entrenos pegados: dónde va cada uno y qué hace", () => {
  const pegado = csv([
    ["10N.3-Z6.D.A", "Bike", `13x1’30 cuesta 5-7%PZ6 r’=1’30PZ2`],
    ["10N.TOP-Z6.D.A", "Bike", `10x1’ PZ6 r’=1’PZ2`],
    ["Rodaje suave", "Run", "40' Z2"],
  ]);
  const lote = entrenosDelPegado(pegado, null);

  it("cada entreno con su sitio del título, su principal y lo que le falta", () => {
    expect(lote).toHaveLength(3);
    expect(lote[0]).toMatchObject({ disciplina: "ciclismo", zona: "Z6", objetivo: "desarrollo_activar", nivel: 10, peldano: 3 });
    expect(lote[0]!.principal).toBeTruthy();
    expect(lote[0]!.falta).toEqual([]);
    expect(lote[2]!.falta).toContain("Falta el nivel.");
  });

  it("nuevo, sustituye, duplicado y por revisar", () => {
    const nivel = [p(1, "6x2’ PZ6 r’=2’PZ2"), p(2, lote[1]!.principal!)];
    expect(queHace(lote[0]!, nivel)).toMatchObject({ que: "nuevo", destino: "nuevo", motivo: "Añadir como #3." });
    expect(queHace(lote[0]!, [...nivel, p(3, "4x4’ PZ6 r’=2’PZ2")])).toMatchObject({ que: "sustituye", destino: 3 });
    expect(queHace(lote[1]!, nivel)).toMatchObject({ que: "duplicado", motivo: "Ya está en N10 como #2." });
    expect(queHace(lote[2]!, [])).toMatchObject({ que: "por_revisar", destino: null });
  });

  it("el candado y el nivel lleno van a revisar; repetido en lo pegado es duplicado", () => {
    expect(queHace(lote[0]!, [p(3, "otro", { candado: true })]).que).toBe("por_revisar");
    const lleno = Array.from({ length: 10 }, (_, k) => p(k + 1, `${k + 2}x1’ PZ6 r’=1’PZ2`));
    const sinPeldano: EntrenoDelLote = { ...lote[0]!, peldano: null };
    expect(queHace(sinPeldano, lleno)).toMatchObject({ que: "por_revisar", motivo: "N10 está lleno: ábrelo para elegir cuál sustituir." });
    expect(queHace(sinPeldano, [], [{ ...sinPeldano, indice: 0 }]).que).toBe("duplicado");
  });
});
