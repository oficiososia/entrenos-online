// @vitest-environment jsdom

/**
 * Tests de la MATRIZ de zonas del atleta: filas Z1-Z8 × columnas de disciplina,
 * el origen («Propio» / «Nivel») una vez en la cabecera, el override a mano
 * por celda y la columna sin umbral.
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, push: vi.fn() }),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock("@/app/(app)/athletes/actions", () => ({
  upsertZoneOverride: vi.fn(),
  resetZoneOverride: vi.fn(),
}));

import {
  resetZoneOverride,
  upsertZoneOverride,
} from "@/app/(app)/athletes/actions";
import type { ZoneRange } from "@/lib/zones";
import type { AthleteDisciplineZones } from "@/lib/athletes/zones-cascade";
import { AthleteZonesTable } from "./athlete-zones-table";

const ATHLETE = "11111111-1111-4111-8111-111111111111";

const DISCIPLINES = [
  { id: 1, code: "natacion" as const, name: "Natación" },
  { id: 2, code: "ciclismo" as const, name: "Ciclismo" },
  { id: 3, code: "carrera" as const, name: "Carrera" },
];

function zonas(
  base: { low: number; high: number },
  paso: number,
  source: ZoneRange["source"],
  override?: Record<string, ZoneRange["source"]>,
): ZoneRange[] {
  return ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"].map((zoneCode, i) => ({
    zoneCode,
    label: `Zona ${i + 1}`,
    low: base.low + paso * i,
    high: base.high + paso * i,
    source: override?.[zoneCode] ?? source,
  }));
}

function disciplina(
  disciplineId: number,
  kind: AthleteDisciplineZones["disciplineKind"],
  zones: ZoneRange[],
): AthleteDisciplineZones {
  return {
    disciplineId,
    disciplineKind: kind,
    thresholdPaceSeconds: null,
    thresholdCyclingDecimal: null,
    thresholdSource: zones.length > 0 ? "athlete" : "none",
    thresholdUpdatedAt: null,
    zones,
    thresholdCyclingWatts: null,
    wkgZones: [],
    wattsPerKg: null,
    bodyWeightKg: null,
  };
}

// Natación: low = más lento (mayor seg), high = más rápido.
const NATACION = disciplina(
  1,
  "natacion",
  zonas({ low: 117, high: 93 }, -6, "athlete_threshold"),
);
const CICLISMO = disciplina(
  2,
  "ciclismo",
  zonas({ low: 3.12, high: 3.9 }, 0.4, "level", { Z4: "override" }),
);
const CARRERA_SIN_UMBRAL = disciplina(3, "carrera", []);

function renderMatriz() {
  return render(
    <AthleteZonesTable
      athleteId={ATHLETE}
      disciplines={DISCIPLINES}
      zonesByDiscipline={[NATACION, CICLISMO, CARRERA_SIN_UMBRAL]}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(upsertZoneOverride).mockResolvedValue({ ok: true });
  vi.mocked(resetZoneOverride).mockResolvedValue({ ok: true });
});

describe("AthleteZonesTable — matriz", () => {
  it("una fila por zona (Z1-Z8) y una columna por disciplina, en una sola tabla", () => {
    renderMatriz();

    expect(screen.getAllByRole("table")).toHaveLength(1);
    // Cabecera + 8 zonas.
    expect(screen.getAllByRole("row")).toHaveLength(9);
    expect(screen.getByText("Natación")).toBeTruthy();
    expect(screen.getByText("Ciclismo")).toBeTruthy();
    expect(screen.getByText("Carrera")).toBeTruthy();
  });

  it("el origen sale UNA vez por columna; en la celda solo el que difiere (Manual)", () => {
    renderMatriz();

    expect(screen.getAllByText("Propio")).toHaveLength(1); // cabecera de natación
    // Nivel: cabecera de ciclismo, +1 en el popover cerrado (no existe).
    expect(screen.getAllByText("Nivel")).toHaveLength(1);
    // Z4 de ciclismo es override → chip «Manual» en su celda.
    expect(screen.getAllByText("Manual")).toHaveLength(1);
  });

  it("la columna sin umbral ni nivel lo dice y deja sus celdas en «—»", () => {
    renderMatriz();

    expect(screen.getByText(/sin umbral ni nivel/)).toBeTruthy();
    expect(screen.getAllByText("—")).toHaveLength(8);
  });

  it("toda celda con zona es una diana editable por zona y disciplina", () => {
    renderMatriz();

    expect(
      screen.getAllByRole("button", { name: /^Editar Zona Z\d de (natacion|ciclismo)$/ }),
    ).toHaveLength(16);
  });
});

describe("bici en vatios", () => {
  const enVatios = (pesoKg: number | null): AthleteDisciplineZones => ({
    ...disciplina(
      2,
      "ciclismo",
      ["Z1", "Z2"].map((zoneCode, i) => ({
        zoneCode,
        label: `Zona ${i + 1}`,
        low: 152 + 60 * i,
        high: 210 + 60 * i,
        unit: "W" as const,
        source: "athlete_threshold" as const,
      })),
    ),
    thresholdCyclingWatts: 283,
    bodyWeightKg: pesoKg,
    wkgZones:
      pesoKg == null
        ? []
        : ["Z1", "Z2"].map((zoneCode, i) => ({
            zoneCode,
            label: `Zona ${i + 1}`,
            low: (152 + 60 * i) / pesoKg,
            high: (210 + 60 * i) / pesoKg,
            source: "athlete_threshold" as const,
          })),
  });

  function renderBici(d: AthleteDisciplineZones) {
    return render(
      <AthleteZonesTable
        athleteId={ATHLETE}
        disciplines={[DISCIPLINES[1]]}
        zonesByDiscipline={[d]}
      />,
    );
  }

  it("sin peso: las zonas se pintan en W y no hay W/kg", () => {
    renderBici(enVatios(null));
    expect(screen.getByText("152–210 W")).toBeTruthy();
    expect(screen.queryByText("sin umbral ni nivel")).toBeNull();
    expect(screen.queryAllByTestId("zona-wkg-secundario")).toHaveLength(0);
  });

  it("con peso: las mismas zonas en W y el W/kg como dato secundario", () => {
    renderBici(enVatios(76));
    expect(screen.getByText("152–210 W")).toBeTruthy();
    expect(screen.getAllByTestId("zona-wkg-secundario")[0].textContent).toContain("W/kg");
  });

  it("retocar una zona en W guarda su W/kg (vatios ÷ peso)", async () => {
    renderBici(enVatios(70));
    fireEvent.click(screen.getByRole("button", { name: "Editar Zona Z2 de ciclismo" }));
    fireEvent.change(await screen.findByLabelText("Mínimo"), { target: { value: "210" } });
    fireEvent.change(screen.getByLabelText("Máximo"), { target: { value: "280" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar zona" }));
    await waitFor(() =>
      expect(upsertZoneOverride).toHaveBeenCalledWith({
        athleteId: ATHLETE,
        disciplineId: 2,
        zoneCode: "Z2",
        lowValue: 3,
        highValue: 4,
      }),
    );
  });

  it("retocar una zona en W sin peso no llama a la action", async () => {
    renderBici(enVatios(null));
    fireEvent.click(screen.getByRole("button", { name: "Editar Zona Z2 de ciclismo" }));
    fireEvent.change(await screen.findByLabelText("Mínimo"), { target: { value: "210" } });
    fireEvent.change(screen.getByLabelText("Máximo"), { target: { value: "280" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar zona" }));
    await waitFor(() => expect(upsertZoneOverride).not.toHaveBeenCalled());
  });
});

describe("override de zona a mano", () => {
  it("ciclismo: abre el editor de la celda y guarda low/high por upsertZoneOverride", async () => {
    renderMatriz();

    fireEvent.click(
      screen.getByRole("button", { name: "Editar Zona Z2 de ciclismo" }),
    );
    fireEvent.change(await screen.findByLabelText("Mínimo"), {
      target: { value: "3,50" },
    });
    fireEvent.change(screen.getByLabelText("Máximo"), {
      target: { value: "4.00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar zona" }));

    await waitFor(() => {
      expect(upsertZoneOverride).toHaveBeenCalledWith({
        athleteId: ATHLETE,
        disciplineId: 2,
        zoneCode: "Z2",
        lowValue: 3.5,
        highValue: 4,
      });
    });
    await waitFor(() => expect(refreshMock).toHaveBeenCalled());
  });

  it("natación: el primer campo es el extremo rápido; ritmo incoherente no llama a la action", async () => {
    renderMatriz();

    fireEvent.click(
      screen.getByRole("button", { name: "Editar Zona Z1 de natacion" }),
    );
    // Rápido más lento que el lento → rechazado.
    fireEvent.change(await screen.findByLabelText("Más rápido"), {
      target: { value: "2:30" },
    });
    fireEvent.change(screen.getByLabelText("Más lento"), {
      target: { value: "1:40" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar zona" }));

    await waitFor(() => expect(upsertZoneOverride).not.toHaveBeenCalled());
  });

  it("una zona manual ofrece volver al cálculo automático; las demás no", async () => {
    renderMatriz();

    fireEvent.click(
      screen.getByRole("button", { name: "Editar Zona Z4 de ciclismo" }),
    );
    const reset = await screen.findByRole("button", {
      name: "Restablecer zona Z4",
    });
    fireEvent.click(reset);
    await waitFor(() => {
      expect(resetZoneOverride).toHaveBeenCalledWith({
        athleteId: ATHLETE,
        disciplineId: 2,
        zoneCode: "Z4",
      });
    });
  });

  it("una zona automática no muestra «restablecer»", async () => {
    renderMatriz();

    fireEvent.click(
      screen.getByRole("button", { name: "Editar Zona Z1 de ciclismo" }),
    );
    await screen.findByLabelText("Mínimo");
    expect(
      within(document.body).queryByRole("button", { name: /Restablecer zona/ }),
    ).toBeNull();
  });
});
