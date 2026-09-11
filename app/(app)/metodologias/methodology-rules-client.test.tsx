/**
 * LA CONTINUIDAD NO ES UN PORCENTAJE — regresión de pantalla.
 *
 * `continuity_target_by_zone` guarda TEXTO (`fragmentado` · `mixto` ·
 * `continuo`) y se estaba pasando a `ZoneDistribution`, que espera
 * porcentajes: imprimía `mixto%` en la leyenda y calculaba las anchuras con
 * `Math.max("mixto", 0)` → `NaN`, así que la barra salía vacía y el
 * `aria-label` de su `role="img"` llegaba en blanco.
 *
 * Se comprueba RENDERIZANDO, no leyendo el código: es la única forma de que un
 * `NaN%` en un `style` o un `aria-label` mudo se vean. El backend de Supabase
 * está caído mientras se escribe esto (ENOTFOUND), así que la página real no
 * se puede abrir con datos; este test cubre justo lo que la pantalla enseñaría.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { MethodologyRulesClient } from "./methodology-rules-client";
import type { MethodologyWithRules } from "./methodology-rules-actions";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(cleanup);

/** Una fase con las SEIS zonas de continuidad que trae el sembrado real. */
function metodologia(
  continuity: Record<string, string> | null,
): MethodologyWithRules {
  return {
    id: "m1",
    code: "polarizado",
    name: "Polarizado",
    description_short: "",
    description_long: "",
    when_to_use: [],
    when_not_to_use: [],
    coach_tips: [],
    athlete_explanation: "",
    evidence_summary: "",
    ai_system_instructions: "",
    display_order: 1,
    knowledgeRefs: [],
    phases: [
      {
        phase_code: "base",
        phase_focus: "Aeróbico",
        ai_guidance: "",
        weekly_pattern: "",
        warnings: [],
        tss_weekly_min: null,
        tss_weekly_max: null,
        quality_sessions_per_week: null,
        deload_volume_reduction_pct: null,
        taper_strategy: "",
        continuity_target_by_zone: continuity,
        zones: [
          { zone_code: "Z2", target_pct: 80 },
          { zone_code: "Z4", target_pct: 15 },
          { zone_code: "Z5", target_pct: 5 },
        ],
        zone_template_phase: "base",
        zone_distance_band: "all",
        zone_shared_with: [],
      },
    ] as MethodologyWithRules["phases"],
  };
}

const SEIS_ZONAS = {
  Z3: "mixto",
  Z4: "fragmentado",
  Z5: "fragmentado",
  Z6: "fragmentado",
  Z7: "fragmentado",
  Z8: "continuo",
};

describe("/metodologias — la continuidad por zona", () => {
  it("pinta la PALABRA de cada zona, no un porcentaje", () => {
    render(<MethodologyRulesClient methodologies={[metodologia(SEIS_ZONAS)]} />);

    const seccion = screen.getByText("Continuidad objetivo por zona");
    expect(seccion).toBeTruthy();

    // Las tres palabras del vocabulario, tal cual.
    expect(screen.getAllByText("fragmentado").length).toBe(4);
    expect(screen.getAllByText("mixto").length).toBe(1);
    expect(screen.getAllByText("continuo").length).toBe(1);
  });

  it("NO escribe «mixto%» ni «fragmentado%» en ninguna parte", () => {
    const { container } = render(
      <MethodologyRulesClient methodologies={[metodologia(SEIS_ZONAS)]} />,
    );
    const texto = container.textContent ?? "";
    expect(texto).not.toMatch(/mixto\s*%/);
    expect(texto).not.toMatch(/fragmentado\s*%/);
    expect(texto).not.toMatch(/continuo\s*%/);
  });

  it("no deja ni un NaN en el markup (la barra se calculaba con Math.max(\"mixto\", 0))", () => {
    const { container } = render(
      <MethodologyRulesClient methodologies={[metodologia(SEIS_ZONAS)]} />,
    );
    expect(container.innerHTML).not.toContain("NaN");
  });

  it("el aria-label de la barra de intensidad lleva el dato, y sólo el de intensidad", () => {
    render(<MethodologyRulesClient methodologies={[metodologia(SEIS_ZONAS)]} />);
    const barra = screen.getByRole("img");
    const etiqueta = barra.getAttribute("aria-label") ?? "";
    // Antes llegaba vacío porque el summary se construía con las palabras.
    expect(etiqueta).toContain("Z2 80%");
    expect(etiqueta).toContain("Z4 15%");
    expect(etiqueta).not.toContain("mixto");
  });

  it("una zona con una palabra desconocida no rompe el render", () => {
    const { container } = render(
      <MethodologyRulesClient
        methodologies={[metodologia({ Z3: "vete-a-saber" })]}
      />,
    );
    expect(container.innerHTML).not.toContain("NaN");
    expect(screen.getByText("vete-a-saber")).toBeTruthy();
  });

  it("sin continuidad en BD no se pinta la sección (no una vacía)", () => {
    render(<MethodologyRulesClient methodologies={[metodologia(null)]} />);
    expect(screen.queryByText("Continuidad objetivo por zona")).toBeNull();
  });
});
