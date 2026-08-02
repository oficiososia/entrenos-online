import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

import { CatalogHeatmap } from "./catalog-heatmap";
import { LADDER_HEALTH_TOKENS } from "./ladder-health-tokens";
import { LADDER_HEALTH_ORDER } from "@/lib/library/ladder-health";
import type { CatalogSheetRow } from "@/lib/library/queries";

afterEach(cleanup);

/** Fila del catálogo con lo mínimo que mira el mapa. */
function sheetRow(over: Partial<CatalogSheetRow> & Pick<CatalogSheetRow, "zone_code" | "obj_code" | "level_n">): CatalogSheetRow {
  return {
    id: 1,
    zone_order: 1,
    parent_code: "desarrollo",
    obj_name: "Desarrollo",
    obj_order: 1,
    name: null,
    description: null,
    peldanos: [],
    target_volume_meters: null,
    target_duration_seconds: null,
    zone_volume_seconds: null,
    zone_volume_meters: null,
    ladder_count: 0,
    family_id: null,
    level_locked: false,
    progression_mechanic: null,
    hardness_span: null,
    ...over,
  };
}

function peldanos(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    idx: i + 1,
    text: `peldaño ${i + 1}`,
    peldano_locked: false,
    hardness: null,
    density: null,
    continuity: null,
    pieces: null,
    recovery_amount: null,
  }));
}

/** Una coordenada sana, una plana y una sin escalera. El resto, vacías. */
const ROWS: CatalogSheetRow[] = [
  sheetRow({
    zone_code: "Z6",
    obj_code: "mantenimiento",
    level_n: 10,
    peldanos: peldanos(10),
    progression_mechanic: "consolidacion",
    hardness_span: 0.418,
  }),
  sheetRow({
    zone_code: "Z8",
    obj_code: "mantenimiento",
    level_n: 5,
    peldanos: peldanos(3),
    progression_mechanic: "plana",
    hardness_span: 0,
  }),
  sheetRow({
    zone_code: "Z1",
    obj_code: "desarrollo_activar",
    level_n: 1,
    peldanos: peldanos(1),
    progression_mechanic: null,
    hardness_span: null,
  }),
];

const noop = () => {};

describe("CatalogHeatmap — pinta SALUD, no relleno", () => {
  it("las 400 coordenadas están, existan o no en BD", () => {
    render(<CatalogHeatmap rows={ROWS} onSelectCell={noop} />);
    const cells = screen.getAllByRole("button");
    expect(cells).toHaveLength(400);
  });

  it("una escalera que progresa sale verde y enseña su recorrido", () => {
    render(<CatalogHeatmap rows={ROWS} onSelectCell={noop} />);
    const cell = screen.getByTestId("heat-Z6__mantenimiento__10");
    expect(cell.getAttribute("data-health")).toBe("sana");
    expect(cell.textContent).toBe(".42");
    expect(cell.className).toContain("emerald");
  });

  it("una escalera plana sale roja aunque la celda esté llena", () => {
    render(<CatalogHeatmap rows={ROWS} onSelectCell={noop} />);
    const cell = screen.getByTestId("heat-Z8__mantenimiento__5");
    expect(cell.getAttribute("data-health")).toBe("plana");
    expect(cell.className).toContain("red");
    // Tiene 3 peldaños: el relleno NO la salva.
    expect(cell.getAttribute("aria-label")).toContain("Plana");
  });

  it("una celda con un único peldaño es 'sin escalera', no 'vacía'", () => {
    render(<CatalogHeatmap rows={ROWS} onSelectCell={noop} />);
    const cell = screen.getByTestId("heat-Z1__desarrollo_activar__1");
    expect(cell.getAttribute("data-health")).toBe("plana");
    expect(cell.textContent).toBe("?");
    expect(cell.getAttribute("aria-label")).toContain("Sin escalera");
  });

  it("una coordenada sin bloque está VACÍA (gris), no rota", () => {
    render(<CatalogHeatmap rows={ROWS} onSelectCell={noop} />);
    const cell = screen.getByTestId("heat-Z4__desarrollo_progresion__7");
    expect(cell.getAttribute("data-health")).toBe("vacia");
    expect(cell.textContent).toBe("—");
  });
});

describe("CatalogHeatmap — la información no depende del color", () => {
  it("cada celda lleva su veredicto en texto para el lector de pantalla", () => {
    render(<CatalogHeatmap rows={ROWS} onSelectCell={noop} />);
    const cell = screen.getByTestId("heat-Z6__mantenimiento__10");
    const label = cell.getAttribute("aria-label")!;
    expect(label).toContain("Z6");
    expect(label).toContain("N10");
    expect(label).toContain("Progresa");
    expect(cell.getAttribute("title")).toBe(label);
  });

  it("y su recorrido dibujado como número dentro de la celda", () => {
    render(<CatalogHeatmap rows={ROWS} onSelectCell={noop} />);
    expect(screen.getByTestId("heat-Z8__mantenimiento__5").textContent).toBe("0");
  });
});

describe("CatalogHeatmap — leyenda y conteo", () => {
  it("los cuatro estados aparecen SIEMPRE, con su conteo y su porcentaje", () => {
    render(<CatalogHeatmap rows={ROWS} onSelectCell={noop} />);
    const legend = screen.getByLabelText("Leyenda del mapa de salud");
    for (const health of LADDER_HEALTH_ORDER) {
      expect(legend.textContent).toContain(LADDER_HEALTH_TOKENS[health].label);
    }
    // 1 sana · 0 flojas · 2 planas · 397 vacías de 400.
    expect(legend.textContent).toContain("1 · 0%");
    expect(legend.textContent).toContain("2 · 1%");
    expect(legend.textContent).toContain("397 · 99%");
  });

  it("el conteo cuadra con las celdas pintadas", () => {
    render(<CatalogHeatmap rows={ROWS} onSelectCell={noop} />);
    const byHealth = screen
      .getAllByRole("button")
      .reduce<Record<string, number>>((acc, el) => {
        const h = el.getAttribute("data-health")!;
        acc[h] = (acc[h] ?? 0) + 1;
        return acc;
      }, {});
    expect(byHealth).toEqual({ sana: 1, plana: 2, vacia: 397 });
  });
});

describe("CatalogHeatmap — no duplica navegación", () => {
  it("un clic devuelve la coordenada para abrirla en la rejilla", () => {
    const onSelectCell = vi.fn();
    render(<CatalogHeatmap rows={ROWS} onSelectCell={onSelectCell} />);
    fireEvent.click(screen.getByTestId("heat-Z6__mantenimiento__10"));
    expect(onSelectCell).toHaveBeenCalledWith({
      zone: "Z6",
      objCode: "mantenimiento",
      level: 10,
    });
  });

  it("también las vacías: es el camino para empezar a rellenarlas", () => {
    const onSelectCell = vi.fn();
    render(<CatalogHeatmap rows={ROWS} onSelectCell={onSelectCell} />);
    fireEvent.click(screen.getByTestId("heat-Z3__desarrollo_habilidad__2"));
    expect(onSelectCell).toHaveBeenCalledWith({
      zone: "Z3",
      objCode: "desarrollo_habilidad",
      level: 2,
    });
  });
});

describe("LADDER_HEALTH_TOKENS — modo oscuro incluido", () => {
  it("los cuatro estados tienen token de celda y de leyenda", () => {
    for (const health of LADDER_HEALTH_ORDER) {
      const token = LADDER_HEALTH_TOKENS[health];
      expect(token.label.length).toBeGreaterThan(0);
      expect(token.cell.length).toBeGreaterThan(0);
      expect(token.swatch.length).toBeGreaterThan(0);
    }
  });

  it("los tres estados de color declaran su pareja de oscuro (la app se usa en oscuro)", () => {
    // `vacia` va con tokens semánticos (`muted`), que ya cambian solos.
    for (const health of ["sana", "floja", "plana"] as const) {
      expect(LADDER_HEALTH_TOKENS[health].cell).toContain("dark:bg-");
      expect(LADDER_HEALTH_TOKENS[health].cell).toContain("dark:text-");
      expect(LADDER_HEALTH_TOKENS[health].swatch).toContain("dark:bg-");
    }
  });

  it("no se recicla la paleta de ZONA: en esta hoja el color ya significa zona", () => {
    for (const health of LADDER_HEALTH_ORDER) {
      expect(LADDER_HEALTH_TOKENS[health].cell).not.toContain("zone-");
      expect(LADDER_HEALTH_TOKENS[health].swatch).not.toContain("zone-");
    }
  });
});
