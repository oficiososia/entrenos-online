// @vitest-environment node
/**
 * BATERÍA DE SEGURIDAD 3-dic-2026 · IA (solo mocks, sin red). SIN COMMIT.
 * Informe: docs/qa/BATERIA-SEGURIDAD-2026-12.md (IA-xx).
 * Cada `it` afirma lo SEGURO: un test que falla = un hallazgo.
 *   npx vitest run --config tests/seguridad/vitest.config.ts tests/seguridad/ia-validadores.test.ts
 *
 * IA-01 a IA-05, ARREGLADOS: sus reproducciones viven ya junto al código que guardan
 * (`lib/preparacion-carrera/frases-prohibidas.test.ts` y `motor/numeros.test.ts`).
 */
import { describe, expect, it } from "vitest";

import { validarBiblioteca } from "@/lib/preparacion-carrera/bibliotecas/validar";

describe("IA-06 · bibliotecas: el texto del entrenador no lleva marcas evadidas", () => {
  const conTexto = (texto: string) => ({
    alimentos: [{ clave: "pan", nombre: texto, racion: "una rebanada", hidratos_g: 15 }],
    plantillas: [],
  });
  it("marca con guion blando", () => {
    const r = validarBiblioteca(conTexto("Pan con Nu­tella"), { catalogo: [{ marca: "Nutella", nombre: "Crema" }] });
    expect(r.ok).toBe(false);
  });
});
