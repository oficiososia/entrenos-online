// @vitest-environment jsdom

/** La lista genérica de «Últimos cambios»: su botón por tipo, el aviso de arrastre y sin tabla. */

import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const avisos = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: avisos }));

import { UltimosCambios } from "./ultimos-cambios";
import type { CambioEnLaLista } from "@/lib/ultimos-cambios/cambios";

const c = (id: string, que: string, extra: Partial<CambioEnLaLista> = {}): CambioEnLaLista => ({
  id,
  que,
  fecha: "2026-12-20T10:00:00Z",
  deshecho: false,
  boton: "Deshacer",
  aviso: null,
  ...extra,
});

beforeEach(() => vi.clearAllMocks());

describe("UltimosCambios", () => {
  it("deshace uno sin nada encima a la primera y relee", async () => {
    const cargar = vi.fn(async () => ({ ok: true as const, data: [c("1", "Guardado en N10 como #4")] }));
    const deshacer = vi.fn(async () => ({ ok: true as const }));
    render(<UltimosCambios titulo="Biblioteca" cargar={cargar} deshacer={deshacer} />);
    fireEvent.click(await screen.findByRole("button", { name: "Deshacer" }));
    await waitFor(() => expect(deshacer).toHaveBeenCalledWith("1"));
    await waitFor(() => expect(cargar).toHaveBeenCalledTimes(2));
  });

  it("con otros encima, avisa antes; lo descartado se «Recupera»; lo deshecho no tiene botón", async () => {
    const cargar = vi.fn(async () => ({
      ok: true as const,
      data: [
        c("1", "Bajado el #4", { aviso: "Encima hay 1 cambio en el mismo sitio" }),
        c("2", "Descartado «8x50Z6»", { boton: "Recuperar" }),
        c("3", "Guardado en N9", { deshecho: true, boton: null }),
      ],
    }));
    const deshacer = vi.fn(async () => ({ ok: true as const }));
    render(<UltimosCambios titulo="Biblioteca" cargar={cargar} deshacer={deshacer} />);
    const boton = await screen.findByRole("button", { name: "Deshacer" });
    expect(screen.getByRole("button", { name: "Recuperar" })).toBeTruthy();
    expect(screen.getByText("Deshecho")).toBeTruthy();
    fireEvent.click(boton);
    expect(deshacer).not.toHaveBeenCalled();
    expect(await screen.findByText("Encima hay 1 cambio en el mismo sitio")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Deshacer igualmente" }));
    await waitFor(() => expect(deshacer).toHaveBeenCalledWith("1"));
  });

  it("sin la tabla lo dice, no «nada»", async () => {
    render(
      <UltimosCambios titulo="Biblioteca" cargar={async () => ({ ok: true, data: [], sinTabla: true })} deshacer={vi.fn()} />,
    );
    expect(await screen.findByText("El historial aún no está activado en la base.")).toBeTruthy();
  });
});
