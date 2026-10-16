// @vitest-environment jsdom

/**
 * El cuerpo de la tarjeta de un entreno (`WorkoutCardBody`), el mismo en la
 * semana del atleta y en la del grupo. QA del iPad, 16-oct: «10’PZ4/bajada;»
 * no cabía en los 76 px de un día y se cortaba a media palabra, sin «…».
 */

import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/(app)/periodization/actions", () => ({ updateAssignment: vi.fn() }));
vi.mock("./quitar-con-deshacer", () => ({ quitarConDeshacer: vi.fn() }));
vi.mock("@/components/grupos/plan-del-grupo/vinculo-en-el-plan", () => ({ MarcaDelGrupoEnTarjeta: () => null }));

import { WorkoutCardBody } from "./assignment-card";

const LARGO = "10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1’all out";

describe("WorkoutCardBody — la notación en la columna de un día", () => {
  it("parte los tramos sin espacios (no los corta a media palabra) y la recorta a tres líneas con «…»", () => {
    render(<WorkoutCardBody discCode="ciclismo" zoneCode="Z6" target="37'" desc={LARGO} />);
    const p = screen.getByText(LARGO);
    expect(p.className).toContain("wrap-anywhere");
    expect(p.className).toContain("line-clamp-3");
  });

  it("nada solo con hover: ni el punto de feedback lleva `title`", () => {
    const { container } = render(<WorkoutCardBody discCode="ciclismo" zoneCode="Z6" target="37'" desc={LARGO} hasFeedback />);
    expect(container.querySelectorAll("[title]")).toHaveLength(0);
  });
});
