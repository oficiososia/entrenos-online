import { describe, expect, it } from "vitest";

import { lineasDeLaSesion, marcoDeLaSesion } from "@/lib/library/pedido/marco";
import { marcoDelPedido, rellenoDelMarco, type EntradaDelPedido } from "@/lib/library/pedido/relleno";

/** El resto de una sesión puesta con su duración: el de su marco. */
const rellenoHastaLaDuracion = (e: EntradaDelPedido) => rellenoDelMarco(marcoDelPedido(e));

const BASE = {
  disciplina: "ciclismo" as const,
  zona: "Z4",
  nivel: 10,
  principal: "4x12' PZ4 r=4' PZ1",
  objetivoDelBloqueS: null,
};

describe("rellenoHastaLaDuracion · lo que se copia de una sesión puesta con su duración", () => {
  it("2 h = marco + principal + resto, partido antes y después", () => {
    const r = rellenoHastaLaDuracion({ ...BASE, duracionS: 7200 });
    expect(r).not.toBeNull();
    expect(r!.segundos).toBeGreaterThan(0);
    expect(r!.antes).toMatch(/Z1-Z2$/);
    expect(r!.despues).toMatch(/Z1-Z2$/);
  });

  it("dice lo mismo que la pantalla (`lineasDeLaSesion`) y suma lo pedido", () => {
    const r = rellenoHastaLaDuracion({ ...BASE, duracionS: 7200 })!;
    // La principal la mide el mismo lector: se toma de una sesión sin resto.
    const sinResto = rellenoHastaLaDuracion({ ...BASE, duracionS: 7200 - r.segundos });
    expect(sinResto).toBeNull();
    const principal = 7200 - r.segundos;
    const marco = marcoDeLaSesion({ disciplina: "ciclismo", zona: "Z4", nivel: 10, principal: 0, pedido: 7200 });
    const conPrincipal = marcoDeLaSesion({
      disciplina: "ciclismo",
      zona: "Z4",
      nivel: 10,
      principal: principal - marco.calentamiento - marco.vuelta,
      pedido: 7200,
    });
    expect(conPrincipal.resto).toBe(r.segundos);
    const lineas = lineasDeLaSesion(conPrincipal, BASE.principal, null);
    expect(lineas[0]).toBe(r.antes);
    expect(lineas).toContain(r.despues);
  });

  it("respeta la zona del resto que él dijo", () => {
    expect(rellenoHastaLaDuracion({ ...BASE, duracionS: 7200, zonaDelResto: "Z2" })!.antes).toMatch(/ Z2$/);
  });

  it("sin duración, en nado o si ya la llena: nada", () => {
    expect(rellenoHastaLaDuracion({ ...BASE, duracionS: null })).toBeNull();
    expect(
      rellenoHastaLaDuracion({ ...BASE, disciplina: "natacion", principal: "10x100 Z4 r=20\"", duracionS: 3600 }),
    ).toBeNull();
    expect(rellenoHastaLaDuracion({ ...BASE, duracionS: 3600 })).toBeNull();
  });

  it("si el bloque declara OTRA duración, la del plan ya reescala la principal: no se cuenta dos veces", () => {
    expect(
      rellenoHastaLaDuracion({ ...BASE, principal: "75' Z2", zona: "Z2", duracionS: 7200, objetivoDelBloqueS: 4500 }),
    ).toBeNull();
  });

  it("una principal que no se lee entera no tiene resto", () => {
    expect(rellenoHastaLaDuracion({ ...BASE, principal: "esto no es notación", duracionS: 7200 })).toBeNull();
  });
});
