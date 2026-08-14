/**
 * El Boceto B DENTRO de la rejilla real: los tres modos y el popover.
 *
 * `ladder-preview-boceto-b.test.tsx` prueba la pieza aislada; esto prueba que
 * la hoja la alimenta con la semántica que llega de la query y que los modos
 * que el coach ya tenía siguen significando lo que significaban.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

import { CatalogSheet } from "./catalog-sheet";
import type { CatalogSheetRow } from "@/lib/library/queries";
import type { ProgressionSemantics } from "@/lib/periodization/progression-semantics";

const nav = vi.hoisted(() => ({
  pushSpy: vi.fn(),
  searchParams: new URLSearchParams("type=block&disc=natacion"),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: nav.pushSpy }),
  usePathname: () => "/library",
  useSearchParams: () => nav.searchParams,
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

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

/* -------------------------------------------------------------------------- */
/* Fixtures — celdas reales del catálogo                                       */
/* -------------------------------------------------------------------------- */

function peldano(idx: number, text: string, hardness: number | null, zone_amount?: number) {
  return {
    id: idx,
    idx,
    text,
    source: null, peldano_locked: false,
    hardness,
    density: hardness,
    continuity: hardness,
    pieces: 4,
    recovery_amount: 120,
    zone_amount: zone_amount ?? null,
    measure_unit: "s" as const,
  };
}

/** Nado Z6 · Mant · N10 (block 144): rotación a volumen constante. */
const SEM_ROTACION: ProgressionSemantics = {
  v: 1,
  direccion: "rotacion",
  volumenZona: "constante",
  esqueleto: "~900 m Z6 en 2–3 bloques R=200–300 Z1; combos 25/50/100",
  perilla: "rota combos y por detrás la pieza crece: los 25s se van yendo",
  linealidad: { dureza: 0.75, volumen: 0.52, medidos: 10 },
  confianza: "alta",
  origen: "agente",
  flags: ["deriva_pieza_larga"],
  nota: null,
};

/** Bici Z8 · Mant (blocks 277–286): la dureza medida corre hacia atrás. */
const SEM_CIEGA: ProgressionSemantics = {
  v: 1,
  direccion: "hacia_continuo",
  volumenZona: "creciente",
  esqueleto: 'piezas de 10" al 100% en los diez peldaños',
  perilla: "solo suman repeticiones: 3 → 16; aquí no se funde nada",
  linealidad: { dureza: -0.95, volumen: 0.99, medidos: 10 },
  confianza: "alta",
  origen: "agente",
  flags: ["dureza_ciega"],
  nota: "hardness = pieza/total y la pieza está clavada: cada repe extra la baja",
};

const CON_SEMANTICA: CatalogSheetRow = {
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
    peldano(1, "3x(200Z6 r=100Z1 + 8x50 Z6 C/1')", 0.35),
    peldano(2, "3x(200Z6 r=100Z1 + 4x100Z6 C/1'45)", 0.21),
    peldano(3, "2x(6x150 Z6 r=100Z1)", 0.4),
  ],
  target_volume_meters: 900,
  target_duration_seconds: null,
  zone_volume_seconds: null,
  zone_volume_meters: 900,
  ladder_count: 3,
  family_id: null,
  level_locked: false,
  progression_mechanic: "consolidacion",
  hardness_span: 0.05,
  progression_semantics: SEM_ROTACION,
};

/** La misma familia, un nivel por debajo, SIN semántica (140 celdas así). */
const SIN_SEMANTICA: CatalogSheetRow = {
  ...CON_SEMANTICA,
  id: 143,
  level_n: 9,
  peldanos: [
    peldano(1, "8x500Z4 r=1'", 0.12),
    peldano(2, "4x1000Z4 r=2'", 0.25),
    peldano(3, "4000Z4", 1),
  ],
  progression_semantics: null,
};

/** Bici Z8 mantenimiento: la escalera que la dureza dibuja al revés. */
const CIEGA: CatalogSheetRow = {
  ...CON_SEMANTICA,
  id: 283,
  zone_code: "Z8",
  zone_order: 8,
  level_n: 10,
  peldanos: [
    peldano(1, '3x10" al 100%', 0.256, 30),
    peldano(2, '6x10" al 100%', 0.14, 60),
    peldano(3, '16x10" al 100%', 0.062, 160),
  ],
  progression_semantics: SEM_CIEGA,
};

const ROWS = [CON_SEMANTICA, SIN_SEMANTICA, CIEGA];

/** Los tres modos son botones con estas etiquetas exactas en la barra. */
function setMode(label: string) {
  fireEvent.click(screen.getByText(label));
}

beforeEach(() => {
  nav.pushSpy.mockClear();
  nav.searchParams = new URLSearchParams("type=block&disc=natacion");
  window.localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe("Modo «Progresión completa» = Boceto B", () => {
  it("la celda enseña esqueleto arriba y perilla debajo", () => {
    render(<CatalogSheet rows={ROWS} activeDisc="natacion" />);
    setMode("Progresión completa");
    const esqueletos = screen.getAllByTestId("progression-esqueleto");
    expect(esqueletos.some((e) => e.textContent?.includes("combos 25/50/100"))).toBe(true);
    const perillas = screen.getAllByTestId("progression-perilla");
    expect(perillas.some((p) => p.textContent?.includes("los 25s se van yendo"))).toBe(true);
  });

  it("cada peldaño lleva su barrita y su texto repartido", () => {
    render(<CatalogSheet rows={ROWS} activeDisc="natacion" />);
    setMode("Progresión completa");
    // 3 celdas × 3 peldaños, todas con barra: la forma se lee sin leer.
    expect(screen.getAllByTestId("ladder-bar-1")).toHaveLength(3);
    expect(screen.getAllByTestId("ladder-rung-3")).toHaveLength(3);
  });

  it("la celda SIN semántica no pinta cabecera ni leyenda: cero ruido", () => {
    render(<CatalogSheet rows={ROWS} activeDisc="natacion" />);
    setMode("Progresión completa");
    // Las dos con semántica sí; la tercera no. Nada de "?" ni huecos raros.
    expect(screen.getAllByTestId("progression-header")).toHaveLength(2);
    expect(screen.queryByText("?")).toBeNull();
    // Y su escalera se sigue leyendo entera.
    expect(screen.getByText("4000Z4")).toBeDefined();
  });
});

describe("Modo «Progresión compacta» = una frase", () => {
  it("solo la perilla, sin esqueleto ni peldaños", () => {
    render(<CatalogSheet rows={ROWS} activeDisc="natacion" />);
    setMode("Progresión compacta");
    expect(screen.getAllByTestId("progression-knob-line")).toHaveLength(2);
    expect(screen.queryByTestId("progression-esqueleto")).toBeNull();
    expect(screen.queryByTestId("ladder-rung-1")).toBeNull();
  });

  it("la celda sin semántica mantiene el arco de siempre", () => {
    render(<CatalogSheet rows={ROWS} activeDisc="natacion" />);
    setMode("Progresión compacta");
    expect(screen.getByText("8x500Z4 r=1' → 4000Z4")).toBeDefined();
  });
});

describe("Modo «Sin progresiones» — intacto", () => {
  it("no pinta ni escalera ni semántica", () => {
    render(<CatalogSheet rows={ROWS} activeDisc="natacion" />);
    setMode("Sin progresiones");
    expect(screen.queryByTestId("ladder-preview")).toBeNull();
    expect(screen.queryByTestId("progression-header")).toBeNull();
    expect(screen.queryByTestId("progression-knob-line")).toBeNull();
    // Pero el volumen y el conteo de peldaños siguen ahí.
    expect(screen.getAllByText(/3 peldaños/).length).toBeGreaterThan(0);
  });
});

describe("El popover de peldaños", () => {
  it("abre con esqueleto + perilla ENCIMA de la curva de dureza", () => {
    // En compacto (el modo por defecto) la celda no pinta cabecera, así que la
    // única que aparece al abrir es la del popover.
    render(<CatalogSheet rows={ROWS} activeDisc="natacion" />);
    fireEvent.click(screen.getByLabelText(/Editar Z6 mantenimiento N10/));

    const header = screen.getByTestId("progression-header");
    expect(header.textContent).toContain("combos 25/50/100");
    expect(header.textContent).toContain("los 25s se van yendo");

    // Y la curva que ya existía sigue estando, por debajo.
    const curva = screen.getByTestId("ladder-curve");
    expect(
      header.compareDocumentPosition(curva) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("una celda sin semántica abre el popover igual, sin cabecera", () => {
    render(<CatalogSheet rows={ROWS} activeDisc="natacion" />);
    fireEvent.click(screen.getByLabelText(/Editar Z6 mantenimiento N9/));
    expect(screen.queryByTestId("progression-header")).toBeNull();
    expect(screen.getByTestId("ladder-curve")).toBeDefined();
  });
});

describe("Honestidad en la rejilla — la bici Z8 no dibuja la escalera al revés", () => {
  /** Ancho pintado de la barra `idx` dentro de la celda `cell`. */
  const widthIn = (cell: HTMLElement, idx: number) =>
    Number.parseInt(
      (cell.querySelector(`[data-testid="ladder-bar-${idx}"] > div`) as HTMLElement).style
        .width,
      10,
    );

  it("la barra pasa a medir volumen y lo dice en pantalla", () => {
    render(<CatalogSheet rows={ROWS} activeDisc="natacion" />);
    setMode("Progresión completa");
    const legends = screen.getAllByTestId("ladder-bars-legend");
    expect(legends).toHaveLength(1);
    expect(legends[0]!.textContent).toContain("volumen en zona");
    expect(legends[0]!.textContent).toContain("no la forma");
  });

  it("y así la escalera SUBE, que es lo que de verdad pasa", () => {
    render(<CatalogSheet rows={ROWS} activeDisc="natacion" />);
    setMode("Progresión completa");
    const celda = screen.getByLabelText(/Editar Z8 mantenimiento N10/);
    expect(widthIn(celda, 1)).toBeLessThan(widthIn(celda, 3));
  });

  it("la rotación NO se marca como escalera que baja (bajar es su doctrina)", () => {
    render(<CatalogSheet rows={ROWS} activeDisc="natacion" />);
    setMode("Progresión completa");
    const celda = screen.getByLabelText(/Editar Z6 mantenimiento N10/);
    // El peldaño 2 (0,21) cae respecto al 1 (0,35) y aun así no hay chip.
    expect(celda.querySelector('[data-testid="ladder-chip-baja-2"]')).toBeNull();
  });
});
