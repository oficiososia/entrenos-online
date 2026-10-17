// @vitest-environment jsdom
/**
 * La zona de la casilla es MULTISELECCIÓN («zona 5 y zona 7», 17-oct-2026):
 * tocar una zona la añade o la quita, y queda puesta al momento.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CasillaDeResistencia } from "@/lib/periodization/mapa-temporada/tipos";
import { EditorDeCasilla } from "./editor-de-bloque";

afterEach(cleanup);

function pintar(casilla: CasillaDeResistencia | undefined) {
  const onCambio = vi.fn();
  render(<EditorDeCasilla deporte="carrera" titulo="Base 1" casilla={casilla} onCambio={onCambio} casillasCompletas />);
  return onCambio;
}

describe("EditorDeCasilla · varias zonas", () => {
  it("con Z5 puesta, tocar Z7 deja las dos", () => {
    const onCambio = pintar({ fase: "base", zona_foco: "Z5" });
    expect(screen.getByRole("button", { name: "Z5 carrera" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Z7 carrera" }));
    expect(onCambio).toHaveBeenLastCalledWith(expect.objectContaining({ fase: "base", zona_foco: ["Z5", "Z7"] }));
  });

  it("con Z5 + Z7, las dos salen marcadas y tocar Z5 deja solo Z7", () => {
    const onCambio = pintar({ zona_foco: ["Z5", "Z7"] });
    expect(screen.getByRole("button", { name: "Z5 carrera" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Z7 carrera" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Z4 carrera" }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Z5 carrera" }));
    expect(onCambio).toHaveBeenLastCalledWith(expect.objectContaining({ zona_foco: "Z7" }));
  });
});
