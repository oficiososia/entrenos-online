/**
 * TUS PELDAÑOS, con peldaños REALES de su biblioteca.
 *
 * Los cuatro `structure` de aquí abajo están copiados tal cual de la base
 * (`scripts/eval/_escalera-fixtures.ts` (archivo 2026-10-11-scripts-versionados) los vuelca). No son inventados: cada uno
 * representa una de las formas que se midieron sobre los 3.416 peldaños.
 *
 * OJO AL NOMBRE. Esta tabla era «la escalera de progresión» y dejó de serlo el
 * 2026-08-20: la escalera se fue («la escalera ya está dentro de la rejilla») y
 * lo que queda es el REGISTRO de su texto. Los `describe` de abajo siguen
 * hablando de columnas y de peldaños porque eso no cambió; lo que cambió es de
 * quién es la pantalla, y los dos últimos bloques son los que lo vigilan.
 */

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { measureHardness } from "@/lib/workouts/hardness";
import type { WorkoutStructure } from "@/lib/workouts/structure";

import {
  BlockLadderView,
  coachNotation,
  cuentasEnJuego,
  esConstante,
  knownTotalDistance,
  knownTotalDuration,
  puedeHeredarLaZonaDeLaCelda,
  zonasDeTrabajo,
  zonasEscritasEnConflicto,
  type LadderRung,
} from "./block-ladder-view";

afterEach(cleanup);

/* -------------------------------------------------------------------------- */
/* Peldaños reales                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Bloque 69, peldaño 1 — EL CASO QUE ABRIÓ ESTO. 3.200 m de natación medidos
 * por distancia; los únicos `duration_s` del árbol son los `r=10"` de la
 * primera serie. La tabla ponía «1 min».
 */
const NADO_POR_DISTANCIA: LadderRung = {
  id: 327,
  variation_index: 1,
  description: '4x50/10" + 6x200/100Z1 + 12x75/25 Z1 (95%RZ6)',
  structure_status: "partial",
  structure: {
    version: 1,
    steps: [
      {
        reps: 4,
        type: "repeat",
        children: [
          { type: "interval", distance_m: 50 },
          { type: "rest", duration_s: 10 },
        ],
      },
      {
        reps: 6,
        type: "repeat",
        children: [
          { note: "95%R", type: "interval", target: { zone: "Z6" }, distance_m: 200 },
          { type: "rest", target: { zone: "Z1" }, distance_m: 100 },
        ],
      },
      {
        reps: 12,
        type: "repeat",
        children: [
          { note: "95%R", type: "interval", target: { zone: "Z6" }, distance_m: 75 },
          { type: "rest", target: { zone: "Z1" }, distance_m: 25 },
        ],
      },
    ],
  },
};

/** Bloque 165, peldaño 3 — ciclismo, TODO cronometrado. 2×4×(30"+1') + 3' = 15 min. */
const BICI_CRONOMETRADA: LadderRung = {
  id: 661,
  variation_index: 3,
  description: '2x4x30" PZ6 cuesta 3-4% r’=1’ PZ2 R’=3’ Z1',
  structure_status: "parsed",
  structure: {
    version: 1,
    steps: [
      {
        reps: 2,
        type: "repeat",
        children: [
          {
            reps: 4,
            type: "repeat",
            children: [
              {
                type: "interval",
                target: { zone: "Z6", metric: "power", modifier: "cuesta 3-4%" },
                duration_s: 30,
              },
              { type: "rest", target: { zone: "Z2", metric: "power" }, duration_s: 60 },
            ],
          },
        ],
      },
      { type: "rest", target: { zone: "Z1" }, duration_s: 180 },
    ],
  },
};

/**
 * Bloque 175, peldaño 1 — esfuerzos por DISTANCIA con descansos CRONOMETRADOS.
 * La asimetría en persona: los metros se saben (1.800), la duración no.
 */
const NADO_CON_DESCANSOS_EN_TIEMPO: LadderRung = {
  id: 1365,
  variation_index: 1,
  description: '3x(3x200Z6 r=30"Z1)R=5’Z1',
  structure_status: "parsed",
  structure: {
    version: 1,
    steps: [
      {
        reps: 3,
        type: "repeat",
        children: [
          {
            reps: 3,
            type: "repeat",
            children: [
              { type: "interval", target: { zone: "Z6" }, distance_m: 200 },
              { type: "rest", target: { zone: "Z1" }, duration_s: 30 },
            ],
          },
          { type: "rest", target: { zone: "Z1" }, duration_s: 300 },
        ],
      },
    ],
  },
};

/**
 * Bloque 175, peldaño 5 — el caso raro (10 de 3.416): un ESFUERZO cronometrado
 * (`5’Z1`) entre esfuerzos por distancia. Sus metros no se pueden contar.
 */
const NADO_CON_ESFUERZO_EN_TIEMPO: LadderRung = {
  id: 1401,
  variation_index: 5,
  description: '4x200Z6 r=30";5’Z1 + 3x300Z6 r=1’Z1',
  structure_status: "parsed",
  structure: {
    version: 1,
    steps: [
      {
        reps: 4,
        type: "repeat",
        children: [
          { type: "interval", target: { zone: "Z6" }, distance_m: 200 },
          { type: "rest", duration_s: 30 },
        ],
      },
      { type: "interval", target: { zone: "Z1" }, duration_s: 300 },
      {
        reps: 3,
        type: "repeat",
        children: [
          { type: "interval", target: { zone: "Z6" }, distance_m: 300 },
          { type: "rest", target: { zone: "Z1" }, duration_s: 60 },
        ],
      },
    ],
  },
};

/* -------------------------------------------------------------------------- */

describe("Duración: entera o «—», nunca un trozo", () => {
  it("3.200 m de nado por distancia NO pueden acabar en «1 min»", () => {
    // El defecto medido: los únicos `duration_s` eran 4×10" = 40 s, y 40 s
    // redondeaban a «1 min» sirviéndose como la duración del entreno entero.
    expect(knownTotalDuration(NADO_POR_DISTANCIA.structure)).toBeNull();

    render(<BlockLadderView rungs={[NADO_POR_DISTANCIA]} disciplineCode="natacion" />);
    expect(screen.queryByText("1 min")).toBeNull();
    // Y la columna entera desaparece: diez «—» no informan de nada.
    expect(screen.queryByRole("columnheader", { name: "Duración" })).toBeNull();
  });

  it("un peldaño de bici cronometrado de punta a punta SÍ da su duración", () => {
    // 2 × 4 × (30" + 60") + 180" = 900 s.
    expect(knownTotalDuration(BICI_CRONOMETRADA.structure)).toBe(900);

    render(<BlockLadderView rungs={[BICI_CRONOMETRADA]} disciplineCode="ciclismo" />);
    expect(screen.getByRole("columnheader", { name: "Duración" })).toBeDefined();
    expect(screen.getByText("15 min")).toBeDefined();
  });

  it("basta UN paso sin tiempo para que la duración deje de saberse", () => {
    // Descansos cronometrados (30" y 5') pero esfuerzos por distancia: nadie
    // sabe cuánto tarda en nadar 200 m sin un ritmo, y aquí no hay ritmo.
    expect(knownTotalDuration(NADO_CON_DESCANSOS_EN_TIEMPO.structure)).toBeNull();
  });
});

describe("Volumen: la asimetría con la duración, que no es un descuido", () => {
  it("un descanso CRONOMETRADO aporta 0 m de verdad — no rompe el volumen", () => {
    // Durante la pausa no se avanza: 3 × 3 × 200 m = 1.800 m, y son ciertos.
    expect(knownTotalDistance(NADO_CON_DESCANSOS_EN_TIEMPO.structure)).toBe(1800);

    render(<BlockLadderView rungs={[NADO_CON_DESCANSOS_EN_TIEMPO]} disciplineCode="natacion" />);
    // Metros crudos desde el 2026-08-29: la escalera decía «1.8 km» y el mapa
    // del catálogo «1800 m» del mismo bloque.
    expect(screen.getByText("1800 m")).toBeDefined();
  });

  it("un ESFUERZO cronometrado entre esfuerzos por distancia sí lo rompe", () => {
    // `5’Z1` son metros que no sabemos contar: 1.700 m sería una cifra corta
    // servida como si fuera el total.
    expect(knownTotalDistance(NADO_CON_ESFUERZO_EN_TIEMPO.structure)).toBeNull();

    render(<BlockLadderView rungs={[NADO_CON_ESFUERZO_EN_TIEMPO]} disciplineCode="natacion" />);
    expect(screen.queryByText("1700 m")).toBeNull();
  });

  it("un peldaño de bici sin un solo metro no finge un volumen", () => {
    expect(knownTotalDistance(BICI_CRONOMETRADA.structure)).toBeNull();

    render(<BlockLadderView rungs={[BICI_CRONOMETRADA]} disciplineCode="ciclismo" />);
    expect(screen.queryByRole("columnheader", { name: "Volumen" })).toBeNull();
  });
});

describe("Notación: la que se pinta es la SUYA", () => {
  it("enseña su texto entero, con su anotación de ritmo", () => {
    render(<BlockLadderView rungs={[NADO_POR_DISTANCIA]} disciplineCode="natacion" />);
    // `(95%RZ6)` — a qué ritmo quiere que se nade — desaparecía del todo en
    // 1.157 de los 3.416 peldaños.
    expect(
      screen.getByText('4x50/10" + 6x200/100Z1 + 12x75/25 Z1 (95%RZ6)'),
    ).toBeDefined();
  });

  it("NO reescribe sus descansos: nunca pinta nuestro re-dibujado en la celda", () => {
    const { container } = render(
      <BlockLadderView rungs={[NADO_POR_DISTANCIA]} disciplineCode="natacion" />,
    );
    // Él marca `r=100Z1` (el descanso se nada suave); nosotros dibujábamos
    // `r=100m`, sin zona, mientras el trabajo salía en Z6. La fila contradecía
    // su propio texto en 276 peldaños.
    expect(container.textContent).not.toContain("4×(50m");
    expect(container.textContent).not.toContain("r=100m");
  });

  it("conserva sus espacios tal cual (no normaliza su tecleo)", () => {
    const conDobleEspacio: LadderRung = {
      ...NADO_POR_DISTANCIA,
      description: "4x50/15\" + 11x200  r=100Z1 (95%RZ6)", // dos espacios, suyos
    };
    const { container } = render(
      <BlockLadderView rungs={[conDobleEspacio]} disciplineCode="natacion" />,
    );
    // Se consulta el DOM a pelo a propósito: `getByText` colapsa los espacios,
    // que es justo lo que esta prueba vigila que NO pase en pantalla.
    const celda = container.querySelector(".whitespace-pre-wrap");
    expect(celda?.textContent).toBe('4x50/15" + 11x200  r=100Z1 (95%RZ6)');
  });

  it("nuestra lectura sigue estando, pero en el `title` y etiquetada como nuestra", () => {
    render(<BlockLadderView rungs={[NADO_POR_DISTANCIA]} disciplineCode="natacion" />);
    const celda = screen.getByTitle(/^Lo que hemos entendido: /);
    expect(celda.getAttribute("title")).toContain("4×(50m + r=10\")");
  });

  it("sin texto suyo cae a nuestra lectura en vez de dejar la celda muda", () => {
    expect(coachNotation(null, NADO_POR_DISTANCIA.structure)).toContain("4×(50m");
    expect(coachNotation("   ", NADO_POR_DISTANCIA.structure)).toContain("4×(50m");
  });
});

describe("Nada de muros: el aviso se dice una vez y no hay dueños", () => {
  const diezIguales: LadderRung[] = Array.from({ length: 10 }, (_, i) => ({
    ...NADO_POR_DISTANCIA,
    id: 1000 + i,
    variation_index: i + 1,
  }));

  it("diez peldaños a medias dan UN aviso, no diez pastillas", () => {
    render(<BlockLadderView rungs={diezIguales} disciplineCode="natacion" />);
    expect(screen.queryByText(/Leído a medias/)).toBeNull();
    expect(
      screen.getAllByText(/no sacamos las cuentas enteras/),
    ).toHaveLength(1);
    expect(screen.getByText(/De 10 peldaños no sacamos las cuentas enteras/)).toBeDefined();
  });

  it("no pinta procedencia: aquí no hay dueños", () => {
    const { container } = render(
      <BlockLadderView rungs={diezIguales} disciplineCode="natacion" />,
    );
    // 3.064 de 3.416 peldaños tienen `source` NULL → «Sin determinar» en rojo,
    // fila tras fila, en el 89,6% de las escaleras.
    expect(container.textContent).not.toContain("Sin determinar");
    expect(screen.queryByRole("columnheader", { name: "Origen" })).toBeNull();
  });

  it("no pinta continuidad ni su leyenda de puntos de colores", () => {
    const { container } = render(
      <BlockLadderView rungs={diezIguales} disciplineCode="natacion" />,
    );
    expect(container.textContent).not.toContain("fragmentado");
    expect(container.textContent).not.toContain("continuo");
    expect(screen.queryByRole("columnheader", { name: "Continuidad" })).toBeNull();
  });

  it("cuando todo se entiende, no hay aviso ninguno", () => {
    render(<BlockLadderView rungs={[BICI_CRONOMETRADA]} disciplineCode="ciclismo" />);
    expect(screen.queryByText(/no sacamos las cuentas enteras/)).toBeNull();
  });

  it("el aviso nombra SOLO las cuentas que están en pantalla", () => {
    // Si la escalera no pinta Volumen, decir «su volumen puede quedarse corto»
    // manda a buscar una columna que no existe.
    expect(cuentasEnJuego(false, true)).toBe(
      "su duración y sus zonas pueden quedarse cortas",
    );
    expect(cuentasEnJuego(true, false)).toBe(
      "su volumen y sus zonas pueden quedarse cortos",
    );
    expect(cuentasEnJuego(true, true)).toBe(
      "su volumen, su duración y sus zonas pueden quedarse cortos",
    );
    expect(cuentasEnJuego(false, false)).toBe("sus zonas pueden quedarse cortas");
  });
});

/* -------------------------------------------------------------------------- */
/* La escalera del bloque 3 — carrera Z3, la de su captura                     */
/* -------------------------------------------------------------------------- */

/**
 * Los tres peldaños son los suyos: `22x400Z3 r=15"Z1 +200Z3`, `18x500Z3 r=15"Z1`
 * y `9000Z3`. Los tres miden 9.000 m y los tres son Z3 — que es exactamente el
 * defecto: la columna `Volumen` decía «9000 m» diez veces y `Zonas` decía «Z3»
 * diez veces.
 */
const B3_P1: LadderRung = {
  id: 3001,
  variation_index: 1,
  description: '22x400Z3 r=15"Z1 +200Z3',
  structure_status: "parsed",
  structure: {
    version: 1,
    steps: [
      {
        reps: 22,
        type: "repeat",
        children: [
          { type: "interval", target: { zone: "Z3" }, distance_m: 400 },
          { type: "rest", target: { zone: "Z1" }, duration_s: 15 },
        ],
      },
      { type: "interval", target: { zone: "Z3" }, distance_m: 200 },
    ],
  },
};

const B3_P2: LadderRung = {
  id: 3002,
  variation_index: 2,
  description: '18x500Z3 r=15"Z1',
  structure_status: "parsed",
  structure: {
    version: 1,
    steps: [
      {
        reps: 18,
        type: "repeat",
        children: [
          { type: "interval", target: { zone: "Z3" }, distance_m: 500 },
          { type: "rest", target: { zone: "Z1" }, duration_s: 15 },
        ],
      },
    ],
  },
};

const B3_P10: LadderRung = {
  id: 3010,
  variation_index: 10,
  description: "9000Z3",
  structure_status: "parsed",
  structure: {
    version: 1,
    steps: [{ type: "interval", target: { zone: "Z3" }, distance_m: 9000 }],
  },
};

const BLOQUE_3 = [B3_P1, B3_P2, B3_P10];

describe("Una columna que vale lo mismo en todas las filas no informa", () => {
  it("los tres peldaños del bloque 3 miden 9.000 m y son Z3 (el defecto, medido)", () => {
    for (const r of BLOQUE_3) {
      expect(knownTotalDistance(r.structure)).toBe(9000);
      expect(zonasDeTrabajo(r.structure)).toBe("Z3");
    }
  });

  it("«9000 m» diez veces se dice UNA vez arriba y la columna desaparece", () => {
    render(<BlockLadderView rungs={BLOQUE_3} disciplineCode="carrera" />);
    expect(screen.queryByRole("columnheader", { name: "Volumen" })).toBeNull();
    expect(screen.getByText(/Igual en los 3 peldaños/)).toBeDefined();
    expect(screen.getByText(/9000 m/)).toBeDefined();
  });

  it("«Z3» diez veces corre la misma suerte", () => {
    render(<BlockLadderView rungs={BLOQUE_3} disciplineCode="carrera" />);
    expect(screen.queryByRole("columnheader", { name: "Zonas" })).toBeNull();
    expect(screen.getByText(/9000 m · Z3/)).toBeDefined();
  });

  it("la notación se queda: es lo único que distingue un peldaño de otro", () => {
    render(<BlockLadderView rungs={BLOQUE_3} disciplineCode="carrera" />);
    expect(screen.getByRole("columnheader", { name: "Notación" })).toBeDefined();
    expect(screen.getByText('22x400Z3 r=15"Z1 +200Z3')).toBeDefined();
    expect(screen.getByText("9000Z3")).toBeDefined();
    expect(screen.getAllByText("pico")).toHaveLength(1);
  });

  it("si el volumen VARÍA, la columna se queda donde estaba", () => {
    // Bloque 105 en vivo: sus diez peldaños son todos Z6 pero de distinto
    // tamaño — se colapsa la zona y NO el volumen.
    const masCorto: LadderRung = {
      ...B3_P2,
      id: 3003,
      structure: {
        version: 1,
        steps: [
          {
            reps: 9,
            type: "repeat",
            children: [{ type: "interval", target: { zone: "Z3" }, distance_m: 500 }],
          },
        ],
      },
    };
    const { container } = render(
      <BlockLadderView rungs={[B3_P1, masCorto]} disciplineCode="carrera" />,
    );
    expect(screen.getByRole("columnheader", { name: "Volumen" })).toBeDefined();
    expect(screen.getByText("9000 m")).toBeDefined();
    expect(screen.getByText("4500 m")).toBeDefined();
    // La zona sí es constante, así que sube arriba ella sola. Se consulta el
    // texto del contenedor porque la cifra va en su propio `<span>`.
    expect(screen.queryByRole("columnheader", { name: "Zonas" })).toBeNull();
    expect(container.textContent).toContain("Igual en los 2 peldaños: Z3");
  });

  it("con UN solo peldaño no se colapsa nada: no hay con qué comparar", () => {
    // Y esto es lo que protege que un peldaño suelto siga enseñando su cifra en
    // vez de esconderla por «constante».
    expect(esConstante([9000])).toBe(false);
    expect(esConstante([9000, 9000])).toBe(true);
    expect(esConstante([9000, 4500])).toBe(false);

    render(<BlockLadderView rungs={[B3_P1]} disciplineCode="carrera" />);
    expect(screen.getByRole("columnheader", { name: "Volumen" })).toBeDefined();
    expect(screen.getByRole("columnheader", { name: "Zonas" })).toBeDefined();
    expect(screen.queryByText(/Igual en/)).toBeNull();
  });

  it("multi-zona NO se colapsa aunque los códigos coincidan", () => {
    // La barra reparte proporciones que cambian aunque los códigos sean los
    // mismos, y un peldaño multi-zona es justo el que más se lee.
    const multi: LadderRung = {
      id: 4001,
      variation_index: 1,
      description: "10x(1'Z6 r=60\"Z1 + 40\"Z7)",
      structure_status: "parsed",
      structure: {
        version: 1,
        steps: [
          {
            reps: 10,
            type: "repeat",
            children: [
              { type: "interval", target: { zone: "Z6" }, duration_s: 60 },
              { type: "rest", target: { zone: "Z1" }, duration_s: 60 },
              { type: "interval", target: { zone: "Z7" }, duration_s: 40 },
            ],
          },
        ],
      },
    };
    expect(zonasDeTrabajo(multi.structure)).toBe("Z6+Z7");
    render(
      <BlockLadderView
        rungs={[multi, { ...multi, id: 4002, variation_index: 2 }]}
        disciplineCode="ciclismo"
      />,
    );
    expect(screen.getByRole("columnheader", { name: "Zonas" })).toBeDefined();
  });

  it("el aviso de cuentas a medias no nombra una columna que ya no está", () => {
    expect(cuentasEnJuego(true, true, false)).toBe(
      "su volumen y su duración pueden quedarse cortos",
    );
    expect(cuentasEnJuego(false, false, false)).toBe(
      "las cuentas de arriba pueden quedarse cortas",
    );
    // Y sin decir nada del tercer argumento sigue diciendo lo de siempre.
    expect(cuentasEnJuego(true, true)).toBe(
      "su volumen, su duración y sus zonas pueden quedarse cortos",
    );
  });
});

describe("Diez botones en una tabla que él está LEYENDO", () => {
  const diez: LadderRung[] = Array.from({ length: 10 }, (_, i) => ({
    ...B3_P1,
    id: 5000 + i,
    variation_index: i + 1,
  }));

  it("el botón de copiar existe —uno por fila— pero no se pinta solo", () => {
    const { container } = render(<BlockLadderView rungs={diez} disciplineCode="carrera" />);
    // Siguen ahí: nada de capacidad perdida.
    expect(screen.getAllByRole("button", { name: "Copiar" }).length).toBe(10);
    // Y cada botón vive dentro de un contenedor que solo se enciende al
    // posarse en la fila (o al llegar con el tabulador).
    const escondidos = container.querySelectorAll(
      ".opacity-0.group-hover\\/fila\\:opacity-100",
    );
    expect(escondidos.length).toBe(10);
    for (const caja of escondidos) {
      expect(caja.className).toContain("focus-within:opacity-100");
    }
  });

  it("cada fila es el grupo que los enciende", () => {
    const { container } = render(<BlockLadderView rungs={diez} disciplineCode="carrera" />);
    expect(container.querySelectorAll("tr.group\\/fila").length).toBe(10);
  });
});

describe("Lo que NO se toca", () => {
  it("cada peldaño conserva su ancla, que es a donde saltan los enlaces", () => {
    const { container } = render(
      <BlockLadderView
        rungs={[NADO_POR_DISTANCIA, { ...NADO_POR_DISTANCIA, id: 328, variation_index: 2 }]}
        disciplineCode="natacion"
      />,
    );
    expect(container.querySelector("#peldano-1")).not.toBeNull();
    expect(container.querySelector("#peldano-2")).not.toBeNull();
  });

  it("el último peldaño sigue marcado como pico", () => {
    render(
      <BlockLadderView
        rungs={[NADO_POR_DISTANCIA, { ...NADO_POR_DISTANCIA, id: 328, variation_index: 2 }]}
        disciplineCode="natacion"
      />,
    );
    expect(screen.getAllByText("pico")).toHaveLength(1);
  });

  it("una escalera vacía lo dice y no pinta tabla", () => {
    render(<BlockLadderView rungs={[]} disciplineCode="natacion" />);
    expect(screen.getByText("Este bloque no tiene peldaños aún.")).toBeDefined();
  });
});

/* -------------------------------------------------------------------------- */
/* EL CENSO DE LO QUE SOLO VIVE AQUÍ (2026-08-20)                              */
/* -------------------------------------------------------------------------- */

/**
 * Antes de sacar la escalera de la ficha se censó qué se alcanzaba SOLO desde
 * ella. Salieron tres cosas, y las tres se quedaron aquí. Estos tests son ese
 * censo escrito: si alguna se cae, la ficha del bloque pierde una capacidad que
 * la rejilla NO tiene.
 */
describe("Lo que solo vive aquí, y por eso no se fue con la escalera", () => {
  const DIEZ: LadderRung[] = Array.from({ length: 10 }, (_, i) => ({
    ...B3_P1,
    id: 6000 + i,
    variation_index: i + 1,
    description: `${i + 1}x400Z3 r=15"Z1 +200Z3`,
  }));

  it("la tabla ya no se llama «escalera de progresión»: se llama «Tus peldaños»", () => {
    // El nombre accesible es el contrato con el e2e
    // (`tests/e2e/export-lineage-books.spec.ts`) y con quien navega a ciegas.
    // Que la escalera se fuera y la tabla siguiera anunciándose como escalera
    // sería decir en voz alta lo contrario de lo que la pantalla hace.
    render(<BlockLadderView rungs={DIEZ} disciplineCode="carrera" />);
    expect(screen.getByRole("table", { name: "Tus peldaños" })).toBeDefined();
    expect(screen.queryByRole("table", { name: /escalera de progresi[oó]n/i })).toBeNull();
  });

  it("los DIEZ peldaños enseñan SU texto, no nuestro re-dibujado", () => {
    // 1.157 de 3.416 peldaños perdían su anotación entre paréntesis cuando el
    // texto se re-dibujaba desde `structure`. La rejilla re-dibuja: aquí no.
    render(<BlockLadderView rungs={DIEZ} disciplineCode="carrera" />);
    for (const r of DIEZ) {
      expect(screen.getByText(r.description!)).toBeDefined();
    }
  });

  it("cada peldaño trae su ancla `#peldano-N`, que es a donde apunta la rejilla", () => {
    // Cada casilla guardada de la rejilla pinta un enlace «peldaño N» a
    // `#peldano-N`. Medido en vivo: 10 de 10 en el bloque 3 y 10 de 10 en el
    // 105. Sin estas anclas esos enlaces quedan muertos, como ya lo están en la
    // pantalla de la celda, donde este componente no se monta.
    const { container } = render(<BlockLadderView rungs={DIEZ} disciplineCode="carrera" />);
    for (const r of DIEZ) {
      expect(container.querySelector(`#peldano-${r.variation_index}`)).not.toBeNull();
    }
  });

  it("copiar UN peldaño al reloj sigue siendo posible peldaño a peldaño", () => {
    // La rejilla también copia, pero copia la CASILLA: el esqueleto sin
    // descanso escrito y sin calentamiento ni vuelta a la calma. Copiar el
    // peldaño entero —con su calentamiento y su suelto, que es lo que él
    // pidió— no existe en ningún otro sitio de la ficha.
    const { container } = render(<BlockLadderView rungs={DIEZ} disciplineCode="carrera" />);
    const filas = container.querySelectorAll('tr[id^="peldano-"]');
    expect(filas.length).toBe(10);
    for (const fila of filas) {
      // UN «Copiar ▾» por peldaño; sus dos acciones viven en el menú.
      const botones = fila.querySelectorAll("button");
      expect(botones.length).toBe(1);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* LA ZONA QUE SE PINTA ES LA MEDIDA, NO LA ESCRITA (2026-08-20)               */
/* -------------------------------------------------------------------------- */

/**
 * Bloque 214, peldaño 2 — EL CASO QUE ÉL SEÑALÓ CON UNA CAPTURA. `10x50 c/1'`
 * en una celda de natación Z7: ni un solo paso escribe la zona, porque ya está
 * dicha en la celda. La columna ponía «—» y la barra salía gris en OCHO de sus
 * diez peldaños.
 */
const B214_MUDO: LadderRung = {
  id: 580,
  variation_index: 2,
  description: "10x50 c/1’",
  structure_status: "parsed",
  structure: {
    version: 1,
    steps: [
      {
        reps: 10,
        type: "repeat",
        children: [{ type: "interval", distance_m: 50 }],
      },
    ],
  },
};

/** Bloque 214, peldaño 10 — el que SÍ la escribe: `4x100z7 c/4'`. */
const B214_ESCRITO: LadderRung = {
  id: 646,
  variation_index: 10,
  description: "4x100z7 c/4’",
  structure_status: "parsed",
  structure: {
    version: 1,
    steps: [
      {
        reps: 4,
        type: "repeat",
        children: [{ type: "interval", target: { zone: "Z7" }, distance_m: 100 }],
      },
    ],
  },
};

describe("La zona: heredada de la celda cuando él no la repite", () => {
  it("un peldaño MUDO en una celda Z7 mide Z7 — el «—» del bloque 214 desaparece", () => {
    // Sin saber de qué celda es no se puede inventar ninguna: ahí el hueco es
    // correcto, porque medir un peldaño suelto no tiene de dónde heredar.
    expect(zonasDeTrabajo(B214_MUDO.structure)).toBe("");
    // Con su celda delante, mide lo que mide el motor.
    expect(zonasDeTrabajo(B214_MUDO.structure, "Z7")).toBe("Z7");
  });

  it("el que SÍ la escribe mide igual con celda y sin ella", () => {
    expect(zonasDeTrabajo(B214_ESCRITO.structure)).toBe("Z7");
    expect(zonasDeTrabajo(B214_ESCRITO.structure, "Z7")).toBe("Z7");
  });

  it("cuando su texto CONTRADICE la celda no se hereda nada (bloques 69-72)", () => {
    // `(95%RZ6)` — sus series van en Z6 dentro de una celda de Z5. Heredar Z5
    // sería pintar como suyo algo que él no escribió y que además es falso.
    expect(
      puedeHeredarLaZonaDeLaCelda(
        (NADO_POR_DISTANCIA.structure as WorkoutStructure).steps,
        "Z5",
      ),
    ).toBe(false);
    expect(zonasDeTrabajo(NADO_POR_DISTANCIA.structure, "Z5")).toBe("Z6");
    expect(zonasEscritasEnConflicto(NADO_POR_DISTANCIA.structure, "Z5")).toEqual(["Z6"]);
  });

  it("«no lo dice» y «dice otra cosa» dejan de salir igual", () => {
    // Los dos casos daban un hueco. Ahora el mudo resuelve y el conflicto se
    // nombra: son preguntas distintas y se responden distinto.
    expect(zonasEscritasEnConflicto(B214_MUDO.structure, "Z7")).toEqual([]);
    expect(zonasEscritasEnConflicto(NADO_POR_DISTANCIA.structure, "Z5")).toEqual(["Z6"]);
  });

  it("un descanso NO vota ni bloquea la herencia: un descanso es descanso", () => {
    // Regla dura del motor. Es el peldaño 1 del bloque 214: trabajo mudo y una
    // recuperación en Z1 dentro de una celda de Z7.
    const conDescansoZ1: LadderRung = {
      ...B214_MUDO,
      id: 571,
      variation_index: 1,
      structure: {
        version: 1,
        steps: [
          {
            reps: 2,
            type: "repeat",
            children: [
              { reps: 5, type: "repeat", children: [{ type: "interval", distance_m: 50 }] },
              { type: "rest", target: { zone: "Z1" }, distance_m: 200 },
            ],
          },
        ],
      },
    };
    expect(zonasDeTrabajo(conDescansoZ1.structure, "Z7")).toBe("Z7");
  });

  /**
   * EL AMARRE CONTRA EL MOTOR. `canInheritZone` no se exporta, así que el guard
   * está copiado en el componente; esto lo contrasta contra `measureHardness`,
   * que es la superficie pública del mismo motor. Si alguien cambia la regla en
   * `lib/` y no aquí, este test cae.
   */
  it("el guard mide lo mismo que el motor (contraste con measureHardness)", () => {
    const mudo = B214_MUDO.structure as WorkoutStructure;
    // Con celda, el motor cuenta los 500 m mudos como trabajo en Z7.
    expect(measureHardness(mudo, { cellZone: "Z7" }).zoneSeconds).toBe(500);
    expect(puedeHeredarLaZonaDeLaCelda(mudo.steps, "Z7")).toBe(true);

    // Contaminado con un paso en OTRA zona: el motor deja de contar el mudo.
    const contaminado: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 100 },
        { type: "interval", target: { zone: "Z6" }, distance_m: 100 },
      ],
    };
    expect(measureHardness(contaminado, { targetZone: "Z7", cellZone: "Z7" }).zoneSeconds).toBe(
      0,
    );
    expect(puedeHeredarLaZonaDeLaCelda(contaminado.steps, "Z7")).toBe(false);
  });
});

describe("Lo que ve en pantalla el bloque 214 y el bloque 69", () => {
  const DIEZ_MUDOS: LadderRung[] = Array.from({ length: 10 }, (_, i) => ({
    ...B214_MUDO,
    id: 7000 + i,
    variation_index: i + 1,
    description: `${i + 2}x50 c/1’`,
  }));

  it("214: ni un «—», y la zona se dice UNA vez en vez de diez", () => {
    const { container } = render(
      <BlockLadderView rungs={DIEZ_MUDOS} disciplineCode="natacion" zoneCode="Z7" />,
    );
    // Tras heredar, los diez valen Z7: la columna entera se colapsa sola por la
    // regla que ya existía, y con ella se van los diez guiones.
    expect(screen.queryByRole("columnheader", { name: "Zonas" })).toBeNull();
    expect(container.textContent).toContain("Igual en los 10 peldaños");
    expect(container.textContent).toContain("Z7");
  });

  it("214 sin zona de celda seguiría enseñando los diez huecos (el defecto)", () => {
    // Es la prueba de que el arreglo depende de que la ficha PASE la zona: sin
    // ella el componente no puede saberla y vuelve el defecto.
    const { container } = render(
      <BlockLadderView rungs={DIEZ_MUDOS} disciplineCode="natacion" />,
    );
    expect(screen.getByRole("columnheader", { name: "Zonas" })).toBeDefined();
    expect(container.textContent).toContain("—");
  });

  it("69: el conflicto se nombra al pie, con su zona y la de la celda", () => {
    const diezEnConflicto: LadderRung[] = Array.from({ length: 10 }, (_, i) => ({
      ...NADO_POR_DISTANCIA,
      id: 8000 + i,
      variation_index: i + 1,
    }));
    render(<BlockLadderView rungs={diezEnConflicto} disciplineCode="natacion" zoneCode="Z5" />);
    expect(
      screen.getByText(
        /En 10 peldaños la zona que escribiste \(Z6\) no es la de esta celda \(Z5\)/,
      ),
    ).toBeDefined();
  });

  it("sin conflicto no se dice nada: no hay aviso que sobre", () => {
    render(<BlockLadderView rungs={DIEZ_MUDOS} disciplineCode="natacion" zoneCode="Z7" />);
    expect(screen.queryByText(/no es la de esta celda/)).toBeNull();
  });

  it("con la columna en pantalla, la fila heredada trae barra y no guion", () => {
    // Dos peldaños con zonas distintas: la columna no se colapsa y se ve la
    // barra de cada uno. El mudo hereda Z7 y se pinta como Z7, no en gris.
    const { container } = render(
      <BlockLadderView
        rungs={[B214_MUDO, { ...NADO_POR_DISTANCIA, id: 9001, variation_index: 3 }]}
        disciplineCode="natacion"
        zoneCode="Z7"
      />,
    );
    expect(screen.getByRole("columnheader", { name: "Zonas" })).toBeDefined();
    const fila = container.querySelector("#peldano-2")!;
    expect(fila.querySelector('[role="img"]')).not.toBeNull();
    expect(fila.textContent).toContain("Z7");
  });

  it("el `title` dice de quién es la zona: la heredada no se atribuye a él", () => {
    render(
      <BlockLadderView
        rungs={[B214_MUDO, { ...NADO_POR_DISTANCIA, id: 9002, variation_index: 3 }]}
        disciplineCode="natacion"
        zoneCode="Z7"
      />,
    );
    expect(screen.getByTitle(/^Z7 la pone el bloque: no la escribiste/)).toBeDefined();
  });
});

describe("Concordancia del aviso de cuentas a medias", () => {
  it("con UN solo sujeto va en singular (el bloque 69 decía «su volumen pueden»)", () => {
    // Desde que la columna de zonas también se colapsa, este caso es real: el
    // bloque 69 enseña Volumen y nada más.
    expect(cuentasEnJuego(true, false, false)).toBe("su volumen puede quedarse corto");
    expect(cuentasEnJuego(false, true, false)).toBe("su duración puede quedarse corta");
  });

  it("«sus zonas» ya es plural aunque vaya solo", () => {
    expect(cuentasEnJuego(false, false, true)).toBe("sus zonas pueden quedarse cortas");
  });
});
