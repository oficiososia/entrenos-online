import { describe, expect, it } from "vitest";

import { resolveLongSessionDuration } from "./discipline-volume";
import type { SesionTipo } from "./mini-semana";
import { mesocycleWeekPlan } from "./mesocycle-progression";
import { repartoDeLaSemana } from "./reparto-de-la-semana";

const ses = (over: Partial<SesionTipo>): SesionTipo => ({
  id: "x", dia: 1, orden: 0, disciplina: "ciclismo", tipo: "larga", zonas: [], caracter: null, duracionS: null, nota: null, ...over,
});
const larga = ses({ id: "larga" });
const suave = ses({ id: "suave", tipo: "suave", dia: 3 });

const base = {
  sesiones: [larga, suave],
  semana: { horas: { natacion: 0, ciclismo: 10, carrera: 0 }, horas_total: 10 },
  fase: "build" as const,
  descarga: false,
  loadWeeksInBlock: 3,
  ajusteDeDescarga: null,
};
const largaDe = (r: ReturnType<typeof repartoDeLaSemana>) => r!.sesiones.find((s) => s.id === "larga")!.duracionS;

describe("repartoDeLaSemana · la larga escala con la carrera objetivo", () => {
  it("una media distancia da una larga mayor que la olímpica, y es la del motor", () => {
    const olimpica = repartoDeLaSemana({ ...base, distancia: "olympic" });
    const media = repartoDeLaSemana({ ...base, distancia: "70.3" });
    expect(largaDe(media)).toBeGreaterThan(largaDe(olimpica));
    expect(largaDe(media)).toBe(
      resolveLongSessionDuration({ modality: "triathlon", distance: "70.3", discipline: "ciclismo", phase: "build", weekly_discipline_hours: 10, weekly_sessions: 2 }),
    );
  });

  it("fail-soft: sin distancia (null, ausente o custom) es la olímpica de siempre", () => {
    const olimpica = largaDe(repartoDeLaSemana({ ...base, distancia: "olympic" }));
    expect(largaDe(repartoDeLaSemana({ ...base }))).toBe(olimpica);
    expect(largaDe(repartoDeLaSemana({ ...base, distancia: null }))).toBe(olimpica);
    expect(largaDe(repartoDeLaSemana({ ...base, distancia: "custom" }))).toBe(olimpica);
  });

  it("una carrera a pie usa la tabla de carrera pura (maratón > 10k)", () => {
    const carrera = { ...base, sesiones: [ses({ id: "larga", disciplina: "carrera" }), ses({ id: "suave", disciplina: "carrera", tipo: "suave" })], semana: { horas: { natacion: 0, ciclismo: 0, carrera: 10 }, horas_total: 10 } };
    expect(largaDe(repartoDeLaSemana({ ...carrera, distancia: "marathon" }))).toBeGreaterThan(largaDe(repartoDeLaSemana({ ...carrera, distancia: "10k" })));
  });
});

describe("repartoDeLaSemana · la rampa intra-bloque sube la larga", () => {
  it("sin `factor_larga`, la larga sube con el factor de la semana (1,18 > 0,82)", () => {
    const semana = (f: number) => ({ ...base.semana, factor_horas: { ciclismo: f } });
    const s1 = repartoDeLaSemana({ ...base, distancia: "70.3", semana: semana(0.82) });
    const s3 = repartoDeLaSemana({ ...base, distancia: "70.3", semana: semana(1.18) });
    expect(largaDe(s3)).toBeGreaterThan(largaDe(s1));
  });

  it("sin factor de rampa es 1 (como antes)", () => {
    expect(largaDe(repartoDeLaSemana({ ...base, distancia: "70.3" }))).toBe(
      largaDe(repartoDeLaSemana({ ...base, distancia: "70.3", semana: { ...base.semana, factor_horas: { ciclismo: 1 } } })),
    );
  });
});

describe("repartoDeLaSemana · un 3+1 de bici con 10 h de media (decisiones del 22-oct-2026)", () => {
  const plan = mesocycleWeekPlan(4, "build");
  const semanas = plan.map((w) => ({
    horas: { natacion: 0, ciclismo: 10 * w.hoursFactor, carrera: 0 },
    horas_total: 10 * w.hoursFactor,
    factor_horas: { ciclismo: w.hoursFactor },
    factor_larga: { ciclismo: w.factorLarga },
  }));
  const tecnica = ses({ id: "tecnica", tipo: "tecnica", dia: 5 });
  const reparto = (i: number) =>
    repartoDeLaSemana({ ...base, sesiones: [larga, suave, tecnica], distancia: "70.3", semana: semanas[i]!, descarga: i === 3 })!;
  const dur = (i: number, id: string) => reparto(i).sesiones.find((s) => s.id === id)!.duracionS;

  it("el rodaje suave dura lo mismo las tres semanas de carga (salvo lo que ceda si la semana no llega, decisión 5a)", () => {
    const cedido = (i: number) => reparto(i).sesiones.find((s) => s.id === "suave")!.cedidoS;
    // Con su +4 % por semana (26-oct) la tercera crece menos que su larga (+7,5 %) y el suave cede lo que falte.
    expect(dur(2, "suave") + cedido(2)).toBe(dur(1, "suave"));
    expect(dur(0, "suave") + cedido(0)).toBe(dur(1, "suave"));
  });

  it("la larga sube de semana en semana", () => {
    expect(dur(1, "larga")).toBeGreaterThan(dur(0, "larga"));
    expect(dur(2, "larga")).toBeGreaterThan(dur(1, "larga"));
  });

  it("en la descarga el suave baja (como lo fijo, decisión 6)", () => {
    expect(dur(3, "suave")).toBeLessThan(dur(0, "suave"));
  });
});
