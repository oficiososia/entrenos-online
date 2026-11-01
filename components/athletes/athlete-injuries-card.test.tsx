// @vitest-environment jsdom

/**
 * Tests de la card «Lesiones» de la ficha del atleta (gestión de lesiones L1).
 *
 * Mocks: sonner y las server actions de la ficha.
 *
 * Lo que se fija:
 *  - El coach NUNCA ve un código crudo: los chips llevan etiqueta humana.
 *  - Las ETAPAS se pintan en orden, con la actual marcada, y sus restricciones
 *    (las de solo aviso, dichas).
 *  - «Pasa · Una semana más · Atrás» y «Dar el alta» llaman a su acción; si
 *    ya tocaba pasar, se pregunta «¿Pasa?».
 *  - Sin plan de gestión se dice.
 *  - Las carreras que caen dentro salen con sus cuatro decisiones.
 *  - El alta con un tejido trae su PLANTILLA de etapas.
 *  - Fail-soft: sin la migración aplicada, la card informa y no ofrece alta.
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/app/(app)/athletes/[id]/injuries-actions", () => ({
  createAthleteInjury: vi.fn(),
  updateAthleteInjury: vi.fn(),
  resolveAthleteInjury: vi.fn(),
  deleteAthleteInjury: vi.fn(),
  pasarDeEtapaAction: vi.fn(),
  decidirCarreraDeLaLesionAction: vi.fn(),
}));

import {
  createAthleteInjury,
  decidirCarreraDeLaLesionAction,
  deleteAthleteInjury,
  pasarDeEtapaAction,
  resolveAthleteInjury,
} from "@/app/(app)/athletes/[id]/injuries-actions";
import { AthleteInjuriesCard } from "./athlete-injuries-card";
import type { AthleteInjuryRow } from "@/lib/athletes/injuries";
import { etapaDesdeEstado, type InjuryStageRow } from "@/lib/athletes/lesiones/etapas";

const ATH = "athlete-1";
const HOY = "2026-10-22";

function etapa(orden: number, over: Partial<InjuryStageRow>): InjuryStageRow {
  return { ...etapaDesdeEstado({ id: `e${orden}`, injuryId: "inj-1", status: "activa", started_on: null, resolved_on: null }), orden, inicio_real: null, ...over };
}

function injury(over: Partial<AthleteInjuryRow> = {}): AthleteInjuryRow {
  return {
    id: "inj-1",
    athlete_id: ATH,
    body_zone: "rodilla",
    side: "der",
    status: "activa",
    severity: null,
    title: null,
    notes: null,
    started_on: "2026-10-01",
    resolved_on: null,
    source: "coach",
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-01T00:00:00Z",
    objetivo_gestion: "mantener_forma",
    alta_prevista: "2026-12-01",
    etapa_actual_id: "e1",
    etapas: [
      etapa(1, { etapa: "aguda", inicio_previsto: "2026-10-01", inicio_real: "2026-10-01", fin_previsto: "2026-11-02", restrictions: ["sin:carrera", "sin_cuestas"] }),
      etapa(2, { etapa: "vuelta", inicio_previsto: "2026-11-03", fin_previsto: "2026-11-30", restrictions: ["tope_zona:carrera:Z2"] }),
      etapa(3, { etapa: "alta", inicio_previsto: "2026-12-01" }),
    ],
    ...over,
  };
}

const CONTEXTO = {
  carreras: [
    { carreraId: "c1", nombre: "Media de Sevilla", fecha: "2026-11-15", prioridad: "A", participa: true },
    { carreraId: "c2", nombre: "Maratón de Valencia", fecha: "2027-03-01", prioridad: "A", participa: true },
  ],
  decisiones: [],
  familias: [{ id: "f1", nombre: "Vuelta a correr", disciplina: "carrera" }],
  error: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveAthleteInjury).mockResolvedValue({ ok: true });
  vi.mocked(deleteAthleteInjury).mockResolvedValue({ ok: true });
  vi.mocked(pasarDeEtapaAction).mockResolvedValue({ ok: true });
  vi.mocked(decidirCarreraDeLaLesionAction).mockResolvedValue({ ok: true });
  vi.mocked(createAthleteInjury).mockResolvedValue({ ok: true });
});

describe("AthleteInjuriesCard", () => {
  it("FAIL-SOFT: sin la migración aplicada informa y NO ofrece dar de alta", () => {
    render(<AthleteInjuriesCard athleteId={ATH} injuries={[]} available={false} />);
    expect(screen.getByText(/todavía no están disponibles/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /añadir lesión/i })).toBeNull();
  });

  it("estado vacío: invita a capturar en vez de quedarse mudo", () => {
    render(<AthleteInjuriesCard athleteId={ATH} injuries={[]} available hoy={HOY} />);
    expect(screen.getByText(/sin lesiones registradas/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /añadir lesión/i })).toBeTruthy();
  });

  it("pinta sus etapas en orden con la actual marcada, y lo que no puede hacer en ella con su etiqueta", () => {
    render(<AthleteInjuriesCard athleteId={ATH} injuries={[injury({ title: "Tendinopatía rotuliana" })]} available hoy={HOY} />);
    const etapas = within(screen.getByRole("list", { name: "Etapas" })).getAllByRole("listitem");
    expect(etapas.map((e) => e.textContent)).toEqual(["Aguda · 1 oct–2 nov", "Vuelta progresiva · 3 nov–30 nov", "Alta · 1 dic"]);
    expect(etapas[0]!.getAttribute("aria-current")).toBe("step");
    expect(screen.getByText("Sin carrera (sin impacto)")).toBeTruthy();
    expect(screen.getByText("Sin cuestas")).toBeTruthy();
    expect(screen.queryByText("sin:carrera")).toBeNull();
    expect(screen.getByText("Tendinopatía rotuliana")).toBeTruthy();
    expect(screen.getByText("Mantener la forma")).toBeTruthy();
  });

  it("las de solo aviso se dicen; sin plan de gestión, también", () => {
    const l = injury({ objetivo_gestion: null });
    l.etapas[0] = { ...l.etapas[0]!, solo_aviso: ["sin_cuestas"] };
    render(<AthleteInjuriesCard athleteId={ATH} injuries={[l]} available hoy={HOY} />);
    expect(screen.getByText("Sin cuestas · aviso")).toBeTruthy();
    expect(screen.getByText("Sin plan de gestión")).toBeTruthy();
  });

  it("«Pasa · Una semana más · Atrás» llaman a su acción; cuando ya tocaba, pregunta «¿Pasa?»", async () => {
    const { rerender } = render(<AthleteInjuriesCard athleteId={ATH} injuries={[injury()]} available hoy={HOY} />);
    expect(screen.queryByText("¿Pasa?")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Una semana más" }));
    await waitFor(() => expect(pasarDeEtapaAction).toHaveBeenCalledWith("inj-1", ATH, "una_semana_mas"));
    rerender(<AthleteInjuriesCard athleteId={ATH} injuries={[injury()]} available hoy="2026-11-02" />);
    expect(screen.getByText("¿Pasa?")).toBeTruthy();
  });

  it("«Dar el alta» llama a su acción con la fecha de hoy; las de alta no lo ofrecen", async () => {
    render(<AthleteInjuriesCard athleteId={ATH} injuries={[injury(), injury({ id: "h", status: "historica", resolved_on: "2026-02-01", etapas: [] })]} available hoy={HOY} />);
    const altas = screen.getAllByRole("button", { name: /dar el alta/i });
    expect(altas).toHaveLength(1);
    fireEvent.click(altas[0]!);
    await waitFor(() => expect(resolveAthleteInjury).toHaveBeenCalledWith("inj-1", ATH, HOY));
  });

  it("las carreras que caen dentro de la lesión salen con sus cuatro decisiones; las de después, no", async () => {
    render(<AthleteInjuriesCard athleteId={ATH} injuries={[injury()]} available hoy={HOY} contexto={CONTEXTO} />);
    expect(screen.getByText("Media de Sevilla")).toBeTruthy();
    expect(screen.queryByText("Maratón de Valencia")).toBeNull();
    const grupo = screen.getByRole("radiogroup", { name: "Qué pasa con Media de Sevilla" });
    expect(within(grupo).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Se mantiene", "Va, sin objetivo", "No va", "Pendiente"]);
    fireEvent.click(within(grupo).getByRole("radio", { name: "No va" }));
    await waitFor(() =>
      expect(decidirCarreraDeLaLesionAction).toHaveBeenCalledWith({ athleteId: ATH, injuryId: "inj-1", carreraId: "c1", decision: "no_va" }),
    );
  });

  it("borrar pide confirmación antes de llamar a la action", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<AthleteInjuriesCard athleteId={ATH} injuries={[injury()]} available hoy={HOY} />);
    fireEvent.click(screen.getByRole("button", { name: "Borrar" }));
    expect(deleteAthleteInjury).not.toHaveBeenCalled();
    confirmSpy.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Borrar" }));
    await waitFor(() => expect(deleteAthleteInjury).toHaveBeenCalledWith("inj-1", ATH));
    confirmSpy.mockRestore();
  });

  it("el alta con tejido trae su PLANTILLA (hueso de rodilla: cuatro etapas, sin carrera) y se guarda con ellas", async () => {
    render(<AthleteInjuriesCard athleteId={ATH} injuries={[]} available hoy={HOY} />);
    fireEvent.click(screen.getByRole("button", { name: /añadir lesión/i }));
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Tejido" })).getByRole("radio", { name: "Hueso" }));
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Cómo la llevamos" })).getByRole("radio", { name: "Mantener la forma" }));
    fireEvent.click(screen.getByRole("button", { name: "Registrar lesión" }));
    await waitFor(() => expect(createAthleteInjury).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(createAthleteInjury).mock.calls[0]![0];
    expect(payload).toMatchObject({ tejido: "hueso", objetivo_gestion: "mantener_forma", actual: 1 });
    expect(payload.etapas!.map((e) => [e.etapa, e.restrictions])).toEqual([
      ["aguda", ["sin:carrera"]],
      ["controlada", ["sin:carrera"]],
      ["vuelta", ["tope_zona:carrera:Z2"]],
      ["alta", []],
    ]);
    expect(payload.etapas![0]).toMatchObject({ inicio_previsto: HOY, inicio_real: HOY });
  });
});
