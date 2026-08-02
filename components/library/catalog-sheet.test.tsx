/**
 * Cableado del MODO de la hoja: el conmutador, el cambio a mapa de calor y la
 * vuelta a la rejilla con la celda abierta.
 *
 * Existe porque es justo la parte que NO se puede comprobar en el navegador de
 * este entorno (el documento se sirve con 0×0 y `visibilityState: hidden`, así
 * que ni el clic ni la captura llegan). El resto de la hoja ya tiene sus
 * pruebas; aquí solo se toca lo nuevo.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

import { CatalogSheet } from "./catalog-sheet";
import type { CatalogSheetRow } from "@/lib/library/queries";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/app/(app)/library/catalog-cell-actions", () => ({
  upsertCatalogCell: vi.fn(),
  upsertCatalogCellsBatch: vi.fn(),
  clearCatalogCell: vi.fn(),
  clearCatalogCellsBatch: vi.fn(),
  setCatalogLadder: vi.fn(),
  toggleLevelLock: vi.fn(),
  togglePeldanoLock: vi.fn(),
}));

vi.mock("@/app/(app)/library/catalog-ai-actions", () => ({
  proposeCatalogColumn: vi.fn(),
  proposeCatalogLadder: vi.fn(),
}));

function peldano(idx: number, hardness: number | null) {
  return {
    id: idx,
    idx,
    text: `peldaño ${idx}`,
    peldano_locked: false,
    hardness,
    density: hardness,
    continuity: hardness,
    pieces: 4,
    recovery_amount: 120,
  };
}

/** La celda REAL de natación Z6 · mantenimiento · N10 (block 144 en BD). */
const Z6_N10: CatalogSheetRow = {
  id: 144,
  zone_code: "Z6",
  zone_order: 6,
  parent_code: "mantenimiento",
  obj_code: "mantenimiento",
  obj_name: "Mantenimiento",
  obj_order: 5,
  level_n: 10,
  name: null,
  description: "6x50Z6 C/1' R=150Z1",
  peldanos: [
    peldano(1, 0.5065),
    peldano(2, 0.9455),
    peldano(3, 0.9455),
    peldano(4, 0.4493),
    peldano(5, 0.441),
    peldano(6, 0.9455),
    peldano(7, 0.9455),
    peldano(8, 0.9455),
    peldano(9, 0.925),
    peldano(10, 0.925),
  ],
  target_volume_meters: 2300,
  target_duration_seconds: null,
  zone_volume_seconds: null,
  zone_volume_meters: 2300,
  ladder_count: 10,
  family_id: null,
  level_locked: false,
  progression_mechanic: "consolidacion",
  hardness_span: 0.4184782608695652,
};

beforeEach(() => {
  window.localStorage.clear();
  // jsdom no implementa layout, así que `scrollIntoView` no existe. La hoja lo
  // usa para seguir a la celda activa; se sustituye por un no-op en vez de
  // blindar el componente contra una API que en un navegador SIEMPRE está.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

function modeButton(name: string) {
  const group = screen.getByRole("group", { name: "Modo de la hoja" });
  return [...group.querySelectorAll("button")].find((b) =>
    b.textContent?.includes(name),
  )!;
}

describe("CatalogSheet — el conmutador de modo", () => {
  it("el mapa de salud es UN modo más, en el mismo control", () => {
    render(<CatalogSheet rows={[Z6_N10]} activeDisc="natacion" />);
    const group = screen.getByRole("group", { name: "Modo de la hoja" });
    expect([...group.querySelectorAll("button")].map((b) => b.textContent)).toEqual([
      "Sin progresiones",
      "Progresión compacta",
      "Progresión completa",
      "Salud de la escalera",
    ]);
  });

  it("al activarlo, la rejilla se DESMONTA y aparece el mapa", () => {
    render(<CatalogSheet rows={[Z6_N10]} activeDisc="natacion" />);
    expect(screen.getByRole("grid")).toBeDefined();
    expect(screen.queryByTestId("catalog-heatmap")).toBeNull();

    fireEvent.click(modeButton("Salud"));

    expect(screen.getByTestId("catalog-heatmap")).toBeDefined();
    expect(screen.queryByRole("grid")).toBeNull();
    expect(modeButton("Salud").getAttribute("aria-pressed")).toBe("true");
  });

  it("el mapa pinta la celda real con lo medido en BD", () => {
    render(<CatalogSheet rows={[Z6_N10]} activeDisc="natacion" />);
    fireEvent.click(modeButton("Salud"));
    const cell = screen.getByTestId("heat-Z6__mantenimiento__10");
    expect(cell.getAttribute("data-health")).toBe("sana");
    expect(cell.textContent).toBe(".42");
  });

  it("volver del mapa restaura el modo de texto que había, no un defecto", () => {
    render(<CatalogSheet rows={[Z6_N10]} activeDisc="natacion" />);
    fireEvent.click(modeButton("Progresión completa"));
    fireEvent.click(modeButton("Salud"));
    // Salir por el conmutador.
    fireEvent.click(modeButton("Progresión completa"));
    expect(modeButton("Progresión completa").getAttribute("aria-pressed")).toBe("true");
    expect(modeButton("Salud").getAttribute("aria-pressed")).toBe("false");
    // El modo de texto sobrevive al paso por el mapa (claves separadas).
    expect(window.localStorage.getItem("catalog-sheet:show-ladders")).toBe("full");
    expect(window.localStorage.getItem("catalog-sheet:health-map")).toBe("0");
  });
});

describe("CatalogSheet — del mapa a la celda, sin pantalla intermedia", () => {
  it("un clic en el mapa vuelve a la rejilla con ESA celda en edición", () => {
    render(<CatalogSheet rows={[Z6_N10]} activeDisc="natacion" />);
    fireEvent.click(modeButton("Salud"));
    fireEvent.click(screen.getByTestId("heat-Z6__mantenimiento__10"));

    // Se sale del mapa…
    expect(screen.queryByTestId("catalog-heatmap")).toBeNull();
    expect(screen.getByRole("grid")).toBeDefined();
    // …y se abre el editor de peldaños de esa celda, con su curva.
    expect(screen.getByRole("heading", { name: "Dureza de los peldaños" })).toBeDefined();
    expect(screen.getByTestId("ladder-curve")).toBeDefined();
  });

  it("la celda de una zona PLEGADA también se abre (se despliega su zona)", () => {
    // Z3 no tiene contenido ⇒ arranca plegada. Antes del clic no hay ni rastro
    // de sus objetivos en la rejilla.
    render(<CatalogSheet rows={[Z6_N10]} activeDisc="natacion" />);
    fireEvent.click(modeButton("Salud"));
    fireEvent.click(screen.getByTestId("heat-Z3__desarrollo_habilidad__4"));

    expect(screen.getByRole("grid")).toBeDefined();
    // La fila de Z3 · Habilidad está visible (sus otras celdas se pintan)…
    expect(
      screen.getByLabelText("Añadir entreno en Z3 desarrollo_habilidad N5"),
    ).toBeDefined();
    // …y la N4 ya no es un "+": está en edición, así que la sustituye el
    // disparador del popover del editor.
    expect(
      screen.queryByLabelText("Añadir entreno en Z3 desarrollo_habilidad N4"),
    ).toBeNull();
  });
});

describe("CatalogSheet — la curva dentro del editor de peldaños", () => {
  it("dibuja los 10 peldaños y señala el salto y el que se sale", () => {
    render(<CatalogSheet rows={[Z6_N10]} activeDisc="natacion" />);
    fireEvent.click(modeButton("Salud"));
    fireEvent.click(screen.getByTestId("heat-Z6__mantenimiento__10"));

    for (let i = 1; i <= 10; i++) {
      expect(screen.getByTestId(`rung-${i}`)).toBeDefined();
    }
    // Con los valores reales: el mayor movimiento es 5→6 (+.50) y el peldaño
    // que más se aleja de la recta es el 2.
    expect(screen.getByTestId("ladder-curve-jump")).toBeDefined();
    expect(screen.getByTestId("rung-outlier-2")).toBeDefined();
    const caption = document.querySelector("figcaption")!;
    expect(caption.textContent).toContain("salto 5→6");
    expect(caption.textContent).toContain("recorrido");
  });

  it("lleva el veredicto de salud al lado, con las mismas palabras que el mapa", () => {
    render(<CatalogSheet rows={[Z6_N10]} activeDisc="natacion" />);
    fireEvent.click(modeButton("Salud"));
    fireEvent.click(screen.getByTestId("heat-Z6__mantenimiento__10"));
    expect(screen.getByTitle(/Progresa — recorrido de dureza/)).toBeDefined();
  });
});
