import { describe, expect, it } from "vitest";

import { NO_ES_TUYO, exigirDocumentoPropio } from "./dueno";

describe("exigirDocumentoPropio", () => {
  it("0 filas (la RLS no te dejó: es de otro) → error legible", () => {
    expect(() => exigirDocumentoPropio([])).toThrow(NO_ES_TUYO);
  });

  it("sin datos → el mismo error", () => {
    expect(() => exigirDocumentoPropio(null)).toThrow(NO_ES_TUYO);
    expect(() => exigirDocumentoPropio(undefined)).toThrow(NO_ES_TUYO);
  });

  it("1 fila → era tuyo (o global), sigue", () => {
    expect(() => exigirDocumentoPropio([{ id: "x" }])).not.toThrow();
  });
});
