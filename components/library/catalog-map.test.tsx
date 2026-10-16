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
  /**
   * `workouts.measure_unit` de cada peldaño — la unidad que el parser MIDIÓ.
   * Por defecto `"m"`, que es lo que la base guarda para estas filas de nado.
   *
   * No es adorno de fixture: desde el 29-ago la etiqueta de volumen sale de
   * esta columna y no de adivinar entre los cuatro campos numéricos, así que
   * una fila sin ella es una fila SIN unidad medible y el mapa dice «sin
   * medir». Es exactamente lo que pasa en producción con los 27 bloques que no
   * tienen ni un peldaño parseado. `null` aquí sirve para probar ese caso.
   */
  unidad?: "s" | "m" | null;
}): CatalogSheetRow {
  const texts = o.peldanos ?? ["4×100 Z2"];
  const unidad = o.unidad === undefined ? "m" : o.unidad;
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
      measure_unit: unidad,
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

    const tabla = screen.getByRole("table");
    // UNA travesía del árbol en vez de siete: `getByRole(rol, { name })` calcula
    // el nombre accesible de todo el documento en cada llamada, y con 40 celdas
    // (cada una un enlace con texto sr-only) seis llamadas seguidas se comían
    // los 5 s de vitest. Listar las cabeceras una vez comprueba lo mismo y
    // además fija el ORDEN, que antes no se miraba.
    const cabeceras = within(tabla)
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(cabeceras[0]).toBe("Zona");
    expect(cabeceras.slice(1)).toEqual(SCAFFOLD_OBJECTIVES.map((o) => o.short));
    // 8 filas de zona + la cabecera.
    expect(within(tabla).getAllByRole("row")).toHaveLength(9);
    // El eje de nivel ya NO es una columna.
    expect(cabeceras).not.toContain("N10");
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
    expect(within(celda).getByText("1500 m → 3000 m")).toBeTruthy();
    expect(within(celda).getByText("3/10")).toBeTruthy();
  });

  /**
   * LA MENTIRA DE UNIDAD (2026-08-29). El arco salía de una cascada que probaba
   * segundos y LUEGO metros sin mirar la unidad del bloque, así que una celda
   * de nado medida en metros se pintaba en minutos — y dos celdas dibujaban una
   * flecha entre una distancia y un tiempo. Medido: 16 de 55 celdas con
   * contenido lo hacían.
   */
  it("pinta el arco en la unidad que el bloque MIDE, no en la primera que haya", () => {
    render(
      <CatalogMap
        rows={[
          // Los segundos de zona están poblados (valor sintético N×60), pero
          // los peldaños son metros: manda la unidad medida.
          {
            ...row({ level: 1, name: "Mantener velocidad", meters: 75 }),
            zone_volume_seconds: 60,
          },
          {
            ...row({ level: 10, meters: 1150 }),
            zone_volume_seconds: 600,
          },
        ]}
        activeDisc="natacion"
      />,
    );
    const celda = screen.getByRole("link", { name: /Mantener velocidad/ });
    expect(within(celda).getByText("75 m → 1150 m")).toBeTruthy();
    expect(within(celda).queryByText("1' → 10'")).toBeNull();
  });

  it("dice «sin medir» cuando ningún nivel tiene unidad medida, en vez de inventarla", () => {
    render(
      <CatalogMap
        rows={[
          // Los 26 cascarones de natación·Z5: sin un peldaño parseado, pero con
          // `zone_volume_seconds` poblado. Antes pintaban «12' → 30'».
          {
            ...row({ level: 1, name: "Cascarón", unidad: null }),
            zone_volume_seconds: 720,
            target_duration_seconds: 720,
          },
          {
            ...row({ level: 10, unidad: null }),
            zone_volume_seconds: 1800,
            target_duration_seconds: 1800,
          },
        ]}
        activeDisc="natacion"
      />,
    );
    const celda = screen.getByRole("link", { name: /Cascarón/ });
    expect(within(celda).getByText("sin medir")).toBeTruthy();
    expect(within(celda).queryByText("12' → 30'")).toBeNull();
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
    // Acotado a la TABLA: los 3 botones del filtro de origen también son
    // enlaces y viven fuera de ella. Las 40 coordenadas siguen siendo 40.
    const vacias = within(screen.getByRole("table")).getAllByRole("link");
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
  it("una celda con source NULL se cuenta como propuesta, sin tono de problema", () => {
    // El estado REAL de la BD hoy: 3.064 filas con `source` NULL. Su decisión
    // del 2026-08-16: nada de dueños ni de acusaciones. «No lo escribí yo» y
    // «no consta» son lo mismo para su trabajo, y ninguno es un problema.
    render(
      <CatalogMap
        rows={[row({ level: 5, peldanos: ["4x100 Z2", "5x100 Z2"], sources: [null, null] })]}
        activeDisc="natacion"
      />,
    );
    const aviso = screen.getByText(/propuest[oa]s? por la IA/);
    expect(aviso).toBeTruthy();
    // Sin tono de problema: no es un defecto, es en qué punto está la celda.
    expect(aviso.className).not.toContain("text-red-700");
    expect(aviso.className).not.toContain("text-amber-700");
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

  it("lo generado cuenta como propuesto; lo aprobado (guardado tal cual) es suyo", () => {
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
    const aviso = screen.getByText(/1 propuesto por la IA/);
    expect(aviso).toBeTruthy();
    // Ya no va en ámbar: que la IA lo haya propuesto no es una advertencia.
    expect(aviso.className).toContain("text-muted-foreground");
  });
});

/* -------------------------------------------------------------------------- */
/* El doble conteo de `unknown` — 22 peldaños que se pintaban como 44          */
/* -------------------------------------------------------------------------- */

describe("CatalogMap — los «sin determinar» se cuentan UNA vez", () => {
  it("11 peldaños sin determinar son 11 propuestos, no 22", () => {
    // `buildCatalogMap` incrementa `notCoach` para todo lo que no es suyo, y un
    // `unknown` no es suyo — así que `unknown` es un SUBCONJUNTO de `notCoach`.
    // La vista sumaba `notCoach + unknown` y pintaba el doble. Es exactamente lo
    // que pasa hoy en natación·Z4, la única coordenada del catálogo con los 22
    // peldaños `unknown` (11 + 11, repartidos en dos objetivos).
    const once = Array.from({ length: 11 }, (_, i) => `serie ${i}`);
    render(
      <CatalogMap
        rows={[
          row({
            level: 5,
            name: "Sin determinar",
            peldanos: once,
            sources: once.map(() => "unknown"),
          }),
        ]}
        activeDisc="natacion"
      />,
    );
    // Todos son propuestos → la frase corta, sin número.
    expect(screen.getByText("propuesto por la IA")).toBeTruthy();
    expect(screen.queryByText(/22 propuestos/)).toBeNull();
  });

  it("con mezcla, el número y el denominador cuadran", () => {
    render(
      <CatalogMap
        rows={[
          row({
            level: 5,
            name: "Mezclada",
            peldanos: ["a", "b", "c", "d"],
            sources: [
              "coach_authored",
              "coach_imported",
              "unknown",
              "machine_generated",
            ],
          }),
        ]}
        activeDisc="natacion"
      />,
    );
    const aviso = screen.getByText("2 propuestos por la IA");
    // El `title` decía «3 de 4» con el doble conteo. 2 de 4 es lo cierto.
    expect(aviso.getAttribute("title")).toContain("2 de 4 peldaños");
  });
});

/* -------------------------------------------------------------------------- */
/* Lo que la casilla enseña: SU notación, y no la coordenada otra vez          */
/* -------------------------------------------------------------------------- */

describe("CatalogMap — la casilla enseña la notación del entrenador", () => {
  it("pinta el arco de la matriz del canónico", () => {
    render(
      <CatalogMap
        activeDisc="natacion"
        rows={[
          row({
            zone: "Z6",
            level: 10,
            peldanos: ['14x50/30" Z6', '10x75/45" Z6', '7x200/90"Z6'],
            meters: 700,
          }),
        ]}
      />,
    );
    expect(screen.getByText('14x50/30" Z6 → 7x200/90"Z6')).toBeTruthy();
  });

  it("NO pinta el nombre autogenerado: la fila y la columna ya lo dicen", () => {
    // `Z6 · desarrollo_activar · N10` es la coordenada disfrazada de nombre, y
    // era la línea MÁS ALTA de la casilla — la que fijaba el alto de la fila
    // entera. 336 de los 502 bloques no tienen nombre real.
    render(
      <CatalogMap
        activeDisc="natacion"
        rows={[
          row({
            zone: "Z6",
            level: 10,
            name: `Z6 · ${ACTIVAR} · N10`,
            peldanos: ["800 Z6"],
            meters: 800,
          }),
        ]}
      />,
    );
    expect(screen.queryByText(/desarrollo_/)).toBeNull();
    expect(screen.getByText("800 Z6")).toBeTruthy();
  });

  it("el nombre REAL sí se conserva, en la cola de estado", () => {
    render(
      <CatalogMap
        activeDisc="natacion"
        rows={[
          row({
            zone: "Z1",
            level: 10,
            name: "Natación suave (recuperación)",
            peldanos: ["3000m continuo Z1"],
            meters: 3000,
          }),
        ]}
      />,
    );
    expect(screen.getByText("Natación suave (recuperación)")).toBeTruthy();
  });

  it("con la escalera completa el `10/10` se calla — la barra ya lo dice", () => {
    const filas = Array.from({ length: 10 }, (_, i) =>
      row({ zone: "Z7", level: i + 1, peldanos: ["400 Z7"], meters: 400 }),
    );
    render(<CatalogMap activeDisc="natacion" rows={filas} />);
    expect(screen.queryByText("10/10")).toBeNull();
    // Y con huecos sí se dice, que es cuando hay algo que mirar.
    expect(screen.getAllByLabelText(/Los 10 niveles completos/).length).toBe(1);
  });
});
