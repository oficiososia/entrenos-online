import { describe, it, expect } from "vitest";

import { resolveComplianceGate } from "./compliance-gate";

/**
 * Tests de la lógica PURA del gate de la pestaña "Cumplimiento"
 * (Review 2.0, FIX A). Ver el comentario de cabecera de ./compliance-gate.ts
 * para el porqué del rediseño (el gate viejo bloqueaba con un único mensaje
 * genérico aunque el plan ya tuviera metodología + mesociclos reales).
 */

const BASE = {
  hasMethodology: true,
  hasMicrocycles: true,
  hasPendingMacroProposal: false,
  hasPendingMesoProposal: false,
};

describe("resolveComplianceGate", () => {
  it("muestra los páneles cuando hay metodología y microciclos reales", () => {
    const result = resolveComplianceGate(BASE);
    expect(result.showPanels).toBe(true);
    expect(result.emptyReason).toBeNull();
    expect(result.message).toBeNull();
  });

  it("bloquea con no_methodology cuando falta la metodología, sin importar los mesociclos", () => {
    const result = resolveComplianceGate({
      ...BASE,
      hasMethodology: false,
      hasMicrocycles: true,
    });
    expect(result.showPanels).toBe(false);
    expect(result.emptyReason).toBe("no_methodology");
    expect(result.message).toMatch(/metodología asignada/i);
  });

  it("prioriza no_methodology sobre no_microcycles cuando faltan ambos", () => {
    const result = resolveComplianceGate({
      hasMethodology: false,
      hasMicrocycles: false,
      hasPendingMacroProposal: false,
      hasPendingMesoProposal: false,
    });
    expect(result.emptyReason).toBe("no_methodology");
  });

  it("bloquea con no_microcycles cuando hay metodología pero cero microciclos y no hay propuestas pendientes", () => {
    const result = resolveComplianceGate({
      ...BASE,
      hasMicrocycles: false,
    });
    expect(result.showPanels).toBe(false);
    expect(result.emptyReason).toBe("no_microcycles");
    expect(result.message).toMatch(/wizard Plan IA/);
  });

  it("señala la propuesta de macrociclo pendiente como la acción que desbloquea", () => {
    const result = resolveComplianceGate({
      ...BASE,
      hasMicrocycles: false,
      hasPendingMacroProposal: true,
    });
    expect(result.emptyReason).toBe("pending_macro_proposal");
    expect(result.message).toMatch(/macrociclo pendiente/i);
  });

  it("señala la propuesta de mesociclo pendiente cuando no hay una de macro pendiente", () => {
    const result = resolveComplianceGate({
      ...BASE,
      hasMicrocycles: false,
      hasPendingMesoProposal: true,
    });
    expect(result.emptyReason).toBe("pending_meso_proposal");
    expect(result.message).toMatch(/mesociclo pendiente/i);
  });

  it("prioriza la propuesta de macro sobre la de meso si ambas están pendientes", () => {
    const result = resolveComplianceGate({
      ...BASE,
      hasMicrocycles: false,
      hasPendingMacroProposal: true,
      hasPendingMesoProposal: true,
    });
    expect(result.emptyReason).toBe("pending_macro_proposal");
  });

  it("no bloquea por propuestas pendientes si ya hay microciclos reales", () => {
    // Puede haber una propuesta "meso" pendiente para la SIGUIENTE fase
    // mientras la fase actual ya tiene semanas generadas — no debe bloquear.
    const result = resolveComplianceGate({
      ...BASE,
      hasMicrocycles: true,
      hasPendingMesoProposal: true,
    });
    expect(result.showPanels).toBe(true);
    expect(result.emptyReason).toBeNull();
  });
});
