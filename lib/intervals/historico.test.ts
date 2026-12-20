import { describe, expect, it } from "vitest";

import { estadoInicial, leerEstado, siguienteVentana, SUELO, trasLaVentana } from "./historico";

const HOY = new Date("2026-12-20T10:00:00Z");

describe("histórico de intervals.icu — ventanas hacia atrás", () => {
  it("empieza en la actividad más antigua y va hacia atrás sin solaparse", () => {
    let e = estadoInicial("2026-07-27T08:12:00", HOY);
    expect(e.frontera).toBe("2026-07-27");
    const v1 = siguienteVentana(e, { dias: 30 })!;
    expect(v1).toEqual({ oldest: "2026-06-27", newest: "2026-07-26" });
    e = trasLaVentana(e, v1, 5);
    const v2 = siguienteVentana(e, { dias: 30 })!;
    expect(v2.newest).toBe("2026-06-26");
    expect(e.cuentas).toMatchObject({ ventanas: 1, recibidas: 5 });
  });

  it("sin actividades, empieza mañana (incluye hoy)", () => {
    const e = estadoInicial(null, HOY);
    expect(siguienteVentana(e, { dias: 7 })).toEqual({ oldest: "2026-12-14", newest: "2026-12-20" });
  });

  it("se para tras N ventanas vacías seguidas; una con algo reinicia la cuenta", () => {
    let e = estadoInicial("2026-07-27", HOY);
    for (let i = 0; i < 2; i++) e = trasLaVentana(e, siguienteVentana(e)!, 0, { vaciasParaParar: 3 });
    e = trasLaVentana(e, siguienteVentana(e)!, 1, { vaciasParaParar: 3 });
    expect(e.vaciasSeguidas).toBe(0);
    for (let i = 0; i < 3; i++) e = trasLaVentana(e, siguienteVentana(e)!, 0, { vaciasParaParar: 3 });
    expect(e.acabado).toBe(true);
    expect(siguienteVentana(e)).toBeNull();
  });

  it("no pasa de `hasta` ni del suelo", () => {
    let e = estadoInicial("2025-01-10", HOY);
    const v = siguienteVentana(e, { dias: 30, hasta: "2025-01-01" })!;
    expect(v).toEqual({ oldest: "2025-01-01", newest: "2025-01-09" });
    e = trasLaVentana(e, v, 2);
    expect(siguienteVentana(e, { hasta: "2025-01-01" })).toBeNull();
    const viejo = estadoInicial(`${SUELO}T00:00:00`, HOY);
    expect(siguienteVentana(viejo)).toBeNull();
  });

  it("el estado guardado se relee (y lo roto se ignora)", () => {
    const e = trasLaVentana(estadoInicial("2026-07-27", HOY), { oldest: "2026-06-27" }, 3);
    const texto = JSON.stringify({ version: 1, enSeco: false, atletas: { a: { ...e, creadas: ["i1"] } } });
    const leido = leerEstado(texto)!;
    expect(leido.atletas.a.frontera).toBe("2026-06-27");
    expect(leido.atletas.a.creadas).toEqual(["i1"]);
    expect(leerEstado("no es json")).toBeNull();
    expect(leerEstado(JSON.stringify({ version: 2, atletas: {} }))).toBeNull();
    expect(leerEstado(JSON.stringify({ version: 1, atletas: { a: { frontera: "ayer", creadas: [] } } }))).toBeNull();
  });
});
