// @vitest-environment jsdom

/**
 * «Rellenar la semana» de un atleta: la Foto solo se enseña si el motor puede
 * repartir esa semana (tiene objetivos de zona). El fallo (30-dic-2026): se
 * ofrecía siempre y, en un plan sin ellos, al pulsar solo salía un error.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/periodization/mapa-temporada/poner-la-semana", () => ({ PonerLaSemana: () => null }));
vi.mock("@/components/periodization/duplicate-week-dialog", () => ({ DuplicateWeekDialog: () => null }));
vi.mock("@/components/periodization/completar-semana-button", () => ({
  CompletarSemanaButton: () => <button type="button">Usar la Foto</button>,
}));
vi.mock("@/components/periodization/generate-week-button", () => ({ requestGenerateWeek: vi.fn() }));
vi.mock("./ultimos-cambios", () => ({ ApuntarAlPulsar: ({ children }: { children: React.ReactNode }) => children }));

import { RellenarLaSemana } from "./rellenar-la-semana";

afterEach(cleanup);

function abrir(puedeCompletar: boolean) {
  render(
    <RellenarLaSemana
      dueno="atleta"
      planId="p1"
      microcicloId="mc1"
      bloque={null}
      semanaTipo={{ de: "ninguna", texto: "" }}
      puedeCompletar={puedeCompletar}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Rellenar la semana" }));
}

describe("RellenarLaSemana · la Foto", () => {
  it("sin objetivos de zona no se enseña; la IA sigue", () => {
    abrir(false);
    expect(screen.queryByText("Foto")).toBeNull();
    expect(screen.queryByRole("button", { name: "Usar la Foto" })).toBeNull();
    expect(screen.getByText("IA")).toBeTruthy();
  });

  it("con objetivos de zona, como siempre", () => {
    abrir(true);
    expect(screen.getByText("Foto")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Usar la Foto" })).toBeTruthy();
  });
});
