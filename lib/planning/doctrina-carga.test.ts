import { describe, expect, it } from "vitest";

import { computeRampRate, rampCapPerWeek } from "./ctl-objetivo";
import {
  ALPHA_ATL,
  ALPHA_CTL,
  ATL_TC_DAYS,
  CTL_TC_DAYS,
  pasoEwma,
  puntuaRampa,
  rampaExcedeElTope,
  RAMPA_COMODA_CTL_SEM,
  RAMPA_CRITICA_CTL_SEM,
  RAMPA_TOPE_CTL_SEM,
} from "./doctrina-carga";
import { computeTssInverse } from "./tss-inverse";

describe("alphas del EWMA — una sola fórmula, la exponencial", () => {
  it("ALPHA_CTL es 1 - e^(-1/42), NO la aproximación lineal 1/42", () => {
    expect(ALPHA_CTL).toBeCloseTo(1 - Math.exp(-1 / 42), 12);
    expect(ALPHA_CTL).not.toBeCloseTo(1 / 42, 6);
    expect(CTL_TC_DAYS).toBe(42);
  });

  it("ALPHA_ATL es 1 - e^(-1/7)", () => {
    expect(ALPHA_ATL).toBeCloseTo(1 - Math.exp(-1 / 7), 12);
    expect(ATL_TC_DAYS).toBe(7);
  });

  it("pasoEwma es la recursión de Banister/Coggan", () => {
    expect(pasoEwma(50, 100, 0.5)).toBe(75);
    expect(pasoEwma(50, 50, ALPHA_CTL)).toBe(50); // punto fijo
  });

  it("la diferencia entre lineal y exponencial cambia de TRAMO de puntuación", () => {
    // El caso medido que motivó unificar: CTL inicial 50, 576 TSS/semana.
    // La lectura lineal da rampa 5,012 (score 80) y la exponencial 4,956
    // (score 100) — 20 puntos sobre una dimensión que pesa el 25% del total,
    // solo por qué fórmula mira el juez.
    const simular = (alpha: number): number => {
      let ctl = 50;
      const diario = 576 / 7;
      for (let d = 0; d < 7; d++) ctl = pasoEwma(ctl, diario, alpha);
      return ctl - 50;
    };
    const rampaLineal = simular(1 / 42);
    const rampaExponencial = simular(ALPHA_CTL);
    expect(rampaLineal).toBeGreaterThan(RAMPA_COMODA_CTL_SEM);
    expect(rampaExponencial).toBeLessThan(RAMPA_COMODA_CTL_SEM);
    expect(puntuaRampa(rampaLineal)).toBe(80);
    expect(puntuaRampa(rampaExponencial)).toBe(100);
  });
});

describe("tramos de la rampa", () => {
  it("una rampa negativa o plana (detraining, taper) puntúa 100", () => {
    expect(puntuaRampa(-3)).toBe(100);
    expect(puntuaRampa(0)).toBe(100);
  });

  it("los cortes son los parámetros de doctrina, no números sueltos", () => {
    expect(puntuaRampa(RAMPA_COMODA_CTL_SEM)).toBe(100);
    expect(puntuaRampa(RAMPA_COMODA_CTL_SEM + 0.01)).toBe(80);
    expect(puntuaRampa(RAMPA_TOPE_CTL_SEM)).toBe(80);
    expect(puntuaRampa(RAMPA_TOPE_CTL_SEM + 0.01)).toBe(50);
    expect(puntuaRampa(RAMPA_CRITICA_CTL_SEM)).toBe(50);
    expect(puntuaRampa(RAMPA_CRITICA_CTL_SEM + 0.01)).toBe(0);
  });

  it("los tres umbrales están ordenados", () => {
    expect(RAMPA_COMODA_CTL_SEM).toBeLessThan(RAMPA_TOPE_CTL_SEM);
    expect(RAMPA_TOPE_CTL_SEM).toBeLessThan(RAMPA_CRITICA_CTL_SEM);
  });
});

/**
 * EL INVARIANTE QUE SE HABÍA PERDIDO y que este bloque existe para fijar:
 * el motor no puede generar una rampa que el juez castigue. Cuando `ctl-objetivo`
 * topaba en 8 y `plan-quality-score` penalizaba desde 7, TODO plan de un atleta
 * con CTL >= 25 nacía con un aviso de "riesgo overreaching" — y un aviso que
 * salta siempre no informa.
 */
describe("INVARIANTE motor↔juez: lo que el motor genera, el juez no lo castiga", () => {
  const CTLS = [0, 5, 10, 20, 23.3, 25, 26.7, 30, 40, 60, 80, 100, 150];

  it("el cap del motor nunca excede el tope de doctrina", () => {
    for (const ctl of CTLS) {
      expect(rampCapPerWeek(ctl)).toBeLessThanOrEqual(RAMPA_TOPE_CTL_SEM);
      expect(rampCapPerWeek(ctl, "running")).toBeLessThanOrEqual(RAMPA_COMODA_CTL_SEM);
    }
  });

  it("ninguna rampa que el motor pueda producir dispara el aviso del juez", () => {
    for (const ctl of CTLS) {
      // El peor caso: un target_ctl inalcanzable, que fuerza el cap.
      const rampa = computeRampRate(ctl, ctl + 1000, 4);
      expect(rampaExcedeElTope(rampa)).toBe(false);
      expect(puntuaRampa(rampa)).toBeGreaterThanOrEqual(80);
    }
  });

  it("con CTL 40 el motor topa en 8 y el juez NO lo marca (antes: 50/100 + aviso)", () => {
    const rampa = computeRampRate(40, 400, 10);
    expect(rampa).toBe(RAMPA_TOPE_CTL_SEM);
    expect(rampaExcedeElTope(rampa)).toBe(false);
    expect(puntuaRampa(rampa)).toBe(80);
  });

  it("una rampa POR ENCIMA del tope (plan editado a mano) sí avisa", () => {
    expect(rampaExcedeElTope(RAMPA_TOPE_CTL_SEM + 2)).toBe(true);
    expect(puntuaRampa(RAMPA_TOPE_CTL_SEM + 2)).toBeLessThan(80);
  });
});

describe("tss-inverse: is_safe=false SIEMPRE viene con motivo", () => {
  const casos = [
    { ctl_actual: 40, ctl_objetivo: 80, weeks_total: 5 }, // rampa 8, justo en el tope
    { ctl_actual: 40, ctl_objetivo: 90, weeks_total: 5 }, // rampa 10, por encima
    { ctl_actual: 40, ctl_objetivo: 75, weeks_total: 5 }, // rampa 7, la banda muda de antes
    { ctl_actual: 40, ctl_objetivo: 77, weeks_total: 5 }, // rampa 7,4 — la banda muda
    { ctl_actual: 80, ctl_objetivo: 40, weeks_total: 5 }, // rampa -8 (detraining agresivo)
    { ctl_actual: 50, ctl_objetivo: 55, weeks_total: 10 }, // rampa 0,5, cómoda
  ];

  it("no existe ninguna banda con is_safe:false y warning vacío", () => {
    const inseguros = casos.map(computeTssInverse).filter((r) => !r.is_safe);

    // La invariante SOLO se ejercita si algún caso sale inseguro. Sin esta
    // guarda el test era verde vacío, y el riesgo no es teórico: el test de
    // aquí abajo documenta que el motor YA movió el umbral hacia "todo
    // seguro" una vez. Un ajuste más y esto dejaría de comprobar nada.
    expect(inseguros.length).toBeGreaterThan(0);

    for (const r of inseguros) {
      expect(r.warning, `rampa ${r.ramp_rate_diario} sin motivo`).toBeTruthy();
    }
  });

  it("la banda 7 < rampa <= 8 (donde topa el motor) ya no se declara insegura", () => {
    // 7,4 CTL/sem: `rampCapPerWeek` lo devuelve para cualquier atleta con
    // CTL >= 24,7, así que era la salida NORMAL del motor.
    const r = computeTssInverse({ ctl_actual: 40, ctl_objetivo: 77, weeks_total: 5 });
    expect(r.ramp_rate_diario).toBeCloseTo(7.4, 6);
    expect(r.is_safe).toBe(true);
  });

  it("el umbral de is_safe y el del aviso son el MISMO parámetro", () => {
    const justoEnElTope = computeTssInverse({
      ctl_actual: 40,
      ctl_objetivo: 40 + RAMPA_TOPE_CTL_SEM * 5,
      weeks_total: 5,
    });
    expect(justoEnElTope.ramp_rate_diario).toBeCloseTo(RAMPA_TOPE_CTL_SEM, 6);
    expect(justoEnElTope.is_safe).toBe(true);
    expect(justoEnElTope.warning).toBeUndefined();

    const porEncima = computeTssInverse({
      ctl_actual: 40,
      ctl_objetivo: 40 + (RAMPA_TOPE_CTL_SEM + 1) * 5,
      weeks_total: 5,
    });
    expect(porEncima.is_safe).toBe(false);
    expect(porEncima.warning).toContain("overreaching");
  });
});
