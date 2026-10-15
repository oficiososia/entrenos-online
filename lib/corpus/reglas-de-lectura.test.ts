import { describe, expect, it } from "vitest";

import { REGLAS_DE_LECTURA, textoDeLasReglas } from "@/lib/corpus/reglas-de-lectura";
import { MICROCYCLE_TYPE_FACTORS } from "@/lib/periodization/microcycle-type-factors";

describe("las reglas de lectura de una temporada", () => {
  it("cada regla tiene id único, texto y procedencia (ninguna es nuestra sin decirlo)", () => {
    const ids = REGLAS_DE_LECTURA.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of REGLAS_DE_LECTURA) {
      expect(r.texto.trim().length, r.id).toBeGreaterThan(20);
      expect(r.fuente, r.id).toMatch(/\.md|MICROCYCLE_TYPE_FACTORS/);
    }
  });

  it("están las seis validadas a ciegas del corpus §10", () => {
    const ids = new Set(REGLAS_DE_LECTURA.map((r) => r.id));
    for (const id of [
      "consolidacion-cierra",
      "esqueleto-no-etiquetas",
      "fuerza-declara-fase",
      "dos-calendarios",
      "competiciones-sin-fila",
      "solo-lo-planificado",
    ]) {
      expect(ids.has(id), id).toBe(true);
    }
  });

  it("el recorte de la descarga se LEE de su sitio en el código, no se copia", () => {
    const descarga = REGLAS_DE_LECTURA.find((r) => r.id === "descarga-conserva-calidad")!;
    expect(descarga.texto).toContain(`×${MICROCYCLE_TYPE_FACTORS.REC.toLocaleString("es-ES")}`);
  });

  it("al prompt van numeradas y sin sus fuentes", () => {
    const t = textoDeLasReglas();
    expect(t.startsWith("1. ")).toBe(true);
    expect(t.split("\n")).toHaveLength(REGLAS_DE_LECTURA.length);
    for (const r of REGLAS_DE_LECTURA) expect(t).not.toContain(r.fuente);
  });
});
