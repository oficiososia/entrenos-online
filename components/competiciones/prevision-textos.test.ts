import { describe, expect, it } from "vitest";

import { deltaDelTiempo, fmtDias, rotuloDelConsejo, valorDelConsejo, valorDelTiempo } from "./prevision-textos";

describe("la tabla del tiempo", () => {
  it("el aire como rango, el resto redondeado, la lluvia con un decimal; sin valor, «—»", () => {
    const aire = { clave: "aire" as const, antes: 17, ahora: 21.4, antes_min: 8, ahora_min: 12.6, cambia: true };
    expect(valorDelTiempo(aire, "antes")).toBe("8–17");
    expect(valorDelTiempo(aire, "ahora")).toBe("13–21");
    expect(deltaDelTiempo(aire)).toBe("+5");
    expect(deltaDelTiempo({ ...aire, ahora: 16, ahora_min: 9 })).toBe("−1");
    const lluvia = { clave: "lluvia" as const, antes: null, ahora: 1.6, cambia: false };
    expect(valorDelTiempo(lluvia, "antes")).toBe("—");
    expect(valorDelTiempo(lluvia, "ahora")).toBe("1,6");
    expect(deltaDelTiempo(lluvia)).toBe("");
    expect(deltaDelTiempo({ clave: "viento", antes: 25, ahora: 12, cambia: true })).toBe("−13");
    expect(deltaDelTiempo({ clave: "viento", antes: 12.2, ahora: 11.8, cambia: false })).toBe("");
  });
});

describe("los consejos", () => {
  it("hidratos, tiempo previsto, bandas y avisos", () => {
    expect(valorDelConsejo({ clave: "hidratos_g_h", antes: { min: 60, max: 90 }, ahora: { min: 60, max: 60 } }, "antes")).toBe("60–90 g/h");
    expect(valorDelConsejo({ clave: "hidratos_g_h", antes: { min: 60, max: 90 }, ahora: { min: 60, max: 60 } }, "ahora")).toBe("60 g/h");
    expect(valorDelConsejo({ clave: "ritmo_s", ahora: { rapido: 12300, lento: 12900 } }, "ahora")).toBe("3:25–3:35");
    expect(valorDelConsejo({ clave: "hidratacion", antes: "moderada", ahora: "alta" }, "ahora")).toBe("alta");
    expect(valorDelConsejo({ clave: "sodio", antes: null }, "antes")).toBe("—");
    expect(valorDelConsejo({ clave: "aviso_nuevo", aviso: "calor_previsto" }, "ahora")).toBe("sí");
    expect(rotuloDelConsejo({ clave: "aviso_nuevo", aviso: "calor_previsto" })).toBe("Aviso: calor previsto");
    expect(rotuloDelConsejo({ clave: "hidratacion" })).toBe("Bebida");
  });
  it("los días", () => {
    expect([fmtDias(2), fmtDias(1), fmtDias(0)]).toEqual(["D-2", "D-1", "Hoy"]);
  });
});
