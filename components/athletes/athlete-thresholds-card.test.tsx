// @vitest-environment jsdom

/**
 * Tests del panel UNIFICADO de umbrales (Hallazgo #8 Review 2.0): una fila
 * por disciplina (natación CSS · ciclismo W/kg + W · carrera ritmo) + fila de
 * FC + aviso de TSS solo-si-falta + Recalcular TSS + la propuesta del atleta
 * colgando de la fila de su disciplina.
 *
 * Mocks:
 *  - next/navigation useRouter → refreshMock (vi.hoisted)
 *  - sonner toast → vi.fn()
 *  - @/app/(app)/athletes/actions → upsertAthleteThreshold mockeada
 *  - @/app/(app)/athletes/[id]/physiology-actions → upsertAthleteHeartRates
 *  - global.fetch → vi.fn() (Recalcular TSS)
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

vi.mock("@/app/(app)/athletes/actions", () => ({
  upsertAthleteThreshold: vi.fn(),
  adoptThresholdProposal: vi.fn(),
  discardThresholdProposal: vi.fn(),
}));

vi.mock("@/app/(app)/athletes/[id]/physiology-actions", () => ({
  upsertAthleteHeartRates: vi.fn(),
}));

const mockFetch = vi.fn();
global.fetch = mockFetch;

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { toast } from "sonner";
import {
  adoptThresholdProposal,
  upsertAthleteThreshold,
} from "@/app/(app)/athletes/actions";
import type { ThresholdProposalNotice } from "@/lib/athletes/threshold-proposals";
import { upsertAthleteHeartRates } from "@/app/(app)/athletes/[id]/physiology-actions";
import {
  AthleteThresholdsCard,
  type PhysiologySnapshot,
  type ThresholdDisciplineInput,
} from "./athlete-thresholds-card";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const ATHLETE = "11111111-1111-4111-8111-111111111111";

/** Hace 61 días — supera el umbral de 56 días ⇒ frescura "stale". */
const STALE_ISO = new Date(Date.now() - 61 * 86_400_000).toISOString();

const DISCIPLINES: ThresholdDisciplineInput[] = [
  {
    disciplineId: 1,
    code: "natacion",
    thresholdPaceSeconds: 70, // 1:10 /100m
    thresholdCyclingDecimal: null,
    updatedAt: STALE_ISO, // hace ~2 meses → stale
  },
  {
    disciplineId: 2,
    code: "ciclismo",
    thresholdPaceSeconds: null,
    thresholdCyclingDecimal: 5.2,
    updatedAt: null,
  },
  {
    disciplineId: 3,
    code: "carrera",
    thresholdPaceSeconds: 220, // 3:40 /km
    thresholdCyclingDecimal: null,
    updatedAt: null,
  },
];

const EMPTY_PHYSIOLOGY: PhysiologySnapshot = {
  ftp_watts: null,
  threshold_hr: null,
  max_hr: null,
  threshold_pace_s_per_km: null,
  css_swim_s_per_100m: null,
  updated_at: null,
};

const FULL_PHYSIOLOGY: PhysiologySnapshot = {
  ftp_watts: 312,
  threshold_hr: 168,
  max_hr: 188,
  threshold_pace_s_per_km: 220,
  css_swim_s_per_100m: 70,
  updated_at: "2026-07-01T10:00:00Z",
};

function renderCard(
  overrides: Partial<{
    physiology: PhysiologySnapshot;
    bodyWeightKg: number | null;
    notices: ThresholdProposalNotice[];
  }> = {},
) {
  return render(
    <AthleteThresholdsCard
      athleteId={ATHLETE}
      disciplines={DISCIPLINES}
      physiology={overrides.physiology ?? EMPTY_PHYSIOLOGY}
      bodyWeightKg={
        overrides.bodyWeightKg === undefined ? null : overrides.bodyWeightKg
      }
      notices={overrides.notices}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockFetch.mockReset();
  vi.mocked(upsertAthleteThreshold).mockResolvedValue({ ok: true });
  vi.mocked(upsertAthleteHeartRates).mockResolvedValue({
    ok: true,
    guardado: { thresholdHr: 165, maxHr: 190 },
    tss: { estado: "recalculado", actualizadas: 4, sinBase: 0, bloqueadas: 0 },
    historialAnotado: true,
  });
});

// ---------------------------------------------------------------------------
// Estructura del panel
// ---------------------------------------------------------------------------

describe("AthleteThresholdsCard — panel unificado", () => {
  it("renderiza las 3 disciplinas + la fila FC + Recalcular TSS en un único panel", () => {
    renderCard();

    expect(screen.getByText("Natación")).toBeTruthy();
    expect(screen.getByText("Ciclismo")).toBeTruthy();
    expect(screen.getByText("Carrera")).toBeTruthy();
    expect(screen.getByTestId("umbral-fila-fc")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Recalcular TSS/i }),
    ).toBeTruthy();
    // 4 botones Guardar (uno por fila): natación, ciclismo, carrera, FC.
    expect(screen.getAllByRole("button", { name: /^Guardar / })).toHaveLength(4);
  });

  it("sin párrafos explicativos: ninguna frase larga de ayuda en el panel", () => {
    renderCard({ physiology: FULL_PHYSIOLOGY, bodyWeightKg: 60 });

    expect(screen.queryByText(/Una sola fuente/)).toBeNull();
    expect(screen.queryByText(/Umbrales completos/)).toBeNull();
    expect(screen.queryByText(/Convertimos/)).toBeNull();
  });

  it("muestra la antigüedad F7 del umbral que la tiene, como indicador y en ámbar si es antigua", () => {
    renderCard();

    // Solo natación tiene updatedAt (hace ~2 meses ⇒ stale).
    const indicador = screen.getByTestId("umbral-antiguedad");
    expect(indicador.getAttribute("data-stale")).toBe("true");
    expect(indicador.getAttribute("title")).toContain("revisa si sigue vigente");
    expect(indicador.textContent).toMatch(/hace/);
  });

  it("dual ciclismo: muestra el hint de conversión con el peso y deriva vatios del W/kg", () => {
    renderCard({ bodyWeightKg: 60 });

    // 5.2 W/kg × 60 kg = 312 W como derivación live (placeholder + ayuda del campo).
    const wattsInput = screen.getByLabelText(/FTP en vatios/) as HTMLInputElement;
    expect(wattsInput.placeholder).toBe("312");
    expect(wattsInput.title).toMatch(/≈ 312 W con 60 kg/);
  });

  it("sin peso del atleta: pide los vatios a mano", () => {
    renderCard({ bodyWeightKg: null });
    expect(screen.getByTestId("ftp-sin-peso")).toBeTruthy();
    expect(
      (screen.getByLabelText(/FTP en vatios/) as HTMLInputElement).title,
    ).toMatch(/Sin peso del atleta: rellena los vatios a mano/);
  });
});

// ---------------------------------------------------------------------------
// Aviso "sin estos valores no hay TSS/PMC" — solo si de verdad falta
// ---------------------------------------------------------------------------

describe("aviso de datos TSS", () => {
  it("con physiology vacía lista TODO lo que falta", () => {
    renderCard({ physiology: EMPTY_PHYSIOLOGY });

    const warning = screen.getByTestId("missing-physiology-warning");
    expect(warning.textContent).toContain("FTP en vatios (ciclismo)");
    expect(warning.textContent).toContain("FC umbral");
    expect(warning.textContent).toContain("ritmo umbral de carrera");
    expect(warning.textContent).toContain("CSS de natación");
  });

  it("con huecos parciales solo lista lo que falta (el bug original: pace/CSS)", () => {
    renderCard({
      physiology: {
        ...FULL_PHYSIOLOGY,
        threshold_pace_s_per_km: null,
        css_swim_s_per_100m: null,
      },
    });

    const warning = screen.getByTestId("missing-physiology-warning");
    expect(warning.textContent).toContain("ritmo umbral de carrera");
    expect(warning.textContent).toContain("CSS de natación");
    expect(warning.textContent).not.toContain("FTP en vatios");
    expect(warning.textContent).not.toContain("FC umbral");
  });

  it("con physiology completa NO hay aviso — confirma que TSS/PMC están operativos", () => {
    renderCard({ physiology: FULL_PHYSIOLOGY });

    expect(screen.queryByTestId("missing-physiology-warning")).toBeNull();
    expect(screen.queryByTestId("physiology-read-error")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Write-path desde la UI
// ---------------------------------------------------------------------------

describe("guardado unificado", () => {
  it("carrera: guarda el ritmo en segundos vía upsertAthleteThreshold", async () => {
    renderCard();

    const input = screen.getByPlaceholderText("4:00");
    fireEvent.change(input, { target: { value: "3:45" } });

    fireEvent.click(screen.getByRole("button", { name: "Guardar carrera" }));

    await waitFor(() => {
      expect(upsertAthleteThreshold).toHaveBeenCalledWith({
        athleteId: ATHLETE,
        disciplineId: 3,
        thresholdPaceSeconds: 225,
        thresholdCyclingDecimal: null,
      });
    });
    await waitFor(() => expect(refreshMock).toHaveBeenCalled());
  });

  it("ciclismo: manda W/kg + vatios explícitos cuando el coach los escribe", async () => {
    renderCard({ bodyWeightKg: 60 });

    const wattsInput = screen.getByLabelText(/FTP en vatios/);
    fireEvent.change(wattsInput, { target: { value: "300" } });

    fireEvent.click(screen.getByRole("button", { name: "Guardar ciclismo" }));

    await waitFor(() => {
      expect(upsertAthleteThreshold).toHaveBeenCalledWith({
        athleteId: ATHLETE,
        disciplineId: 2,
        thresholdPaceSeconds: null,
        thresholdCyclingDecimal: 5.2,
        cyclingWatts: 300,
      });
    });
  });

  it("ciclismo: sin vatios escritos manda cyclingWatts null (el server deriva de peso)", async () => {
    renderCard({ bodyWeightKg: 60 });

    const wkgInput = screen.getByPlaceholderText("4.0");
    fireEvent.change(wkgInput, { target: { value: "5.0" } });

    fireEvent.click(screen.getByRole("button", { name: "Guardar ciclismo" }));

    await waitFor(() => {
      expect(upsertAthleteThreshold).toHaveBeenCalledWith({
        athleteId: ATHLETE,
        disciplineId: 2,
        thresholdPaceSeconds: null,
        thresholdCyclingDecimal: 5,
        cyclingWatts: null,
      });
    });
  });

  it("FC: guarda umbral y máxima vía upsertAthleteHeartRates (nunca toca el umbral de disciplina)", async () => {
    renderCard();

    fireEvent.change(screen.getByPlaceholderText("168"), {
      target: { value: "165" },
    });
    fireEvent.change(screen.getByPlaceholderText("188"), {
      target: { value: "190" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Guardar FC" }));

    await waitFor(() => {
      expect(upsertAthleteHeartRates).toHaveBeenCalledWith({
        athleteId: ATHLETE,
        thresholdHr: 165,
        maxHr: 190,
      });
    });
    expect(upsertAthleteThreshold).not.toHaveBeenCalled();
    // El guardado de la FC recalcula el TSS y el aviso lo cuenta (sin «zonas»).
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("FC guardada y TSS recalculado en 4 actividades."),
    );
  });

  it("la FC del histórico cuelga de la fila FC", () => {
    render(
      <AthleteThresholdsCard
        athleteId={ATHLETE}
        disciplines={DISCIPLINES}
        physiology={EMPTY_PHYSIOLOGY}
        bodyWeightKg={null}
        propuestaFc={<span data-testid="hueco-fc">Del histórico</span>}
      />,
    );
    expect(
      screen.getByTestId("umbral-fila-fc").contains(screen.getByTestId("hueco-fc")),
    ).toBe(true);
  });

  it("ritmo inválido: toast de error y NO llama a la action", async () => {
    renderCard();

    const input = screen.getByPlaceholderText("4:00");
    fireEvent.change(input, { target: { value: "abc" } });

    fireEvent.click(screen.getByRole("button", { name: "Guardar carrera" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(upsertAthleteThreshold).not.toHaveBeenCalled();
  });

  it("Recalcular TSS: POST al endpoint del coach y refresh con el resumen", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, updated: 21, unscored: 3 }),
    });

    renderCard();
    fireEvent.click(screen.getByRole("button", { name: /Recalcular TSS/i }));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        `/api/coach/recompute-tss/${ATHLETE}`,
        { method: "POST" },
      );
    });
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining("21 actualizadas"),
      );
    });
    expect(refreshMock).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Propuesta del atleta — integrada en la fila de su disciplina
// ---------------------------------------------------------------------------

describe("propuesta del atleta en la fila", () => {
  const NOTICE: ThresholdProposalNotice = {
    disciplineId: 2,
    code: "ciclismo",
    proposedAt: STALE_ISO,
    proposedLabel: "2,66 W/kg",
    currentLabel: "5,20 W/kg",
    direction: "down",
    proposedPaceSeconds: null,
    proposedCyclingDecimal: 2.66,
  };

  it("cuelga de la fila de SU disciplina y no de un bloque aparte", () => {
    renderCard({ notices: [NOTICE] });

    const fila = screen.getByTestId("umbral-fila-ciclismo");
    expect(fila.contains(screen.getByTestId("threshold-proposal"))).toBe(true);
    expect(screen.getAllByTestId("threshold-proposal")).toHaveLength(1);
    expect(screen.getByText("2,66 W/kg")).toBeTruthy();
    expect(screen.getByText(/ahora 5,20 W\/kg/)).toBeTruthy();
  });

  it("Adoptar manda el valor propuesto por adoptThresholdProposal", async () => {
    vi.mocked(adoptThresholdProposal).mockResolvedValue({ ok: true });
    renderCard({ notices: [NOTICE] });

    fireEvent.click(screen.getByRole("button", { name: /Adoptar/ }));

    await waitFor(() => {
      expect(adoptThresholdProposal).toHaveBeenCalledWith({
        athleteId: ATHLETE,
        disciplineId: 2,
        proposedPaceSeconds: null,
        proposedCyclingDecimal: 2.66,
      });
    });
  });

  it("sin propuestas no pinta ninguna", () => {
    renderCard();
    expect(screen.queryByTestId("threshold-proposal")).toBeNull();
  });
});
