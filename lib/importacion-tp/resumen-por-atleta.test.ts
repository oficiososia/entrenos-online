import { describe, expect, it } from "vitest";

import { vacioDe } from "./guardar-en-orden";
import { resumenPorAtleta, totalDelResumen } from "./resumen-por-atleta";

const ana = {
  ...vacioDe({ atletaId: "a1", nombre: "Ana Muestra", nuevo: false, llamadas: [], duplicadas: 2 }),
  guardadas: 10,
  yaEstaban: 4,
  planificadas: 6,
  planificadasYaEstaban: 1,
};
const mario = { ...vacioDe({ atletaId: "a2", nombre: "Mario Ortiz", nuevo: true, llamadas: [] }), guardadas: 3 };

describe("resumenPorAtleta", () => {
  it("nuevas, ya estaban, duplicadas y días planificados salen del guardado; sin .FIT, actualizadas no aplica", () => {
    const [f] = resumenPorAtleta([ana]);
    expect(f).toEqual({
      atletaId: "a1",
      nombre: "Ana Muestra",
      nuevas: 10,
      yaEstaban: 4,
      duplicadas: 2,
      actualizadas: null,
      planificadas: 6,
      planificadasYaEstaban: 1,
    });
  });

  it("con .FIT: las completadas de cada atleta; un atleta sin potencia es 0, uno a medias «pendiente»", () => {
    const filas = resumenPorAtleta([ana, mario], new Map([["a1", 5]]));
    expect(filas.map((f) => f.actualizadas)).toEqual([5, 0]);
    expect(resumenPorAtleta([ana], new Map([["a1", "pendiente"]]))[0].actualizadas).toBe("pendiente");
  });

  it("el total suma; con alguno pendiente, el total también lo está", () => {
    expect(totalDelResumen(resumenPorAtleta([ana, mario], new Map([["a1", 5]])))).toEqual({
      nuevas: 13,
      yaEstaban: 4,
      duplicadas: 2,
      actualizadas: 5,
      planificadas: 6,
      planificadasYaEstaban: 1,
    });
    expect(totalDelResumen(resumenPorAtleta([ana, mario], new Map([["a2", "pendiente"]]))).actualizadas).toBe("pendiente");
    expect(totalDelResumen(resumenPorAtleta([ana])).actualizadas).toBeNull();
  });
});
