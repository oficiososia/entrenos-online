import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { LadderPreview, NoLadderBadge } from "./ladder-preview";
import { summarizeLadder } from "@/lib/library/ladder-summary";

const steps = (...texts: string[]) => texts.map((text, i) => ({ idx: i + 1, text }));

afterEach(cleanup);

describe("LadderPreview — modo compacto (el arco)", () => {
  it("enseña el tronco común una vez y el arco de dónde parte a dónde llega", () => {
    // Celda real de la pantalla del coach (Z4 N3): solo cambia el descanso.
    const texts = ["8x3'Z4 r=2'Z1", "8x3'Z4 r=1'50\"Z1", "8x3'Z4 r=30\"Z1"];
    render(
      <LadderPreview summary={summarizeLadder(steps(...texts))} mode="compact" steps={texts} />,
    );
    expect(screen.getByText("8x3'Z4 r=")).toBeDefined();
    expect(screen.getByText("2'Z1 → 30\"Z1")).toBeDefined();
  });

  it("sin tronco común el arco usa los textos enteros (carrera Z3)", () => {
    const texts = ["18x500Z3 r=20\"Z1", "12x750Z3 r=30\"Z1", "9000Z3"];
    render(
      <LadderPreview summary={summarizeLadder(steps(...texts))} mode="compact" steps={texts} />,
    );
    expect(screen.getByText("18x500Z3 r=20\"Z1 → 9000Z3")).toBeDefined();
  });

  it("una celda de un solo peldaño muestra su texto, atenuado", () => {
    render(
      <LadderPreview
        summary={summarizeLadder(steps("19000Z3"))}
        mode="compact"
        steps={["19000Z3"]}
      />,
    );
    expect(screen.getByText("19000Z3").className).toContain("text-muted-foreground");
  });

  it("una escalera real NO se atenúa", () => {
    const texts = ["3x20\"", "2x30\""];
    render(
      <LadderPreview summary={summarizeLadder(steps(...texts))} mode="compact" steps={texts} />,
    );
    expect(screen.getByText("3x20\" → 2x30\"").className).toContain("text-foreground/90");
  });
});

describe("LadderPreview — modo completo (el camino entero)", () => {
  it("lista TODOS los peldaños numerados: es lo que responde a 'no veo la progresión para llegar'", () => {
    const texts = ["8x500Z4 r=1'", "4x1000Z4 r=2'", "2x2000Z4 r=3'", "4000Z4"];
    render(
      <LadderPreview summary={summarizeLadder(steps(...texts))} mode="full" steps={texts} />,
    );
    for (const t of texts) expect(screen.getByText(t)).toBeDefined();
    // Numeración visible 1..4 para poder referirse a un peldaño concreto.
    for (const n of ["1", "2", "3", "4"]) expect(screen.getByText(n)).toBeDefined();
  });

  it("no recorta la lista: si hay 10 peldaños se ven los 10", () => {
    const texts = Array.from({ length: 10 }, (_, i) => `peldaño-${i + 1}`);
    render(
      <LadderPreview summary={summarizeLadder(steps(...texts))} mode="full" steps={texts} />,
    );
    expect(screen.getByText("peldaño-1")).toBeDefined();
    expect(screen.getByText("peldaño-10")).toBeDefined();
  });
});

describe("LadderPreview — apagado y vacío", () => {
  it("modo off no pinta nada aunque haya escalera", () => {
    const texts = ["3x20\"", "2x30\""];
    render(
      <LadderPreview summary={summarizeLadder(steps(...texts))} mode="off" steps={texts} />,
    );
    expect(screen.queryByTestId("ladder-preview")).toBeNull();
  });

  it("celda vacía no pinta nada en ningún modo", () => {
    render(<LadderPreview summary={summarizeLadder([])} mode="full" steps={[]} />);
    expect(screen.queryByTestId("ladder-preview")).toBeNull();
  });
});

describe("NoLadderBadge", () => {
  it("dice 'sin progresión'", () => {
    render(<NoLadderBadge />);
    expect(screen.getByText("sin progresión")).toBeDefined();
  });
});
