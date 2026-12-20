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

/* La rejilla se sustituye por un sello que dice DE QUÉ NIVEL y de qué bloque
   es: es la única forma de comprobar que la que se pinta es la del nivel
   seleccionado y no la de otro. La tabla de verdad tiene sus propios tests
   (`rejilla-derivada.test.tsx`). */
vi.mock("@/components/library/rejilla-derivada", () => ({
  RejillaDerivada: ({ coordenada }: { coordenada: { nivel: number; blockId: number | null } }) => (
    <div data-testid="rejilla">{`rejilla de N${coordenada.nivel} · ${coordenada.blockId}`}</div>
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

const clearCatalogCell = vi.fn();
vi.mock("@/app/(app)/library/catalog-cell-actions", () => ({
  clearCatalogCell: (...args: unknown[]) => clearCatalogCell(...args),
}));

/* ESCRIBIR va por el panel «Meter un entreno», que vive en el layout. Aquí
   solo se mira QUÉ le pide esta pantalla al abrirlo. */
const abrirEscribir = vi.fn();
vi.mock("@/components/library/escribir-entreno-context", () => ({
  useEscribirEntreno: () => ({ abrir: abrirEscribir }),
}));

/* BAJAR A TODOS LOS NIVELES — con dobles, porque el camino de verdad escribe en
   el catálogo. Lo que se comprueba aquí no es lo que escribe (eso es de
   `generar-diez-niveles`), sino DESDE QUÉ NIVEL dice esta pantalla que se baja
   y que nada se escribe sin pulsar. */
const previsualizarNivelEnDiez = vi.fn();
const generarNivelEnDiez = vi.fn();
vi.mock("@/app/(app)/library/generar-diez-niveles-actions", () => ({
  previsualizarNivelEnDiez: (...args: unknown[]) => previsualizarNivelEnDiez(...args),
  generarNivelEnDiez: (...args: unknown[]) => generarNivelEnDiez(...args),
  deshacerNivelEnDiezAccion: vi.fn(),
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
  clearCatalogCell.mockResolvedValue({ ok: true });
  // Se queda colgado a propósito: al diálogo le basta con haber PEDIDO el
  // preview para lo que estos tests miden, y así ninguno depende de cómo se
  // pinta el resultado (eso tiene sus propios tests).
  previsualizarNivelEnDiez.mockImplementation(() => new Promise(() => {}));
  generarNivelEnDiez.mockImplementation(() => new Promise(() => {}));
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
    expect(screen.getByTestId("rejilla").textContent).toBe("rejilla de N10 · 100");

    // Al mover el selector, la rejilla cambia de nivel. Sigue habiendo UNA.
    fireEvent.click(screen.getByRole("button", { name: /^N4,/ }));
    expect(screen.getAllByTestId("rejilla")).toHaveLength(1);
    expect(screen.getByTestId("rejilla").textContent).toBe("rejilla de N4 · 40");
    expect(screen.getAllByRole("heading", { level: 2 })[0]!.textContent).toBe("N4 · 1 peldaño");
  });

  it("la bajada (su botón, sin frase desde el 16-oct) está ANTES de la rejilla, no al pie", () => {
    pintar(DIEZ_NIVELES);
    const bajar = screen.getByRole("button", { name: /Bajar N10 a todos los niveles/ });
    const rejilla = screen.getByTestId("rejilla");
    // `compareDocumentPosition` con FOLLOWING = la rejilla va DESPUÉS del botón.
    expect(bajar.compareDocumentPosition(rejilla) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

/* -------------------------------------------------------------------------- */
/* Lo que vivía SOLO en la lista y no podía irse con ella                      */
/* -------------------------------------------------------------------------- */

describe("CellLevelsScreen — las puertas del nivel seleccionado", () => {
  it("la ficha del bloque apunta al nivel seleccionado, y solo a ése", () => {
    pintar(DIEZ_NIVELES);

    const ficha = screen.getByRole("link", { name: /Calentamiento y exportar/ });
    expect(ficha.getAttribute("href")).toBe("/library/blocks/100");
    expect(screen.getAllByRole("link", { name: /Calentamiento y exportar/ })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: /^N4,/ }));
    expect(screen.getByRole("link", { name: /Calentamiento y exportar/ }).getAttribute("href")).toBe(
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
    fireEvent.click(screen.getByRole("button", { name: /^N4,/ }));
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

describe("CellLevelsScreen — escribir un entreno en el nivel", () => {
  it("un nivel vacío no remite a una lista de abajo: abre el panel de escribir", () => {
    pintar(DIEZ_NIVELES.filter((r) => r.level_n !== 7));

    fireEvent.click(screen.getByRole("button", { name: /^N7,/ }));
    expect(screen.queryByTestId("rejilla")).toBeNull();
    expect(screen.queryByText(/abajo/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Meter el primero de N7/ }));

    expect(abrirEscribir).toHaveBeenCalledTimes(1);
    expect(abrirEscribir.mock.calls[0]![0].coordenada).toMatchObject({
      disciplina: "natacion",
      zona: "Z7",
      objetivo: "mantenimiento",
      nivel: 7,
      blockId: null,
    });
    // Sin rejilla no hay casilla tocada.
    expect(abrirEscribir.mock.calls[0]![0].casilla).toBeUndefined();
  });

  it("«Meter entreno en este bloque» abre el panel en el nivel a la vista, sin casilla", () => {
    pintar(DIEZ_NIVELES);

    fireEvent.click(screen.getByRole("button", { name: /^N4,/ }));
    fireEvent.click(screen.getByRole("button", { name: /Meter entreno en este bloque/ }));

    const peticion = abrirEscribir.mock.calls[0]![0];
    expect(peticion.coordenada.nivel).toBe(4);
    // Sin casilla tocada: entra como un entreno nuevo de ese nivel.
    expect(peticion.casilla).toBeUndefined();
    expect(peticion.coordenada.blockId).toBe(40);
  });

  it("abrir el panel no escribe nada", () => {
    pintar(DIEZ_NIVELES);
    fireEvent.click(screen.getByRole("button", { name: /Meter entreno en este bloque/ }));
    expect(clearCatalogCell).not.toHaveBeenCalled();
    expect(generarNivelEnDiez).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* Bajar a todos los niveles: un BOTÓN, y desde el nivel que se está mirando   */
/* -------------------------------------------------------------------------- */

describe("CellLevelsScreen — bajar a todos los niveles", () => {
  it("hay un botón, y dice desde qué nivel baja", () => {
    pintar(DIEZ_NIVELES);
    expect(
      screen.getByRole("button", { name: /Bajar N10 a todos los niveles/ }),
    ).toBeTruthy();
  });

  it("SIGUE al selector: el rótulo y el ancla son los del nivel a la vista", () => {
    pintar(DIEZ_NIVELES);

    fireEvent.click(screen.getByRole("button", { name: /^N4,/ }));
    fireEvent.click(screen.getByRole("button", { name: /Bajar N4 a todos los niveles/ }));

    // El nivel desde el que se baja lo dice la pantalla: el que él está mirando.
    expect(previsualizarNivelEnDiez).toHaveBeenCalledWith({
      discipline_code: "natacion",
      zone_code: "Z7",
      objective_code: MANTENIMIENTO.code,
      nivel: 4,
    });
  });

  it("sin nivel escrito no hay botón: no hay semilla que bajar", () => {
    // N10 vacío: la pantalla abre en el más alto CON contenido (N9), así que
    // para dejar un nivel sin fila hay que ir a él con el selector.
    pintar(DIEZ_NIVELES.filter((r) => r.level_n !== 7));

    fireEvent.click(screen.getByRole("button", { name: /^N7,/ }));
    expect(screen.queryByRole("button", { name: /Bajar N\d+ a todos los niveles/ })).toBeNull();
    expect(previsualizarNivelEnDiez).not.toHaveBeenCalled();
  });

  it("abrir la pantalla no baja nada: nada se escribe sin pulsar", () => {
    pintar(DIEZ_NIVELES);
    fireEvent.click(screen.getByRole("button", { name: /^N4,/ }));
    expect(previsualizarNivelEnDiez).not.toHaveBeenCalled();
    expect(generarNivelEnDiez).not.toHaveBeenCalled();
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
      expect(screen.getByTestId("rejilla").textContent).toBe("rejilla de N10 · 100");
      expect(
        screen.getByRole("link", { name: /Catálogo de/ }).getAttribute("href"),
      ).toBe(`/library?type=block&disc=${disc}`);
      // Ninguna disciplina recupera la lista de los diez.
      expect(screen.queryByRole("button", { name: /^Editar/ })).toBeNull();
    });
  }
});

/* -------------------------------------------------------------------------- */
/* LA PROMESA DE LA PANTALLA Y LA DEL DIÁLOGO DICEN LO MISMO                   */
/* -------------------------------------------------------------------------- */

/**
 * Lo que la frase de antes prometía («lo que hayas escrito tú se queda») lo
 * enseña ahora la vista previa de la bajada, casilla a casilla: un sitio
 * ocupado dice de quién es y no se escribe; solo los vacíos cuentan.
 */
describe("CellLevelsScreen — la promesa: lo suyo se queda", () => {
  it("sin frase explicativa en la cabecera (su regla: cero texto): queda el botón", () => {
    pintar(DIEZ_NIVELES);
    expect(screen.queryByText(/es el nivel de referencia/)).toBeNull();
    expect(screen.queryByText(/Bájalos tú/)).toBeNull();
    expect(screen.getByRole("button", { name: /Bajar N10 a todos los niveles/ })).toBeTruthy();
  });

  it("la vista previa: lo ocupado se enseña y NO cuenta; solo los sitios vacíos se escriben", async () => {
    previsualizarNivelEnDiez.mockResolvedValue({
      ok: true,
      data: {
        coord: {},
        nivel: 10,
        peldanos: [
          {
            workout_id: 1,
            variation_index: 1,
            texto: "8x100Z4",
            niveles: [
              { nivel: 10, accion: "semilla", texto: "8x100Z4" },
              { nivel: 9, accion: "suyo", texto: "7x100Z4" },
              { nivel: 8, accion: "ocupado_maquina", texto: "6x100Z4" },
              { nivel: 7, accion: "escribir", texto: "6x75Z4" },
            ],
          },
        ],
      },
    });
    pintar(DIEZ_NIVELES);
    fireEvent.click(screen.getByRole("button", { name: /Bajar N10 a todos los niveles/ }));
    const tabla = await screen.findByTestId("bajar-el-nivel");
    expect(tabla.querySelector('tr[data-nivel="9"]')!.textContent).toContain("tuyo");
    expect(tabla.querySelector('tr[data-nivel="8"]')!.textContent).toContain("IA");
    expect(tabla.querySelector('tr[data-nivel="7"]')!.textContent).toContain("6x75Z4");
    expect(screen.getByRole("button", { name: "Escribir en 1 sitio" })).toBeTruthy();
    expect(generarNivelEnDiez).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* Fase 7: los diez niveles arriba, y los avisos del bloque dentro            */
/* -------------------------------------------------------------------------- */

import { buildCatalogMap } from "@/lib/library/catalog-map";

describe("CellLevelsScreen — la pantalla del bloque (fase 7)", () => {
  it("los diez niveles van arriba, cada uno con cuántos peldaños tiene", () => {
    pintar([fila(10, ["a", "b", "c"]), fila(3, ["x"])]);
    const niveles = screen.getByRole("navigation", { name: "Niveles" });
    expect(niveles.querySelectorAll("button")).toHaveLength(10);
    expect(screen.getByRole("button", { name: "N10, 3 peldaños" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "N3, 1 peldaño" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "N7, 0 peldaños" })).toBeTruthy();
  });

  it("el detalle del punto del mapa se lee dentro del bloque", () => {
    const rows = [fila(10, ["4x100Z7"])];
    rows[0]!.peldanos[0]!.source = null;
    const cell = buildCatalogMap(rows).find((c) => c.zone === "Z7" && c.objective.code === "mantenimiento")!;
    render(
      <CellLevelsScreen disc="natacion" zone="Z7" objective={MANTENIMIENTO} rows={rows} name={null} cell={cell} />,
    );
    const avisosDelBloque = screen.getByRole("list", { name: "Avisos del bloque" });
    expect(avisosDelBloque.textContent).toContain("sin variantes");
    expect(avisosDelBloque.textContent).toContain("propuesto por la IA");
  });
});
