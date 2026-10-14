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

const clearCatalogCell = vi.fn();
vi.mock("@/app/(app)/library/catalog-cell-actions", () => ({
  clearCatalogCell: (...args: unknown[]) => clearCatalogCell(...args),
}));

/* ESCRIBIR va por el panel «Escribir un entreno», que vive en el layout. Aquí
   solo se mira QUÉ le pide esta pantalla al abrirlo. */
const abrirEscribir = vi.fn();
vi.mock("@/components/library/escribir-entreno-context", () => ({
  useEscribirEntreno: () => ({ abrir: abrirEscribir }),
}));

/* BAJAR A TODOS LOS NIVELES — con dobles, porque el camino de verdad escribe en
   el catálogo. Lo que se comprueba aquí no es lo que escribe (eso es de
   `propagate-family`), sino DESDE QUÉ NIVEL dice esta pantalla que se baja: es
   lo único que aporta y es justo lo que estaba mal. */
const getAdaptPreview = vi.fn();
const adaptToAllLevels = vi.fn();
vi.mock("@/app/(app)/library/adapt-levels-actions", () => ({
  getAdaptPreview: (...args: unknown[]) => getAdaptPreview(...args),
  adaptToAllLevels: (...args: unknown[]) => adaptToAllLevels(...args),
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
  getAdaptPreview.mockImplementation(() => new Promise(() => {}));
  adaptToAllLevels.mockImplementation(() => new Promise(() => {}));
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

describe("CellLevelsScreen — escribir un entreno en el nivel", () => {
  it("un nivel vacío no remite a una lista de abajo: abre el panel de escribir", () => {
    pintar(DIEZ_NIVELES.filter((r) => r.level_n !== 7));

    fireEvent.click(screen.getByRole("button", { name: "7" }));
    expect(screen.queryByTestId("rejilla")).toBeNull();
    expect(screen.getByText(/N7 todavía no tiene ningún entreno/)).toBeTruthy();
    expect(screen.queryByText(/abajo/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Escribir el primero de N7/ }));

    expect(abrirEscribir).toHaveBeenCalledTimes(1);
    expect(abrirEscribir.mock.calls[0]![0].coordenada).toMatchObject({
      disciplina: "natacion",
      zona: "Z7",
      objetivo: "mantenimiento",
      nivel: 7,
      blockId: null,
    });
    // Sin rejilla no hay casilla que deducir.
    expect(abrirEscribir.mock.calls[0]![0].semillaRejilla).toBeNull();
  });

  it("«Escribir un entreno» abre el panel en el nivel a la vista, con la rejilla para ubicarlo", () => {
    pintar(DIEZ_NIVELES);

    fireEvent.click(screen.getByRole("button", { name: "4" }));
    fireEvent.click(screen.getByRole("button", { name: /Escribir un entreno/ }));

    const peticion = abrirEscribir.mock.calls[0]![0];
    expect(peticion.coordenada.nivel).toBe(4);
    // Sin casilla tocada: la casilla la DEDUCE el texto contra esta rejilla.
    expect(peticion.casilla).toBeUndefined();
    expect(typeof peticion.semillaRejilla).toBe("number");
  });

  it("abrir el panel no escribe nada", () => {
    pintar(DIEZ_NIVELES);
    fireEvent.click(screen.getByRole("button", { name: /Escribir un entreno/ }));
    expect(clearCatalogCell).not.toHaveBeenCalled();
    expect(adaptToAllLevels).not.toHaveBeenCalled();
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

    fireEvent.click(screen.getByRole("button", { name: "4" }));
    fireEvent.click(screen.getByRole("button", { name: /Bajar N4 a todos los niveles/ }));

    // El ancla NO se deja a que la deduzca el motor: la dice la pantalla, y es
    // el nivel que él está mirando. Hoy `resolveAnchorLevel` acertaría de
    // casualidad —cae a 10 porque el dueño del catálogo no tiene ficha de
    // atleta—, y ese «hoy» es frágil: medido el 2026-09-15, la base tiene 28
    // filas en `athletes` y 61 en `athlete_discipline_levels`, de N3 a N8, y lo
    // único que salva al ancla es que el dueño del catálogo (9388b85d…) no está
    // entre ellas. El día que lo esté, «bajar N4» propagaría desde su nivel y
    // por encima de N4, que es lo contrario de lo que promete el rótulo.
    expect(getAdaptPreview).toHaveBeenCalledWith({ block_id: 40, anchor_level: 4 });
  });

  it("sin nivel escrito no hay botón: no hay semilla que bajar", () => {
    // N10 vacío: la pantalla abre en el más alto CON contenido (N9), así que
    // para dejar un nivel sin fila hay que ir a él con el selector.
    pintar(DIEZ_NIVELES.filter((r) => r.level_n !== 7));

    fireEvent.click(screen.getByRole("button", { name: "7" }));
    expect(screen.queryByRole("button", { name: /Bajar N\d+ a todos los niveles/ })).toBeNull();
    expect(getAdaptPreview).not.toHaveBeenCalled();
  });

  it("abrir la pantalla no baja nada: nada se escribe sin pulsar", () => {
    pintar(DIEZ_NIVELES);
    fireEvent.click(screen.getByRole("button", { name: "4" }));
    expect(getAdaptPreview).not.toHaveBeenCalled();
    expect(adaptToAllLevels).not.toHaveBeenCalled();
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

/* -------------------------------------------------------------------------- */
/* LA PROMESA DE LA PANTALLA Y LA DEL DIÁLOGO DICEN LO MISMO                   */
/* -------------------------------------------------------------------------- */

/**
 * La frase de la rejilla prometía «salvo los que hayas escrito tú a mano» y eso
 * solo era cierto con `peldano_locked` — 9 filas en toda la base, 0
 * `level_locked` (medido, `scripts/eval/_bajada-recuento.ts`). Desde el
 * 2026-09-15 el motor respeta todo lo suyo (`esPeldanoDelEntrenador`), así que
 * la mitad que faltaba vuelve a la frase Y el diálogo la dice con cifra ANTES
 * de escribir. Estos tests son el guardarraíl de que las dos digan lo mismo.
 */
describe("CellLevelsScreen — la promesa: lo suyo se queda", () => {
  function preview(extra: Record<string, unknown> = {}) {
    return {
      ok: true,
      data: {
        familia_calibrada: true,
        peldanos_del_entrenador: 0,
        anchor_level: 10,
        discipline_code: "natacion",
        discipline_label: "Natación",
        zone_code: "Z7",
        block_name: "Z7 · Mantenimiento",
        seed_exists: true,
        ancla_canonica: false,
        levels: Array.from({ length: 10 }, (_, i) => ({
          level_n: i + 1,
          peldanos: [],
          locked: false,
          is_anchor: i + 1 === 10,
          exists: true,
        })),
        pending_deletions: [],
        ...extra,
      },
    };
  }

  it("la frase de la rejilla dice que lo suyo se queda", () => {
    pintar(DIEZ_NIVELES);
    expect(
      screen.getByText(/es el nivel de referencia[^]*lo que hayas escrito tú se queda/),
    ).toBeTruthy();
  });

  it("el diálogo dice CUÁNTOS peldaños suyos se quedan, antes de pulsar", async () => {
    getAdaptPreview.mockResolvedValue(preview({ peldanos_del_entrenador: 9 }));
    pintar(DIEZ_NIVELES);
    fireEvent.click(screen.getByRole("button", { name: /Bajar N10 a todos los niveles/ }));

    expect(
      await screen.findByText(/9 peldaños que escribiste tú/),
    ).toBeTruthy();
    expect(screen.getByText(/con candado o sin él/)).toBeTruthy();
    // Y no ha escrito nada: enseñar no es propagar.
    expect(adaptToAllLevels).not.toHaveBeenCalled();
  });

  it("sin nada suyo que proteger, no se inventa la frase", async () => {
    getAdaptPreview.mockResolvedValue(preview({ peldanos_del_entrenador: 0 }));
    pintar(DIEZ_NIVELES);
    fireEvent.click(screen.getByRole("button", { name: /Bajar N10 a todos los niveles/ }));

    await screen.findByText(/Se anclará en/);
    expect(screen.queryByText(/que escribiste tú/)).toBeNull();
  });

  it("familia sin regla: ni promete proteger ni promete escribir", async () => {
    getAdaptPreview.mockResolvedValue(
      preview({ familia_calibrada: false, peldanos_del_entrenador: 0 }),
    );
    pintar(DIEZ_NIVELES);
    fireEvent.click(screen.getByRole("button", { name: /Bajar N10 a todos los niveles/ }));

    expect(await screen.findByText(/bajarlo no escribiría nada/)).toBeTruthy();
    expect(screen.queryByText(/que escribiste tú/)).toBeNull();
  });
})
