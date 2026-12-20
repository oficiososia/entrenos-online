import { describe, expect, it } from "vitest";

import { horizonteActivoDelPlan, horizonteDelPlan, type SupabaseLike } from "./horizonte-del-plan";

/** Un `from("periodizations").select(cols).eq().maybeSingle()` que contesta según las columnas pedidas. */
function supa(fila: Record<string, unknown> | null, opciones: { sinSemanas?: boolean; falla?: boolean } = {}) {
  const pedidas: string[] = [];
  const cliente: SupabaseLike = {
    from: () => ({
      select: (cols: string) => {
        pedidas.push(cols);
        return {
          eq: () => ({
            maybeSingle: async () => {
              if (opciones.falla) return { data: null, error: { code: "57014", message: "timeout" } };
              if (opciones.sinSemanas && cols.includes("horizonte_semanas")) {
                return { data: null, error: { code: "42703", message: "column periodizations.horizonte_semanas does not exist" } };
              }
              return { data: fila, error: null };
            },
          }),
        };
      },
    }),
  };
  return { cliente, pedidas };
}

const APAGADA = {};

describe("horizonteActivoDelPlan", () => {
  it("la variable de entorno enciende todos sin preguntar", async () => {
    const { cliente, pedidas } = supa(null);
    expect(await horizonteActivoDelPlan(cliente, "p", { MOTOR_HORIZONTE_MATERIALIZACION: "1" })).toBe(true);
    expect(pedidas).toEqual([]);
  });
  it("la marca de siempre", async () => {
    expect(await horizonteActivoDelPlan(supa({ horizonte_activo: true }).cliente, "p", APAGADA)).toBe(true);
    expect(await horizonteActivoDelPlan(supa({ horizonte_activo: false }).cliente, "p", APAGADA)).toBe(false);
  });
  it("«Semanas por delante» guardado también lo enciende", async () => {
    expect(await horizonteActivoDelPlan(supa({ horizonte_activo: false, horizonte_semanas: 3 }).cliente, "p", APAGADA)).toBe(true);
  });
  it("sin la columna nueva lee solo la marca, como antes", async () => {
    const { cliente, pedidas } = supa({ horizonte_activo: true }, { sinSemanas: true });
    expect(await horizonteActivoDelPlan(cliente, "p", APAGADA)).toBe(true);
    expect(pedidas).toEqual(["horizonte_activo, horizonte_semanas", "horizonte_activo"]);
  });
  it("ante cualquier otro fallo, apagado", async () => {
    expect(await horizonteActivoDelPlan(supa(null, { falla: true }).cliente, "p", APAGADA)).toBe(false);
  });
});

describe("horizonteDelPlan", () => {
  it("con el ajuste: encendido y con sus semanas (origen plan)", async () => {
    expect(await horizonteDelPlan(supa({ horizonte_activo: false, horizonte_semanas: 4 }).cliente, "p", APAGADA)).toEqual({
      activo: true,
      horizonte: { semanas: 4, origen: "plan" },
    });
  });
  it("sin ajuste: el de la doctrina (2)", async () => {
    expect(await horizonteDelPlan(supa({ horizonte_activo: true, horizonte_semanas: null }).cliente, "p", APAGADA)).toEqual({
      activo: true,
      horizonte: { semanas: 2, origen: "doctrina" },
    });
    expect((await horizonteDelPlan(supa(null, { falla: true }).cliente, "p", APAGADA)).activo).toBe(false);
  });
});
