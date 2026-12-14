// @vitest-environment jsdom

/**
 * R2-B1 (auditoría ronda 2): la tarjeta enseña TODO lo que se guarda (notas de
 * pieza, de sesión y de cada segmento) y avisa de que `edit_ladder` sustituye
 * la escalera de esa casilla.
 */
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/(app)/library/copiloto-escritura-actions", () => ({ guardarPropuestaDelCopiloto: vi.fn() }));

import { salidaDePropuesta } from "@/lib/ai/library-write-propuesta";

import { LibraryWriteProposalCard } from "./library-write-proposal-card";

describe("LibraryWriteProposalCard", () => {
  it("pieza: enseña sus notas", () => {
    const salida = salidaDePropuesta({
      accion: "create_library_piece",
      datos: { kind: "warmup", name: "Activación", discipline_code: "natacion", blocks: [{ reps: 1, zone: "Z1", volume_m: 400 }], notes: "Nota de la pieza" },
    });
    render(<LibraryWriteProposalCard output={salida} />);
    expect(screen.getByText("Nota de la pieza")).toBeTruthy();
  });

  it("sesión: cada segmento con sus notas, y las de la sesión", () => {
    const salida = salidaDePropuesta({
      accion: "create_library_session",
      datos: {
        name: "Sesión",
        discipline_code: "carrera",
        notes: "Nota de la sesión",
        segments: [
          { segment_kind: "warmup", custom_description: "15' Z1", notes: "Nota del calentamiento" },
          { segment_kind: "main", workout_id: 42 },
        ],
      },
    });
    render(<LibraryWriteProposalCard output={salida} />);
    expect(screen.getByText("Nota de la sesión")).toBeTruthy();
    expect(screen.getByText("Nota del calentamiento")).toBeTruthy();
    expect(screen.getByTestId("propuesta-segmentos").textContent).toContain("#42");
  });

  it("escalera: avisa de que sustituye la de esa casilla", () => {
    const salida = salidaDePropuesta({
      accion: "edit_ladder",
      datos: { discipline_code: "ciclismo", zone_code: "Z4", objective_code: "desarrollo_progresion", level_n: 5, peldanos: [{ peldano: 1, text: "3x8' Z4" }] },
    });
    render(<LibraryWriteProposalCard output={salida} />);
    expect(screen.getByTestId("propuesta-sustituye").textContent).toBe(
      "Sustituye la escalera de ciclismo / Z4 / desarrollo_progresion / N5.",
    );
  });
});
