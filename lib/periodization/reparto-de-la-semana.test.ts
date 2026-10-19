import { describe, expect, it } from "vitest";

import { resolveLongSessionDuration } from "./discipline-volume";
import type { SesionTipo } from "./mini-semana";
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
  it("la semana 3 del bloque (factor 1,18) tiene una larga mayor que la 1 (0,82)", () => {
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
