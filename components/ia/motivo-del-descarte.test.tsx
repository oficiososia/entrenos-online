// @vitest-environment jsdom

/**
 * Los botones del motivo: opcionales, uno pulsado a la vez, «Otro» abre una
 * línea que se guarda al salir o con Intro, y sin registro no se pintan.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const ponerMotivo = vi.fn(async () => true);
vi.mock("@/app/(app)/retroalimentacion-actions", () => ({ ponerMotivoDelDescarte: (...a: unknown[]) => ponerMotivo(...(a as [])) }));

import { MotivoDelDescarte } from "./motivo-del-descarte";

const ID = "60000000-0000-0000-0000-000000000001";

describe("MotivoDelDescarte", () => {
  beforeEach(() => ponerMotivo.mockClear());

  it("sin decisión registrada no pinta nada", () => {
    const { container } = render(<MotivoDelDescarte decisionId={null} />);
    expect(container.firstChild).toBeNull();
  });

  it("cinco botones; pulsar uno lo guarda y lo marca", () => {
    render(<MotivoDelDescarte decisionId={ID} />);
    const botones = screen.getAllByRole("button");
    expect(botones.map((b) => b.textContent)).toEqual(["Muy duro", "Muy suave", "No encaja", "Formato", "Otro"]);
    fireEvent.click(screen.getByRole("button", { name: "Muy duro" }));
    expect(ponerMotivo).toHaveBeenCalledWith(ID, { codigo: "muy_duro" });
    expect(screen.getByRole("button", { name: "Muy duro" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("«Otro» abre una línea; vacía no manda texto, con texto lo guarda una vez", () => {
    render(<MotivoDelDescarte decisionId={ID} />);
    fireEvent.click(screen.getByRole("button", { name: "Otro" }));
    expect(ponerMotivo).toHaveBeenLastCalledWith(ID, { codigo: "otro" });
    const linea = screen.getByRole("textbox", { name: "Otro motivo" });
    fireEvent.blur(linea);
    expect(ponerMotivo).toHaveBeenCalledTimes(1);
    fireEvent.change(linea, { target: { value: "  ya hizo series ayer " } });
    fireEvent.keyDown(linea, { key: "Enter" });
    fireEvent.blur(linea);
    expect(ponerMotivo).toHaveBeenCalledTimes(2);
    expect(ponerMotivo).toHaveBeenLastCalledWith(ID, { codigo: "otro", texto: "ya hizo series ayer" });
  });
});
