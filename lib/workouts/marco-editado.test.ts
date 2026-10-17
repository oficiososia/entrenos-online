import { describe, expect, it } from "vitest";

import {
  leerMarcoEditado,
  marcoSiDifiere,
  mismoMarco,
  piezasDelMarco,
  sesionConMarco,
} from "@/lib/workouts/marco-editado";

const MARCO = { antes: ["30’ Z1-Z2", "20’ progresivo"], despues: ["30’ Z1-Z2", "10’ Z1"] };

describe("el marco editado", () => {
  it("se lee solo con su forma; lo demás es «sin marco editado»", () => {
    expect(leerMarcoEditado(MARCO)).toEqual(MARCO);
    expect(leerMarcoEditado(null)).toBeNull();
    expect(leerMarcoEditado(undefined)).toBeNull();
    expect(leerMarcoEditado({ antes: "30’ Z1-Z2", despues: [] })).toBeNull();
    expect(leerMarcoEditado({ antes: [""], despues: [] })).toBeNull();
    expect(leerMarcoEditado({ antes: [], despues: [], principal: "x" })).toBeNull();
  });

  it("solo se guarda si difiere del calculado (espacios, vacías y comillas aparte)", () => {
    expect(marcoSiDifiere({ antes: [" 30' Z1-Z2", "", "20’ progresivo"], despues: MARCO.despues }, MARCO)).toBeNull();
    expect(marcoSiDifiere({ antes: ["25’ Z1-Z2", "20’ progresivo"], despues: MARCO.despues }, MARCO)).toEqual({
      antes: ["25’ Z1-Z2", "20’ progresivo"],
      despues: MARCO.despues,
    });
    expect(mismoMarco(MARCO, { ...MARCO })).toBe(true);
    expect(mismoMarco(MARCO, null)).toBe(false);
    expect(mismoMarco(null, undefined)).toBe(true);
  });

  it("la sesión es su antes + la principal de SU nivel + su después", () => {
    expect(sesionConMarco(MARCO, "2x6' PZ4 r=4' PZ1")).toEqual(["30’ Z1-Z2", "20’ progresivo", "2x6' PZ4 r=4' PZ1", "30’ Z1-Z2", "10’ Z1"]);
    expect(sesionConMarco(MARCO, "3x6' PZ4 r=4' PZ1")[2]).toBe("3x6' PZ4 r=4' PZ1");
    expect(piezasDelMarco(MARCO)).toEqual({ antes: "30’ Z1-Z2\n20’ progresivo", despues: "30’ Z1-Z2\n10’ Z1" });
    expect(piezasDelMarco({ antes: [], despues: ["10’ Z1"] })).toEqual({ antes: null, despues: "10’ Z1" });
  });
});
