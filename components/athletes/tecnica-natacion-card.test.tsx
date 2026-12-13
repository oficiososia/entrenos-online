// @vitest-environment jsdom

/**
 * La tarjeta «Técnica de natación» (atleta y grupo): un chip de 44 px por
 * carencia del repertorio de Swim Pro, una nota libre, y guardar va a la
 * acción del atleta o a la del grupo según el destino. Sin la columna, el
 * aviso y nada que guardar.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const h = vi.hoisted(() => ({
  atleta: vi.fn(async () => ({ ok: true as const, tecnica: null })),
  grupo: vi.fn(async () => ({ ok: true as const, tecnica: null })),
  piscinaAtleta: vi.fn(async (_id: string, p: 25 | 50 | null) => ({ ok: true as const, piscina: p })),
  piscinaGrupo: vi.fn(async (_id: string, p: 25 | 50 | null) => ({ ok: true as const, piscina: p })),
}));
vi.mock("@/app/(app)/athletes/[id]/tecnica-natacion-actions", () => ({
  guardarTecnicaDelAtletaAction: h.atleta,
  guardarPiscinaDelAtletaAction: h.piscinaAtleta,
}));
vi.mock("@/app/(app)/athletes/grupos-actions", () => ({
  guardarTecnicaDelGrupoAction: h.grupo,
  guardarPiscinaDelGrupoAction: h.piscinaGrupo,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { TecnicaNatacionCard } = await import("@/components/athletes/tecnica-natacion-card");
const { SWIM_CARENCIA_CODES, SWIM_CARENCIAS } = await import("@/lib/ai/swim/technique-drills");

afterEach(() => {
  cleanup();
  h.atleta.mockClear();
  h.grupo.mockClear();
  h.piscinaAtleta.mockClear();
  h.piscinaGrupo.mockClear();
});

describe("TecnicaNatacionCard", () => {
  it("si no se pudo leer la técnica del grupo, lo dice (no la pinta como «sin carencias del grupo»; 02 M4)", () => {
    render(<TecnicaNatacionCard destino={{ tipo: "atleta", id: "a1" }} inicial={null} errorDelGrupo="Máster" />);
    expect(screen.getByRole("alert").textContent).toBe("No se pudo leer la técnica del grupo Máster.");
  });

  it("un chip de 44 px por carencia del repertorio, con lo guardado marcado", () => {
    render(
      <TecnicaNatacionCard destino={{ tipo: "atleta", id: "a1" }} inicial={{ carencias: ["patada"], nota: "bilateral" }} />,
    );
    const chips = within(screen.getByRole("group", { name: "Carencias de técnica" })).getAllByRole("button");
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
    fireEvent.blur(screen.getByLabelText("Nota"));
    await waitFor(() => expect(h.atleta).toHaveBeenLastCalledWith("a1", {
      carencias: ["agarre_codo_caido", "patada"],
      nota: "sobre todo al respirar",
    }));
    expect(h.atleta).toHaveBeenCalledWith("a1", {
      carencias: ["agarre_codo_caido", "patada"],
      nota: "sobre todo al respirar",
    });
    expect(h.grupo).not.toHaveBeenCalled();
  });

  it("en el grupo, guarda con la del grupo; desmarcar quita", async () => {
    render(<TecnicaNatacionCard destino={{ tipo: "grupo", id: "g1" }} inicial={{ carencias: ["respiracion"], nota: null }} />);
    fireEvent.click(screen.getByRole("button", { name: "Respiración" }));
    await waitFor(() => expect(h.grupo).toHaveBeenCalledWith("g1", { carencias: [], nota: "" }));
    expect(screen.queryByRole("button", { name: "Guardar técnica" })).toBeNull();
  });

  it("cada toque se guarda al momento, sin botón; uno tras otro y con lo último", async () => {
    render(<TecnicaNatacionCard destino={{ tipo: "atleta", id: "a1" }} inicial={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Patada" }));
    fireEvent.click(screen.getByRole("button", { name: "Respiración" }));
    await waitFor(() => expect(h.atleta).toHaveBeenLastCalledWith("a1", { carencias: ["respiracion", "patada"], nota: "" }));
  });

  it("la nota a medias se guarda al desmontar la tarjeta (cambiar de chip de mesociclo)", async () => {
    const { unmount } = render(<TecnicaNatacionCard destino={{ tipo: "grupo", id: "g1" }} inicial={null} />);
    fireEvent.change(screen.getByLabelText("Nota"), { target: { value: "bilateral" } });
    expect(h.grupo).not.toHaveBeenCalled();
    unmount();
    await waitFor(() => expect(h.grupo).toHaveBeenCalledWith("g1", { carencias: [], nota: "bilateral" }));
  });

  it("sin la columna: aviso y nada que guardar", () => {
    render(<TecnicaNatacionCard destino={{ tipo: "grupo", id: "g1" }} inicial={null} pendiente />);
    expect(screen.getByRole("status").textContent).toMatch(/20261017220000_tecnica_natacion/);
    expect((screen.getByRole("button", { name: "Patada" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("si guardar falla, lo dice", async () => {
    h.atleta.mockResolvedValueOnce({ ok: false, error: "No se ha guardado la técnica" } as never);
    render(<TecnicaNatacionCard destino={{ tipo: "atleta", id: "a1" }} inicial={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Patada" }));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "No se ha guardado la técnica");
  });

  describe("la piscina: dos chips, 25 y 50", () => {
    it("sin la prop no salen (quien no la pasa, como antes)", () => {
      render(<TecnicaNatacionCard destino={{ tipo: "atleta", id: "a1" }} inicial={null} />);
      expect(screen.queryByRole("group", { name: "Piscina" })).toBeNull();
    });

    it("dos chips de 44 px con la guardada marcada", () => {
      render(<TecnicaNatacionCard destino={{ tipo: "atleta", id: "a1" }} inicial={null} piscina={{ inicial: 50 }} />);
      const chips = within(screen.getByRole("group", { name: "Piscina" })).getAllByRole("button");
      expect(chips.map((c) => c.textContent)).toEqual(["25", "50"]);
      for (const c of chips) expect(c.className).toContain("min-h-11");
      expect(screen.getByRole("button", { name: "Piscina de 50 m" }).getAttribute("aria-pressed")).toBe("true");
      expect(screen.getByRole("button", { name: "Piscina de 25 m" }).getAttribute("aria-pressed")).toBe("false");
    });

    it("en el atleta, tocar 50 la guarda con su acción; tocarla otra vez la quita", async () => {
      render(<TecnicaNatacionCard destino={{ tipo: "atleta", id: "a1" }} inicial={null} piscina={{ inicial: null }} />);
      fireEvent.click(screen.getByRole("button", { name: "Piscina de 50 m" }));
      await waitFor(() => expect(h.piscinaAtleta).toHaveBeenCalledWith("a1", 50));
      await waitFor(() => expect(screen.getByRole("button", { name: "Piscina de 50 m" }).getAttribute("aria-pressed")).toBe("true"));
      fireEvent.click(screen.getByRole("button", { name: "Piscina de 50 m" }));
      await waitFor(() => expect(h.piscinaAtleta).toHaveBeenLastCalledWith("a1", null));
      expect(h.piscinaGrupo).not.toHaveBeenCalled();
    });

    it("en el grupo, con la acción del grupo", async () => {
      render(<TecnicaNatacionCard destino={{ tipo: "grupo", id: "g1" }} inicial={null} piscina={{ inicial: 50 }} />);
      fireEvent.click(screen.getByRole("button", { name: "Piscina de 25 m" }));
      await waitFor(() => expect(h.piscinaGrupo).toHaveBeenCalledWith("g1", 25));
    });

    it("sin la columna: aviso y chips apagados", () => {
      render(<TecnicaNatacionCard destino={{ tipo: "grupo", id: "g1" }} inicial={null} piscina={{ inicial: null, pendiente: true }} />);
      expect(screen.getByText(/20261017230000_piscina_natacion/)).toBeTruthy();
      expect((screen.getByRole("button", { name: "Piscina de 50 m" }) as HTMLButtonElement).disabled).toBe(true);
    });

    it("si guardar falla, lo dice y vuelve a como estaba", async () => {
      h.piscinaAtleta.mockResolvedValueOnce({ ok: false, error: "No se ha guardado la piscina" } as never);
      render(<TecnicaNatacionCard destino={{ tipo: "atleta", id: "a1" }} inicial={null} piscina={{ inicial: 25 }} />);
      fireEvent.click(screen.getByRole("button", { name: "Piscina de 50 m" }));
      expect(await screen.findByText("No se ha guardado la piscina")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Piscina de 25 m" }).getAttribute("aria-pressed")).toBe("true");
    });
  });
});
