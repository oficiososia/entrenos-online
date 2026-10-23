/**
 * La cuenta ÚNICA por disciplina (`totales-por-disciplina.ts`): sus siete
 * reglas, una a una — lo que no está puesto no cuenta, la duración que manda
 * sin cascada propia, los segmentos efectivos, el brick que reparte, la fuerza
 * que solo cuenta sesiones, los metros creíbles y «sin medir» que no es cero.
 */
import { describe, expect, it } from "vitest";

import {
  cargaDeAsignacion,
  dosisPorDisciplina,
  medirAsignacion,
  segundosPorZona,
  totalesDeAsignaciones,
  totalesDeCargas,
} from "./totales-por-disciplina";
import type { AssignmentRow, SessionSegmentSummary, SessionSummary, WorkoutSummary } from "./queries";

let n = 1;

function entreno(opts: {
  disc: string;
  duracion?: number | null;
  metros?: number | null;
  zona?: string;
  estructura?: unknown;
}): WorkoutSummary {
  const id = n++;
  return {
    id,
    description: `bloque ${id}`,
    structure: opts.estructura ?? null,
    block: {
      id,
      disc_code: opts.disc,
      zone_code: opts.zona ?? "Z2",
      target_duration_seconds: opts.duracion ?? null,
      target_volume_meters: opts.metros ?? null,
    },
  } as unknown as WorkoutSummary;
}

function segmento(opts: {
  kind: SessionSegmentSummary["segment_kind"];
  disc?: string | null;
  segundos?: number | null;
  metros?: number | null;
  bloque?: WorkoutSummary | null;
}): SessionSegmentSummary {
  return {
    id: `seg-${n++}`,
    position: n,
    segment_kind: opts.kind,
    workout: opts.bloque ?? null,
    custom_description: null,
    duration_seconds: opts.segundos ?? null,
    volume_meters: opts.metros ?? null,
    notes: null,
    discipline_code: opts.disc ?? null,
  };
}

function sesion(disc: string, segments: SessionSegmentSummary[]): SessionSummary {
  return {
    id: `s-${n++}`,
    name: "Sesión",
    notes: null,
    // A propósito NO nulo: la cuenta NO lo usa (ciega a los overrides).
    total_duration_estimate_s: 99999,
    discipline: { id: 1, code: disc, name: disc },
    segments,
  };
}

function asignacion(parcial: Partial<AssignmentRow>): AssignmentRow {
  return {
    id: `a-${n++}`,
    microcycle_id: "mc-1",
    scheduled_date: "2026-10-26",
    status: "planned",
    workout: null,
    session: null,
    custom_description: null,
    ...parcial,
  } as AssignmentRow;
}

describe("totalesDeAsignaciones — la semana por disciplina", () => {
  it("suma horas, metros y sesiones de cada disciplina por separado", () => {
    const t = totalesDeAsignaciones([
      asignacion({ workout: entreno({ disc: "natacion", metros: 3200 }) }),
      asignacion({ workout: entreno({ disc: "natacion", metros: 2800 }) }),
      asignacion({ workout: entreno({ disc: "ciclismo", duracion: 5400 }) }),
      asignacion({ workout: entreno({ disc: "carrera", duracion: 2700, metros: 8000 }) }),
    ]);
    expect(t.natacion).toEqual({ duration: 0, volume: 6000, sessions: 2, sinDuracion: 2 });
    expect(t.ciclismo).toEqual({ duration: 5400, volume: 0, sessions: 1, sinDuracion: 0 });
    expect(t.carrera).toEqual({ duration: 2700, volume: 8000, sessions: 1, sinDuracion: 0 });
    expect(t.duracionTotal).toBe(8100);
    expect(t.sesionesTotales).toBe(4);
  });

  it("lo que no tiene duración NO suma cero: se cuenta aparte y se dice cuál es", () => {
    const t = totalesDeAsignaciones([
      asignacion({ workout: entreno({ disc: "natacion", metros: 3000 }), scheduled_date: "2026-10-27" }),
      asignacion({ workout: entreno({ disc: "ciclismo", duracion: 3600 }) }),
    ]);
    expect(t.duracionTotal).toBe(3600);
    expect(t.sinDuracionTotal).toBe(1);
    expect(t.natacion.sinDuracion).toBe(1);
    expect(t.ciclismo.sinDuracion).toBe(0);
    expect(t.sinDuracionDetalle).toEqual([
      { code: "natacion", etiqueta: { nombre: expect.stringMatching(/^bloque /), fecha: "2026-10-27" } },
    ]);
  });

  it("la duración del PLAN manda sobre la del catálogo", () => {
    const t = totalesDeAsignaciones([
      asignacion({ workout: entreno({ disc: "ciclismo", duracion: 7200 }), planned_duration_s: 5400 }),
    ]);
    expect(t.ciclismo.duration).toBe(5400);
  });

  it("sin cascada propia: la estructura paso a paso no inventa horas", () => {
    const estructura = { version: 1, steps: [{ type: "interval", duration_s: 3000, target: { zone: "Z2" } }] };
    const t = totalesDeAsignaciones([asignacion({ workout: entreno({ disc: "carrera", estructura }) })]);
    expect(t.carrera).toEqual({ duration: 0, volume: 0, sessions: 1, sinDuracion: 1 });
  });

  it("la fuerza cuenta sesiones por la unión de criterios, y nunca horas", () => {
    const t = totalesDeAsignaciones([
      asignacion({ custom_description: "3 x 8 (20) ~65% 1RM. R:1m30", planned_duration_s: 2700 }),
      asignacion({ custom_description: "Fuerza", strength_items: [{ id: 1 } as never] }),
      asignacion({ workout: entreno({ disc: "gimnasio", duracion: 3000 }) }),
    ]);
    expect(t.fuerza.sessions).toBe(3);
    expect(t.fuerza.duration).toBe(0);
    expect(t.fuerza.sinDuracion).toBe(0);
    expect(t.duracionTotal).toBe(0);
    expect(t.sinDuracionTotal).toBe(0);
    expect(t.sesionesTotales).toBe(3);
    expect(t.natacion.sessions + t.ciclismo.sessions + t.carrera.sessions).toBe(0);
  });

  it("las propuestas de IA pendientes o rechazadas no cuentan; las aceptadas sí", () => {
    const t = totalesDeAsignaciones([
      asignacion({ workout: entreno({ disc: "carrera", duracion: 600 }), generated_status: "pending" }),
      asignacion({ workout: entreno({ disc: "carrera", duracion: 600 }), generated_status: "rejected" }),
      asignacion({ workout: entreno({ disc: "carrera", duracion: 900 }), generated_status: "accepted" }),
      asignacion({ custom_description: "3 x 5 ~80% 1RM", generated_status: "pending" }),
    ]);
    expect(t.carrera).toEqual({ duration: 900, volume: 0, sessions: 1, sinDuracion: 0 });
    expect(t.fuerza.sessions).toBe(0);
    expect(t.sesionesTotales).toBe(1);
  });

  it("los metros por debajo de lo creíble son un conteo mal guardado: no suman", () => {
    const t = totalesDeAsignaciones([asignacion({ workout: entreno({ disc: "ciclismo", metros: 10 }) })]);
    expect(t.ciclismo).toEqual({ duration: 0, volume: 0, sessions: 1, sinDuracion: 1 });
  });

  it("el texto libre sin disciplina no cuenta para ninguna", () => {
    const t = totalesDeAsignaciones([asignacion({ custom_description: "descanso" })]);
    expect(t.sesionesTotales).toBe(0);
    expect(t.sinDuracionTotal).toBe(0);
  });

  it("el Libre con cabecera (lo planificado de TP) cuenta en su deporte, con su duración y sin metros", () => {
    const t = totalesDeAsignaciones([
      asignacion({ custom_description: "Ciclismo · Rodaje\n120'Z1", planned_duration_s: 7200 }),
      asignacion({ custom_description: "Natación\n4x400", planned_duration_s: 3600 }),
      asignacion({ custom_description: "Carrera\nRodaje", planned_duration_s: null }),
      asignacion({ custom_description: "Fuerza · Core\nPlancha", planned_duration_s: 1800 }),
      asignacion({ custom_description: "Carrera suave 40'", planned_duration_s: 2400 }),
    ]);
    expect(t.ciclismo).toEqual({ duration: 7200, volume: 0, sessions: 1, sinDuracion: 0 });
    expect(t.natacion).toEqual({ duration: 3600, volume: 0, sessions: 1, sinDuracion: 0 });
    // Sin duración guardada: se cuenta aparte, nunca como cero.
    expect(t.carrera).toEqual({ duration: 0, volume: 0, sessions: 1, sinDuracion: 1 });
    // La fuerza: solo la sesión.
    expect(t.fuerza.sessions).toBe(1);
    expect(t.duracionTotal).toBe(10800);
    // La frase suelta no se adivina.
    expect(t.sesionesTotales).toBe(4);
  });

  it("la distancia del PLAN manda sobre la del catálogo, también en un Libre", () => {
    const t = totalesDeAsignaciones([
      asignacion({ custom_description: "Natación\n4x400", planned_duration_s: 3600, planned_distance_m: 3200 }),
      asignacion({ workout: entreno({ disc: "carrera", duracion: 3600, metros: 10000 }), planned_distance_m: 12000 }),
      asignacion({ workout: entreno({ disc: "carrera", duracion: 1800, metros: 5000 }) }),
    ]);
    expect(t.natacion.volume).toBe(3200);
    expect(t.carrera.volume).toBe(17000);
  });

  it("una semana vacía son ceros, no huecos", () => {
    const t = totalesDeAsignaciones([]);
    expect(t.natacion).toEqual({ duration: 0, volume: 0, sessions: 0, sinDuracion: 0 });
    expect(t.fuerza.sessions).toBe(0);
    expect(t.duracionTotal).toBe(0);
    expect(t.sinDuracionDetalle).toEqual([]);
  });
});

describe("sesiones compuestas", () => {
  it("un brick reparte su dosis por la disciplina de cada segmento y cuenta UNA sesión, en la de la sesión", () => {
    const a = asignacion({
      session: sesion("ciclismo", [
        // Un calentamiento Z1 propio: la rampa no añade su piso automático.
        segmento({ kind: "warmup", segundos: 600, bloque: entreno({ disc: "ciclismo", zona: "Z1" }) }),
        segmento({ kind: "main", segundos: 3600, bloque: entreno({ disc: "ciclismo", zona: "Z2" }) }),
        segmento({ kind: "main", disc: "carrera", segundos: 1200, bloque: entreno({ disc: "carrera", zona: "Z2" }) }),
      ]),
    });
    const t = totalesDeAsignaciones([a]);
    expect(t.ciclismo).toEqual({ duration: 4200, volume: 0, sessions: 1, sinDuracion: 0 });
    expect(t.carrera).toEqual({ duration: 1200, volume: 0, sessions: 0, sinDuracion: 0 });
    expect(t.duracionTotal).toBe(5400);
    expect(t.sesionesTotales).toBe(1);
    expect(dosisPorDisciplina(medirAsignacion(a)!)).toEqual([
      { code: "ciclismo", segundos: 4200, metros: null },
      { code: "carrera", segundos: 1200, metros: null },
    ]);
  });

  it("usa los segmentos EFECTIVOS: el calentamiento del entrenador SUSTITUYE al del catálogo", () => {
    const a = asignacion({
      session: sesion("carrera", [
        segmento({ kind: "warmup", segundos: 1200, bloque: entreno({ disc: "carrera", zona: "Z1" }) }),
        segmento({ kind: "main", segundos: 1800, bloque: entreno({ disc: "carrera", zona: "Z2" }) }),
      ]),
      override_warmup_session: sesion("carrera", [
        segmento({ kind: "warmup", segundos: 600, bloque: entreno({ disc: "carrera", zona: "Z1" }) }),
      ]),
    });
    // 600 (override) + 1800 (main), nunca 1200 + 600 + 1800; y no el estimado guardado.
    expect(totalesDeAsignaciones([a]).carrera.duration).toBe(2400);
  });

  it("el segmento sin duración propia cae a la de su bloque (la regla que manda)", () => {
    const a = asignacion({
      session: sesion("ciclismo", [
        segmento({ kind: "warmup", segundos: 600, bloque: entreno({ disc: "ciclismo", zona: "Z1" }) }),
        segmento({ kind: "main", bloque: entreno({ disc: "ciclismo", duracion: 2400 }) }),
      ]),
    });
    expect(totalesDeAsignaciones([a]).ciclismo.duration).toBe(600 + 2400);
  });
});

describe("medirAsignacion — sin medir no es cero", () => {
  it("un nado por metros: tramo con segundos null y sus metros", () => {
    const m = medirAsignacion(asignacion({ workout: entreno({ disc: "natacion", metros: 1500, zona: "Z4" }) }));
    expect(m).toMatchObject({ code: "natacion", fuerza: false, tramos: [{ code: "natacion", segundos: null, metros: 1500, zona: "Z4" }] });
  });

  it("sin entreno ni sesión ni fuerza no se mide (null)", () => {
    expect(medirAsignacion(asignacion({}))).toBeNull();
    expect(cargaDeAsignacion(asignacion({}))).toBeNull();
  });
});

describe("segundosPorZona", () => {
  it("reparte los segundos en proporción a la estructura multi-zona", () => {
    const estructura = {
      version: 1,
      steps: [
        { type: "interval", duration_s: 600, target: { zone: "Z1" } },
        { type: "interval", duration_s: 1800, target: { zone: "Z4" } },
      ],
    };
    expect(segundosPorZona({ segundos: 4800, estructura, zona: "Z4" })).toEqual([
      { zona: "Z1", segundos: 1200 },
      { zona: "Z4", segundos: 3600 },
    ]);
  });

  it("sin estructura, todo a la zona del bloque", () => {
    expect(segundosPorZona({ segundos: 3600, estructura: null, zona: "Z2" })).toEqual([{ zona: "Z2", segundos: 3600 }]);
  });
});

describe("totalesDeCargas — la puerta de quien ya trae la carga (los huecos del grupo)", () => {
  it("mismas reglas: la fuerza no suma horas aunque traiga duración; sin duración se cuenta aparte", () => {
    const t = totalesDeCargas([
      { code: "gimnasio", duration: 3600, volume: 0, fuerza: true },
      { code: "natacion", duration: 0, volume: 2500, fuerza: false },
      { code: "carrera", duration: 2700, volume: 0, fuerza: false },
    ]);
    expect(t.fuerza.sessions).toBe(1);
    expect(t.duracionTotal).toBe(2700);
    expect(t.natacion).toEqual({ duration: 0, volume: 2500, sessions: 1, sinDuracion: 1 });
    expect(t.sesionesTotales).toBe(3);
  });
});
