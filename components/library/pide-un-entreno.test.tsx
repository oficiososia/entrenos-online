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
const nivelesDelTextoCorregido = vi.fn();
vi.mock("@/app/(app)/library/pedido-actions", () => ({
  buscarEntreno: (...a: unknown[]) => buscarEntreno(...a),
  proponerConIA: (...a: unknown[]) => proponerConIA(...a),
  leerPedidoConIA: (...a: unknown[]) => leerPedidoConIA(...a),
  guardarPropuestaEnLaBiblioteca: (...a: unknown[]) => guardarPropuestaEnLaBiblioteca(...a),
  deshacerGuardarPropuesta: (...a: unknown[]) => deshacerGuardarPropuesta(...a),
  nivelesDelTextoCorregido: (...a: unknown[]) => nivelesDelTextoCorregido(...a),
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
import { lineasDeLaSesion, marcoDeLaSesion } from "@/lib/library/pedido/marco";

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
  zonaDelResto: null,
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
  it("el texto inicial llega escrito (H16) y, si llega tarde, lo sustituye solo mientras él no lo haya tocado", () => {
    const campo = () => screen.getByRole("textbox") as HTMLInputElement | HTMLTextAreaElement;
    const { rerender } = render(<PideUnEntreno textoInicial="" />);
    expect(campo().value).toBe("");
    rerender(<PideUnEntreno textoInicial="natación continuo Z2 1h30" />);
    expect(campo().value).toBe("natación continuo Z2 1h30");
    rerender(<PideUnEntreno textoInicial="carrera Z2 45'" />);
    expect(campo().value).toBe("carrera Z2 45'");
    escribir("carrera Z2 45' con cuestas");
    rerender(<PideUnEntreno textoInicial="bici series Z4 1h" />);
    expect(campo().value).toBe("carrera Z2 45' con cuestas");
  });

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

  it("en el agua, con la técnica en el calentamiento, «Poner» entrega el marco aunque no lo toque (18-oct)", async () => {
    const NADO = leerPedido("natación 3000 m Z2");
    const CAL = "1000 Z1 + 4x100 25 PIES TABLA-75 Z1 + 4x50 PROG 1-4";
    const fila = (tecnica: boolean): FilaDelPedido => ({
      ...SUYA,
      clave: tecnica ? "w9" : "w8",
      workout_id: tecnica ? 9 : 8,
      texto: "8x100Z2",
      lineas: ["300 Z1-Z2", tecnica ? CAL : "1800 progresivo", "8x100Z2", "300 Z1-Z2"],
      principal: 800,
      resto: 600,
      unidad: "m",
      volumen: 800,
      ...(tecnica ? { tecnica_en_el_calentamiento: true } : {}),
    });
    for (const tecnica of [true, false]) {
      buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: NADO, nivel: 10, filas: [fila(tecnica)] } });
      const onPoner = vi.fn();
      const { unmount } = render(<PideUnEntreno onPoner={onPoner} />);
      escribir(NADO.texto);
      fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
      fireEvent.click(await screen.findByText("8x100Z2"));
      fireEvent.click(screen.getByRole("button", { name: "Poner" }));
      await waitFor(() => expect(onPoner).toHaveBeenCalledTimes(1));
      const marco = (onPoner.mock.calls[0]![0] as { marco: unknown }).marco;
      if (tecnica) expect(marco).toEqual({ antes: ["300 Z1-Z2", CAL], despues: ["300 Z1-Z2"] });
      else expect(marco).toBeNull();
      unmount();
    }
  });

  it("«Proponer uno nuevo» está sin haber buscado: busca primero y la propuesta entra en esa tabla", async () => {
    buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: PEDIDO, nivel: 10, filas: [SUYA] } });
    proponerConIA.mockResolvedValue({ ok: true, data: { tipo: "propuesto", busqueda: { pedido: PEDIDO, nivel: 10, filas: [SUYA] }, propuesta: PROPUESTA } });
    render(<PideUnEntreno />);
    escribir("2 h bici series Z4");
    fireEvent.click(screen.getByRole("button", { name: "Proponer uno nuevo" }));
    await screen.findByText("IA · nueva");
    expect(buscarEntreno).toHaveBeenCalledTimes(1);
    expect(proponerConIA).toHaveBeenCalledTimes(1);
    expect(proponerConIA).toHaveBeenCalledWith(expect.objectContaining({ texto: PEDIDO.texto, excluir: [] }));
    expect(screen.getByText("Tuyo · N10 #1")).toBeTruthy();
  });

  it("la propuesta dice qué técnica se tuvo en cuenta (solo si la hubo) y el día del hueco va al servidor", async () => {
    const LINEA = "Técnica: grupo Máster, este mesociclo (Patada)";
    buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: PEDIDO, nivel: 10, filas: [] } });
    proponerConIA.mockResolvedValueOnce({
      ok: true,
      data: { tipo: "propuesto", busqueda: { pedido: PEDIDO, nivel: 10, filas: [] }, propuesta: { ...PROPUESTA, tecnica: LINEA } },
    });
    const { unmount } = render(<PideUnEntreno para={{ tipo: "grupo", id: "g1" }} fecha="2026-11-10" />);
    escribir("2 h bici series Z4");
    fireEvent.click(screen.getByRole("button", { name: "Proponer uno nuevo" }));
    await screen.findByText(LINEA);
    expect(proponerConIA).toHaveBeenCalledWith(expect.objectContaining({ para: { tipo: "grupo", id: "g1" }, fecha: "2026-11-10" }));
    unmount();

    proponerConIA.mockResolvedValueOnce({ ok: true, data: { tipo: "propuesto", busqueda: { pedido: PEDIDO, nivel: 10, filas: [] }, propuesta: PROPUESTA } });
    render(<PideUnEntreno />);
    escribir("2 h bici series Z4");
    fireEvent.click(screen.getByRole("button", { name: "Proponer uno nuevo" }));
    await screen.findByText("IA · nueva");
    expect(screen.queryByText(/^Técnica:/)).toBeNull();
  });

  it("sin deporte o sin zona no se ofrece «Proponer uno nuevo»", () => {
    render(<PideUnEntreno />);
    escribir("2 h bici");
    expect(screen.queryByRole("button", { name: "Proponer uno nuevo" })).toBeNull();
  });

  it("en el agua, una duración no vale: se preguntan los METROS con botones (y no se propone hasta tenerlos)", () => {
    render(<PideUnEntreno />);
    escribir("natación 1h Z2");
    expect(screen.queryByRole("button", { name: "1 h" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Proponer uno nuevo" })).toBeNull();
    for (const m of ["2.000 m", "2.500 m", "3.000 m", "4.000 m"]) {
      expect(screen.getByRole("button", { name: m }).className).toContain("min-h-11");
    }
    fireEvent.click(screen.getByRole("button", { name: "3.000 m" }));
    expect((screen.getByLabelText("Pide un entreno") as HTMLInputElement).value).toBe("natación 1h Z2 3000m");
    // Con los metros, ya no se preguntan y se puede proponer.
    expect(screen.queryByRole("button", { name: "2.000 m" })).toBeNull();
    expect(screen.getByRole("button", { name: "Proponer uno nuevo" })).toBeTruthy();
  });

  it("para quién se pide viaja al servidor (de ahí su piscina guardada)", async () => {
    buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: leerPedido("natación 3000 m Z4"), nivel: 10, filas: [] } });
    render(<PideUnEntreno para={{ tipo: "grupo", id: "g1" }} />);
    escribir("natación 3000 m Z4");
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    await waitFor(() => expect(buscarEntreno).toHaveBeenCalledWith(expect.objectContaining({ para: { tipo: "grupo", id: "g1" } })));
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
      // Lo que se guarda, en la notación en que la biblioteca escribe (su lector, `leerEntreno`).
      expect.objectContaining({ pasos: ["6x3'Z4 r=2'Z1", "8x3'Z4 r=2'Z1", "9x3'Z4 r=2'Z1"], base: 1, nivel: 10, objetivo: "desarrollo_generico" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Poner" }));
    await waitFor(() => expect(onPoner).toHaveBeenCalledWith(expect.objectContaining({ workout_id: 6, origen: "propuesto" })));
  });

  it("retroalimentación: la decisión registrada al proponer viaja hasta «Guardar»", async () => {
    buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: PEDIDO, nivel: 7, filas: [] } });
    const ID = "60000000-0000-0000-0000-000000000001";
    proponerConIA.mockResolvedValue({ ok: true, data: { tipo: "propuesto", busqueda: { pedido: PEDIDO, nivel: 7, filas: [] }, propuesta: PROPUESTA, decisionId: ID } });
    guardarPropuestaEnLaBiblioteca.mockResolvedValue({ ok: true, data: { workout_ids: [5, 6, 7], base_id: 6, bloque_n: 1, deshacer: {} } });
    render(<PideUnEntreno nivel={7} />);
    escribir("2 h bici series Z4");
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Proponer uno nuevo" }));
    await screen.findByText("IA · nueva");
    fireEvent.click(screen.getByRole("button", { name: "Guardar en la biblioteca" }));
    await screen.findByRole("button", { name: "Deshacer" });
    expect(guardarPropuestaEnLaBiblioteca).toHaveBeenCalledWith(expect.objectContaining({ decisionId: ID }));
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
    expect(primera.textContent).toContain("5x6'Z4 r=3'Z1");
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
    expect(filas[1]!.querySelector("td")?.textContent).toBe("6x3’Z4 r=2’Z1IA");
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

  describe("corregir lo propuesto antes de guardarlo", () => {
    async function abrirPropuesta() {
      buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: PEDIDO, nivel: 10, filas: [] } });
      proponerConIA.mockResolvedValue({ ok: true, data: { tipo: "propuesto", busqueda: { pedido: PEDIDO, nivel: 10, filas: [] }, propuesta: PROPUESTA } });
      nivelesDelTextoCorregido.mockResolvedValue({ ok: true, data: [{ nivel: 7, texto: "2x(5'PZ4 r=2'PZ2)R=10'" }, { nivel: 10, texto: "3x(5'PZ4 r=2'PZ2)R=10'" }] });
      const onPoner = vi.fn();
      render(<PideUnEntreno onPoner={onPoner} nivel={7} />);
      escribir("2 h bici series Z4");
      fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
      fireEvent.click(await screen.findByRole("button", { name: "Proponer uno nuevo" }));
      await screen.findByText("IA · nueva");
      return onPoner;
    }
    function corregir(paso: string, texto: string) {
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${paso.replace("+", "\\+")}: `) }));
      const campo = screen.getByRole("textbox", { name: paso });
      fireEvent.change(campo, { target: { value: texto } });
      fireEvent.keyDown(campo, { key: "Enter" });
    }

    it("tocar la principal la vuelve su campo; al corregirla se vuelve a medir: zona y ✓, lo que se copia y cómo le queda a cada nivel", async () => {
      await abrirPropuesta();
      const fila = screen.getByText("IA · nueva").closest("tr")!;
      expect(fila.textContent).toContain("24’ ✓");
      corregir("Semana 1", "3x(5'PZ4 r=2'PZ2)R=10'");
      expect(screen.queryByRole("textbox", { name: "Semana 1" })).toBeNull();
      const corregida = screen.getByText("IA · corregida").closest("tr")!;
      expect(corregida.textContent).toContain("3x(5'PZ4 r=2'PZ2)R=10'");
      // 15’ en zona; su escalera ya no cuadra (la descarga queda por encima): ✕, y lo dice.
      expect(corregida.textContent).toContain("15’ ✕");
      expect(screen.getByRole("list", { name: "Lo que falla" }).textContent).toMatch(/descarga no queda por debajo/);
      // El TOTAL es la suma real (relleno en múltiplos de 5’): «2 h» o «2h01».
      expect(corregida.textContent).toMatch(/2 ?h(\d\d)? · resto \d+’/);
      // Lo que se copia: el marco alrededor de SU principal.
      const copia = screen.getByText("Lo que se copia").nextElementSibling!.textContent!;
      expect(copia).toContain("20’ progresivo\n3x(5'PZ4 r=2'PZ2)R=10'");
      expect(copia).not.toContain("8x3'Z4");
      // Cómo le queda a cada nivel: la misma cadena, con su texto.
      await waitFor(() => expect(nivelesDelTextoCorregido).toHaveBeenCalledWith(expect.objectContaining({ texto: "3x(5'PZ4 r=2'PZ2)R=10'", nivel: 10, objetivo: "desarrollo_generico" })), { timeout: 2000 });
      await waitFor(() => expect(screen.getByLabelText("Cómo le queda a cada nivel").textContent).toContain("2x(5'PZ4 r=2'PZ2)R=10'"));
    });

    it("lo que falla sale en rojo junto a SU paso y no impide guardar; Guardar manda lo de la pantalla y lo de la IA para decidir que es suyo; Poner usa lo corregido", async () => {
      const onPoner = await abrirPropuesta();
      guardarPropuestaEnLaBiblioteca.mockResolvedValue({ ok: true, data: { workout_ids: [5, 6, 7], base_id: 6, bloque_n: 1, deshacer: {} } });
      corregir("+1", "9x3’Z5 r=2’Z1");
      expect(screen.getByRole("note", { name: "Lo que falla en +1" }).textContent).toMatch(/zona de trabajo es Z5/);
      expect(screen.queryByRole("note", { name: "Lo que falla en Semana 1" })).toBeNull();
      expect(screen.getByText("IA · corregida").closest("tr")!.textContent).toContain("✕");
      const guardar = screen.getByRole("button", { name: "Guardar en la biblioteca" }) as HTMLButtonElement;
      expect(guardar.disabled).toBe(false);
      corregir("Semana 1", "7x3’Z4 r=2’Z1");
      fireEvent.click(guardar);
      await screen.findByRole("button", { name: "Poner" });
      expect(guardarPropuestaEnLaBiblioteca).toHaveBeenCalledWith(
        expect.objectContaining({
          pasos: ["6x3'Z4 r=2'Z1", "7x3'Z4 r=2'Z1", "9x3'Z5 r=2'Z1"],
          originales: ["6x3'Z4 r=2'Z1", "8x3'Z4 r=2'Z1", "9x3'Z4 r=2'Z1"],
          base: 1,
        }),
      );
      // Guardado: ya no se corrige en su sitio.
      expect(screen.queryByRole("button", { name: /^Semana 1: / })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Poner" }));
      await waitFor(() =>
        expect(onPoner).toHaveBeenCalledWith(expect.objectContaining({ workout_id: 6, texto: "7x3'Z4 r=2'Z1", lineas: expect.arrayContaining(["7x3'Z4 r=2'Z1"]) })),
      );
    });

    it("lo que escribe lo lee EL lector de la biblioteca: lo que no entiende sale en ámbar, como en el panel", async () => {
      await abrirPropuesta();
      fireEvent.click(screen.getByRole("button", { name: /^Semana 1: / }));
      const campo = screen.getByRole("textbox", { name: "Semana 1" });
      fireEvent.change(campo, { target: { value: "7x3’ Z4 r=2’ Z1 blabla" } });
      expect(document.querySelector("[data-ambar]")?.textContent).toMatch(/Solo se ha podido leer una parte|No entiendo/);
      fireEvent.change(campo, { target: { value: "7x3’ Z4 r=2’ Z1" } });
      expect(document.querySelector("[data-ambar]")).toBeNull();
      fireEvent.keyDown(campo, { key: "Escape" });
      // Se ve como la biblioteca lo escribe: comillas rectas.
      expect(screen.getByText("IA · corregida").closest("tr")!.textContent).toContain("7x3' Z4 r=2' Z1");
    });

    it("si la principal corregida no baja a algún nivel, la tabla lo dice en rojo («sin derivar») y no queda vacía; guardar sigue siendo suyo", async () => {
      await abrirPropuesta();
      nivelesDelTextoCorregido.mockResolvedValue({ ok: true, data: [{ nivel: 7, texto: null }, { nivel: 10, texto: "8x10' PZ4 r=2' PZ2" }] });
      corregir("Semana 1", "8x10' PZ4 r=2' PZ2");
      const tabla = await screen.findByRole("table", { name: "Cómo le queda a cada nivel" });
      await waitFor(() => expect(tabla.textContent).toContain("sin derivar"), { timeout: 2000 });
      const fila7 = [...tabla.querySelectorAll("tr")].find((f) => f.querySelector("th")?.textContent === "N7")!;
      expect(fila7.querySelector(".text-destructive")?.textContent).toBe("sin derivar");
      expect(screen.getByRole("list", { name: "Lo que falla" }).textContent).toMatch(/sin derivar en N7/);
      expect(screen.getByText("IA · corregida").closest("tr")!.textContent).toContain("✕");
      expect((screen.getByRole("button", { name: "Guardar en la biblioteca" }) as HTMLButtonElement).disabled).toBe(false);
    });

    it("Deshacer vuelve a lo de la IA; y guardado, lo quita de la biblioteca y vuelve también", async () => {
      await abrirPropuesta();
      expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull();
      corregir("Semana 1", "7x3’Z4 r=2’Z1");
      fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
      expect(screen.getByText("IA · nueva").closest("tr")!.textContent).toContain("8x3'Z4 r=2'Z1");
      expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull();
      expect(deshacerGuardarPropuesta).not.toHaveBeenCalled();

      guardarPropuestaEnLaBiblioteca.mockResolvedValue({ ok: true, data: { workout_ids: [5, 6, 7], base_id: 6, bloque_n: 1, deshacer: { zona: "Z4" } } });
      deshacerGuardarPropuesta.mockResolvedValue({ ok: true, data: null });
      corregir("Semana 1", "7x3’Z4 r=2’Z1");
      fireEvent.click(screen.getByRole("button", { name: "Guardar en la biblioteca" }));
      fireEvent.click(await screen.findByRole("button", { name: "Deshacer" }));
      await waitFor(() => expect(deshacerGuardarPropuesta).toHaveBeenCalledWith({ zona: "Z4" }, null));
      await screen.findByText("IA · nueva");
      expect(screen.getByRole("button", { name: "Semana 1: 8x3'Z4 r=2'Z1" })).toBeTruthy();
    });
  });

  describe("«lo que se copia» editable: la sesión entera en un cuadro", () => {
    function cuadro() {
      return screen.getByRole("textbox", { name: "Lo que se copia" }) as HTMLTextAreaElement;
    }
    function escribirEnElCuadro(lineas: string[]) {
      fireEvent.change(cuadro(), { target: { value: lineas.join("\n"), selectionStart: 0 } });
    }

    async function abrirLaSuya() {
      buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: PEDIDO, nivel: 10, filas: [SUYA] } });
      const onPoner = vi.fn();
      render(<PideUnEntreno onPoner={onPoner} />);
      escribir("2 h bici series Z4");
      fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
      fireEvent.click(await screen.findByText("16x1’ PZ4 en llano. R’:1’PZ1"));
      return onPoner;
    }

    it("en una encontrada: el cuadro trae la sesión entera; lo de antes y después se editan y «Poner» entrega el marco (44 px)", async () => {
      const onPoner = await abrirLaSuya();
      expect(cuadro().value).toBe(SUYA.lineas.join("\n"));
      expect(cuadro().className).toContain("min-h-11");
      escribirEnElCuadro(["30’ Z1-Z2", "15’ progresivo", SUYA.texto, "30’ Z1-Z2", "10’ Z1"]);
      fireEvent.click(screen.getByRole("button", { name: "Poner" }));
      await waitFor(() =>
        expect(onPoner).toHaveBeenCalledWith(
          expect.objectContaining({
            workout_id: 1261,
            marco: { antes: ["30’ Z1-Z2", "15’ progresivo"], despues: ["30’ Z1-Z2", "10’ Z1"] },
          }),
        ),
      );
    });

    it("sin tocarlo, «Poner» no entrega marco (manda el calculado)", async () => {
      const onPoner = await abrirLaSuya();
      fireEvent.click(screen.getByRole("button", { name: "Poner" }));
      await waitFor(() => expect(onPoner).toHaveBeenCalledWith(expect.objectContaining({ workout_id: 1261, marco: null })));
    });

    it("en una encontrada la principal guardada no se cambia: rojo junto al cuadro y sin «Poner»; «Deshacer» vuelve al calculado", async () => {
      const onPoner = await abrirLaSuya();
      escribirEnElCuadro(["29’ Z1-Z2", "20’ progresivo", "12x1’ PZ4 en llano. R’:1’PZ1", "29’ Z1-Z2", "10’ Z1"]);
      expect(screen.getByRole("alert").textContent).toMatch(/La principal de un peldaño guardado no se cambia aquí/);
      expect(screen.getByRole("alert").className).toContain("text-destructive");
      expect((screen.getByRole("button", { name: "Poner" }) as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
      expect(cuadro().value).toBe(SUYA.lineas.join("\n"));
      expect(screen.queryByRole("alert")).toBeNull();
      expect(onPoner).not.toHaveBeenCalled();
    });

    it("sin la línea de la principal no se puede poner: dicho en rojo", async () => {
      await abrirLaSuya();
      escribirEnElCuadro(["29’ Z1-Z2", "20’ progresivo", "29’ Z1-Z2", "10’ Z1"]);
      expect(screen.getByRole("alert").textContent).toMatch(/Sin la principal no se puede poner/);
      expect((screen.getByRole("button", { name: "Poner" }) as HTMLButtonElement).disabled).toBe(true);
    });

    it("en una propuesta, cambiar la línea de la principal en el cuadro ES corregirla (se vuelve a medir); borrarla apaga «Guardar»", async () => {
      buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: PEDIDO, nivel: 10, filas: [] } });
      proponerConIA.mockResolvedValue({ ok: true, data: { tipo: "propuesto", busqueda: { pedido: PEDIDO, nivel: 10, filas: [] }, propuesta: PROPUESTA } });
      nivelesDelTextoCorregido.mockResolvedValue({ ok: true, data: [] });
      render(<PideUnEntreno onPoner={vi.fn()} nivel={7} />);
      escribir("2 h bici series Z4");
      fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
      fireEvent.click(await screen.findByRole("button", { name: "Proponer uno nuevo" }));
      await screen.findByText("IA · nueva");
      const lineas = cuadro().value.split("\n");
      const i = lineas.indexOf("8x3'Z4 r=2'Z1");
      expect(i).toBeGreaterThan(0);
      escribirEnElCuadro(lineas.map((l, k) => (k === i ? "7x3'Z4 r=2'Z1" : l)));
      const corregida = screen.getByText("IA · corregida").closest("tr")!;
      expect(corregida.textContent).toContain("7x3'Z4 r=2'Z1");
      expect(screen.getByRole("button", { name: "Semana 1: 7x3'Z4 r=2'Z1" })).toBeTruthy();
      // Borrada: ni guardar ni poner, y lo dice.
      escribirEnElCuadro(cuadro().value.split("\n").filter((l) => l !== "7x3'Z4 r=2'Z1"));
      expect(screen.getByRole("alert").textContent).toMatch(/Sin la principal no se puede poner/);
      expect((screen.getByRole("button", { name: "Guardar en la biblioteca" }) as HTMLButtonElement).disabled).toBe(true);
      // «Deshacer» vuelve a lo de la IA y al marco calculado.
      fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
      expect(cuadro().value.split("\n")).toContain("8x3'Z4 r=2'Z1");
      expect(screen.queryByRole("alert")).toBeNull();
    });
  });

  describe("en el agua, el TOTAL es lo que suma «lo que se copia» (17-oct)", () => {
    // Lo pedido en metros no es `duracionS`: el TOTAL enseñaba solo la principal
    // (900 m) mientras «lo que se copia» sumaba la sesión entera (3000 m).
    const NADO = leerPedido("natación 3000 m series Z6");
    // Su peldaño de N10, natación·Z6 (workout 621).
    const PRINCIPAL = "6x150/60\"Z6";
    const marco = marcoDeLaSesion({ disciplina: "natacion", zona: "Z6", nivel: 10, principal: 900, pedido: 3000 });
    const lineas = lineasDeLaSesion(marco, PRINCIPAL, null);
    const sumaDeLoQueSeCopia = lineas.reduce((t, l) => t + (l === PRINCIPAL ? 900 : Number(/^\d+/.exec(l)![0])), 0);

    it("la propuesta de la IA", async () => {
      const propuesta: PropuestaParaEnsenar = {
        ...PROPUESTA,
        principal: PRINCIPAL,
        lineas,
        total: marco.total,
        pasos: [{ papel: "base", texto: PRINCIPAL, etiqueta: null }],
        niveles: [{ nivel: 10, texto: PRINCIPAL }],
      };
      buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: NADO, nivel: 10, filas: [] } });
      proponerConIA.mockResolvedValue({ ok: true, data: { tipo: "propuesto", busqueda: { pedido: NADO, nivel: 10, filas: [] }, propuesta } });
      render(<PideUnEntreno />);
      escribir(NADO.texto);
      fireEvent.click(screen.getByRole("button", { name: "Proponer uno nuevo" }));
      const fila = (await screen.findByText("IA · nueva")).closest("tr")!;
      expect(sumaDeLoQueSeCopia).toBe(3000);
      expect(fila.textContent).toContain(`${sumaDeLoQueSeCopia} m · resto ${marco.resto} m`);
      expect(screen.getByText("Lo que se copia").nextElementSibling!.textContent).toBe(lineas.join("\n"));
    });

    it("lo encontrado en su biblioteca", async () => {
      const fila: FilaDelPedido = {
        ...SUYA,
        clave: "w621",
        workout_id: 621,
        objetivo: "desarrollo_generico",
        texto: PRINCIPAL,
        lineas,
        principal: 900,
        resto: marco.resto,
        total: marco.total,
        unidad: "m",
        volumen: 900,
      };
      buscarEntreno.mockResolvedValue({ ok: true, data: { pedido: NADO, nivel: 10, filas: [fila] } });
      render(<PideUnEntreno />);
      escribir(NADO.texto);
      fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
      const tr = (await screen.findByText("Tuyo · N10 #1")).closest("tr")!;
      expect(tr.textContent).toContain(`${sumaDeLoQueSeCopia} m · resto ${marco.resto} m`);
    });
  });
});
