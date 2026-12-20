// @vitest-environment jsdom

/**
 * La ventana «Meter un entreno» (20-dic): centrada, dos columnas, la lectura
 * en vivo que él corrige (unir, separar, papel, principal) y dos botones de
 * destino. La lectura NO está mockeada: es `leerEntreno` de verdad. Las server
 * actions sí, porque tocan `next/headers` y la base.
 */

import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const escribirEntreno = vi.fn();
const leerConIA = vi.fn();
vi.mock("@/app/(app)/library/escribir-entreno-actions", () => ({
  escribirEntreno: (...a: unknown[]) => escribirEntreno(...a),
  deshacerEscribirEntreno: vi.fn(),
  leerConIA: (...a: unknown[]) => leerConIA(...a),
}));
const medirImpactoDeEscribirCelda = vi.fn();
vi.mock("@/app/(app)/library/cell-edit-impact-actions", () => ({
  medirImpactoDeEscribirCelda: (...a: unknown[]) => medirImpactoDeEscribirCelda(...a),
}));
const leerPeldanosDelNivel = vi.fn();
vi.mock("@/app/(app)/library/ventana-entreno-actions", () => ({
  leerPeldanosDelNivel: (...a: unknown[]) => leerPeldanosDelNivel(...a),
}));
vi.mock("@/app/(app)/library/generar-diez-niveles-actions", () => ({
  previsualizarDiezNiveles: vi.fn(async () => ({ ok: false, error: "sin vista previa en el test" })),
  generarDiezNiveles: vi.fn(),
  deshacerGenerarDiezNiveles: vi.fn(),
}));
vi.mock("@/app/(app)/library/rejilla-derivada-actions", () => ({
  descartarDerivada: vi.fn(),
  deshacerDescarte: vi.fn(),
}));
vi.mock("@/components/voice/voice-button", () => ({
  VoiceButton: () => <button type="button">Dictar</button>,
}));
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push, refresh: nav.refresh }) }));
const avisos = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));
vi.mock("sonner", () => ({ toast: avisos }));

import { VentanaDeEntreno } from "./ventana-de-entreno";
import type { PeticionDeEscribir } from "./tipos";

const TRES_BLOQUES = `3x100z6 C/1'45 R=200Z1 + 6x50Z6 C/1' R=150Z1 + 12X25Z6 C/30"`;
const N10_Z6 = {
  disciplina: "natacion" as const,
  zona: "Z6",
  objetivo: "desarrollo_generico",
  objetivoNombre: "Desarrollo",
  nivel: 10,
  blockId: 90,
};
const SIETE = Array.from({ length: 7 }, (_, k) => ({
  workout_id: 100 + k,
  indice: k + 1,
  texto: `${k + 4}x100Z6 C/1'45`,
  suyo: true,
  en_uso: k === 3,
  candado: false,
}));
const TOKEN = { zone_code: "Z6", escrito: { block_id: 90 }, piezas: [], entero_antes: false };

function pintar(peticion: PeticionDeEscribir, onCerrar = vi.fn()) {
  render(<VentanaDeEntreno peticion={peticion} onCerrar={onCerrar} />);
  return onCerrar;
}

const lectura = () => screen.getByTestId("lectura-entreno");

beforeEach(() => {
  vi.clearAllMocks();
  medirImpactoDeEscribirCelda.mockResolvedValue({
    ok: true,
    data: { puedesEscribir: true, motivo: null, enElCalendario: 0, enElCalendarioOtrosNiveles: 0, proximaFecha: null },
  });
  leerPeldanosDelNivel.mockResolvedValue({ ok: true, data: { block_id: 90, peldanos: SIETE } });
  escribirEntreno.mockResolvedValue({
    ok: true,
    data: {
      block_id: 90,
      workout_id: 555,
      variation_index: 8,
      ofrecer_bajar: false,
      piezas: [],
      sustituyo: false,
      deshacer: TOKEN,
    },
  });
});

describe("la serie de varios bloques (los 900 m)", () => {
  it("se lee como UNA principal de 900 m con el suave entre bloques", () => {
    pintar({ coordenada: N10_Z6, texto: TRES_BLOQUES });
    const l = lectura();
    expect(within(l).getAllByText("Va al peldaño")).toHaveLength(1);
    expect(within(l).getByText("900 m en zona")).toBeTruthy();
    expect(within(l).getByText("350 m suave")).toBeTruthy();
    expect(within(l).getAllByText("Suave entre bloques")).toHaveLength(2);
  });

  it("separar deja tres series, avisa de las que no se guardan y deja volver a unirlas", () => {
    pintar({ coordenada: N10_Z6, texto: TRES_BLOQUES });
    fireEvent.click(screen.getByRole("button", { name: "Separar bloques" }));
    expect(within(lectura()).getAllByText("No se guarda")).toHaveLength(2);
    expect(screen.getByText(/3 bloques en Z6 seguidos/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Unir en una serie" }));
    expect(within(lectura()).queryAllByText("No se guarda")).toHaveLength(0);
    expect(within(lectura()).getByText("900 m en zona")).toBeTruthy();
  });

  it("guarda la serie ENTERA en el peldaño", async () => {
    pintar({ coordenada: N10_Z6, texto: TRES_BLOQUES });
    await screen.findByText("Añadir como #8");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(escribirEntreno).toHaveBeenCalledTimes(1));
    expect(escribirEntreno.mock.calls[0][0]).toMatchObject({
      texto: TRES_BLOQUES,
      destino: "nuevo",
      zone_code: "Z6",
      level_n: 10,
    });
  });
});

describe("dónde va", () => {
  it("abierta sobre su peldaño #4, ofrece sustituirlo (marcado) o añadir como #8", async () => {
    pintar({
      coordenada: N10_Z6,
      texto: TRES_BLOQUES,
      casilla: { eje: "tuyo", de: { indice: 4, texto: "7x100Z6 C/1'45" }, delEje: [] },
    });
    const sustituir = await screen.findByRole("button", { name: /Sustituir el #4/ });
    expect(sustituir.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /Añadir como #8/ }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText(/Está en uso/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(escribirEntreno).toHaveBeenCalled());
    expect(escribirEntreno.mock.calls[0][0]).toMatchObject({ destino: 4 });
  });

  it("sin coordenada deduce la zona del texto, y Guardar dice qué falta", async () => {
    pintar({ texto: TRES_BLOQUES });
    expect((screen.getByLabelText("Zona") as HTMLSelectElement).value).toBe("Z6");
    expect((screen.getByLabelText("Nivel") as HTMLSelectElement).value).toBe("10");
    expect(screen.getByText(/Falta el objetivo\./)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Guardar" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Objetivo"), { target: { value: "desarrollo_generico" } });
    await screen.findByText("Añadir como #8");
    expect((screen.getByRole("button", { name: "Guardar" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("si ya está en el nivel, lo dice y no deja guardarlo dos veces", async () => {
    leerPeldanosDelNivel.mockResolvedValue({
      ok: true,
      data: { block_id: 90, peldanos: [{ ...SIETE[0], texto: TRES_BLOQUES }] },
    });
    pintar({ coordenada: N10_Z6, texto: TRES_BLOQUES });
    await screen.findByText(/Ya está en N10 como #1/);
    expect((screen.getByRole("button", { name: "Guardar" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("la ventana no tira lo escrito ni gasta IA sin permiso", () => {
  it("cerrar con texto nuevo pregunta antes; «Seguir escribiendo» no cierra", async () => {
    const onCerrar = pintar({ coordenada: N10_Z6 });
    fireEvent.change(screen.getByLabelText(/Escríbelo como siempre/), { target: { value: "8x50Z6" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(await screen.findByText("¿Cerrar sin guardar?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Seguir escribiendo" }));
    expect(onCerrar).not.toHaveBeenCalled();
  });

  it("cerrar sin haber tocado nada cierra sin preguntar", () => {
    const onCerrar = pintar({ coordenada: N10_Z6, texto: TRES_BLOQUES });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onCerrar).toHaveBeenCalled();
  });

  it("«No lo ha leído bien» está siempre, pero la IA solo corre con su clic", async () => {
    leerConIA.mockResolvedValue({ ok: true, data: { notacion: TRES_BLOQUES, prosa: "" } });
    pintar({ coordenada: N10_Z6, texto: TRES_BLOQUES });
    expect(leerConIA).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /No lo ha leído bien/ }));
    await waitFor(() => expect(leerConIA).toHaveBeenCalledTimes(1));
  });
});

describe("«Pídeselo a la IA» es una pestaña de la ventana (20-dic)", () => {
  it("se cambia a la pestaña y vuelve; desde la planificación (onEscrito) no aparece", () => {
    pintar({ coordenada: N10_Z6 });
    fireEvent.click(screen.getByRole("tab", { name: "Pídeselo a la IA" }));
    expect(screen.getByLabelText("Pide un entreno")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Guardar" })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Escribirlo" }));
    expect(screen.getByRole("button", { name: "Guardar" })).toBeTruthy();
  });

  it("desde la planificación no hay pestaña de la IA", () => {
    pintar({ coordenada: N10_Z6, onEscrito: vi.fn() });
    expect(screen.queryByRole("tab", { name: "Pídeselo a la IA" })).toBeNull();
  });

  it("al guardar en un nivel con niveles debajo, ofrece bajarlo SOLO a los de debajo", async () => {
    escribirEntreno.mockResolvedValueOnce({
      ok: true,
      data: { block_id: 90, workout_id: 555, variation_index: 8, ofrecer_bajar: true, piezas: [], sustituyo: false, deshacer: TOKEN },
    });
    pintar({ coordenada: { ...N10_Z6, nivel: 6 }, texto: "8x100Z6 C/1'45" });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.getByTestId("bajar-a-otros-niveles")).toBeTruthy());
  });
});

// Traído del test del panel lateral al retirarlo (fase 10): «Escribir otro»
// de la planificación abre la ventana con `onEscrito`.
describe("abierta desde la planificación («Escribir otro»)", () => {
  it("guarda SOLO en ese nivel, devuelve el peldaño y se cierra sin ofrecer bajar", async () => {
    escribirEntreno.mockResolvedValueOnce({
      ok: true,
      data: { block_id: 90, workout_id: 901, variation_index: 8, ofrecer_bajar: true, piezas: [], sustituyo: false, deshacer: TOKEN },
    });
    const onEscrito = vi.fn();
    const onCerrar = pintar({ coordenada: N10_Z6, texto: "12x50Z6 C/1'", onEscrito });
    await screen.findByText("Añadir como #8");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(onEscrito).toHaveBeenCalledTimes(1));
    expect(onEscrito).toHaveBeenCalledWith({
      workoutId: 901,
      blockId: 90,
      variationIndex: 8,
      disciplina: "natacion",
      zona: "Z6",
      objetivo: "desarrollo_generico",
      nivel: 10,
    });
    expect(onCerrar).toHaveBeenCalled();
    expect(screen.queryByTestId("bajar-a-otros-niveles")).toBeNull();
  });

  it("si no se puede guardar, no devuelve peldaño ni se cierra", async () => {
    escribirEntreno.mockResolvedValueOnce({ ok: false, error: "No cabe otro entreno en este nivel." });
    const onEscrito = vi.fn();
    const onCerrar = pintar({ coordenada: N10_Z6, texto: "12x50Z6 C/1'", onEscrito });
    await screen.findByText("Añadir como #8");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(escribirEntreno).toHaveBeenCalledTimes(1));
    expect(onEscrito).not.toHaveBeenCalled();
    expect(onCerrar).not.toHaveBeenCalled();
  });
});
