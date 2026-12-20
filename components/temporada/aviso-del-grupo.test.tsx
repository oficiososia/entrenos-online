// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const error = vi.fn();
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: (...a: unknown[]) => error(...a) } }));
const entendido = vi.fn();
vi.mock("@/app/(app)/temporada/aviso-del-grupo-actions", () => ({ entendidoAvisoDelGrupoAction: (...a: unknown[]) => entendido(...a) }));

import type { AvisoDelGrupo } from "@/lib/temporada/aviso-del-grupo";

import { AvisosDelGrupo } from "./aviso-del-grupo";

const ATLETA = "10000000-0000-0000-0000-000000000001";
const avisos: AvisoDelGrupo[] = [
  {
    dia: "2026-12-20",
    aplicaciones: ["a2", "a3"],
    sesiones: 3,
    frase: "El grupo cambió 3 sesiones el 20-dic",
    cambios: [
      { huecoId: "h1", tipo: "cambia", fecha: "2026-12-22", titulo: "Rodaje 45' Z2" },
      { huecoId: "h2", tipo: "entra", fecha: "2026-12-23", titulo: "Series 6x400" },
      { huecoId: "h3", tipo: "sale", fecha: "2026-12-24", titulo: null },
    ],
  },
  { dia: "2026-12-19", aplicaciones: ["a1"], sesiones: 1, frase: "El grupo cambió 1 sesión el 19-dic", cambios: [] },
];

describe("AvisosDelGrupo", () => {
  beforeEach(() => {
    entendido.mockReset();
    error.mockReset();
  });

  it("sin avisos no pinta nada", () => {
    const { container } = render(<AvisosDelGrupo athleteId={ATLETA} avisos={[]} />);
    expect(container.innerHTML).toBe("");
  });

  it("«Ver» enseña qué entra, cambia y sale; sin detalle no hay «Ver»", () => {
    render(<AvisosDelGrupo athleteId={ATLETA} avisos={avisos} />);
    expect(screen.getByText("El grupo cambió 3 sesiones el 20-dic")).toBeTruthy();
    expect(screen.getByText("El grupo cambió 1 sesión el 19-dic")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Ver" })).toHaveLength(1);
    expect(screen.queryByText("Rodaje 45' Z2")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver" }));
    const filas = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(filas).toEqual(["Cambia22 dicRodaje 45' Z2", "Entra23 dicSeries 6x400", "Sale24 dicSesión"]);
    fireEvent.click(screen.getByRole("button", { name: "Ocultar" }));
    expect(screen.queryByRole("listitem")).toBeNull();
  });

  it("«Entendido» marca vistas las aplicaciones del día y lo quita", async () => {
    entendido.mockResolvedValue({ ok: true });
    render(<AvisosDelGrupo athleteId={ATLETA} avisos={avisos} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Entendido" })[0]!);
    await waitFor(() => expect(entendido).toHaveBeenCalledWith(ATLETA, ["a2", "a3"]));
    await waitFor(() => expect(screen.queryByText("El grupo cambió 3 sesiones el 20-dic")).toBeNull());
    expect(screen.getByText("El grupo cambió 1 sesión el 19-dic")).toBeTruthy();
  });

  it("si falla, el aviso se queda y lo dice", async () => {
    entendido.mockResolvedValue({ ok: false, error: "No he podido marcar el aviso como visto." });
    render(<AvisosDelGrupo athleteId={ATLETA} avisos={avisos.slice(0, 1)} />);
    fireEvent.click(screen.getByRole("button", { name: "Entendido" }));
    await waitFor(() => expect(error).toHaveBeenCalledWith("No he podido marcar el aviso como visto."));
    expect(screen.getByText("El grupo cambió 3 sesiones el 20-dic")).toBeTruthy();
  });
});
