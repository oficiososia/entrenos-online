import { describe, it, expect } from "vitest";

import {
  celdaPasaElFiltro,
  parseFiltroDeOrigen,
  propuestosDe,
  recuentoDeOrigen,
  suyosDe,
  ORIGEN_POR_DEFECTO,
} from "@/lib/library/filtro-de-origen";
import type { CellProvenance } from "@/lib/library/catalog-map";

/** Una celda con `total` peldaños, de los que `notCoach` son de máquina. */
function celda(total: number, notCoach: number, unknown = 0): CellProvenance {
  return { total, notCoach, unknown };
}

/* Las tres formas que hay en el catálogo real (censo del 2026-08-29):
   322 rejillas solo suyas, 122 sin ni un peldaño suyo, 28 mezcladas. */
const SOLO_SUYA = celda(10, 0);
const SOLO_PROPUESTA = celda(10, 10);
const MEZCLADA = celda(10, 4);
const SIN_DETERMINAR = celda(22, 22, 22);
const VACIA = celda(0, 0);

describe("parseFiltroDeOrigen", () => {
  it("acepta los tres estados", () => {
    expect(parseFiltroDeOrigen("todo")).toBe("todo");
    expect(parseFiltroDeOrigen("tuyo")).toBe("tuyo");
    expect(parseFiltroDeOrigen("propuesto")).toBe("propuesto");
  });

  it("un valor inventado cae en el de partida, no deja la pantalla en blanco", () => {
    expect(parseFiltroDeOrigen("maquina")).toBe(ORIGEN_POR_DEFECTO);
    expect(parseFiltroDeOrigen(undefined)).toBe(ORIGEN_POR_DEFECTO);
    expect(parseFiltroDeOrigen("")).toBe(ORIGEN_POR_DEFECTO);
    expect(ORIGEN_POR_DEFECTO).toBe("todo");
  });

  it("con el parámetro repetido en la URL manda el primero", () => {
    expect(parseFiltroDeOrigen(["tuyo", "propuesto"])).toBe("tuyo");
  });
});

describe("los `unknown` cuentan CON los propuestos (su regla del 16-ago)", () => {
  it("22 sin determinar son 22 propuestos y cero suyos", () => {
    expect(propuestosDe(SIN_DETERMINAR)).toBe(22);
    expect(suyosDe(SIN_DETERMINAR)).toBe(0);
  });

  it("no se cuentan dos veces: `unknown` ya viene dentro de `notCoach`", () => {
    // `buildCatalogMap` incrementa `notCoach` para todo lo que no es suyo,
    // `unknown` incluido. Sumarlos sería contar los 22 como 44 — que es lo que
    // pintaba `catalog-map.tsx` antes del 2026-08-29.
    expect(propuestosDe(celda(10, 10, 3))).toBe(10);
    expect(suyosDe(celda(10, 10, 3))).toBe(0);
    // Y con mezcla: 4 de máquina de los cuales 1 no consta → 4 propuestos, 6 suyos.
    expect(propuestosDe(celda(10, 4, 1))).toBe(4);
    expect(suyosDe(celda(10, 4, 1))).toBe(6);
  });
});

describe("celdaPasaElFiltro", () => {
  it("«todo» no oculta nada, ni siquiera las vacías", () => {
    for (const p of [SOLO_SUYA, SOLO_PROPUESTA, MEZCLADA, VACIA]) {
      expect(celdaPasaElFiltro(p, "todo")).toBe(true);
    }
  });

  it("una celda sin peldaños no pasa ninguno de los dos filtros", () => {
    expect(celdaPasaElFiltro(VACIA, "tuyo")).toBe(false);
    expect(celdaPasaElFiltro(VACIA, "propuesto")).toBe(false);
  });

  it("la que es toda suya sale en «tuyo» y no en «propuesto»", () => {
    expect(celdaPasaElFiltro(SOLO_SUYA, "tuyo")).toBe(true);
    expect(celdaPasaElFiltro(SOLO_SUYA, "propuesto")).toBe(false);
  });

  it("la que no tiene ni un peldaño suyo sale en «propuesto» y no en «tuyo»", () => {
    expect(celdaPasaElFiltro(SOLO_PROPUESTA, "propuesto")).toBe(true);
    expect(celdaPasaElFiltro(SOLO_PROPUESTA, "tuyo")).toBe(false);
  });

  it("LA MEZCLADA SALE EN LAS DOS — es «tiene alguno», no «son todos»", () => {
    // Con «son todos», las 28 rejillas mezcladas del catálogo desaparecerían de
    // las dos vistas y él tendría trabajo pendiente invisible.
    expect(celdaPasaElFiltro(MEZCLADA, "tuyo")).toBe(true);
    expect(celdaPasaElFiltro(MEZCLADA, "propuesto")).toBe(true);
  });
});

describe("recuentoDeOrigen", () => {
  const CATALOGO = [SOLO_SUYA, SOLO_PROPUESTA, MEZCLADA, VACIA];

  it("sin filtro cuenta las cuatro coordenadas y los 30 peldaños", () => {
    const r = recuentoDeOrigen(CATALOGO, "todo");
    expect(r.coordenadas).toBe(4);
    expect(r.peldanos).toBe(30);
    expect(r.peldanosTotales).toBe(30);
  });

  it("«tuyo»: 2 coordenadas y solo SUS peldaños de la mezclada", () => {
    const r = recuentoDeOrigen(CATALOGO, "tuyo");
    expect(r.coordenadas).toBe(2); // la suya + la mezclada
    // 10 de la suya + 6 de la mezclada. Los 4 propuestos de la mezclada NO
    // entran: el numerador es el del lado del filtro, no «todo lo que hay
    // dentro de las celdas que pasan».
    expect(r.peldanos).toBe(16);
    expect(r.peldanosTotales).toBe(30);
  });

  it("«propuesto»: 2 coordenadas y solo los propuestos de la mezclada", () => {
    const r = recuentoDeOrigen(CATALOGO, "propuesto");
    expect(r.coordenadas).toBe(2); // la propuesta + la mezclada
    expect(r.peldanos).toBe(14); // 10 + 4
  });

  it("los dos lados suman el total: ningún peldaño se pierde ni se duplica", () => {
    const tuyo = recuentoDeOrigen(CATALOGO, "tuyo");
    const propuesto = recuentoDeOrigen(CATALOGO, "propuesto");
    expect(tuyo.peldanos + propuesto.peldanos).toBe(tuyo.peldanosTotales);
  });

  it("un catálogo vacío no divide por cero ni miente", () => {
    const r = recuentoDeOrigen([], "propuesto");
    expect(r).toEqual({ coordenadas: 0, peldanos: 0, peldanosTotales: 0 });
  });
});
