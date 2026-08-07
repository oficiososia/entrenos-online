/**
 * El Boceto B dentro de la celda: esqueleto + perilla, y la barrita HONESTA.
 *
 * Va en su propio fichero (como `catalog-sheet-colgadas.test.tsx`) porque
 * prueba una capa distinta de la de `ladder-preview.test.tsx`: aquella verifica
 * que la escalera se lee entera; esta, que lo que se pinta no miente.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { LadderPreview } from "./ladder-preview";
import { summarizeLadder } from "@/lib/library/ladder-summary";
import { buildLadderBars, type LadderBarRung } from "@/lib/library/ladder-bars";
import type { ProgressionSemantics } from "@/lib/periodization/progression-semantics";

const steps = (...texts: string[]) => texts.map((text, i) => ({ idx: i + 1, text }));

/** Semántica mínima válida (nado Z6 N10, la rotación ejemplar), variable a trozos. */
function sem(over: Partial<ProgressionSemantics> = {}): ProgressionSemantics {
  return {
    v: 1,
    direccion: "rotacion",
    volumenZona: "constante",
    esqueleto: "~1.800 m Z6 en 2–3 bloques con R=100–200 Z1",
    perilla: "cada peldaño una forma distinta de gastar los 1.800",
    linealidad: { dureza: -0.324, volumen: null, medidos: 10 },
    confianza: "alta",
    origen: "agente",
    flags: [],
    nota: null,
    ...over,
  };
}

const bars = (rungs: LadderBarRung[], s: ProgressionSemantics | null) =>
  buildLadderBars(rungs, s);

/** Ancho pintado de la barra i, en enteros. */
const widthOf = (i: number) =>
  Number.parseInt(
    (screen.getByTestId(`ladder-bar-${i}`).firstElementChild as HTMLElement).style.width,
    10,
  );

afterEach(cleanup);

describe("Compacto con semántica — la perilla manda", () => {
  const texts = ["8x3'Z4 r=2'Z1", "8x3'Z4 r=30\"Z1"];
  const summary = summarizeLadder(steps(...texts));

  it("enseña la frase del coach y NADA más (ni esqueleto ni arco)", () => {
    render(
      <LadderPreview summary={summary} mode="compact" steps={texts} semantics={sem()} />,
    );
    expect(
      screen.getByText("cada peldaño una forma distinta de gastar los 1.800"),
    ).toBeDefined();
    expect(screen.queryByTestId("progression-esqueleto")).toBeNull();
    expect(screen.queryByText("2'Z1 → 30\"Z1")).toBeNull();
  });

  it("el eje se ve: ⟳ en rotación", () => {
    render(
      <LadderPreview summary={summary} mode="compact" steps={texts} semantics={sem()} />,
    );
    expect(screen.getByText("⟳")).toBeDefined();
  });

  it("el eje se ve: → en rampa", () => {
    render(
      <LadderPreview
        summary={summary}
        mode="compact"
        steps={texts}
        semantics={sem({ direccion: "hacia_continuo" })}
      />,
    );
    expect(screen.getByText("→")).toBeDefined();
  });

  it("sin perilla cae al arco de siempre — no deja la celda muda", () => {
    render(
      <LadderPreview
        summary={summary}
        mode="compact"
        steps={texts}
        semantics={sem({ perilla: null })}
      />,
    );
    expect(screen.getByText("2'Z1 → 30\"Z1")).toBeDefined();
  });
});

describe("Completo = Boceto B", () => {
  const rungs: LadderBarRung[] = [
    { idx: 1, text: "8x3'Z4 r=2'Z1", hardness: 0.2 },
    { idx: 2, text: "8x3'Z4 r=1'Z1", hardness: 0.5 },
  ];
  const texts = rungs.map((r) => r.text);
  const summary = summarizeLadder(steps(...texts));

  function paint(s: ProgressionSemantics | null = sem()) {
    render(
      <LadderPreview
        summary={summary}
        mode="full"
        steps={texts}
        bars={bars(rungs, s)}
        semantics={s}
      />,
    );
  }

  it("cabecera esqueleto + perilla sobre la escalera", () => {
    paint();
    expect(screen.getByTestId("progression-esqueleto").textContent).toContain("1.800");
    expect(screen.getByTestId("progression-perilla").textContent).toContain(
      "forma distinta",
    );
  });

  it("cada peldaño lleva su barrita proporcional a la dureza medida", () => {
    paint();
    const bar = screen.getByTestId("ladder-bar-2");
    expect(bar.getAttribute("data-measured")).toBe("true");
    expect(bar.getAttribute("data-suspect")).toBe("false");
    expect(widthOf(2)).toBe(50);
  });

  it("negrita lo que cambia, gris lo que no", () => {
    paint();
    const row = screen.getByTestId("ladder-rung-2");
    expect(row.querySelector("b")?.textContent).toBe("1'Z1");
    expect(row.textContent).toContain("8x3'Z4 r=");
  });

  it("una perilla del coach se distingue de una del agente", () => {
    paint(sem({ origen: "coach" }));
    expect(screen.getByTestId("perilla-origen-coach")).toBeDefined();
    expect(screen.queryByTestId("perilla-origen-agente")).toBeNull();
  });

  it("la confianza media deja una marca discreta; la alta, ninguna", () => {
    paint(sem({ confianza: "media" }));
    expect(screen.getByTestId("confianza-media")).toBeDefined();
    cleanup();
    paint(sem({ confianza: "alta" }));
    expect(screen.queryByTestId("confianza-media")).toBeNull();
    expect(screen.queryByTestId("confianza-baja")).toBeNull();
  });

  it("un peldaño sin medir es pista vacía, no una barra a cero", () => {
    const parciales: LadderBarRung[] = [
      { idx: 1, text: "2x(9x50 c/1')", hardness: null },
      { idx: 2, text: "8x100 Z7 c/4'", hardness: 1 },
    ];
    const s = sem({ flags: ["sin_medir_parcial"] });
    render(
      <LadderPreview
        summary={summarizeLadder(steps(...parciales.map((r) => r.text)))}
        mode="full"
        steps={parciales.map((r) => r.text)}
        bars={bars(parciales, s)}
        semantics={s}
      />,
    );
    expect(screen.getByTestId("ladder-bar-1").getAttribute("data-measured")).toBe("false");
    expect(screen.getByTestId("ladder-bar-2").getAttribute("data-measured")).toBe("true");
  });

  it("chip '= repite' en el peldaño duplicado (v4≡v5 pasa de verdad)", () => {
    const dup: LadderBarRung[] = [
      { idx: 1, text: "18x50 c/1'", hardness: 0.1 },
      { idx: 2, text: "18x50 c/1'", hardness: 0.1 },
    ];
    render(
      <LadderPreview
        summary={summarizeLadder(steps("18x50 c/1'", "18x50 c/1'"))}
        mode="full"
        steps={["18x50 c/1'", "18x50 c/1'"]}
        bars={bars(dup, null)}
      />,
    );
    expect(screen.getByTestId("ladder-chip-repite-2")).toBeDefined();
  });

  it("chip '▾ baja' cuando una RAMPA cae", () => {
    const cae: LadderBarRung[] = [
      { idx: 1, text: "12x1500Z3", hardness: 0.6 },
      { idx: 2, text: "19000Z3", hardness: 0.2 },
    ];
    const s = sem({ direccion: "hacia_continuo" });
    render(
      <LadderPreview
        summary={summarizeLadder(steps("12x1500Z3", "19000Z3"))}
        mode="full"
        steps={["12x1500Z3", "19000Z3"]}
        bars={bars(cae, s)}
        semantics={s}
      />,
    );
    expect(screen.getByTestId("ladder-chip-baja-2")).toBeDefined();
  });
});

describe("Honestidad de la barra — bici Z8 mantenimiento", () => {
  /** Pieza clavada en 10", solo crecen las repes: la dureza medida va al revés. */
  const BICI: LadderBarRung[] = [
    { idx: 1, text: '3x10" al 100%', hardness: 0.256, zoneAmount: 30 },
    { idx: 2, text: '16x10" al 100%', hardness: 0.062, zoneAmount: 160 },
  ];
  const texts = BICI.map((r) => r.text);
  const summary = summarizeLadder(steps(...texts));
  const CIEGA = sem({
    direccion: "hacia_continuo",
    volumenZona: "creciente",
    flags: ["dureza_ciega"],
    esqueleto: 'piezas de 10" al 100%',
    perilla: "solo suman repeticiones: 3 → 16",
  });

  function paint(s: ProgressionSemantics) {
    render(
      <LadderPreview
        summary={summary}
        mode="full"
        steps={texts}
        bars={bars(BICI, s)}
        semantics={s}
      />,
    );
  }

  it("dice EN PANTALLA que la barra ya no mide dureza (no solo en el title)", () => {
    paint(CIEGA);
    const legend = screen.getByTestId("ladder-bars-legend");
    expect(legend.textContent).toContain("volumen en zona");
    expect(legend.textContent).toContain("no la forma");
  });

  it("y la escalera deja de dibujarse al revés", () => {
    paint(CIEGA);
    expect(widthOf(1)).toBeLessThan(widthOf(2));
  });

  it("sin su semántica, esa misma celda SÍ bajaría — que es el bug que se evita", () => {
    render(
      <LadderPreview
        summary={summary}
        mode="full"
        steps={texts}
        bars={bars(BICI, null)}
        semantics={null}
      />,
    );
    expect(widthOf(1)).toBeGreaterThan(widthOf(2));
  });

  it("una medida dudosa se pinta apagada, nunca como un valor bueno", () => {
    paint(sem({ flags: ["h_falsos_parser"] }));
    expect(screen.getByTestId("ladder-bar-1").getAttribute("data-suspect")).toBe("true");
    expect(screen.getByTestId("ladder-bars-legend").textContent).toContain("poco fiable");
  });
});

describe("Celda SIN semántica — cero ruido", () => {
  const rungs: LadderBarRung[] = [
    { idx: 1, text: "8x500Z4 r=1'", hardness: 0.12 },
    { idx: 2, text: "4000Z4", hardness: 1 },
  ];
  const texts = rungs.map((r) => r.text);
  const summary = summarizeLadder(steps(...texts));

  it("ni cabecera, ni leyenda, ni interrogantes — pero la escalera entera", () => {
    render(
      <LadderPreview
        summary={summary}
        mode="full"
        steps={texts}
        bars={bars(rungs, null)}
        semantics={null}
      />,
    );
    expect(screen.queryByTestId("progression-header")).toBeNull();
    expect(screen.queryByTestId("ladder-bars-legend")).toBeNull();
    expect(screen.queryByText("?")).toBeNull();
    for (const t of texts) expect(screen.getByText(t)).toBeDefined();
  });

  it("en compacto mantiene el arco de siempre", () => {
    render(
      <LadderPreview summary={summary} mode="compact" steps={texts} semantics={null} />,
    );
    expect(screen.getByText("8x500Z4 r=1' → 4000Z4")).toBeDefined();
    expect(screen.queryByTestId("progression-knob-line")).toBeNull();
  });
});
