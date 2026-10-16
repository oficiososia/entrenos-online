// @vitest-environment jsdom

/**
 * «Pide un entreno»: la línea de pedido y su tabla. La lectura del pedido es la
 * de verdad (`leerPedido`); las server actions, mockeadas (tocan
 * `next/headers`), y ninguna llama a un proveedor.
 */

import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const buscarEntreno = vi.fn();
const proponerConIA = vi.fn();
const leerPedidoConIA = vi.fn();
const guardarPropuestaEnLaBiblioteca = vi.fn();
const deshacerGuardarPropuesta = vi.fn();
vi.mock("@/app/(app)/library/pedido-actions", () => ({
  buscarEntreno: (...a: unknown[]) => buscarEntreno(...a),
  proponerConIA: (...a: unknown[]) => proponerConIA(...a),
  leerPedidoConIA: (...a: unknown[]) => leerPedidoConIA(...a),
  guardarPropuestaEnLaBiblioteca: (...a: unknown[]) => guardarPropuestaEnLaBiblioteca(...a),
  deshacerGuardarPropuesta: (...a: unknown[]) => deshacerGuardarPropuesta(...a),
}));
const generarDiezNiveles = vi.fn();
vi.mock("@/app/(app)/library/generar-diez-niveles-actions", () => ({
  generarDiezNiveles: (...a: unknown[]) => generarDiezNiveles(...a),
}));
vi.mock("@/app/(app)/periodization/copiar-sesion-actions", () => ({
  componerSesionParaCopiar: vi.fn(async () => ({ ok: false, error: "—" })),
}));

import { PideUnEntreno } from "@/components/library/pide-un-entreno";
import { leerPedido } from "@/lib/library/pedido/leer-pedido";
import type { FilaDelPedido } from "@/lib/library/pedido/buscar";
import type { PropuestaParaEnsenar } from "@/lib/library/pedido/pedir";

const PEDIDO = leerPedido("2 h bici series Z4");

const SUYA: FilaDelPedido = {
  clave: "w1261",
  origen: "tuyo",
  workout_id: 1261,
  semilla_id: null,
  nivel: 10,
  objetivo: "mantenimiento",
  variation_index: 1,
  texto: "16x1’ PZ4 en llano. R’:1’PZ1",
  lineas: ["29’ Z1-Z2", "20’ progresivo", "16x1’ PZ4 en llano. R’:1’PZ1", "29’ Z1-Z2", "10’ Z1"],
  principal: 1920,
  resto: 3480,
  unidad: "s",
  volumen: 960,
  sin_total: false,
  en_banda: true,
};

const PROPUESTA: PropuestaParaEnsenar = {
  objetivo: "desarrollo_generico",
  nivel: 10,
  principal: "8x3’Z4 r=2’Z1",
  contexto: null,
  lineas: ["8x3’Z4 r=2’Z1"],
  pasos: [
    { papel: "descarga", texto: "6x3’Z4 r=2’Z1", etiqueta: null },
    { papel: "base", texto: "8x3’Z4 r=2’Z1", etiqueta: null },
    { papel: "carga", texto: "9x3’Z4 r=2’Z1", etiqueta: "+1 rep" },
  ],
  niveles: [
    { nivel: 7, texto: "6x3’Z4 r=2’Z1" },
    { nivel: 10, texto: "8x3’Z4 r=2’Z1" },
  ],
  ok: true,
  violaciones: [],
  costeUsd: 0.004,
};

function escribir(texto: string) {
  fireEvent.change(screen.getByLabelText("Pide un entreno"), { target: { value: texto } });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("PideUnEntreno", () => {
  it("busca, enseña lo suyo y no ofrece la IA si hay algo que encaja; Poner entrega su peldaño", async () => {
    buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: PEDIDO, nivel: 10, filas: [SUYA] } });
    const onPoner = vi.fn();
    render(<PideUnEntreno onPoner={onPoner} />);
    escribir("2 h bici series Z4");
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    await screen.findByText("Tuyo · N10 #1");
    expect(buscarEntreno).toHaveBeenCalledWith(expect.objectContaining({ texto: "2 h bici series Z4" }));
    expect(screen.queryByText(/Proponer con la IA/)).toBeNull();
    fireEvent.click(screen.getByText("16x1’ PZ4 en llano. R’:1’PZ1"));
    fireEvent.click(screen.getByRole("button", { name: "Poner" }));
    await waitFor(() => expect(onPoner).toHaveBeenCalledWith(expect.objectContaining({ workout_id: 1261, duracion_s: 7200, origen: "tuyo" })));
  });

  it("lo que falta se pregunta con botones", () => {
    render(<PideUnEntreno />);
    escribir("2 h bici");
    fireEvent.click(screen.getByRole("button", { name: "Z4" }));
    expect((screen.getByLabelText("Pide un entreno") as HTMLInputElement).value).toBe("2 h bici Z4");
  });

  it("sin nada que encaje: la IA solo con su clic, su escalera y cómo le queda a cada nivel; Guardar y después Poner", async () => {
    buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: PEDIDO, nivel: 7, filas: [] } });
    proponerConIA.mockResolvedValue({ ok: true, data: { tipo: "propuesto", busqueda: { pedido: PEDIDO, nivel: 7, filas: [] }, propuesta: PROPUESTA } });
    guardarPropuestaEnLaBiblioteca.mockResolvedValue({ ok: true, data: { workout_ids: [5, 6, 7], base_id: 6, bloque_n: 1, deshacer: {} } });
    const onPoner = vi.fn();
    render(<PideUnEntreno onPoner={onPoner} nivel={7} bloque={{ semana: 1, semanas: 4, patron: "3+1" }} />);
    escribir("2 h bici series Z4");
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    const ia = await screen.findByRole("button", { name: /Proponer con la IA/ });
    expect(proponerConIA).not.toHaveBeenCalled();
    fireEvent.click(ia);
    await screen.findByText("IA · nueva");
    expect(proponerConIA).toHaveBeenCalledWith(expect.objectContaining({ nivel: 7, bloque: { semana: 1, semanas: 4, patron: "3+1" } }));
    expect(screen.getByLabelText("Escalera del bloque")).toBeTruthy();
    expect(screen.getByLabelText("Cómo le queda a cada nivel").textContent).toContain("N7");
    fireEvent.click(screen.getByRole("button", { name: "Guardar en la biblioteca" }));
    await screen.findByRole("button", { name: "Deshacer" });
    expect(guardarPropuestaEnLaBiblioteca).toHaveBeenCalledWith(
      expect.objectContaining({ pasos: ["6x3’Z4 r=2’Z1", "8x3’Z4 r=2’Z1", "9x3’Z4 r=2’Z1"], base: 1, nivel: 10, objetivo: "desarrollo_generico" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Poner" }));
    await waitFor(() => expect(onPoner).toHaveBeenCalledWith(expect.objectContaining({ workout_id: 6, origen: "propuesto" })));
  });

  it("el mismo pedido, escrito de otra manera, no vuelve a llamar a la IA en esta pantalla", async () => {
    buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: PEDIDO, nivel: 10, filas: [] } });
    proponerConIA.mockResolvedValue({ ok: true, data: { tipo: "propuesto", busqueda: { pedido: PEDIDO, nivel: 10, filas: [] }, propuesta: PROPUESTA } });
    render(<PideUnEntreno />);
    escribir("2 h bici series Z4");
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    fireEvent.click(await screen.findByRole("button", { name: /Proponer con la IA/ }));
    await screen.findByText("IA · nueva");
    escribir("dos horas de bici, series en zona 4");
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    fireEvent.click(await screen.findByRole("button", { name: /Proponer con la IA/ }));
    await screen.findByText("IA · nueva");
    expect(proponerConIA).toHaveBeenCalledTimes(1);
  });

  it("una propuesta que no pasa la verificación se enseña con lo que falla y «Guardar» apagado", async () => {
    buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: PEDIDO, nivel: 10, filas: [] } });
    proponerConIA.mockResolvedValue({
      ok: true,
      data: {
        tipo: "fallo",
        busqueda: { pedido: PEDIDO, nivel: 10, filas: [] },
        error: "La propuesta no pasa la verificación.",
        propuesta: { ...PROPUESTA, ok: false, violaciones: ["35 repeticiones: menos de 30 siempre"] },
      },
    });
    render(<PideUnEntreno />);
    escribir("2 h bici series Z4");
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    fireEvent.click(await screen.findByRole("button", { name: /Proponer con la IA/ }));
    await screen.findByText(/35 repeticiones/);
    expect((screen.getByRole("button", { name: "Guardar en la biblioteca" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("en el grupo: busca en N10 con la zona del pop-up, y la tabla es LA de niveles, con los del grupo y sus nombres", async () => {
    buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: PEDIDO, nivel: 10, filas: [] } });
    proponerConIA.mockResolvedValue({ ok: true, data: { tipo: "propuesto", busqueda: { pedido: PEDIDO, nivel: 10, filas: [] }, propuesta: PROPUESTA } });
    render(
      <PideUnEntreno
        disciplina="ciclismo"
        zona="Z4"
        paraQuien={() => ({ tipo: "grupo", niveles: [{ nivel: 7, nombres: ["Ana", "Luis"] }] })}
        onPoner={vi.fn()}
      />,
    );
    escribir("2 h series");
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    fireEvent.click(await screen.findByRole("button", { name: /Proponer con la IA/ }));
    await screen.findByText("IA · nueva");
    expect(buscarEntreno).toHaveBeenCalledWith(expect.objectContaining({ nivel: 10, disciplina: "ciclismo", zona: "Z4" }));
    const tabla = screen.getByRole("table", { name: "Cómo le queda a cada nivel" });
    const filas = tabla.querySelectorAll("tr");
    expect([...filas].map((f) => f.querySelector("th")?.textContent)).toEqual(["N10", "N7 · Ana, Luis"]);
    expect(filas[0]!.querySelector("td")?.textContent).toBe("8x3’Z4 r=2’Z1");
    expect(filas[1]!.querySelector("td")?.textContent).toBe("6x3’Z4 r=2’Z1máquina");
  });

  it("en la biblioteca (sin onPoner) no hay «Poner»", async () => {
    buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: PEDIDO, nivel: 10, filas: [SUYA] } });
    render(<PideUnEntreno />);
    escribir("2 h bici series Z4");
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    fireEvent.click(await screen.findByText("16x1’ PZ4 en llano. R’:1’PZ1"));
    expect(screen.queryByRole("button", { name: "Poner" })).toBeNull();
  });
});
