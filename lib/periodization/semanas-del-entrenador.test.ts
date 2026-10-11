/**
 * semanas-del-entrenador.test.ts — la regla pura de «esta semana es del
 * entrenador» y la frase con la que se le cuenta. El efecto sobre el calendario
 * vive en foto-fill-semanas-del-entrenador.test.ts.
 */

import { describe, it, expect } from "vitest";

import {
  esFilaDelEntrenador,
  esFuerzaDelMotor,
  semanasConFilasDelEntrenador,
  semanaPorDefectoParaRellenar,
  type FilaParaAutoria,
} from "./semanas-del-entrenador";
import { fraseSemanasDelEntrenador } from "./aviso-semanas-del-entrenador";

const fila = (over: Partial<FilaParaAutoria>): FilaParaAutoria => ({
  microcycle_id: "mc1",
  workout_id: 101,
  session_id: null,
  scheduled_time: null,
  custom_description: null,
  planned_tss: 40,
  generated_status: null,
  is_manual_override: false,
  ...over,
});

describe("esFilaDelEntrenador", () => {
  it("is_manual_override=true (puesto, movido, duplicado, clonado, aceptado) → suya", () => {
    expect(esFilaDelEntrenador(fila({ is_manual_override: true }))).toBe(true);
  });

  it("is_manual_override=false → del motor, aunque no lleve carga", () => {
    expect(esFilaDelEntrenador(fila({ is_manual_override: false, planned_tss: null }))).toBe(false);
  });

  it("la fuerza que siembra el motor (marcada true) NO es suya", () => {
    const fuerza = fila({
      workout_id: null,
      custom_description: "3 x 8 (20) ~65% 1RM. R:1m30",
      planned_tss: null,
      is_manual_override: true,
    });
    expect(esFuerzaDelMotor(fuerza)).toBe(true);
    expect(esFilaDelEntrenador(fuerza)).toBe(false);
  });

  it("el texto libre del entrenador sin workout SÍ es suyo (no es dosis de fuerza)", () => {
    expect(
      esFilaDelEntrenador(fila({ workout_id: null, custom_description: "Rodaje suave", is_manual_override: true })),
    ).toBe(true);
  });

  it("sin la columna (undefined) cae al criterio de propiedad heredado: ante la duda, suya", () => {
    expect(esFilaDelEntrenador(fila({ is_manual_override: undefined, planned_tss: null }))).toBe(true);
    expect(esFilaDelEntrenador(fila({ is_manual_override: undefined, planned_tss: 40 }))).toBe(false);
  });

  it("semanasConFilasDelEntrenador agrupa por semana", () => {
    const ids = semanasConFilasDelEntrenador([
      fila({ microcycle_id: "mc1", is_manual_override: true }),
      fila({ microcycle_id: "mc2" }),
      fila({ microcycle_id: "mc3", is_manual_override: true }),
    ]);
    expect([...ids].sort()).toEqual(["mc1", "mc3"]);
  });
});

describe("fraseSemanasDelEntrenador", () => {
  it("nada que decir → cadena vacía", () => {
    expect(fraseSemanasDelEntrenador(0)).toBe("");
    expect(fraseSemanasDelEntrenador(undefined)).toBe("");
  });

  it("dice cuántas y cuáles, tuteando", () => {
    expect(fraseSemanasDelEntrenador(2, ["2026-01-05", "2026-01-12"])).toBe(
      " No he tocado 2 semanas tuyas (5 ene, 12 ene): ya tenían entrenos que pusiste tú.",
    );
    expect(fraseSemanasDelEntrenador(1)).toBe(" No he tocado 1 semana tuya: ya tenía entrenos que pusiste tú.");
  });

  it("con muchas semanas no enumera fechas", () => {
    expect(fraseSemanasDelEntrenador(5, ["2026-01-05", "2026-01-12", "2026-01-19", "2026-01-26", "2026-02-02"])).toBe(
      " No he tocado 5 semanas tuyas: ya tenían entrenos que pusiste tú.",
    );
  });
});

describe("semanaPorDefectoParaRellenar", () => {
  const semanas = [
    { id: "mc3", week_start: "2026-01-19" },
    { id: "mc1", week_start: "2026-01-05" },
    { id: "mc2", week_start: "2026-01-12" },
    { id: "mc4", week_start: "2026-01-26" },
  ];
  const nada = () => false;

  it("la primera semana sin entrenos suyos (en orden de fechas, no de llegada)", () => {
    expect(semanaPorDefectoParaRellenar(semanas, new Set(["mc1", "mc2"]), nada)).toBe("2026-01-19");
  });

  it("una semana suya más adelante no mueve el punto de partida", () => {
    expect(semanaPorDefectoParaRellenar(semanas, new Set(["mc1", "mc4"]), nada)).toBe("2026-01-12");
  });

  it("salta lo ya vivido", () => {
    expect(semanaPorDefectoParaRellenar(semanas, new Set(), (w) => w < "2026-01-19")).toBe("2026-01-19");
  });

  it("todo suyo o vivido → null", () => {
    expect(semanaPorDefectoParaRellenar(semanas, new Set(["mc1", "mc2", "mc3", "mc4"]), nada)).toBeNull();
  });
});
