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

/**
 * Su celda REAL de ciclismo·Z4·mantenimiento·N10 (`workout_blocks` 22). Va por
 * TIEMPO, que es la mitad del catálogo que la matriz no sabía ni leer hasta el
 * 2026-08-16: el panel nunca había pintado una celda así.
 */
const CELDA_BICI: PeldanoDeCelda[] = [
  { id: 1261, texto: "16x1' PZ4 en llano. R':1'PZ1", structure: null },
  { id: 1349, texto: "15x2' PZ4 en llano. R':2'PZ1", structure: null },
];

function vistaBici(): MatrizDeCeldaVista {
  return {
    coordenada: {
      blockId: 22,
      disciplina: "ciclismo",
      zona: "Z4",
      objetivo: "mantenimiento",
      objetivoNombre: "Mantenimiento",
      nivel: 10,
    },
    peldanos: CELDA_BICI.length,
    matriz: construirMatrizCelda({
      disciplina: "ciclismo",
      zona: "Z4",
      nivel: 10,
      semilla: CELDA_BICI[0]!,
      peldanos: CELDA_BICI,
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
    // La tercera columna es 1750, NO 1800, desde que elegir y pintar usan la
    // MISMA tolerancia (2026-08-15): con la banda de ±3% el 1750 deja de estar
    // ciego a sus formas y gana porque 1600→1750 (+9,4%) es más fiel al +10%
    // nominal que 1600→1800 (+12,5%).
    await waitFor(() => expect(screen.getAllByText("1400 m").length).toBe(2));
    expect(screen.getByText("1600 m")).toBeTruthy();
    expect(screen.getByText("1750 m")).toBeTruthy();
    expect(screen.getByText("base")).toBeTruthy();
    // El eje pidió +10% y da +14,3% y +9,4%: se enseñan LOS DOS, no solo el bonito.
    expect(screen.getByText(/\+14,3%.*pedía \+10,0%/)).toBeTruthy();
    expect(screen.getByText(/\+9,4%.*pedía \+10,0%/)).toBeTruthy();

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
    const v = vista(0);
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    // La casilla desviada se DERIVA del fixture (que sale del motor real) en
    // vez de cablearse a mano: la versión anterior fijaba «5x350 = −2,8% de
    // 1800», y al unificar la tolerancia la columna pasó a 1750 y ese 5x350 se
    // volvió EXACTO — el test rompía por decir la verdad. Así sobrevive a que
    // el motor recoloque columnas sin dejar de poder fallar si la desviación
    // deja de pintarse.
    if (!v.matriz.medible) throw new Error("la matriz del fixture debería ser medible");
    const { esqueleto } = v.matriz;
    let desviada: string | null = null;
    let hayExacta = false;
    esqueleto.rows.forEach((row) => {
      row.cells.forEach((c, col) => {
        if (!c) return;
        if (c.volumeDeviation > 1e-9 && desviada === null) {
          const signo = c.volume > esqueleto.volumes[col]! ? "\\+" : "−";
          desviada = `${signo}${(c.volumeDeviation * 100).toFixed(1).replace(".", ",")}% de ${esqueleto.volumes[col]}`;
        }
        if (c.volumeDeviation <= 1e-9) hayExacta = true;
      });
    });
    // La banda tiene que estar TRABAJANDO en esta celda: si ninguna casilla se
    // desvía, la tolerancia unificada ha dejado de aplicarse y esto debe caer.
    expect(desviada).not.toBeNull();
    expect(hayExacta).toBe(true);

    await waitFor(() => expect(screen.getAllByText(/exacto/).length).toBeGreaterThan(0));
    expect(screen.getAllByText(new RegExp(desviada!)).length).toBeGreaterThan(0);
  });

  it("dice DÓNDE cae su entreno cuando la rejilla lo contiene", async () => {
    // La coordenada se DERIVA del motor, no se cablea: desde que el eje de
    // filas va anclado en sus peldaños (2026-08-16) la rejilla gana filas por
    // debajo y el `7x200` se corre hacia abajo. Cablear el número obligaría a
    // reescribir este test cada vez que el motor recoloca filas por una razón
    // buena, y peor: podría pasar en verde señalando la casilla equivocada.
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("la matriz del fixture debería ser medible");
    const coord = v.matriz.semillaEnLaMatriz;
    expect(coord).not.toBeNull();

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() =>
      expect(
        screen.getByText(
          new RegExp(`Su entreno es la casilla fila ${coord!.fila} · columna ${coord!.col}`),
        ),
      ).toBeTruthy(),
    );
    expect(screen.getByText("es su entreno")).toBeTruthy();
  });

  it("cuenta cuántos peldaños suyos tienen fila en el eje", async () => {
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("la matriz del fixture debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    const { conFila, medibles } = v.matriz.contencion;
    await waitFor(() =>
      expect(screen.getByText(`${conFila} de ${medibles} peldaños suyos con fila`)).toBeTruthy(),
    );
  });

  it("enseña el techo del nivel, y «sin medir» cuando nadie lo ha pasado", async () => {
    const v = vista(0);
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("techo del nivel")).toBeTruthy());
    // El fixture no pasa techo: se escribe «sin medir», no se deja en blanco.
    expect(screen.getByText("sin medir")).toBeTruthy();
    expect(
      screen.getByText("techo del nivel").closest("li")?.getAttribute("title"),
    ).toContain("nadie ha buscado");
  });

  /* ------------------------------------------------------------------------ */
  /* UNA CELDA DE TIEMPO (ciclismo) — antes ni llegaba a pintarse              */
  /* ------------------------------------------------------------------------ */

  it("pinta una celda de TIEMPO en su notación, no en segundos crudos", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaBici() });
    render(<CellMatrixPanel workoutId={1261} />);

    // Las columnas van en segundos, que es la unidad de la celda…
    await waitFor(() => expect(screen.getAllByText("960 s").length).toBeGreaterThan(0));
    // …y las casillas en la notación del entrenador: `16x1'`, no `16x60`.
    expect(screen.getByText("16x1'Z4")).toBeTruthy();
    expect(screen.getByText("8x2'Z4")).toBeTruthy();
    expect(screen.queryByText("16x60Z4")).toBeNull();
  });

  it("una celda de bici NO enseña nada del piso de descanso de natación", async () => {
    const v = vistaBici();
    if (!v.matriz.medible) throw new Error("la matriz de bici debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={1261} />);

    await waitFor(() => expect(screen.getByText("16x1'Z4")).toBeTruthy());
    for (const a of v.matriz.avisos) expect(a).not.toContain("piso");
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
