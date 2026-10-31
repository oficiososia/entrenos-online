// ESPEJO de entrenos-atleta/lib/meteo/wbgt.test.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
import { describe, expect, it } from "vitest";

import { FACTOR_VIENTO_10M_A_2M, calcularWbgt } from "./wbgt";
import type { CondicionMeteo } from "./tipos";

/**
 * Los `wbgtC` esperados en "compila y ejecuta el original" NO son un cálculo
 * a ojo: son la salida LITERAL de compilar el C de Liljegren (Version 1.1,
 * el mismo que embebe `pywbgt` en `src/pywbgt/src/liljegren_c.c`) con
 * `gcc -O2` y ejecutarlo con exactamente estas entradas (año, mes, día, hora
 * UTC, lat/lon, solar, presión, Tair, HR, viento a 2 m). El driver y el
 * binario no se guardan en el repo — la verificación fue puntual, al portar
 * este fichero — pero cualquiera puede reproducirla con el `.c` de pywbgt.
 *
 * `vientoKmh` se deriva del viento a 2 m que usó el driver de C aplicando la
 * MISMA conversión FAO-56 que usa `wbgt.ts`, para que al deshacerla dentro
 * del módulo se recupere el mismo viento de entrada que vio el C.
 */
function vientoKmhPara2m(speed2mMs: number): number {
  return ((speed2mMs / FACTOR_VIENTO_10M_A_2M) * 3.6);
}

const BASE: Omit<CondicionMeteo, "temperaturaC" | "humedadPct" | "presionHpa" | "vientoKmh" | "radiacionGlobalWm2"> = {
  puntoRocioC: 0, // no lo usa el cálculo de WBGT — ver tipos.ts / wbgt.ts
  vientoDirGrados: 0,
  rachaKmh: null,
  radiacionDirectaWm2: null, // fuerza la fdir ESTIMADA, como hace el C original
  radiacionDifusaWm2: null,
  nubosidadPct: null,
  precipitacionMm: null,
  probPrecipitacionPct: null,
  codigoTiempo: null,
  capturadoEn: "2026-08-15T00:00:00.000Z",
  modelo: "test",
};

describe("calcularWbgt — contraste contra el C de Liljegren (compilado y ejecutado)", () => {
  it("Madrid, 15 ago 2026 12:00 UTC, muy seco (HR 29%): Twbg de referencia 31,83 °C", () => {
    const c: CondicionMeteo = {
      ...BASE,
      temperaturaC: 38,
      humedadPct: 29,
      presionHpa: 940,
      vientoKmh: vientoKmhPara2m(2.0),
      radiacionGlobalWm2: 850,
    };
    const r = calcularWbgt(c, 40.4168, -3.7038, "2026-08-15T12:00:00Z");
    expect(r.metodo).toBe("liljegren");
    expect(r.wbgtC).toBeCloseTo(31.83, 0); // tolerancia amplia: float32 (C) vs double (TS) + redondeo
    expect(r.wbgtC).toBeGreaterThan(31.3);
    expect(r.wbgtC).toBeLessThan(32.3);
  });

  it("Madrid muy seco → confianza baja con el motivo de humedad, no el de convergencia", () => {
    const c: CondicionMeteo = {
      ...BASE,
      temperaturaC: 38,
      humedadPct: 29,
      presionHpa: 940,
      vientoKmh: vientoKmhPara2m(2.0),
      radiacionGlobalWm2: 850,
    };
    const r = calcularWbgt(c, 40.4168, -3.7038, "2026-08-15T12:00:00Z");
    expect(r.confianza).toBe("baja");
    expect(r.motivoConfianza).toMatch(/humedad/i);
    expect(r.motivoConfianza).toMatch(/30/); // el umbral tiene que quedar legible
  });

  it("Valencia, mismo instante, húmedo (HR 70%): Twbg de referencia 32,94 °C y confianza alta", () => {
    const c: CondicionMeteo = {
      ...BASE,
      temperaturaC: 32,
      humedadPct: 70,
      presionHpa: 1013,
      vientoKmh: vientoKmhPara2m(2.0),
      radiacionGlobalWm2: 850,
    };
    const r = calcularWbgt(c, 39.4699, -0.3763, "2026-08-15T12:00:00Z");
    expect(r.metodo).toBe("liljegren");
    expect(r.confianza).toBe("alta");
    expect(r.motivoConfianza).toBeNull();
    expect(r.wbgtC).toBeGreaterThan(32.4);
    expect(r.wbgtC).toBeLessThan(33.4);
  });

  it("Madrid seco y Valencia húmeda dan un WBGT claramente distinto pese al aire más caliente en Madrid", () => {
    const madrid: CondicionMeteo = {
      ...BASE,
      temperaturaC: 38,
      humedadPct: 29,
      presionHpa: 940,
      vientoKmh: vientoKmhPara2m(2.0),
      radiacionGlobalWm2: 850,
    };
    const valencia: CondicionMeteo = {
      ...BASE,
      temperaturaC: 32,
      humedadPct: 70,
      presionHpa: 1013,
      vientoKmh: vientoKmhPara2m(2.0),
      radiacionGlobalWm2: 850,
    };
    const rMadrid = calcularWbgt(madrid, 40.4168, -3.7038, "2026-08-15T12:00:00Z");
    const rValencia = calcularWbgt(valencia, 39.4699, -0.3763, "2026-08-15T12:00:00Z");
    // Valencia, con 6°C MENOS de aire, sale por delante en WBGT por la humedad.
    expect(rValencia.wbgtC).toBeGreaterThan(rMadrid.wbgtC);
  });

  it("solar=0 (día nublado, no dato ausente) sigue usando Liljegren, no el respaldo BoM: Twbg ref. 20,23 °C", () => {
    const c: CondicionMeteo = {
      ...BASE,
      temperaturaC: 25,
      humedadPct: 55,
      presionHpa: 950,
      vientoKmh: vientoKmhPara2m(3.0),
      radiacionGlobalWm2: 0, // medido, no ausente — distinto de `null`
    };
    const r = calcularWbgt(c, 40.4168, -3.7038, "2026-06-21T10:00:00Z");
    expect(r.metodo).toBe("liljegren");
    expect(r.wbgtC).toBeGreaterThan(19.6);
    expect(r.wbgtC).toBeLessThan(20.9);
  });

  it("condición templada de referencia: Twbg 13,98 °C", () => {
    const c: CondicionMeteo = {
      ...BASE,
      temperaturaC: 15,
      humedadPct: 50,
      presionHpa: 960,
      vientoKmh: vientoKmhPara2m(1.5),
      radiacionGlobalWm2: 300,
    };
    const r = calcularWbgt(c, 40.4168, -3.7038, "2026-03-21T09:00:00Z");
    expect(r.wbgtC).toBeGreaterThan(13.4);
    expect(r.wbgtC).toBeLessThan(14.6);
  });
});

describe("calcularWbgt — respaldo BoM", () => {
  it("sin dato de radiación (`null`, ausente de verdad) usa BoM y lo marca confianza baja", () => {
    const c: CondicionMeteo = {
      ...BASE,
      temperaturaC: 30,
      humedadPct: 50,
      presionHpa: 1013,
      vientoKmh: 10,
      radiacionGlobalWm2: null,
    };
    const r = calcularWbgt(c, 40, -3, "2026-08-15T12:00:00Z");
    expect(r.metodo).toBe("bom");
    expect(r.confianza).toBe("baja");
    expect(r.motivoConfianza).toMatch(/radiaci[oó]n/i);
  });

  it("la fórmula BoM es exactamente la publicada: WBGT = 0,567·Ta + 0,393·e + 3,94", () => {
    const temperaturaC = 30;
    const humedadPct = 50;
    const c: CondicionMeteo = {
      ...BASE,
      temperaturaC,
      humedadPct,
      presionHpa: 1013,
      vientoKmh: 10,
      radiacionGlobalWm2: null,
    };
    const r = calcularWbgt(c, 40, -3, "2026-08-15T12:00:00Z");

    const e = (humedadPct / 100) * 6.105 * Math.exp((17.27 * temperaturaC) / (237.7 + temperaturaC));
    const esperado = Math.round((0.567 * temperaturaC + 0.393 * e + 3.94) * 10) / 10;
    expect(r.wbgtC).toBeCloseTo(esperado, 5);
  });

  it("una fecha ilegible no lanza — cae al respaldo BoM en vez de reventar", () => {
    const c: CondicionMeteo = {
      ...BASE,
      temperaturaC: 25,
      humedadPct: 50,
      presionHpa: 1013,
      vientoKmh: 10,
      radiacionGlobalWm2: 500,
    };
    expect(() => calcularWbgt(c, 40, -3, "no-es-una-fecha")).not.toThrow();
    const r = calcularWbgt(c, 40, -3, "no-es-una-fecha");
    expect(r.metodo).toBe("bom");
  });
});
