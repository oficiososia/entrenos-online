import { describe, expect, it } from "vitest";

import type { EstructuraGuardada } from "./cambios-de-bloques";
import { semanasDeLaTemporada } from "./temporada";
import {
  columnasVecinas,
  contenedoresQueTocanElMes,
  contenedoresVecinos,
  lunesDeLasVecinas,
  nombreDeBloqueVecino,
  type TemporadaVecina,
} from "./temporadas-vecinas";

const ABIERTO = { id: "p26", inicio: "2026-11-02", fin: "2027-01-31" };
const ANTES = { id: "p25", inicio: "2026-06-01", fin: "2026-11-01" };
const MAS_ANTES = { id: "p24", inicio: "2025-06-02", fin: "2025-10-26" };
const DESPUES = { id: "p27", inicio: "2027-11-01", fin: "2027-12-26" };

function vecina(id: string, semanas: Array<[string, string]>, bloques: Array<{ id: string; objetivo: string | null }>): TemporadaVecina {
  return {
    id,
    inicio: semanas[0]![0],
    fin: semanas[semanas.length - 1]![0],
    guardado: {
      inicio: semanas[0]![0],
      fin: semanas[semanas.length - 1]![0],
      bloques: bloques.map((b) => ({ id: b.id, inicio: "", fin: "", phase_code: null, objetivo: b.objetivo, horas: null, tipos: {} })),
      semanas: semanas.map(([lunes, bloque], k) => ({ id: `${id}-${k}`, lunes, mesocycle_id: bloque, microcycle_type: k === 0 ? "CARGA" : null, huecos: 0 })),
    } as unknown as EstructuraGuardada,
  };
}

describe("contenedoresVecinos", () => {
  it("el que acaba justo antes y el que empieza justo después; no los de más allá", () => {
    expect(contenedoresVecinos(ABIERTO, [MAS_ANTES, DESPUES, ANTES, ABIERTO]).map((c) => c.id)).toEqual(["p25", "p27"]);
  });

  it("sin otros, ninguno", () => {
    expect(contenedoresVecinos(ABIERTO, [ABIERTO])).toEqual([]);
  });
});

describe("contenedoresQueTocanElMes", () => {
  it("noviembre de 2026 abre con la semana del 26-oct: la temporada de antes también lo toca", () => {
    expect(contenedoresQueTocanElMes([ANTES, ABIERTO, DESPUES], "2026-11").map((c) => c.id)).toEqual(["p25", "p26"]);
  });

  it("un mes de en medio, solo el suyo", () => {
    expect(contenedoresQueTocanElMes([ANTES, ABIERTO], "2026-12").map((c) => c.id)).toEqual(["p26"]);
  });
});

describe("columnasVecinas", () => {
  const v = vecina(
    "p25",
    [
      ["2026-10-19", "m1"],
      ["2026-10-26", "m2"],
    ],
    [
      { id: "m1", objetivo: "Base" },
      { id: "m2", objetivo: null },
    ],
  );

  it("cada lunes, con su vecina, su bloque y su tipo", () => {
    const c = columnasVecinas([v]);
    expect(c.get("2026-10-19")).toEqual({ vecina: 0, bloque: 0, tipo: "CARGA" });
    expect(c.get("2026-10-26")).toEqual({ vecina: 0, bloque: 1, tipo: null });
    expect(c.has("2026-11-02")).toBe(false);
  });

  it("el nombre del bloque, como en el mapa", () => {
    expect(nombreDeBloqueVecino(v, 0)).toBe("Base");
    expect(nombreDeBloqueVecino(v, 1)).toBe("Bloque 2");
  });

  it("la tabla abarca también las semanas de la vecina de antes, sin bloque", () => {
    const semanas = semanasDeLaTemporada({
      semanasDelPlan: [{ lunes: "2026-11-02", bloque: 0 }],
      inicioDelPlan: "2026-11-02",
      carreras: [],
      semanasMinimas: 1,
      alcance: lunesDeLasVecinas([v]),
    });
    expect(semanas).toEqual([
      { lunes: "2026-10-19", bloque: null },
      { lunes: "2026-10-26", bloque: null },
      { lunes: "2026-11-02", bloque: 0 },
    ]);
  });
});
