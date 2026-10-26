/**
 * `componerElMarco` y `tssDeLasPartes` (marco-compuesto.ts): UNA composición
 * del marco de una sesión de biblioteca para lo copiado, lo publicado y la
 * carga — las piezas reales del bloque, el resto contra ellas y el respaldo
 * de la doctrina solo donde falta la pieza.
 */
import { describe, expect, it } from "vitest";

import { estimatePlannedTss } from "@/lib/actividades/metrics";
import { calentamientoDeDoctrina, VUELTA_A_LA_CALMA_S } from "@/lib/library/pedido/marco";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { componerElMarco, partesDeLasLineas, tssDeLasPartes, type EntradaDelMarcoCompuesto, type SerieDePieza } from "./marco-compuesto";

const PRINCIPAL = "4x12' PZ4 r=4' PZ1"; // 64′
const serie = (texto: string, duracionS: number | null, metros: number | null = null, position = 1): SerieDePieza => ({
  position,
  texto,
  duracionS,
  metros,
  swimRole: null,
  entreno: null,
});
const base = (e: Partial<EntradaDelMarcoCompuesto> = {}): EntradaDelMarcoCompuesto => ({
  disciplina: "ciclismo",
  zona: "Z4",
  principal: PRINCIPAL,
  duracionPedidaS: 7200,
  objetivoDelBloqueS: null,
  tamanoPrincipal: null,
  nivel: 10,
  origenCalentamiento: "block_default",
  origenVuelta: "block_default",
  calentamiento: [serie("10' Z1 · 3' Z2 · 2' Z3", 900)],
  vuelta: [serie("10' Z1", 600)],
  ...e,
});
const SIN_UMBRALES = { ftpWatts: null, thresholdHr: null, maxHr: null, thresholdPaceSPerKm: null, cssSwimSPer100m: null };

describe("componerElMarco", () => {
  it("con piezas: van ELLAS (no la doctrina) y el resto se cuenta contra lo que miden", () => {
    const m = componerElMarco(base());
    expect(m.calentamiento).toEqual([{ structure: undefined, text: "10' Z1 · 3' Z2 · 2' Z3" }]);
    expect(m.vuelta).toEqual([{ structure: undefined, text: "10' Z1" }]);
    expect(m.respaldoAntes).toBeNull();
    expect(m.respaldoDespues).toBeNull();
    // 7200 − (900 + 64′ + 600) = 1860 → 30′ al grano de 5′: 15′ y 15′.
    expect(m.relleno).toEqual({ antes: "15’ Z1-Z2", despues: "15’ Z1-Z2", segundos: 1800 });
    expect(m.antes.map((p) => p.texto)).toEqual(["15’ Z1-Z2", "10' Z1 · 3' Z2 · 2' Z3"]);
    expect(m.despues.map((p) => p.texto)).toEqual(["15’ Z1-Z2", "10' Z1"]);
  });

  it("antes, el resto salía de la doctrina aunque la pieza fuera otra: ahora la pieza larga deja menos resto", () => {
    const larga = componerElMarco(base({ calentamiento: [serie("30' Z1", 1800)] }));
    const corta = componerElMarco(base({ calentamiento: [serie("10' Z1", 600)] }));
    expect(larga.relleno!.segundos).toBeLessThan(corta.relleno!.segundos);
    expect(larga.relleno!.segundos - corta.relleno!.segundos).toBe(-1200);
  });

  it("sin pieza (origen «none») y con pedido que cabe: el RESPALDO de la doctrina, escrito", () => {
    const m = componerElMarco(base({ origenCalentamiento: "none", origenVuelta: "none", calentamiento: null, vuelta: null }));
    const cal = calentamientoDeDoctrina("ciclismo", "Z4", 10);
    expect(m.respaldoAntes).toBe(`${cal / 60}’ progresivo`);
    expect(m.respaldoDespues).toBe(`${VUELTA_A_LA_CALMA_S / 60}’ Z1`);
    expect(m.calentamiento).toBeNull();
    expect(m.antes.at(-1)).toMatchObject({ cantidad: cal, zonas: ["Z1", "Z2"] });
  });

  it("solo una pieza: el respaldo va en la que falta", () => {
    const m = componerElMarco(base({ origenVuelta: "none", vuelta: null }));
    expect(m.respaldoAntes).toBeNull();
    expect(m.respaldoDespues).toBe("10’ Z1");
  });

  it("«el bloque es la sesión entera»: ni pieza ni respaldo, y el resto no descuenta piezas", () => {
    const m = componerElMarco(base({ origenCalentamiento: "whole_workout", origenVuelta: "whole_workout", calentamiento: null, vuelta: null }));
    expect(m.respaldoAntes).toBeNull();
    expect(m.respaldoDespues).toBeNull();
    // 7200 − 64′ = 3360 → 55′ al grano: todo es resto.
    expect(m.relleno!.segundos).toBe(3300);
  });

  it("sin duración pedida: las piezas sí, ni resto ni respaldo", () => {
    expect(componerElMarco(base({ duracionPedidaS: null })).antes.map((p) => p.texto)).toEqual(["10' Z1 · 3' Z2 · 2' Z3"]);
    const sinPieza = componerElMarco(base({ duracionPedidaS: null, origenCalentamiento: "none", calentamiento: null }));
    expect(sinPieza.respaldoAntes).toBeNull();
    expect(sinPieza.antes).toEqual([]);
  });

  it("la principal ya llena lo pedido (el marco no cabe): sin respaldo colgado", () => {
    const m = componerElMarco(base({ duracionPedidaS: 64 * 60, origenCalentamiento: "none", origenVuelta: "none", calentamiento: null, vuelta: null }));
    expect(m.respaldoAntes).toBeNull();
    expect(m.relleno).toBeNull();
  });

  it("la pieza que no se leyó (series ausentes) no se escribe ni se inventa: el resto, contra la doctrina", () => {
    const m = componerElMarco(base({ calentamiento: null }));
    expect(m.calentamiento).toBeNull();
    expect(m.respaldoAntes).toBeNull();
    const conDoctrina = componerElMarco(base({ origenCalentamiento: "none", calentamiento: null }));
    expect(m.relleno).toEqual(conDoctrina.relleno);
  });

  it("escala el calentamiento al tamaño de la principal, como la ficha del bloque", () => {
    const grande = [serie("20' Z1", 1200, null, 1), serie("10' Z2", 600, null, 2)];
    const m = componerElMarco(base({ duracionPedidaS: null, tamanoPrincipal: 600, calentamiento: grande }));
    const sinEscalar = componerElMarco(base({ duracionPedidaS: null, tamanoPrincipal: null, calentamiento: grande }));
    expect(sinEscalar.calentamiento!.map((s) => s.text)).toEqual(["20' Z1", "10' Z2"]);
    expect(m.calentamiento).not.toEqual(sinEscalar.calentamiento);
  });
});

describe("tssDeLasPartes — la fórmula de la principal, parte a parte", () => {
  const tss = (texto: string, d: "ciclismo" | "natacion" = "ciclismo") =>
    estimatePlannedTss(parseWorkoutDescription(texto, d).structure, d, SIN_UMBRALES)!;

  it("lo que el lector lee, con su reparto de zonas", () => {
    expect(tssDeLasPartes([{ texto: "10' Z1 · 3' Z2 · 2' Z3" }], "ciclismo")).toBe(tss("10' Z1 · 3' Z2 · 2' Z3"));
  });

  it("una banda que el lector no lee («28’ Z1-Z2») cuenta a partes iguales", () => {
    const esperado = estimatePlannedTss(
      { version: 1, steps: [{ type: "interval", duration_s: 840, target: { zone: "Z1" } }, { type: "interval", duration_s: 840, target: { zone: "Z2" } }] },
      "ciclismo",
      SIN_UMBRALES,
    )!;
    expect(tssDeLasPartes(partesDeLasLineas(["28’ Z1-Z2"]), "ciclismo")).toBeCloseTo(esperado, 6);
  });

  it("en el agua cuenta por metros, como la principal de nado", () => {
    expect(tssDeLasPartes([{ texto: "400 Z1" }], "natacion")).toBe(tss("400 Z1", "natacion"));
    expect(tss("400 Z1", "natacion")).toBeGreaterThan(0);
  });

  it("lo que no se lee pero mide (la fila de la pieza): su medida en Z1-Z2; sin nada, 0", () => {
    expect(tssDeLasPartes([{ texto: "blablá", cantidad: 600 }], "ciclismo")).toBeGreaterThan(0);
    expect(tssDeLasPartes([{ texto: "blablá" }], "ciclismo")).toBe(0);
  });
});
