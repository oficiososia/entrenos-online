import { describe, expect, it } from "vitest";

import { pasadaEnSeco } from "./pasada-en-seco";
import { leerFilasDeTp } from "./filas";
import { leerResumen, resumenDeLaPasada, RESUMEN_VACIO } from "./resumen";

const csv = [
  "Title,WorkoutType,WorkoutDescription,PlannedDuration,TimeTotalInHours,WorkoutDay",
  "Rodaje,Run,,1,1.0,2025-10-01",
  "Rodaje,Run,,1,1.0,2025-10-01",
  "Plan,Bike,Fácil,2,,2025-10-02",
].join("\n");

describe("resumenDeLaPasada", () => {
  it("suma las cifras de las tarjetas y cuenta los ficheros sin atleta; solo números", () => {
    const leido = leerFilasDeTp(csv);
    if (!leido.ok) throw new Error(leido.error);
    const pasada = pasadaEnSeco([
      { nombre: "a.zip", atletaRef: "r1", filas: leido.filas },
      { nombre: "b.zip", atletaRef: "r1", filas: leido.filas },
      { nombre: "c.zip", atletaRef: null, filas: leido.filas },
    ]);
    const r = resumenDeLaPasada(pasada);
    expect(r).toEqual({
      ficheros: 2,
      atletasConFicheros: 1,
      filasUnicas: 3,
      hechas: 2,
      planificadas: 3,
      temporadas: 1,
      repetidas: 3,
      sinAsignar: 1,
      yaEstaban: 0,
      fundidas: 0,
      solas: 0,
      sesionesBorradas: 0,
      planificadasBorradas: 0,
    });
    expect(Object.values(r).every((v) => typeof v === "number")).toBe(true);
  });
});

describe("leerResumen — defensivo con lo que venga de la base", () => {
  it("lee un resumen guardado", () => {
    expect(leerResumen({ ...RESUMEN_VACIO, hechas: 12, ficheros: 2 })).toEqual({ ...RESUMEN_VACIO, hechas: 12, ficheros: 2 });
  });

  it("lo que no tiene la forma (null, vacío, un array, texto): null, no un cero inventado", () => {
    for (const malo of [null, undefined, {}, [], "x", 3, { otra: 1 }, { hechas: "12" }]) {
      expect(leerResumen(malo), JSON.stringify(malo)).toBeNull();
    }
  });
});
