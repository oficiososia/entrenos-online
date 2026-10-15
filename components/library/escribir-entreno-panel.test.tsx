// @vitest-environment jsdom

/**
 * El panel «Escribir un entreno»: la única puerta para meter un entreno en la
 * biblioteca. Se prueba lo que el entrenador decidió el 2026-10-14 (y la
 * rejilla derivada del 15) — tocar «tuyo» edita ESE peldaño (no el 1), tocar
 * una derivada la añade como nueva y deja cambiar a otra de su columna, nunca baja solo a otros
 * niveles (en N10 se OFRECE), la IA solo aparece con ámbar y solo corre con su
 * clic, hay «Deshacer», y varios entrenos de golpe van al importador.
 *
 * La lectura NO está mockeada: es `leerEntreno` de verdad (el lector de
 * TrainingPeaks). Las server actions sí, porque tocan `next/headers`.
 */

import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const escribirEntreno = vi.fn();
const deshacerEscribirEntreno = vi.fn();
const leerConIA = vi.fn();
vi.mock("@/app/(app)/library/escribir-entreno-actions", () => ({
  escribirEntreno: (...a: unknown[]) => escribirEntreno(...a),
  deshacerEscribirEntreno: (...a: unknown[]) => deshacerEscribirEntreno(...a),
  leerConIA: (...a: unknown[]) => leerConIA(...a),
}));

const medirImpactoDeEscribirCelda = vi.fn();
vi.mock("@/app/(app)/library/cell-edit-impact-actions", () => ({
  medirImpactoDeEscribirCelda: (...a: unknown[]) => medirImpactoDeEscribirCelda(...a),
}));

const getAdaptPreview = vi.fn();
const adaptToAllLevels = vi.fn();
vi.mock("@/app/(app)/library/adapt-levels-actions", () => ({
  getAdaptPreview: (...a: unknown[]) => getAdaptPreview(...a),
  adaptToAllLevels: (...a: unknown[]) => adaptToAllLevels(...a),
}));

// El micrófono tiene su propio test; aquí basta con que entregue un texto.
vi.mock("@/components/voice/voice-button", () => ({
  VoiceButton: ({ onTranscript }: { onTranscript: (t: string) => void }) => (
    <button type="button" onClick={() => onTranscript("4x50Z1")}>
      Dictar
    </button>
  ),
}));

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push, refresh: nav.refresh }) }));

const avisos = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));
vi.mock("sonner", () => ({ toast: avisos }));

import { EscribirEntrenoPanel, type PeticionDeEscribir } from "./escribir-entreno-panel";

const COORD_N5 = {
  disciplina: "natacion" as const,
  zona: "Z4",
  objetivo: "desarrollo_habilidad",
  objetivoNombre: "Habilidad de mantener",
  nivel: 5,
  blockId: 77,
};

const TOKEN = { zone_code: "Z4", escrito: { block_id: 77 }, piezas: [], entero_antes: false };

function pintar(peticion: PeticionDeEscribir, onCerrar = vi.fn()) {
  render(<EscribirEntrenoPanel peticion={peticion} onCerrar={onCerrar} />);
  return onCerrar;
}

function caja(): HTMLTextAreaElement {
  return screen.getByRole("textbox", { name: /El entreno/ }) as HTMLTextAreaElement;
}

beforeEach(() => {
  vi.clearAllMocks();
  medirImpactoDeEscribirCelda.mockResolvedValue({
    ok: true,
    data: {
      puedesEscribir: true,
      motivo: null,
      sabeBajarDeNivel: true,
      enElCalendario: 0,
      enElCalendarioOtrosNiveles: 0,
      proximaFecha: null,
    },
  });
  escribirEntreno.mockResolvedValue({
    ok: true,
    data: {
      block_id: 77,
      workout_id: 900,
      variation_index: 3,
      ofrecer_bajar: false,
      piezas: [],
      deshacer: TOKEN,
    },
  });
  deshacerEscribirEntreno.mockResolvedValue({ ok: true, data: undefined });
  getAdaptPreview.mockImplementation(() => new Promise(() => {}));
});

/** Tocar «tuyo» en la fila #3: editar ese peldaño. */
const TUYO_3 = { eje: "tuyo", de: { indice: 3, texto: '8x100Z4 r=15"' }, delEje: [] };

describe("EscribirEntrenoPanel — guardar escribe en el peldaño de la casilla tocada", () => {
  it("se abre con el texto de la casilla y lo lee al instante, sin IA", () => {
    pintar({ coordenada: COORD_N5, casilla: TUYO_3, texto: '8x100Z4 r=15"' });
    expect(caja().value).toBe('8x100Z4 r=15"');
    expect(screen.getByText("Serie principal · va a la celda")).toBeTruthy();
    // Sin ámbar no hay botón de IA.
    expect(screen.queryByRole("button", { name: /Que lo lea la IA/ })).toBeNull();
    expect(leerConIA).not.toHaveBeenCalled();
  });

  it("tocar «tuyo» guarda en ESE peldaño (el 3), no en el 1", async () => {
    pintar({ coordenada: COORD_N5, casilla: TUYO_3, texto: '8x100Z4 r=15"' });
    fireEvent.change(caja(), { target: { value: '9x100Z4 r=15"' } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(escribirEntreno).toHaveBeenCalledTimes(1));
    expect(escribirEntreno.mock.calls[0]![0]).toMatchObject({
      discipline_code: "natacion",
      zone_code: "Z4",
      objective_code: "desarrollo_habilidad",
      level_n: 5,
      destino: 3,
      texto: '9x100Z4 r=15"',
      origen: "escrito",
    });
    // Nunca baja solo a otros niveles.
    expect(adaptToAllLevels).not.toHaveBeenCalled();
  });

  it("una derivada entra como peldaño NUEVO, firmada como propuesta, sin pisar nada", async () => {
    pintar({
      coordenada: COORD_N5,
      casilla: { eje: "−vol", de: { indice: 3, texto: '8x100Z4 r=15"' }, delEje: ['7x100Z4 r=15"', '8x75Z4 r=15"'] },
      texto: '7x100Z4 r=15"',
      origen: "propuesta",
    });
    expect(screen.getByText("−vol · #3")).toBeTruthy();
    expect(screen.getByText(/No pisa nada/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(escribirEntreno).toHaveBeenCalledTimes(1));
    expect(escribirEntreno.mock.calls[0]![0]).toMatchObject({
      destino: "nuevo",
      texto: '7x100Z4 r=15"',
      origen: "propuesta",
    });
  });

  it("las demás derivadas de la columna se eligen sin cerrar, y se puede sustituir el peldaño de su fila", async () => {
    pintar({
      coordenada: COORD_N5,
      casilla: { eje: "−vol", de: { indice: 3, texto: '8x100Z4 r=15"' }, delEje: ['7x100Z4 r=15"', '8x75Z4 r=15"'] },
      texto: '7x100Z4 r=15"',
      origen: "propuesta",
    });
    fireEvent.click(screen.getByRole("button", { name: '8x75Z4 r=15"' }));
    expect(caja().value).toBe('8x75Z4 r=15"');
    fireEvent.click(screen.getByRole("radio", { name: /Sustituir #3/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(escribirEntreno).toHaveBeenCalledTimes(1));
    expect(escribirEntreno.mock.calls[0]![0]).toMatchObject({ destino: 3, texto: '8x75Z4 r=15"', origen: "propuesta" });
  });

  it("si él toca el texto de una derivada, deja de ser una propuesta: es suyo", async () => {
    pintar({
      coordenada: COORD_N5,
      casilla: { eje: "+vol", de: { indice: 3, texto: '8x100Z4 r=15"' }, delEje: ['9x100Z4 r=15"'] },
      texto: '9x100Z4 r=15"',
      origen: "propuesta",
    });
    fireEvent.change(caja(), { target: { value: '9x100Z4 r=20"' } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(escribirEntreno).toHaveBeenCalledTimes(1));
    expect(escribirEntreno.mock.calls[0]![0].origen).toBe("escrito");
  });

  it("después de guardar ofrece «Deshacer», y deshacer usa lo que devolvió la escritura", async () => {
    pintar({ coordenada: COORD_N5, casilla: TUYO_3, texto: '8x100Z4 r=15"' });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(avisos.success).toHaveBeenCalled());
    const [mensaje, opciones] = avisos.success.mock.calls[0]!;
    expect(mensaje).toContain("N5");
    expect(opciones.action.label).toBe("Deshacer");
    opciones.action.onClick();
    await waitFor(() => expect(deshacerEscribirEntreno).toHaveBeenCalledWith(TOKEN));
  });
});

describe("EscribirEntrenoPanel — la IA, solo con ámbar y solo con su clic", () => {
  it("lo que no entiende sale en ámbar, y entonces aparece el botón", async () => {
    leerConIA.mockResolvedValue({ ok: true, data: { notacion: "4x50Z1", prosa: "remolino" } });
    pintar({ coordenada: COORD_N5 });
    fireEvent.change(caja(), { target: { value: "algo de remolino largo con la mano abierta" } });

    expect(screen.getByText(/No entiendo/)).toBeTruthy();
    const ia = screen.getByRole("button", { name: /Que lo lea la IA/ });
    expect(leerConIA).not.toHaveBeenCalled();
    fireEvent.click(ia);
    await waitFor(() => expect(caja().value).toBe("4x50Z1"));
    expect(leerConIA).toHaveBeenCalledTimes(1);
  });
});

describe("EscribirEntrenoPanel — N10 y los otros niveles", () => {
  it("guardar en N10 NO baja: lo OFRECE con un botón", async () => {
    escribirEntreno.mockResolvedValue({
      ok: true,
      data: {
        block_id: 77,
        workout_id: 900,
        variation_index: 1,
        ofrecer_bajar: true,
        piezas: [],
        deshacer: TOKEN,
      },
    });
    const onCerrar = pintar({ coordenada: { ...COORD_N5, nivel: 10 }, texto: "10x100Z4" });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(await screen.findByText(/tu nivel de referencia/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Bajar N10 a los otros niveles/ })).toBeTruthy();
    expect(adaptToAllLevels).not.toHaveBeenCalled();
    expect(onCerrar).not.toHaveBeenCalled();
  });
});

describe("EscribirEntrenoPanel — abierto desde la planificación («Escribir otro»)", () => {
  it("guarda SOLO en ese nivel como peldaño nuevo, devuelve el peldaño y se cierra sin ofrecer bajar", async () => {
    escribirEntreno.mockResolvedValue({
      ok: true,
      data: { block_id: 77, workout_id: 901, variation_index: 6, ofrecer_bajar: true, piezas: [], deshacer: TOKEN },
    });
    const onEscrito = vi.fn();
    const onCerrar = pintar({ coordenada: { ...COORD_N5, nivel: 10 }, texto: "12x100Z4", onEscrito });
    // Ni siquiera en N10 promete bajar: lo que pase después es de la planificación.
    expect(screen.queryByText(/al guardar te lo ofrezco/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(onEscrito).toHaveBeenCalledTimes(1));
    expect(escribirEntreno.mock.calls[0]![0]).toMatchObject({ level_n: 10, destino: "nuevo", zone_code: "Z4" });
    expect(onEscrito).toHaveBeenCalledWith({
      workoutId: 901,
      blockId: 77,
      variationIndex: 6,
      disciplina: "natacion",
      zona: "Z4",
      objetivo: "desarrollo_habilidad",
      nivel: 10,
    });
    expect(onCerrar).toHaveBeenCalled();
    expect(screen.queryByText(/tu nivel de referencia/)).toBeNull();
  });

  it("nivel lleno: no escribe nada y enseña el error de siempre, sin devolver peldaño", async () => {
    escribirEntreno.mockResolvedValue({
      ok: false,
      error: "No cabe otro entreno en este nivel: la espina de una celda son 10 peldaños.",
    });
    const onEscrito = vi.fn();
    const onCerrar = pintar({ coordenada: COORD_N5, texto: "12x100Z4", onEscrito });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(avisos.error).toHaveBeenCalledWith(expect.stringMatching(/No cabe otro entreno/)));
    expect(onEscrito).not.toHaveBeenCalled();
    expect(onCerrar).not.toHaveBeenCalled();
  });
});

describe("EscribirEntrenoPanel — sin coordenada y varios de golpe", () => {
  it("sin coordenada pide el bloque; la zona la toma del texto", async () => {
    pintar({});
    fireEvent.change(caja(), { target: { value: '6x200Z2 r=20"' } });
    expect((screen.getByRole("combobox", { name: "Zona" }) as HTMLSelectElement).value).toBe("Z2");
    expect((screen.getByRole("button", { name: "Guardar" }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByRole("combobox", { name: "Bloque" }), {
      target: { value: "desarrollo_habilidad" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(escribirEntreno).toHaveBeenCalledTimes(1));
    expect(escribirEntreno.mock.calls[0]![0]).toMatchObject({
      zone_code: "Z2",
      objective_code: "desarrollo_habilidad",
      level_n: 10,
      destino: "nuevo",
    });
  });

  it("varios entrenos pegados no se guardan aquí: van al importador", () => {
    pintar({ coordenada: COORD_N5 });
    fireEvent.change(caja(), { target: { value: '6x200Z2 r=20"\n\n10x100Z4 r=15"' } });
    expect(screen.getByText(/Has pegado 2 entrenos/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Guardar" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Llevarlos al importador" }));
    expect(nav.push).toHaveBeenCalledWith("/library/new?kind=import_tp");
  });

  it("el calentamiento y la vuelta a la calma se ofrecen como piezas del nivel", async () => {
    pintar({ coordenada: COORD_N5 });
    fireEvent.change(caja(), { target: { value: '400Z1\n8x100Z4 r=15"\n200Z1' } });
    expect(screen.getByText(/Guardar el calentamiento como pieza/)).toBeTruthy();
    expect(screen.getByText(/Guardar la vuelta a la calma como pieza/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(escribirEntreno).toHaveBeenCalledTimes(1));
    expect(escribirEntreno.mock.calls[0]![0]).toMatchObject({
      texto: '8x100Z4 r=15"',
      piezas: { calentamiento: ["400Z1"], vuelta: ["200Z1"] },
    });
  });
});
