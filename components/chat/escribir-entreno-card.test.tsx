// @vitest-environment jsdom

/**
 * La tarjeta del copiloto «Entreno preparado para guardar»: abre el panel de
 * escribir con origen `copiloto`, que tal cual se guarda como
 * `machine_generated` (no `coach_approved`, que desde el 15-oct es SUYO).
 */

import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const abrir = vi.fn();
vi.mock("@/components/library/escribir-entreno-context", () => ({
  useEscribirEntreno: () => ({ abrir }),
}));

import { EscribirEntrenoCard } from "./escribir-entreno-card";

describe("EscribirEntrenoCard", () => {
  it("lo que prepara el copiloto se abre como `copiloto`, no como suyo", () => {
    render(
      <EscribirEntrenoCard
        output={{ abrir: "escribir_entreno", texto: "8x100Z4", discipline_code: "natacion", zone_code: "Z4", objective_code: "desarrollo_habilidad", level_n: 5 }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Abrir para revisarlo/ }));
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(abrir.mock.calls[0]![0].origen).toBe("copiloto");
  });
});
