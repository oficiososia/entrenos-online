// @vitest-environment jsdom

/**
 * La tarjeta «Técnica de natación» (atleta y grupo): un chip de 44 px por
 * carencia del repertorio de Swim Pro, una nota libre, y guardar va a la
 * acción del atleta o a la del grupo según el destino. Sin la columna, el
 * aviso y nada que guardar.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  atleta: vi.fn(async () => ({ ok: true as const, tecnica: null })),
  grupo: vi.fn(async () => ({ ok: true as const, tecnica: null })),
}));
vi.mock("@/app/(app)/athletes/[id]/tecnica-natacion-actions", () => ({ guardarTecnicaDelAtletaAction: h.atleta }));
vi.mock("@/app/(app)/athletes/grupos-actions", () => ({ guardarTecnicaDelGrupoAction: h.grupo }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { TecnicaNatacionCard } = await import("@/components/athletes/tecnica-natacion-card");
const { SWIM_CARENCIA_CODES, SWIM_CARENCIAS } = await import("@/lib/ai/swim/technique-drills");

afterEach(() => {
  cleanup();
  h.atleta.mockClear();
  h.grupo.mockClear();
});

describe("TecnicaNatacionCard", () => {
  it("un chip de 44 px por carencia del repertorio, con lo guardado marcado", () => {
    render(
      <TecnicaNatacionCard destino={{ tipo: "atleta", id: "a1" }} inicial={{ carencias: ["patada"], nota: "bilateral" }} />,
    );
    const chips = screen.getAllByRole("button", { pressed: undefined }).filter((b) => b.hasAttribute("aria-pressed"));
    expect(chips.map((c) => c.textContent)).toEqual(SWIM_CARENCIA_CODES.map((c) => SWIM_CARENCIAS[c].label));
    for (const c of chips) expect(c.className).toContain("min-h-11");
    expect(screen.getByRole("button", { name: "Patada" }).getAttribute("aria-pressed")).toBe("true");
    expect((screen.getByLabelText("Nota") as HTMLTextAreaElement).value).toBe("bilateral");
  });

  it("en el atleta, guarda con su acción", async () => {
    render(<TecnicaNatacionCard destino={{ tipo: "atleta", id: "a1" }} inicial={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Patada" }));
    fireEvent.click(screen.getByRole("button", { name: "Agarre / codo caído" }));
    fireEvent.change(screen.getByLabelText("Nota"), { target: { value: "sobre todo al respirar" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar técnica" }));
    await waitFor(() => expect(h.atleta).toHaveBeenCalled());
    expect(h.atleta).toHaveBeenCalledWith("a1", {
      carencias: ["agarre_codo_caido", "patada"],
      nota: "sobre todo al respirar",
    });
    expect(h.grupo).not.toHaveBeenCalled();
  });

  it("en el grupo, guarda con la del grupo; desmarcar quita", async () => {
    render(<TecnicaNatacionCard destino={{ tipo: "grupo", id: "g1" }} inicial={{ carencias: ["respiracion"], nota: null }} />);
    fireEvent.click(screen.getByRole("button", { name: "Respiración" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar técnica" }));
    await waitFor(() => expect(h.grupo).toHaveBeenCalledWith("g1", { carencias: [], nota: "" }));
  });

  it("sin la columna: aviso y nada que guardar", () => {
    render(<TecnicaNatacionCard destino={{ tipo: "grupo", id: "g1" }} inicial={null} pendiente />);
    expect(screen.getByRole("status").textContent).toMatch(/20261017220000_tecnica_natacion/);
    expect((screen.getByRole("button", { name: "Guardar técnica" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("si guardar falla, lo dice", async () => {
    h.atleta.mockResolvedValueOnce({ ok: false, error: "No se ha guardado la técnica" } as never);
    render(<TecnicaNatacionCard destino={{ tipo: "atleta", id: "a1" }} inicial={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Guardar técnica" }));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "No se ha guardado la técnica");
  });
});
