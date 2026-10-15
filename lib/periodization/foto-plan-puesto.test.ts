/**
 * «La foto sale de lo que has puesto»: las filas PLAN y de zona de la Foto de
 * solo lectura, a partir de las asignaciones del calendario. Lo que se
 * comprueba aquí es la TRADUCCIÓN a la forma de la Foto (por disciplina y por
 * zona); qué cuenta y cuánto lo decide la cuenta única
 * (`totales-por-disciplina.ts`), y por eso la Foto dice lo mismo que la
 * columna TOTAL de la semana.
 */
import { describe, expect, it } from "vitest";

import { planPuestoPorSemana } from "./foto-plan-puesto";
import { totalesDeAsignaciones } from "./totales-por-disciplina";
import type { AssignmentRow, SessionSummary, WorkoutSummary } from "./queries";

let n = 1;

/** Un entreno directo del catálogo. */
function entreno(p: {
  semana?: string;
  disciplina: string;
  zona?: string;
  structure?: unknown;
  durationS?: number | null;
  volumeM?: number | null;
  planS?: number | null;
  estado?: "pending" | "rejected" | "accepted" | null;
}): AssignmentRow {
  const id = n++;
  return {
    id: `a-${id}`,
    microcycle_id: p.semana ?? "s1",
    scheduled_date: "2026-10-26",
    planned_duration_s: p.planS ?? null,
    generated_status: p.estado ?? null,
    custom_description: null,
    session: null,
    workout: {
      id,
      description: `bloque ${id}`,
      structure: p.structure ?? null,
      block: {
        id,
        disc_code: p.disciplina,
        zone_code: p.zona ?? "",
        target_duration_seconds: p.durationS ?? null,
        target_volume_meters: p.volumeM ?? null,
      },
    } as unknown as WorkoutSummary,
  } as AssignmentRow;
}

describe("lo puesto en una semana", () => {
  it("suma sesiones y segundos por disciplina y cuenta cada sesión en su zona", () => {
    const m = planPuestoPorSemana([
      entreno({ disciplina: "ciclismo", zona: "Z2", durationS: 3600 }),
      entreno({ disciplina: "ciclismo", zona: "Z4", durationS: 2700 }),
      entreno({ disciplina: "carrera", zona: "Z2", durationS: 2400 }),
    ]);
    const s = m.get("s1")!;
    expect(s.por_disciplina.ciclismo).toEqual({ planned_distance_m: null, planned_duration_s: 6300, planned_sessions_count: 2 });
    expect(s.por_disciplina.carrera).toEqual({ planned_distance_m: null, planned_duration_s: 2400, planned_sessions_count: 1 });
    expect(s.por_zona.Z2!.sessions_by_discipline).toEqual({ ciclismo: 1, carrera: 1 });
    expect(s.por_zona.Z4!.sessions_by_discipline).toEqual({ ciclismo: 1 });
    // Sin estructura, todos los minutos van a la zona titular.
    expect(s.por_zona.Z2!.minutes_by_discipline).toEqual({ ciclismo: 60, carrera: 40 });
    expect(s.por_zona.Z4!.minutes_by_discipline).toEqual({ ciclismo: 45 });
  });

  it("la duración del PLAN manda sobre la del catálogo", () => {
    const s = planPuestoPorSemana([entreno({ disciplina: "carrera", zona: "Z2", durationS: 3600, planS: 5400 })]).get("s1")!;
    expect(s.por_disciplina.carrera!.planned_duration_s).toBe(5400);
  });

  it("las semanas van por separado", () => {
    const m = planPuestoPorSemana([
      entreno({ semana: "s1", disciplina: "carrera", durationS: 600 }),
      entreno({ semana: "s2", disciplina: "carrera", durationS: 900 }),
    ]);
    expect(m.get("s1")!.por_disciplina.carrera!.planned_duration_s).toBe(600);
    expect(m.get("s2")!.por_disciplina.carrera!.planned_duration_s).toBe(900);
  });

  it("dice lo mismo que la columna TOTAL de la semana (la misma cuenta)", () => {
    const semana = [
      entreno({ disciplina: "ciclismo", zona: "Z2", durationS: 3600, planS: 3000 }),
      entreno({ disciplina: "natacion", zona: "Z2", volumeM: 2500 }),
      entreno({ disciplina: "carrera", zona: "Z2", durationS: 1800, estado: "pending" }),
    ];
    const s = planPuestoPorSemana(semana).get("s1")!;
    const t = totalesDeAsignaciones(semana);
    expect(s.por_disciplina.ciclismo!.planned_duration_s).toBe(t.ciclismo.duration);
    expect(s.por_disciplina.natacion!.planned_distance_m).toBe(t.natacion.volume);
    const sesiones = Object.values(s.por_disciplina).reduce((k, d) => k + d.planned_sessions_count, 0);
    expect(sesiones).toBe(t.sesionesTotales);
  });
});

describe("el reparto por zona de la estructura", () => {
  it("reparte los minutos en proporción a la dosis de cada zona y cuenta la sesión en la zona del bloque", () => {
    const structure = {
      version: 1,
      steps: [
        { type: "interval", duration_s: 600, target: { zone: "Z1" } },
        { type: "interval", duration_s: 1800, target: { zone: "Z4" } },
        { type: "interval", duration_s: 600, target: { zone: "Z1" } },
      ],
    };
    const s = planPuestoPorSemana([entreno({ disciplina: "ciclismo", zona: "Z4", structure, durationS: 3000 })]).get("s1")!;
    expect(s.por_disciplina.ciclismo!.planned_duration_s).toBe(3000);
    expect(s.por_zona.Z1!.minutes_by_discipline).toEqual({ ciclismo: 20 });
    expect(s.por_zona.Z4!.minutes_by_discipline).toEqual({ ciclismo: 30 });
    expect(s.por_zona.Z4!.sessions_by_discipline).toEqual({ ciclismo: 1 });
    expect(s.por_zona.Z1!.sessions_by_discipline).toEqual({});
  });

  it("sin zona en el bloque, la sesión cuenta en la zona que más dosis tiene", () => {
    const structure = {
      version: 1,
      steps: [
        { type: "interval", duration_s: 600, target: { zone: "Z1" } },
        { type: "interval", duration_s: 1200, target: { zone: "Z2" } },
      ],
    };
    const s = planPuestoPorSemana([entreno({ disciplina: "carrera", structure })]).get("s1")!;
    expect(s.por_zona.Z2!.sessions_by_discipline).toEqual({ carrera: 1 });
  });
});

describe("no inventar medidas", () => {
  it("el nado por metros suma metros y sesiones, y ninguna hora", () => {
    const s = planPuestoPorSemana([
      entreno({ disciplina: "natacion", zona: "Z4", volumeM: 1200 }),
      entreno({ disciplina: "natacion", zona: "Z2", volumeM: 2500 }),
    ]).get("s1")!;
    expect(s.por_disciplina.natacion).toEqual({ planned_distance_m: 3700, planned_duration_s: null, planned_sessions_count: 2 });
    // Sin tiempo no hay minutos por zona, pero las sesiones sí cuentan.
    expect(s.por_zona.Z4!.sessions_by_discipline).toEqual({ natacion: 1 });
    expect(s.por_zona.Z4!.minutes_by_discipline).toEqual({});
  });

  it("la estructura paso a paso no inventa horas (sin cascada propia)", () => {
    const structure = { version: 1, steps: [{ type: "interval", duration_s: 3000, target: { zone: "Z2" } }] };
    const s = planPuestoPorSemana([entreno({ disciplina: "carrera", zona: "Z2", structure })]).get("s1")!;
    expect(s.por_disciplina.carrera).toEqual({ planned_distance_m: null, planned_duration_s: null, planned_sessions_count: 1 });
  });

  it("la bici por tiempo no inventa kilómetros", () => {
    const s = planPuestoPorSemana([entreno({ disciplina: "ciclismo", zona: "Z2", durationS: 3600 })]).get("s1")!;
    expect(s.por_disciplina.ciclismo!.planned_distance_m).toBeNull();
  });

  it("un texto libre sin disciplina no cuenta", () => {
    const m = planPuestoPorSemana([{ ...entreno({ disciplina: "carrera" }), workout: null, custom_description: "Descanso activo" }]);
    expect(m.size).toBe(0);
  });
});

describe("lo que no está puesto", () => {
  it("las propuestas de IA sin aceptar o rechazadas no cuentan; las aceptadas sí", () => {
    const m = planPuestoPorSemana([
      entreno({ disciplina: "carrera", durationS: 600, estado: "pending" }),
      entreno({ disciplina: "carrera", durationS: 600, estado: "rejected" }),
      entreno({ disciplina: "carrera", durationS: 900, estado: "accepted" }),
    ]);
    expect(m.get("s1")!.por_disciplina.carrera).toMatchObject({ planned_duration_s: 900, planned_sessions_count: 1 });
  });
});

describe("sesiones compuestas y fuerza", () => {
  it("una sesión compuesta reparte los segmentos por su disciplina y cuenta una sesión", () => {
    const bloque = (disc: string, zona: string) =>
      ({ id: n++, description: "b", structure: null, block: { id: n++, disc_code: disc, zone_code: zona, target_duration_seconds: null, target_volume_meters: null } }) as unknown as WorkoutSummary;
    const session: SessionSummary = {
      id: "x",
      name: "Brick",
      notes: null,
      total_duration_estimate_s: null,
      discipline: { id: 2, code: "ciclismo", name: "Ciclismo" },
      segments: [
        // Un calentamiento Z1 propio: la rampa no añade su piso automático.
        { id: "0", position: 0, segment_kind: "warmup", workout: bloque("ciclismo", "Z1"), custom_description: null, duration_seconds: 600, volume_meters: null, notes: null, discipline_code: null },
        { id: "1", position: 0, segment_kind: "main", workout: bloque("ciclismo", "Z2"), custom_description: null, duration_seconds: 3600, volume_meters: null, notes: null, discipline_code: "ciclismo" },
        { id: "2", position: 1, segment_kind: "main", workout: bloque("carrera", "Z2"), custom_description: null, duration_seconds: 1200, volume_meters: null, notes: null, discipline_code: "carrera" },
      ],
    };
    const brick = { ...entreno({ disciplina: "ciclismo" }), workout: null, session };
    const s = planPuestoPorSemana([brick]).get("s1")!;
    expect(s.por_disciplina.ciclismo).toEqual({ planned_distance_m: null, planned_duration_s: 4200, planned_sessions_count: 1 });
    expect(s.por_disciplina.carrera).toEqual({ planned_distance_m: null, planned_duration_s: 1200, planned_sessions_count: 0 });
    // Una sola sesión, en la zona de su segmento más largo.
    expect(s.por_zona.Z2!.sessions_by_discipline).toEqual({ ciclismo: 1 });
    expect(s.por_zona.Z1!.sessions_by_discipline).toEqual({});
    expect(s.por_zona.Z1!.minutes_by_discipline).toEqual({ ciclismo: 10 });
    expect(s.por_zona.Z2!.minutes_by_discipline).toEqual({ ciclismo: 60, carrera: 20 });
  });

  it("la fuerza cuenta como sesión de gimnasio, sin horas ni zona", () => {
    const fuerza = { ...entreno({ disciplina: "carrera" }), workout: null, custom_description: "4 x 6 (sentadilla) ~80% 1RM. R:2'", planned_duration_s: 2700 };
    const s = planPuestoPorSemana([fuerza, { ...fuerza, id: "otra" }]).get("s1")!;
    expect(s.por_disciplina.gimnasio).toEqual({ planned_distance_m: null, planned_duration_s: null, planned_sessions_count: 2 });
    expect(s.por_zona).toEqual({});
  });
});
