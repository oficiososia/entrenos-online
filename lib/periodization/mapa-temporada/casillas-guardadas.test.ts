import { describe, expect, it } from "vitest";

import { casillasAFilas, conLaPrimeraZona, filasACasillas, usaColumnasNuevas, usaVariasZonas } from "./casillas-guardadas";
import type { TiposDeBloque } from "./tipos";

describe("la casilla de cada deporte ↔ mesocycle_discipline_intent", () => {
  it("todo en blanco y sin notas = cero filas; y cero filas = todo en blanco", () => {
    expect(casillasAFilas("m1", {})).toEqual([]);
    expect(filasACasillas([])).toEqual({});
  });

  it("si algo se escribe, una fila por deporte que entra; el que no entra no tiene fila", () => {
    const tipos: TiposDeBloque = {
      natacion: { zona_foco: "Z4", carga: "sin_carga", nota: "solo técnica" },
      carrera: { fase: "especifico", zona_foco: "Z5" },
      gimnasio: null,
    };
    const filas = casillasAFilas("m1", tipos);
    expect(filas.map((f) => f.discipline_code)).toEqual(["natacion", "ciclismo", "carrera"]);
    expect(filas[0]).toEqual({
      mesocycle_id: "m1",
      discipline_code: "natacion",
      intent_text: "solo técnica",
      phase_code: null,
      focus_zone: "Z4",
      load_mode: "sin_carga",
    });
    expect(filas[1]).toMatchObject({ discipline_code: "ciclismo", intent_text: null, phase_code: null, focus_zone: null, load_mode: null });
    expect(usaColumnasNuevas(filas)).toBe(true);
  });

  it("ida y vuelta: lo que se lee es lo que se escribió (en blanco, a mano y no entra)", () => {
    const tipos: TiposDeBloque = {
      natacion: { fase: null, zona_foco: "Z4", carga: "sin_carga", nota: null },
      ciclismo: null,
      gimnasio: { fase: "mxs", nota: "2 días" },
    };
    const vuelta = filasACasillas(casillasAFilas("m1", tipos));
    expect(vuelta.natacion).toEqual({ fase: null, zona_foco: "Z4", carga: "sin_carga", nota: null });
    expect(vuelta.ciclismo).toBeNull();
    expect("carrera" in vuelta).toBe(false); // en blanco
    expect(vuelta.gimnasio).toEqual({ fase: "mxs", nota: "2 días" });
  });

  it("varias zonas de foco: «Z5,Z7» en la columna, y de vuelta la lista", () => {
    const filas = casillasAFilas("m1", { carrera: { fase: "base", zona_foco: ["Z7", "Z5"] } });
    const carrera = filas.find((f) => f.discipline_code === "carrera")!;
    expect(carrera.focus_zone).toBe("Z5,Z7");
    expect(usaVariasZonas(filas)).toBe(true);
    expect(filasACasillas(filas).carrera).toEqual({ fase: "base", zona_foco: ["Z5", "Z7"], carga: null, nota: null });
    // Sin la migración 20261017120000: la primera zona.
    expect(conLaPrimeraZona(filas).find((f) => f.discipline_code === "carrera")!.focus_zone).toBe("Z5");
    expect(usaVariasZonas(casillasAFilas("m1", { carrera: { zona_foco: "Z5" } }))).toBe(false);
  });

  it("solo una nota (sin la migración nueva) también se guarda y se lee", () => {
    const filas = casillasAFilas("m1", { carrera: { nota: "en pista" } });
    expect(usaColumnasNuevas(filas)).toBe(false);
    const leidas = filasACasillas(filas.map(({ mesocycle_id, discipline_code, intent_text }) => ({ mesocycle_id, discipline_code, intent_text })));
    expect(leidas.carrera).toEqual({ fase: null, zona_foco: null, carga: null, nota: "en pista" });
    expect("natacion" in leidas).toBe(false);
  });

  it("valores raros de BD no se cuelan: se leen como vacíos", () => {
    const t = filasACasillas([
      { mesocycle_id: "m1", discipline_code: "carrera", phase_code: "volumen", focus_zone: "Z9", load_mode: "mucho" },
      { mesocycle_id: "m1", discipline_code: "gimnasio", phase_code: "especifico" },
    ]);
    expect("carrera" in t).toBe(false);
    expect("gimnasio" in t).toBe(false);
    expect(t.natacion).toBeNull();
  });
});
