// @vitest-environment jsdom

/**
 * QUE EL EMPATE SE VEA. Y que se vea DONDE ÉL MIRA, no en una lista plegada.
 *
 * ── Qué se está probando ────────────────────────────────────────────────────
 * Su tabla pieza → salida sale de contar sus peldaños, y casi siempre hay una
 * mayoría clara (cuota media del 97,1% sobre los 167 grupos celda×pieza del
 * catálogo). Pero cuando dos salidas suyas van a la MISMA cuenta ya no hay nada
 * que contar, y quedarse con una es **una elección de la app** — hecha con una
 * regla que escribió un agente y que él no ha aprobado (`DESEMPATE_DE_SALIDA`).
 *
 * El defecto que esto cierra es de los caros de ver: la casilla pintaba `C/1’`
 * con exactamente la misma cara tanto si él lo escribe nueve de nueve veces
 * como si empata a dos con `C/1’15` y hemos partido nosotros. Un dato de la app
 * vestido de dato suyo.
 *
 * ── LA CELDA NO ESTÁ INVENTADA ──────────────────────────────────────────────
 * Son los diez peldaños de natación · Z6 · desarrollo_habilidad · N6 (bloque
 * 120), COPIADOS LITERALMENTE de la base, con sus apóstrofos tipográficos y sus
 * espacios raros (`4x50 Z6C/1’`, sin espacio antes de la C: así está escrito).
 * Es la ÚNICA celda del catálogo con un empate real — lo dice el barrido
 * `scripts/eval/_salida-empates.ts` (archivo 2026-10-11-scripts-versionados), sobre los 167 grupos: 24 no unánimes
 * (14,4%) y **un solo empate a votos**, el de la pieza de 50.
 *
 * Vive en su propio fichero y no dentro de `cell-matrix-panel.test.tsx` para no
 * pelearse con el resto: aquí solo hay una celda y una pregunta.
 */

import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

import { construirMatrizCelda, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import type { MatrizDeCeldaVista } from "@/app/(app)/library/cell-matrix-actions";

const proponerMatrizCelda = vi.fn();
vi.mock("@/app/(app)/library/cell-matrix-actions", () => ({
  proponerMatrizCelda: (...args: unknown[]) => proponerMatrizCelda(...args),
}));
vi.mock("@/app/(app)/library/catalog-cell-actions", () => ({
  upsertCatalogCell: vi.fn(),
}));
vi.mock("@/app/(app)/library/adapt-levels-actions", () => ({
  getAdaptPreview: vi.fn(),
  adaptToAllLevels: vi.fn(),
}));
vi.mock("@/app/(app)/library/cell-matrix-write-actions", () => ({
  planDeCrecimiento: vi.fn(),
  proponerCrecimiento: vi.fn(),
  escribirCrecimiento: vi.fn(),
}));
vi.mock("@/app/(app)/library/cell-edit-impact-actions", () => ({
  medirImpactoDeEscribirCelda: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { CellMatrixPanel } from "./cell-matrix-panel";

/* -------------------------------------------------------------------------- */

/** Sus diez peldaños del bloque 120, tal cual están en la base. */
const CELDA_EMPATE: PeldanoDeCelda[] = [
  { id: 1, texto: '3x(150Z6 r=100Z1 + 6x25 Z6 C/30" )R=200Z1', source: "coach_imported", structure: null, indice: 1 },
  { id: 2, texto: "3x(150Z6 r=100Z1 + 3x50 Z6 C/1’15)R=200Z1", source: "coach_imported", structure: null, indice: 2 },
  { id: 3, texto: "2x (3x150 Z6 r=100Z1)R=200Z1", source: "coach_imported", structure: null, indice: 3 },
  { id: 4, texto: "2x(2x200Z6 r=100Z1 + 2x50 C/1’15)200Z1", source: "coach_imported", structure: null, indice: 4 },
  { id: 5, texto: "6x50 Z6 c/1’15 + 4x200 Z6 r=200 Z1", source: "coach_imported", structure: null, indice: 5 },
  { id: 6, texto: "3x(200Z6 r=100Z1 + 4x50 Z6 C/1’) R=200Z1", source: "coach_imported", structure: null, indice: 6 },
  { id: 7, texto: "3x(200Z6 r=100Z1 + 100Z6 r=100Z1 )R=200Z1", source: "coach_imported", structure: null, indice: 7 },
  { id: 8, texto: "2x(2x200 Z6 r=100Z1 + 4x50 Z6C/1’) R=200 Z1", source: "coach_imported", structure: null, indice: 8 },
  { id: 9, texto: "250 Z6 r=100Z1 + 2x200 Z6 r=100Z1 + 2x100 C/2’", source: "coach_imported", structure: null, indice: 9 },
  { id: 10, texto: "4x250 Z6  r’=2’30 o 100 Z1", source: "coach_imported", structure: null, indice: 10 },
];

/** El ritmo de Z6 en N6 — sin él no hay salidas que pintar. */
const RITMO = 66.5;

function vistaEmpate(): MatrizDeCeldaVista {
  const ritmoZona = { valor: RITMO, procedencia: "umbral del nivel por la banda de la zona" };
  return {
    coordenada: {
      blockId: 120,
      disciplina: "natacion",
      zona: "Z6",
      objetivo: "desarrollo_habilidad",
      objetivoNombre: "Habilidad",
      nivel: 6,
    },
    peldanos: CELDA_EMPATE.length,
    ritmoZona,
    matriz: construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z6",
      nivel: 6,
      semilla: CELDA_EMPATE[0]!,
      peldanos: CELDA_EMPATE,
      ritmoZona,
    }),
  };
}

function pintar() {
  proponerMatrizCelda.mockResolvedValue({ ok: true, data: vistaEmpate() });
  render(<CellMatrixPanel workoutId={1} />);
}

/* -------------------------------------------------------------------------- */

describe("la celda del empate — el motor lo detecta y lo marca", () => {
  it("`empatesDeSalida` señala la pieza de 50, con LOS DOS números suyos", () => {
    const m = vistaEmpate().matriz;
    if (!m.medible) throw new Error("debería ser medible");
    expect(m.empatesDeSalida).toHaveLength(1);
    const e = m.empatesDeSalida[0]!;
    expect(e.pieza).toBe(50);
    // `C/1’` = 60 s y `C/1’15` = 75 s. Los dos los escribe él, dos veces cada uno.
    expect(e.empatadas).toEqual([60, 75]);
    expect(e.veces).toBe(2);
    expect(e.apariciones).toBe(4);
    // Y hoy la app se queda con la más corta. NO es doctrina suya: es el valor
    // de `DESEMPATE_DE_SALIDA`, pendiente de su visto bueno.
    expect(e.elegida).toBe(60);
  });

  it("el AVISO lo dice con sus dos salidas y pidiéndole a ÉL la última palabra", () => {
    const m = vistaEmpate().matriz;
    if (!m.medible) throw new Error("debería ser medible");
    const aviso = m.avisos.find((a) => a.includes("elegido la rejilla"));
    expect(aviso).toBeDefined();
    expect(aviso).toContain("C/1'");
    expect(aviso).toContain("C/1'15");
    expect(aviso).toContain("una elección de la app");
    expect(aviso).toContain("digas tú cuál va");
    // Y en SU vocabulario: nada de «desempate», «tie-break» ni «parámetro».
    expect(aviso).not.toMatch(/desempate|parámetro|tie|default/i);
  });
});

describe("la celda del empate — Y SE VE EN LA CASILLA", () => {
  it("la casilla lleva la marca ⚖, no pinta la salida como si fuera suya", () => {
    // El punto entero: sin esto la casilla enseña `C/1’` con la misma cara que
    // cuando él lo escribe sin excepción, y una elección nuestra viaja por la
    // pantalla disfrazada de dato suyo.
    pintar();
    return waitFor(() => {
      const marcas = screen.getAllByText(/salida elegida por la app/);
      expect(marcas.length).toBeGreaterThan(0);
      expect(marcas[0]!.textContent).toContain("⚖");
    });
  });

  it("la marca lleva la frase entera en su `title`, con las dos salidas", () => {
    pintar();
    return waitFor(() => {
      const marca = screen.getAllByText(/salida elegida por la app/)[0]!;
      const title = marca.getAttribute("title") ?? "";
      expect(title).toContain("50 m");
      expect(title).toContain("C/1'");
      expect(title).toContain("C/1'15");
      expect(title).toContain("es una elección de la app, no tuya");
    });
  });

  it("LA LEYENDA lo explica una vez: el número es suyo, la elección no", () => {
    pintar();
    return waitFor(() => {
      expect(
        screen.getByText(/El número es tuyo; la elección entre las dos, no/),
      ).toBeTruthy();
    });
  });

  it("SOLO en las casillas del 50: la condición puede ser falsa y lo es", () => {
    // Si saliera en todas sería un adorno, no información. Las casillas cuya
    // pieza él sí resuelve sin empate (25, 100, 150, 200) no llevan marca.
    pintar();
    return waitFor(() => {
      const marcadas = screen.getAllByText(/salida elegida por la app/);
      // La leyenda también casa con el texto: se descuenta.
      const enCasillas = marcadas.filter((m) => m.textContent?.startsWith("⚖"));
      const todas = document.querySelectorAll(".group\\/casilla");
      expect(enCasillas.length).toBeGreaterThan(0);
      expect(enCasillas.length).toBeLessThan(todas.length);
    });
  });
});
