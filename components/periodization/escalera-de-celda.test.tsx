// @vitest-environment jsdom

import * as React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { EscaleraDeLaCelda } from "./escalera-de-celda";
import {
  situarEnLaEscalera,
  type EscaleraDeCelda,
} from "@/lib/periodization/trayectoria-escalera";

/**
 * La vista A: dónde está ESTE entreno en su escalera. Lo que se comprueba aquí
 * es lo que la mirada del entrenador tiene que poder distinguir sin leer código:
 * una escalera de verdad, una celda plana de Z3+ (hueco), y una celda plana de
 * Z1/Z2 (por diseño — jamás pintada como carencia).
 */

function esc(
  peldanos: Array<{ id: number; vi: number; h: number | null }>,
): EscaleraDeCelda {
  return {
    blockId: 1,
    peldanos: peldanos.map((p) => ({
      workoutId: p.id,
      variationIndex: p.vi,
      hardness: p.h,
      description: `forma ${p.id}`,
    })),
    copias: [],
  };
}

function pintar(args: {
  escalera: EscaleraDeCelda;
  zona: string;
  workoutId: number | null;
}) {
  const posicion = situarEnLaEscalera(args)!;
  return render(<EscaleraDeLaCelda posicion={posicion} />);
}

describe("EscaleraDeLaCelda", () => {
  it("celda CON escalera: dice el peldaño, el total y la dureza, y destaca el actual", () => {
    pintar({
      escalera: esc([
        { id: 1, vi: 1, h: 0.1 },
        { id: 2, vi: 2, h: 0.25 },
        { id: 3, vi: 3, h: 0.36 },
      ]),
      zona: "Z4",
      workoutId: 3,
    });
    expect(screen.getByTestId("escalera-posicion").textContent).toContain(
      "Peldaño 3 de 3",
    );
    expect(screen.getByTestId("escalera-posicion").textContent).toContain(
      "dureza 4,2",
    );
    // Los HERMANOS están todos, para poder ver en qué se diferencian.
    expect(screen.getByText("forma 1")).toBeTruthy();
    expect(screen.getByText("forma 2")).toBeTruthy();
    // Y solo uno es el actual.
    const actuales = document.querySelectorAll('[data-actual="true"]');
    expect(actuales).toHaveLength(1);
    expect(actuales[0]!.textContent).toContain("forma 3");
    expect(screen.queryByTestId("escalera-plana")).toBeNull();
  });

  it("celda de UN peldaño en Z4: lo dice con calma y sin culpar a nadie", () => {
    const { container } = pintar({
      escalera: esc([{ id: 1, vi: 1, h: 0.3 }]),
      zona: "Z4",
      workoutId: 1,
    });
    expect(
      container.querySelector('[data-estado="plana_por_carencia"]'),
    ).toBeTruthy();
    const texto = screen.getByTestId("escalera-plana").textContent ?? "";
    expect(texto).toContain("1 peldaño");
    expect(texto).toContain("sin escalera todavía");
    // No se afirma que sea por diseño: en Z4 no lo es.
    expect(texto).not.toContain("por diseño");
  });

  it("celda de UN peldaño en Z2: se cuenta, nunca como carencia (y sin explicar por qué)", () => {
    const { container } = pintar({
      escalera: esc([{ id: 1, vi: 1, h: 0.05 }]),
      zona: "Z2",
      workoutId: 1,
    });
    expect(
      container.querySelector('[data-estado="plana_por_diseno"]'),
    ).toBeTruthy();
    const texto = screen.getByTestId("escalera-plana").textContent ?? "";
    expect(texto).toContain("1 peldaño");
    expect(texto).not.toContain("por diseño");
    expect(texto).not.toContain("sin escalera todavía");
  });

  it("Z1 y Z2 se tratan igual: ninguna de las dos es un hueco", () => {
    const { container } = pintar({
      escalera: esc([{ id: 1, vi: 1, h: null }]),
      zona: "Z1",
      workoutId: 1,
    });
    expect(
      container.querySelector('[data-estado="plana_por_diseno"]'),
    ).toBeTruthy();
    // Sin dureza medida no se inventa un 1,0.
    expect(container.textContent).toContain("—");
  });
});
