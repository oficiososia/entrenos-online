// @vitest-environment jsdom

/**
 * La FC del histórico en la fila FC: lo vacío se propone con «Usar» (que llama
 * a `usarFcDelHistorico` con SOLO los campos vacíos) y lo lleno que difiere se
 * dice sin botón que pise.
 */

import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, push: vi.fn() }),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));
vi.mock("@/app/(app)/athletes/[id]/physiology-actions", () => ({
  usarFcDelHistorico: vi.fn(),
}));

import { toast } from "sonner";
import { usarFcDelHistorico } from "@/app/(app)/athletes/[id]/physiology-actions";
import type { PropuestaFc } from "@/lib/athletes/fc-del-historico";
import { diaLocal } from "@/lib/athletes/umbrales-con-fecha";
import { FcDelHistorico } from "./fc-del-historico";

const ATHLETE = "11111111-1111-4111-8111-111111111111";

const BASE: PropuestaFc = {
  disciplina: "carrera",
  sesiones: 44,
  ordinal: 3,
  maxEstimada: 201,
  hasta: "2026-10-10",
  antigua: false,
  maxHr: { estado: "proponer", lpm: 201 },
  umbral: { estado: "proponer", lpm: 183 },
  sexoUsado: "desconocido",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(usarFcDelHistorico).mockResolvedValue({
    ok: true,
    guardado: { maxHr: 201, thresholdHr: 183 },
    tss: { estado: "recalculado", actualizadas: 120, sinBase: 3, bloqueadas: 0 },
    historialAnotado: true,
  });
});

describe("FcDelHistorico", () => {
  it("ficha vacía: dice de qué sale y «Usar» guarda las dos", async () => {
    render(<FcDelHistorico athleteId={ATHLETE} propuesta={BASE} />);

    const chip = screen.getByTestId("fc-del-historico");
    expect(chip.textContent).toContain("FC máx 201");
    expect(chip.textContent).toContain("3.ª más alta de 44 sesiones de carrera del último año");
    expect(chip.textContent).toContain("FC umbral ≈ 183");

    fireEvent.click(screen.getByRole("button", { name: "Usar la FC del histórico" }));
    await waitFor(() =>
      expect(usarFcDelHistorico).toHaveBeenCalledWith({ athleteId: ATHLETE, maxHr: 201, thresholdHr: 183, vigenteDesde: diaLocal() }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("FC guardada y TSS recalculado en 120 actividades."),
    );
    expect(refreshMock).toHaveBeenCalled();
  });

  it("máxima ya puesta y distinta: propone solo el umbral y DICE la máxima, sin botón para ella", async () => {
    render(
      <FcDelHistorico
        athleteId={ATHLETE}
        propuesta={{ ...BASE, maxHr: { estado: "difiere", lpm: 201, actual: 194 } }}
      />,
    );

    expect(screen.getByTestId("fc-del-historico").textContent).toContain("de FC máx 201");
    expect(screen.getByTestId("fc-del-historico-difiere").textContent).toBe(
      "Del histórico: FC máx 201 (ahora 194)",
    );
    fireEvent.click(screen.getByRole("button", { name: "Usar la FC del histórico" }));
    await waitFor(() =>
      expect(usarFcDelHistorico).toHaveBeenCalledWith({ athleteId: ATHLETE, maxHr: null, thresholdHr: 183, vigenteDesde: diaLocal() }),
    );
  });

  it("«desde»: el día que elija el entrenador viaja con «Usar»", async () => {
    vi.mocked(usarFcDelHistorico).mockResolvedValue({
      ok: true,
      guardado: { thresholdHr: 183, maxHr: 201 },
      tss: { estado: "recalculado", actualizadas: 3, sinBase: 0, bloqueadas: 0 },
      historialAnotado: true,
    });
    render(<FcDelHistorico athleteId={ATHLETE} propuesta={BASE} />);
    const desde = screen.getByLabelText("Vigente desde");
    expect(desde).toHaveProperty("value", diaLocal());
    fireEvent.change(desde, { target: { value: "2026-10-05" } });
    fireEvent.click(screen.getByRole("button", { name: "Usar la FC del histórico" }));
    await waitFor(() =>
      expect(usarFcDelHistorico).toHaveBeenCalledWith({
        athleteId: ATHLETE,
        maxHr: 201,
        thresholdHr: 183,
        vigenteDesde: "2026-10-05",
      }),
    );
  });

  it("todo lleno y distinto: solo líneas, ningún botón", () => {
    render(
      <FcDelHistorico
        athleteId={ATHLETE}
        propuesta={{
          ...BASE,
          maxHr: { estado: "difiere", lpm: 201, actual: 194 },
          umbral: { estado: "difiere", lpm: 183, actual: 175 },
        }}
      />,
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getAllByTestId("fc-del-historico-difiere")).toHaveLength(2);
  });

  it("todo lleno y cerca: no pinta nada", () => {
    const { container } = render(
      <FcDelHistorico
        athleteId={ATHLETE}
        propuesta={{ ...BASE, maxHr: { estado: "nada" }, umbral: { estado: "nada" } }}
      />,
    );
    expect(container.textContent).toBe("");
  });

  it("si la action falla, lo dice y no refresca", async () => {
    vi.mocked(usarFcDelHistorico).mockResolvedValue({ ok: false, error: "La FC ya está puesta en la ficha: no se pisa." });
    render(<FcDelHistorico athleteId={ATHLETE} propuesta={BASE} />);
    fireEvent.click(screen.getByRole("button", { name: "Usar la FC del histórico" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La FC ya está puesta en la ficha: no se pisa."));
    expect(refreshMock).not.toHaveBeenCalled();
  });
});
