// @vitest-environment jsdom

/**
 * El borrador del mapa sobre el plan guardado. La regresión: cada
 * `router.refresh()` (por ejemplo al poner un entreno en la semana abierta
 * debajo del mapa) trae un objeto guardado NUEVO con el MISMO contenido, y la
 * comparación por identidad devolvía el borrador al guardado: se perdían los
 * cambios de bloques sin guardar. Ahora se compara por contenido.
 */
import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";

import { borradorEnBlanco, dividirBloque, ponerObjetivo, type BorradorDelMapa } from "@/lib/periodization/mapa-temporada/borrador";
import { firmaDelBorrador, useBorradorSobreGuardado } from "./use-borrador-sobre-guardado";

function guardadoDe16Semanas(): BorradorDelMapa {
  const r = borradorEnBlanco("2026-10-19", "2027-02-07");
  if (!r.ok) throw new Error(r.error);
  return r.borrador;
}

function aplicado(r: ReturnType<typeof dividirBloque>): BorradorDelMapa {
  if (!r.ok) throw new Error(r.error);
  return r.borrador;
}

describe("useBorradorSobreGuardado", () => {
  it("un refresh con el MISMO contenido (otro objeto) no borra los cambios sin guardar", () => {
    const guardado = guardadoDe16Semanas();
    const { result, rerender } = renderHook(({ g }) => useBorradorSobreGuardado(g, () => g), { initialProps: { g: guardado } });
    expect(result.current.sucio).toBe(false);

    const cambiado = aplicado(dividirBloque(result.current.borrador, 0, 6));
    act(() => {
      result.current.setHistorial((h) => [...h, result.current.borrador]);
      result.current.setBorrador(cambiado);
    });
    expect(result.current.sucio).toBe(true);

    // La página se vuelve a leer: el guardado es un objeto nuevo, igual por dentro.
    rerender({ g: structuredClone(guardado) });
    expect(result.current.borrador).toEqual(cambiado);
    expect(result.current.historial).toHaveLength(1);
    expect(result.current.sucio).toBe(true);
  });

  it("si el guardado cambia DE CONTENIDO (tras guardar o deshacer), el borrador vuelve a él", () => {
    const guardado = guardadoDe16Semanas();
    const { result, rerender } = renderHook(({ g }) => useBorradorSobreGuardado(g, () => g), { initialProps: { g: guardado } });
    act(() => result.current.setBorrador(aplicado(dividirBloque(guardado, 0, 6))));

    const nuevo = aplicado(ponerObjetivo(guardado, 0, "Base aeróbica"));
    rerender({ g: nuevo });
    expect(result.current.borrador).toEqual(nuevo);
    expect(result.current.historial).toEqual([]);
    expect(result.current.sucio).toBe(false);
  });

  it("sin plan guardado (borrador de un plan nuevo) siempre hay algo sin guardar", () => {
    const inicial = guardadoDe16Semanas();
    const { result } = renderHook(() => useBorradorSobreGuardado(null, () => inicial));
    expect(result.current.borrador).toBe(inicial);
    expect(result.current.sucio).toBe(true);
  });

  it("la firma es el contenido: dos objetos iguales firman igual", () => {
    const g = guardadoDe16Semanas();
    expect(firmaDelBorrador(structuredClone(g))).toBe(firmaDelBorrador(g));
    expect(firmaDelBorrador(null)).toBeNull();
  });
});
