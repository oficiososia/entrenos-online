// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const guardar = vi.fn();
vi.mock("@/app/(app)/library/transiciones-actions", () => ({
  guardarTransicion: (x: unknown) => guardar(x),
  deshacerGuardarTransicion: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { TransicionEnLaVentana } from "./transicion";

const escribe = (nombre: string, texto: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: nombre }), { target: { value: texto } });

describe("la pestaña Transición", () => {
  it("sin los dos tramos del brick no deja guardar y dice por qué", () => {
    render(<TransicionEnLaVentana />);
    expect(screen.getByRole("button", { name: "Guardar transición" })).toHaveProperty("disabled", true);
    expect(screen.getByText("Escribe al menos un brick.")).toBeTruthy();
    escribe("Brick 1 · tramo 1", "10' Z3");
    expect(screen.getByText("El brick 1 necesita dos disciplinas.")).toBeTruthy();
  });

  it("suma el volumen con las vueltas y guarda sin los tramos vacíos", async () => {
    guardar.mockResolvedValue({ ok: true, data: { session_id: "s", nombre: "Transición Bici→Carrera ×3" } });
    const onGuardado = vi.fn();
    render(<TransicionEnLaVentana onGuardado={onGuardado} />);
    escribe("Brick 1 · tramo 1", "10' Z3");
    escribe("Brick 1 · tramo 2", "2000 Z3");
    fireEvent.change(screen.getByRole("spinbutton", { name: "Vueltas del brick 1" }), { target: { value: "3" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: /Descanso entre vueltas del brick 1/ }), { target: { value: "2" } });
    expect(screen.getByLabelText("Volumen de la transición").textContent).toMatch(/Bici 30.*Carrera 6.*descanso 4/);
    expect(screen.getByText("Por tramos (6)")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Guardar transición" }));
    await waitFor(() => expect(onGuardado).toHaveBeenCalled());
    expect(guardar).toHaveBeenCalledWith({
      calentamiento: null,
      vuelta: null,
      bricks: [
        {
          vueltas: 3,
          descansoS: 120,
          tramos: [
            { disciplina: "ciclismo", texto: "10' Z3" },
            { disciplina: "carrera", texto: "2000 Z3" },
          ],
        },
      ],
    });
  });
});
