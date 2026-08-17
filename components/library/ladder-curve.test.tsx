import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { LadderCurve } from "./ladder-curve";
import type { LadderRungMetrics } from "@/lib/library/ladder-health";

afterEach(cleanup);

/** Peldaño con `density == continuity == hardness` — ver ladder-health.test.ts. */
function rung(
  idx: number,
  hardness: number | null,
  over: Partial<LadderRungMetrics> = {},
): LadderRungMetrics {
  return {
    idx,
    hardness,
    density: hardness,
    continuity: hardness,
    pieces: 4,
    recovery_amount: 120,
    ...over,
  };
}

describe("LadderCurve — casos de borde", () => {
  it("celda vacía: lo dice, no pinta un lienzo en blanco", () => {
    render(<LadderCurve rungs={[]} />);
    expect(screen.getByTestId("ladder-curve-empty")).toBeDefined();
    expect(screen.queryByTestId("ladder-curve")).toBeNull();
  });

  it("peldaños sin dureza medida: lo dice en vez de dibujar ceros", () => {
    render(<LadderCurve rungs={[rung(1, null), rung(2, null)]} />);
    expect(screen.getByTestId("ladder-curve-unmeasured")).toBeDefined();
    expect(screen.queryByTestId("ladder-curve")).toBeNull();
  });

  it("un solo peldaño medido: se dibuja el punto pero NO se anuncia recorrido", () => {
    const { container } = render(<LadderCurve rungs={[rung(1, 0.42)]} />);
    expect(screen.getByTestId("ladder-curve")).toBeDefined();
    expect(screen.getByTestId("rung-1")).toBeDefined();
    // El pie de la gráfica no inventa un recorrido con un solo punto (el
    // `<title>` sí dice, con esas palabras, que NO hay recorrido).
    expect(container.querySelector("figcaption")!.textContent).toBe("");
    expect(container.querySelector("title")!.textContent).toContain("no hay recorrido");
    // Sin dos puntos no hay recta ideal que dibujar.
    expect(container.querySelectorAll("line[stroke-dasharray='3 3']")).toHaveLength(0);
  });

  it("escalera plana: se pinta, y el recorrido que anuncia es 0", () => {
    const { container } = render(
      <LadderCurve rungs={[rung(1, 0.5), rung(2, 0.5), rung(3, 0.5)]} />,
    );
    expect(screen.getByTestId("ladder-curve")).toBeDefined();
    expect(container.textContent).toContain("recorrido");
    expect(container.textContent).toContain("0");
    // Nada que destacar: ni salto ni peldaño fuera de la línea.
    expect(screen.queryByTestId("ladder-curve-jump")).toBeNull();
    expect(container.textContent).not.toContain("se sale");
  });
});

describe("LadderCurve — lo que el coach tiene que ver de un vistazo", () => {
  const subida = [rung(1, 0.1), rung(2, 0.15), rung(3, 0.6), rung(4, 0.65)];

  it("si sube de verdad: anuncia el recorrido", () => {
    const { container } = render(<LadderCurve rungs={subida} />);
    expect(container.textContent).toContain("recorrido");
    expect(container.textContent).toContain(".55");
  });

  it("dónde está el salto: lo dice y lo engrosa en la gráfica", () => {
    const { container } = render(<LadderCurve rungs={subida} />);
    expect(screen.getByTestId("ladder-curve-jump")).toBeDefined();
    expect(container.textContent).toContain("salto 2→3");
  });

  it("qué peldaño se sale de la línea: lo marca y lo nombra", () => {
    render(
      <LadderCurve
        rungs={[rung(1, 0), rung(2, 0.25), rung(3, 0.8), rung(4, 0.75), rung(5, 1)]}
      />,
    );
    expect(screen.getByTestId("rung-outlier-3")).toBeDefined();
    expect(screen.getByText(/se sale el peldaño/)).toBeDefined();
  });

  it("un peldaño sin medir deja HUECO y se lista, no se inventa el dato", () => {
    const { container } = render(
      <LadderCurve rungs={[rung(1, 0.1), rung(2, null), rung(3, 0.5), rung(4, 0.6)]} />,
    );
    expect(screen.getByTestId("rung-unmeasured-2")).toBeDefined();
    expect(container.textContent).toContain("sin medir: 2");
    // Dos tramos: {1} suelto y {3,4}. Solo el de 2+ puntos se dibuja.
    expect(container.querySelectorAll("polyline")).toHaveLength(1);
  });
});

describe("LadderCurve — densidad no fiable", () => {
  const conMezcla = [
    rung(1, 0.3),
    rung(2, 0.5, { recovery_amount: 0, pieces: 6 }),
    rung(3, 0.7),
  ];

  it("marca esos peldaños con OTRA FORMA, no solo con otro color", () => {
    render(<LadderCurve rungs={conMezcla} />);
    // Rombo hueco en el 2; círculos rellenos en el 1 y el 3.
    expect(screen.getByTestId("rung-unreliable-2")).toBeDefined();
    expect(screen.getByTestId("rung-1")).toBeDefined();
    expect(screen.getByTestId("rung-3")).toBeDefined();
    expect(screen.queryByTestId("rung-2")).toBeNull();
  });

  // La nota en prosa se quitó: saltaba en casi todos los niveles y el
  // entrenador la leía como «nueve de mis diez niveles no son de fiar», sin
  // nada que poder hacer al respecto. El aviso vive solo en la forma del punto.
  it("lo señala SIN sermonear: ni prosa ni jerga en el pie", () => {
    const { container } = render(<LadderCurve rungs={conMezcla} />);
    expect(container.textContent).not.toContain("densidad");
    expect(container.textContent).not.toContain("no fiable");
    // …pero la señal sigue estando donde importa.
    expect(screen.getByTestId("rung-unreliable-2")).toBeDefined();
  });

  it("sin ningún peldaño dudoso no marca ninguno (una señal que salta siempre no informa)", () => {
    const { container } = render(
      <LadderCurve rungs={[rung(1, 0.3), rung(2, 0.7)]} />,
    );
    expect(container.querySelectorAll('[data-testid^="rung-unreliable-"]')).toHaveLength(
      0,
    );
    expect(screen.getByTestId("rung-1")).toBeDefined();
    expect(screen.getByTestId("rung-2")).toBeDefined();
  });
});

describe("LadderCurve — accesibilidad y escala", () => {
  it("la gráfica se anuncia con lo que dice, no como 'imagen'", () => {
    render(<LadderCurve rungs={[rung(1, 0.2), rung(2, 0.8)]} />);
    const svg = screen.getByRole("img");
    expect(svg.getAttribute("aria-label")).toContain("recorrido de dureza");
  });

  it("el eje Y es ABSOLUTO 0..1: dos escaleras distintas no se ven iguales", () => {
    const { container: suave } = render(
      <LadderCurve rungs={[rung(1, 0.5), rung(2, 0.52)]} />,
    );
    const yFlojo = suave
      .querySelector("[data-testid='rung-2']")!
      .getAttribute("cy");
    cleanup();
    const { container: fuerte } = render(
      <LadderCurve rungs={[rung(1, 0.5), rung(2, 0.95)]} />,
    );
    const yFuerte = fuerte
      .querySelector("[data-testid='rung-2']")!
      .getAttribute("cy");
    // Si se autoescalara a su propio rango, los dos últimos puntos estarían a
    // la MISMA altura. Con escala absoluta, el fuerte está mucho más arriba.
    expect(Number(yFuerte)).toBeLessThan(Number(yFlojo) - 20);
  });
});
