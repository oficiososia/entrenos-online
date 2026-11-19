import { describe, expect, it } from "vitest";

import { pasadaEnSeco } from "./pasada-en-seco";
import { potenciasQueEntran, type EntrenosDeAtleta } from "./pasada-entrenos";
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
      potencias: 0,
      sesionesBorradas: 0,
      planificadasBorradas: 0,
      potenciasBorradas: 0,
      potenciasCompletadas: 0,
      recorridos: 0,
      recorridosBorrados: 0,
    });
    expect(Object.values(r).every((v) => typeof v === "number")).toBe(true);
  });

  it("la potencia de los .FIT sale de la MISMA cuenta que el botón (`potenciasQueEntran`); un atleta aún sin comprobar no suma", () => {
    const entrenos = (aGuardar: number): EntrenosDeAtleta => ({
      ficheros: aGuardar + 1,
      repetidos: 0,
      casan: aGuardar + 1,
      aGuardar,
      conPotenciaViva: 0,
      yaEstaban: 1,
      aCompletar: 2,
      sinPotencia: 0,
      sinCasar: 0,
    });
    const deCadaAtleta = [entrenos(12), null, entrenos(3)];
    const r = resumenDeLaPasada(pasadaEnSeco([]), deCadaAtleta);
    expect(r.potencias).toBe(15);
    expect(r.potenciasCompletadas).toBe(4);
    expect(r.potencias).toBe(potenciasQueEntran(deCadaAtleta));
    // Solo .FIT: ninguna fila del CSV, y la potencia apuntada igual.
    expect(r).toMatchObject({ ficheros: 0, hechas: 0, planificadas: 0, potenciasBorradas: 0 });
  });
});

describe("leerResumen — defensivo con lo que venga de la base", () => {
  it("lee un resumen guardado", () => {
    expect(leerResumen({ ...RESUMEN_VACIO, hechas: 12, ficheros: 2 })).toEqual({ ...RESUMEN_VACIO, hechas: 12, ficheros: 2 });
  });

  it("lee la potencia que apuntaron la pasada y «Deshacer»; una fila de antes, sin ellas, las lee 0 (la lista no pinta ceros)", () => {
    expect(leerResumen({ hechas: 3, potencias: 12, potenciasBorradas: 12 })).toMatchObject({ hechas: 3, potencias: 12, potenciasBorradas: 12 });
    expect(leerResumen({ hechas: 3, sesionesBorradas: 3 })).toMatchObject({ potencias: 0, potenciasBorradas: 0 });
  });

  it("lo que no tiene la forma (null, vacío, un array, texto): null, no un cero inventado", () => {
    for (const malo of [null, undefined, {}, [], "x", 3, { otra: 1 }, { hechas: "12" }]) {
      expect(leerResumen(malo), JSON.stringify(malo)).toBeNull();
    }
  });
});
