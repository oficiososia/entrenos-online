import { describe, expect, it } from "vitest";

import { esResultadoDeTraida, lineaDelResumen, resultadoDelFalloDeIcu, resumenDeLaPasada } from "./resultado-de-la-traida";

describe("resultadoDelFalloDeIcu", () => {
  it("401 y 403 son un permiso rechazado; lo demás, un fallo de su API", () => {
    expect(resultadoDelFalloDeIcu("unauthorized")).toBe("permiso_rechazado");
    expect(resultadoDelFalloDeIcu("forbidden")).toBe("permiso_rechazado");
    for (const r of ["not-found", "rate-limited", "http-error", "network"] as const) expect(resultadoDelFalloDeIcu(r)).toBe("error_proveedor");
  });
});

describe("resumenDeLaPasada", () => {
  const sin = { ok: false, resultado: "sin_permiso" as const };
  it("nadie con permiso NO es un éxito (lo que pasó del 21 al 27-dic-2026)", () => {
    const r = resumenDeLaPasada([sin, sin, sin, sin]);
    expect(r).toEqual({ estado: "fallida", atletas: 4, nuevas: 0, porResultado: { sin_permiso: 4 } });
    expect(lineaDelResumen(r)).toBe("fallida · 4 atletas · 0 actividades nuevas · sin_permiso: 4");
  });
  it("con alguno bien, «con problemas»; con todos, o sin nadie a quien traer, «bien»", () => {
    const bien = { ok: true, resultado: "importadas" as const, nuevas: 3 };
    expect(resumenDeLaPasada([bien, sin])).toMatchObject({ estado: "con_problemas", nuevas: 3 });
    expect(resumenDeLaPasada([bien, { ok: true, resultado: "nada_nuevo", nuevas: 0 }]).estado).toBe("bien");
    expect(resumenDeLaPasada([]).estado).toBe("bien");
  });
});

it("esResultadoDeTraida", () => {
  expect(esResultadoDeTraida("nada_nuevo")).toBe(true);
  expect(esResultadoDeTraida("otra")).toBe(false);
  expect(esResultadoDeTraida(null)).toBe(false);
});
