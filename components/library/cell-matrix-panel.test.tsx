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
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { construirMatrizCelda, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import type { MatrizDeCeldaVista } from "@/app/(app)/library/cell-matrix-actions";
import type { AdaptPreviewData } from "@/app/(app)/library/adapt-levels-actions";
import type { ImpactoDeEscribirCelda } from "@/app/(app)/library/cell-edit-impact-actions";

const proponerMatrizCelda = vi.fn();
vi.mock("@/app/(app)/library/cell-matrix-actions", () => ({
  proponerMatrizCelda: (...args: unknown[]) => proponerMatrizCelda(...args),
}));

/* Escribir una casilla pasa por el editor, y el editor por estas cuatro. Se
   mockean porque son server actions (tocan `next/headers`), no para esquivar
   nada: lo que se comprueba es CON QUÉ se llaman y CUÁNDO. */
const upsertCatalogCell = vi.fn();
vi.mock("@/app/(app)/library/catalog-cell-actions", () => ({
  upsertCatalogCell: (...args: unknown[]) => upsertCatalogCell(...args),
}));

const getAdaptPreview = vi.fn();
const adaptToAllLevels = vi.fn();
vi.mock("@/app/(app)/library/adapt-levels-actions", () => ({
  getAdaptPreview: (...args: unknown[]) => getAdaptPreview(...args),
  adaptToAllLevels: (...args: unknown[]) => adaptToAllLevels(...args),
}));

const medirImpactoDeEscribirCelda = vi.fn();
vi.mock("@/app/(app)/library/cell-edit-impact-actions", () => ({
  medirImpactoDeEscribirCelda: (...args: unknown[]) => medirImpactoDeEscribirCelda(...args),
}));

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: nav.refresh }) }));

const avisos = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: avisos }));

import { CellMatrixPanel } from "./cell-matrix-panel";

/* -------------------------------------------------------------------------- */

const CELDA_Z4: PeldanoDeCelda[] = [
  { id: 3575, texto: '3x200Z4 r=15" R=100Z1 4x200Z4 r=15"', structure: null, indice: 1 },
  { id: 3578, texto: '9x100Z4 r=15" R=100Z1 18x50Z4 r=8"', structure: null, indice: 2 },
  {
    id: 3567,
    texto: '2x200Z4 r=15" R=100Z1 2x300Z4 r=20" R=100Z1 2x400Z4 r=25"',
    structure: null,
    indice: 3,
  },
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

/**
 * Su celda REAL de ciclismo·Z4·desarrollo_activar·N10 (`workout_blocks` 21), la
 * de puerto: cinco formas a dos dosis. Es la celda de su corrección («la
 * escalera ya está dentro de la rejilla»), y la que obliga a marcar casillas
 * fuera de la columna base.
 */
const CELDA_PUERTO: PeldanoDeCelda[] = [
  { id: 1262, texto: "6x8’ PZ4, subiendo puerto", structure: null, indice: 1 },
  { id: 1270, texto: "4x12’ PZ4, subiendo puerto", structure: null, indice: 2 },
  { id: 1280, texto: "3x17’ PZ4, subiendo puerto", structure: null, indice: 3 },
  { id: 1290, texto: "2x25’ PZ4, subiendo puerto", structure: null, indice: 4 },
  { id: 1300, texto: "50’ PZ4, subiendo puerto", structure: null, indice: 5 },
  { id: 1310, texto: "6x10’ PZ4, subiendo puerto", structure: null, indice: 6 },
  { id: 1320, texto: "4x15’ PZ4, subiendo puerto", structure: null, indice: 7 },
  { id: 1330, texto: "3x20’ PZ4, subiendo puerto", structure: null, indice: 8 },
  { id: 1340, texto: "2x30’ PZ4, subiendo puerto", structure: null, indice: 9 },
  { id: 1350, texto: "60’ PZ4, subiendo puerto", structure: null, indice: 10 },
];

function vistaPuerto(peldanos: PeldanoDeCelda[] = CELDA_PUERTO): MatrizDeCeldaVista {
  return {
    coordenada: {
      blockId: 21,
      disciplina: "ciclismo",
      zona: "Z4",
      objetivo: "desarrollo_activar",
      objetivoNombre: "Activar",
      nivel: 10,
    },
    peldanos: peldanos.length,
    matriz: construirMatrizCelda({
      disciplina: "ciclismo",
      zona: "Z4",
      nivel: 10,
      semilla: peldanos[0]!,
      peldanos,
    }),
  };
}

/**
 * Su celda REAL de natación·Z7·desarrollo_generico·N2 (`workout_blocks` 196),
 * los diez peldaños tal cual están en la base. Es LA celda que él abrió el
 * 2026-08-18 y de la que dijo «dice que NO CABE en la mayoría, esto no me gusta
 * nada»: 16 de 30 casillas en blanco. Va con `structure: null` porque el
 * reparseo del texto da exactamente la misma medida que la estructura guardada
 * en los diez (comprobado contra la base ese mismo día).
 */
const CELDA_Z7: PeldanoDeCelda[] = [
  { id: 55, texto: "2x(3x50 c/2’ ) R’;3’ o 200Z1", structure: null, indice: 1 },
  { id: 60, texto: "6x50 c/2’", structure: null, indice: 2 },
  { id: 65, texto: '2x(3x75 Z7 r’:1’45") R’:3’ o 200Z1', structure: null, indice: 3 },
  { id: 70, texto: "2x(1x75 c/5’;2x50 c/2’)R’:3’ o 200Z1", structure: null, indice: 4 },
  { id: 75, texto: "2x(1x75 c/5’;2x50 c/2’) R’:3’ o 200Z1", structure: null, indice: 5 },
  { id: 80, texto: '2x(1x75 c/5’;1x75 c/2’30; 2x25/5")R’:3’ o 200Z1', structure: null, indice: 6 },
  { id: 85, texto: '2x(1x75 c/5’;4x25/5") R’:3’ o 200Z1', structure: null, indice: 7 },
  { id: 90, texto: "3x(1x75 c/5’;1x50 c/2’) R’:3’ o 200Z1", structure: null, indice: 8 },
  { id: 95, texto: "2x(1x75 c/5’;2x50 c/2’ ) R’:3’ o 200Z1", structure: null, indice: 9 },
  { id: 100, texto: "4x75 Z7 c/5’", structure: null, indice: 10 },
];

function vistaZ7(): MatrizDeCeldaVista {
  return {
    coordenada: {
      blockId: 196,
      disciplina: "natacion",
      zona: "Z7",
      objetivo: "desarrollo_generico",
      objetivoNombre: "Genérico",
      nivel: 2,
    },
    peldanos: CELDA_Z7.length,
    matriz: construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z7",
      nivel: 2,
      semilla: CELDA_Z7[0]!,
      peldanos: CELDA_Z7,
    }),
  };
}

/**
 * Los 10 niveles con el ancla en N5 (el nivel de la celda de nado del fixture),
 * ninguno fijado y nada que se pierda. Es el caso normal; cada prueba que
 * quiera otra cosa lo dice explícitamente.
 */
function nivelesConAncla(ancla: number, extra?: Partial<AdaptPreviewData>): AdaptPreviewData {
  return {
    anchor_level: ancla,
    // El caso normal: la familia SÍ está calibrada. Las pruebas que quieran
    // el otro caso lo dicen con `extra`.
    familia_calibrada: true,
    discipline_code: "natacion",
    discipline_label: "Natación",
    zone_code: "Z4",
    block_name: "Z4 · Habilidad · N5",
    seed_exists: true,
    levels: Array.from({ length: 10 }, (_, i) => ({
      level_n: i + 1,
      peldanos: [],
      locked: false,
      is_anchor: i + 1 === ancla,
      exists: true,
    })),
    pending_deletions: [],
    ...extra,
  };
}

const IMPACTO_LIMPIO: ImpactoDeEscribirCelda = {
  puedesEscribir: true,
  motivo: null,
  sabeBajarDeNivel: true,
  enElCalendario: 0,
  enElCalendarioOtrosNiveles: 0,
  proximaFecha: null,
};

beforeEach(() => {
  proponerMatrizCelda.mockReset();
  upsertCatalogCell.mockReset();
  getAdaptPreview.mockReset();
  adaptToAllLevels.mockReset();
  medirImpactoDeEscribirCelda.mockReset();
  nav.refresh.mockReset();
  avisos.success.mockReset();
  avisos.error.mockReset();
  medirImpactoDeEscribirCelda.mockResolvedValue({ ok: true, data: IMPACTO_LIMPIO });
  getAdaptPreview.mockResolvedValue({ ok: true, data: nivelesConAncla(5) });
  upsertCatalogCell.mockResolvedValue({
    ok: true,
    data: { block_id: 1, family: { family_id: "f", levels_written: 9, levels_skipped: 0 } },
  });
});

describe("CellMatrixPanel", () => {
  it("pinta la rejilla: una columna por volumen y una fila por continuidad", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    // Las tres columnas de volumen, con su incremento REAL. Se buscan DENTRO de
    // las cabeceras: desde que cada casilla enseña su propio volumen a secas,
    // «1400 m» sale también en las casillas, y un `getAllByText` suelto contaría
    // esas. Desde que el eje se ancla en SUS dosis (2026-08-16) la tercera
    // columna es 1800: no la elige el escalón, la elige que él entrena ahí.
    await waitFor(() => expect(screen.getAllByRole("columnheader").length).toBeGreaterThan(1));
    const cabeceras = screen.getAllByRole("columnheader").map((h) => h.textContent ?? "");
    expect(cabeceras.filter((t) => t.includes("1400 m")).length).toBe(1);
    expect(cabeceras.some((t) => t.includes("1600 m"))).toBe(true);
    expect(cabeceras.some((t) => t.includes("1800 m"))).toBe(true);
    expect(screen.queryByText(/pedía/)).toBeNull();

    // Las casillas, con su forma.
    expect(screen.getByText("7x200Z4")).toBeTruthy();
    expect(screen.getByText("14x100Z4")).toBeTruthy();

    // La tabla tiene tantas filas de datos como filas trae el esqueleto.
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    const filas = screen.getAllByRole("row");
    expect(filas).toHaveLength(v.matriz.esqueleto.rows.length + 1); // + cabecera
  });

  /* ── LA CABECERA DICE EL VOLUMEN Y YA (2026-08-20) ────────────────────────
     *«Quita lo de la aproximación de volumen, porque no tiene mucho sentido.»*
     Debajo de cada `1400 m` iba un `+12,5%` (o un «base» en la columna de
     partida): la cuenta del motor al construir el eje, no algo que él decida.
     El test mira la CABECERA, no la pantalla entera, porque el `%` sigue
     existiendo legítimamente en otro sitio —el chip «escalón» de «De dónde sale
     esta rejilla»— y un `queryByText(/%/)` global lo confundiría con esto. */
  it("bajo el volumen de la columna ya no hay ni porcentaje ni «base»", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("trozos de")).toBeTruthy());
    // Se salta la primera, que es la de «trozos de» y no lleva volumen.
    const cabeceras = screen
      .getAllByRole("columnheader")
      .slice(1)
      .map((th) => th.textContent ?? "");
    expect(cabeceras.length).toBeGreaterThan(1);
    for (const texto of cabeceras) {
      expect(texto).not.toMatch(/%/);
      expect(texto).not.toContain("base");
    }
    // Y la cifra que él SÍ usa para elegir columna sigue estando.
    expect(cabeceras.some((t) => t.includes("1400 m"))).toBe(true);
    expect(cabeceras.some((t) => t.includes("1600 m"))).toBe(true);
  });

  it("enseña los HUECOS como huecos, con su motivo", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getAllByText("+ escribe el tuyo").length).toBeGreaterThan(0));
    const hueco = screen.getAllByText("+ escribe el tuyo")[0]!.closest("button");
    // Se puede escribir en él: un hueco no es una casilla muerta. Y ya no se
    // declara «no cabe» —la voz del sistema diciéndose incapaz—: se invita.
    expect(hueco).not.toBeNull();
    expect(screen.queryByText("no cabe")).toBeNull();
    // El motivo viaja SIEMPRE en el title, tenga tope o no: quien pase por
    // encima puede leerlo sin que la casilla se llene de explicaciones.
    expect(hueco?.getAttribute("title")).toMatch(/Pincha para escribir aquí lo tuyo\.$/);
  });

  it("marca la casilla que NO cuadra con su columna, sin escribir la aritmética", async () => {
    const v = vista(0);
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    // La casilla desviada se DERIVA del fixture (que sale del motor real) en
    // vez de cablearse a mano: al unificar la tolerancia, una casilla cableada
    // a mano se volvió EXACTA y el test rompía por decir la verdad.
    if (!v.matriz.medible) throw new Error("la matriz del fixture debería ser medible");
    const { esqueleto } = v.matriz;
    let notacionDesviada: string | null = null;
    let volumenPedido = 0;
    let notacionExacta: string | null = null;
    esqueleto.rows.forEach((row) => {
      row.cells.forEach((c, col) => {
        if (!c) return;
        const n = `${c.reps}x${c.piece}Z4`;
        if (c.volumeDeviation > 1e-9 && notacionDesviada === null) {
          notacionDesviada = n;
          volumenPedido = esqueleto.volumes[col]!;
        }
        if (c.volumeDeviation <= 1e-9 && notacionExacta === null) notacionExacta = n;
      });
    });
    // La banda tiene que estar TRABAJANDO en esta celda: si ninguna casilla se
    // desvía, la tolerancia unificada ha dejado de aplicarse y esto debe caer.
    expect(notacionDesviada).not.toBeNull();
    expect(notacionExacta).not.toBeNull();

    await waitFor(() => expect(screen.getByText(notacionDesviada!)).toBeTruthy());

    // La casilla desviada lleva el volumen en ámbar y la columna que pedía en
    // el `title`. Lo que ya NO lleva es `+1,7% de 1380 m` dentro de la casilla:
    // esa cuenta justificaba la banda de ±3% del motor.
    const desviada = screen.getByText(notacionDesviada!).closest("button")!;
    const volDesviada = desviada.querySelector("span.text-amber-700");
    expect(volDesviada).not.toBeNull();
    expect(volDesviada?.getAttribute("title")).toBe(`La columna pide ${volumenPedido} m.`);
    expect(desviada.textContent).not.toMatch(/%/);

    // Y la exacta no se marca ni dice «exacto»: lo normal no se rotula.
    const exacta = screen.getByText(notacionExacta!).closest("button")!;
    expect(exacta.querySelector("span.text-amber-700")).toBeNull();
    expect(exacta.textContent).not.toMatch(/exacto/);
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
          new RegExp(`De aquí parte la rejilla: fila ${coord!.fila} · columna ${coord!.col}`),
        ),
      ).toBeTruthy(),
    );
    expect(screen.getAllByText("guardado").length).toBeGreaterThan(0);
  });

  it("cuenta cuántos peldaños suyos tienen fila en el eje", async () => {
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("la matriz del fixture debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    const { conFila, medibles } = v.matriz.contencion;
    await waitFor(() =>
      expect(screen.getByText(`${conFila} de ${medibles} con fila`)).toBeTruthy(),
    );
  });

  it("enseña el techo del nivel, y «sin medir» cuando nadie lo ha pasado", async () => {
    const v = vista(0);
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("techo del nivel")).toBeTruthy());
    // El fixture no pasa techo: se escribe «sin medir», no se deja en blanco.
    expect(screen.getByText("sin medir")).toBeTruthy();
    expect(screen.getByText("techo del nivel").closest("li")?.getAttribute("title")).toContain(
      "nadie ha buscado",
    );
  });

  /* ------------------------------------------------------------------------ */
  /* TODA SU ESCALERA MARCADA, no solo la semilla y no solo la columna base    */
  /* ------------------------------------------------------------------------ */

  it("marca como SUYAS las casillas de otras columnas, no solo la base", async () => {
    // Su `2x200 + 2x300 + 2x400` son 1.800 m: vive en la tercera columna. Con
    // la marca vieja (`semillaEnLaMatriz`, columna 1) era invisible en su propia
    // rejilla.
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    const piramide = v.matriz.peldanosUbicados.find((u) => u.id === 3567)!;
    expect(piramide.casilla?.col).toBe(3);

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    // Dos casillas suyas: el `7x200` de la base y el `6x300` de la columna 3.
    // Se cuenta DENTRO de la tabla: la leyenda también lleva la etiqueta.
    await waitFor(() => expect(screen.getByText("6x300Z4")).toBeTruthy());
    const tabla = within(screen.getByRole("table"));
    expect(tabla.getAllByText("guardado")).toHaveLength(2);
    const casilla = screen.getByText("6x300Z4").closest("div")!;
    expect(casilla.textContent).toContain("guardado");
  });

  it("ENLAZA cada casilla suya con su peldaño de la escalera", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("7x200Z4")).toBeTruthy());
    // `#peldano-N` es el ancla que ya pinta `block-ladder-view.tsx`, que en la
    // pantalla del bloque está justo encima de esta tabla.
    const enlace = screen.getByRole("link", { name: "peldaño 1" });
    expect(enlace.getAttribute("href")).toBe("#peldano-1");
    expect(enlace.getAttribute("title")).toContain("3x200Z4");
    expect(screen.getByRole("link", { name: "peldaño 3" }).getAttribute("href")).toBe("#peldano-3");
  });

  it("sin índice NO inventa un ancla: enseña el número del entreno", async () => {
    // Un `variation_index` deducido de la posición apuntaría al peldaño
    // equivocado sin decirlo. Mejor sin enlace que con un enlace mentiroso.
    const sinIndice = CELDA_Z4.map((p) => ({ ...p, indice: undefined }));
    proponerMatrizCelda.mockResolvedValue({
      ok: true,
      data: {
        ...vista(0),
        matriz: construirMatrizCelda({
          disciplina: "natacion",
          zona: "Z4",
          nivel: 5,
          semilla: sinIndice[0]!,
          peldanos: sinIndice,
        }),
      },
    });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getAllByText("guardado").length).toBeGreaterThan(0));
    expect(screen.queryByRole("link", { name: "peldaño 1" })).toBeNull();
    expect(screen.getByText("entreno 3575 (sin nº de peldaño)")).toBeTruthy();
  });

  it("los que NO caben se dicen en UNA línea, y el motivo se va al desplegable", async () => {
    // Su petición del 2026-08-18: «eliminar los avisos esos naranjas». Aquí
    // había un bloque ámbar con un párrafo por entreno —su texto, su porcentaje
    // de diferencia y qué columna haría falta—. Se queda el hecho, en una frase
    // del mismo tono que la tabla, y el detalle baja al `<details>`.
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    expect(v.matriz.contencion.sinCasilla).toEqual([3578]);

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    const linea = await screen.findByText(
      "La rejilla todavía no tiene casilla para 1 de tus 3 entrenos de esta celda.",
    );
    expect(linea).toBeTruthy();
    // Ni ámbar ni naranja en esa línea ni en lo que la envuelve.
    expect(linea.className).not.toMatch(/amber|orange/);
    // El motivo largo NO se pierde: sigue calculado y sigue en pantalla, pero
    // solo dentro del desplegable. Ni una copia fuera.
    const motivos = screen.getAllByText(/tiene su forma en la rejilla pero no su dosis/);
    expect(motivos.length).toBeGreaterThan(0);
    expect(motivos.every((n) => n.closest("details") !== null)).toBe(true);
  });

  it("cuando caben TODOS no aparece ese bloque — la condición puede ser falsa", async () => {
    // Su `16x1'` solo, que por fuerza cabe en la rejilla que nace de él.
    const solo = [CELDA_BICI[0]!];
    const matriz = construirMatrizCelda({
      disciplina: "ciclismo",
      zona: "Z4",
      nivel: 10,
      semilla: solo[0]!,
      peldanos: solo,
    });
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.contencion.sinCasilla).toEqual([]);

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: { ...vistaBici(), matriz } });
    render(<CellMatrixPanel workoutId={1261} />);

    await waitFor(() => expect(screen.getByText("16x1'Z4")).toBeTruthy());
    expect(screen.queryByText(/no tiene casilla para/)).toBeNull();
  });

  /* ------------------------------------------------------------------------ */
  /* SU CELDA DE PUERTO (block 21) — cinco formas a dos dosis                  */
  /* ------------------------------------------------------------------------ */

  it("block 21: marca sus DOS grupos de peldaños, en columnas distintas", async () => {
    const v = vistaPuerto();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={1262} />);

    // TRES casillas suyas desde que el eje se ancla en sus dosis: la de 48'
    // (`6x8'` y `4x12'`), la de 50' (los tres que antes no cabían) y la de 60'
    // (los cinco de una hora). Ninguna de las tres se podía marcar antes.
    await waitFor(() => expect(screen.getByText("2 entrenos tuyos")).toBeTruthy());
    expect(screen.getByText("3 entrenos tuyos")).toBeTruthy();
    expect(screen.getByText("5 entrenos tuyos")).toBeTruthy();
    // Y las tres DICEN que la rejilla no los separa. «2 guardados» se leía como
    // un mérito; son diez peldaños suyos que estos dos ejes no distinguen.
    expect(screen.getAllByText("esta tabla no los distingue: mismo volumen y mismo trozo")).toHaveLength(3);
    // Y ya no hay ninguno fuera: el aviso de «no caben» desaparece.
    expect(screen.queryByText(/no tiene casilla para/)).toBeNull();
  });

  it("block 21: TODO en minutos — ni una cifra en segundos crudos", async () => {
    // «2880 s» no es su idioma: son 48'. Cabeceras y casillas, las dos.
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaPuerto() });
    render(<CellMatrixPanel workoutId={1262} />);

    // `48'` sale dos veces: en la cabecera de la columna y en el total de su
    // casilla. Las dos tienen que estar en minutos, que es de lo que va esto.
    await waitFor(() => expect(screen.getAllByText("48'").length).toBeGreaterThan(0));
    expect(screen.getAllByText("50'").length).toBeGreaterThan(0);
    expect(screen.getAllByText("60'").length).toBeGreaterThan(0);
    expect(screen.getByText("6x8'Z4")).toBeTruthy();
    expect(screen.getByText("1x48'Z4")).toBeTruthy();
    expect(screen.queryByText("2880 s")).toBeNull();
    expect(screen.queryByText(/3540 s/)).toBeNull();
    expect(screen.queryByText("6x480Z4")).toBeNull();
  });

  /* ------------------------------------------------------------------------ */
  /* UNA CELDA DE TIEMPO (ciclismo) — antes ni llegaba a pintarse              */
  /* ------------------------------------------------------------------------ */

  it("pinta una celda de TIEMPO en su notación, no en segundos crudos", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaBici() });
    render(<CellMatrixPanel workoutId={1261} />);

    // Las columnas también van en su notación: 960 s son 16'.
    await waitFor(() => expect(screen.getAllByText("16'").length).toBeGreaterThan(0));
    expect(screen.queryByText("960 s")).toBeNull();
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
      expect(screen.getByText("La rejilla no contiene tu propio entreno")).toBeTruthy(),
    );
  });

  /* ------------------------------------------------------------------------ */
  /* LA LEYENDA — «añade qué significa cada cosa» (él, 2026-08-17)             */
  /* ------------------------------------------------------------------------ */

  it("la leyenda dice cómo se entra a escribir, y NO reexplica los ejes", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    // LA PUERTA: es lo único de la leyenda que cambia lo que él hace.
    await waitFor(() => expect(screen.getByText("pincha una casilla")).toBeTruthy());
    expect(screen.getByText("se abre para escribirla, tenga algo dentro o no.")).toBeTruthy();

    // Y lo que se BORRÓ (2026-08-17, «mucha info»): explicarle los ejes de su
    // propia doctrina, y qué significan marcas que se explican solas. Si vuelve
    // a aparecer, esto cae.
    expect(screen.queryByText("cada fila")).toBeNull();
    expect(screen.queryByText("cada columna")).toBeNull();
    expect(screen.queryByText(/todas las casillas de una fila llevan el mismo volumen/)).toBeNull();
    expect(screen.queryByText(/ya está en tu biblioteca/)).toBeNull();
    expect(screen.queryByText(/no cuadra exactamente con el de su columna/)).toBeNull();
    expect(screen.queryByText(/Se admite hasta un ±3%/)).toBeNull();
    expect(screen.queryByText(/no hay manera de repartir el volumen de esa columna/)).toBeNull();
  });

  it("la leyenda de «repetición nueva» dice qué es, en una línea y sin regañar", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    // La marca de la casilla va corta; qué significa vive en la leyenda,
    // visible en la misma pantalla y sin pasar el ratón.
    await waitFor(() => expect(screen.getAllByText("✎ repetición nueva").length).toBeGreaterThan(0));
    const texto = screen.getByText(/no está entre las que usas en esta celda/);
    expect(texto.textContent).toBe("esa repetición no está entre las que usas en esta celda.");
    // Sigue sin regañar: doctrina suya explícita, incumplida tres veces ya.
    expect(texto.textContent).not.toMatch(/reproche|error|fallo/);
    // Y el vocabulario ya no se enumera: repetía diez valores en cada casilla.
    expect(screen.queryByText(/aquí usas 50, 100, 200/)).toBeNull();
  });

  it("la leyenda solo explica lo que hay: sin tope de nivel, no habla de él", async () => {
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    expect(v.matriz.pasos.some((p) => p.topeDeNivel)).toBe(false);

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("pincha una casilla")).toBeTruthy());
    expect(screen.queryByText(/el nivel siguiente/)).toBeNull();
  });

  it("y cuando el eje SÍ se para en el techo, la leyenda lo explica", async () => {
    const conTecho = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z4",
      nivel: 5,
      semilla: CELDA_Z4[0]!,
      peldanos: CELDA_Z4,
      columnas: 3,
      // Medido: el techo del N5 es el volumen de esta misma celda en N6.
      techoVolumen: { valor: 1700, procedencia: "test: volumen en zona de la celda en N6" },
    });
    if (!conTecho.medible) throw new Error("debería ser medible");
    expect(conTecho.pasos.some((p) => p.topeDeNivel)).toBe(true);

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: { ...vista(0), matriz: conTecho } });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getAllByText("tope del nivel").length).toBeGreaterThan(0));
    // Lo que él hace con eso: subir de nivel en vez de estirar la columna.
    expect(screen.getByText("más volumen ya es el nivel siguiente.")).toBeTruthy();
  });

  /* ------------------------------------------------------------------------ */

  it("enseña cada parámetro con su procedencia, no un número pelado", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("repetición mín.")).toBeTruthy());
    const item = screen.getByText("repetición mín.").closest("li");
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
        matriz: { medible: false as const, motivo: "No se puede medir el vocabulario." },
      },
    });
    render(<CellMatrixPanel workoutId={1} />);

    await waitFor(() =>
      expect(screen.getByText("Esta celda no se puede poner en rejilla todavía")).toBeTruthy(),
    );
    expect(screen.getByText(/vocabulario/)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("no escribe: el panel solo llama a la acción de LECTURA, una vez", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);
    await waitFor(() => expect(screen.getByText("7x200Z4")).toBeTruthy());
    expect(proponerMatrizCelda).toHaveBeenCalledTimes(1);
    expect(proponerMatrizCelda).toHaveBeenCalledWith({ workout_id: 3575 });
  });

  /* ------------------------------------------------------------------------ */
  /* LLEVÁRSELA — la rejilla dejó de ser un callejón sin salida                */
  /* ------------------------------------------------------------------------ */

  it("cada casilla se puede copiar a los DOS destinos, desde dentro de la tabla", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaPuerto() });
    render(<CellMatrixPanel workoutId={1262} />);

    await waitFor(() => expect(screen.getByText("6x8'Z4")).toBeTruthy());
    const tabla = within(screen.getByRole("table"));
    const aTp = tabla.getAllByRole("button", { name: "TrainingPeaks" });
    const aIcu = tabla.getAllByRole("button", { name: "intervals.icu" });
    // Uno por casilla, ni uno más: los huecos no se pueden copiar. Las de dos
    // tamaños SÍ cuentan desde que el conversor se las lleva enteras — el botón
    // estuvo escondido en ellas justo mientras copiaban de menos.
    const v = vistaPuerto();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    const casillas = v.matriz.esqueleto.rows.reduce(
      (n, r) => n + r.cells.filter((c) => c !== null).length,
      0,
    );
    expect(aTp).toHaveLength(casillas);
    expect(aIcu).toHaveLength(casillas);
    // Copiar no publica ni guarda: la única llamada al servidor sigue siendo la
    // de lectura que ya se hizo al montar.
    expect(proponerMatrizCelda).toHaveBeenCalledTimes(1);
  });

  it("avisa DENTRO de la casilla de que no lleva descanso, con la cifra de esa casilla", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaPuerto() });
    render(<CellMatrixPanel workoutId={1262} />);

    // Su `6x8'` son 48' seguidos si se copia tal cual, y la casilla lo dice.
    await waitFor(() => expect(screen.getByText("6x8'Z4")).toBeTruthy());
    const casilla = screen.getByText("6x8'Z4").closest("div")!;
    // Colapsado a símbolo: la frase con la cifra vive en el nombre accesible.
    expect(
      casilla.querySelector('[aria-label*="sin descanso"]')?.getAttribute("aria-label"),
    ).toContain("sale como 48' seguidos en Z4");

    // Y la de una sola repetición NO lo dice: ahí no falta ningún descanso.
    const continua = screen.getByText("1x48'Z4").closest("div")!;
    expect(continua.querySelector('[aria-label*="sin descanso"]')).toBeNull();
  });

  it("la leyenda avisa del descanso que falta, y ya no glosa los botones de copiar", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaPuerto() });
    render(<CellMatrixPanel workoutId={1262} />);

    // Lo que él tiene que HACER con la casilla copiada: ponerle el descanso.
    await waitFor(() => expect(screen.getByText("⚠ sin descanso")).toBeTruthy());
    expect(screen.getByText(/el descanso lo pones tú en el destino/)).toBeTruthy();

    // La entrada que explicaba los botones de copiar se BORRÓ: los botones se
    // llaman «TrainingPeaks» e «intervals.icu» y dicen lo que hacen.
    expect(
      screen.queryByText(/se copia a tu portapapeles en el formato de cada destino/),
    ).toBeNull();
    expect(screen.queryByText(/No guarda nada en el catálogo ni publica nada/)).toBeNull();
  });

  /* ------------------------------------------------------------------------ */
  /* RELLENARLA — la rejilla dejó de ser de solo lectura (2026-08-17)          */
  /* ------------------------------------------------------------------------ */

  it("se pincha una casilla y se abre para escribirla, con su notación dentro", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("7x200Z4")).toBeTruthy());
    fireEvent.click(screen.getByText("7x200Z4"));

    const campo = (await screen.findByLabelText("Entreno de esta celda")) as HTMLTextAreaElement;
    expect(campo.value).toBe("7x200Z4");
    // Y se dice DÓNDE se está escribiendo, que es la celda entera y no la casilla.
    expect(screen.getByText(/Lo que guardes aquí es el entreno de esta celda en N5/)).toBeTruthy();
  });

  it("abrir una casilla NO escribe nada: guardar es siempre un clic suyo", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("7x200Z4")).toBeTruthy());
    fireEvent.click(screen.getByText("7x200Z4"));
    await screen.findByLabelText("Entreno de esta celda");

    expect(upsertCatalogCell).not.toHaveBeenCalled();
    expect(adaptToAllLevels).not.toHaveBeenCalled();
  });

  it("el texto lo valida el PARSER de verdad, antes de guardar", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("7x200Z4")).toBeTruthy());
    fireEvent.click(screen.getByText("7x200Z4"));
    const campo = await screen.findByLabelText("Entreno de esta celda");

    // Su notación se entiende…
    expect(screen.getByText("✓ Estructura reconocida")).toBeTruthy();
    // …y lo que no, se dice. No es una regex nueva: es `parseWorkoutDescription`.
    fireEvent.change(campo, { target: { value: "asdfgh" } });
    await waitFor(() => expect(screen.getByText("Notación no reconocida")).toBeTruthy());
  });

  it("antes de guardar dice a cuántos niveles baja y quién lo tiene ya en el calendario", async () => {
    medirImpactoDeEscribirCelda.mockResolvedValue({
      ok: true,
      data: {
        ...IMPACTO_LIMPIO,
        enElCalendario: 2,
        enElCalendarioOtrosNiveles: 1,
        proximaFecha: "2026-08-21",
      },
    });
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("7x200Z4")).toBeTruthy());
    fireEvent.click(screen.getByText("7x200Z4"));

    expect(await screen.findByText(/Baja a los otros 9 niveles/)).toBeTruthy();
    expect(
      screen.getByText(/3 entrenos ya puestos en el calendario salen de aquí; el más próximo, el 21/),
    ).toBeTruthy();
  });

  it("guardar escribe en la coordenada de la celda y la pantalla vuelve a leer", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("7x200Z4")).toBeTruthy());
    fireEvent.click(screen.getByText("7x200Z4"));
    await screen.findByLabelText("Entreno de esta celda");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(upsertCatalogCell).toHaveBeenCalledTimes(1));
    // La MISMA acción que la hoja del catálogo, con la coordenada de la celda.
    expect(upsertCatalogCell).toHaveBeenCalledWith({
      discipline_code: "natacion",
      zone_code: "Z4",
      objective_code: "desarrollo_habilidad",
      level_n: 5,
      text: "7x200Z4",
      confirmar_perdida: false,
    });
    // REFRESCAR DE VERDAD: la tabla (la pinta el cliente) y la escalera de
    // arriba (la pinta el servidor). Ya pasó dos veces que no se veía.
    await waitFor(() => expect(proponerMatrizCelda).toHaveBeenCalledTimes(2));
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("un hueco también se escribe: se abre vacío y Guardar espera a que escriba", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getAllByText("+ escribe el tuyo").length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText("+ escribe el tuyo")[0]!);

    const campo = (await screen.findByLabelText("Entreno de esta celda")) as HTMLTextAreaElement;
    expect(campo.value).toBe("");
    expect((screen.getByRole("button", { name: "Guardar" }) as HTMLButtonElement).disabled).toBe(
      true,
    );

    fireEvent.change(campo, { target: { value: "10x100Z4 r=15\"" } });
    expect((screen.getByRole("button", { name: "Guardar" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it("cuando no está dicho cómo cambia de nivel, lo DICE en vez de fallar", async () => {
    medirImpactoDeEscribirCelda.mockResolvedValue({
      ok: true,
      data: { ...IMPACTO_LIMPIO, sabeBajarDeNivel: false },
    });
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("7x200Z4")).toBeTruthy());
    fireEvent.click(screen.getByText("7x200Z4"));

    expect(
      await screen.findByText(/todavía no está dicho cuánto cambia este entreno de un nivel/),
    ).toBeTruthy();
    // Y se puede guardar igual: la celda es suya, lo que falta es la bajada.
    expect((screen.getByRole("button", { name: "Guardar" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });
});

/* -------------------------------------------------------------------------- */
/* EL EJE DE FILAS DEJA DE CONTAR TROZOS + LAS SERIES DE DOS TAMAÑOS          */
/* (sus dos quejas del 2026-08-18, sobre su celda de natación·Z7·N2)          */
/* -------------------------------------------------------------------------- */

describe("CellMatrixPanel — su celda Z7·N2, la de los «no cabe»", () => {
  it("el eje de filas dice el TAMAÑO del trozo, y ya no cuenta trozos", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaZ7() });
    render(<CellMatrixPanel workoutId={55} />);

    // La cabecera nombra el eje una sola vez; cada fila solo pone su tamaño.
    await waitFor(() => expect(screen.getByText("trozos de")).toBeTruthy());
    const tabla = within(screen.getByRole("table"));
    for (const etiqueta of ["≈25 m", "≈42 m", "≈50 m", "≈63 m", "≈75 m", "≈100 m"]) {
      expect(tabla.getByText(etiqueta)).toBeTruthy();
    }
    // Ni un recuento en el eje: era «12 trozos», y encima falso en cuatro de las
    // cinco columnas de esa fila (`12x25 · 14x25 · 15x25 · 16x25 · 18x25`).
    expect(screen.queryByText(/^\d+ trozos$/)).toBeNull();
    // Ni el decimal pelado que había antes de eso.
    expect(screen.queryByText(/^≈0,\d+$/)).toBeNull();
  });

  it("las etiquetas del eje no se repiten y suben de arriba abajo", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaZ7() });
    render(<CellMatrixPanel workoutId={55} />);

    await waitFor(() => expect(screen.getByText("trozos de")).toBeTruthy());
    const filas = screen
      .getAllByRole("rowheader")
      .map((th) => Number(th.textContent!.replace(/[^\d]/g, "")));
    expect(new Set(filas).size).toBe(filas.length);
    expect(filas).toEqual([...filas].sort((a, b) => a - b));
  });

  it("una casilla compuesta se pinta ENTERA, con la zona en las dos partes", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaZ7() });
    render(<CellMatrixPanel workoutId={55} />);

    // La casilla que motivó todo: 7 trozos y 300 m, que él escribe y la rejilla
    // no sabía construir con repeticiones iguales.
    await waitFor(() => expect(screen.getByText("4x50Z7 + 4x25Z7")).toBeTruthy());
    // Y la uniforme de al lado sigue igual: la compuesta no sustituye a nadie.
    expect(screen.getByText("6x50Z7")).toBeTruthy();
  });

  it("la compuesta SÍ trae botones de copiar, como cualquier otra casilla", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaZ7() });
    render(<CellMatrixPanel workoutId={55} />);

    const compuesta = (await screen.findByText("4x50Z7 + 4x25Z7")).closest("div")!;
    expect(within(compuesta).getByRole("button", { name: "TrainingPeaks" })).toBeTruthy();
    expect(within(compuesta).getByRole("button", { name: "intervals.icu" })).toBeTruthy();
    // La leyenda ya no dice que no se copien: se copian.
    expect(screen.getByText("4x50 + 4x25")).toBeTruthy();
    expect(screen.queryByText(/Todavía no se copian/)).toBeNull();
  });

  it("y lo que copia son LOS 300 m: las dos series, no solo la primera", async () => {
    // El defecto que esto cierra: el botón se llevaba `4x50` —200 m de los 300—
    // sin decir nada. Aquí se pulsa de verdad y se mira lo que cae en el
    // portapapeles, que es lo único que el entrenador acaba pegando.
    const copiado: string[] = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: (t: string) => { copiado.push(t); return Promise.resolve(); } },
    });

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaZ7() });
    render(<CellMatrixPanel workoutId={55} />);

    const compuesta = (await screen.findByText("4x50Z7 + 4x25Z7")).closest("div")!;
    fireEvent.click(within(compuesta).getByRole("button", { name: "TrainingPeaks" }));

    await waitFor(() => expect(copiado).toHaveLength(1));
    expect(copiado[0]).toContain("4x 50m");
    expect(copiado[0]).toContain("4x 25m");
  });

  it("la casilla compuesta se abre para escribir con su notación completa", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaZ7() });
    render(<CellMatrixPanel workoutId={55} />);

    fireEvent.click(await screen.findByText("4x50Z7 + 4x25Z7"));
    const campo = (await screen.findByLabelText(/entreno/i)) as HTMLTextAreaElement;
    expect(campo.value).toContain("4x50Z7 + 4x25Z7");
  });

  it("los diez entrenos suyos caben: ni una línea de «no caben»", async () => {
    const v = vistaZ7();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    expect(v.matriz.contencion.conCasilla).toBe(10);

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={55} />);

    await waitFor(() => expect(screen.getByText("trozos de")).toBeTruthy());
    expect(screen.queryByText(/no tiene casilla para/)).toBeNull();
  });

  it("y el resumen de la semilla habla en tamaños, no en recuentos ni decimales", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaZ7() });
    render(<CellMatrixPanel workoutId={55} />);

    await waitFor(() => expect(screen.getByText("trozos de")).toBeTruthy());
    // Su `2x(3x50 c/2')` son 300 m en trozos de 50: ni «6 trozos» ni «0,167».
    // La misma vara que el eje de la tabla, para que su entreno y la fila donde
    // cae se lean en la misma unidad — por eso el `≈50 m` sale dos veces.
    const enElDesplegable = screen
      .getAllByText("≈50 m")
      .filter((n) => n.closest("details") !== null);
    expect(enElDesplegable.length).toBeGreaterThan(0);
    expect(screen.queryByText("6 trozos")).toBeNull();
    expect(screen.queryByText("0,167")).toBeNull();
  });
});

describe("CellMatrixPanel — el eje de volumen también baja", () => {
  /* Este test comprobaba dónde caía la anotación «base». Esa anotación ya no se
     pinta (él la mandó quitar el 2026-08-20), pero el caso que la hacía difícil
     —el eje con columnas A LA IZQUIERDA de la dosis de partida— sigue siendo el
     que más cabeceras raras produce, así que es el mejor sitio para comprobar
     que ninguna de ellas se cuela: ni «base», ni un `+0,0%`, ni un negativo. */
  it("con columnas a la izquierda de la dosis de partida, las cabeceras siguen sin anotación", async () => {
    // Su celda de natación·Z6·N2: la semilla son 750 m y nueve de sus diez
    // entrenos miden 600 o 400, así que la base acaba a la DERECHA.
    const peldanos: PeldanoDeCelda[] = [
      { id: 51, texto: "3x(5x50Z6 C/1’30) R=100Z1", structure: null, indice: 1 },
      { id: 56, texto: '3x100Z6 C/2’15  + 12x25Z6 C/45"', structure: null, indice: 2 },
      { id: 96, texto: "3x(2x100Z6 C/2’15)R=100Z1", structure: null, indice: 3 },
    ];
    const matriz = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z6",
      nivel: 2,
      semilla: peldanos[0]!,
      peldanos,
    });
    if (!matriz.medible) throw new Error("debería ser medible");
    const colBase = matriz.pasos.findIndex((p) => p.esBase);
    expect(colBase).toBeGreaterThan(0);

    proponerMatrizCelda.mockResolvedValue({
      ok: true,
      data: {
        coordenada: {
          blockId: 106,
          disciplina: "natacion",
          zona: "Z6",
          objetivo: "desarrollo_generico",
          objetivoNombre: "Genérico",
          nivel: 2,
        },
        peldanos: peldanos.length,
        matriz,
      } satisfies MatrizDeCeldaVista,
    });
    render(<CellMatrixPanel workoutId={51} />);

    await waitFor(() => expect(screen.getByText("trozos de")).toBeTruthy());
    const cabeceras = screen
      .getAllByRole("columnheader")
      .slice(1)
      .map((th) => th.textContent ?? "");
    // El motor SÍ sigue sabiendo cuál es la columna de partida (es suya, no de
    // la pantalla): lo que ya no hace la pantalla es escribirlo encima.
    expect(cabeceras.filter((t) => t.includes("base"))).toHaveLength(0);
    // Ninguna columna inventa un escalón: ni «+0,0%» ni un negativo.
    for (const texto of cabeceras) expect(texto).not.toMatch(/%/);
    expect(screen.queryByText(/^-\d/)).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* LOS HUECOS SE INVITAN, NO SE REPROCHAN (2026-08-18)                        */
/* -------------------------------------------------------------------------- */

describe("CellMatrixPanel — un hueco es un hueco, no un error", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    medirImpactoDeEscribirCelda.mockResolvedValue({
      ok: true,
      data: { puedesEscribir: true, sabeBajarDeNivel: true, enElCalendario: 0 },
    });
    getAdaptPreview.mockResolvedValue({ ok: false, error: "sin niveles" });
  });

  it("cada casilla en blanco invita a escribir, y ninguna dice «no cabe»", async () => {
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    // La condición puede ser falsa: si esta celda dejara de tener huecos, el
    // test no probaría nada y hay que enterarse.
    expect(v.matriz.huecos.length).toBeGreaterThan(0);

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("trozos de")).toBeTruthy());
    expect(screen.getAllByText("+ escribe el tuyo")).toHaveLength(v.matriz.huecos.length);
    expect(screen.queryByText("no cabe")).toBeNull();
  });

  it("el motivo se dice en el tono de la tabla, NUNCA en ámbar", async () => {
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("trozos de")).toBeTruthy());

    for (const h of v.matriz.huecos) {
      const nodo = screen.getAllByText(h.texto)[0]!;
      expect(nodo).toBeTruthy();
      /* NI ÁMBAR NI NARANJA. Medido sobre el catálogo entero, el 98,9% de los
         huecos choca con un tope: pintarlos de aviso repintaría casi todos —53
         frases naranjas en `ciclismo·Z8·mantenimiento·N7`— y eso es el muro de
         color que él cortó. Un hueco informa; no reprocha. */
      expect(nodo.className).not.toMatch(/amber|orange|destructive/);
      expect(nodo.closest("button")!.className).not.toMatch(/amber|orange|destructive/);
    }
  });

  it("el motivo viaja siempre en el `title`, tenga tope o no", async () => {
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText("trozos de")).toBeTruthy());
    const titulos = screen
      .getAllByText("+ escribe el tuyo")
      .map((n) => n.closest("button")!.getAttribute("title") ?? "");
    for (const h of v.matriz.huecos) {
      expect(titulos.some((t) => t.startsWith(h.texto))).toBe(true);
    }
  });

  it("un hueco sigue abriéndose para escribirlo: la invitación es de verdad", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getAllByText("+ escribe el tuyo").length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText("+ escribe el tuyo")[0]!);

    const campo = (await screen.findByLabelText("Entreno de esta celda")) as HTMLTextAreaElement;
    expect(campo.value).toBe("");
  });
});

/* -------------------------------------------------------------------------- */
/* VARIOS ENTRENOS EN UNA CASILLA: SE DICE (2026-08-18)                       */
/* -------------------------------------------------------------------------- */

/**
 * Su celda REAL de carrera·Z4·desarrollo_activar·N1: la escalera entera es
 * `10x2'Z4` y lo único que cambia es la recuperación, de 2' a 30". El trabajo
 * no se mueve —ni el volumen ni el tamaño de trozo— así que los DIEZ peldaños
 * caen en la misma casilla.
 *
 * Es el caso que él vio en pantalla («si es real no puede haber más de un
 * entreno por celda en la matriz») y el que enseña por qué: los dos ejes de la
 * rejilla no incluyen el descanso, y esta progresión suya es SOLO descanso.
 */
const CELDA_CARRERA_SOLO_DESCANSO: PeldanoDeCelda[] = [
  { id: 9001, texto: "10x2’Z4 r=2’Z1", structure: null, indice: 1 },
  { id: 9002, texto: "10x2’Z4 r=1’50\"Z1", structure: null, indice: 2 },
  { id: 9003, texto: "10x2’Z4 r=1’40\"Z1", structure: null, indice: 3 },
  { id: 9004, texto: "10x2’Z4 r=1’30\"Z1", structure: null, indice: 4 },
  { id: 9005, texto: "10x2’Z4 r=1’20\"Z1", structure: null, indice: 5 },
  { id: 9006, texto: "10x2’Z4 r=1’10\"Z1", structure: null, indice: 6 },
  { id: 9007, texto: "10x2’Z4 r=1’Z1", structure: null, indice: 7 },
  { id: 9008, texto: "10x2’Z4 r=50\"Z1", structure: null, indice: 8 },
  { id: 9009, texto: "10x2’Z4 r=40\"Z1", structure: null, indice: 9 },
  { id: 9010, texto: "10x2’Z4 r=30\"Z1", structure: null, indice: 10 },
];

describe("CellMatrixPanel — cuando la rejilla apila entrenos suyos, lo dice", () => {
  function vistaSoloDescanso(): MatrizDeCeldaVista {
    return {
      coordenada: {
        blockId: 900,
        disciplina: "carrera",
        zona: "Z4",
        objetivo: "desarrollo_activar",
        objetivoNombre: "Activar",
        nivel: 1,
      },
      peldanos: CELDA_CARRERA_SOLO_DESCANSO.length,
      matriz: construirMatrizCelda({
        disciplina: "carrera",
        zona: "Z4",
        nivel: 1,
        semilla: CELDA_CARRERA_SOLO_DESCANSO[0]!,
        peldanos: CELDA_CARRERA_SOLO_DESCANSO,
      }),
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    medirImpactoDeEscribirCelda.mockResolvedValue({
      ok: true,
      data: { puedesEscribir: true, sabeBajarDeNivel: true, enElCalendario: 0 },
    });
    getAdaptPreview.mockResolvedValue({ ok: false, error: "sin niveles" });
  });

  it("los diez caen en UNA casilla, y ni uno se pierde por el camino", () => {
    const v = vistaSoloDescanso();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    const conCasilla = v.matriz.peldanosUbicados.filter((u) => u.casilla !== null);
    // Todos ubicados…
    expect(conCasilla).toHaveLength(10);
    // …y en la MISMA. Ésta es la contradicción, medida y no supuesta.
    const casillas = new Set(conCasilla.map((u) => `${u.casilla!.fila}:${u.casilla!.col}`));
    expect(casillas.size).toBe(1);
  });

  it("la pantalla no lo vende como un mérito: dice que no los distingue", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaSoloDescanso() });
    render(<CellMatrixPanel workoutId={9001} />);

    await waitFor(() => expect(screen.getByText("10 entrenos tuyos")).toBeTruthy());
    expect(
      screen.getByText("esta tabla no los distingue: mismo volumen y mismo trozo"),
    ).toBeTruthy();
    // «10 guardados» ya no existe: era la lectura que él corrigió.
    expect(screen.queryByText("10 guardados")).toBeNull();
  });

  it("y los diez siguen enlazados: no se esconde ninguno detrás del recuento", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaSoloDescanso() });
    render(<CellMatrixPanel workoutId={9001} />);

    await waitFor(() => expect(screen.getByText("10 entrenos tuyos")).toBeTruthy());
    for (let i = 1; i <= 10; i++) {
      expect(screen.getByText(`peldaño ${i}`)).toBeTruthy();
    }
  });

  it("el motor ya lo cuenta en sus avisos, y sigue contándolo", () => {
    const v = vistaSoloDescanso();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    expect(v.matriz.avisos.some((a) => a.includes("caen en la MISMA casilla"))).toBe(true);
    // Y cada peldaño sabe con quién comparte, que es lo que permitirá pintarlo
    // distinto el día que él decida si el descanso es un eje.
    const uno = v.matriz.peldanosUbicados.find((u) => u.id === 9001)!;
    expect(uno.disputaCon.length).toBe(9);
  });
});
