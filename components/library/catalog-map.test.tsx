import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";

import { CatalogMap } from "@/components/library/catalog-map";
import { SCAFFOLD_OBJECTIVES } from "@/lib/library/catalog-scaffold";
import type { CatalogSheetRow } from "@/lib/library/queries";

const ACTIVAR = SCAFFOLD_OBJECTIVES[0]!.code;

function row(o: {
  zone?: string;
  obj?: string;
  level: number;
  name?: string | null;
  peldanos?: string[];
  sources?: Array<string | null>;
  meters?: number | null;
}): CatalogSheetRow {
  const texts = o.peldanos ?? ["4×100 Z2"];
  return {
    id: o.level * 100,
    zone_code: o.zone ?? "Z2",
    zone_order: 2,
    parent_code: "desarrollo",
    obj_code: o.obj ?? ACTIVAR,
    obj_name: "Activar y recuperar",
    obj_order: 1,
    level_n: o.level,
    name: o.name ?? null,
    description: texts[0] ?? null,
    peldanos: texts.map((text, i) => ({
      id: i + 1,
      idx: i + 1,
      text,
      source: o.sources ? (o.sources[i] ?? null) : "coach_authored",
      peldano_locked: false,
    })),
    colgadas: [],
    target_volume_meters: o.meters ?? null,
    target_duration_seconds: null,
    zone_volume_seconds: null,
    zone_volume_meters: o.meters ?? null,
    ladder_count: texts.length,
    family_id: null,
    level_locked: false,
    progression_mechanic: null,
    hardness_span: null,
  } as unknown as CatalogSheetRow;
}

describe("CatalogMap — la rejilla zona × objetivo", () => {
  it("pinta las 8 zonas y los 5 objetivos, no los 10 niveles", () => {
    render(<CatalogMap rows={[]} activeDisc="natacion" />);

    expect(screen.getByRole("table")).toBeTruthy();
    for (const obj of SCAFFOLD_OBJECTIVES) {
      expect(screen.getByRole("columnheader", { name: obj.short })).toBeTruthy();
    }
    // 8 filas de zona + la cabecera.
    expect(screen.getAllByRole("row")).toHaveLength(9);
    // El eje de nivel ya NO es una columna.
    expect(screen.queryByRole("columnheader", { name: "N10" })).toBeNull();
  });

  it("cada celda enlaza con la pantalla de su coordenada", () => {
    render(
      <CatalogMap
        rows={[row({ level: 10, name: "Activación larga", meters: 3000 })]}
        activeDisc="natacion"
      />,
    );
    const enlace = screen.getByRole("link", { name: /Activación larga/ });
    expect(enlace.getAttribute("href")).toBe(`/library/celda/natacion/Z2/${ACTIVAR}`);
  });

  it("la celda enseña nombre, arco de volumen y cobertura de la escalera", () => {
    render(
      <CatalogMap
        rows={[
          row({ level: 1, name: "Activación larga", meters: 1500 }),
          row({ level: 2, meters: 1700 }),
          row({ level: 10, meters: 3000 }),
        ]}
        activeDisc="natacion"
      />,
    );
    const celda = screen.getByRole("link", { name: /Activación larga/ });
    expect(within(celda).getByText("1500m → 3000m")).toBeTruthy();
    expect(within(celda).getByText("3/10")).toBeTruthy();
  });

  it("dice DÓNDE faltan peldaños, no solo cuántos", () => {
    render(
      <CatalogMap
        rows={[row({ level: 4 }), row({ level: 5 }), row({ level: 6 })]}
        activeDisc="natacion"
      />,
    );
    expect(
      screen.getByLabelText("3 de 10 niveles · faltan N1–N3 · N7–N10"),
    ).toBeTruthy();
  });

  it("una celda vacía sigue siendo una coordenada abrible", () => {
    render(<CatalogMap rows={[]} activeDisc="ciclismo" />);
    const vacias = screen.getAllByRole("link");
    expect(vacias).toHaveLength(40);
    expect(vacias[0]!.getAttribute("href")).toBe(`/library/celda/ciclismo/Z1/${ACTIVAR}`);
  });

  it("los dos contadores conviven: coordenadas y niveles", () => {
    render(
      <CatalogMap
        rows={[row({ level: 1 }), row({ level: 2 })]}
        activeDisc="natacion"
      />,
    );
    expect(screen.getByText("1/40")).toBeTruthy();
    expect(screen.getByText("2/400")).toBeTruthy();
  });

  it("avisa de la escalera que no progresa", () => {
    render(
      <CatalogMap
        rows={[row({ level: 1, name: "Plana", peldanos: ["4×100 Z2"] })]}
        activeDisc="natacion"
      />,
    );
    expect(screen.getByText("sin variantes")).toBeTruthy();
  });

  it("distingue «no hay peldaños» de «los peldaños se repiten»", () => {
    // 20 peldaños repartidos en 2 niveles, todos con el mismo texto: plano,
    // pero decir "sin variantes" junto a "20 peldaños" se lee como una
    // contradicción. Son dos averías distintas y se nombran distinto.
    const repetidos = Array.from({ length: 10 }, () => "4×100 Z2");
    render(
      <CatalogMap
        rows={[
          row({ level: 1, name: "Repetida", peldanos: repetidos }),
          row({ level: 2, peldanos: repetidos }),
        ]}
        activeDisc="natacion"
      />,
    );
    expect(screen.getByText("peldaños repetidos")).toBeTruthy();
    expect(screen.getByText("20 peldaños")).toBeTruthy();
    expect(screen.queryByText("sin variantes")).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Procedencia — lo que el entrenador VE                                       */
/* -------------------------------------------------------------------------- */

describe("CatalogMap — la procedencia se pinta", () => {
  it("una celda con source NULL avisa «sin procedencia», en rojo", () => {
    // El estado REAL de la BD hoy: 3.064 filas con `source` NULL. Antes del
    // cambio, esas celdas se pintaban idénticas a las suyas.
    render(
      <CatalogMap
        rows={[row({ level: 5, peldanos: ["4x100 Z2", "5x100 Z2"], sources: [null, null] })]}
        activeDisc="natacion"
      />,
    );
    const aviso = screen.getByText("sin procedencia");
    expect(aviso).toBeTruthy();
    expect(aviso.className).toContain("text-red-700");
  });

  it("una celda enteramente suya NO pinta ningún aviso de procedencia", () => {
    render(
      <CatalogMap
        rows={[row({ level: 5, peldanos: ["4x100 Z2", "5x100 Z2"], sources: ["coach_authored", "coach_imported"] })]}
        activeDisc="natacion"
      />,
    );
    expect(screen.queryByText(/sin procedencia/)).toBeNull();
    expect(screen.queryByText(/no es tuyo/)).toBeNull();
  });

  it("lo generado y lo aprobado avisan «no es tuyo», en ámbar", () => {
    render(
      <CatalogMap
        rows={[
          row({
            level: 5,
            peldanos: ["a", "b", "c"],
            sources: ["coach_authored", "machine_generated", "coach_approved"],
          }),
        ]}
        activeDisc="natacion"
      />,
    );
    const aviso = screen.getByText("2 no es tuyo");
    expect(aviso).toBeTruthy();
    expect(aviso.className).toContain("text-amber-700");
  });
});
