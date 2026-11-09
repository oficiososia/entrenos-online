import { describe, expect, it } from "vitest";

import {
  ALTERNATIVE_TOOLS,
  LIBRARY_ONLY_TOOLS,
  MODIFICATION_TOOLS,
  NATACION_TOOLS,
  PLANNING_ONLY_TOOLS,
  SHARED_TOOLS,
} from "@/lib/ai/agent-tools";
import { etiquetaDeHerramienta, herramientaTieneEtiqueta } from "@/lib/ai/tool-labels";

describe("rótulos de las herramientas del copiloto", () => {
  it("toda herramienta de algún agente tiene su rótulo en español (sin guiones bajos)", () => {
    const todas = [PLANNING_ONLY_TOOLS, LIBRARY_ONLY_TOOLS, NATACION_TOOLS, MODIFICATION_TOOLS, SHARED_TOOLS, ALTERNATIVE_TOOLS].flatMap((s) => [...s]);
    expect(todas.length).toBeGreaterThan(30);
    for (const t of todas) {
      expect(herramientaTieneEtiqueta(t), t).toBe(true);
      expect(etiquetaDeHerramienta(t)).not.toMatch(/_/);
    }
  });

  it("una herramienta sin rótulo cae a su nombre legible", () => {
    expect(etiquetaDeHerramienta("hacer_algo_nuevo")).toBe("Hacer algo nuevo");
  });
});
