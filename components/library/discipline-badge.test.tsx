// @vitest-environment jsdom

import * as React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { DisciplineBadge } from "@/components/domain/discipline-badge";

describe("DisciplineBadge", () => {
  it("renderiza label Natación para code=natacion", () => {
    render(<DisciplineBadge code="natacion" />);
    expect(screen.getByText("Natación")).toBeTruthy();
  });

  it("renderiza label Ciclismo para code=ciclismo", () => {
    render(<DisciplineBadge code="ciclismo" />);
    expect(screen.getByText("Ciclismo")).toBeTruthy();
  });

  it("renderiza label Carrera para code=carrera", () => {
    render(<DisciplineBadge code="carrera" />);
    expect(screen.getByText("Carrera")).toBeTruthy();
  });

  it("oculta el label visualmente con showLabel=false pero lo incluye en sr-only", () => {
    const { container } = render(<DisciplineBadge code="natacion" showLabel={false} />);
    const srOnly = container.querySelector(".sr-only");
    expect(srOnly).toBeTruthy();
    expect(srOnly?.textContent).toBe("Natación");
  });
});
