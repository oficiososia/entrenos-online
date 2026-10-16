// @vitest-environment jsdom

import * as React from "react";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";

import { CuentaDeAtletas } from "./cuenta-de-atletas";

describe("CuentaDeAtletas", () => {
  it("en singular con uno (QA iPad 16-oct: «1 atletas activos»)", () => {
    const { container } = render(<CuentaDeAtletas activos={1} total={1} />);
    expect(container.textContent).toBe("1 atleta activo · 1 total");
  });

  it("en plural con cero y con varios", () => {
    const { container, rerender } = render(<CuentaDeAtletas activos={6} total={7} />);
    expect(container.textContent).toBe("6 atletas activos · 7 total");
    rerender(<CuentaDeAtletas activos={0} total={2} />);
    expect(container.textContent).toBe("0 atletas activos · 2 total");
  });
});
