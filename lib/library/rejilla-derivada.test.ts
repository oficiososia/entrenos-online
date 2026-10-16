/**
 * LA REJILLA DE UN NIVEL COMO DATOS — sus decisiones del 15-oct, sobre sus
 * peldaños reales (fixture del SELECT del 15-oct, `oraculo-fixture.ts`).
 *
 *  1. Una derivada que guarda tal cual es SUYA: su casilla deja de decir
 *     «nueva» (lleva la referencia de lo guardado) y su fila no dice «máquina».
 *     La referencia sale de CADA peldaño guardado del nivel, de quien sea.
 */

import { describe, expect, it } from "vitest";

import { celdaFija } from "@/lib/library/derivar/oraculo-fixture";
import type { CeldaDerivable } from "@/lib/library/derivar/celda";
import { rejillaDeNivel } from "@/lib/library/rejilla-derivada";

/** La celda con un peldaño más guardado en un nivel. */
function conGuardado(celda: CeldaDerivable, nivel: number, texto: string, source: string): CeldaDerivable {
  const vi = Math.max(0, ...celda.peldanos.filter((p) => p.nivel === nivel).map((p) => p.variation_index)) + 1;
  return {
    ...celda,
    peldanos: [...celda.peldanos, { workout_id: 9001, nivel, variation_index: vi, texto, source }],
  };
}

const CARRERA = () => celdaFija("carrera", "Z4", "desarrollo_progresion");
// La −dens del #1 de N10 que el motor da por «nueva» (rejilla-derivada.test.tsx).
const MENOS_DENS_1 = "7x3’30Z4 r=2’Z1";

describe("1 · una derivada guardada tal cual es SUYA", () => {
  it("antes de guardarla, la casilla dice «nueva»", () => {
    const v = rejillaDeNivel(CARRERA(), 10);
    const d = v.filas.find((f) => f.variation_index === 1)!.derivadas.menos_dens[0]!;
    expect(d.texto).toBe(MENOS_DENS_1);
    expect(d.ref).toBeNull();
  });

  it("guardada (coach_approved): la casilla lleva su referencia y su id, y la fila nueva no dice «máquina»", () => {
    const v = rejillaDeNivel(conGuardado(CARRERA(), 10, MENOS_DENS_1, "coach_approved"), 10);
    const d = v.filas.find((f) => f.variation_index === 1)!.derivadas.menos_dens[0]!;
    expect(d.texto).toBe(MENOS_DENS_1);
    expect(d.ref).toBe("#11");
    expect(d.workout_id).toBe(9001);
    expect(d.nivel_ref).toBe(10);
    const nueva = v.filas.find((f) => f.workout_id === 9001)!;
    expect(nueva.maquina).toBe(false);
  });

  it("la referencia sale de CADA peldaño guardado del nivel, aunque sea de máquina", () => {
    const v = rejillaDeNivel(conGuardado(CARRERA(), 10, MENOS_DENS_1, "machine_generated"), 10);
    const d = v.filas.find((f) => f.variation_index === 1)!.derivadas.menos_dens[0]!;
    expect(d.ref).toBe("#11");
    expect(d.workout_id).toBe(9001);
    // Y esa fila sí es de máquina.
    expect(v.filas.find((f) => f.workout_id === 9001)!.maquina).toBe(true);
  });

  it("el texto se compara normalizado: espacios y comillas no hacen otro entreno", () => {
    const v = rejillaDeNivel(conGuardado(CARRERA(), 10, "7x3'30 Z4  r=2'Z1", "coach_authored"), 10);
    const d = v.filas.find((f) => f.variation_index === 1)!.derivadas.menos_dens[0]!;
    expect(d.ref).toBe("#11");
  });
});
