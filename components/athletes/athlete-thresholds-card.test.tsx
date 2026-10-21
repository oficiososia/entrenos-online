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
import { diaLocal } from "@/lib/athletes/umbrales-con-fecha";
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

const SIN_CARGA = { de: "nada", valor: null } as const;

/**
 * Como el atleta real f9c8: natación con SU umbral (1:10 /100m); ciclismo y
 * carrera sin umbral propio, con el Z4 de su nivel N8 (5,20 W/kg y 3:20 /km).
 */
const DISCIPLINES: ThresholdDisciplineInput[] = [
  {
    disciplineId: 1,
    code: "natacion",
    thresholdPaceSeconds: 70, // 1:10 /100m
    thresholdCyclingDecimal: null,
    updatedAt: STALE_ISO, // hace ~2 meses → stale
    source: "athlete",
    levelN: 8,
    carga: SIN_CARGA,
  },
  {
    disciplineId: 2,
    code: "ciclismo",
    thresholdPaceSeconds: null,
    thresholdCyclingDecimal: 5.2,
    updatedAt: null,
    source: "level",
    levelN: 8,
    carga: SIN_CARGA,
  },
  {
    disciplineId: 3,
    code: "carrera",
    thresholdPaceSeconds: 200, // 3:20 /km
    thresholdCyclingDecimal: null,
    updatedAt: null,
    source: "level",
    levelN: 8,
    carga: SIN_CARGA,
  },
];

/** f9c8 tal cual: el TSS de bici y carrera usa lo que escribió el atleta (193 W, 3:40 /km). */
const DISCIPLINES_F9C8: ThresholdDisciplineInput[] = DISCIPLINES.map((d) =>
  d.code === "natacion"
    ? { ...d, carga: { de: "propio", valor: 70 } }
    : d.code === "ciclismo"
      ? { ...d, carga: { de: "propuesta", valor: 193 } }
      : { ...d, carga: { de: "propuesta", valor: 220 } },
);

/** Caso real (21-oct): FTP 283 W (del histórico), sin fila en W/kg, sin peso. */
const BICI_283: ThresholdDisciplineInput[] = DISCIPLINES.map((d) =>
  d.code === "ciclismo"
    ? {
        ...d,
        thresholdCyclingDecimal: null,
        thresholdCyclingWatts: 283,
        source: "athlete" as const,
        carga: { de: "propio" as const, valor: 283 },
      }
    : d,
);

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
    disciplines: ThresholdDisciplineInput[];
    physiology: PhysiologySnapshot;
    bodyWeightKg: number | null;
    notices: ThresholdProposalNotice[];
  }> = {},
) {
  return render(
    <AthleteThresholdsCard
      athleteId={ATHLETE}
      disciplines={overrides.disciplines ?? DISCIPLINES}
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

  it("bici en vatios: el FTP se ve y se edita en W; el W/kg va al lado si hay peso", () => {
    renderCard({ disciplines: BICI_283, bodyWeightKg: 70.75 });
    expect((screen.getByLabelText(/FTP en vatios/) as HTMLInputElement).value).toBe("283");
    expect(screen.queryByLabelText(/FTP en W\/kg/)).toBeNull();
    expect(screen.getByTestId("ftp-wkg-secundario").textContent).toMatch(/4,00 W\/kg/);
  });

  it("bici SIN peso: el FTP en W se ve igual, no hay W/kg ni aviso que bloquee", () => {
    renderCard({ disciplines: BICI_283, bodyWeightKg: null });
    expect((screen.getByLabelText(/FTP en vatios/) as HTMLInputElement).value).toBe("283");
    expect(screen.getByTestId("ftp-wkg-secundario").textContent).not.toMatch(/\d W\/kg/);
    expect(screen.queryByTestId("ftp-sin-peso")).toBeNull();
    expect(screen.queryByTestId("umbral-carga")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Aviso "sin estos valores no hay TSS/PMC" — solo si de verdad falta
// ---------------------------------------------------------------------------

describe("aviso de datos TSS — por disciplina", () => {
  it("con physiology vacía nombra las tres disciplinas sin carga", () => {
    renderCard({ physiology: EMPTY_PHYSIOLOGY });

    const warning = screen.getByTestId("missing-physiology-warning");
    expect(warning.textContent).toBe(
      "Sin TSS en natación (CSS o FC umbral), ciclismo (FTP en vatios o FC umbral), carrera (ritmo o FC umbral).",
    );
  });

  it("sin ritmo ni CSS pero con FC umbral → ningún aviso: la FC es el respaldo", () => {
    renderCard({
      physiology: {
        ...FULL_PHYSIOLOGY,
        threshold_pace_s_per_km: null,
        css_swim_s_per_100m: null,
      },
    });
    expect(screen.queryByTestId("missing-physiology-warning")).toBeNull();
  });

  it("caso f9c8 (193 W, 3:40, CSS 70, sin FC umbral) → ningún aviso: su TSS se calcula", () => {
    renderCard({
      physiology: {
        ...EMPTY_PHYSIOLOGY,
        ftp_watts: 193,
        threshold_pace_s_per_km: 220,
        css_swim_s_per_100m: 70,
      },
    });
    expect(screen.queryByTestId("missing-physiology-warning")).toBeNull();
  });

  it("nada en bici → solo ciclismo", () => {
    renderCard({
      physiology: {
        ...EMPTY_PHYSIOLOGY,
        threshold_pace_s_per_km: 220,
        css_swim_s_per_100m: 70,
      },
    });
    expect(screen.getByTestId("missing-physiology-warning").textContent).toBe(
      "Sin TSS en ciclismo (FTP en vatios o FC umbral).",
    );
  });

  it("con physiology completa NO hay aviso — confirma que TSS/PMC están operativos", () => {
    renderCard({ physiology: FULL_PHYSIOLOGY });

    expect(screen.queryByTestId("missing-physiology-warning")).toBeNull();
    expect(screen.queryByTestId("physiology-read-error")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// De dónde sale cada valor, y con qué se calcula la carga
// ---------------------------------------------------------------------------

describe("procedencia de cada valor", () => {
  it("cada fila de disciplina dice «propio» o «nivel N8»", () => {
    renderCard();
    const fuenteDe = (code: string) =>
      screen.getByTestId(`umbral-fila-${code}`).querySelector(
        "[data-testid='umbral-fuente']",
      )?.textContent;
    expect(fuenteDe("natacion")).toBe("propio");
    expect(fuenteDe("ciclismo")).toBe("nivel N8");
    expect(fuenteDe("carrera")).toBe("nivel N8");
    // La FC no tiene nivel del que caer: sin etiqueta.
    expect(
      screen.getByTestId("umbral-fila-fc").querySelector("[data-testid='umbral-fuente']"),
    ).toBeNull();
  });

  it("caso f9c8: la carga de bici y carrera usa lo del atleta sin adoptar, y la fila lo dice", () => {
    renderCard({
      disciplines: DISCIPLINES_F9C8,
      physiology: {
        ...EMPTY_PHYSIOLOGY,
        ftp_watts: 193,
        threshold_pace_s_per_km: 220,
        css_swim_s_per_100m: 70,
      },
      bodyWeightKg: 72.5,
    });
    const cargaDe = (code: string) =>
      screen.getByTestId(`umbral-fila-${code}`).querySelector(
        "[data-testid='umbral-carga']",
      )?.textContent ?? null;
    expect(cargaDe("carrera")).toBe(
      "La carga usa 3:40 /km (propuesto por el atleta, sin adoptar)",
    );
    expect(cargaDe("ciclismo")).toBe(
      "La carga usa 193 W (propuesto por el atleta, sin adoptar)",
    );
    // Natación: la carga usa SU CSS → nada que decir.
    expect(cargaDe("natacion")).toBeNull();
  });

  it("el 5,20 W/kg del nivel NO se mete en la caja: el FTP en W va vacío (y el nivel solo sugiere)", () => {
    renderCard({
      disciplines: DISCIPLINES_F9C8,
      physiology: { ...EMPTY_PHYSIOLOGY, ftp_watts: 193 },
      bodyWeightKg: 72.5,
    });
    const vatios = screen.getByLabelText(/FTP en vatios/) as HTMLInputElement;
    expect(vatios.value).toBe("");
  });

  it("con W/kg propio y sus vatios, el par va junto y sin línea de carga", () => {
    renderCard({
      disciplines: DISCIPLINES.map((d) =>
        d.code === "ciclismo"
          ? {
              ...d,
              thresholdCyclingDecimal: 4,
              thresholdCyclingWatts: 290,
              source: "athlete" as const,
              carga: { de: "propio" as const, valor: 290 },
            }
          : d,
      ),
      physiology: { ...EMPTY_PHYSIOLOGY, ftp_watts: 290 },
      bodyWeightKg: 72.5,
    });
    expect((screen.getByLabelText(/FTP en vatios/) as HTMLInputElement).value).toBe(
      "290",
    );
    expect(screen.queryByTestId("umbral-carga")).toBeNull();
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
        vigenteDesde: diaLocal(),
      });
    });
    await waitFor(() => expect(refreshMock).toHaveBeenCalled());
  });

  it("ciclismo (guarda): con peso, guarda los vatios y su W/kg derivado", async () => {
    renderCard({ bodyWeightKg: 60 });

    fireEvent.change(screen.getByLabelText(/FTP en vatios/), { target: { value: "300" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar ciclismo" }));

    await waitFor(() => {
      expect(upsertAthleteThreshold).toHaveBeenCalledWith({
        athleteId: ATHLETE,
        disciplineId: 2,
        thresholdPaceSeconds: null,
        thresholdCyclingDecimal: 5, // 300 W ÷ 60 kg
        cyclingWatts: 300,
        vigenteDesde: diaLocal(),
      });
    });
  });

  it("ciclismo (guarda): SIN peso guarda igual, solo los vatios (nada bloquea)", async () => {
    renderCard({ bodyWeightKg: null });

    fireEvent.change(screen.getByLabelText(/FTP en vatios/), { target: { value: "283" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar ciclismo" }));

    await waitFor(() => {
      expect(upsertAthleteThreshold).toHaveBeenCalledWith({
        athleteId: ATHLETE,
        disciplineId: 2,
        thresholdPaceSeconds: null,
        thresholdCyclingDecimal: null,
        cyclingWatts: 283,
        vigenteDesde: diaLocal(),
      });
    });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("ciclismo (guarda): vacío o no numérico no llama a la action", async () => {
    renderCard({ bodyWeightKg: 60 });

    fireEvent.change(screen.getByLabelText(/FTP en vatios/), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar ciclismo" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(upsertAthleteThreshold).not.toHaveBeenCalled();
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
        vigenteDesde: diaLocal(),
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
    currentLabel: "3,00 W/kg",
    levelLabel: null,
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
    expect(screen.getByText(/ahora 3,00 W\/kg/)).toBeTruthy();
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
        vigenteDesde: diaLocal(),
      });
    });
  });

  it("sin propuestas no pinta ninguna", () => {
    renderCard();
    expect(screen.queryByTestId("threshold-proposal")).toBeNull();
  });

  it("caso f9c8: sin umbral propio no dice «ahora»: dice que el 3:20 es del nivel N8", () => {
    renderCard({
      notices: [
        {
          disciplineId: 3,
          code: "carrera",
          proposedAt: STALE_ISO,
          proposedLabel: "3:40 /km",
          currentLabel: null,
          levelLabel: "nivel N8: 3:20 /km",
          direction: "new",
          proposedPaceSeconds: 220,
          proposedCyclingDecimal: null,
        },
      ],
    });
    const propuesta = screen.getByTestId("threshold-proposal");
    expect(propuesta.textContent).toContain(
      "(sin umbral propio · nivel N8: 3:20 /km)",
    );
    expect(propuesta.textContent).not.toContain("ahora");
  });
});

// ---------------------------------------------------------------------------
// Umbrales con fecha: «desde» y el valor anterior
// ---------------------------------------------------------------------------

describe("umbrales con fecha", () => {
  it("«desde» solo aparece mientras se edita la fila, y empieza en hoy", () => {
    renderCard();
    expect(screen.queryByLabelText("Vigente desde")).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("4:00"), { target: { value: "3:35" } });
    const desde = screen.getByLabelText("Vigente desde");
    expect(desde).toHaveProperty("value", diaLocal());
    expect(desde).toHaveProperty("max", diaLocal());
  });

  it("el test fue hace días: el día elegido viaja con el umbral", async () => {
    renderCard();
    fireEvent.change(screen.getByPlaceholderText("4:00"), { target: { value: "3:35" } });
    fireEvent.change(screen.getByLabelText("Vigente desde"), { target: { value: "2026-10-13" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar carrera" }));
    await waitFor(() =>
      expect(upsertAthleteThreshold).toHaveBeenCalledWith({
        athleteId: ATHLETE,
        disciplineId: 3,
        thresholdPaceSeconds: 215,
        thresholdCyclingDecimal: null,
        vigenteDesde: "2026-10-13",
      }),
    );
  });

  it("la FC también lleva su «desde»", async () => {
    renderCard();
    fireEvent.change(screen.getByPlaceholderText("168"), { target: { value: "170" } });
    fireEvent.change(screen.getByLabelText("Vigente desde"), { target: { value: "2026-10-10" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar FC" }));
    await waitFor(() =>
      expect(upsertAthleteHeartRates).toHaveBeenCalledWith({
        athleteId: ATHLETE,
        thresholdHr: 170,
        maxHr: null,
        vigenteDesde: "2026-10-10",
      }),
    );
  });

  it("el valor anterior, en una línea en su fila; sin cambios, nada", () => {
    const { unmount } = render(
      <AthleteThresholdsCard
        athleteId={ATHLETE}
        disciplines={DISCIPLINES}
        physiology={EMPTY_PHYSIOLOGY}
        bodyWeightKg={null}
        previos={{ carrera: "3:40 hasta 12 oct", fc: "165 hasta 2 oct" }}
      />,
    );
    expect(screen.getByTestId("umbral-fila-carrera").textContent).toContain("3:40 hasta 12 oct");
    expect(screen.getByTestId("umbral-fila-fc").textContent).toContain("165 hasta 2 oct");
    expect(screen.getAllByTestId("umbral-previo")).toHaveLength(2);
    unmount();
    renderCard();
    expect(screen.queryByTestId("umbral-previo")).toBeNull();
  });
});
