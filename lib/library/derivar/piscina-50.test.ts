/**
 * LA PISCINA DE 50 en la derivación de niveles («Generar para los diez»,
 * rejilla, rehacer). Con 50, toda distancia derivada va de 50 en 50, el
 * calentamiento y la vuelta a la calma incluidos; con 25 se queda como estaba.
 */
import { describe, expect, it } from "vitest";

import { contextoDeCelda } from "@/lib/library/derivar-nivel";
import { leerSesion } from "@/lib/workouts/sesion-leida";
import type { CeldaDerivable } from "./celda";
import { planearDiezNiveles, type Ocupacion } from "./diez-niveles";

const libre: Ocupacion = () => ({ ocupante: null, nivelBloqueado: false });

/** Una celda de nado Z4 con SUS peldaños en los niveles que se le pasan (todo de 50 en 50). */
function celdaDeNado(textos: Record<number, string>): CeldaDerivable {
  return {
    disciplina: "natacion",
    zona: "Z4",
    objetivo: "desarrollo_progresion",
    niveles: Array.from({ length: 10 }, (_, i) => ({ nivel: i + 1, block_id: 100 + i, zona_m: null, zona_s: null })),
    peldanos: Object.entries(textos).map(([n, texto]) => ({
      workout_id: 1000 + Number(n),
      nivel: Number(n),
      variation_index: 1,
      texto,
      source: "coach_authored",
    })),
  };
}

const SEMILLA = "400 Z1 + 4x50 Z2 + 12x150Z4 r=20Z1 + 200 Z1";

function distanciasDeTodoElPlan(celda: CeldaDerivable, piscina?: 25 | 50) {
  const ctx = contextoDeCelda(celda, piscina ? { piscina } : {});
  const plan = planearDiezNiveles(ctx, { nivel: 10, variation_index: 1, texto: SEMILLA, workout_id: 1010 }, libre);
  const distancias: Array<{ nivel: number; d: number; texto: string }> = [];
  for (const n of plan) {
    if (!n.texto) continue;
    const s = leerSesion(n.texto, "natacion", { zonaDeCelda: "Z4" });
    for (const p of s?.piezas ?? []) if (p.unidad === "m") distancias.push({ nivel: n.nivel, d: p.valor, texto: n.texto });
  }
  return { ctx, plan, distancias };
}

describe("la piscina en el contexto de la celda", () => {
  it("la dicha manda; sin decirla, 50 solo si TODA distancia suya va de 50 en 50", () => {
    expect(contextoDeCelda(celdaDeNado({ 10: SEMILLA })).piscina).toBe(50);
    expect(contextoDeCelda(celdaDeNado({ 10: "8x25Z6 r=20" })).piscina).toBe(25);
    expect(contextoDeCelda(celdaDeNado({ 10: SEMILLA }), { piscina: 25 }).piscina).toBe(25);
    expect(contextoDeCelda(celdaDeNado({})).piscina).toBe(25);
  });

  it("fuera del agua no se mira", () => {
    const c: CeldaDerivable = { ...celdaDeNado({}), disciplina: "carrera" };
    expect(contextoDeCelda(c).piscina).toBe(25);
  });
});

describe("«generar para los diez» con piscina de 50", () => {
  it("dicha: ninguna distancia de ningún nivel deja de ser múltiplo de 50", () => {
    const { plan, distancias } = distanciasDeTodoElPlan(celdaDeNado({}), 50);
    expect(plan.filter((n) => n.texto).length).toBeGreaterThan(5);
    expect(distancias.filter((x) => x.d % 50 !== 0), JSON.stringify(distancias.filter((x) => x.d % 50 !== 0))).toEqual([]);
  });

  it("inferida de una celda que ya va de 50 en 50: lo mismo", () => {
    const { ctx, distancias } = distanciasDeTodoElPlan(celdaDeNado({ 10: SEMILLA, 8: "400 Z1 + 4x50 Z2 + 10x150Z4 r=20Z1 + 200 Z1" }));
    expect(ctx.piscina).toBe(50);
    expect(distancias.filter((x) => x.d % 50 !== 0)).toEqual([]);
  });

  it("con 25 sigue en múltiplos de 25 (nada cambia)", () => {
    const { distancias } = distanciasDeTodoElPlan(celdaDeNado({}), 25);
    expect(distancias.filter((x) => x.d % 25 !== 0)).toEqual([]);
  });
});

describe("el test puede fallar", () => {
  it("con 25 el mismo plan SÍ produce alguna distancia que no es de 50 (si no, la prueba de 50 no probaría nada)", () => {
    const { distancias } = distanciasDeTodoElPlan(celdaDeNado({}), 25);
    expect(distancias.some((x) => x.d % 50 !== 0)).toBe(true);
  });
});
