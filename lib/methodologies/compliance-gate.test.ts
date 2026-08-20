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
    });
    expect(result.emptyReason).toBe("no_methodology");
  });

  it("bloquea con no_microcycles cuando hay metodología pero cero microciclos", () => {
    const result = resolveComplianceGate({
      ...BASE,
      hasMicrocycles: false,
    });
    expect(result.showPanels).toBe(false);
    expect(result.emptyReason).toBe("no_microcycles");
  });

  // Retirada del wizard D4.3: el mensaje ya no puede mandar al coach a una
  // pantalla que no existe. Tiene que apuntar al camino vivo (Objetivos de los
  // bloques + Rellenar foto) o al alta manual.
  it("el mensaje de no_microcycles apunta al camino vivo, no al wizard retirado", () => {
    const result = resolveComplianceGate({
      ...BASE,
      hasMicrocycles: false,
    });
    expect(result.message).toMatch(/Objetivos de los bloques/);
    expect(result.message).toMatch(/Rellenar foto/);
    expect(result.message).not.toMatch(/wizard/i);
    expect(result.message).not.toMatch(/Plan IA/i);
  });

  it("ningún mensaje del gate menciona ya el wizard Plan IA — fases", () => {
    const reasons = [
      resolveComplianceGate({ hasMethodology: false, hasMicrocycles: false }),
      resolveComplianceGate({ hasMethodology: true, hasMicrocycles: false }),
    ];
    for (const r of reasons) {
      expect(r.message).not.toMatch(/Plan IA/i);
    }
  });
});
