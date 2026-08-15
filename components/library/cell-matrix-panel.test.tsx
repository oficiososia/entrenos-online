// @vitest-environment jsdom

/**
 * Que el panel PINTE de verdad la matriz. Sin esto, el camino de datos podría
 * estar perfecto y la pantalla seguir sin enseñar nada: es exactamente lo que
 * pasa hoy con los `hallazgos` de `verificarColumna`, que se calculan, llegan a
 * la server action y ninguna pantalla los dibuja.
 *
 * La matriz de estas pruebas NO está escrita a mano: sale de
 * `construirMatrizCelda` con entrenos reales del entrenador, así que si el motor
 * cambia de forma esto se entera.
 */

import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

import { construirMatrizCelda, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import type { MatrizDeCeldaVista } from "@/app/(app)/library/cell-matrix-actions";

const proponerMatrizCelda = vi.fn();
vi.mock("@/app/(app)/library/cell-matrix-actions", () => ({
  proponerMatrizCelda: (...args: unknown[]) => proponerMatrizCelda(...args),
}));

import { CellMatrixPanel } from "./cell-matrix-panel";

/* -------------------------------------------------------------------------- */

const CELDA_Z4: PeldanoDeCelda[] = [
  { id: 3575, texto: '3x200Z4 r=15" R=100Z1 4x200Z4 r=15"', structure: null },
  { id: 3578, texto: '9x100Z4 r=15" R=100Z1 18x50Z4 r=8"', structure: null },
  { id: 3567, texto: '2x200Z4 r=15" R=100Z1 2x300Z4 r=20" R=100Z1 2x400Z4 r=25"', structure: null },
];

function vista(indiceSemilla: number): MatrizDeCeldaVista {
  return {
    coordenada: {
      blockId: 1,
      disciplina: "natacion",
      zona: "Z4",
      objetivo: "desarrollo_habilidad",
      objetivoNombre: "Habilidad",
      nivel: 5,
    },
    peldanos: CELDA_Z4.length,
    matriz: construirMatrizCelda({
        disciplina: "natacion",
        zona: "Z4",
        nivel: 5,
        semilla: CELDA_Z4[indiceSemilla]!,
        peldanos: CELDA_Z4,
      }),
  };
}

beforeEach(() => {
  proponerMatrizCelda.mockReset();
});

describe("CellMatrixPanel", () => {
  it("pinta la rejilla: una columna por volumen y una fila por continuidad", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    // Las tres columnas de volumen, con su incremento REAL. «1400 m» sale dos
    // veces a propósito: es el volumen de la semilla y el de la columna base.
    await waitFor(() => expect(screen.getAllByText("1400 m").length).toBe(2));
    expect(screen.getByText("1600 m")).toBeTruthy();
    expect(screen.getByText("1800 m")).toBeTruthy();
    expect(screen.getByText("base")).toBeTruthy();
    // El eje pidió +10% y da +14,3%: se enseñan LOS DOS, no solo el bonito.
    expect(screen.getByText(/\+14,3%.*pedía \+10,0%/)).toBeTruthy();

    // Las casillas, con su forma.
    expect(screen.getByText("7x200Z4")).toBeTruthy();
    expect(screen.getByText("14x100Z4")).toBeTruthy();

    // La tabla tiene tantas filas de datos como filas trae el esqueleto.
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    const filas = screen.getAllByRole("row");
    expect(filas).toHaveLength(v.matriz.esqueleto.rows.length + 1); // + cabecera
  });

  it("enseña los HUECOS como huecos, con su motivo", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getAllByText("no cabe").length).toBeGreaterThan(0));
    const hueco = screen.getAllByText("no cabe")[0]!.closest("div");
    expect(hueco?.getAttribute("title")).toContain("no cabe en");
  });

  it("enseña la DESVIACIÓN de volumen de cada casilla", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    // `5x350` son 1750 en una columna de 1800: −2,8%. Sin la banda de ±3% esa
    // casilla no existiría, así que su desviación tiene que verse.
    await waitFor(() => expect(screen.getByText("5x350Z4")).toBeTruthy());
    expect(screen.getByText(/2,8% de 1800/)).toBeTruthy();
    // Y las exactas lo dicen también.
    expect(screen.getAllByText(/exacto/).length).toBeGreaterThan(0);
  });

  it("dice DÓNDE cae su entreno cuando la rejilla lo contiene", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() =>
      expect(screen.getByText(/Su entreno es la casilla fila 2 · columna 1/)).toBeTruthy(),
    );
    expect(screen.getByText("es su entreno")).toBeTruthy();
  });

  it("y avisa cuando NO lo contiene — la condición puede ser falsa", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(1) });
    render(<CellMatrixPanel workoutId={3578} />);

    await waitFor(() =>
      expect(screen.getByText("La rejilla no contiene su propio entreno")).toBeTruthy(),
    );
    expect(screen.queryByText("es su entreno")).toBeNull();
  });

  it("enseña cada parámetro con su procedencia, no un número pelado", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("pieza mín.")).toBeTruthy());
    const item = screen.getByText("pieza mín.").closest("li");
    expect(item?.getAttribute("title")).toContain("medido");
    expect(screen.getByText("escalón").closest("li")?.getAttribute("title")).toContain("N5");
  });

  it("un fallo de consulta se enseña como fallo, NUNCA como «no hay datos»", async () => {
    proponerMatrizCelda.mockResolvedValue({
      ok: false,
      error: "No se pudo leer el entreno. La consulta falló.",
    });
    render(<CellMatrixPanel workoutId={1} />);

    await waitFor(() => expect(screen.getByText(/La consulta falló/)).toBeTruthy());
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("una celda no medible explica POR QUÉ, sin rejilla vacía que parezca un bug", async () => {
    proponerMatrizCelda.mockResolvedValue({
      ok: true,
      data: {
        ...vista(0),
        matriz: { medible: false as const, motivo: "No se puede medir el vocabulario de piezas." },
      },
    });
    render(<CellMatrixPanel workoutId={1} />);

    await waitFor(() =>
      expect(screen.getByText("Esta celda no se puede poner en matriz todavía")).toBeTruthy(),
    );
    expect(screen.getByText(/vocabulario de piezas/)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("no escribe: el panel solo llama a la acción de LECTURA, una vez", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);
    await waitFor(() => expect(screen.getByText("7x200Z4")).toBeTruthy());
    expect(proponerMatrizCelda).toHaveBeenCalledTimes(1);
    expect(proponerMatrizCelda).toHaveBeenCalledWith({ workout_id: 3575 });
  });
});
