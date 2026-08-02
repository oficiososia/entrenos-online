import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { LadderPreview, NoLadderBadge } from "./ladder-preview";
import { summarizeLadder } from "@/lib/library/ladder-summary";

const steps = (...texts: string[]) => texts.map((text, i) => ({ idx: i + 1, text }));

afterEach(cleanup);

describe("LadderPreview", () => {
  it("enseña el tronco común una vez y debajo solo lo que progresa", () => {
    // Celda real de la pantalla del coach (Z4 N3): solo cambia el descanso.
    render(
      <LadderPreview
        summary={summarizeLadder(
          steps("8x3'Z4 r=2'Z1", "8x3'Z4 r=1'50\"Z1", "8x3'Z4 r=30\"Z1"),
        )}
      />,
    );
    expect(screen.getByText("8x3'Z4 r=")).toBeDefined();
    expect(screen.getByText("2'Z1 · 1'50\"Z1 · 30\"Z1")).toBeDefined();
  });

  it("sin tronco común lista los textos enteros (carrera Z3)", () => {
    render(
      <LadderPreview
        summary={summarizeLadder(steps("18x500Z3 r=20\"Z1", "15x600Z3 r=25\"Z1"))}
      />,
    );
    expect(screen.getByText("18x500Z3 r=20\"Z1 · 15x600Z3 r=25\"Z1")).toBeDefined();
  });

  it("una celda de un solo peldaño muestra su texto, atenuado", () => {
    render(<LadderPreview summary={summarizeLadder(steps("19000Z3"))} />);
    const text = screen.getByText("19000Z3");
    expect(text.className).toContain("text-muted-foreground");
  });

  it("una escalera real NO se atenúa", () => {
    render(<LadderPreview summary={summarizeLadder(steps("3x20\"", "2x30\""))} />);
    expect(screen.getByText("3x20\" · 2x30\"").className).toContain("text-foreground/90");
  });

  it("celda vacía no pinta nada", () => {
    render(<LadderPreview summary={summarizeLadder([])} />);
    expect(screen.queryByTestId("ladder-preview")).toBeNull();
  });
});

describe("NoLadderBadge", () => {
  it("dice 'sin progresión'", () => {
    render(<NoLadderBadge />);
    expect(screen.getByText("sin progresión")).toBeDefined();
  });
});
