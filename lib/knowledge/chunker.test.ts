import { describe, it, expect, vi } from "vitest";

import {
  chunkLongDocument,
  chunkMarkdown,
  chunkNormativeText,
  prepareNormativeText,
} from "@/lib/knowledge/chunker";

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

// -----------------------------------------------------------------------------
// chunkNormativeText — modo 3 (reglamentos), calibrado contra la estructura
// REAL del reglamento de la FETRI (edición 2026): capítulo "N. TÍTULO",
// artículo "N.M. TÍTULO", ambos en mayúsculas y sin marca Markdown. Los
// fragmentos de texto de estos tests reproducen esa forma, no una inventada.
// -----------------------------------------------------------------------------

describe("chunkNormativeText — artículo corto (el que hoy se borra)", () => {
  it("conserva un artículo de una sola frase (<50 chars), que chunkMarkdown/chunkLongDocument descartarían", () => {
    const reglamento = [
      "2. CONDUCTA DE LOS DEPORTISTAS",
      "",
      "2.1. DEPORTISTAS",
      "",
      "Son deportistas los inscritos.", // 31 chars: bajo el umbral de 50 de los otros dos modos
      "",
      "2.2. RESPONSABILIDAD GENERAL",
      "",
      "a) hacer gala en todo momento de deportividad y juego limpio.",
    ].join("\n");

    const chunks = chunkNormativeText(reglamento);

    const corto = chunks.find((c) => c.heading?.includes("2.1. DEPORTISTAS"));
    expect(corto).toBeDefined();
    expect(corto!.content).toContain("Son deportistas los inscritos.");
    // Confirma que de verdad es un artículo "corto" (la razón de este test).
    expect("Son deportistas los inscritos.".length).toBeLessThan(50);

    // El capítulo Y el artículo viajan juntos en el heading (para que la cita
    // ancle en el artículo, no solo en el capítulo).
    expect(corto!.heading).toBe("2. CONDUCTA DE LOS DEPORTISTAS › 2.1. DEPORTISTAS");
  });

  it("una sección genuinamente vacía (dos cabeceras seguidas sin cuerpo) se descarta CON aviso, nunca en silencio", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const reglamento = [
      "2. CONDUCTA DE LOS DEPORTISTAS", // capítulo sin texto propio: su primera línea ya es el artículo
      "",
      "2.1. DEPORTISTAS",
      "",
      "Son deportistas los inscritos.",
    ].join("\n");

    const chunks = chunkNormativeText(reglamento);

    // El capítulo vacío NO genera un chunk (no hay nada que indexar)...
    expect(chunks.some((c) => c.heading === "2. CONDUCTA DE LOS DEPORTISTAS")).toBe(false);
    // ...pero el descarte queda REGISTRADO, no es un silencio total.
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("2. CONDUCTA DE LOS DEPORTISTAS");
    warn.mockRestore();
  });
});

describe("chunkNormativeText — artículo largo que hay que partir", () => {
  const LETRAS = "abcdefghijklmnopqrs".split(""); // 19 apartados, como el 2.2 real de la FETRI

  function frase(letra: string, i: number): string {
    return `${letra}) Cumplir con la obligación número ${i + 1} de conducta deportiva establecida en este artículo del reglamento de competición.`;
  }

  it("se divide en varios chunks y el NÚMERO DE ARTÍCULO viaja en cada uno", () => {
    const cuerpo = LETRAS.map(frase).join("\n");
    const reglamento = ["2. CONDUCTA DE LOS DEPORTISTAS", "", "2.2. RESPONSABILIDAD GENERAL", "", cuerpo].join(
      "\n",
    );

    const chunks = chunkNormativeText(reglamento, { maxChars: 600, overlapChars: 50 });

    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.heading).toBe("2. CONDUCTA DE LOS DEPORTISTAS › 2.2. RESPONSABILIDAD GENERAL");
      // El heading (con "2.2") también viaja en el CONTENIDO, no solo en el campo heading.
      expect(c.content).toContain("2.2. RESPONSABILIDAD GENERAL");
    }
  });

  it("prefiere cortar ENTRE apartados: ninguna frase de un apartado queda huérfana a medias", () => {
    const cuerpo = LETRAS.map(frase).join("\n");
    const reglamento = ["2.2. RESPONSABILIDAD GENERAL", "", cuerpo].join("\n");

    const chunks = chunkNormativeText(reglamento, { maxChars: 600, overlapChars: 50 });

    // Cada apartado a).. s) debe aparecer COMPLETO (frase entera) en al menos
    // un chunk. Si el corte hubiera caído a media frase, la frase completa no
    // estaría en NINGÚN chunk (solo fragmentos a un lado y otro del corte).
    LETRAS.forEach((letra, i) => {
      const esperado = frase(letra, i);
      expect(chunks.some((c) => c.content.includes(esperado))).toBe(true);
    });
  });
});

describe("chunkNormativeText — numeración anidada tipo 5.3.2", () => {
  it("encadena capítulo › artículo › sub-artículo en el heading, y la cita ancla en el nivel más profundo", () => {
    // Título en MAYÚSCULAS (como los reales de la FETRI) a propósito: con
    // isPlausibleNormativeTitle, un título en frase normal ("Un epígrafe")
    // no pasa el filtro anti-lista-numerada — ver ese comentario para el
    // porqué (calibrado contra "9. 2.30%" y compañía en los dos reglamentos).
    const reglamento = [
      "5. TÍTULO DEL CAPÍTULO CINCO",
      "",
      "5.3. UN ARTÍCULO",
      "",
      "Texto del artículo 5.3 antes de la subdivisión, con longitud suficiente.",
      "",
      "5.3.2. UN SUB-ARTÍCULO ANIDADO",
      "",
      "Contenido específico del sub-artículo anidado con detalle suficiente para la prueba.",
    ].join("\n");

    const chunks = chunkNormativeText(reglamento);

    const anidado = chunks.find((c) => c.content.includes("Contenido específico del sub-artículo"));
    expect(anidado).toBeDefined();
    expect(anidado!.heading).toBe(
      "5. TÍTULO DEL CAPÍTULO CINCO › 5.3. UN ARTÍCULO › 5.3.2. UN SUB-ARTÍCULO ANIDADO",
    );

    // El artículo padre (5.3) conserva su PROPIO texto en un chunk aparte.
    const padre = chunks.find((c) => c.content.includes("antes de la subdivisión"));
    expect(padre?.heading).toBe("5. TÍTULO DEL CAPÍTULO CINCO › 5.3. UN ARTÍCULO");
  });

  it("una hermana al mismo nivel (5.3.3) reemplaza a 5.3.2 sin arrastrarlo", () => {
    const reglamento = [
      "5.3.2. PRIMER SUB-ARTÍCULO",
      "",
      "Contenido del primero, con longitud suficiente para superar cualquier umbral.",
      "",
      "5.3.3. SEGUNDO SUB-ARTÍCULO",
      "",
      "Contenido del segundo, también con longitud suficiente para la prueba.",
    ].join("\n");

    const chunks = chunkNormativeText(reglamento);
    const segundo = chunks.find((c) => c.content.includes("Contenido del segundo"));
    expect(segundo!.heading).toBe("5.3.3. SEGUNDO SUB-ARTÍCULO");
    expect(segundo!.heading).not.toContain("5.3.2");
  });
});

describe("chunkNormativeText — isPlausibleNormativeTitle (filtro anti lista-numerada)", () => {
  it("rechaza una fila de tabla/lista numerada con punto ('9. 2.30%', estilo tabla de premios)", () => {
    const reglamento = [
      "1. INTRODUCCIÓN",
      "",
      "La siguiente tabla reparte el premio en metálico por puesto:",
      "",
      "9. 2.30%",
      "10. 1.90%",
    ].join("\n");
    const chunks = chunkNormativeText(reglamento);
    // Ni "9." ni "10." abren artículo: todo cae en el capítulo 1.
    expect(chunks).toHaveLength(1);
    expect(chunks[0].heading).toBe("1. INTRODUCCIÓN");
    expect(chunks[0].content).toContain("9. 2.30%");
  });

  it("rechaza una entrada de lista de países con punto (mayúscula inicial no basta)", () => {
    const reglamento = [
      "1. INTRODUCCIÓN",
      "",
      "Bombo número 8:",
      "",
      "8 BEL, BRA, CHN, FRA, GBR, GER, ITA, NED, NZL, RUS, SUI",
    ].join("\n");
    const chunks = chunkNormativeText(reglamento);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].content).toContain("BEL, BRA, CHN");
  });

  it("acepta un título real en mayúsculas con una conjunción en minúscula ('y/o', FETRI real)", () => {
    const reglamento = [
      "2. CONDUCTA DE LOS DEPORTISTAS",
      "",
      "2.7. REUNIONES TÉCNICAS y/o CONTROL DE FIRMAS",
      "",
      "Contenido de la reunión técnica con longitud suficiente para la prueba.",
    ].join("\n");
    const chunks = chunkNormativeText(reglamento);
    const art = chunks.find((c) => c.content.includes("Contenido de la reunión"));
    expect(art!.heading).toContain("2.7. REUNIONES TÉCNICAS y/o CONTROL DE FIRMAS");
  });

  it("sin punto (estilo World Triathlon), exige ':' final — rechaza una frase de lista sin ':'", () => {
    const reglamento = [
      "1. INTRODUCTION",
      "",
      "The rules apply as follows:",
      "",
      "2 If the race has to stop no matter where the teams are located on course.",
    ].join("\n");
    const chunks = chunkNormativeText(reglamento);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].content).toContain("If the race has to stop");
  });
});

describe("chunkNormativeText — forma explícita 'Artículo N'", () => {
  it("título corto en la misma línea se anexa al heading", () => {
    const reglamento = ["Art. 16.6 Ámbito de aplicación", "", "Este artículo se aplica a toda competición oficial."].join(
      "\n",
    );
    const chunks = chunkNormativeText(reglamento);
    expect(chunks[0].heading).toBe("Artículo 16.6. Ámbito de aplicación");
  });

  it("sin título separado (estilo estatuto), el cuerpo empieza en la misma línea de \"Artículo N.-\"", () => {
    const reglamento = [
      "Artículo 5.- Los deportistas que incumplan las normas de conducta podrán ser sancionados con arreglo a lo previsto en este reglamento.",
    ].join("\n");
    const chunks = chunkNormativeText(reglamento);
    expect(chunks[0].heading).toBe("Artículo 5");
    expect(chunks[0].content).toContain("Los deportistas que incumplan");
  });
});

describe("chunkNormativeText — falsos positivos que NO debe confundir con un artículo", () => {
  it("un decimal de prosa al principio de línea ('3.8 km…', sin punto final) no abre artículo", () => {
    const reglamento = [
      "2.1. DISTANCIAS",
      "",
      "El segmento de natación mide lo siguiente:",
      "",
      "3.8 km recorre la prueba de larga distancia en su segmento de ciclismo.",
    ].join("\n");
    const chunks = chunkNormativeText(reglamento);
    // Un solo artículo (2.1): "3.8 km…" no es una cabecera nueva.
    expect(chunks.filter((c) => c.heading?.startsWith("2.1")).length).toBe(1);
    expect(chunks[0].content).toContain("3.8 km recorre");
  });

  it("una REMISIÓN en minúscula dentro de la prosa ('el artículo 2.3') no abre artículo nuevo", () => {
    const reglamento = [
      "5.1. INFRACCIONES",
      "",
      "El árbitro sancionará la conducta tal y como se detalla en el artículo 2.3 de este reglamento, sin excepción.",
    ].join("\n");
    const chunks = chunkNormativeText(reglamento);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].heading).toBe("5.1. INFRACCIONES");
    expect(chunks[0].content).toContain("se detalla en el artículo 2.3");
  });

  it("una cabecera NO precedida de línea en blanco no se reconoce como tal", () => {
    const reglamento = ["Texto suelto previo sin blanco.", "2.1. DEPORTISTAS pegado sin separación"].join("\n");
    const chunks = chunkNormativeText(reglamento);
    // Al no reconocerse "2.1. DEPORTISTAS..." como cabecera, todo cae en una
    // única sección sin heading (el documento no abrió ningún capítulo).
    expect(chunks).toHaveLength(1);
    expect(chunks[0].heading).toBeNull();
  });
});

describe("chunkNormativeText — robustez", () => {
  it("devuelve [] para entrada vacía", () => {
    expect(chunkNormativeText("")).toEqual([]);
    expect(chunkNormativeText("   \n\n  ")).toEqual([]);
  });

  it("reconoce cabeceras aunque el documento use saltos de línea CRLF (\\r\\n)", () => {
    // Frecuente al pegar texto copiado en Windows o al convertir un PDF: cada
    // línea, tras el `.split(\"\\n\")` interno, conserva un \"\\r\" colgando.
    const reglamento = [
      "2. CONDUCTA DE LOS DEPORTISTAS",
      "",
      "2.1. DEPORTISTAS",
      "",
      "Son deportistas los inscritos.",
    ].join("\r\n");

    const chunks = chunkNormativeText(reglamento);
    const corto = chunks.find((c) => c.content.includes("Son deportistas los inscritos"));
    expect(corto).toBeDefined();
    // El heading no debe arrastrar un "\r" colgando de la cabecera.
    expect(corto!.heading).toBe("2. CONDUCTA DE LOS DEPORTISTAS › 2.1. DEPORTISTAS");
    expect(corto!.heading).not.toMatch(/\r/);
  });

  it("texto sin ninguna cabecera queda como una sola sección con heading null", () => {
    const chunks = chunkNormativeText("Preámbulo del reglamento sin ningún capítulo ni artículo numerado.");
    expect(chunks).toHaveLength(1);
    expect(chunks[0].heading).toBeNull();
  });
});

// -----------------------------------------------------------------------------
// Hallazgos al validar contra los reglamentos REALES (FETRI + World Triathlon,
// ingesta 2026-08-29): la sangría es inconsistente dentro del MISMO documento,
// y World Triathlon no usa punto tras el número del artículo. Casos añadidos
// tras encontrar y corregir estos dos defectos con los ficheros reales.
// -----------------------------------------------------------------------------

describe("chunkNormativeText — sangría inconsistente (verificado en el documento real)", () => {
  it("reconoce una cabecera sangrada igual que una sin sangrar", () => {
    const reglamento = [
      "2. CONDUCTA DE LOS DEPORTISTAS",
      "",
      "   2.1. DEPORTISTAS", // sangrado 3 espacios, como en el original
      "",
      "Son deportistas los inscritos oficialmente en la prueba.",
      "",
      "2.3. APOYOS O AYUDAS EXTERNAS", // sin sangrar, como en el original
      "",
      "En lo referente a apoyos o ayudas externas.",
    ].join("\n");

    const chunks = chunkNormativeText(reglamento);
    const art21 = chunks.find((c) => c.content.includes("Son deportistas"));
    const art23 = chunks.find((c) => c.content.includes("apoyos o ayudas externas"));

    expect(art21!.heading).toBe("2. CONDUCTA DE LOS DEPORTISTAS › 2.1. DEPORTISTAS");
    expect(art23!.heading).toBe("2. CONDUCTA DE LOS DEPORTISTAS › 2.3. APOYOS O AYUDAS EXTERNAS");
  });
});

describe("chunkNormativeText — forma sin punto tras el número (World Triathlon real: '1.1 Purpose:')", () => {
  it("reconoce el artículo cuando el título empieza en mayúscula, sin punto tras el número", () => {
    const reglamento = [
      "1. INTRODUCTION",
      "",
      "1.1 Purpose:",
      "       a.) World Triathlon is the sole governing body for the sport.",
    ].join("\n");

    const chunks = chunkNormativeText(reglamento);
    const art11 = chunks.find((c) => c.content.includes("sole governing body"));
    expect(art11!.heading).toBe("1. INTRODUCTION › 1.1. Purpose:");
  });

  it("SIGUE rechazando un decimal de prosa en minúscula aunque no tenga punto (no reabre el falso positivo)", () => {
    const reglamento = [
      "1.1 Purpose:",
      "",
      "Se describe el propósito a continuación:",
      "",
      "1.2 km es la distancia mínima permitida en este segmento de la prueba.",
    ].join("\n");

    const chunks = chunkNormativeText(reglamento);
    // Un solo artículo (1.1): "1.2 km…" no abre uno nuevo (arranca en minúscula).
    expect(chunks.filter((c) => c.heading?.startsWith("1.1")).length).toBe(1);
    expect(chunks[0].content).toContain("1.2 km es la distancia");
  });

  it("cuenta las vocales acentuadas (Á/É/Í/Ó/Ú/Ñ) como mayúscula en el ratio de isPlausibleNormativeTitle", () => {
    // Título real-realista todo en mayúsculas CON acentos — si el ratio no
    // reconociera "Á"/"Ó" como mayúscula, contarían como minúscula y el
    // título podría no alcanzar el 0,85 exigido.
    const reglamento = ["1.1. ÁMBITO DE APLICACIÓN", "", "Contenido del artículo con longitud suficiente."].join(
      "\n",
    );
    const chunks = chunkNormativeText(reglamento);
    expect(chunks[0].heading).toBe("1.1. ÁMBITO DE APLICACIÓN");
  });

  it("estilo World Triathlon (sin punto, termina en ':'), acepta inicial acentuada igualmente", () => {
    const reglamento = ["1.1 Ámbito:", "", "Contenido del artículo con longitud suficiente para la prueba."].join(
      "\n",
    );
    const chunks = chunkNormativeText(reglamento);
    expect(chunks[0].heading).toBe("1.1. Ámbito:");
  });
});

describe("chunkNormativeText — apartados con punto antes del paréntesis ('a.)', estilo World Triathlon)", () => {
  it("prefiere cortar entre apartados 'a.)' igual que entre apartados 'a)'", () => {
    const letras = "abcdefghijklmnopqrs".split("");
    const frase = (letra: string, i: number) =>
      `${letra}.) This is obligation number ${i + 1} of athlete conduct established in this rule of the competition regulations.`;
    const cuerpo = letras.map(frase).join("\n");
    const reglamento = ["1.1 Purpose:", "", cuerpo].join("\n");

    const chunks = chunkNormativeText(reglamento, { maxChars: 600, overlapChars: 50 });

    expect(chunks.length).toBeGreaterThan(1);
    letras.forEach((letra, i) => {
      const esperado = frase(letra, i);
      expect(chunks.some((c) => c.content.includes(esperado))).toBe(true);
    });
  });
});

describe("prepareNormativeText — filtra índice y furniture de página, sin depender de un número de línea fijo", () => {
  it("descarta las entradas de índice (título + puntos + página) estén donde estén", () => {
    const doc = [
      "ÍNDICE",
      "",
      "1. INTRODUCCIÓN ......................................................... 7",
      "   1.1. ALCANCE ......................................................... 7",
      "2. CONDUCTA ......................................................... 13",
      "",
      "1. INTRODUCCIÓN",
      "",
      "Texto real de la introducción con longitud suficiente para la prueba.",
    ].join("\n");

    const { text, stats } = prepareNormativeText(doc);
    // 5 y no 3: portada+índice se descarta como TRAMO ÚNICO (de la línea 0 a
    // la última entrada con puntos), así que cuentan también «ÍNDICE» y la
    // línea en blanco — ver `NormativePrepStats.tocLines`.
    expect(stats.tocLines).toBe(5);
    expect(text).not.toMatch(/\.{5,}/); // ni un solo guion-leader sobrevive
    expect(text).not.toContain("ALCANCE ....");

    // Y el troceador, sobre el texto ya limpio, NO produce ningún fantasma.
    const chunks = chunkNormativeText(text);
    expect(chunks.some((c) => c.content.trim() === "1. INTRODUCCIÓN")).toBe(false);
    expect(chunks.some((c) => c.content.includes("Texto real de la introducción"))).toBe(true);
  });

  it("descarta cabecera/pie de página repetido por FRECUENCIA (sin texto de documento hardcodeado)", () => {
    const footer = "Reglamento de Ejemplo — Edición 2026";
    const lines: string[] = [];
    // El footer aparece 25 veces (por encima del umbral) intercalado con
    // contenido real — simula una vez por página a lo largo del documento.
    for (let i = 0; i < 25; i++) {
      lines.push(footer);
      lines.push(`Línea de contenido variable número ${i}.`);
    }
    const doc = lines.join("\n");

    const { text, stats } = prepareNormativeText(doc);
    expect(stats.furnitureLines).toBe(25);
    expect(text).not.toContain(footer);
    // El contenido variable (nunca repetido) se conserva íntegro.
    expect(text).toContain("Línea de contenido variable número 0.");
    expect(text).toContain("Línea de contenido variable número 24.");
  });

  it("NO descarta contenido legítimo que se repite pocas veces (bajo el umbral)", () => {
    const doc = Array(10).fill("Advertencia y corrección.").join("\n"); // 10 < 20 (umbral)
    const { text, stats } = prepareNormativeText(doc);
    expect(stats.furnitureLines).toBe(0);
    expect(text.split("\n").filter((l) => l === "Advertencia y corrección.")).toHaveLength(10);
  });

  it("descarta números de página sueltos ('13' o '9/212'), sin tocar números dentro de una frase", () => {
    const doc = [
      "                                          13",
      "",
      "                                           9/212",
      "",
      "El deportista debe tener 16 años para esta categoría.", // "16" NO está solo en su línea: se conserva
    ].join("\n");

    const { text, stats } = prepareNormativeText(doc);
    expect(stats.pageNumberLines).toBe(2);
    expect(text).toContain("16 años");
  });

  it("sustituye lo descartado por una línea en BLANCO, no lo borra sin más — preserva la frontera de sección", () => {
    // Caso real encontrado ingiriendo World Triathlon: el pie de página cae
    // JUSTO antes de una cabecera, sin línea en blanco entre medias en el
    // original. Si se borrara sin más (en vez de sustituir por blanco), la
    // cabecera quedaría pegada al contenido anterior y NO se reconocería.
    const footer = "Nombre del Reglamento BACK TO CONTENTS";
    const paginas = Array(25)
      .fill(null)
      .map((_, i) => `${footer}\nPárrafo de relleno de la página ${i}.`)
      .join("\n");
    const doc = `${paginas}\n${footer}\n1. INTRODUCTION\n\n1.1 Purpose:\nTexto real del propósito, con longitud suficiente para la prueba.`;

    const { text, stats } = prepareNormativeText(doc);
    expect(stats.furnitureLines).toBeGreaterThanOrEqual(25);

    const chunks = chunkNormativeText(text);
    const intro = chunks.find((c) => c.content.includes("Texto real del propósito"));
    expect(intro).toBeDefined();
    expect(intro!.heading).toBe("1. INTRODUCTION › 1.1. Purpose:");
  });
});
