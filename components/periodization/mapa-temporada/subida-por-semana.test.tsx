// @vitest-environment jsdom
/**
 * «Subida» de la barra del mapa (`SubidaPorSemana`): los tres ritmos y el
 * porcentaje a mano cambian la subida del plan; «La tuya» la quita (null).
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SubidaPorSemana } from "./subida-por-semana";

afterEach(cleanup);

function marcado() {
  return screen.getAllByRole("radio").find((b) => b.getAttribute("aria-checked") === "true")?.textContent ?? null;
}

describe("«Subida» por semana de carga", () => {
  it("sin ajuste está en «La tuya 4 %»; los ritmos mandan su valor y «La tuya» manda null", () => {
    const onCambiar = vi.fn();
    render(<SubidaPorSemana valor={null} onCambiar={onCambiar} />);
    expect(marcado()).toBe("La tuya4 %");
    fireEvent.click(screen.getByRole("radio", { name: /Rápida/ }));
    fireEvent.click(screen.getByRole("radio", { name: /Suave/ }));
    fireEvent.click(screen.getByRole("radio", { name: /La tuya/ }));
    expect(onCambiar.mock.calls).toEqual([[0.065], [0.02], [null]]);
  });

  it("un porcentaje suyo: ningún ritmo marcado; escribir 13 y salir manda 0,13; fuera de rango vuelve al que había", () => {
    const onCambiar = vi.fn();
    render(<SubidaPorSemana valor={0.1} onCambiar={onCambiar} />);
    expect(marcado()).toBeNull();
    const campo = screen.getByLabelText("Subida por semana, en porcentaje") as HTMLInputElement;
    expect(campo.value).toBe("10");
    fireEvent.change(campo, { target: { value: "13" } });
    fireEvent.blur(campo);
    fireEvent.change(campo, { target: { value: "6,5" } });
    fireEvent.blur(campo);
    fireEvent.change(campo, { target: { value: "40" } });
    fireEvent.blur(campo);
    expect(onCambiar.mock.calls).toEqual([[0.13], [0.065]]);
    expect(campo.value).toBe("10");
  });

  it("todo mide 44 px (iPad, sin hover)", () => {
    render(<SubidaPorSemana valor={null} onCambiar={() => {}} />);
    for (const b of screen.getAllByRole("radio")) expect(b.className).toContain("min-h-11");
    expect(screen.getByLabelText("Subida por semana, en porcentaje").closest("label")!.className).toContain("min-h-11");
  });
});
