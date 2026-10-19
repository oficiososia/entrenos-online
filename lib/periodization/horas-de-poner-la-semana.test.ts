import { describe, expect, it } from "vitest";

import { resolveLongSessionDuration } from "./discipline-volume";
import { horasDeLaSemana } from "./horas-de-poner-la-semana";
import type { EstructuraGuardada } from "./mapa-temporada/cambios-de-bloques";
import type { DisciplinaDeLaMiniSemana, SesionTipo, TipoDeSesion } from "./mini-semana";
import type { CarreraMapa } from "./mapa-temporada/tipos";
import { shiftIso } from "./utils";

const H = 3600;
const LUNES = "2026-11-02";

/** Un bloque de `semanas` semanas de carga desde un lunes, en la forma que lee el mapa. */
function guardado(semanas: number, horasDelBloque: number | null = null, fase = "base", extra: Partial<EstructuraGuardada["semanas"][number]>[] = []): EstructuraGuardada {
  const filas: EstructuraGuardada["semanas"] = [];
  for (let i = 0; i < semanas; i++) {
    filas.push({ id: `s${i}`, lunes: shiftIso(LUNES, 7 * i), mesocycle_id: "m1", microcycle_type: "CARGA", huecos: 0, ...(extra[i] ?? {}) });
  }
  const fin = shiftIso(LUNES, 7 * semanas - 1);
  return {
    inicio: LUNES,
    fin,
    bloques: [{ id: "m1", inicio: LUNES, fin, phase_code: fase, objetivo: null, horas: horasDelBloque, tipos: {} }],
    semanas: filas,
  };
}

let n = 0;
function ses(disciplina: DisciplinaDeLaMiniSemana, tipo: TipoDeSesion, duracionS: number | null = null): SesionTipo {
  n += 1;
  return { id: `x${n}`, dia: 1, orden: n, disciplina, tipo, zonas: [], caracter: null, duracionS, nota: null };
}

const base = { weekStart: LUNES, ciclo: null, descarga: false, loadWeeksInBlock: 3 } as const;

describe("las horas de «Poner la semana»", () => {
  it("reparte las horas del bloque entre las sesiones sin duración y respeta las que fijó", () => {
    const fija = ses("carrera", "series", 1800);
    const libre = ses("carrera", "suave");
    const r = horasDeLaSemana({ ...base, sesiones: [fija, libre], guardado: guardado(2, 10), horasDeReferencia: null })!;
    expect(r).not.toBeNull();
    expect(r.duracionPorSesion.get(fija.id)).toBe(1800);
    expect(r.duracionPorSesion.get(libre.id)).toBeGreaterThan(0);
    expect(r.reparto.sesiones.find((s) => s.id === fija.id)!.origen).toBe("suya");
  });

  it("sin horas en el bloque usa las de quien manda", () => {
    const a = ses("ciclismo", "suave");
    const b = ses("ciclismo", "suave");
    const con = horasDeLaSemana({ ...base, sesiones: [a, b], guardado: guardado(2), horasDeReferencia: 12 })!;
    const sin = horasDeLaSemana({ ...base, sesiones: [a, b], guardado: guardado(2), horasDeReferencia: 6 })!;
    expect(con.reparto.totalS).toBeGreaterThan(sin.reparto.totalS);
  });

  it("lo fijado que no cabe sale como exceso, sin quitar nada", () => {
    const larga = ses("carrera", "series", 6 * H);
    const r = horasDeLaSemana({ ...base, sesiones: [larga], guardado: guardado(2, 4), horasDeReferencia: null })!;
    expect(r.duracionPorSesion.get(larga.id)).toBe(6 * H);
    expect(r.excesoS).toBeGreaterThan(0);
    expect(r.holguraS).toBe(0);
  });

  it("la larga sin duración es la del motor (capada por las horas del deporte), no un reparto parejo", () => {
    const larga = ses("ciclismo", "larga");
    const suave = ses("ciclismo", "suave");
    const r = horasDeLaSemana({ ...base, sesiones: [larga, suave], guardado: guardado(2, 12), horasDeReferencia: null })!;
    const esperada = resolveLongSessionDuration({
      modality: "triathlon",
      distance: "custom",
      discipline: "ciclismo",
      phase: "base",
      weekly_discipline_hours: (r.duracionPorSesion.get(larga.id)! + r.duracionPorSesion.get(suave.id)!) / 3600,
      weekly_sessions: 2,
    });
    expect(r.duracionPorSesion.get(larga.id)).toBe(esperada);
  });

  it("la semana de descarga baja sus duraciones fijadas (decisión 6)", () => {
    const fija = ses("carrera", "series", 3600);
    const normal = horasDeLaSemana({ ...base, sesiones: [fija], guardado: guardado(2, 10), horasDeReferencia: null })!;
    const descarga = horasDeLaSemana({ ...base, descarga: true, sesiones: [fija], guardado: guardado(2, 10), horasDeReferencia: null })!;
    expect(normal.duracionPorSesion.get(fija.id)).toBe(3600);
    expect(descarga.duracionPorSesion.get(fija.id)!).toBeLessThan(3600);
  });

  it("las horas puestas a mano en esa semana mandan sobre lo calculado", () => {
    const a = ses("carrera", "suave");
    const b = ses("carrera", "suave");
    const normal = horasDeLaSemana({ ...base, sesiones: [a, b], guardado: guardado(2, 10), horasDeReferencia: null })!;
    const aMano = horasDeLaSemana({ ...base, sesiones: [a, b], guardado: guardado(2, 10, "base", [{ horas_a_mano: 3 }]), horasDeReferencia: null })!;
    expect(aMano.reparto.presupuestoS).toBe(3 * H);
    expect(aMano.reparto.totalS).toBeLessThan(normal.reparto.totalS);
  });

  it("fail-soft: sin sesiones de resistencia o sin esa semana en el mapa, devuelve null", () => {
    expect(horasDeLaSemana({ ...base, sesiones: [ses("gimnasio", "gym")], guardado: guardado(2, 10), horasDeReferencia: null })).toBeNull();
    expect(horasDeLaSemana({ ...base, weekStart: "2030-01-07", sesiones: [ses("carrera", "suave")], guardado: guardado(2, 10), horasDeReferencia: null })).toBeNull();
  });

  describe("la carrera objetivo y la rampa del bloque (decisión del entrenador, 19-oct)", () => {
    const media: CarreraMapa = { nombre: "70.3 X", fecha: "2026-12-10", prioridad: "A", distancia: "70.3" };
    const larga = () => ses("ciclismo", "larga");
    const suave = () => ses("ciclismo", "suave");
    const largaDe = (r: NonNullable<ReturnType<typeof horasDeLaSemana>>, id: string) => r.duracionPorSesion.get(id)!;

    it("un atleta con una media distancia tiene una larga (y unas horas) distintas a las de la olímpica", () => {
      const l = larga();
      const s = suave();
      const args = { ...base, sesiones: [l, s], guardado: guardado(6, 30, "build"), horasDeReferencia: null };
      const sin = horasDeLaSemana(args)!;
      const con = horasDeLaSemana({ ...args, carreras: [media] })!;
      expect(largaDe(con, l.id)).not.toBe(largaDe(sin, l.id));
      expect(con.duracionPorSesion.get(s.id)).not.toBe(sin.duracionPorSesion.get(s.id));
    });

    it("fail-soft: sin carreras, o con una fuera del plan, es la olímpica de siempre", () => {
      const l = larga();
      const s = suave();
      const args = { ...base, sesiones: [l, s], guardado: guardado(6, 30, "build"), horasDeReferencia: null };
      const sin = horasDeLaSemana(args)!;
      expect(largaDe(horasDeLaSemana({ ...args, carreras: [] })!, l.id)).toBe(largaDe(sin, l.id));
      expect(largaDe(horasDeLaSemana({ ...args, carreras: [{ ...media, fecha: "2031-01-01" }] })!, l.id)).toBe(largaDe(sin, l.id));
    });

    it("la rampa: la larga de la semana 3 del bloque supera a la de la 1", () => {
      const l = larga();
      const s = suave();
      const args = { ...base, sesiones: [l, s], guardado: guardado(6, 30, "build"), horasDeReferencia: null, carreras: [media] };
      const sem1 = horasDeLaSemana({ ...args, weekStart: LUNES })!;
      const sem3 = horasDeLaSemana({ ...args, weekStart: shiftIso(LUNES, 14) })!;
      expect(largaDe(sem3, l.id)).toBeGreaterThan(largaDe(sem1, l.id));
    });
  });
});
