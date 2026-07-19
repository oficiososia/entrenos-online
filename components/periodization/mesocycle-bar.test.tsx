// @vitest-environment jsdom

/**
 * Tests for MesocycleBar (Obj1 — backlog Review 2.0 #1,
 * docs/specs/autoria-directa-entrenador/review-2-backlog.md): edición inline
 * de horas/semana y objetivo del mesociclo, sustituyendo el TODO de solo
 * lectura.
 *
 * Cubre:
 *  1. Lectura: herencia del atleta vs. override propio.
 *  2. Horas — guardar (blur y Enter), cancelar (Escape), volver a herencia
 *     (vaciar el campo y botón "x" dedicado), validación de rango,
 *     fallo de la action (no actualiza el valor mostrado).
 *  3. Objetivo (notes) — guardar, cancelar, "Sin objetivo" cuando no hay.
 *  4. El estado "confirmed" compartido: editar horas y luego el objetivo (sin
 *     re-render de props entre medias) preserva el cambio de horas ya
 *     guardado en el payload del segundo guardado — updateMesocycle escribe
 *     ambas columnas juntas (no hace merge parcial en servidor), así que un
 *     editor no puede usar una prop desactualizada para el campo que no está
 *     tocando.
 *
 * Mocks:
 *  - next/navigation useRouter → refreshMock (vi.hoisted)
 *  - sonner toast → vi.fn()
 *  - @/app/(app)/periodization/actions → updateMesocycle mockeada
 *
 * No se pasa `periodizationId` en estos tests: sin él, el control de "modo
 * de bloque" (ya existente, no tocado por Obj1) cae a su rama de solo
 * lectura y no monta el Popover/MesocycleModePanel — evita depender de
 * portales de @base-ui/react/popover en jsdom para algo que no es parte de
 * esta cola.
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, push: vi.fn() }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/app/(app)/periodization/actions", () => ({
  updateMesocycle: vi.fn(),
}));

import { toast } from "sonner";
import { updateMesocycle } from "@/app/(app)/periodization/actions";
import { MesocycleBar } from "./mesocycle-bar";
import type { TrainingPhaseRow } from "@/lib/periodization/queries";

const PHASE: TrainingPhaseRow = {
  id: 2,
  code: "build",
  name: "Build",
  order_index: 2,
  color_hex: "#3366ff",
};

const baseProps = {
  phase: PHASE,
  start: "2026-08-01",
  end: "2026-08-28",
  widthPct: 25,
  mesocycleId: "meso-1",
};

describe("MesocycleBar — horas/semana inline", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(updateMesocycle).mockResolvedValue({ ok: true });
  });

  it("muestra las horas heredadas del atleta cuando el mesociclo no tiene override", () => {
    render(<MesocycleBar {...baseProps} weeklyHoursTarget={null} athleteWeeklyHoursTarget={8} />);
    expect(screen.getByText("8h (herencia)")).toBeTruthy();
  });

  it("muestra el override del mesociclo sin la etiqueta de herencia", () => {
    render(<MesocycleBar {...baseProps} weeklyHoursTarget={10} athleteWeeklyHoursTarget={8} />);
    expect(screen.getByText("10h")).toBeTruthy();
  });

  it("sin override ni herencia, muestra la invitación a fijar horas", () => {
    render(<MesocycleBar {...baseProps} weeklyHoursTarget={null} athleteWeeklyHoursTarget={null} />);
    expect(screen.getByText("Fijar h/sem")).toBeTruthy();
  });

  it("guarda un nuevo valor al confirmar con blur, preservando fase/fechas/objetivo", async () => {
    render(
      <MesocycleBar
        {...baseProps}
        weeklyHoursTarget={null}
        athleteWeeklyHoursTarget={8}
        notes="Aumentar base aeróbica"
      />,
    );

    fireEvent.click(screen.getByText("8h (herencia)"));
    const input = screen.getByPlaceholderText("h/sem");
    fireEvent.change(input, { target: { value: "12" } });
    fireEvent.blur(input);

    await waitFor(() => {
      expect(updateMesocycle).toHaveBeenCalledWith("meso-1", {
        phase_id: 2,
        start_date: "2026-08-01",
        end_date: "2026-08-28",
        notes: "Aumentar base aeróbica",
        weekly_hours_target: 12,
      });
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("12 h/semana guardadas para este bloque."),
    );
    expect(refreshMock).toHaveBeenCalled();
    // Tras guardar, vuelve a modo lectura con el valor nuevo (sin "(herencia)").
    expect(await screen.findByText("12h")).toBeTruthy();
  });

  it("Enter confirma igual que blur", async () => {
    render(<MesocycleBar {...baseProps} weeklyHoursTarget={6} athleteWeeklyHoursTarget={null} />);
    fireEvent.click(screen.getByText("6h"));
    const input = screen.getByPlaceholderText("h/sem");
    fireEvent.change(input, { target: { value: "9" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(updateMesocycle).toHaveBeenCalledWith(
        "meso-1",
        expect.objectContaining({ weekly_hours_target: 9 }),
      );
    });
  });

  it("Escape cancela sin guardar y restaura el valor mostrado", async () => {
    render(<MesocycleBar {...baseProps} weeklyHoursTarget={6} athleteWeeklyHoursTarget={null} />);
    fireEvent.click(screen.getByText("6h"));
    const input = screen.getByPlaceholderText("h/sem");
    fireEvent.change(input, { target: { value: "99" } });
    fireEvent.keyDown(input, { key: "Escape" });

    expect(updateMesocycle).not.toHaveBeenCalled();
    expect(await screen.findByText("6h")).toBeTruthy();
  });

  it("vaciar el campo y confirmar vuelve a heredar (weekly_hours_target: null)", async () => {
    render(
      <MesocycleBar {...baseProps} weeklyHoursTarget={10} athleteWeeklyHoursTarget={8} notes={null} />,
    );
    fireEvent.click(screen.getByText("10h"));
    const input = screen.getByPlaceholderText("h/sem");
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);

    await waitFor(() => {
      expect(updateMesocycle).toHaveBeenCalledWith(
        "meso-1",
        expect.objectContaining({ weekly_hours_target: null }),
      );
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Ahora hereda las horas/semana del atleta."),
    );
    expect(await screen.findByText("8h (herencia)")).toBeTruthy();
  });

  it('el botón "x" vuelve a heredar sin pasar por el modo edición', async () => {
    render(<MesocycleBar {...baseProps} weeklyHoursTarget={10} athleteWeeklyHoursTarget={8} />);
    const clearBtn = screen.getByTitle("Quitar el override de horas — volver a heredar del atleta");
    fireEvent.click(clearBtn);

    await waitFor(() => {
      expect(updateMesocycle).toHaveBeenCalledWith(
        "meso-1",
        expect.objectContaining({ weekly_hours_target: null }),
      );
    });
    expect(await screen.findByText("8h (herencia)")).toBeTruthy();
  });

  it('no hay botón "x" cuando el mesociclo no tiene override propio', () => {
    render(<MesocycleBar {...baseProps} weeklyHoursTarget={null} athleteWeeklyHoursTarget={8} />);
    expect(
      screen.queryByTitle("Quitar el override de horas — volver a heredar del atleta"),
    ).toBeNull();
  });

  it("un valor fuera de rango (0-40) muestra un toast de error, no guarda y sigue en edición", async () => {
    render(<MesocycleBar {...baseProps} weeklyHoursTarget={6} athleteWeeklyHoursTarget={null} />);
    fireEvent.click(screen.getByText("6h"));
    const input = screen.getByPlaceholderText("h/sem");
    fireEvent.change(input, { target: { value: "999" } });
    fireEvent.blur(input);

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Horas/semana no válidas (0-40)."),
    );
    expect(updateMesocycle).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText("h/sem")).toBeTruthy();
  });

  it("si la action falla, muestra el error y NO actualiza el valor mostrado", async () => {
    vi.mocked(updateMesocycle).mockResolvedValueOnce({
      ok: false,
      error: "No hemos podido actualizar el mesociclo.",
    });
    render(<MesocycleBar {...baseProps} weeklyHoursTarget={6} athleteWeeklyHoursTarget={null} />);
    fireEvent.click(screen.getByText("6h"));
    const input = screen.getByPlaceholderText("h/sem");
    fireEvent.change(input, { target: { value: "20" } });
    fireEvent.blur(input);

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("No hemos podido actualizar el mesociclo."),
    );
    expect(refreshMock).not.toHaveBeenCalled();
    // Vuelve a mostrar el valor ANTERIOR (6h), no el que falló al guardar (20h).
    expect(await screen.findByText("6h")).toBeTruthy();
    expect(screen.queryByText("20h")).toBeNull();
  });

  it("mientras hay un guardado en curso, ya muestra el valor optimista y el disparador queda deshabilitado", async () => {
    let resolveSave: (v: { ok: true }) => void = () => {};
    vi.mocked(updateMesocycle).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSave = resolve;
      }),
    );
    render(<MesocycleBar {...baseProps} weeklyHoursTarget={6} athleteWeeklyHoursTarget={null} />);
    fireEvent.click(screen.getByText("6h"));
    const input = screen.getByPlaceholderText("h/sem");
    fireEvent.change(input, { target: { value: "20" } });
    fireEvent.blur(input);

    // Optimista: ya muestra "20h" sin esperar la respuesta del servidor
    // (evita el parpadeo de volver a "6h" mientras se guarda).
    const trigger = await screen.findByText("20h");
    expect((trigger as HTMLButtonElement).disabled).toBe(true);

    resolveSave({ ok: true });
    await waitFor(() => expect((screen.getByText("20h") as HTMLButtonElement).disabled).toBe(false));
  });
});

describe("MesocycleBar — objetivo del bloque inline", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(updateMesocycle).mockResolvedValue({ ok: true });
  });

  it('muestra "Sin objetivo" cuando el mesociclo no tiene notas', () => {
    render(<MesocycleBar {...baseProps} notes={null} />);
    expect(screen.getByText("Sin objetivo")).toBeTruthy();
  });

  it("muestra el texto del objetivo cuando existe", () => {
    render(<MesocycleBar {...baseProps} notes="Aumentar volumen aeróbico" />);
    expect(screen.getByText("Aumentar volumen aeróbico")).toBeTruthy();
  });

  it("guarda un objetivo nuevo preservando las horas ya fijadas", async () => {
    render(
      <MesocycleBar {...baseProps} weeklyHoursTarget={10} athleteWeeklyHoursTarget={8} notes={null} />,
    );
    fireEvent.click(screen.getByText("Sin objetivo"));
    const input = screen.getByPlaceholderText("Objetivo del bloque");
    fireEvent.change(input, { target: { value: "Aumentar volumen aeróbico" } });
    fireEvent.blur(input);

    await waitFor(() => {
      expect(updateMesocycle).toHaveBeenCalledWith("meso-1", {
        phase_id: 2,
        start_date: "2026-08-01",
        end_date: "2026-08-28",
        notes: "Aumentar volumen aeróbico",
        weekly_hours_target: 10,
      });
    });
    expect(await screen.findByText("Aumentar volumen aeróbico")).toBeTruthy();
  });

  it("Escape cancela la edición del objetivo sin guardar", () => {
    render(<MesocycleBar {...baseProps} notes="Original" />);
    fireEvent.click(screen.getByText("Original"));
    const input = screen.getByPlaceholderText("Objetivo del bloque");
    fireEvent.change(input, { target: { value: "Cambiado" } });
    fireEvent.keyDown(input, { key: "Escape" });

    expect(updateMesocycle).not.toHaveBeenCalled();
    expect(screen.getByText("Original")).toBeTruthy();
  });

  it("vaciar el objetivo lo borra (notes: null)", async () => {
    render(<MesocycleBar {...baseProps} notes="Original" />);
    fireEvent.click(screen.getByText("Original"));
    const input = screen.getByPlaceholderText("Objetivo del bloque");
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);

    await waitFor(() => {
      expect(updateMesocycle).toHaveBeenCalledWith(
        "meso-1",
        expect.objectContaining({ notes: null }),
      );
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Objetivo del bloque borrado."));
    expect(await screen.findByText("Sin objetivo")).toBeTruthy();
  });

  it(
    "editar horas y luego el objetivo conserva el cambio de horas ya guardado " +
      "(el estado confirmado es compartido — evita la carrera de updateMesocycle)",
    async () => {
      render(
        <MesocycleBar
          {...baseProps}
          weeklyHoursTarget={null}
          athleteWeeklyHoursTarget={8}
          notes={null}
        />,
      );

      // 1. Edita horas y espera a que el guardado asiente del todo (incluido
      //    que `pending` vuelva a false — no basta con que el texto "12h" ya
      //    esté en el DOM, porque eso ocurre de forma optimista ANTES de que
      //    la transition/round-trip terminen; si el paso 2 hiciera click
      //    mientras el botón sigue disabled, el click sería un no-op).
      fireEvent.click(screen.getByText("8h (herencia)"));
      fireEvent.change(screen.getByPlaceholderText("h/sem"), { target: { value: "12" } });
      fireEvent.blur(screen.getByPlaceholderText("h/sem"));
      await waitFor(() => {
        expect((screen.getByText("12h") as HTMLButtonElement).disabled).toBe(false);
      });
      expect(updateMesocycle).toHaveBeenCalledTimes(1);

      // 2. Ahora edita el objetivo — las props originales (weeklyHoursTarget=null)
      //    nunca cambiaron en este render; solo el estado interno confirmado lo hizo.
      fireEvent.click(screen.getByText("Sin objetivo"));
      fireEvent.change(screen.getByPlaceholderText("Objetivo del bloque"), {
        target: { value: "Bloque de calidad" },
      });
      fireEvent.blur(screen.getByPlaceholderText("Objetivo del bloque"));

      await waitFor(() => expect(updateMesocycle).toHaveBeenCalledTimes(2));
      expect(updateMesocycle).toHaveBeenNthCalledWith(
        2,
        "meso-1",
        expect.objectContaining({
          weekly_hours_target: 12,
          notes: "Bloque de calidad",
        }),
      );
    },
  );
});

describe("MesocycleBar — sin mesocycleId (fallback de solo lectura)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sin mesocycleId, las horas se muestran pero no son clicables ni editables", () => {
    render(
      <MesocycleBar
        phase={PHASE}
        start="2026-08-01"
        end="2026-08-28"
        widthPct={25}
        weeklyHoursTarget={10}
        athleteWeeklyHoursTarget={8}
      />,
    );
    const el = screen.getByText("10h");
    expect(el.tagName).toBe("SPAN");
    expect(screen.queryByText("Sin objetivo")).toBeNull();
  });
});
