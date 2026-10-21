import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/app/(app)/periodization/copiar-sesion-actions", () => ({
  componerSesionesParaPegar: vi.fn(async () => ({ ok: true, data: {} })),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

import { toast } from "sonner";
import { BotonCopiar } from "@/components/publish/copiar-para-tp";

const writeText = vi.fn<(t: string) => Promise<void>>(async () => {});

afterEach(() => {
  writeText.mockClear();
  vi.mocked(toast.error).mockClear();
});

function conPortapapeles() {
  // jsdom no trae `ClipboardItem`: va por `writeText`, el camino de respaldo.
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
}

describe("<BotonCopiar />", () => {
  it("copia el texto y dice «Copiado»", async () => {
    conPortapapeles();
    render(<BotonCopiar etiqueta="Copiar semana" texto={async () => "Lun 20 oct\nCarrera · VO2\n16'Z1"} />);
    fireEvent.click(screen.getByRole("button", { name: /Copiar semana/ }));
    await waitFor(() => expect(screen.getByText("Copiado")).toBeTruthy());
    expect(writeText).toHaveBeenCalledWith("Lun 20 oct\nCarrera · VO2\n16'Z1");
  });

  it("solo icono: la etiqueta es su nombre accesible", () => {
    conPortapapeles();
    render(<BotonCopiar soloIcono etiqueta="Copiar día" texto={async () => "x"} />);
    expect(screen.getByRole("button", { name: "Copiar día" })).toBeTruthy();
  });

  it("un fallo al componer se DICE y no copia nada", async () => {
    conPortapapeles();
    render(<BotonCopiar etiqueta="Copiar día" texto={async () => Promise.reject(new Error("No se pudo leer el calentamiento"))} />);
    fireEvent.click(screen.getByRole("button", { name: /Copiar día/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo leer el calentamiento"));
    expect(writeText).not.toHaveBeenCalled();
  });
});
