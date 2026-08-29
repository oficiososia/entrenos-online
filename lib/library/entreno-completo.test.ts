import { describe, it, expect } from "vitest";

import {
  admitePieza,
  estadoDeMontaje,
  TEXTO_DEL_MONTAJE,
  type EstadoDeMontaje,
} from "./entreno-completo";

const PIEZA = "11111111-1111-1111-1111-111111111111";

describe("estadoDeMontaje — los tres estados que antes eran dos", () => {
  it("marcado = el entreno completo", () => {
    expect(
      estadoDeMontaje({
        esEntrenoCompleto: true,
        calentamientoId: null,
        vueltaId: null,
      }),
    ).toBe<EstadoDeMontaje>("entreno_completo");
  });

  it("sin marcar y sin piezas = SIN ASIGNAR, no «no lleva»", () => {
    // La distinción entera del módulo: este caso y el de arriba son idénticos
    // en `default_warmup_session_id` (NULL los dos) y significan lo contrario.
    expect(
      estadoDeMontaje({
        esEntrenoCompleto: false,
        calentamientoId: null,
        vueltaId: null,
      }),
    ).toBe<EstadoDeMontaje>("sin_asignar");
  });

  it("con calentamiento = con montaje", () => {
    expect(
      estadoDeMontaje({
        esEntrenoCompleto: false,
        calentamientoId: PIEZA,
        vueltaId: null,
      }),
    ).toBe<EstadoDeMontaje>("con_montaje");
  });

  it("solo con vuelta a la calma TAMBIÉN es con montaje", () => {
    expect(
      estadoDeMontaje({
        esEntrenoCompleto: false,
        calentamientoId: null,
        vueltaId: PIEZA,
      }),
    ).toBe<EstadoDeMontaje>("con_montaje");
  });

  it("null y undefined en la marca se leen como «no marcado»", () => {
    // Las lecturas viejas (un SELECT que no pide la columna) no pueden
    // convertir un bloque en «entreno completo» por accidente.
    expect(
      estadoDeMontaje({
        esEntrenoCompleto: null,
        calentamientoId: null,
        vueltaId: null,
      }),
    ).toBe<EstadoDeMontaje>("sin_asignar");
    expect(
      estadoDeMontaje({
        esEntrenoCompleto: undefined,
        calentamientoId: null,
        vueltaId: null,
      }),
    ).toBe<EstadoDeMontaje>("sin_asignar");
  });

  it("si la marca y las piezas se contradicen, manda la marca", () => {
    // La restricción de la base impide que esto llegue desde producción. Si
    // llegara, la marca es la única de las dos señales que alguien escribió
    // a propósito.
    expect(
      estadoDeMontaje({
        esEntrenoCompleto: true,
        calentamientoId: PIEZA,
        vueltaId: PIEZA,
      }),
    ).toBe<EstadoDeMontaje>("entreno_completo");
  });
});

describe("admitePieza — a quién se le puede proponer calentamiento", () => {
  it("al hueco sí", () => {
    expect(
      admitePieza({ esEntrenoCompleto: false, calentamientoId: null, vueltaId: null }),
    ).toBe(true);
  });

  it("al que ya tiene también (se puede cambiar)", () => {
    expect(
      admitePieza({ esEntrenoCompleto: false, calentamientoId: PIEZA, vueltaId: null }),
    ).toBe(true);
  });

  it("al entreno completo NO — es lo que evita que el reparto se lo vuelva a colgar", () => {
    expect(
      admitePieza({ esEntrenoCompleto: true, calentamientoId: null, vueltaId: null }),
    ).toBe(false);
  });
});

describe("TEXTO_DEL_MONTAJE — las tres frases existen y no se repiten", () => {
  it("hay una por estado", () => {
    const estados: EstadoDeMontaje[] = [
      "entreno_completo",
      "con_montaje",
      "sin_asignar",
    ];
    for (const e of estados) {
      expect(TEXTO_DEL_MONTAJE[e].titulo.length).toBeGreaterThan(0);
      expect(TEXTO_DEL_MONTAJE[e].explicacion.length).toBeGreaterThan(0);
    }
    const titulos = estados.map((e) => TEXTO_DEL_MONTAJE[e].titulo);
    expect(new Set(titulos).size).toBe(3);
  });

  it("la del hueco NO afirma que no lleve calentamiento", () => {
    // Es el error que se viene a corregir: la pantalla decía lo mismo para el
    // hueco que para la decisión.
    expect(TEXTO_DEL_MONTAJE.sin_asignar.explicacion).toContain("nadie ha dicho");
  });
});
