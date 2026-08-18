/**
 * La ESCALERA DE PROGRESIÓN, con peldaños REALES de su biblioteca.
 *
 * Los cuatro `structure` de aquí abajo están copiados tal cual de la base
 * (`scripts/eval/_escalera-fixtures.ts` los vuelca). No son inventados: cada uno
 * representa una de las formas que se midieron sobre los 3.416 peldaños.
 */

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import {
  BlockLadderView,
  coachNotation,
  cuentasEnJuego,
  esConstante,
  knownTotalDistance,
  knownTotalDuration,
  zonasDeTrabajo,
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
    expect(screen.getByText("1.8 km")).toBeDefined();
  });

  it("un ESFUERZO cronometrado entre esfuerzos por distancia sí lo rompe", () => {
    // `5’Z1` son metros que no sabemos contar: 1.700 m sería una cifra corta
    // servida como si fuera el total.
    expect(knownTotalDistance(NADO_CON_ESFUERZO_EN_TIEMPO.structure)).toBeNull();

    render(<BlockLadderView rungs={[NADO_CON_ESFUERZO_EN_TIEMPO]} disciplineCode="natacion" />);
    expect(screen.queryByText("1.7 km")).toBeNull();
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
 * defecto: la columna `Volumen` decía «9 km» diez veces y `Zonas` decía «Z3»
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

  it("«9 km» diez veces se dice UNA vez arriba y la columna desaparece", () => {
    render(<BlockLadderView rungs={BLOQUE_3} disciplineCode="carrera" />);
    expect(screen.queryByRole("columnheader", { name: "Volumen" })).toBeNull();
    expect(screen.getByText(/Igual en los 3 peldaños/)).toBeDefined();
    expect(screen.getByText(/9 km/)).toBeDefined();
  });

  it("«Z3» diez veces corre la misma suerte", () => {
    render(<BlockLadderView rungs={BLOQUE_3} disciplineCode="carrera" />);
    expect(screen.queryByRole("columnheader", { name: "Zonas" })).toBeNull();
    expect(screen.getByText(/9 km · Z3/)).toBeDefined();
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
    expect(screen.getByText("9 km")).toBeDefined();
    expect(screen.getByText("4.5 km")).toBeDefined();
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

describe("Veinte iconos en una tabla que él está LEYENDO", () => {
  const diez: LadderRung[] = Array.from({ length: 10 }, (_, i) => ({
    ...B3_P1,
    id: 5000 + i,
    variation_index: i + 1,
  }));

  it("los botones de copiar existen —dos por fila— pero no se pintan solos", () => {
    const { container } = render(<BlockLadderView rungs={diez} disciplineCode="carrera" />);
    // Siguen ahí: nada de capacidad perdida.
    expect(screen.getAllByRole("button", { name: /Copiar/ }).length).toBe(20);
    // Y cada pareja vive dentro de un contenedor que solo se enciende al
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
