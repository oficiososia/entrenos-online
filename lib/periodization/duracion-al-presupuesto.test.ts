import { describe, it, expect } from "vitest";

import {
  repartirPresupuestoDeLaSemana,
  SUELO_SESION_SUAVE_MIN,
  type SesionAlPresupuesto,
} from "./duracion-al-presupuesto";

const M = (min: number) => min * 60;
/** Lo que suma la semana con lo repartido (null = la dosis de catálogo). */
function total(sesiones: SesionAlPresupuesto[], out: Array<number | null>): number {
  return sesiones.reduce((acc, s, i) => {
    if (out[i] != null) return acc + out[i]!;
    return acc + (s.papel === "larga" ? s.objetivoS : (s.segundos ?? 0));
  }, 0);
}

describe("repartirPresupuestoDeLaSemana", () => {
  it("sin presupuesto: como antes — la larga con su objetivo, lo demás sin tocar", () => {
    const s: SesionAlPresupuesto[] = [
      { papel: "larga", objetivoS: M(90) },
      { papel: "suave", segundos: M(85) },
      { papel: "fija", segundos: M(37) },
    ];
    expect(repartirPresupuestoDeLaSemana(null, s)).toEqual([M(90), null, null]);
  });

  it("EL CASO DEL BARRIDO: 75' de carrera en 3 sesiones — los rodajes encogen, la calidad no", () => {
    const s: SesionAlPresupuesto[] = [
      { papel: "larga", objetivoS: M(25), techoS: M(55) },
      { papel: "suave", segundos: M(85) },
      { papel: "fija", segundos: M(37) },
    ];
    const out = repartirPresupuestoDeLaSemana(M(75), s);
    expect(out[2]).toBeNull(); // la calidad conserva su dosis
    expect(out[1]).toBe(M(SUELO_SESION_SUAVE_MIN)); // el rodaje baja a su suelo
    expect(out[0]).toBeGreaterThanOrEqual(out[1]!); // y el largo no queda por debajo
    expect(Math.abs(total(s, out) - M(75))).toBeLessThanOrEqual(M(75) * 0.1);
  });

  it("los rodajes escalan en PROPORCIÓN a su dosis (el regenerativo sigue siendo más corto)", () => {
    const s: SesionAlPresupuesto[] = [
      { papel: "suave", segundos: M(45) },
      { papel: "suave", segundos: M(90) },
    ];
    const out = repartirPresupuestoDeLaSemana(M(90), s);
    expect(out[0]).toBe(M(30));
    expect(out[1]).toBe(M(60));
  });

  it("dentro de la tolerancia no se escribe nada (manda el catálogo)", () => {
    const s: SesionAlPresupuesto[] = [
      { papel: "suave", segundos: M(60) },
      { papel: "suave", segundos: M(60) },
    ];
    expect(repartirPresupuestoDeLaSemana(M(126), s)).toEqual([null, null]);
  });

  it("con horas de sobra la larga crece hasta su TECHO por distancia, no más; ningún rodaje lo pasa", () => {
    const s: SesionAlPresupuesto[] = [
      { papel: "larga", objetivoS: M(60), techoS: M(90) },
      { papel: "suave", segundos: M(45) },
    ];
    const out = repartirPresupuestoDeLaSemana(M(400), s);
    expect(out[0]).toBe(M(90));
    expect(out[1]).toBeLessThanOrEqual(M(90));
  });

  it("lo que se mide en metros cuenta como una parte igual del presupuesto y no recibe duración", () => {
    const s: SesionAlPresupuesto[] = [
      { papel: "fija", segundos: null },
      { papel: "suave", segundos: M(100) },
    ];
    const out = repartirPresupuestoDeLaSemana(M(120), s);
    expect(out[0]).toBeNull();
    expect(out[1]).toBe(M(60)); // 120 − 120/2
  });

  it("la calidad sola no cabe: los rodajes al suelo, la calidad intacta (la semana se pasa, no se inventa)", () => {
    const s: SesionAlPresupuesto[] = [
      { papel: "fija", segundos: M(60) },
      { papel: "suave", segundos: M(85) },
    ];
    const out = repartirPresupuestoDeLaSemana(M(50), s);
    expect(out).toEqual([null, M(SUELO_SESION_SUAVE_MIN)]);
  });

  it("el suelo nunca ALARGA un rodaje que ya es corto en el catálogo", () => {
    const s: SesionAlPresupuesto[] = [
      { papel: "fija", segundos: M(60) },
      { papel: "suave", segundos: M(15) },
    ];
    expect(repartirPresupuestoDeLaSemana(M(50), s)).toEqual([null, null]);
  });
});
