// @vitest-environment jsdom

/**
 * Regresión: /periodization ENTERA caía en el error boundary al cargar.
 *
 *   Error: parseDate: fecha ISO inválida: "" (se espera "YYYY-MM-DD")
 *       at parseDate → at formatLongDate → at NewPeriodizationDialog
 *
 * La portada monta este diálogo CERRADO (vía NewPeriodizationLauncher). El
 * resumen de la pestaña «Revisión» pedía el rótulo de `startDate`/`endDate`,
 * que arrancan a `""` — el valor inicial de un `<input type="date">` sin tocar.
 *
 * Por qué no bastaba con que la pestaña estuviera inactiva ni el diálogo
 * cerrado: `Tabs.Panel` de Base UI 1.5 NO monta el panel oculto (`keepMounted`
 * es `false` por defecto), pero los hijos JSX se evalúan al construir el árbol
 * en el cuerpo de `NewPeriodizationDialog`, ANTES de que ni el diálogo ni el
 * panel decidan si se montan. Por eso el fallo no depende de abrir nada — y
 * por eso este test no necesita (ni debe) doblar `Dialog` o `Tabs`: el throw
 * ocurre en el render del padre pase lo que pase por debajo.
 *
 * La suite anterior no lo cazaba porque new-periodization-launcher.test.tsx
 * MOCKEA este diálogo: nadie renderizaba el componente real.
 */

import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

// Server actions: se importan por su valor, así que hay que doblarlas para no
// arrastrar supabase/server-only al render.
vi.mock("@/app/(app)/periodization/actions", () => ({
  createPeriodization: vi.fn(),
}));
vi.mock("@/app/(app)/periodization/conversational-actions", () => ({
  getAthleteProfileLite: vi.fn(async () => ({ ok: false as const, error: "n/a" })),
}));
vi.mock("@/lib/periodization/goal-events-actions", () => ({
  upsertPeriodizationGoalEvent: vi.fn(),
}));

import {
  NewPeriodizationDialog,
  draftDateLabel,
} from "./new-periodization-dialog";
import type { PeriodizationDraftHandoff } from "./draft-handoff";

const athletes = [
  { id: "3f2a1c9e-1111-4b2a-8c1d-9e0f1a2b3c4d", first_name: "Ana", last_name: "López" },
];

/** Borrador con TODO en blanco: lo que `parseDraftHandoff` produce de un objeto vacío. */
function borradorVacio(): PeriodizationDraftHandoff {
  return {
    athlete_id: "",
    periodization_name: "",
    start_date: "",
    end_date: "",
    event_name: "",
    event_date: "",
    priority: "",
    sport: "",
    distance: "",
    notes: "",
    preferences_text: "",
    methodology_id: "",
    mesos: [],
  };
}

describe("NewPeriodizationDialog — montar con fechas sin elegir no tumba la página", () => {
  it("sin initialValues (el caso de la portada) renderiza sin lanzar", () => {
    expect(() =>
      render(<NewPeriodizationDialog athletes={athletes} />),
    ).not.toThrow();
    // Y deja su disparador utilizable, que es lo único que /periodization pinta.
    expect(
      screen.getByRole("button", { name: "Nueva periodización" }),
    ).toBeTruthy();
  });

  it("con initialValues VACÍO (borrador saneado sin fechas) renderiza sin lanzar", () => {
    expect(() =>
      render(
        <NewPeriodizationDialog
          athletes={athletes}
          initialValues={borradorVacio()}
        />,
      ),
    ).not.toThrow();
  });

  it("con initialValues vacío y autoOpen (llegada desde ?form=1) renderiza sin lanzar", () => {
    // Ruta real del escape «Prefiero el formulario» cuando no había nada que
    // traspasar: el launcher abre el diálogo igualmente.
    expect(() =>
      render(
        <NewPeriodizationDialog
          athletes={athletes}
          autoOpen
          initialValues={borradorVacio()}
        />,
      ),
    ).not.toThrow();
  });

  it("con MESOCICLOS de fechas vacías (parseMesos normaliza a '') renderiza sin lanzar", () => {
    // Segundo camino al mismo crash, independiente de start/end del plan:
    // `parseMesos` (draft-handoff.ts) rellena con "" lo que falte en el
    // borrador que deja el copiloto en sessionStorage.
    const draft: PeriodizationDraftHandoff = {
      ...borradorVacio(),
      start_date: "2026-09-01",
      end_date: "2027-05-30",
      mesos: [{ phase_code: "base", start_date: "", end_date: "", notes: "" }],
    };
    expect(() =>
      render(
        <NewPeriodizationDialog athletes={athletes} initialValues={draft} />,
      ),
    ).not.toThrow();
  });
});

describe("draftDateLabel — el parser sigue siendo estricto", () => {
  it("una fecha real se rotula normalmente", () => {
    expect(draftDateLabel("2026-09-01")).toBe("1 sep 2026");
  });

  it("la cadena vacía es AUSENCIA de fecha, no una fecha corrupta: marcador", () => {
    expect(draftDateLabel("")).toBe("—");
  });

  it("una fecha no vacía pero malformada SIGUE lanzando (no se tapa el bug real)", () => {
    // El contrato estricto de `parseDate` (cirugía 2026-08-21) se conserva:
    // basura persistida debe romper, no colarse como "NaN-NaN-NaN".
    expect(() => draftDateLabel("no-es-fecha")).toThrowError(
      /fecha ISO inválida/,
    );
    expect(() => draftDateLabel("2026/09/01")).toThrowError(
      /fecha ISO inválida/,
    );
  });
});
