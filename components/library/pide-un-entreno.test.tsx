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
  it("busca y enseña lo suyo, con «Proponer uno nuevo» debajo (44 px) sin llamar a la IA; Poner entrega su peldaño", async () => {
    buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: PEDIDO, nivel: 10, filas: [SUYA] } });
    const onPoner = vi.fn();
    render(<PideUnEntreno onPoner={onPoner} />);
    escribir("2 h bici series Z4");
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    await screen.findByText("Tuyo · N10 #1");
    expect(buscarEntreno).toHaveBeenCalledWith(expect.objectContaining({ texto: "2 h bici series Z4" }));
    const nuevo = screen.getByRole("button", { name: "Proponer uno nuevo" });
    expect(nuevo.className).toContain("min-h-11");
    expect(proponerConIA).not.toHaveBeenCalled();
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
    const ia = await screen.findByRole("button", { name: "Proponer uno nuevo" });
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

  it("CON resultados: «Proponer uno nuevo» llama una vez, girando y apagado mientras tanto; la propuesta entra ARRIBA y se guarda y se pone", async () => {
    buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: PEDIDO, nivel: 10, filas: [SUYA] } });
    let responder!: (v: unknown) => void;
    proponerConIA.mockReturnValue(new Promise((r) => (responder = r)));
    guardarPropuestaEnLaBiblioteca.mockResolvedValue({ ok: true, data: { workout_ids: [5, 6, 7], base_id: 6, bloque_n: 2, deshacer: {} } });
    const onPoner = vi.fn();
    render(<PideUnEntreno onPoner={onPoner} />);
    escribir("2 h bici series Z4");
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    await screen.findByText("Tuyo · N10 #1");
    const nuevo = screen.getByRole("button", { name: "Proponer uno nuevo" });
    fireEvent.click(nuevo);
    await waitFor(() => expect((nuevo as HTMLButtonElement).disabled).toBe(true));
    expect(nuevo.querySelector(".animate-spin")).not.toBeNull();
    fireEvent.click(nuevo);
    expect(proponerConIA).toHaveBeenCalledTimes(1);
    expect(proponerConIA).toHaveBeenCalledWith(expect.objectContaining({ texto: "2 h bici series Z4", excluir: [] }));
    responder({ ok: true, data: { tipo: "propuesto", busqueda: { pedido: PEDIDO, nivel: 10, filas: [SUYA] }, propuesta: PROPUESTA } });
    await screen.findByText("IA · nueva");
    expect((nuevo as HTMLButtonElement).disabled).toBe(false);
    // Arriba: la primera fila del cuerpo es la propuesta; debajo, lo suyo.
    const cuerpo = screen.getByText("IA · nueva").closest("tbody")!;
    expect(cuerpo.querySelector("tr")!.textContent).toContain("IA · nueva");
    expect(screen.getByText("Tuyo · N10 #1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Guardar en la biblioteca" }));
    await screen.findByRole("button", { name: "Deshacer" });
    fireEvent.click(screen.getByRole("button", { name: "Poner" }));
    await waitFor(() => expect(onPoner).toHaveBeenCalledWith(expect.objectContaining({ workout_id: 6, origen: "propuesto", duracion_s: 7200 })));
  });

  it("pulsar otra vez propone OTRO: manda lo ya propuesto para excluirlo y el nuevo entra arriba", async () => {
    buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: PEDIDO, nivel: 10, filas: [SUYA] } });
    const OTRA = { ...PROPUESTA, principal: "5x6’Z4 r=3’Z1", pasos: [{ papel: "base" as const, texto: "5x6’Z4 r=3’Z1", etiqueta: null }] };
    proponerConIA
      .mockResolvedValueOnce({ ok: true, data: { tipo: "propuesto", busqueda: { pedido: PEDIDO, nivel: 10, filas: [SUYA] }, propuesta: PROPUESTA } })
      .mockResolvedValueOnce({ ok: true, data: { tipo: "propuesto", busqueda: { pedido: PEDIDO, nivel: 10, filas: [SUYA] }, propuesta: OTRA } });
    render(<PideUnEntreno />);
    escribir("2 h bici series Z4");
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Proponer uno nuevo" }));
    await screen.findByText("IA · nueva");
    fireEvent.click(screen.getByRole("button", { name: "Proponer uno nuevo" }));
    await waitFor(() => expect(screen.getAllByText("IA · nueva")).toHaveLength(2));
    expect(proponerConIA).toHaveBeenCalledTimes(2);
    expect(proponerConIA.mock.calls[1]![0]).toEqual(expect.objectContaining({ excluir: ["8x3’Z4 r=2’Z1"] }));
    const primera = screen.getAllByText("IA · nueva")[0]!.closest("tr")!;
    expect(primera.textContent).toContain("5x6’Z4 r=3’Z1");
  });

  it("si la IA falla sin propuesta: el motivo corto, sin fila nueva, y el botón vuelve", async () => {
    buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: PEDIDO, nivel: 10, filas: [SUYA] } });
    proponerConIA.mockResolvedValue({
      ok: true,
      data: { tipo: "fallo", busqueda: { pedido: PEDIDO, nivel: 10, filas: [SUYA] }, error: "La IA no ha devuelto un entreno. Inténtalo de nuevo.", propuesta: null },
    });
    render(<PideUnEntreno />);
    escribir("2 h bici series Z4");
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Proponer uno nuevo" }));
    expect((await screen.findByRole("alert")).textContent).toBe("La IA no ha devuelto un entreno. Inténtalo de nuevo.");
    expect(screen.queryByText("IA · nueva")).toBeNull();
    expect(screen.getByText("Tuyo · N10 #1")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Proponer uno nuevo" }) as HTMLButtonElement).disabled).toBe(false);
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
    fireEvent.click(await screen.findByRole("button", { name: "Proponer uno nuevo" }));
    await screen.findByText(/35 repeticiones/);
    expect(screen.getByRole("alert").textContent).toBe("La propuesta no pasa la verificación.");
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
    fireEvent.click(await screen.findByRole("button", { name: "Proponer uno nuevo" }));
    await screen.findByText("IA · nueva");
    expect(buscarEntreno).toHaveBeenCalledWith(expect.objectContaining({ nivel: 10, disciplina: "ciclismo", zona: "Z4" }));
    const tabla = screen.getByRole("table", { name: "Cómo le queda a cada nivel" });
    const filas = tabla.querySelectorAll("tr");
    expect([...filas].map((f) => f.querySelector("th")?.textContent)).toEqual(["N10", "N7 · Ana, Luis"]);
    expect(filas[0]!.querySelector("td")?.textContent).toBe("8x3’Z4 r=2’Z1");
    expect(filas[1]!.querySelector("td")?.textContent).toBe("6x3’Z4 r=2’Z1máquina");
  });

  it("en la biblioteca (sin onPoner) no hay «Poner», pero sí «Proponer uno nuevo» y su «Guardar»", async () => {
    buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: PEDIDO, nivel: 10, filas: [SUYA] } });
    proponerConIA.mockResolvedValue({ ok: true, data: { tipo: "propuesto", busqueda: { pedido: PEDIDO, nivel: 10, filas: [SUYA] }, propuesta: PROPUESTA } });
    guardarPropuestaEnLaBiblioteca.mockResolvedValue({ ok: true, data: { workout_ids: [6], base_id: 6, bloque_n: 2, deshacer: {} } });
    const onGuardado = vi.fn();
    render(<PideUnEntreno onGuardado={onGuardado} />);
    escribir("2 h bici series Z4");
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    fireEvent.click(await screen.findByText("16x1’ PZ4 en llano. R’:1’PZ1"));
    expect(screen.queryByRole("button", { name: "Poner" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Proponer uno nuevo" }));
    await screen.findByText("IA · nueva");
    fireEvent.click(screen.getByRole("button", { name: "Guardar en la biblioteca" }));
    await screen.findByRole("button", { name: "Deshacer" });
    expect(onGuardado).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Poner" })).toBeNull();
  });
});
