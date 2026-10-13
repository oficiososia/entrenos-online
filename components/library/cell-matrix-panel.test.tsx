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
import { notacionDeCasilla } from "@/lib/workouts/cell-matrix";
import { casillasDeFila, dosisDeColumnaNueva } from "@/lib/library/crecer-rejilla";
import type { MatrizCeldaOk } from "@/lib/library/matriz-celda";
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

/* CRECER LA REJILLA. Las tres son server actions; se mockean para poder mirar
   QUÉ botón se pinta y CON QUÉ se llama — que es lo que no se ve en un test de
   servidor. Lo que decide si el botón existe (`dosisDeColumnaNueva`,
   `casillasDeFila`, `plazasLibres`) es PURO y corre de verdad. */
const planDeCrecimiento = vi.fn();
const proponerCrecimiento = vi.fn();
const escribirCrecimiento = vi.fn();
vi.mock("@/app/(app)/library/cell-matrix-write-actions", () => ({
  planDeCrecimiento: (...args: unknown[]) => planDeCrecimiento(...args),
  proponerCrecimiento: (...args: unknown[]) => proponerCrecimiento(...args),
  escribirCrecimiento: (...args: unknown[]) => escribirCrecimiento(...args),
}));

const medirImpactoDeEscribirCelda = vi.fn();
vi.mock("@/app/(app)/library/cell-edit-impact-actions", () => ({
  medirImpactoDeEscribirCelda: (...args: unknown[]) => medirImpactoDeEscribirCelda(...args),
}));

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: nav.refresh }) }));

const avisos = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: avisos }));

import { CellMatrixPanel, descansoDeCasilla } from "./cell-matrix-panel";

/* -------------------------------------------------------------------------- */

const CELDA_Z4: PeldanoDeCelda[] = [
  { id: 3575, texto: '3x200Z4 r=15" R=100Z1 4x200Z4 r=15"', source: "coach_imported", structure: null, indice: 1 },
  { id: 3578, texto: '9x100Z4 r=15" R=100Z1 18x50Z4 r=8"', source: "coach_imported", structure: null, indice: 2 },
  {
    id: 3567,
    texto: '2x200Z4 r=15" R=100Z1 2x300Z4 r=20" R=100Z1 2x400Z4 r=25"',
    source: "coach_imported",
    structure: null,
    indice: 3,
  },
];

/**
 * Ritmo medio de Z4 para N5 en natación, derivado en vivo contra la base
 * (umbral 95 s/100 m por la banda 0,94–1,05 de Z4). Con él, su `r=15"` deja de
 * ser incontable —y la casilla lo devuelve en TIEMPO, que es como lo escribió.
 */
const RITMO_Z4_N5 = 95.77001013171225;

function vistaZ4ConRitmo(): MatrizDeCeldaVista {
  const base = vista(0);
  return {
    ...base,
    ritmoZona: { valor: RITMO_Z4_N5, procedencia: "umbral del nivel por la banda de la zona" },
    matriz: construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z4",
      nivel: 5,
      semilla: CELDA_Z4[0]!,
      peldanos: CELDA_Z4,
      ritmoZona: { valor: RITMO_Z4_N5, procedencia: "umbral del nivel por la banda de la zona" },
    }),
  };
}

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
    ritmoZona: null,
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
  { id: 1261, texto: "16x1' PZ4 en llano. R':1'PZ1", source: "coach_imported", structure: null },
  { id: 1349, texto: "15x2' PZ4 en llano. R':2'PZ1", source: "coach_imported", structure: null },
];

/**
 * Su celda REAL de natación·Z4·desarrollo_progresion·N3 (`workout_blocks` 606).
 * UN solo peldaño, UNA columna y seis filas: la fila donde cae su entreno no
 * puede crecer y las otras cinco sí. Es la celda que hace falta para que la
 * comprobación de «botón sí / botón no» tenga las dos ramas.
 */
const CELDA_PROGRESION: PeldanoDeCelda[] = [
  { id: 3562, texto: '2x100Z4 r=15" · R=100Z1 · 2x200Z4 r=20" · R=100Z1 · 300Z4', source: "coach_imported", structure: null },
];

function vistaProgresion(): MatrizDeCeldaVista {
  return {
    coordenada: {
      blockId: 606,
      disciplina: "natacion",
      zona: "Z4",
      objetivo: "desarrollo_progresion",
      objetivoNombre: "Progresión",
      nivel: 3,
    },
    peldanos: CELDA_PROGRESION.length,
    ritmoZona: null,
    matriz: construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z4",
      nivel: 3,
      semilla: CELDA_PROGRESION[0]!,
      peldanos: CELDA_PROGRESION,
      // SU TECHO REAL: el N4 de esta misma celda. Sin él la rejilla sale con
      // tres columnas y todas las filas pueden crecer — y entonces la rama del
      // «botón que NO se pinta» no se ejercita. `proponerMatrizCelda` lo mide
      // de la base; aquí se escribe porque el test no tiene base.
      techoVolumen: { valor: 900, procedencia: "el N4 de esta misma celda" },
    }),
  };
}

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
    ritmoZona: null,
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
  { id: 1262, texto: "6x8’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 1 },
  { id: 1270, texto: "4x12’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 2 },
  { id: 1280, texto: "3x17’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 3 },
  { id: 1290, texto: "2x25’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 4 },
  { id: 1300, texto: "50’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 5 },
  { id: 1310, texto: "6x10’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 6 },
  { id: 1320, texto: "4x15’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 7 },
  { id: 1330, texto: "3x20’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 8 },
  { id: 1340, texto: "2x30’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 9 },
  { id: 1350, texto: "60’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 10 },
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
    ritmoZona: null,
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
  { id: 55, texto: "2x(3x50 c/2’ ) R’;3’ o 200Z1", source: "coach_imported", structure: null, indice: 1 },
  { id: 60, texto: "6x50 c/2’", source: "coach_imported", structure: null, indice: 2 },
  { id: 65, texto: '2x(3x75 Z7 r’:1’45") R’:3’ o 200Z1', source: "coach_imported", structure: null, indice: 3 },
  { id: 70, texto: "2x(1x75 c/5’;2x50 c/2’)R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 4 },
  { id: 75, texto: "2x(1x75 c/5’;2x50 c/2’) R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 5 },
  { id: 80, texto: '2x(1x75 c/5’;1x75 c/2’30; 2x25/5")R’:3’ o 200Z1', source: "coach_imported", structure: null, indice: 6 },
  { id: 85, texto: '2x(1x75 c/5’;4x25/5") R’:3’ o 200Z1', source: "coach_imported", structure: null, indice: 7 },
  { id: 90, texto: "3x(1x75 c/5’;1x50 c/2’) R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 8 },
  { id: 95, texto: "2x(1x75 c/5’;2x50 c/2’ ) R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 9 },
  { id: 100, texto: "4x75 Z7 c/5’", source: "coach_imported", structure: null, indice: 10 },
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
    ritmoZona: null,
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
 * Su celda REAL de natación·Z7·desarrollo_generico·N3 (`workout_blocks` 197),
 * la hermana de arriba de la anterior. Es LA celda donde un entreno suyo se
 * queda fuera de la rejilla: su «2x(1x75 c/4’;4x25/5")» son 350 m y la casilla
 * más próxima con esa forma trae 375 — un 6,7%, por encima del 3% que admite la
 * rejilla.
 *
 * Está aquí porque la celda que hacía este papel (`CELDA_Z4`) dejó de hacerlo:
 * con el descanso en el eje de filas sus tres peldaños CABEN los tres, y con
 * ellos el test pasaba en verde sin poder fallar. Comprobado contra la base el
 * 2026-08-20 barriendo el catálogo entero: 58 celdas siguen dejando fuera a
 * alguien y ésta es la más parecida a la que había.
 */
const CELDA_Z7_N3: PeldanoDeCelda[] = [
  { id: 105, texto: "2x(4x50 c/1’30) R’;3’ o 200Z1", source: "coach_imported", structure: null, indice: 1 },
  { id: 110, texto: "8x50 c/1’30", source: "coach_imported", structure: null, indice: 2 },
  { id: 115, texto: '2x(3x75 Z7 r’:1’45") R’:3’ o 200Z1', source: "coach_imported", structure: null, indice: 3 },
  { id: 120, texto: "2x(1x75 c/4’;2x50 c/1’30)R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 4 },
  { id: 125, texto: "2x(1x75 c/4’;2x50 c/1’30) R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 5 },
  { id: 130, texto: '2x(1x75 c/4’; 2x25/5")R’:3’ o 200Z1', source: "coach_imported", structure: null, indice: 6 },
  { id: 135, texto: '2x(1x75 c/4’;4x25/5") R’:3’ o 200Z1', source: "coach_imported", structure: null, indice: 7 },
  { id: 140, texto: "3x(1x75 c/4’;1x50 c/1’30) R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 8 },
  { id: 145, texto: "3x(1x75 c/4’;2x50 c/1’30) R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 9 },
  { id: 150, texto: "6x75 Z7 c/4’", source: "coach_imported", structure: null, indice: 10 },
];

/**
 * Y su hermana de N7 (`workout_blocks` 201), que es donde un entreno suyo se
 * queda fuera DESDE EL 2026-08-27.
 *
 * La de N3 dejó de hacer ese papel por lo mismo que se lo quitó a `CELDA_Z4` en
 * su día: un eje nuevo. Con los BLOQUES contados, sus diez peldaños de N3 caben
 * los diez y el test pasaba en verde sin poder fallar. Aquí no: su
 * «3x(1x100 c/4’;1x75 c/2’;2x25/5")R’:3’ o 200Z1» tiene su forma en la rejilla y
 * no su dosis. Comprobado contra la base ese día barriendo el catálogo entero:
 * 25 celdas siguen dejando a alguien fuera por volumen, y ésta es la más
 * parecida a la que había —la misma familia, cuatro niveles más arriba—.
 */
const CELDA_Z7_N7: PeldanoDeCelda[] = [
  { id: 332, texto: "2x(7x50 c/1’) R’;3’ o 200Z1", source: "coach_imported", structure: null, indice: 1 },
  { id: 340, texto: "14x50 c/1’", source: "coach_imported", structure: null, indice: 2 },
  { id: 348, texto: '2x(4x75 Z7 r’:1’30") R’:3’ o 200Z1', source: "coach_imported", structure: null, indice: 3 },
  { id: 356, texto: "3x(1x100 c/4’;2x50 c/1’)R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 4 },
  { id: 363, texto: "3x(1x100 c/4’;2x50 c/1’) R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 5 },
  { id: 370, texto: '3x(1x100 c/4’;1x75 c/2’;2x25/5")R’:3’ o 200Z1', source: "coach_imported", structure: null, indice: 6 },
  { id: 377, texto: '3x(1x100 c/4’;4x25/5") R’:3’ o 200Z1', source: "coach_imported", structure: null, indice: 7 },
  { id: 384, texto: "3x(1x100 c/4’;2x50 c/1’) R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 8 },
  { id: 391, texto: "3x(1x100 c/4’;2x75 c/2’) R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 9 },
  { id: 398, texto: "6x100 Z7 c/4’", source: "coach_imported", structure: null, indice: 10 },
];

/** `semilla` para poder sembrar con el peldaño que la rejilla NO contiene. */
function vistaZ7N7(indiceSemilla = 0): MatrizDeCeldaVista {
  return {
    coordenada: {
      blockId: 201,
      disciplina: "natacion",
      zona: "Z7",
      objetivo: "desarrollo_generico",
      objetivoNombre: "Genérico",
      nivel: 7,
    },
    peldanos: CELDA_Z7_N7.length,
    ritmoZona: null,
    matriz: construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z7",
      nivel: 7,
      semilla: CELDA_Z7_N7[indiceSemilla]!,
      peldanos: CELDA_Z7_N7,
    }),
  };
}

/** `semilla` para poder sembrar con el peldaño que la rejilla NO contiene. */
function vistaZ7N3(indiceSemilla = 0): MatrizDeCeldaVista {
  return {
    coordenada: {
      blockId: 197,
      disciplina: "natacion",
      zona: "Z7",
      objetivo: "desarrollo_generico",
      objetivoNombre: "Genérico",
      nivel: 3,
    },
    peldanos: CELDA_Z7_N3.length,
    ritmoZona: null,
    matriz: construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z7",
      nivel: 3,
      semilla: CELDA_Z7_N3[indiceSemilla]!,
      peldanos: CELDA_Z7_N3,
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
    // Nada suyo en los niveles derivados salvo que la prueba lo diga.
    peldanos_del_entrenador: 0,
    discipline_code: "natacion",
    discipline_label: "Natación",
    zone_code: "Z4",
    block_name: "Z4 · Habilidad · N5",
    // El ancla es SUYA, no del catálogo compartido: es el caso normal.
    ancla_canonica: false,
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

/**
 * Abre el «Copiar ▾» de una casilla. Base UI abre el menú al BAJAR el botón con
 * el ratón, de ahí el `mouseDown`.
 */
function abrirCopiar(boton: HTMLElement) {
  fireEvent.pointerDown(boton, { button: 0, pointerType: "mouse" });
  fireEvent.mouseDown(boton, { button: 0 });
  fireEvent.click(boton);
}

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

    // Las casillas, con su forma. Y las DOS clases a la vez: la que lleva su
    // entreno dentro se escribe con SUS palabras y la que solo propone la
    // rejilla, con la notación del motor (2026-08-20).
    expect(within(screen.getByRole("table")).getByText('3x200Z4 r=15" R=100Z1 4x200Z4 r=15"')).toBeTruthy();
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

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    // YA NO HAY UNA PRIMERA QUE SALTARSE. La columna de rótulos («trozos de»)
    // se fue el 2026-08-20 —*«no me sirve y queda falta»*— y con ella el único
    // encabezado de columna que no era un volumen.
    expect(screen.queryByText("trozos de")).toBeNull();
    expect(screen.queryAllByRole("rowheader")).toHaveLength(0);
    const cabeceras = screen.getAllByRole("columnheader").map((th) => th.textContent ?? "");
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
    //
    // Y la notación se pide a `notacionDeCasilla`, que es la que pinta el panel,
    // en vez de escribir `reps x piece` aquí. Con el descanso en el eje esta
    // celda gana casillas COMPUESTAS y el atajo mentía: la primera casilla
    // exacta es `2x100Z4 + 24x50Z4` y el atajo buscaba en pantalla un `2x100Z4`
    // que no existe. Dos redacciones de la misma notación, otra vez.
    if (!v.matriz.medible) throw new Error("la matriz del fixture debería ser medible");
    const { esqueleto } = v.matriz;
    let notacionDesviada: string | null = null;
    let volumenPedido = 0;
    let notacionExacta: string | null = null;
    esqueleto.rows.forEach((row) => {
      row.cells.forEach((c, col) => {
        if (!c) return;
        const n = notacionDeCasilla(c, "Z4", "m");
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

    // Lo que se busca en pantalla es SU TEXTO, que es lo que la casilla pinta
    // desde el 2026-08-20. Antes se buscaba `6x300Z4` —la reconstrucción del
    // motor—, y esa cadena ya no está en ninguna parte: la casilla que contiene
    // un entreno suyo lo escribe con sus palabras.
    const notacion = piramide.texto;

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByText(notacion)).toBeTruthy());
    // Tantas casillas marcadas como casillas DISTINTAS ocupan sus peldaños. Se
    // cuenta DENTRO de la tabla: la leyenda también lleva la etiqueta.
    const suyas = new Set(
      v.matriz.peldanosUbicados
        .filter((u) => u.casilla !== null)
        .map((u) => `${u.casilla!.fila}:${u.casilla!.col}`),
    );
    // Y su pirámide de tres tamaños se lee entera, con sus descansos dentro.
    expect(notacion).toContain('r=25"');
    expect(suyas.size).toBeGreaterThan(1);
    const tabla = within(screen.getByRole("table"));
    expect(tabla.getAllByText(/^(guardado|\d+ entrenos tuyos)$/)).toHaveLength(suyas.size);
    const casilla = screen.getByText(notacion).closest("div")!;
    expect(casilla.textContent).toContain("guardado");
  });

  it("ENLAZA cada casilla suya con su peldaño de la escalera", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() =>
      expect(within(screen.getByRole("table")).getByText('3x200Z4 r=15" R=100Z1 4x200Z4 r=15"')).toBeTruthy(),
    );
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
        ritmoZona: null,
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
    //
    // La celda ha cambiado DOS veces por el mismo motivo, y las dos están
    // escritas: el 2026-08-20 porque el descanso entró en el eje y los tres
    // peldaños de `CELDA_Z4` pasaron a caber; el 2026-08-27 porque los BLOQUES
    // entraron y los diez de `CELDA_Z7_N3` pasaron a caber. Se sube un nivel, a
    // la hermana de N7, donde uno sigue sin dosis. El COMPORTAMIENTO que prueba
    // no ha cambiado — 25 celdas del catálogo siguen dejando a alguien fuera por
    // volumen.
    const v = vistaZ7N7();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    expect(v.matriz.contencion.sinCasilla).toEqual([370]);

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={332} />);

    const linea = await screen.findByText(
      "La rejilla todavía no tiene casilla para 1 de tus 10 entrenos de esta celda.",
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

    await waitFor(() =>
      expect(within(screen.getByRole("table")).getByText("16x1' PZ4 en llano. R':1'PZ1")).toBeTruthy(),
    );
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
    // un mérito; son diez peldaños suyos que estos ejes no distinguen. El
    // descanso entró en el eje el 2026-08-19 y a ESTA celda no la desapila: sus
    // diez peldaños de puerto no llevan ni una recuperación escrita, así que los
    // tres rasgos coinciden y la frase lo dice entero.
    expect(
      screen.getAllByText("la rejilla los mide igual: mismo volumen, mismo trozo, mismo descanso entre repeticiones y los mismos bloques"),
    ).toHaveLength(3);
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
    // `1x48'Z4` ya no está: esa casilla la ocupan DOS entrenos suyos y desde el
    // 2026-08-20 se escribe con sus palabras. La propuesta de al lado sigue.
    expect(screen.getByText("2x24'Z4")).toBeTruthy();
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
    // …y las casillas en la notación del entrenador. La suya con sus palabras
    // —que ya traen la recuperación— y la propuesta con la del motor: `18x1'`,
    // nunca `18x60`.
    expect(within(screen.getByRole("table")).getByText("16x1' PZ4 en llano. R':1'PZ1")).toBeTruthy();
    expect(screen.getByText("18x1'Z4")).toBeTruthy();
    expect(screen.getByText("8x2'Z4")).toBeTruthy();
    expect(screen.queryByText("16x60Z4")).toBeNull();
    expect(screen.queryByText("18x60Z4")).toBeNull();
  });

  it("una celda de bici NO enseña nada del piso de descanso de natación", async () => {
    const v = vistaBici();
    if (!v.matriz.medible) throw new Error("la matriz de bici debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={1261} />);

    await waitFor(() => expect(screen.getByText("8x2'Z4")).toBeTruthy());
    for (const a of v.matriz.avisos) expect(a).not.toContain("piso");
  });

  it("y avisa cuando NO lo contiene — la condición puede ser falsa", async () => {
    // Sembrando con el peldaño #6 de la celda de N7, que es justo el que la
    // rejilla de esa celda no puede representar. La rama negativa se ha quedado
    // sin caso DOS veces por la misma razón —cada eje nuevo mete a más gente
    // dentro— y las dos veces se ha movido en vez de aflojarla: primero del 3578
    // de `CELDA_Z4` al 135 de `CELDA_Z7_N3` (descanso, 2026-08-20) y de ahí al
    // 370 de `CELDA_Z7_N7` (bloques, 2026-08-27).
    const v = vistaZ7N7(5);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    expect(v.matriz.semilla.workoutId).toBe(370);
    expect(v.matriz.semillaEnLaMatriz).toBeNull();

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={370} />);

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
        ritmoZona: null,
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
    await waitFor(() =>
      expect(within(screen.getByRole("table")).getByText('3x200Z4 r=15" R=100Z1 4x200Z4 r=15"')).toBeTruthy(),
    );
    expect(proponerMatrizCelda).toHaveBeenCalledTimes(1);
    expect(proponerMatrizCelda).toHaveBeenCalledWith({ workout_id: 3575 });
  });

  /* ------------------------------------------------------------------------ */
  /* LLEVÁRSELA — la rejilla dejó de ser un callejón sin salida                */
  /* ------------------------------------------------------------------------ */

  it("cada casilla se puede copiar a los DOS destinos, con UN solo «Copiar ▾» desde dentro de la tabla", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaPuerto() });
    render(<CellMatrixPanel workoutId={1262} />);

    await waitFor(() => expect(screen.getByText("6x8'Z4")).toBeTruthy());
    const tabla = within(screen.getByRole("table"));
    const botones = tabla.getAllByRole("button", { name: "Copiar" });
    // Los dos destinos viven en el menú, no como botones sueltos.
    expect(tabla.queryAllByRole("button", { name: /^(TrainingPeaks|intervals\.icu)$/ })).toHaveLength(0);
    // Uno por casilla, ni uno más: los huecos no se pueden copiar. Las de dos
    // tamaños SÍ cuentan desde que el conversor se las lleva enteras — el botón
    // estuvo escondido en ellas justo mientras copiaban de menos.
    const v = vistaPuerto();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    const casillas = v.matriz.esqueleto.rows.reduce(
      (n, r) => n + r.cells.filter((c) => c !== null).length,
      0,
    );
    expect(botones).toHaveLength(casillas);
    abrirCopiar(botones[0]!);
    expect(await screen.findByRole("menuitem", { name: "TrainingPeaks" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "intervals.icu" })).toBeTruthy();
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

    // Y la de una sola repetición NO lo dice: ahí no falta ningún descanso. Esa
    // casilla la ocupan cinco entrenos suyos, así que se busca por SU texto —la
    // forma que se copiaría sigue siendo un `1x60'`, y por eso no hay aviso.
    const continua = screen.getByText("60’ PZ4, subiendo puerto").closest("div")!;
    expect(continua.querySelector('[aria-label*="sin descanso"]')).toBeNull();
  });

  it("la leyenda ya no dice que la rejilla no escriba la recuperación", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaPuerto() });
    render(<CellMatrixPanel workoutId={1262} />);

    await waitFor(() => expect(screen.getByText("6x8'Z4")).toBeTruthy());
    // REVOCADO POR ÉL (2026-08-20): *«en estas celdas no se ve el descanso; esto
    // es súper importante, ponerlo»*. La leyenda glosaba lo contrario —«la
    // rejilla no escribe la recuperación: el descanso lo pones tú en el
    // destino»— y eso ya no puede convivir con una tabla que sí lo escribe.
    expect(screen.queryByText(/el descanso lo pones tú en el destino/)).toBeNull();
    expect(screen.queryByText("⚠ sin descanso")).toBeNull();

    // La entrada que explicaba los botones de copiar se BORRÓ antes: los botones
    // se llaman «TrainingPeaks» e «intervals.icu» y dicen lo que hacen.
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

    await waitFor(() =>
      expect(within(screen.getByRole("table")).getByText('3x200Z4 r=15" R=100Z1 4x200Z4 r=15"')).toBeTruthy(),
    );
    fireEvent.click(within(screen.getByRole("table")).getByText('3x200Z4 r=15" R=100Z1 4x200Z4 r=15"'));

    const campo = (await screen.findByLabelText("Entreno de esta celda")) as HTMLTextAreaElement;
    // SE ABRE CON LO QUE SE VE. La casilla enseña su entreno, así que el editor
    // trae SU texto; traer la reconstrucción del motor sería ofrecerle cambiar su
    // entreno por el nuestro sin decirlo.
    expect(campo.value).toBe('3x200Z4 r=15" R=100Z1 4x200Z4 r=15"');
    // Y se dice DÓNDE se está escribiendo, que es la celda entera y no la casilla.
    expect(screen.getByText(/Lo que guardes aquí es el entreno de esta celda en N5/)).toBeTruthy();
  });

  it("abrir una casilla NO escribe nada: guardar es siempre un clic suyo", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() =>
      expect(within(screen.getByRole("table")).getByText('3x200Z4 r=15" R=100Z1 4x200Z4 r=15"')).toBeTruthy(),
    );
    fireEvent.click(within(screen.getByRole("table")).getByText('3x200Z4 r=15" R=100Z1 4x200Z4 r=15"'));
    await screen.findByLabelText("Entreno de esta celda");

    expect(upsertCatalogCell).not.toHaveBeenCalled();
    expect(adaptToAllLevels).not.toHaveBeenCalled();
  });

  it("el texto lo valida el PARSER de verdad, antes de guardar", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() =>
      expect(within(screen.getByRole("table")).getByText('3x200Z4 r=15" R=100Z1 4x200Z4 r=15"')).toBeTruthy(),
    );
    fireEvent.click(within(screen.getByRole("table")).getByText('3x200Z4 r=15" R=100Z1 4x200Z4 r=15"'));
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

    await waitFor(() =>
      expect(within(screen.getByRole("table")).getByText('3x200Z4 r=15" R=100Z1 4x200Z4 r=15"')).toBeTruthy(),
    );
    fireEvent.click(within(screen.getByRole("table")).getByText('3x200Z4 r=15" R=100Z1 4x200Z4 r=15"'));

    expect(await screen.findByText(/Baja a los otros 9 niveles/)).toBeTruthy();
    expect(
      screen.getByText(/3 entrenos ya puestos en el calendario salen de aquí; el más próximo, el 21/),
    ).toBeTruthy();
  });

  it("guardar escribe en la coordenada de la celda y la pantalla vuelve a leer", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() =>
      expect(within(screen.getByRole("table")).getByText('3x200Z4 r=15" R=100Z1 4x200Z4 r=15"')).toBeTruthy(),
    );
    fireEvent.click(within(screen.getByRole("table")).getByText('3x200Z4 r=15" R=100Z1 4x200Z4 r=15"'));
    await screen.findByLabelText("Entreno de esta celda");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(upsertCatalogCell).toHaveBeenCalledTimes(1));
    // La MISMA acción que la hoja del catálogo, con la coordenada de la celda.
    expect(upsertCatalogCell).toHaveBeenCalledWith({
      discipline_code: "natacion",
      zone_code: "Z4",
      objective_code: "desarrollo_habilidad",
      level_n: 5,
      text: '3x200Z4 r=15" R=100Z1 4x200Z4 r=15"',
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

    await waitFor(() =>
      expect(within(screen.getByRole("table")).getByText('3x200Z4 r=15" R=100Z1 4x200Z4 r=15"')).toBeTruthy(),
    );
    fireEvent.click(within(screen.getByRole("table")).getByText('3x200Z4 r=15" R=100Z1 4x200Z4 r=15"'));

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
  it("el eje de filas NO se rotula: ni recuentos, ni tamaños, ni decimales", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaZ7() });
    render(<CellMatrixPanel workoutId={55} />);

    // Dos rótulos probados y dos rechazados por él. Primero contaban trozos
    // («12 trozos», falso además en cuatro de las cinco columnas de esa fila);
    // luego decían el tamaño (`≈42 m`); el 2026-08-20 se fue la columna entera:
    // *«quitar la columna de "trozos de", no me sirve y queda falta»*.
    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    expect(screen.queryByText("trozos de")).toBeNull();
    expect(screen.queryAllByRole("rowheader")).toHaveLength(0);
    // Dentro de la TABLA: el resumen de la semilla («De dónde sale esta
    // rejilla») sí habla en tamaños, y habla de SU entreno, no de una fila.
    const tabla = within(screen.getByRole("table"));
    for (const etiqueta of ["≈25 m", "≈42 m", "≈50 m", "≈63 m", "≈75 m", "≈100 m"]) {
      expect(tabla.queryByText(etiqueta)).toBeNull();
    }
    expect(screen.queryByText(/^\d+ trozos$/)).toBeNull();
    expect(screen.queryByText(/^≈0,\d+$/)).toBeNull();
    // Y las cabeceras que quedan son TODAS volúmenes: ninguna nombra un eje.
    for (const th of screen.getAllByRole("columnheader")) {
      expect(th.textContent ?? "").toMatch(/\d/);
    }
  });

  it("las filas se distinguen por lo que tienen dentro, no por un rótulo", async () => {
    // Sin columna de etiquetas, lo que separa una fila de otra es la serie que
    // propone en cada columna. Se comprueba sobre la celda entera: dos filas que
    // se pintaran idénticas serían justo el defecto que él señaló.
    const v = vistaZ7();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={55} />);

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    const cuerpo = screen.getByRole("table").querySelector("tbody")!;
    const filas = Array.from(cuerpo.querySelectorAll("tr")).map((tr) =>
      Array.from(tr.querySelectorAll("td"))
        .map((td) => td.querySelector("code")?.textContent ?? "·")
        .join(" | "),
    );
    expect(filas.length).toBe(v.matriz.esqueleto.rows.length);
    expect(new Set(filas).size).toBe(filas.length);
  });

  it("una casilla compuesta se pinta ENTERA, con la zona en las dos partes", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaZ7() });
    render(<CellMatrixPanel workoutId={55} />);

    // La casilla que motivó todo: 7 trozos y 300 m, que él escribe y la rejilla
    // no sabía construir con repeticiones iguales.
    await waitFor(() => expect(screen.getByText("2x(2x50Z7 + 2x25Z7)")).toBeTruthy());
    // Y la uniforme de al lado sigue igual: la compuesta no sustituye a nadie.
    expect(screen.getByText("7x50Z7")).toBeTruthy();
  });

  it("la compuesta SÍ trae botones de copiar, como cualquier otra casilla", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaZ7() });
    render(<CellMatrixPanel workoutId={55} />);

    const compuesta = (await screen.findByText("2x(2x50Z7 + 2x25Z7)")).closest("div")!;
    const boton = within(compuesta).getByRole("button", { name: "Copiar" });
    abrirCopiar(boton);
    expect(await screen.findByRole("menuitem", { name: "TrainingPeaks" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "intervals.icu" })).toBeTruthy();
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

    const compuesta = (await screen.findByText("2x(2x50Z7 + 2x25Z7)")).closest("div")!;
    abrirCopiar(within(compuesta).getByRole("button", { name: "Copiar" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "TrainingPeaks" }));

    await waitFor(() => expect(copiado).toHaveLength(1));
    // Los 300 m enteros, y desde el 2026-08-27 REPARTIDOS EN SUS DOS BLOQUES:
    // `2x(2x50 + 2x25)`. Antes se copiaba `4x50 + 4x25` de una tirada, que suma
    // lo mismo pero no es el entreno que marca esta fila (`2x(1x75 c/5’;4x25/5")
    // R’:3’ o 200Z1`, dos vueltas con recuperación entre medias). Lo que se
    // copia y lo que se ve salen de la misma división — ver `divideEnBloques`.
    expect(copiado[0]).toContain("2x");
    expect(copiado[0]).toContain("2x 50m");
    expect(copiado[0]).toContain("2x 25m");
  });

  it("la casilla compuesta se abre para escribir con su notación completa", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaZ7() });
    render(<CellMatrixPanel workoutId={55} />);

    fireEvent.click(await screen.findByText("2x(2x50Z7 + 2x25Z7)"));
    const campo = (await screen.findByLabelText(/entreno/i)) as HTMLTextAreaElement;
    expect(campo.value).toContain("2x(2x50Z7 + 2x25Z7)");
  });

  it("los diez entrenos suyos caben: ni una línea de «no caben»", async () => {
    const v = vistaZ7();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    expect(v.matriz.contencion.conCasilla).toBe(10);

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={55} />);

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    expect(screen.queryByText(/no tiene casilla para/)).toBeNull();
  });

  it("y el resumen de la semilla habla en tamaños, no en recuentos ni decimales", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaZ7() });
    render(<CellMatrixPanel workoutId={55} />);

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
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
      { id: 51, texto: "3x(5x50Z6 C/1’30) R=100Z1", source: "coach_imported", structure: null, indice: 1 },
      { id: 56, texto: '3x100Z6 C/2’15  + 12x25Z6 C/45"', source: "coach_imported", structure: null, indice: 2 },
      { id: 96, texto: "3x(2x100Z6 C/2’15)R=100Z1", source: "coach_imported", structure: null, indice: 3 },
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
        ritmoZona: null,
        matriz,
      } satisfies MatrizDeCeldaVista,
    });
    render(<CellMatrixPanel workoutId={51} />);

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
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

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    expect(screen.getAllByText("+ escribe el tuyo")).toHaveLength(v.matriz.huecos.length);
    expect(screen.queryByText("no cabe")).toBeNull();
  });

  it("el motivo se dice en el tono de la tabla, NUNCA en ámbar", async () => {
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());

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

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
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
/* EL EJE DICE EL DESCANSO (2026-08-20)                                        */
/* -------------------------------------------------------------------------- */

/**
 * Su celda REAL de carrera·Z4·desarrollo_activar·N1 (`workout_blocks` 23): la
 * escalera entera es `10x2'Z4` y lo único que cambia es la recuperación, de 2' a
 * 30" en pasos de 10".
 *
 * Es la celda que obligó a mover el eje. Con la fila como «tamaño de trozo» los
 * diez peldaños eran UNA casilla; desde que la fila es densidad son once filas
 * de la misma columna —y las once enseñan `10x2'Z4`—, así que si la pantalla no
 * pinta el descanso el entrenador ve once filas idénticas.
 */
const CELDA_CARRERA_SOLO_DESCANSO: PeldanoDeCelda[] = [
  { id: 1360, texto: "10x2’Z4 r=2’Z1", source: "coach_imported", structure: null, indice: 1 },
  { id: 1369, texto: '10x2’Z4 r=1’50"Z1', source: "coach_imported", structure: null, indice: 2 },
  { id: 1378, texto: '10x2’Z4 r=1’40"Z1', source: "coach_imported", structure: null, indice: 3 },
  { id: 1387, texto: '10x2’Z4 r=1’30"Z1', source: "coach_imported", structure: null, indice: 4 },
  { id: 1396, texto: '10x2’Z4 r=1’20"Z1', source: "coach_imported", structure: null, indice: 5 },
  { id: 1405, texto: '10x2’Z4 r=1’10"Z1', source: "coach_imported", structure: null, indice: 6 },
  { id: 1414, texto: "10x2’Z4 r=1’ Z1", source: "coach_imported", structure: null, indice: 7 },
  { id: 1423, texto: '10x2’Z4 r=50"Z1', source: "coach_imported", structure: null, indice: 8 },
  { id: 1432, texto: '10x2’Z4 r=40"Z1', source: "coach_imported", structure: null, indice: 9 },
  { id: 1443, texto: '10x2’Z4 r=30"Z1', source: "coach_imported", structure: null, indice: 10 },
];

function vistaSoloDescanso(): MatrizDeCeldaVista {
  return {
    coordenada: {
      blockId: 23,
      disciplina: "carrera",
      zona: "Z4",
      objetivo: "desarrollo_activar",
      objetivoNombre: "Activar",
      nivel: 1,
    },
    peldanos: CELDA_CARRERA_SOLO_DESCANSO.length,
    ritmoZona: null,
    matriz: construirMatrizCelda({
      disciplina: "carrera",
      zona: "Z4",
      nivel: 1,
      semilla: CELDA_CARRERA_SOLO_DESCANSO[0]!,
      peldanos: CELDA_CARRERA_SOLO_DESCANSO,
    }),
  };
}

/**
 * Su celda REAL de natación·Z7·mantenimiento·N10 (`workout_blocks` 214). Está
 * aquí por una razón que ninguna otra celda del fixture cubre: **mezcla filas
 * con descanso contable y filas sin nada contado**, y en las dos la cuenta está
 * INCOMPLETA porque la salida `c/` esconde un descanso que solo se despeja con
 * el ritmo de la zona.
 *
 * Sus `2x(5x50 c/1’)r’;200Z1` y `10x50 c/1’` tienen el mismo volumen y el mismo
 * trozo, y hasta la misma casilla propuesta (`5x50Z7 + 6x25Z7`). Lo único que
 * los separa son los 200 m de Z1 que uno lleva escritos y el otro no.
 */
const CELDA_NADO_Z7_MANT_N10: PeldanoDeCelda[] = [
  { id: 571, texto: "2x(5x50 c/1’)r’;200Z1", source: "coach_imported", structure: null, indice: 1 },
  { id: 580, texto: "10x50 c/1’", source: "coach_imported", structure: null, indice: 2 },
  { id: 589, texto: '2x(3x75 Z7 r’:1’30") R’:3’ o 200Z1', source: "coach_imported", structure: null, indice: 3 },
  { id: 598, texto: "2x(1x100 c/4’;3x50 c/1’)R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 4 },
  { id: 606, texto: "2x(1x100 c/4’;2x75 c/2’) R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 5 },
  { id: 614, texto: "2x(1x100 c/4’;1x75 c/2’;1x50 c/1’)R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 6 },
  { id: 622, texto: '2x(1x100 c/4’;6x25/5") R’:3’ o 200Z1', source: "coach_imported", structure: null, indice: 7 },
  { id: 630, texto: "2x100 c/4’;6x50 c/1’", source: "coach_imported", structure: null, indice: 8 },
  { id: 638, texto: "2x100 c/4’;4x75 c/2’", source: "coach_imported", structure: null, indice: 9 },
  { id: 646, texto: "4x100z7 c/4’", source: "coach_imported", structure: null, indice: 10 },
];

function vistaNadoMantenimiento(): MatrizDeCeldaVista {
  return {
    coordenada: {
      blockId: 214,
      disciplina: "natacion",
      zona: "Z7",
      objetivo: "mantenimiento",
      objetivoNombre: "Mantenimiento",
      nivel: 10,
    },
    peldanos: CELDA_NADO_Z7_MANT_N10.length,
    ritmoZona: null,
    matriz: construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z7",
      nivel: 10,
      semilla: CELDA_NADO_Z7_MANT_N10[0]!,
      peldanos: CELDA_NADO_Z7_MANT_N10,
    }),
  };
}

/**
 * LO QUE SE LEE EN CADA CASILLA, fila a fila: la serie y, pegado a ella, su
 * descanso. Es exactamente la primera línea de la casilla — la que él mira.
 */
function casillasDeLaTabla(): string[][] {
  const cuerpo = screen.getByRole("table").querySelector("tbody")!;
  return Array.from(cuerpo.querySelectorAll("tr")).map((tr) =>
    // Las celdas de CONTROL (`data-crecer`) no son casillas de la rejilla: son
    // los botones de crecerla, que viven en los extremos de la tabla. Se saltan
    // aquí para que los índices de columna sigan siendo los de la rejilla.
    Array.from(tr.querySelectorAll("td:not([data-crecer])")).map((td) => {
      const codes = Array.from(td.querySelectorAll("code"));
      if (codes.length === 0) return "·";
      // Una casilla PROPUESTA envuelve su `<code>` en un `<span>` que además
      // lleva el descanso al lado; una casilla SUYA cuelga un `<code>` por
      // entreno directamente del botón. Se lee lo que se ve en las dos.
      return codes
        .map((c) => {
          const padre = c.parentElement;
          const nodo = padre && padre.tagName === "SPAN" ? padre : c;
          return (nodo.textContent ?? "").trim();
        })
        .join("\n");
    }),
  );
}

/** Todas las casillas de una columna, de arriba abajo. */
function columna(j: number): string[] {
  return casillasDeLaTabla()
    .map((f) => f[j] ?? "·")
    .filter((t) => t !== "·");
}

describe("CellMatrixPanel — la casilla habla EN SU IDIOMA", () => {
  it("una casilla con UN entreno suyo enseña SU texto, no nuestra reconstrucción", async () => {
    // Medido el 2026-08-20 sobre la base: de sus ~3.000 peldaños con casilla, la
    // rejilla no pintaba NI UNO con su notación. Su texto solo asomaba en el
    // `title` de un enlace, al posar el ratón.
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    const suyo = v.matriz.peldanosUbicados.find((u) => u.id === 3575)!;
    expect(suyo.casilla).not.toBeNull();

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    const tabla = within(screen.getByRole("table"));
    // Su texto, entero y con sus descansos dentro.
    expect(tabla.getByText(suyo.texto)).toBeTruthy();
    expect(suyo.texto).toContain('r=15"');
    // Y la reconstrucción que la rejilla haría de esa casilla NO está: era
    // `7x200Z4`, sin recuperación ninguna.
    const { fila, col } = suyo.casilla!;
    const propuesta = v.matriz.esqueleto.rows[fila - 1]!.cells[col - 1]!;
    expect(notacionDeCasilla(propuesta, "Z4", "m")).toBe("7x200Z4");
    expect(screen.queryByText("7x200Z4")).toBeNull();
  });

  it("una casilla con VARIOS los enseña TODOS, uno por línea", async () => {
    // Quedan 245 casillas así en el catálogo. Antes se resolvían con un recuento
    // («5 entrenos tuyos») y los textos escondidos en el `title` de los enlaces.
    const v = vistaPuerto();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={1262} />);

    await waitFor(() => expect(screen.getByText("5 entrenos tuyos")).toBeTruthy());
    const apilada = screen.getByText("5 entrenos tuyos").closest("div")!;
    for (const texto of [
      "6x10\u2019 PZ4, subiendo puerto",
      "4x15\u2019 PZ4, subiendo puerto",
      "3x20\u2019 PZ4, subiendo puerto",
      "2x30\u2019 PZ4, subiendo puerto",
      "60\u2019 PZ4, subiendo puerto",
    ]) {
      expect(within(apilada).getByText(texto)).toBeTruthy();
    }
    // Y la frase deja de decir que la TABLA no los distingue —con sus textos
    // delante se distinguen— para decir lo único que sigue siendo cierto: que la
    // REJILLA les da la misma casilla.
    expect(
      within(apilada).getByText(
        "la rejilla los mide igual: mismo volumen, mismo trozo, mismo descanso entre repeticiones y los mismos bloques",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/esta tabla no los distingue/)).toBeNull();
  });

  it("una casilla PROPUESTA se ve que lo es: nuestra notación y sin «guardado»", async () => {
    const v = vistaPuerto();
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={1262} />);

    // `3x16'Z4` no lo ha escrito él: lo propone la rejilla, y se nota en las dos
    // cosas que separan lo escrito de lo sugerido — la notación es la del motor
    // y la casilla no dice «guardado».
    await waitFor(() => expect(screen.getByText("3x16'Z4")).toBeTruthy());
    const propuesta = screen.getByText("3x16'Z4").closest("div")!;
    expect(propuesta.textContent).not.toContain("guardado");
    expect(propuesta.textContent).not.toContain("entrenos tuyos");
    expect(propuesta.className).toContain("bg-background");
    // Y la casilla suya de al lado sí lo dice.
    const suya = within(screen.getByRole("table"))
      .getByText("6x8’ PZ4, subiendo puerto")
      .closest("div")!;
    expect(suya.textContent).toContain("entrenos tuyos");
    expect(suya.className).toContain("bg-muted/50");
  });

  it("el VOLUMEN que se enseña es el de SU entreno, no el de la propuesta", async () => {
    // Medido: 38 peldaños del catálogo miden distinto que la forma que la
    // rejilla propone en su casilla. Pintar su texto con el volumen de la
    // propuesta sería servir un dato que no es el del entreno que se enseña.
    const v = vistaPuerto();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    const suyo = v.matriz.peldanosUbicados.find((u) => u.id === 1280)!;
    const { fila, col } = suyo.casilla!;
    const propuesta = v.matriz.esqueleto.rows[fila - 1]!.cells[col - 1]!;
    // Su `3x17'` son 3.060 s y la forma propuesta ahí son 3.000: no es el mismo
    // número, y ésta es la casilla donde se ve.
    expect(suyo.volumen).not.toBe(propuesta.volume);

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={1262} />);

    await waitFor(() => expect(screen.getByText("3 entrenos tuyos")).toBeTruthy());
    const casilla = screen.getByText("3 entrenos tuyos").closest("div")!;
    expect(casilla.textContent).toContain("51'");
    expect(within(casilla).queryByText("50'")).toBeNull();
  });

  it("la marca «✎ repetición nueva» no acusa a un texto suyo", async () => {
    // La marca habla de la repetición que PROPONDRÍA la rejilla. En la casilla de
    // su `6x8' PZ4, subiendo puerto` esa forma sería un `1x48'`, que no está en su
    // vocabulario — pero el `1x48'` no está en pantalla y su texto no dice eso.
    const v = vistaPuerto();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    const suyo = v.matriz.peldanosUbicados.find((u) => u.id === 1262)!;
    const { fila, col } = suyo.casilla!;
    expect(
      v.matriz.casillasFueraDeVocabulario.some((c) => c.fila === fila && c.col === col),
    ).toBe(true);

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={1262} />);

    await waitFor(() => expect(screen.getByText("2 entrenos tuyos")).toBeTruthy());
    const casilla = screen.getByText("2 entrenos tuyos").closest("div")!;
    expect(casilla.textContent).not.toContain("repetición nueva");
    // Y en una PROPUESTA la marca sigue saliendo: la condición puede ser falsa.
    expect(screen.getByText("3x16'Z4").closest("div")!.textContent).toContain(
      "✎ repetición nueva",
    );
  });
});

describe("CellMatrixPanel — la casilla enseña el DESCANSO", () => {
  it("once filas que solo cambian el descanso se leen distintas, una por una", async () => {
    // EL CASO QUE MOVIÓ EL EJE. Las once filas de esta celda proponen `10x2'Z4`
    // en la misma columna y lo único que cambia es la recuperación. Sin el
    // descanso escrito, el entrenador ve diez casillas idénticas una debajo de
    // otra y no hay manera de saber por qué hay diez.
    const v = vistaSoloDescanso();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={1360} />);

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    const primera = columna(0);
    // Su escalera entera, TAL COMO LA ESCRIBIÓ ÉL: de 2' a 30". No es la
    // notación del motor con un descanso pegado detrás — es su texto, que ya
    // trae la recuperación dentro.
    const escalera = [
      "10x2\u2019Z4 r=2\u2019Z1",
      '10x2\u2019Z4 r=1\u201950"Z1',
      '10x2\u2019Z4 r=1\u201940"Z1',
      '10x2\u2019Z4 r=1\u201930"Z1',
      '10x2\u2019Z4 r=1\u201920"Z1',
      '10x2\u2019Z4 r=1\u201910"Z1',
      "10x2\u2019Z4 r=1\u2019 Z1",
      '10x2\u2019Z4 r=50"Z1',
      '10x2\u2019Z4 r=40"Z1',
      '10x2\u2019Z4 r=30"Z1',
    ];
    for (const casilla of escalera) expect(primera.filter((c) => c === casilla)).toHaveLength(1);
    // Y NINGUNA casilla de esa columna se repite. Ésta es la prueba de verdad:
    // reescritas por el motor, diez de las once decían exactamente `10x2'Z4`.
    expect(new Set(primera).size).toBe(primera.length);
    expect(primera.filter((c) => c.startsWith("10x2\u2019Z4")).length).toBeGreaterThan(1);
    // Y la reconstrucción del motor NO aparece donde hay entreno suyo.
    expect(screen.queryByText("10x2'Z4")).toBeNull();
  });

  it("dos casillas con la MISMA serie se distinguen por su recuperación", async () => {
    const v = vistaApilada();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={568} />);

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    // La misma serie, dos veces, en la misma columna de 1.675 m.
    expect(screen.getAllByText("3x(5x100Z6 + 1x50Z6)").length).toBeGreaterThan(1);
    const segunda = columna(1);
    // Y lo que las separa es la recuperación. El PAR cambió el 2026-08-27: era
    // `5x100Z6 + 23x50Z6` en dos filas, separadas por el descanso de la serie, y
    // ahora es un par de TRES BLOQUES separado por la recuperación que va entre
    // ellos —`R=225 m` contra `R=191 m`—. La regla es la misma y el eje nuevo la
    // hereda: dos casillas que se pintaran igual serían la misma casilla
    // ofrecida dos veces, y por eso la firma visible incluye las dos
    // recuperaciones. Ver `firmaVisibleDeCasilla`.
    expect(segunda).toContain("3x(5x100Z6 + 1x50Z6) R=225Z1");
    expect(segunda).toContain("3x(5x100Z6 + 1x50Z6) R=191Z1");
    expect(new Set(segunda).size).toBe(segunda.length);
  });

  it("sin ritmo la celda se calla, y lo que no se sabe se dice debajo de la tabla", async () => {
    // La regla de la casa: un dato parcial no se sirve como si fuera el dato.
    // La salida `c/` esconde descanso y sin ritmo no se despeja.
    //
    // ── QUÉ CAMBIÓ EL 2026-08-21 ───────────────────────────────────────
    // Antes esta celda escribía `r≥33 m`, y ese 33 no era un suelo de NADA que
    // él escriba por repetición: salía de los `200Z1` que van ENTRE bloques,
    // repartidos entre las once repeticiones. Sacada la `R=` de la coordenada de
    // la fila, aquí no queda descanso contable y la casilla se calla — que es lo
    // honesto. Ver `recuperacionEntreBloques`.
    const v = vistaNadoMantenimiento();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={571} />);

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    const primera = columna(0);
    // Sus `2x(5x50 c/1’)r’;200Z1` y `10x50 c/1’` caen en dos filas que la rejilla
    // resuelve con la MISMA serie, y ahí no hay descanso que enseñar: sus únicos
    // números escritos son la salida (que necesita el ritmo) y la recuperación
    // ENTRE bloques (que no es de esta coordenada).
    expect(primera.filter((c) => c.startsWith("5x50Z7 + 6x25Z7"))).toEqual([
      "5x50Z7 + 6x25Z7",
    ]);
    // Ninguna SALIDA en toda la tabla: el ciclo `c/` esconde el descanso y sin
    // el ritmo no se despeja. Un número cualquiera ahí haría pasar por dato lo
    // que no se sabe.
    for (const fila of casillasDeLaTabla()) for (const c of fila) expect(c).not.toMatch(/C\//);

    /* ── LO QUE CAMBÓ EL 2026-08-29 ────────────────────────────────────
       Esta celda NO está muda del todo, y decir que lo estaba era el agujero.
       Sus `2x(3x75 Z7 r’:1’30")` y `2x(1x100 c/4’;6x25/5")` llevan la
       recuperación escrita EN SEGUNDOS dentro de una serie en metros, que es
       un número suyo y exacto; lo único que no se podía hacer con él era
       sumarlo a los metros. Ahora se escribe en SU unidad y con `r=`, sin
       convertir nada. Ver `RasgosDeFila.descansoOtraUnidad`. */
    const conTiempo = casillasDeLaTabla()
      .flat()
      .filter((c) => /r=\d+('|’|")/.test(c));
    expect(conTiempo.length).toBeGreaterThan(0);
    // Y nunca al revés: ni un solo descanso devuelto a metros.
    for (const fila of casillasDeLaTabla()) for (const c of fila) expect(c).not.toMatch(/r[=≈≥]\d+ m/);

    // Y lo que sigue sin saberse se dice, una vez y debajo: la salida.
    expect(
      screen.getByText(/el descanso no se puede contar entero/),
    ).toBeTruthy();
    expect(screen.getByText(/no lo estima/)).toBeTruthy();
  });

  it("cuando el descanso SÍ se sabe, va con `r=` y no hay línea de disculpa", async () => {
    // La condición puede ser falsa: su celda de bici lleva la recuperación
    // escrita en la unidad del trabajo (`R':1'PZ1`), así que se cuenta entera.
    const v = vistaBici();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={1261} />);

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    // La casilla suya trae SU texto, que ya lleva la recuperación escrita; la
    // propuesta de al lado, la del motor con `r=`.
    expect(columna(0)).toContain("16x1' PZ4 en llano. R':1'PZ1");
    expect(columna(1)).toContain("18x1'Z4 r=1'Z1");
    expect(columna(0)).toContain("8x2'Z4 r=2'Z1");
    for (const fila of casillasDeLaTabla()) for (const c of fila) expect(c).not.toContain("r≥");
    expect(screen.queryByText(/el descanso no se puede contar entero/)).toBeNull();
  });

  it("EL DESCANSO SUBE CON EL TROZO: cada columna lleva el suyo, no el de al lado", async () => {
    // Lo que se conserva a lo largo de una fila es el descanso RELATIVO; el
    // absoluto crece con la dosis. Por eso el número vive en la casilla y no en
    // un rótulo de fila, que solo podía decir el de la primera columna.
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vista(0) });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    // La misma fila a dos dosis: al alargarse la repetición de 200 a 250 m, el
    // descanso sube con ella. Un rótulo de fila habría dicho una sola cifra.
    //
    /* ── Y VUELVE A VERSE, DESDE EL 2026-08-29 ─────────────────────────────
       Esta celda va SIN ritmo. Entre el 2026-08-21 y hoy no enseñaba ninguna
       recuperación, y el motivo escrito aquí era que su `3x200Z4 r=15" R=100Z1
       4x200Z4 r=15"` tiene el descanso de la serie en TIEMPO «que sin ritmo no
       se pasa a metros». Eso era cierto y la conclusión no: para ESCRIBIR su
       `r=15"` no hace falta pasarlo a metros — se escribe en segundos, que es
       como lo escribió él. Lo que sigue sin poder calcularse es la densidad,
       y eso lo sigue diciendo `descansoCompleto`. Ver `descansoOtraUnidad`.

       El descanso SUBE con el trozo también aquí, que era el punto del test:
       15" sobre 200 m y 20" sobre 250. */
    const fila = casillasDeLaTabla()[2]!;
    expect(fila[1]).toBe('8x200Z4 r=15"Z1');
    expect(fila[2]).toBe('7x250Z4 r=20"Z1');
  });

  it("CON el ritmo, ese mismo `r=15\"` vuelve en TIEMPO y no en metros", async () => {
    // El otro lado de la misma regla: la unidad la elige ÉL al escribir. Con el
    // ritmo de la zona, su `r=15"` sí se puede contar —y se devuelve en segundos,
    // no convertido a metros, que era el defecto gemelo del de la salida.
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaZ4ConRitmo() });
    render(<CellMatrixPanel workoutId={3575} />);

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    // Solo las PROPUESTAS: las casillas suyas pintan su texto crudo, que ya trae
    // su `r=15"` dentro y no lo escribe la rejilla.
    const propuestas = casillasDeLaTabla()
      .flat()
      .filter((c) => /^\d+x/.test(c) && !c.includes("R=") && !c.includes('r=15"'));
    const conDescanso = propuestas.filter((c) => /r[=≈≥]/.test(c));
    expect(conDescanso.length).toBeGreaterThan(0);
    // En segundos y con la marca de deducido: la cuenta se cerró con el ritmo.
    for (const c of conDescanso) expect(c).toMatch(/r≈\d+("|'|’)/);
    // Y ni una propuesta devuelve ese descanso convertido a metros.
    for (const c of propuestas) expect(c).not.toMatch(/r[=≈≥]\d+ m/);
  });

  it("donde él no escribe nada la casilla calla, y donde sí lo escribe —en la otra unidad— lo dice", async () => {
    /* Su Z7·N3 no deja contar ni un descanso EN METROS: `descansoRelativo` vale
       0 en todas sus filas y sigue valiendo 0. Pero él sí escribe recuperación
       ahí —`2x(3x75 Z7 r’:1’45")`, `2x(1x75 c/4’; 2x25/5")`— y la escribe en
       SEGUNDOS. Hasta el 2026-08-29 la rejilla callaba en las dos situaciones
       por igual, que es lo que hacía imposible distinguirlas. */
    const v = vistaZ7N3();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    expect(v.matriz.esqueleto.rows.every((r) => r.rasgos.descansoRelativo === 0)).toBe(true);

    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={105} />);

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    const todas = casillasDeLaTabla().flat();
    // Donde él escribió la recuperación en tiempo, la casilla la escribe: en
    // segundos, con `r=` —el número es suyo— y con su zona de recuperación.
    const conDescanso = todas.filter((c) => /r=\d+('|’|")/.test(c));
    expect(conDescanso.length).toBeGreaterThan(0);
    for (const c of conDescanso) expect(c).toContain("Z1");
    // Y donde no hay nada escrito, sigue callando: ni un `r≥` inventado, ni un
    // descanso devuelto a metros que él no puso.
    expect(todas.some((c) => /^\d+x\d+Z7$/.test(c))).toBe(true);
    for (const c of todas) expect(c).not.toMatch(/r[=≈≥]\d+ m/);
    // La línea de debajo sigue explicando lo que NO se puede contar —la salida
    // `c/`— y no nombra un `r≥` que ninguna casilla escribe.
    const linea = screen.getByText(/el descanso no se puede contar entero/);
    expect(linea.textContent).not.toContain("r≥");
    expect(linea.textContent).toContain("no lo estima");
  });

  it("el descanso va FUERA del `<code>`: lo que se prellena en el editor no cambia", async () => {
    // Ese `<code>` es exactamente lo que escribe `notacionDeCasilla` y lo que se
    // prellena al abrir la casilla. Si el descanso entrara dentro, la pantalla y
    // el editor tendrían dos redacciones de la misma notación.
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaSoloDescanso() });
    render(<CellMatrixPanel workoutId={1360} />);

    await waitFor(() => expect(screen.getAllByText("11x2'Z4").length).toBeGreaterThan(0));
    for (const code of screen.getAllByText("11x2'Z4")) {
      expect(code.tagName).toBe("CODE");
      expect(code.textContent).toBe("11x2'Z4");
    }
    fireEvent.click(screen.getAllByText("11x2'Z4")[0]!);
    const campo = (await screen.findByLabelText("Entreno de esta celda")) as HTMLTextAreaElement;
    expect(campo.value).toBe("11x2'Z4");
  });
});

/* -------------------------------------------------------------------------- */
/* VARIOS ENTRENOS EN UNA CASILLA: SE DICE (2026-08-18)                       */
/* -------------------------------------------------------------------------- */

/**
 * Su celda REAL de natación·Z6·desarrollo_activar·N10 (`workout_blocks` 114):
 * **cinco entrenos suyos, distintos y escritos uno a uno, en la misma casilla**.
 *
 * ── Por qué ESTA celda y no la de antes (2026-08-20) ────────────────────────
 * Este bloque usaba carrera·Z4·activar·N1, los diez `10x2'Z4` con la
 * recuperación bajando de 2' a 30". Ese apilamiento YA NO EXISTE: es
 * precisamente el que el eje de descanso deshizo el 2026-08-19, y hoy son once
 * filas. Sostener el bloque sobre él era probar algo que la pantalla ya no hace.
 *
 * Pero el comportamiento SIGUE IMPORTANDO. Barrido del catálogo entero contra la
 * base el 2026-08-20 (`scripts/eval/_colisiones-casilla.ts` (archivo 2026-10-11-scripts-versionados), 472 celdas):
 * **245 casillas de 2.983 (8,2%) siguen llevando más de un entreno suyo y 526
 * entrenos siguen apilados** — venían de 558 y 1.435. Ésta es la peor de
 * natación: cinco compuestas suyas que la rejilla mide igual.
 *
 *   #2  3x(2x100Z6 C/1’45 + 4x50z6 C/1’ + 4x25Z6 C/30")R=200Z1
 *   #4  2x(3x100Z6 C/1’45 + 4x50Z6 C/1’ + 10x25Z6 C/30")300Z1
 *   #5  3x(2x(1x100Z6 C/1’45 + 3x50Z6 C/1’))200Z1
 *   #6  3x(3x100Z6 C/1’45 + 8x25Z6 C/30")R=200Z1
 *   #7  3x(2x100Z6 C/1’45 + 6x50 Z6 C/1’)R=200Z1
 *
 * Son cinco entrenos DISTINTOS: lo que cambia es el orden de los tramos y la
 * recuperación de dentro, y ni el volumen, ni el trozo efectivo, ni el descanso
 * que se puede contar los separan.
 */
const CELDA_NADO_APILADA: PeldanoDeCelda[] = [
  { id: 568, texto: "3x(10x50Z6 C/1’) R=200Z1", source: "coach_imported", structure: null, indice: 1 },
  {
    id: 577,
    texto: '3x(2x100Z6 C/1’45 + 4x50z6 C/1’ + 4x25Z6 C/30")R=200Z1',
    source: "coach_imported",
    structure: null,
    indice: 2,
  },
  {
    id: 586,
    texto: '5x100Z6 C/1’45 r=200Z1 + 10x50Z6 C/1’ r=200Z1 + 20x25Z6 C/30"',
    source: "coach_imported",
    structure: null,
    indice: 3,
  },
  {
    id: 595,
    texto: '2x(3x100Z6 C/1’45 + 4x50Z6 C/1’ + 10x25Z6 C/30")300Z1',
    source: "coach_imported",
    structure: null,
    indice: 4,
  },
  { id: 603, texto: "3x(2x(1x100Z6 C/1’45 + 3x50Z6 C/1’))200Z1", source: "coach_imported", structure: null, indice: 5 },
  { id: 611, texto: '3x(3x100Z6 C/1’45 + 8x25Z6 C/30")R=200Z1', source: "coach_imported", structure: null, indice: 6 },
  { id: 619, texto: "3x(2x100Z6 C/1’45 + 6x50 Z6 C/1’)R=200Z1", source: "coach_imported", structure: null, indice: 7 },
  { id: 627, texto: '3x(4x100Z6 C/1’45" + 4x25 C/30") R=200Z1', source: "coach_imported", structure: null, indice: 8 },
  { id: 635, texto: '2x(5x100z6 C/1’45" r=100Z1 + 5x50Z6 C/1’)R=200Z1', source: "coach_imported", structure: null, indice: 9 },
  { id: 643, texto: "3x(5x100Z6 C/1’45)R=200Z1", source: "coach_imported", structure: null, indice: 10 },
];

function vistaApilada(): MatrizDeCeldaVista {
  return {
    coordenada: {
      blockId: 114,
      disciplina: "natacion",
      zona: "Z6",
      objetivo: "desarrollo_activar",
      objetivoNombre: "Activar",
      nivel: 10,
    },
    peldanos: CELDA_NADO_APILADA.length,
    ritmoZona: null,
    matriz: construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z6",
      nivel: 10,
      semilla: CELDA_NADO_APILADA[0]!,
      peldanos: CELDA_NADO_APILADA,
    }),
  };
}

describe("CellMatrixPanel — cuando la rejilla apila entrenos suyos, lo dice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    medirImpactoDeEscribirCelda.mockResolvedValue({
      ok: true,
      data: { puedesEscribir: true, sabeBajarDeNivel: true, enElCalendario: 0 },
    });
    getAdaptPreview.mockResolvedValue({ ok: false, error: "sin niveles" });
  });

  it("CUATRO caen en UNA casilla, y ni uno se pierde por el camino", () => {
    const v = vistaApilada();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    // Los diez están declarados: nueve con casilla y el que no cabe con su
    // motivo. Ni uno desaparece de la lista.
    expect(v.matriz.peldanosUbicados).toHaveLength(10);
    const conCasilla = v.matriz.peldanosUbicados.filter((u) => u.casilla !== null);
    expect(conCasilla).toHaveLength(9);
    const cuantosPorCasilla = new Map<string, number>();
    for (const u of conCasilla) {
      const clave = `${u.casilla!.fila}:${u.casilla!.col}`;
      cuantosPorCasilla.set(clave, (cuantosPorCasilla.get(clave) ?? 0) + 1);
    }
    // La contradicción sigue, medida y no supuesta, pero es más pequeña: eran
    // CINCO peldaños suyos en una sola casilla y son CUATRO. El que se fue a la
    // suya es su `2x(3x100Z6 … + 4x50Z6 … + 10x25Z6 …)300Z1`, que son DOS
    // vueltas mientras que los otros cuatro son tres — el cuarto eje lo sacó del
    // montón. Los cuatro que quedan sí coinciden en los cuatro ejes.
    expect(Math.max(...cuantosPorCasilla.values())).toBe(4);
  });

  it("la pantalla no lo vende como un mérito: dice que no los distingue", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaApilada() });
    render(<CellMatrixPanel workoutId={568} />);

    await waitFor(() => expect(screen.getByText("4 entrenos tuyos")).toBeTruthy());
    expect(
      screen.getByText(
        "la rejilla los mide igual: mismo volumen, mismo trozo, mismo descanso entre repeticiones y los mismos bloques",
      ),
    ).toBeTruthy();
    // «4 guardados» ya no existe: era la lectura que él corrigió.
    expect(screen.queryByText("4 guardados")).toBeNull();
  });

  it("y los cuatro siguen enlazados: no se esconde ninguno detrás del recuento", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaApilada() });
    render(<CellMatrixPanel workoutId={568} />);

    await waitFor(() => expect(screen.getByText("4 entrenos tuyos")).toBeTruthy());
    // Los cuatro de la casilla apilada, uno a uno y DENTRO de esa casilla.
    const apilados = screen.getByText("4 entrenos tuyos").closest("div")!;
    for (const i of [2, 5, 6, 7]) {
      expect(within(apilados).getByText(`peldaño ${i}`)).toBeTruthy();
    }
    // Y los otros que sí tienen casilla propia siguen en la tabla — el #4 entre
    // ellos, que hasta el 2026-08-27 estaba en el montón.
    for (const i of [3, 4, 8, 9, 10]) expect(screen.getByText(`peldaño ${i}`)).toBeTruthy();
  });

  it("el motor ya lo cuenta en sus avisos, y sigue contándolo", () => {
    const v = vistaApilada();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    expect(v.matriz.avisos.some((a) => a.includes("caen en la MISMA casilla"))).toBe(true);
    // Y cada peldaño sabe con quién comparte, que es lo que permite enlazarlos
    // todos desde la casilla en vez de esconderlos detrás del recuento.
    // Eran CUATRO los que le disputaban la casilla al 577 y son TRES: el 595 se
    // fue a su propia fila de dos bloques el 2026-08-27.
    const uno = v.matriz.peldanosUbicados.find((u) => u.id === 577)!;
    expect(uno.disputaCon.length).toBe(3);
    expect(uno.disputaCon).not.toContain(595);
  });
});


/* ========================================================================== */
/* CRECER LA REJILLA — dónde está el botón, y cuándo NO está                  */
/* ========================================================================== */

describe("CellMatrixPanel — los botones de crecer la rejilla", () => {
  beforeEach(() => {
    planDeCrecimiento.mockReset();
    proponerCrecimiento.mockReset();
    escribirCrecimiento.mockReset();
    // Cargando para siempre: al test le basta con que se haya LLAMADO y con qué.
    planDeCrecimiento.mockImplementation(() => new Promise(() => {}));
  });

  it("el botón de otra columna va en la CABECERA y enseña la dosis, no un «+» mudo", async () => {
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);
    await screen.findByRole("table");

    const cabecera = screen.getByRole("table").querySelector("thead")!;
    const botones = Array.from(cabecera.querySelectorAll("button"));
    expect(botones.length).toBeGreaterThan(0);
    // La dosis que enseña es la MISMA que calcula el motor del eje, no un
    // rótulo aproximado.
    const arriba = dosisDeColumnaNueva(v.matriz, "arriba");
    if (!arriba.cabe) throw new Error("esta celda debería poder crecer hacia arriba");
    expect(botones.map((b) => b.textContent).join(" ")).toContain(String(arriba.volume));
  });

  it("pinchar la columna abre el cartel y PIDE EL PLAN — que no escribe nada", async () => {
    const v = vista(0);
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);
    await screen.findByRole("table");

    const boton = screen.getByRole("table").querySelector("thead button")!;
    fireEvent.click(boton);

    await waitFor(() => expect(planDeCrecimiento).toHaveBeenCalled());
    expect(planDeCrecimiento.mock.calls[0]![0]).toMatchObject({
      workout_id: 3575,
      modo: "columna",
    });
    // Y NI EL GENERADOR NI LA ESCRITURA se han tocado por abrir.
    expect(proponerCrecimiento).not.toHaveBeenCalled();
    expect(escribirCrecimiento).not.toHaveBeenCalled();
  });

  it("cada fila que puede crecer lleva su «progresar» AL FINAL DE SU FILA, con cuántas casillas", async () => {
    // Su celda REAL de natación·Z4·desarrollo_progresion·N3 (`workout_blocks`
    // 606): una sola columna, seis filas, y la fila 2 ocupada por su propio
    // entreno. Es decir: hay filas que PUEDEN crecer y una que NO — sin las dos
    // ramas en la misma pantalla, la comprobación no puede fallar.
    const v = vistaProgresion();
    if (!v.matriz.medible) throw new Error("debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3562} />);
    await screen.findByRole("table");

    const filas = Array.from(screen.getByRole("table").querySelectorAll("tbody tr"));
    const conBoton: number[] = [];
    const puedenCrecer: number[] = [];
    filas.forEach((tr, i) => {
      const boton = tr.querySelector('td[data-crecer="fila"] button');
      if (boton) conBoton.push(i + 1);
      const cuantas = casillasDeFila(v.matriz as MatrizCeldaOk, "Z4", i + 1).casillas.length;
      if (cuantas > 0) {
        puedenCrecer.push(i + 1);
        expect(boton?.textContent).toContain(String(cuantas));
      }
    });
    // Ni una fila sin botón que pudiera crecer, ni un botón donde no hay nada
    // que escribir. Y las DOS ramas ocurren en esta celda.
    expect(conBoton).toEqual(puedenCrecer);
    expect(conBoton.length).toBeGreaterThan(0);
    expect(conBoton.length).toBeLessThan(filas.length);
  });

  it("pinchar «progresar» manda LA FILA que se ha pinchado, no otra", async () => {
    const v = vista(0);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);
    await screen.findByRole("table");

    const filas = Array.from(screen.getByRole("table").querySelectorAll("tbody tr"));
    // La ÚLTIMA que tiene botón, no la primera: con la primera, un componente
    // que mandara siempre «fila 1» pasaría la prueba.
    const indice = filas.reduce(
      (ultima, tr, i) => (tr.querySelector('td[data-crecer="fila"] button') ? i : ultima),
      -1,
    );
    expect(indice).toBeGreaterThan(0);
    fireEvent.click(filas[indice]!.querySelector('td[data-crecer="fila"] button')!);

    await waitFor(() => expect(planDeCrecimiento).toHaveBeenCalled());
    expect(planDeCrecimiento.mock.calls[0]![0]).toMatchObject({
      modo: "fila",
      fila: indice + 1,
    });
  });

  it("UNA CELDA LLENA no pinta ni un botón, y dice por qué con la procedencia delante", async () => {
    // Medido el 2026-08-21: 305 de los 475 bloques del catálogo (64,2%) ya
    // tienen sus diez peldaños — entre ellos sus dos celdas de referencia. Ahí
    // la rejilla NO puede crecer, y callarlo dejaría la pantalla como rota.
    const v = { ...vista(0), peldanos: 10 };
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={3575} />);
    await screen.findByRole("table");

    expect(screen.getByRole("table").querySelectorAll("[data-crecer]")).toHaveLength(0);
    expect(screen.getByText(/ya tiene sus 10 peldaños/)).toBeTruthy();
    expect(screen.getByText(/workouts_variation_index_check/)).toBeTruthy();
    expect(planDeCrecimiento).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* EL DESCANSO DEDUCIDO DEL RITMO DEL NIVEL: `r≈`, y de dónde sale             */
/* -------------------------------------------------------------------------- */

/** Su celda de natación·Z8·N5 (bloque 261): tres peldaños, solo salidas `c/`. */
const CELDA_Z8_N5_PANEL: PeldanoDeCelda[] = [
  { id: 900, texto: "6x25 c/1’", source: "coach_imported", structure: null, indice: 1 },
  { id: 901, texto: "3x50 c/2 Z8", source: "coach_imported", structure: null, indice: 2 },
  { id: 902, texto: "3x75 c/3 Z8", source: "coach_imported", structure: null, indice: 3 },
];

/** Ritmo medio de Z8 para N5, derivado en vivo contra la base. */
const RITMO_Z8_N5_PANEL = 64.87268518518519;

function vistaZ8N5(conRitmo: boolean): MatrizDeCeldaVista {
  return {
    coordenada: {
      blockId: 261,
      disciplina: "natacion",
      zona: "Z8",
      objetivo: "mantenimiento",
      objetivoNombre: "Mantenimiento",
      nivel: 5,
    },
    peldanos: CELDA_Z8_N5_PANEL.length,
    ritmoZona: conRitmo
      ? { valor: RITMO_Z8_N5_PANEL, procedencia: "umbral del nivel por la banda de la zona" }
      : null,
    matriz: construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z8",
      nivel: 5,
      semilla: CELDA_Z8_N5_PANEL[0]!,
      peldanos: CELDA_Z8_N5_PANEL,
      ritmoZona: conRitmo
        ? { valor: RITMO_Z8_N5_PANEL, procedencia: "umbral del nivel por la banda de la zona" }
        : null,
    }),
  };
}

describe("descansoDeCasilla — tres marcas, tres cosas distintas", () => {
  const cell = { descanso: 67 };

  it("`r=` es lo que escribió él: cuenta entera y leída de su notación", () => {
    // Con la zona de recuperación pegada y sin ` m`, que es como él lo escribe
    // (`r=100Z1`). Ver `ZONA_DE_RECUPERACION` en `lib/workouts/cell-matrix.ts`.
    expect(descansoDeCasilla(cell, true, "m", false)).toBe("r=67Z1");
    // Y en una celda que YA es Z1 se calla la zona y vuelve el ` m`: ahí no
    // distingue nada.
    expect(descansoDeCasilla(cell, true, "m", false, "Z1")).toBe("r=67 m");
  });

  it("`r≈` es cuenta entera pero DEDUCIDA del ritmo del nivel", () => {
    expect(descansoDeCasilla(cell, true, "m", true)).toBe("r≈67Z1");
  });

  it("`r≥` sigue siendo un SUELO cuando falta parte de la cuenta", () => {
    // Y el suelo GANA a lo deducido: si falta cuenta, lo que se ve es un mínimo
    // por mucho que el ritmo haya despejado una parte.
    expect(descansoDeCasilla(cell, false, "m", false)).toBe("r≥67Z1");
    expect(descansoDeCasilla(cell, false, "m", true)).toBe("r≥67Z1");
  });

  it("sin nada contado no se escribe un cero: se calla", () => {
    expect(descansoDeCasilla({ descanso: 0 }, true, "m", true)).toBeNull();
    expect(descansoDeCasilla({}, true, "m", true)).toBeNull();
  });
});

describe("CellMatrixPanel — natacion·Z8·N5, la casilla propuesta enseña su descanso", () => {
  it("SIN ritmo las casillas propuestas salen MUDAS: el defecto que él vio", async () => {
    const v = vistaZ8N5(false);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={900} />);

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    // Ni una marca de descanso en toda la rejilla.
    for (const fila of casillasDeLaTabla()) for (const c of fila) expect(c).not.toMatch(/r[=≈≥]/);
    expect(screen.getByText(/el descanso no se puede contar entero/)).toBeTruthy();
  });

  it("CON ritmo cada casilla propuesta escribe su SALIDA, y con la marca que le toca", async () => {
    const v = vistaZ8N5(true);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={900} />);

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    // ── LA PRUEBA DE QUE LA NOTACIÓN ES LA SUYA (2026-08-21) ────────────────
    // Sus tres peldños de esta celda son `6x25 c/1’`, `3x50 c/2 Z8` y
    // `3x75 c/3 Z8`. La rejilla escribía `r≈67 m`, `r≈90 m` y `r≈97 m` —el
    // número bueno en una notación que él reserva para la `R=` entre bloques—.
    // Ahora reconstruye SU salida, ciclo a ciclo.
    //
    // Y desde el 2026-08-22 SIN el `≈`, porque el número ya no se deduce del
    // ritmo del nivel: se lee de SU tabla pieza → salida de esta celda, que sale
    // de esos mismos tres peldaños. El `≈` queda para lo que SÍ se deduce.
    expect(columna(0)).toContain("1x50Z8 + 4x25Z8 C/2' + C/1'");
    expect(columna(1)).toContain("7x25Z8 C/1'");
    expect(columna(2)).toContain("2x50Z8 + 5x25Z8 C/2' + C/1'");
    // Y los ciclos que reconstruye son los que ÉL escribe en esta celda: `c/1’`
    // para los 25, `c/2` para los 50 y `c/3` para los 75. No es una casualidad
    // de redondeo: el descanso relativo de la fila sale de esos mismos peldños.
    expect(columna(0)).toContain("2x75Z8 C/3'");
    // Sus tres textos siguen pintados tal cual donde él tiene entreno: la
    // reconstrucción no los tapa, los acompaña.
    expect(columna(0)).toContain("6x25 c/1’");

    // TODA casilla propuesta trae descanso: no queda ni una muda. Y va en su
    // notación de ciclo, con `≈` o sin él según de dónde salga el número.
    const propuestas = casillasDeLaTabla()
      .flat()
      .filter((c) => c !== "·" && /^\d+x/.test(c) && !c.includes("c/"));
    expect(propuestas.length).toBeGreaterThan(0);
    for (const c of propuestas) expect(c).toMatch(/C\//);

    // LA MARCA DICE LA VERDAD, y es lo que separa el dato de la deducción: sus
    // tres piezas de esta celda (25, 50 y 75) se escriben con SU salida y sin
    // `≈`; cualquier otra pieza que la rejilla proponga se deduce del ritmo del
    // nivel y lo dice. Ver `salidasSuyasDeLaCelda` en `lib/library/matriz-celda.ts`.
    const suyas = [25, 50, 75];
    for (const c of propuestas) {
      const piezas = [...c.matchAll(/\d+x(\d+)Z/g)].map((x) => Number(x[1]));
      const todasSuyas = piezas.length > 0 && piezas.every((p) => suyas.includes(p));
      if (todasSuyas) expect(c).not.toMatch(/C\/≈/);
    }

    // Ni un metro de descanso, ni una marca de recuperación donde va un ciclo:
    // en el agua la salida va en TIEMPO, y `r=` / `r≥` / `r≈ … m` son otras tres
    // cosas que él reserva para otros sitios.
    for (const fila of casillasDeLaTabla()) {
      for (const c of fila) {
        expect(c).not.toMatch(/r=/);
        expect(c).not.toMatch(/r≥/);
        expect(c).not.toMatch(/r≈\d+ m/);
      }
    }
  });

  it("y debajo dice DE QUIÉN es ese ritmo: del nivel, no del atleta", async () => {
    const v = vistaZ8N5(true);
    if (!v.matriz.medible) throw new Error("debería ser medible");
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: v });
    render(<CellMatrixPanel workoutId={900} />);

    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    const linea = screen.getByText(/no lo escribiste tú/);
    // Nombra la marca que de verdad se ve: en el agua es la salida, `C/≈`.
    expect(linea.textContent).toContain("C/≈");
    expect(linea.textContent).toContain("ritmo del NIVEL, no el de tu atleta");
    expect(linea.textContent).toContain("Z8");
    expect(linea.textContent).toContain("N5");
    // Y ya no se disculpa por lo que sí ha podido contar.
    expect(screen.queryByText(/el descanso no se puede contar entero/)).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* LA PANTALLA NO LE FIRMA LO QUE NO ESCRIBIÓ                                  */
/* -------------------------------------------------------------------------- */

/**
 * El fallo del 2026-08-29: la rejilla acreditaba al entrenador material de
 * máquina. «Parámetros, medidos de TUS entrenos en esta celda» se pintaba
 * siempre, y era falso en 150 de las 475 rejillas del catálogo — en 122 no hay
 * ni un peldaño suyo. Natación·Z1 entera es `machine_generated`.
 *
 * Aquí se pinta la MISMA celda dos veces, con los mismos textos y los mismos
 * números, cambiando solo el `source`: lo que se compara es la voz.
 */
describe("procedencia en pantalla", () => {
  /** La celda Z4 de siempre, con la procedencia que se le pase. */
  function vistaCon(source: string): MatrizDeCeldaVista {
    const peldanos: PeldanoDeCelda[] = CELDA_Z4.map((p) => ({ ...p, source }));
    return {
      coordenada: {
        blockId: 1,
        disciplina: "natacion",
        zona: "Z4",
        objetivo: "desarrollo_habilidad",
        objetivoNombre: "Habilidad",
        nivel: 5,
      },
      peldanos: peldanos.length,
      ritmoZona: null,
      matriz: construirMatrizCelda({
        disciplina: "natacion",
        zona: "Z4",
        nivel: 5,
        semilla: peldanos[0]!,
        peldanos,
      }),
    };
  }

  it("con lo suyo, la pantalla le habla de tú — y eso NO se pierde", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaCon("coach_imported") });
    render(<CellMatrixPanel workoutId={3575} />);
    await waitFor(() =>
      expect(screen.getByText("Parámetros, medidos de tus entrenos en esta celda")).toBeTruthy(),
    );
    expect(screen.getByText(/Partiendo de tu entreno/)).toBeTruthy();
    expect(screen.getAllByText("guardado").length).toBeGreaterThan(0);
    expect(screen.queryByText(/propuesto por la IA/)).toBeNull();
  });

  it("con material de máquina, NI la cabecera NI las casillas se lo atribuyen", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaCon("machine_generated") });
    render(<CellMatrixPanel workoutId={3575} />);

    // 1. La cabecera de los parámetros deja de decir «tus entrenos».
    await waitFor(() =>
      expect(
        screen.getByText(
          "Parámetros, medidos de los 3 entrenos de esta celda — los propuso la IA, no los escribiste tú",
        ),
      ).toBeTruthy(),
    );
    expect(screen.queryByText("Parámetros, medidos de tus entrenos en esta celda")).toBeNull();

    // 2. La línea de arriba deja de decir «partiendo de TU entreno».
    expect(screen.getByText(/Partiendo de un entreno propuesto por la IA/)).toBeTruthy();
    expect(screen.queryByText(/Partiendo de tu entreno/)).toBeNull();

    // 3. Y las casillas ocupadas dejan de firmarle nada: «guardado» sigue siendo
    //    verdad —la casilla está ocupada—, pero con quién la escribió al lado.
    expect(screen.getAllByText("guardado · propuesto por la IA").length).toBeGreaterThan(0);
    expect(screen.queryByText("guardado")).toBeNull();
    expect(screen.queryByText(/\d+ entrenos tuyos/)).toBeNull();
  });

  it("y en la tabla no queda ni un «tuyo» suelto cuando nada es suyo", async () => {
    proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaCon("machine_generated") });
    render(<CellMatrixPanel workoutId={3575} />);
    const tabla = await screen.findByRole("table");
    // El barrido completo del texto de la rejilla: lo que se prohíbe es que la
    // pantalla use el posesivo sobre material que él no ha escrito. «escribe el
    // tuyo» se queda fuera a propósito: es la INVITACIÓN a que escriba, no una
    // atribución — el hueco es suyo aunque la propuesta no lo sea.
    const texto = (tabla.textContent ?? "").replaceAll("escribe el tuyo", "");
    expect(texto).not.toMatch(/entrenos tuyos/);
    expect(texto).not.toMatch(/\btuyos\b/);
  });
});
