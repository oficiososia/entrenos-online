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
 *  3. Objetivo del bloque (coach_block_objective, fusión "Objetivo del
 *     bloque" — antes editaba `notes`, ahora la MISMA columna que el editor
 *     de "Objetivos de los bloques") — guardar, cancelar, borrar, la
 *     SUGERENCIA por fase (NOTE_BY_PHASE) cuando está vacío, validación de
 *     longitud, fallo de la action.
 *  4. Horas y objetivo son acciones INDEPENDIENTES (dos columnas, dos
 *     server actions, dos estados locales, dos transitions) — a diferencia
 *     de antes de la fusión, cuando ambas viajaban en la misma llamada a
 *     `updateMesocycle` y compartían un único estado "confirmed" para evitar
 *     que una pisara a la otra con una prop desactualizada. Esa razón ya no
 *     aplica: se prueba que son independientes, no que se protegen entre sí.
 *
 * Mocks:
 *  - next/navigation useRouter → refreshMock (vi.hoisted)
 *  - sonner toast → vi.fn()
 *  - @/app/(app)/periodization/actions → updateMesocycle mockeada (horas)
 *  - @/app/(app)/periodization/[id]/mesocycle-mode-actions →
 *    saveMesocycleBlockObjective mockeada (objetivo)
 *
 * `periodizationId` NO se pasa en los tests de horas/fallback (sin él, el
 * control de "modo de bloque" cae a su rama de solo lectura y no monta el
 * Popover/MesocycleModePanel — evita depender de portales de
 * @base-ui/react/popover en jsdom para algo ajeno a esa cola). El objetivo
 * del bloque SÍ lo exige (saveMesocycleBlockObjective lo necesita, igual que
 * el resto de acciones de mesocycle-mode-actions.ts) — sus tests lo pasan
 * explícitamente vía `withPerio`.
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

vi.mock("@/app/(app)/periodization/[id]/mesocycle-mode-actions", () => ({
  saveMesocycleBlockObjective: vi.fn(),
}));

import { toast } from "sonner";
import { updateMesocycle } from "@/app/(app)/periodization/actions";
import { saveMesocycleBlockObjective } from "@/app/(app)/periodization/[id]/mesocycle-mode-actions";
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

/** Mismos props + periodizationId — lo exige el campo de objetivo del bloque. */
const withPerio = { ...baseProps, periodizationId: "perio-1" };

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

describe("MesocycleBar — objetivo del bloque inline (coach_block_objective)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(updateMesocycle).mockResolvedValue({ ok: true });
    vi.mocked(saveMesocycleBlockObjective).mockResolvedValue({ ok: true });
  });

  it('sin coach_block_objective y sin sugerencia por fase (phase.code "build" no es canónico), muestra "Sin objetivo"', () => {
    render(<MesocycleBar {...withPerio} coachBlockObjective={null} />);
    expect(screen.getByText("Sin objetivo")).toBeTruthy();
  });

  it("sin coach_block_objective pero con phase.code canónico, muestra la SUGERENCIA por fase (NOTE_BY_PHASE) sin guardarla", () => {
    render(
      <MesocycleBar
        {...withPerio}
        phase={{ ...PHASE, code: "base" }}
        coachBlockObjective={null}
      />,
    );
    expect(screen.getByText("Base aeróbica con volumen progresivo")).toBeTruthy();
    expect(saveMesocycleBlockObjective).not.toHaveBeenCalled();
  });

  it("muestra el texto real cuando coach_block_objective tiene contenido (gana a la sugerencia por fase)", () => {
    render(
      <MesocycleBar
        {...withPerio}
        phase={{ ...PHASE, code: "base" }}
        coachBlockObjective="Aumentar volumen aeróbico"
      />,
    );
    expect(screen.getByText("Aumentar volumen aeróbico")).toBeTruthy();
    expect(screen.queryByText("Base aeróbica con volumen progresivo")).toBeNull();
  });

  it("sin periodizationId, el campo de objetivo no se muestra en absoluto (aunque haya mesocycleId)", () => {
    render(<MesocycleBar {...baseProps} coachBlockObjective="Algo real" />);
    expect(screen.queryByText("Algo real")).toBeNull();
    expect(screen.queryByText("Sin objetivo")).toBeNull();
  });

  it("guarda un objetivo nuevo con saveMesocycleBlockObjective (NO con updateMesocycle)", async () => {
    render(
      <MesocycleBar
        {...withPerio}
        weeklyHoursTarget={10}
        athleteWeeklyHoursTarget={8}
        coachBlockObjective={null}
      />,
    );
    fireEvent.click(screen.getByText("Sin objetivo"));
    const input = screen.getByPlaceholderText("Objetivo del bloque");
    fireEvent.change(input, { target: { value: "Aumentar volumen aeróbico" } });
    fireEvent.blur(input);

    await waitFor(() => {
      expect(saveMesocycleBlockObjective).toHaveBeenCalledWith({
        periodizationId: "perio-1",
        mesocycleId: "meso-1",
        objectiveText: "Aumentar volumen aeróbico",
      });
    });
    // Columna y action independientes de las horas: updateMesocycle no se llama.
    expect(updateMesocycle).not.toHaveBeenCalled();
    expect(await screen.findByText("Aumentar volumen aeróbico")).toBeTruthy();
    // Las horas, ya fijadas por props, siguen mostrándose sin tocar.
    expect(screen.getByText("10h")).toBeTruthy();
  });

  it("Escape cancela la edición del objetivo sin guardar", () => {
    render(<MesocycleBar {...withPerio} coachBlockObjective="Original" />);
    fireEvent.click(screen.getByText("Original"));
    const input = screen.getByPlaceholderText("Objetivo del bloque");
    fireEvent.change(input, { target: { value: "Cambiado" } });
    fireEvent.keyDown(input, { key: "Escape" });

    expect(saveMesocycleBlockObjective).not.toHaveBeenCalled();
    expect(screen.getByText("Original")).toBeTruthy();
  });

  it("vaciar el objetivo lo borra (objectiveText: null) y vuelve a mostrar la sugerencia por fase", async () => {
    render(
      <MesocycleBar
        {...withPerio}
        phase={{ ...PHASE, code: "base" }}
        coachBlockObjective="Original"
      />,
    );
    fireEvent.click(screen.getByText("Original"));
    // Mientras edita, el placeholder del input YA es la sugerencia por fase
    // (phase.code "base"), no el genérico "Objetivo del bloque".
    const input = screen.getByPlaceholderText("Base aeróbica con volumen progresivo");
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);

    await waitFor(() => {
      expect(saveMesocycleBlockObjective).toHaveBeenCalledWith(
        expect.objectContaining({ objectiveText: null }),
      );
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Objetivo del bloque borrado."));
    // Vacío + fase "base": vuelve a enseñar la sugerencia, no un genérico "Sin objetivo".
    expect(await screen.findByText("Base aeróbica con volumen progresivo")).toBeTruthy();
  });

  it("un objetivo de más de 500 caracteres muestra un toast de error, no guarda y sigue en edición", async () => {
    render(<MesocycleBar {...withPerio} coachBlockObjective={null} />);
    fireEvent.click(screen.getByText("Sin objetivo"));
    const input = screen.getByPlaceholderText("Objetivo del bloque");
    fireEvent.change(input, { target: { value: "x".repeat(501) } });
    fireEvent.blur(input);

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("El objetivo no puede superar los 500 caracteres."),
    );
    expect(saveMesocycleBlockObjective).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText("Objetivo del bloque")).toBeTruthy();
  });

  it("si la action falla, muestra el error y NO actualiza el valor mostrado", async () => {
    vi.mocked(saveMesocycleBlockObjective).mockResolvedValueOnce({
      ok: false,
      error: "No hemos podido guardar el objetivo.",
    });
    render(
      <MesocycleBar
        {...withPerio}
        phase={{ ...PHASE, code: "base" }}
        coachBlockObjective="Original"
      />,
    );
    fireEvent.click(screen.getByText("Original"));
    // Mismo motivo que el test anterior: placeholder = sugerencia por fase.
    const input = screen.getByPlaceholderText("Base aeróbica con volumen progresivo");
    fireEvent.change(input, { target: { value: "Cambiado" } });
    fireEvent.blur(input);

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("No hemos podido guardar el objetivo."),
    );
    expect(refreshMock).not.toHaveBeenCalled();
    expect(await screen.findByText("Original")).toBeTruthy();
    expect(screen.queryByText("Cambiado")).toBeNull();
  });

  it(
    "editar horas y luego el objetivo son guardados INDEPENDIENTES: dos acciones " +
      "distintas, ninguna espera ni pisa a la otra (ya no comparten un único " +
      "estado 'confirmed' como antes de la fusión)",
    async () => {
      render(
        <MesocycleBar
          {...withPerio}
          weeklyHoursTarget={null}
          athleteWeeklyHoursTarget={8}
          coachBlockObjective={null}
        />,
      );

      // 1. Edita horas y espera a que el guardado asiente del todo.
      fireEvent.click(screen.getByText("8h (herencia)"));
      fireEvent.change(screen.getByPlaceholderText("h/sem"), { target: { value: "12" } });
      fireEvent.blur(screen.getByPlaceholderText("h/sem"));
      await waitFor(() => {
        expect((screen.getByText("12h") as HTMLButtonElement).disabled).toBe(false);
      });
      expect(updateMesocycle).toHaveBeenCalledTimes(1);
      expect(saveMesocycleBlockObjective).not.toHaveBeenCalled();

      // 2. Edita el objetivo — acción totalmente separada.
      fireEvent.click(screen.getByText("Sin objetivo"));
      fireEvent.change(screen.getByPlaceholderText("Objetivo del bloque"), {
        target: { value: "Bloque de calidad" },
      });
      fireEvent.blur(screen.getByPlaceholderText("Objetivo del bloque"));

      await waitFor(() => expect(saveMesocycleBlockObjective).toHaveBeenCalledTimes(1));
      expect(saveMesocycleBlockObjective).toHaveBeenCalledWith({
        periodizationId: "perio-1",
        mesocycleId: "meso-1",
        objectiveText: "Bloque de calidad",
      });
      // updateMesocycle NO se vuelve a llamar por editar el objetivo.
      expect(updateMesocycle).toHaveBeenCalledTimes(1);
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
