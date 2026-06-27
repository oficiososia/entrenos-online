import { describe, it, expect } from "vitest";

import { chunkLongDocument, chunkMarkdown } from "@/lib/knowledge/chunker";

describe("chunkLongDocument — jerarquía de encabezados", () => {
  it("acumula la ruta H1 › H2 › H3 en el heading", () => {
    const md = [
      "# Capítulo 3",
      "Intro del capítulo que debe ser lo bastante larga para superar el mínimo de 50 caracteres.",
      "",
      "## Umbral",
      "Sección de umbral con texto suficiente para pasar el filtro de tamaño mínimo de chunk.",
      "",
      "### Test de 30'",
      "Protocolo del test de treinta minutos descrito con detalle para superar el umbral mínimo.",
    ].join("\n");

    const chunks = chunkLongDocument(md);
    const headings = chunks.map((c) => c.heading);

    expect(headings).toContain("Capítulo 3");
    expect(headings).toContain("Capítulo 3 › Umbral");
    expect(headings).toContain("Capítulo 3 › Umbral › Test de 30'");
  });

  it("resetea niveles inferiores al abrir un nuevo H1/H2", () => {
    const md = [
      "# Cap 1",
      "Texto del primer capítulo lo bastante largo como para pasar el umbral mínimo de caracteres.",
      "## Sub A",
      "Contenido de la subsección A con longitud más que suficiente para no ser descartado.",
      "# Cap 2",
      "Texto del segundo capítulo, igualmente largo para superar el filtro de tamaño mínimo.",
    ].join("\n");

    const chunks = chunkLongDocument(md);
    const cap2 = chunks.find((c) => c.content.includes("segundo capítulo"));
    // Al abrir Cap 2, la subsección A previa no debe contaminar el heading.
    expect(cap2?.heading).toBe("Cap 2");
  });

  it("prefija el contenido del chunk con el heading acumulado", () => {
    const md = [
      "# Libro",
      "## Zona 2",
      "Descripción de la zona 2 con la longitud necesaria para superar el mínimo de cincuenta.",
    ].join("\n");

    const [chunk] = chunkLongDocument(md);
    expect(chunk.content.startsWith("Libro › Zona 2\n\n")).toBe(true);
  });
});

describe("chunkLongDocument — secciones largas", () => {
  it("subdivide una sección que excede el límite en varios chunks con solape", () => {
    const para = "Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor. ";
    const longBody = para.repeat(120); // ~9000 chars >> 3000
    const md = `# Capítulo largo\n\n## Sección densa\n\n${longBody}`;

    const chunks = chunkLongDocument(md, { maxChars: 3000, overlapChars: 250 });

    expect(chunks.length).toBeGreaterThan(2);
    // Todos mantienen el heading de la sección.
    for (const c of chunks) {
      expect(c.heading).toBe("Capítulo largo › Sección densa");
    }
    // chunkIndex es contiguo y empieza en 0.
    expect(chunks.map((c) => c.chunkIndex)).toEqual(
      chunks.map((_, i) => i),
    );
  });

  it("ningún chunk supera holgadamente el límite de caracteres", () => {
    const para = "Texto de relleno para una sección muy larga del libro de entrenamiento. ";
    const md = `## Sección\n\n${para.repeat(200)}`;
    const maxChars = 2000;

    const chunks = chunkLongDocument(md, { maxChars, overlapChars: 200 });

    for (const c of chunks) {
      // El heading se antepone, así que damos un margen razonable.
      expect(c.content.length).toBeLessThanOrEqual(maxChars + 100);
    }
  });

  it("corta en frontera de párrafo cuando es posible", () => {
    // Dos párrafos: el corte debería caer en el doble salto de línea.
    const p1 = "A".repeat(1800);
    const p2 = "B".repeat(1800);
    const md = `## S\n\n${p1}\n\n${p2}`;

    const chunks = chunkLongDocument(md, { maxChars: 2200, overlapChars: 100 });
    // El primer chunk debe terminar en el bloque de A (no mezclar B antes del corte).
    expect(chunks[0].content.includes("B")).toBe(false);
  });
});

describe("chunkLongDocument — robustez", () => {
  it("ignora secciones triviales (<50 chars)", () => {
    const md = "# Cap\n\n## Vacía\n\ncorto\n\n## Buena\n\n" + "X".repeat(80);
    const chunks = chunkLongDocument(md);
    expect(chunks.some((c) => c.heading === "Cap › Vacía")).toBe(false);
    expect(chunks.some((c) => c.heading === "Cap › Buena")).toBe(true);
  });

  it("devuelve [] para entrada vacía", () => {
    expect(chunkLongDocument("")).toEqual([]);
    expect(chunkLongDocument("   \n\n  ")).toEqual([]);
  });

  it("trata texto sin encabezados como una sección con heading null", () => {
    const md = "Este es un libro sin ningún encabezado pero con texto suficiente para indexar.";
    const chunks = chunkLongDocument(md);
    expect(chunks.length).toBe(1);
    expect(chunks[0].heading).toBeNull();
  });
});

describe("chunkMarkdown — sin regresión", () => {
  it("sigue troceando por H2/H3 como antes", () => {
    const md = "## A\n\n" + "x".repeat(80) + "\n\n## B\n\n" + "y".repeat(80);
    const chunks = chunkMarkdown(md);
    expect(chunks.map((c) => c.heading)).toEqual(["A", "B"]);
  });
});
