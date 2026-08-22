import { describe, it, expect } from "vitest";

import {
  GYM_MINIMO_POR_FASE,
  GYM_SESIONES_POR_FASE,
  GYM_TOPE_ABSOLUTO,
  MIN_DIAS_DESCANSO_SEMANA,
  MAX_DIAS_ENTRENO_SEMANA,
  RECORTE_HORAS_MAX,
  RECORTE_HORAS_MIN,
  TOPE_CRECIMIENTO_SESION,
  ZONA_MAX_COMPARTIBLE_CON_FUERZA,
  crecimientoDuracionMedia,
  diasEfectivosDeEntreno,
  esZonaCompartibleConFuerza,
  factorRecorteHoras,
  minimoDeGymPorSemana,
  respetaDiasDeDescanso,
  sesionesDeGymPorSemana,
  topeGymPorHoras,
} from "@/lib/periodization/doctrina-gimnasio";
import { strengthSessionsForPhase } from "@/lib/periodization/strength-volume";
import type { PlanPhase } from "@/lib/periodization/discipline-volume";

const FASES: PlanPhase[] = ["base", "build", "peak", "taper", "maintenance", "transition"];

// ---------------------------------------------------------------------------
// EL DIAL DE FASE — derivado de docs/metodologias/fuerza-resistencia.md
// ---------------------------------------------------------------------------

describe("GYM_SESIONES_POR_FASE — la tabla del entrenador, fijada", () => {
  it("ninguna fase pasa del tope absoluto de 3 («uno, dos o tres días máximo»)", () => {
    for (const fase of FASES) {
      expect(GYM_SESIONES_POR_FASE[fase]).toBeLessThanOrEqual(GYM_TOPE_ABSOLUTO);
      expect(GYM_SESIONES_POR_FASE[fase]).toBeGreaterThanOrEqual(1);
    }
  });

  it("«en mantenimiento/pico, 1» — dictado literal del entrenador", () => {
    expect(GYM_SESIONES_POR_FASE.peak).toBe(1);
    expect(GYM_SESIONES_POR_FASE.maintenance).toBe(1);
  });

  it("base > build > pico: la dirección del macrociclo de su documento", () => {
    expect(GYM_SESIONES_POR_FASE.base).toBeGreaterThan(GYM_SESIONES_POR_FASE.build);
    expect(GYM_SESIONES_POR_FASE.build).toBeGreaterThan(GYM_SESIONES_POR_FASE.peak);
  });

  it("el suelo de cada fase es 1 (Spiering 2021) y nunca supera la dosis de la fase", () => {
    for (const fase of FASES) {
      expect(GYM_MINIMO_POR_FASE[fase]).toBe(1);
      expect(GYM_MINIMO_POR_FASE[fase]).toBeLessThanOrEqual(GYM_SESIONES_POR_FASE[fase]);
    }
  });
});

describe("strengthSessionsForPhase delega en la MISMA tabla (una sola fuente)", () => {
  it("cada meta-fase del motor lee el valor de GYM_SESIONES_POR_FASE", () => {
    expect(strengthSessionsForPhase("base")).toBe(GYM_SESIONES_POR_FASE.base);
    expect(strengthSessionsForPhase("build")).toBe(GYM_SESIONES_POR_FASE.build);
    expect(strengthSessionsForPhase("peak")).toBe(GYM_SESIONES_POR_FASE.peak);
    expect(strengthSessionsForPhase("race")).toBe(GYM_SESIONES_POR_FASE.peak);
    expect(strengthSessionsForPhase("taper")).toBe(GYM_SESIONES_POR_FASE.taper);
    expect(strengthSessionsForPhase("recovery")).toBe(GYM_SESIONES_POR_FASE.transition);
    expect(strengthSessionsForPhase("base", null, { isMaintenancePhase: true })).toBe(
      GYM_SESIONES_POR_FASE.maintenance,
    );
  });
});

// ---------------------------------------------------------------------------
// EL DIAL DE HORAS — lo nuevo (2026-08-16)
// ---------------------------------------------------------------------------

describe("topeGymPorHoras — «en función de las horas: uno, dos o tres días máximo»", () => {
  it("los tres escalones propuestos", () => {
    expect(topeGymPorHoras(14)).toBe(3);
    expect(topeGymPorHoras(10)).toBe(3);
    expect(topeGymPorHoras(9.9)).toBe(2);
    expect(topeGymPorHoras(6)).toBe(2);
    expect(topeGymPorHoras(5)).toBe(2);
    expect(topeGymPorHoras(4.9)).toBe(1);
    expect(topeGymPorHoras(2)).toBe(1);
  });

  it("es MONÓTONO: más horas nunca dan menos días de gimnasio", () => {
    let previo = 0;
    for (let h = 0.5; h <= 25; h += 0.5) {
      const tope = topeGymPorHoras(h);
      expect(tope).toBeGreaterThanOrEqual(previo);
      previo = tope;
    }
  });

  it("nunca pasa del tope absoluto ni baja de 1", () => {
    for (let h = 0; h <= 40; h += 0.25) {
      expect(topeGymPorHoras(h)).toBeGreaterThanOrEqual(1);
      expect(topeGymPorHoras(h)).toBeLessThanOrEqual(GYM_TOPE_ABSOLUTO);
    }
  });

  it("horas ausentes o absurdas caen al escalón más bajo (prudente, y el plan avisa)", () => {
    expect(topeGymPorHoras(null)).toBe(1);
    expect(topeGymPorHoras(undefined)).toBe(1);
    expect(topeGymPorHoras(0)).toBe(1);
    expect(topeGymPorHoras(-4)).toBe(1);
    expect(topeGymPorHoras(Number.NaN)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// LA FUNCIÓN DE DOCTRINA — los dos diales a la vez
// ---------------------------------------------------------------------------

describe("sesionesDeGymPorSemana — los DOS diales del entrenador", () => {
  it("con horas de sobra manda la FASE", () => {
    expect(sesionesDeGymPorSemana({ horasSemanales: 16, fase: "base", incluyeGym: true })).toBe(3);
    expect(sesionesDeGymPorSemana({ horasSemanales: 16, fase: "build", incluyeGym: true })).toBe(2);
    expect(sesionesDeGymPorSemana({ horasSemanales: 16, fase: "peak", incluyeGym: true })).toBe(1);
  });

  it("con pocas horas manda el DIAL DE HORAS aunque la fase pida más", () => {
    // 6 h/semana: tres sesiones de fuerza serían ~37% de su semana.
    expect(sesionesDeGymPorSemana({ horasSemanales: 6, fase: "base", incluyeGym: true })).toBe(2);
    // 4 h/semana: solo el mínimo que conserva la fuerza (Spiering 2021).
    expect(sesionesDeGymPorSemana({ horasSemanales: 4, fase: "base", incluyeGym: true })).toBe(1);
  });

  it("el dial de horas es un TECHO, no un objetivo: nunca SUBE lo que pide la fase", () => {
    for (const fase of FASES) {
      for (const horas of [3, 5, 8, 12, 20]) {
        expect(sesionesDeGymPorSemana({ horasSemanales: horas, fase, incluyeGym: true })).toBeLessThanOrEqual(
          GYM_SESIONES_POR_FASE[fase],
        );
      }
    }
  });

  it("includes_gym = false ⇒ 0, pase lo que pase", () => {
    for (const fase of FASES) {
      for (const horas of [null, 3, 20]) {
        expect(sesionesDeGymPorSemana({ horasSemanales: horas, fase, incluyeGym: false })).toBe(0);
        expect(minimoDeGymPorSemana({ horasSemanales: horas, fase, incluyeGym: false })).toBe(0);
      }
    }
  });

  it("la semana de descarga resta 1 sesión (y nunca baja de 0)", () => {
    expect(
      sesionesDeGymPorSemana({ horasSemanales: 16, fase: "base", incluyeGym: true, tipoMicrociclo: "REC" }),
    ).toBe(2);
    expect(
      sesionesDeGymPorSemana({ horasSemanales: 16, fase: "peak", incluyeGym: true, tipoMicrociclo: "REC" }),
    ).toBe(0);
    expect(
      sesionesDeGymPorSemana({ horasSemanales: 16, fase: "base", incluyeGym: true, tipoMicrociclo: "CARGA" }),
    ).toBe(3);
  });

  it("el suelo nunca supera lo que la semana pide (una semana de 0 no tiene suelo de 1)", () => {
    const semanaCero = {
      horasSemanales: 16,
      fase: "peak" as PlanPhase,
      incluyeGym: true,
      tipoMicrociclo: "REC",
    };
    expect(sesionesDeGymPorSemana(semanaCero)).toBe(0);
    expect(minimoDeGymPorSemana(semanaCero)).toBe(0);
  });

  it("nunca devuelve negativo ni pasa de 3, para toda combinación", () => {
    for (const fase of FASES) {
      for (const horas of [null, 0, 1, 4, 5, 7, 10, 14, 25]) {
        for (const tipo of [null, "CARGA", "IMPACTO", "REC", "RECU", "AJUSTE"]) {
          const n = sesionesDeGymPorSemana({
            horasSemanales: horas,
            fase,
            incluyeGym: true,
            tipoMicrociclo: tipo,
          });
          expect(n).toBeGreaterThanOrEqual(0);
          expect(n).toBeLessThanOrEqual(GYM_TOPE_ABSOLUTO);
        }
      }
    }
  });
});

// ---------------------------------------------------------------------------
// COMPARTIR DÍA — el corte en Z2 (Doma & Deakin 2014)
// ---------------------------------------------------------------------------

describe("esZonaCompartibleConFuerza — el corte está en el umbral, no en el gusto", () => {
  it("Z1 y Z2 comparten; Z3 en adelante, no", () => {
    expect(esZonaCompartibleConFuerza("Z1")).toBe(true);
    expect(esZonaCompartibleConFuerza("Z2")).toBe(true);
    expect(esZonaCompartibleConFuerza("Z3")).toBe(false);
    expect(esZonaCompartibleConFuerza("Z4")).toBe(false);
    expect(esZonaCompartibleConFuerza("Z6")).toBe(false);
  });

  it("un RANGO se lee por su extremo ALTO (igual que isHardZone), no concatenando dígitos", () => {
    expect(esZonaCompartibleConFuerza("Z1-Z2")).toBe(true);
    // Si se leyera "Z2-Z3" como 23 (el bug histórico de replace(/\D/g,"")),
    // 23 <= 2 sería false por accidente; aquí es false por la razón correcta.
    expect(esZonaCompartibleConFuerza("Z2-Z3")).toBe(false);
    expect(esZonaCompartibleConFuerza("Z4-Z5")).toBe(false);
  });

  it("un código ilegible no se empareja (prudente)", () => {
    expect(esZonaCompartibleConFuerza("-")).toBe(false);
    expect(esZonaCompartibleConFuerza("")).toBe(false);
    expect(esZonaCompartibleConFuerza("fuerza")).toBe(false);
  });

  it("el corte declarado es Z2", () => {
    expect(ZONA_MAX_COMPARTIBLE_CON_FUERZA).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// RECORTE DE HORAS — el que impide que la sesión se alargue (Frandsen 2025)
// ---------------------------------------------------------------------------

describe("factorRecorteHoras — 10-20%, y solo cuando baja la frecuencia", () => {
  it("SIN recorte de frecuencia NO recorta horas (el aviso puede no dispararse)", () => {
    expect(factorRecorteHoras(10, 10)).toBe(1);
    expect(factorRecorteHoras(10, 11)).toBe(1);
    expect(factorRecorteHoras(0, 0)).toBe(1);
  });

  it("siempre dentro de la banda que fijó el entrenador", () => {
    for (let antes = 1; antes <= 14; antes += 1) {
      for (let despues = 0; despues < antes; despues += 1) {
        const f = factorRecorteHoras(antes, despues);
        expect(f).toBeGreaterThanOrEqual(1 - RECORTE_HORAS_MAX);
        expect(f).toBeLessThanOrEqual(1 - RECORTE_HORAS_MIN);
      }
    }
  });

  it("recorte pequeño de frecuencia ⇒ recorte mínimo y duración media PLANA", () => {
    const f = factorRecorteHoras(10, 9);
    expect(f).toBeCloseTo(0.9, 5);
    expect(crecimientoDuracionMedia(10, 9, f)).toBeCloseTo(0, 5);
  });

  it("recorte grande de frecuencia ⇒ tope del 20% y la media SÍ sube (se avisa)", () => {
    const f = factorRecorteHoras(9, 6);
    expect(f).toBeCloseTo(1 - RECORTE_HORAS_MAX, 5);
    expect(crecimientoDuracionMedia(9, 6, f)).toBeGreaterThan(TOPE_CRECIMIENTO_SESION);
  });

  it("mientras el recorte objetivo cabe en la banda, la media no crece más del tope", () => {
    for (let antes = 2; antes <= 14; antes += 1) {
      const despues = antes - 1;
      const f = factorRecorteHoras(antes, despues);
      if (f > 1 - RECORTE_HORAS_MAX + 1e-9) {
        expect(crecimientoDuracionMedia(antes, despues, f)).toBeLessThanOrEqual(
          TOPE_CRECIMIENTO_SESION + 1e-9,
        );
      }
    }
  });

  it("entradas absurdas no explotan", () => {
    expect(factorRecorteHoras(Number.NaN, 3)).toBe(1);
    expect(factorRecorteHoras(3, Number.NaN)).toBe(1);
    expect(crecimientoDuracionMedia(5, 0, 0.8)).toBe(0);
    expect(crecimientoDuracionMedia(0, 3, 0.8)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// LOS PROHIBIDOS
// ---------------------------------------------------------------------------

describe("días de descanso — Ristolainen 2014 (menos de 2 ⇒ riesgo ×5,2)", () => {
  it("5 días de entreno es el máximo que deja los 2 de descanso", () => {
    expect(MAX_DIAS_ENTRENO_SEMANA).toBe(5);
    expect(MIN_DIAS_DESCANSO_SEMANA).toBe(2);
    expect(7 - MAX_DIAS_ENTRENO_SEMANA).toBe(MIN_DIAS_DESCANSO_SEMANA);
  });

  it("respetaDiasDeDescanso corta justo en 5", () => {
    expect(respetaDiasDeDescanso(4)).toBe(true);
    expect(respetaDiasDeDescanso(5)).toBe(true);
    expect(respetaDiasDeDescanso(6)).toBe(false);
    expect(respetaDiasDeDescanso(7)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// J3 · «EL PLAN NO RESPIRA» — diasEfectivosDeEntreno: el techo por fin cableado
// ---------------------------------------------------------------------------

describe("diasEfectivosDeEntreno — los días declarados son un techo ofrecido, no una cuota", () => {
  it("7 y 6 declarados se capan al techo de doctrina, y el recorte queda MARCADO", () => {
    expect(diasEfectivosDeEntreno(7)).toEqual({ dias: 5, recortadoPorDoctrina: true });
    expect(diasEfectivosDeEntreno(6)).toEqual({ dias: 5, recortadoPorDoctrina: true });
  });

  it("con ≤ techo declarados no recorta nada (la condición del aviso PUEDE ser falsa)", () => {
    expect(diasEfectivosDeEntreno(5)).toEqual({ dias: 5, recortadoPorDoctrina: false });
    expect(diasEfectivosDeEntreno(4)).toEqual({ dias: 4, recortadoPorDoctrina: false });
    expect(diasEfectivosDeEntreno(1)).toEqual({ dias: 1, recortadoPorDoctrina: false });
  });

  it("el resultado SIEMPRE respeta los días de descanso de la doctrina", () => {
    for (let declarados = 0; declarados <= 7; declarados++) {
      const { dias } = diasEfectivosDeEntreno(declarados);
      expect(dias).toBeLessThanOrEqual(MAX_DIAS_ENTRENO_SEMANA);
      expect(respetaDiasDeDescanso(dias)).toBe(true);
    }
  });

  it("admite un techo override (el dial futuro del coach) y descarta basura", () => {
    expect(diasEfectivosDeEntreno(7, 4)).toEqual({ dias: 4, recortadoPorDoctrina: true });
    expect(diasEfectivosDeEntreno(3, 4)).toEqual({ dias: 3, recortadoPorDoctrina: false });
    // Basura de override (0, negativo, decimal, NaN) cae al techo de doctrina.
    expect(diasEfectivosDeEntreno(7, 0).dias).toBe(MAX_DIAS_ENTRENO_SEMANA);
    expect(diasEfectivosDeEntreno(7, -2).dias).toBe(MAX_DIAS_ENTRENO_SEMANA);
    expect(diasEfectivosDeEntreno(7, 2.5).dias).toBe(MAX_DIAS_ENTRENO_SEMANA);
    expect(diasEfectivosDeEntreno(7, Number.NaN).dias).toBe(MAX_DIAS_ENTRENO_SEMANA);
  });

  it("sanea los declarados igual que repartirSemana: NaN→7 (y se capa), fuera de rango se acota", () => {
    expect(diasEfectivosDeEntreno(Number.NaN)).toEqual({ dias: 5, recortadoPorDoctrina: true });
    expect(diasEfectivosDeEntreno(12)).toEqual({ dias: 5, recortadoPorDoctrina: true });
    expect(diasEfectivosDeEntreno(-3)).toEqual({ dias: 0, recortadoPorDoctrina: false });
  });
});
