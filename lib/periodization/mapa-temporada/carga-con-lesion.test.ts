/**
 * La carga del mapa con una lesión (`EntradaMapaTemporada.ajuste_por_lesion`,
 * carga-prevista.ts): la estimación de la disciplina que carga la lesión baja
 * con la carga de su etapa (carga-por-etapa.ts) desde hoy, y lo demás no se
 * toca. Puro.
 */
import { describe, expect, it } from "vitest";

import type { AthleteInjuryRow } from "@/lib/athletes/injuries";
import { calcularMapaTemporada, type EntradaMapaTemporada } from "./mapa-temporada";

const HOY = "2026-10-26";

const tobillo: AthleteInjuryRow = {
  id: "inj",
  athlete_id: "ale",
  body_zone: "tobillo",
  side: "izq",
  status: "recuperandose",
  severity: null,
  title: null,
  notes: null,
  started_on: "2026-10-17",
  resolved_on: null,
  source: "coach",
  created_at: "",
  updated_at: "",
  etapa_actual_id: "st",
  etapas: [
    {
      id: "st",
      injury_id: "inj",
      orden: 1,
      etapa: "vuelta",
      inicio_previsto: "2026-10-17",
      fin_previsto: null,
      inicio_real: "2026-10-17",
      fin_real: null,
      restrictions: [],
      solo_aviso: [],
      politica: { excepciones: [] },
      vuelta_family_id: null,
      vuelta_peldano_inicial: null,
      vuelta_ritmo: null,
      umbral_dolor: null,
      criterio_paso: null,
    },
  ],
};

function entrada(extra: Partial<EntradaMapaTemporada> = {}): EntradaMapaTemporada {
  return {
    bloques: [
      {
        nombre: "Base",
        inicio: "2026-10-26",
        fin: "2026-12-06",
        tipos: { natacion: { fase: "base" }, ciclismo: { fase: "base" }, carrera: { fase: "base" }, gimnasio: null },
      },
    ],
    carreras: [],
    horas_semana_referencia: 10,
    ciclo_semanas_de_carga: 3,
    ctl_inicial: null,
    modalidad: "triathlon",
    distancia_referencia: "custom",
    ...extra,
  };
}

describe("la carga del mapa con una lesión", () => {
  const sano = calcularMapaTemporada(entrada());
  const con = calcularMapaTemporada(entrada({ ajuste_por_lesion: { lesiones: [tobillo], hoy: HOY } }));

  it("la carrera baja con la etapa semana a semana y vuelve al 100 %; bici y agua no se tocan", () => {
    const ratio = (i: number) => con.semanas[i]!.horas.carrera / sano.semanas[i]!.horas.carrera;
    // Semana del 26-oct: vuelta desde el 17-oct → semanas 1 y 2 de la etapa (0,59 y 0,73).
    expect(ratio(0)).toBeGreaterThan(0.58);
    expect(ratio(0)).toBeLessThan(0.74);
    expect(ratio(1)).toBeGreaterThan(ratio(0));
    expect(ratio(3)).toBeCloseTo(1, 5);
    for (let i = 0; i < 4; i++) {
      expect(con.semanas[i]!.horas.ciclismo).toBe(sano.semanas[i]!.horas.ciclismo);
      expect(con.semanas[i]!.horas.natacion).toBe(sano.semanas[i]!.horas.natacion);
    }
  });

  it("sin lesiones, el mapa es el de siempre", () => {
    expect(calcularMapaTemporada(entrada({ ajuste_por_lesion: { lesiones: [], hoy: HOY } })).semanas).toEqual(sano.semanas);
  });
});
