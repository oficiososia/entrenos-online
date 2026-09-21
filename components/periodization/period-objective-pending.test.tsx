// @vitest-environment jsdom

/**
 * Tests de la sección «Propuestas de objetivo sin responder».
 *
 * Lo que se prueba, en orden de importancia:
 *  1. Que EXISTE una vía para aceptar un objetivo fuera del chat. Hasta hoy las
 *     filas con status='proposed' quedaban invisibles: ninguna consulta las
 *     miraba y la única forma de aceptarlas era encontrar la card en el hilo
 *     del copiloto.
 *  2. Que el antes→después que se enseña es el que se va a escribir — y que no
 *     resucita las zonas de calidad (el arreglo del suelo aeróbico de hoy).
 *  3. Que un fallo de lectura NO se disfraza de «no hay propuestas»: son cosas
 *     distintas y solo una deja trabajo por hacer.
 *  4. Que sin nada pendiente la sección no ocupa sitio.
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("@/app/(app)/periodization/[id]/period-objective-actions", () => ({
  fetchPendingPeriodObjectives: vi.fn(),
  acceptPeriodObjective: vi.fn(),
  discardPeriodObjective: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import {
  fetchPendingPeriodObjectives,
  type PendingPeriodObjective,
} from "@/app/(app)/periodization/[id]/period-objective-actions";
import { PeriodObjectivePending } from "./period-objective-pending";

const PLAN = "d7ef68d1-30cb-47d9-bf32-1578c27c97a2";

const PENDIENTE: PendingPeriodObjective = {
  id: "11111111-1111-4111-8111-111111111111",
  discipline: "run",
  week_from: 3,
  week_to: 6,
  free_text: "resistencia a la fatiga con tiradas largas",
  rationale: "Tu atleta pierde ritmo en la segunda mitad de la carrera a pie.",
  confidence: "moderada",
  status: "proposed",
  volume_delta_pct: 8,
  zoneWeightDelta: { Z1: 4, Z2: 6, Z3: -4, Z4: -6 },
  zoneBefore: { Z1: 20, Z2: 50, Z3: 15, Z4: 15, Z5: 0 },
  zoneAfter: { Z1: 24, Z2: 56, Z3: 11, Z4: 9, Z5: 0 },
  weeksAffected: 4,
  weeksLocked: 1,
};

beforeEach(() => {
  vi.mocked(fetchPendingPeriodObjectives).mockReset();
});

describe("las propuestas que se quedaron en el aire vuelven a aparecer", () => {
  it("las lista con su frase, su tramo y su disciplina", async () => {
    vi.mocked(fetchPendingPeriodObjectives).mockResolvedValue({
      ok: true,
      pendientes: [PENDIENTE],
    });
    render(<PeriodObjectivePending periodizationId={PLAN} />);

    await waitFor(() => {
      expect(screen.getByText(/Propuestas de objetivo sin responder/u)).toBeTruthy();
    });
    expect(screen.getByText(/resistencia a la fatiga con tiradas largas/u)).toBeTruthy();
    expect(screen.getByText("Carrera")).toBeTruthy();
    expect(screen.getByText(/semanas 3–6/u)).toBeTruthy();
  });

  it("ofrece aplicar y descartar sin volver al chat", async () => {
    vi.mocked(fetchPendingPeriodObjectives).mockResolvedValue({
      ok: true,
      pendientes: [PENDIENTE],
    });
    render(<PeriodObjectivePending periodizationId={PLAN} />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Aplicar el objetivo/u })).toBeTruthy();
    });
    expect(screen.getByRole("button", { name: /Descartar/u })).toBeTruthy();
  });

  it("enseña el antes→después con números, y dice cuántas semanas no se tocan", async () => {
    vi.mocked(fetchPendingPeriodObjectives).mockResolvedValue({
      ok: true,
      pendientes: [PENDIENTE],
    });
    const { container } = render(<PeriodObjectivePending periodizationId={PLAN} />);

    await waitFor(() => {
      expect(screen.getByText(/Qué le pasa al % por zona/u)).toBeTruthy();
    });
    const texto = container.textContent ?? "";
    expect(texto).toContain("20%");
    expect(texto).toContain("24%");
    expect(texto).toMatch(/Afecta a 4 semanas/u);
    expect(texto).toMatch(/1 están editadas a mano y no se tocan/u);
  });

  it("una zona de calidad a cero se enseña a cero: no la resucita al 2%", async () => {
    vi.mocked(fetchPendingPeriodObjectives).mockResolvedValue({
      ok: true,
      pendientes: [PENDIENTE],
    });
    const { container } = render(<PeriodObjectivePending periodizationId={PLAN} />);
    await waitFor(() => {
      expect(screen.getByText(/Qué le pasa al % por zona/u)).toBeTruthy();
    });
    // Z5 estaba a 0 antes y después: ni se pinta como fila ni aparece un 2%.
    expect(container.textContent).not.toContain("2%");
  });
});

describe("qué se ve cuando no hay nada", () => {
  it("sin propuestas pendientes la sección no existe", async () => {
    vi.mocked(fetchPendingPeriodObjectives).mockResolvedValue({ ok: true, pendientes: [] });
    const { container } = render(<PeriodObjectivePending periodizationId={PLAN} />);
    await waitFor(() => {
      expect(vi.mocked(fetchPendingPeriodObjectives)).toHaveBeenCalled();
    });
    expect(container.textContent).toBe("");
  });

  it("un fallo de lectura se cuenta; NO se disfraza de «no hay propuestas»", async () => {
    vi.mocked(fetchPendingPeriodObjectives).mockResolvedValue({
      ok: false,
      error: "permission denied for table period_objectives",
    });
    render(<PeriodObjectivePending periodizationId={PLAN} />);
    await waitFor(() => {
      expect(screen.getByText(/No hemos podido leer las propuestas pendientes/u)).toBeTruthy();
    });
  });

  it("una excepción de la action tampoco desaparece en silencio", async () => {
    vi.mocked(fetchPendingPeriodObjectives).mockRejectedValue(new Error("sesión caducada"));
    render(<PeriodObjectivePending periodizationId={PLAN} />);
    await waitFor(() => {
      // El texto ya no es el de la excepción: pasa por la puerta
      // (`lib/errores.ts`), que reconoce la sesión caducada y añade lo único
      // que aquí hace falta — volver a entrar. Lo que esta prueba guarda
      // sigue siendo lo mismo que guardaba antes: que el fallo SE VE.
      expect(screen.getByText(/sesión ha caducado/u)).toBeTruthy();
      expect(screen.getByText(/Vuelve a entrar/u)).toBeTruthy();
    });
  });
});
