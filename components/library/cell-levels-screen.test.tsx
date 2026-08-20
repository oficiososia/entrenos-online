// @vitest-environment jsdom

/**
 * LA PANTALLA DE UNA CELDA ENSEÑA UN SOLO NIVEL.
 *
 * Su regla del 2026-08-20: *«aquí estamos mezclando cosas: la matriz solo se
 * tiene que ver para el nivel seleccionado»*. Debajo de la rejilla había una
 * lista con los diez niveles —texto, curva y botones Editar · Ficha · Hablar ·
 * Matriz— y era justo lo que mezclaba.
 *
 * Estos tests son el guardarraíl de esa regla, y de lo que NO podía perderse al
 * quitarla: crear un nivel vacío, abrir su ficha, hablar de un peldaño con el
 * copiloto y vaciarlo. Todo eso existía SOLO en esa lista.
 */

import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import type { CatalogSheetRow } from "@/lib/library/queries";
import { SCAFFOLD_OBJECTIVES } from "@/lib/library/catalog-scaffold";

/* La rejilla se sustituye por un sello que dice DE QUÉ ENTRENO parte: es la
   única forma de comprobar que la que se pinta es la del nivel seleccionado y
   no la de otro. El panel de verdad tiene sus propios tests. */
vi.mock("@/components/library/cell-matrix-panel", () => ({
  CellMatrixPanel: ({ workoutId }: { workoutId: number }) => (
    <div data-testid="rejilla">rejilla de {workoutId}</div>
  ),
}));

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh }),
  usePathname: () => "/library/celda/natacion/Z7/mantenimiento",
  useSearchParams: () => new URLSearchParams(),
}));

const avisos = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: avisos }));

const upsertCatalogCell = vi.fn();
const clearCatalogCell = vi.fn();
vi.mock("@/app/(app)/library/catalog-cell-actions", () => ({
  upsertCatalogCell: (...args: unknown[]) => upsertCatalogCell(...args),
  clearCatalogCell: (...args: unknown[]) => clearCatalogCell(...args),
}));

import { CellLevelsScreen } from "./cell-levels-screen";

/* -------------------------------------------------------------------------- */

const MANTENIMIENTO = SCAFFOLD_OBJECTIVES.find((o) => o.code === "mantenimiento")!;

/**
 * Una fila de celda. Los ids de peldaño se derivan del nivel (`nivel*1000+i`)
 * para que el sello de la rejilla diga sin ambigüedad de qué nivel viene.
 */
function fila(nivel: number, peldanos: string[]): CatalogSheetRow {
  return {
    id: nivel * 10,
    zone_code: "Z7",
    zone_order: 7,
    parent_code: "mantenimiento",
    obj_code: "mantenimiento",
    obj_name: "Mantenimiento",
    obj_order: 5,
    level_n: nivel,
    name: null,
    description: peldanos[0] ?? null,
    peldanos: peldanos.map((text, i) => ({
      id: nivel * 1000 + i,
      idx: i + 1,
      text,
      source: "coach_authored",
      peldano_locked: false,
    })),
    colgadas: [],
    target_volume_meters: 800,
    target_duration_seconds: null,
    zone_volume_seconds: null,
    zone_volume_meters: 800,
    ladder_count: peldanos.length,
    family_id: null,
    level_locked: false,
    progression_mechanic: null,
    hardness_span: null,
  } as unknown as CatalogSheetRow;
}

function pintar(rows: CatalogSheetRow[]) {
  return render(
    <CellLevelsScreen
      disc="natacion"
      zone="Z7"
      objective={MANTENIMIENTO}
      rows={rows}
      name={null}
    />,
  );
}

/** Natación · Z7 · Mantenimiento con los diez niveles escritos. */
const DIEZ_NIVELES = Array.from({ length: 10 }, (_, i) =>
  fila(i + 1, [`${i + 1}x100Z7 r=30"`]),
);

beforeEach(() => {
  vi.clearAllMocks();
  upsertCatalogCell.mockResolvedValue({ ok: true, data: {} });
  clearCatalogCell.mockResolvedValue({ ok: true });
});

/* -------------------------------------------------------------------------- */
/* La lista de los diez, fuera                                                 */
/* -------------------------------------------------------------------------- */

describe("CellLevelsScreen — un solo nivel a la vista", () => {
  it("no pinta la lista de los diez niveles debajo de la rejilla", () => {
    pintar(DIEZ_NIVELES);

    // El nivel por defecto es el más alto CON contenido: N10. Su entreno se ve
    // (es el de la rejilla); los de los otros nueve, no.
    expect(screen.queryByText('1x100Z7 r=30"')).toBeNull();
    expect(screen.queryByText('4x100Z7 r=30"')).toBeNull();
    expect(screen.queryByText('9x100Z7 r=30"')).toBeNull();

    // Y sus botones tampoco: eran una fila por nivel, diez de cada uno.
    expect(screen.queryByRole("button", { name: /^Editar/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Matriz/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Rellenar/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Crear N\d/ })).toBeNull();
  });

  it("pinta UNA rejilla, y es la del nivel seleccionado", () => {
    pintar(DIEZ_NIVELES);

    // Una sola, y la de N10 (10*1000 + 0).
    expect(screen.getAllByTestId("rejilla")).toHaveLength(1);
    expect(screen.getByTestId("rejilla").textContent).toBe("rejilla de 10000");

    // Al mover el selector, la rejilla cambia de nivel. Sigue habiendo UNA.
    fireEvent.click(screen.getByRole("button", { name: "4" }));
    expect(screen.getAllByTestId("rejilla")).toHaveLength(1);
    expect(screen.getByTestId("rejilla").textContent).toBe("rejilla de 4000");
    expect(screen.getByRole("heading", { name: "La matriz de N4" })).toBeTruthy();
  });

  it("la regla de la bajada se lee ANTES de la rejilla, no al pie", () => {
    const { container } = pintar(DIEZ_NIVELES);

    const regla = screen.getByText(/es el nivel de referencia/);
    const rejilla = screen.getByTestId("rejilla");
    // `compareDocumentPosition` con FOLLOWING = la rejilla va DESPUÉS de la
    // regla. Es la comprobación que distingue «está en la pantalla» de «se lee
    // antes de ponerse a trabajar», que es lo que él pidió.
    expect(
      regla.compareDocumentPosition(rejilla) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Y no es lo último de la pantalla, que es donde estaba.
    expect(container.textContent?.trimEnd().endsWith("a mano")).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Lo que vivía SOLO en la lista y no podía irse con ella                      */
/* -------------------------------------------------------------------------- */

describe("CellLevelsScreen — las puertas del nivel seleccionado", () => {
  it("la ficha del bloque apunta al nivel seleccionado, y solo a ése", () => {
    pintar(DIEZ_NIVELES);

    const ficha = screen.getByRole("link", { name: /Ficha de N10/ });
    expect(ficha.getAttribute("href")).toBe("/library/blocks/100");
    expect(screen.getAllByRole("link", { name: /Ficha de N/ })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "4" }));
    expect(screen.getByRole("link", { name: /Ficha de N4/ }).getAttribute("href")).toBe(
      "/library/blocks/40",
    );
  });

  it("«Hablar» lleva al copiloto el peldaño del nivel seleccionado", () => {
    pintar(DIEZ_NIVELES);

    fireEvent.click(screen.getByRole("button", { name: /Hablar/ }));
    expect(nav.push).toHaveBeenCalledWith(
      "/library/celda/natacion/Z7/mantenimiento?about=10000",
      { scroll: false },
    );

    // Y SIGUE al selector: si se quedara clavado en el nivel de apertura, la
    // pantalla volvería a mezclar niveles por la puerta de atrás.
    nav.push.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "4" }));
    fireEvent.click(screen.getByRole("button", { name: /Hablar/ }));
    expect(nav.push).toHaveBeenCalledWith(
      "/library/celda/natacion/Z7/mantenimiento?about=4000",
      { scroll: false },
    );
  });

  it("con varios peldaños, «Hablar» deja elegir CUÁL", async () => {
    pintar([fila(10, ['8x100Z7 r=30"', '10x100Z7 r=30"'])]);

    fireEvent.click(screen.getByRole("button", { name: /Hablar/ }));
    // Es un desplegable: no navega al pulsarlo, abre la lista de peldaños.
    expect(nav.push).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("menuitem", { name: /10x100Z7/ }));
    expect(nav.push).toHaveBeenCalledWith(
      "/library/celda/natacion/Z7/mantenimiento?about=10001",
      { scroll: false },
    );
  });

  it("«Vaciar» borra el nivel seleccionado, y solo tras confirmar", () => {
    pintar(DIEZ_NIVELES);
    const confirmar = vi.spyOn(window, "confirm").mockReturnValue(false);

    fireEvent.click(screen.getByRole("button", { name: /Vaciar N10/ }));
    expect(clearCatalogCell).not.toHaveBeenCalled();

    confirmar.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: /Vaciar N10/ }));
    expect(clearCatalogCell).toHaveBeenCalledWith({
      discipline_code: "natacion",
      zone_code: "Z7",
      objective_code: "mantenimiento",
      level_n: 10,
    });
    confirmar.mockRestore();
  });
});

/* -------------------------------------------------------------------------- */
/* Un nivel sin entreno: la rejilla no se puede medir, así que se escribe      */
/* -------------------------------------------------------------------------- */

describe("CellLevelsScreen — un nivel vacío se crea aquí mismo", () => {
  it("no remite a una lista de abajo que ya no existe", () => {
    pintar(DIEZ_NIVELES.filter((r) => r.level_n !== 7));

    fireEvent.click(screen.getByRole("button", { name: "7" }));
    expect(screen.queryByTestId("rejilla")).toBeNull();
    expect(screen.getByText(/N7 todavía no tiene ningún entreno/)).toBeTruthy();
    // El texto viejo decía «escribe uno ABAJO y la matriz sale sola».
    expect(screen.queryByText(/abajo/i)).toBeNull();
    expect(screen.getByRole("button", { name: "Crear N7" })).toBeTruthy();
  });

  it("guarda en la coordenada del nivel seleccionado", () => {
    pintar(DIEZ_NIVELES.filter((r) => r.level_n !== 7));

    fireEvent.click(screen.getByRole("button", { name: "7" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Entreno de N7" }), {
      target: { value: '6x100Z7 r=30"' },
    });
    fireEvent.click(screen.getByRole("button", { name: "Crear N7" }));

    expect(upsertCatalogCell).toHaveBeenCalledWith({
      discipline_code: "natacion",
      zone_code: "Z7",
      objective_code: "mantenimiento",
      level_n: 7,
      text: '6x100Z7 r=30"',
      confirmar_perdida: false,
    });
  });

  it("en blanco no escribe nada: lo dice y para", () => {
    pintar(DIEZ_NIVELES.filter((r) => r.level_n !== 7));

    fireEvent.click(screen.getByRole("button", { name: "7" }));
    fireEvent.click(screen.getByRole("button", { name: "Crear N7" }));

    expect(upsertCatalogCell).not.toHaveBeenCalled();
    expect(avisos.error).toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* Las tres disciplinas — arreglar natación no puede romper bici ni carrera    */
/* -------------------------------------------------------------------------- */

describe("CellLevelsScreen — las tres disciplinas", () => {
  for (const disc of ["natacion", "ciclismo", "carrera"] as const) {
    it(`${disc}: una rejilla, la del nivel seleccionado, y la vuelta a su catálogo`, () => {
      render(
        <CellLevelsScreen
          disc={disc}
          zone="Z4"
          objective={MANTENIMIENTO}
          rows={DIEZ_NIVELES}
          name={null}
        />,
      );

      expect(screen.getAllByTestId("rejilla")).toHaveLength(1);
      expect(screen.getByTestId("rejilla").textContent).toBe("rejilla de 10000");
      expect(
        screen.getByRole("link", { name: /Catálogo de/ }).getAttribute("href"),
      ).toBe(`/library?type=block&disc=${disc}`);
      // Ninguna disciplina recupera la lista de los diez.
      expect(screen.queryByRole("button", { name: /^Editar/ })).toBeNull();
    });
  }
});
