/**
 * La curva de dureza (y su veredicto de salud) dentro del editor de peldaños
 * de la hoja del catálogo.
 *
 * Existe porque es justo la parte que NO se puede comprobar en el navegador de
 * este entorno (el documento se sirve con 0×0 y `visibilityState: hidden`, así
 * que ni el clic ni la captura llegan). El resto de la hoja ya tiene sus
 * pruebas; aquí solo se toca esto.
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

describe("CatalogSheet — la curva dentro del editor de peldaños", () => {
  it("dibuja los 10 peldaños y señala el salto y el que se sale", () => {
    render(<CatalogSheet rows={[Z6_N10]} activeDisc="natacion" />);
    fireEvent.click(screen.getByLabelText(/Editar Z6 mantenimiento N10/));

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

  it("lleva el veredicto de salud al lado de la curva", () => {
    render(<CatalogSheet rows={[Z6_N10]} activeDisc="natacion" />);
    fireEvent.click(screen.getByLabelText(/Editar Z6 mantenimiento N10/));
    expect(screen.getByTitle(/Progresa — recorrido de dureza/)).toBeDefined();
  });
});
