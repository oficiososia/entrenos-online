import { describe, expect, it } from "vitest";

import { cargaDeAsignacion, totalesDeAsignaciones } from "./totales-por-disciplina";
import type { AssignmentRow, WorkoutSummary } from "./queries";

let n = 1;

function entreno(opts: { disc: string; duracion?: number | null; metros?: number | null }): WorkoutSummary {
  const id = n++;
  return {
    id,
    description: `bloque ${id}`,
    block: {
      id,
      disc_code: opts.disc,
      zone_code: "Z2",
      target_duration_seconds: opts.duracion ?? null,
      target_volume_meters: opts.metros ?? null,
    },
  } as unknown as WorkoutSummary;
}

function asignacion(parcial: Partial<AssignmentRow>): AssignmentRow {
  return {
    id: `a-${n++}`,
    microcycle_id: "mc-1",
    scheduled_date: "2026-10-26",
    status: "planned",
    workout: null,
    session: null,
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

  it("lo que no tiene duración NO suma cero: se cuenta aparte, también en el total", () => {
    const t = totalesDeAsignaciones([
      asignacion({ workout: entreno({ disc: "natacion", metros: 3000 }) }),
      asignacion({ workout: entreno({ disc: "ciclismo", duracion: 3600 }) }),
    ]);
    expect(t.duracionTotal).toBe(3600);
    expect(t.sinDuracionTotal).toBe(1);
    expect(t.natacion.sinDuracion).toBe(1);
    expect(t.ciclismo.sinDuracion).toBe(0);
  });

  it("la duración del PLAN manda sobre la del catálogo", () => {
    const t = totalesDeAsignaciones([
      asignacion({ workout: entreno({ disc: "ciclismo", duracion: 7200 }), planned_duration_s: 5400 }),
    ]);
    expect(t.ciclismo.duration).toBe(5400);
  });

  it("la fuerza cuenta sesiones: por su dosis, por sus ítems o por la disciplina gimnasio", () => {
    const t = totalesDeAsignaciones([
      asignacion({ custom_description: "3 x 8 (20) ~65% 1RM. R:1m30" }),
      asignacion({ custom_description: "Fuerza", strength_items: [{ id: 1 } as never] }),
      asignacion({ workout: entreno({ disc: "gimnasio", duracion: 3000 }) }),
    ]);
    expect(t.fuerza.sessions).toBe(3);
    expect(t.fuerza.sinDuracion).toBe(2);
    expect(t.fuerza.duration).toBe(3000);
    expect(t.duracionTotal).toBe(3000);
    expect(t.natacion.sessions + t.ciclismo.sessions + t.carrera.sessions).toBe(0);
  });

  it("el texto libre sin disciplina no cuenta para ninguna", () => {
    const t = totalesDeAsignaciones([asignacion({ custom_description: "descanso" })]);
    expect(t.sesionesTotales).toBe(0);
    expect(t.sinDuracionTotal).toBe(0);
  });

  it("una semana vacía son ceros, no huecos", () => {
    const t = totalesDeAsignaciones([]);
    expect(t.natacion).toEqual({ duration: 0, volume: 0, sessions: 0, sinDuracion: 0 });
    expect(t.fuerza.sessions).toBe(0);
    expect(t.duracionTotal).toBe(0);
  });

  it("acepta cualquier iterable (el plan entero se pasa aplanado)", () => {
    const filas = new Set([asignacion({ workout: entreno({ disc: "carrera", duracion: 1800 }) })]);
    expect(totalesDeAsignaciones(filas).carrera.duration).toBe(1800);
  });
});

describe("cargaDeAsignacion", () => {
  it("un entreno suelto da su bloque de catálogo", () => {
    expect(cargaDeAsignacion(asignacion({ workout: entreno({ disc: "natacion", metros: 1500 }) }))).toEqual({
      code: "natacion",
      duration: 0,
      volume: 1500,
    });
  });

  it("sin entreno ni sesión no atribuye nada", () => {
    expect(cargaDeAsignacion(asignacion({}))).toEqual({ code: null, duration: 0, volume: 0 });
  });
});
