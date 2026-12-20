// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const leer = vi.fn();
const enviar = vi.fn();
const guardar = vi.fn();
vi.mock("@/app/(app)/temporada/reloj-actions", () => ({
  leerElReloj: (...a: unknown[]) => leer(...a),
  enviarElRelojAhora: (...a: unknown[]) => enviar(...a),
  guardarSemanasDelReloj: (...a: unknown[]) => guardar(...a),
}));

import { EstadoDelReloj } from "./estado-del-reloj";

const ok = (over: Record<string, unknown> = {}) => ({
  ok: true,
  frase: "En el reloj hasta el 3 ene",
  conectado: true,
  semanas: 2,
  ajustable: true,
  porEnviar: 0,
  enviadas: 0,
  fallidas: 0,
  ...over,
});

describe("EstadoDelReloj", () => {
  beforeEach(() => {
    leer.mockReset();
    enviar.mockReset();
    guardar.mockReset();
  });

  it("pinta la frase y el ajuste; sin nada pendiente no hay «Enviar ahora»", async () => {
    leer.mockResolvedValue(ok());
    render(<EstadoDelReloj periodizationId="p1" />);
    expect(await screen.findByText("En el reloj hasta el 3 ene")).toBeTruthy();
    expect((screen.getByLabelText("Semanas por delante") as HTMLSelectElement).value).toBe("2");
    expect(screen.queryByRole("button", { name: /Enviar ahora/ })).toBeNull();
    expect(leer).toHaveBeenCalledWith("p1");
  });

  it("sin intervals.icu: la frase y nada más que tocar el ajuste", async () => {
    leer.mockResolvedValue(ok({ frase: "Sin intervals.icu conectado", conectado: false }));
    render(<EstadoDelReloj periodizationId="p1" />);
    expect(await screen.findByText("Sin intervals.icu conectado")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("con pendientes: «Enviar ahora» manda y pinta el estado nuevo", async () => {
    leer.mockResolvedValue(ok({ frase: "Sin enviar", porEnviar: 3 }));
    enviar.mockResolvedValue(ok({ enviadas: 3 }));
    render(<EstadoDelReloj periodizationId="p1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Enviar ahora (3)" }));
    await waitFor(() => expect(screen.getByText("En el reloj hasta el 3 ene")).toBeTruthy());
    expect(enviar).toHaveBeenCalledWith("p1");
  });

  it("cambiar las semanas las guarda y vuelve a leer", async () => {
    leer.mockResolvedValueOnce(ok()).mockResolvedValueOnce(ok({ semanas: 4, frase: "Sin enviar" }));
    guardar.mockResolvedValue({ ok: true });
    render(<EstadoDelReloj periodizationId="p1" />);
    fireEvent.change(await screen.findByLabelText("Semanas por delante"), { target: { value: "4" } });
    await waitFor(() => expect(screen.getByText("Sin enviar")).toBeTruthy());
    expect(guardar).toHaveBeenCalledWith("p1", 4);
  });

  it("sin la columna no ofrece el ajuste", async () => {
    leer.mockResolvedValue(ok({ ajustable: false }));
    render(<EstadoDelReloj periodizationId="p1" />);
    await screen.findByText("En el reloj hasta el 3 ene");
    expect(screen.queryByLabelText("Semanas por delante")).toBeNull();
  });
});
