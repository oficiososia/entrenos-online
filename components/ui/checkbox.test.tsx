// @vitest-environment jsdom

/**
 * `Checkbox` — la casilla con área táctil de 44 px. Lo que importa: el toque
 * en la zona ampliada marca la casilla, no se propaga a la fila clicable que
 * la contiene, y una casilla desactivada no se deja marcar por esa zona.
 */

import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { Checkbox } from "./checkbox";
import { Input } from "./input";

function Fila({ alFila, alCambiar, disabled }: { alFila: () => void; alCambiar: (v: boolean) => void; disabled?: boolean }) {
  const [marcada, setMarcada] = React.useState(false);
  return (
    <div onClick={alFila} data-testid="fila">
      <Checkbox
        aria-label="Seleccionar"
        checked={marcada}
        disabled={disabled}
        onChange={(e) => {
          setMarcada(e.target.checked);
          alCambiar(e.target.checked);
        }}
      />
    </div>
  );
}

describe("Checkbox", () => {
  it("la zona táctil marca la casilla sin abrir la fila que la contiene", () => {
    const alFila = vi.fn();
    const alCambiar = vi.fn();
    const { container } = render(<Fila alFila={alFila} alCambiar={alCambiar} />);
    const zona = container.querySelector('[data-slot="checkbox-touch"]') as HTMLElement;
    fireEvent.click(zona);
    expect(alCambiar).toHaveBeenCalledWith(true);
    expect((screen.getByLabelText("Seleccionar") as HTMLInputElement).checked).toBe(true);
    // El clic de la zona se corta ahí; el de la casilla sube (como el nativo de siempre).
    expect(alFila).toHaveBeenCalledTimes(1);
  });

  it("desactivada, la zona táctil no la marca", () => {
    const alCambiar = vi.fn();
    const { container } = render(<Fila alFila={() => {}} alCambiar={alCambiar} disabled />);
    fireEvent.click(container.querySelector('[data-slot="checkbox-touch"]') as HTMLElement);
    expect(alCambiar).not.toHaveBeenCalled();
  });

  it("la zona táctil solo se pinta con puntero grueso (clases)", () => {
    const { container } = render(<Checkbox aria-label="x" />);
    const zona = container.querySelector('[data-slot="checkbox-touch"]') as HTMLElement;
    expect(zona.className).toContain("hidden");
    expect(zona.className).toContain("pointer-coarse:block");
  });
});

describe("Input: altura táctil", () => {
  it("crece a 44 px con puntero grueso salvo que quien lo usa fije su altura", () => {
    const { rerender } = render(<Input aria-label="a" />);
    expect(screen.getByLabelText("a").className).toContain("pointer-coarse:h-11");
    rerender(<Input aria-label="a" className="h-7 w-20" />);
    expect(screen.getByLabelText("a").className).not.toContain("pointer-coarse:h-11");
  });
});
