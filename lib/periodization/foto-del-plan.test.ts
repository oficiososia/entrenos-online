/**
 * `cargarFotoDelPlan`: los tres estados (ok, no existe, error) y que la fila
 * «Test» solo se enseña si el entrenador la tiene encendida.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchFoto = vi.fn();
const reserva = vi.fn();

vi.mock("./fetch-foto", () => ({ fetchPeriodizationFoto: (id: string) => fetchFoto(id) }));
vi.mock("@/lib/ajustes/funciones-en-reserva-queries", () => ({ leerFuncionesEnReserva: () => reserva() }));

import { cargarFotoDelPlan } from "./foto-del-plan";

const FOTO = { periodization: { id: "p1" }, weeks: [] };

describe("cargarFotoDelPlan", () => {
  beforeEach(() => {
    fetchFoto.mockReset();
    reserva.mockReset();
    reserva.mockResolvedValue({ estado: "ok", visibles: [] });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("ok: la foto y, por defecto, sin la fila Test", async () => {
    fetchFoto.mockResolvedValue(FOTO);
    expect(await cargarFotoDelPlan("p1")).toEqual({ estado: "ok", foto: FOTO, mostrarTest: false });
    expect(fetchFoto).toHaveBeenCalledWith("p1");
  });

  it("con la función «semana_test» encendida, la fila Test se enseña", async () => {
    fetchFoto.mockResolvedValue(FOTO);
    reserva.mockResolvedValue({ estado: "ok", visibles: ["semana_test"] });
    expect(await cargarFotoDelPlan("p1")).toMatchObject({ estado: "ok", mostrarTest: true });
  });

  it("no existe: estado propio, no un error", async () => {
    fetchFoto.mockResolvedValue(null);
    expect(await cargarFotoDelPlan("p1")).toEqual({ estado: "no_existe" });
  });

  it("un fallo de lectura es un error, nunca «no hay foto»", async () => {
    fetchFoto.mockRejectedValue(new Error("statement timeout"));
    expect(await cargarFotoDelPlan("p1")).toEqual({ estado: "error", mensaje: "statement timeout" });
  });
});
