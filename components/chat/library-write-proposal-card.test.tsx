// @vitest-environment jsdom

/**
 * R2-B1 (auditoría ronda 2): la tarjeta enseña TODO lo que se guarda (notas de
 * pieza, de sesión y de cada segmento) y avisa de que `edit_ladder` sustituye
 * la escalera de esa casilla. Y (14-dic): dice disciplina y papel de la pieza
 * con el vocabulario de la biblioteca, y «Descartar» la pliega sin escribir.
 */
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/(app)/library/copiloto-escritura-actions", () => ({ guardarPropuestaDelCopiloto: vi.fn() }));
vi.mock("@/app/(app)/retroalimentacion-actions", () => ({
  registrarDecisionDelCopiloto: vi.fn(async () => null),
  ponerMotivoDelDescarte: vi.fn(async () => true),
}));

import { salidaDePropuesta } from "@/lib/ai/library-write-propuesta";
import { guardarPropuestaDelCopiloto } from "@/app/(app)/library/copiloto-escritura-actions";
import { registrarDecisionDelCopiloto } from "@/app/(app)/retroalimentacion-actions";

import { LibraryWriteProposalCard } from "./library-write-proposal-card";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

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

  it("dice la disciplina y el papel de la pieza", () => {
    const salida = salidaDePropuesta({
      accion: "create_library_piece",
      datos: { kind: "cooldown", name: "Suelta", discipline_code: "carrera", blocks: [{ reps: 1, zone: "Z1", duration_s: 600 }] },
    });
    render(<LibraryWriteProposalCard output={salida} />);
    expect(screen.getByTestId("propuesta-cabecera").textContent).toBe("Pieza propuesta · Carrera · Vuelta a la calma");
  });

  it("sesión: disciplina, «Sesión completa» y el papel de cada segmento", () => {
    const salida = salidaDePropuesta({
      accion: "create_library_session",
      datos: {
        name: "Sesión",
        discipline_code: "natacion",
        segments: [
          { segment_kind: "warmup", custom_description: "400 Z1" },
          { segment_kind: "main", workout_id: 7 },
          { segment_kind: "cooldown", custom_description: "200 Z1" },
        ],
      },
    });
    render(<LibraryWriteProposalCard output={salida} />);
    expect(screen.getByTestId("propuesta-cabecera").textContent).toBe("Sesión propuesta · Natación · Sesión completa");
    const segmentos = screen.getByTestId("propuesta-segmentos").textContent ?? "";
    expect(segmentos).toContain("1. Calentamiento: 400 Z1");
    expect(segmentos).toContain("2. Principal: #7");
    expect(segmentos).toContain("3. Vuelta a la calma: 200 Z1");
  });

  it("escalera: disciplina y «Bloque principal»", () => {
    const salida = salidaDePropuesta({
      accion: "edit_ladder",
      datos: { discipline_code: "ciclismo", zone_code: "Z4", objective_code: "desarrollo_progresion", level_n: 5, peldanos: [{ peldano: 1, text: "3x8' Z4" }] },
    });
    render(<LibraryWriteProposalCard output={salida} />);
    expect(screen.getByTestId("propuesta-cabecera").textContent).toBe("Escalera propuesta · Ciclismo · Bloque principal");
  });

  it("Descartar: pliega la tarjeta en «Descartada», sin botones y sin guardar", () => {
    const salida = salidaDePropuesta({
      accion: "create_library_piece",
      datos: { kind: "warmup", name: "Activación", discipline_code: "natacion", blocks: [{ reps: 1, zone: "Z1", volume_m: 400 }], notes: "Nota de la pieza" },
    });
    render(<LibraryWriteProposalCard output={salida} />);
    fireEvent.click(screen.getByRole("button", { name: /Descartar/ }));
    expect(screen.getByTestId("propuesta-descartada").textContent).toContain("Descartada");
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByText("Nota de la pieza")).toBeNull();
    expect(screen.getByText("Activación")).toBeTruthy();
    expect(guardarPropuestaDelCopiloto).not.toHaveBeenCalled();
    expect(registrarDecisionDelCopiloto).toHaveBeenCalledWith(expect.objectContaining({ punto: "copiloto_biblioteca", desenlace: "descartada" }));
  });

  it("Descartar con el registro hecho: enseña los botones opcionales del motivo", async () => {
    vi.mocked(registrarDecisionDelCopiloto).mockResolvedValueOnce("60000000-0000-0000-0000-000000000001");
    const salida = salidaDePropuesta({
      accion: "create_library_piece",
      datos: { kind: "warmup", name: "Activación", discipline_code: "natacion", blocks: [{ reps: 1, zone: "Z1", volume_m: 400 }] },
    });
    render(<LibraryWriteProposalCard output={salida} />);
    fireEvent.click(screen.getByRole("button", { name: /Descartar/ }));
    expect(await screen.findByRole("group", { name: /Motivo del descarte/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Muy duro" })).toBeTruthy();
  });
});
