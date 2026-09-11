// @vitest-environment jsdom

import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

// Mock del server action — el componente lo importa pero en tests sólo
// usamos `loadHistory` (override). El import del action arrastra
// `lib/auth.ts` (server-only), que Vitest no resuelve en jsdom.
vi.mock("@/lib/athletes/field-actions", () => ({
  fetchFieldHistory: vi.fn().mockResolvedValue([]),
}));

import { FieldHistoryModal, formatValue } from "./field-history-modal";
import type { FieldHistoryEntry } from "@/lib/athletes/field-actions";

const ATHLETE_ID = "11111111-1111-1111-1111-111111111111";

function makeItem(overrides: Partial<FieldHistoryEntry> = {}): FieldHistoryEntry {
  return {
    id: 1,
    old_value: null,
    new_value: "triathlon",
    updated_by_role: "coach",
    updated_by_name: "Miguel",
    updated_at: "2025-01-08T12:00:00Z",
    ...overrides,
  };
}

/* -------------------------------------------------------------------------- */
/* Render trigger                                                              */
/* -------------------------------------------------------------------------- */

describe("FieldHistoryModal — trigger", () => {
  it("renderiza el trigger por defecto con icono y texto 'Historial'", () => {
    const loadHistory = vi.fn().mockResolvedValue([]);
    render(
      <FieldHistoryModal
        athleteId={ATHLETE_ID}
        field="modality"
        fieldLabelEs="Modalidad"
        loadHistory={loadHistory}
      />,
    );
    const trigger = screen.getByTestId("field-history-trigger");
    expect(trigger.textContent).toContain("Historial");
  });

  it("NO llama a loadHistory hasta que se abre el modal", () => {
    const loadHistory = vi.fn().mockResolvedValue([]);
    render(
      <FieldHistoryModal
        athleteId={ATHLETE_ID}
        field="modality"
        fieldLabelEs="Modalidad"
        loadHistory={loadHistory}
      />,
    );
    expect(loadHistory).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* formatValue — cobertura por campo                                           */
/* -------------------------------------------------------------------------- */

describe("formatValue", () => {
  it("modality: traduce códigos al label en español", () => {
    expect(formatValue("triathlon", "modality")).toBe("Triatleta");
    expect(formatValue("running_only", "modality")).toBe("Solo running");
    expect(formatValue("cycling_only", "modality")).toBe("Solo ciclismo");
    expect(formatValue("swimming_only", "modality")).toBe("Solo natación");
  });

  it("modality: código desconocido → devuelve el código tal cual", () => {
    expect(formatValue("aliens", "modality")).toBe("aliens");
  });

  it("includes_gym: true/false → 'Sí'/'No'", () => {
    expect(formatValue(true, "includes_gym")).toBe("Sí");
    expect(formatValue(false, "includes_gym")).toBe("No");
    // También acepta string serializado por jsonb.
    expect(formatValue("true", "includes_gym")).toBe("Sí");
    expect(formatValue("false", "includes_gym")).toBe("No");
  });

  it("available_days: array → lista de días en orden", () => {
    expect(formatValue([1, 3, 5], "available_days")).toBe("Lun, Mié, Vie");
    expect(formatValue([3, 1, 5], "available_days")).toBe("Lun, Mié, Vie");
    expect(formatValue([7], "available_days")).toBe("Dom");
  });

  it("available_days: array vacío → 'Sin definir'", () => {
    expect(formatValue([], "available_days")).toBe("Sin definir");
  });

  it("birthdate: ISO YYYY-MM-DD → DD/MM/YYYY", () => {
    expect(formatValue("1990-05-12", "birthdate")).toBe("12/05/1990");
    expect(formatValue("2003-12-31T00:00:00Z", "birthdate")).toBe("31/12/2003");
  });

  it("current_fitness_level: weak/strong → labels en español", () => {
    expect(formatValue("weak", "current_fitness_level")).toBe("Sin base");
    expect(formatValue("strong", "current_fitness_level")).toBe(
      "Con base sólida",
    );
  });

  it("recovery_cycle_weeks: número → 'N semanas'", () => {
    expect(formatValue(3, "recovery_cycle_weeks")).toBe("3 semanas");
    expect(formatValue(4, "recovery_cycle_weeks")).toBe("4 semanas");
    expect(formatValue(1, "recovery_cycle_weeks")).toBe("1 semana");
  });

  // La coma NO es cosmética: este historial se lee al lado de la ficha, que
  // escribe «8,5 h». El test fijaba aquí el punto inglés, que es justo el
  // defecto — ver `formatNumber` en `lib/format.ts`.
  it("weekly_hours_target / min / max: sufijo 'h' y COMA decimal", () => {
    expect(formatValue(8, "weekly_hours_target")).toBe("8 h");
    expect(formatValue(8.5, "min_weekly_hours")).toBe("8,5 h");
    expect(formatValue(9.5, "weekly_hours_target")).toBe("9,5 h");
    expect(formatValue(10, "max_weekly_hours")).toBe("10 h");
  });

  it("null/undefined/'' → 'Sin definir' para cualquier campo", () => {
    expect(formatValue(null, "modality")).toBe("Sin definir");
    expect(formatValue(undefined, "available_days")).toBe("Sin definir");
    expect(formatValue("", "birthdate")).toBe("Sin definir");
  });
});

/* -------------------------------------------------------------------------- */
/* Lifecycle: fetch + render contenido                                         */
/* -------------------------------------------------------------------------- */

describe("FieldHistoryModal — lifecycle", () => {
  it("muestra estado vacío cuando loadHistory devuelve []", async () => {
    const loadHistory = vi.fn().mockResolvedValue([]);
    // Renderizamos directamente con `open=true` simulado abriendo manualmente.
    // Lo hacemos clicando el trigger.
    render(
      <FieldHistoryModal
        athleteId={ATHLETE_ID}
        field="modality"
        fieldLabelEs="Modalidad"
        loadHistory={loadHistory}
      />,
    );
    const trigger = screen.getByTestId("field-history-trigger");
    trigger.click();

    await waitFor(() =>
      expect(loadHistory).toHaveBeenCalledWith({
        athleteId: ATHLETE_ID,
        field: "modality",
        limit: 20,
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("field-history-empty")).toBeTruthy();
    });
  });

  it("renderiza items con badge 'Coach' / 'Atleta' según rol", async () => {
    const items: FieldHistoryEntry[] = [
      makeItem({
        id: 1,
        updated_by_role: "coach",
        old_value: null,
        new_value: "triathlon",
        updated_by_name: "Miguel",
      }),
      makeItem({
        id: 2,
        updated_by_role: "athlete",
        old_value: "triathlon",
        new_value: "running_only",
        updated_by_name: "Laura",
      }),
    ];
    const loadHistory = vi.fn().mockResolvedValue(items);

    render(
      <FieldHistoryModal
        athleteId={ATHLETE_ID}
        field="modality"
        fieldLabelEs="Modalidad"
        loadHistory={loadHistory}
        now={new Date("2025-01-10T12:00:00Z")}
      />,
    );
    screen.getByTestId("field-history-trigger").click();

    await waitFor(() => {
      const list = screen.getByTestId("field-history-list");
      expect(list.querySelectorAll("[data-testid='field-history-item']")).toHaveLength(2);
    });

    const itemsRendered = screen.getAllByTestId("field-history-item");
    expect(itemsRendered[0].getAttribute("data-role")).toBe("coach");
    expect(itemsRendered[0].textContent).toContain("Coach");
    expect(itemsRendered[0].textContent).toContain("Miguel");
    expect(itemsRendered[1].getAttribute("data-role")).toBe("athlete");
    expect(itemsRendered[1].textContent).toContain("Atleta");
    expect(itemsRendered[1].textContent).toContain("Laura");
  });

  it("formatea old/new con formatValue del field (modality)", async () => {
    const items: FieldHistoryEntry[] = [
      makeItem({
        id: 7,
        old_value: "triathlon",
        new_value: "running_only",
      }),
    ];
    const loadHistory = vi.fn().mockResolvedValue(items);

    render(
      <FieldHistoryModal
        athleteId={ATHLETE_ID}
        field="modality"
        fieldLabelEs="Modalidad"
        loadHistory={loadHistory}
      />,
    );
    screen.getByTestId("field-history-trigger").click();

    await waitFor(() => {
      const old = screen.getByTestId("field-history-old");
      const next = screen.getByTestId("field-history-new");
      expect(old.textContent).toBe("Triatleta");
      expect(next.textContent).toBe("Solo running");
    });
  });

  it("renderiza tiempo relativo en español junto al item", async () => {
    const now = new Date("2025-01-10T12:00:00Z");
    const items: FieldHistoryEntry[] = [
      makeItem({
        id: 9,
        updated_at: new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString(),
      }),
    ];
    const loadHistory = vi.fn().mockResolvedValue(items);

    render(
      <FieldHistoryModal
        athleteId={ATHLETE_ID}
        field="modality"
        fieldLabelEs="Modalidad"
        loadHistory={loadHistory}
        now={now}
      />,
    );
    screen.getByTestId("field-history-trigger").click();

    await waitFor(() => {
      const item = screen.getByTestId("field-history-item");
      expect(item.textContent?.toLowerCase()).toMatch(/3|hora/);
    });
  });

  it("ante error en loadHistory → empty state, no crash", async () => {
    const loadHistory = vi
      .fn()
      .mockRejectedValue(new Error("network down"));
    // Silenciamos console.error para no contaminar la salida.
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <FieldHistoryModal
        athleteId={ATHLETE_ID}
        field="modality"
        fieldLabelEs="Modalidad"
        loadHistory={loadHistory}
      />,
    );
    screen.getByTestId("field-history-trigger").click();

    await waitFor(() => {
      expect(screen.getByTestId("field-history-empty")).toBeTruthy();
    });

    spy.mockRestore();
  });

  it("renderiza el título del modal con fieldLabelEs", async () => {
    const loadHistory = vi.fn().mockResolvedValue([]);
    render(
      <FieldHistoryModal
        athleteId={ATHLETE_ID}
        field="available_days"
        fieldLabelEs="Días disponibles"
        loadHistory={loadHistory}
      />,
    );
    screen.getByTestId("field-history-trigger").click();

    await waitFor(() => {
      // El título vive en el portal del Dialog: lo buscamos por texto global.
      const title = screen.getByText(/Historial: Días disponibles/);
      expect(title).toBeTruthy();
    });
  });
});
