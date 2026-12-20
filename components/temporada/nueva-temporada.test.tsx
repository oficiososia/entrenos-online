// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
const clonar = vi.fn();
const plantilla = vi.fn();
vi.mock("@/app/(app)/periodization/clone-periodization-actions", () => ({ clonePeriodizationToAthlete: (...a: unknown[]) => clonar(...a) }));
vi.mock("@/app/(app)/periodization/template-actions", () => ({ applyTemplateToAthlete: (...a: unknown[]) => plantilla(...a) }));
vi.mock("@/components/grupos/plan-del-grupo/aplicar-dialogo", () => ({ AplicarDialogo: () => null }));

import { NuevaTemporada, type NuevaTemporadaProps } from "./nueva-temporada";

const base: NuevaTemporadaProps = {
  dueno: { tipo: "atleta", id: "a1", nombre: "Ana" },
  carreras: [{ nombre: "Tri Sevilla", fecha: "2027-05-23", prioridad: "A" }],
  grupo: null,
  otros: [
    {
      athleteId: "a2",
      nombre: "Luis",
      planId: "p2",
      planNombre: "Temporada 2026",
      inicio: "2026-03-02",
      fin: "2026-05-24",
      bloques: [{ inicio: "2026-03-02", fin: "2026-05-24", phase_code: "base", objetivo: "Base" }],
    },
  ],
  plantillas: null,
  vaciaHref: "/athletes/a1/temporada?nuevo=1",
  hoy: "2026-12-20",
};

describe("NuevaTemporada", () => {
  beforeEach(() => {
    clonar.mockReset();
    push.mockReset();
  });

  it("carrera → otro atleta → vista previa con la fecha calculada → Crear clona y abre su Temporada", async () => {
    clonar.mockResolvedValue({ ok: true, data: { id: "nuevo", partesNoCopiadas: [] } });
    render(<NuevaTemporada {...base} />);
    expect(screen.queryByText("2 · ¿Empezar desde?")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Tri Sevilla/ }));
    expect(screen.getByRole("button", { name: /Plantilla/ }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: /Su grupo/ }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Otro atleta/ }));
    fireEvent.click(screen.getByRole("radio", { name: /Luis/ }));
    // 12 semanas que acaban la semana del 17-may → empieza el 1-mar.
    expect(screen.getByText(/Empieza el/).textContent).toMatch(/1 mar/i);
    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    await waitFor(() => expect(clonar).toHaveBeenCalledWith("p2", "a1", "2027-03-01"));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/temporada/atleta/a1?plan=nuevo"));
  });

  it("vacía abre el borrador de siempre", () => {
    render(<NuevaTemporada {...base} carreras={[]} />);
    fireEvent.click(screen.getByRole("button", { name: /Vacía/ }));
    expect(screen.getByRole("link", { name: "Abrir el borrador" }).getAttribute("href")).toBe("/athletes/a1/temporada?nuevo=1");
  });
});
