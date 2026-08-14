/**
 * Las ALTERNATIVAS COLGADAS en la hoja del catálogo (modelo de la migración
 * 20260804193000, mock aprobado por el coach):
 *
 *  - La celda NO cambia: solo el chip violeta "+N alternativas" (cero ruido
 *    sin colgadas).
 *  - En el popover, cada colgada cuelga INDENTADA de su peldaño semilla con
 *    el tag "generada", [Promocionar] (pide índice destino) y [Descartar].
 *  - La de MÁS volumen que cuadra (±5%) con la celda hermana de otro nivel
 *    lleva el aviso "esto es Nx" y la acción [Llevar a Nx].
 *
 * RTL en jsdom (el navegador de este entorno sirve 0×0 — mismo motivo que
 * catalog-sheet.test.tsx); las server actions van mockeadas.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

import { CatalogSheet } from "./catalog-sheet";
import type { CatalogSheetRow } from "@/lib/library/queries";

const nav = vi.hoisted(() => ({
  pushSpy: vi.fn(),
  searchParams: new URLSearchParams("type=block&disc=natacion"),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: nav.pushSpy }),
  usePathname: () => "/library",
  useSearchParams: () => nav.searchParams,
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

const actions = vi.hoisted(() => ({
  promoteSpy: vi.fn(async () => ({ ok: true as const, data: { displaced_workout_id: null } })),
  discardSpy: vi.fn(async () => ({ ok: true as const })),
  moveSpy: vi.fn(async () => ({ ok: true as const, data: { target_block_id: 90, new_parent_workout_id: 7 } })),
}));

vi.mock("@/app/(app)/library/alternative-actions", () => ({
  promoteAlternative: actions.promoteSpy,
  discardAlternative: actions.discardSpy,
  moveAlternativeToLevel: actions.moveSpy,
}));

function peldano(idx: number, hardness: number | null) {
  return {
    id: idx,
    idx,
    text: `peldaño ${idx}`,
    source: null, peldano_locked: false,
    hardness,
    density: hardness,
    continuity: hardness,
    pieces: 4,
    recovery_amount: 120,
  };
}

/** Celda con 2 colgadas: una del mismo volumen y una que "es N9". */
const N8_CON_COLGADAS: CatalogSheetRow = {
  id: 80,
  zone_code: "Z6",
  zone_order: 6,
  parent_code: "mantenimiento",
  obj_code: "mantenimiento",
  obj_name: "Mantenimiento",
  obj_order: 5,
  level_n: 8,
  name: null,
  description: "24x800Z3 r=25\"Z1",
  peldanos: [peldano(1, 0.05), peldano(2, 0.06), peldano(3, 0.08)],
  colgadas: [
    {
      id: 91,
      parent_workout_id: 1,
      text: "26x750Z3 r=25\"Z1",
      hardness: 0.05,
      zone_amount: 19000, // = su propia celda → sin aviso de nivel
      measure_unit: "m",
      source: "llm_variation",
    },
    {
      id: 92,
      parent_workout_id: 1,
      text: "24x900Z3 r=25\"Z1",
      hardness: 0.06,
      zone_amount: 21600, // cuadra (±5%) con N9 (21.500) → "esto es N9"
      measure_unit: "m",
      source: "llm_variation",
    },
  ],
  target_volume_meters: 19000,
  target_duration_seconds: null,
  zone_volume_seconds: null,
  zone_volume_meters: 19000,
  ladder_count: 3,
  family_id: "fam-1",
  level_locked: false,
  progression_mechanic: "consolidacion",
  hardness_span: 0.4,
};

/** La hermana N9 de la familia — su volumen canónico alimenta el "esto es N9". */
const N9_HERMANA: CatalogSheetRow = {
  ...N8_CON_COLGADAS,
  id: 90,
  level_n: 9,
  peldanos: [peldano(1, 0.1), peldano(2, 0.2)],
  colgadas: [],
  zone_volume_meters: 21500,
  target_volume_meters: 21500,
  ladder_count: 2,
};

const ROWS = [N8_CON_COLGADAS, N9_HERMANA];

beforeEach(() => {
  actions.promoteSpy.mockClear();
  actions.discardSpy.mockClear();
  actions.moveSpy.mockClear();
  nav.searchParams = new URLSearchParams("type=block&disc=natacion");
  window.localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe("CatalogSheet — chip de alternativas en la celda", () => {
  it("la celda con colgadas avisa '+2 alternativas'; la que no tiene, cero ruido", () => {
    render(<CatalogSheet rows={ROWS} activeDisc="natacion" />);
    expect(screen.getByText("+2 alternativas")).toBeDefined();
    // Solo UN chip en toda la hoja: la hermana N9 no tiene colgadas.
    expect(screen.getAllByText(/alternativas?$/)).toHaveLength(1);
  });
});

describe("CatalogSheet — colgadas en el popover de la celda", () => {
  function openEditor() {
    render(<CatalogSheet rows={ROWS} activeDisc="natacion" />);
    fireEvent.click(screen.getByLabelText(/Editar Z6 mantenimiento N8/));
  }

  it("cuelgan de su peldaño semilla: toggle '+2' en el peldaño 1 y filas con tag 'generada'", () => {
    openEditor();
    const toggle = screen.getByTestId("colgadas-toggle-1");
    expect(toggle.textContent).toContain("+2");
    // Expandidas por defecto: las dos filas violetas están.
    expect(screen.getByTestId("colgada-row-91")).toBeDefined();
    expect(screen.getByTestId("colgada-row-92")).toBeDefined();
    expect(screen.getAllByText("generada")).toHaveLength(2);
    // El texto de la alternativa se lee tal cual.
    expect(screen.getByText('26x750Z3 r=25"Z1')).toBeDefined();
  });

  it("el toggle pliega y despliega las colgadas del peldaño", () => {
    openEditor();
    fireEvent.click(screen.getByTestId("colgadas-toggle-1"));
    expect(screen.queryByTestId("colgada-row-91")).toBeNull();
    fireEvent.click(screen.getByTestId("colgadas-toggle-1"));
    expect(screen.getByTestId("colgada-row-91")).toBeDefined();
  });

  it("la de MÁS volumen que cuadra con la hermana lleva 'esto es N9' y [Llevar a N9]; la otra, [Promocionar]", () => {
    openEditor();
    expect(screen.getByText(/esto es N9/)).toBeDefined();
    const row92 = screen.getByTestId("colgada-row-92");
    expect(row92.textContent).toContain("Llevar a N9");
    expect(row92.textContent).not.toContain("Promocionar");
    const row91 = screen.getByTestId("colgada-row-91");
    expect(row91.textContent).toContain("Promocionar");
    expect(row91.textContent).not.toContain("Llevar a");
  });

  it("[Promocionar] pide el índice destino y llama a la action con él", async () => {
    window.prompt = vi.fn(() => "7");
    openEditor();
    fireEvent.click(screen.getByText("↑ Promocionar"));
    await waitFor(() =>
      expect(actions.promoteSpy).toHaveBeenCalledWith({ workout_id: 91, target_index: 7 }),
    );
  });

  it("[Llevar a N9] llama a la action de mover con el bloque destino", async () => {
    openEditor();
    fireEvent.click(screen.getByText("Llevar a N9"));
    await waitFor(() =>
      expect(actions.moveSpy).toHaveBeenCalledWith({ workout_id: 92, target_block_id: 90 }),
    );
  });

  it("[Descartar] confirma y llama a la action de borrar", async () => {
    window.confirm = vi.fn(() => true);
    openEditor();
    const row91 = screen.getByTestId("colgada-row-91");
    fireEvent.click(
      Array.from(row91.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("Descartar"),
      )!,
    );
    await waitFor(() =>
      expect(actions.discardSpy).toHaveBeenCalledWith({ workout_id: 91 }),
    );
  });

  it("sin colgadas, el popover no mete ruido: la hermana N9 no tiene toggle", () => {
    render(<CatalogSheet rows={ROWS} activeDisc="natacion" />);
    fireEvent.click(screen.getByLabelText(/Editar Z6 mantenimiento N9/));
    expect(screen.queryByTestId(/colgadas-toggle/)).toBeNull();
  });
});
