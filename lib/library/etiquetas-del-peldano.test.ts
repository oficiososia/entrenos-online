import { describe, expect, it } from "vitest";

import { ETIQUETA_DEL_SITIO, TEXTO_DE_ETIQUETA, etiquetasDelPeldano } from "@/lib/library/etiquetas-del-peldano";

describe("un solo sistema de etiquetas", () => {
  it("las palabras del mockup", () => {
    expect(Object.values(TEXTO_DE_ETIQUETA)).toEqual(["Tuyo", "De la máquina", "En uso", "Bloqueado", "Nuevo", "No cabe", "Este"]);
  });
  it("un peldaño: suyo o de la máquina, y además en uso o bloqueado", () => {
    expect(etiquetasDelPeldano({ maquina: false, enUso: false, bloqueado: false })).toEqual(["tuyo"]);
    expect(etiquetasDelPeldano({ maquina: true, enUso: true, bloqueado: true })).toEqual(["maquina", "en_uso", "bloqueado"]);
  });
  it("la bajada a otros niveles usa las mismas", () => {
    expect(TEXTO_DE_ETIQUETA[ETIQUETA_DEL_SITIO.escribir]).toBe("Nuevo");
    expect(TEXTO_DE_ETIQUETA[ETIQUETA_DEL_SITIO.ocupado_maquina]).toBe("De la máquina");
    expect(TEXTO_DE_ETIQUETA[ETIQUETA_DEL_SITIO.sin_derivada]).toBe("No cabe");
  });
});
