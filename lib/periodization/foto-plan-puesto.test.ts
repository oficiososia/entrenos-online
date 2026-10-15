/**
 * «La foto sale de lo que has puesto»: las filas PLAN de la Foto de solo
 * lectura, contadas desde las asignaciones del calendario. Lo que se
 * comprueba: sesiones, segundos, metros y zonas por semana; que el nado (por
 * metros) no inventa horas ni la bici por tiempo kilómetros; que las
 * propuestas sin aceptar no cuentan; y que la fuerza del motor cuenta como
 * sesión de gimnasio.
 */
import { describe, expect, it } from "vitest";

import { planPuestoPorSemana, type AsignacionPuesta } from "./foto-plan-puesto";

const ZONAS: Record<number, string> = { 1: "Z1", 2: "Z2", 4: "Z4" };
const zonaDe = (id: number) => ZONAS[id] ?? null;

/** Un entreno directo del catálogo. */
function entreno(p: {
  semana?: string;
  disciplina: string;
  zoneId?: number;
  structure?: unknown;
  durationS?: number | null;
  volumeM?: number | null;
  planS?: number | null;
  estado?: string | null;
}): AsignacionPuesta {
  return {
    microcycle_id: p.semana ?? "s1",
    planned_duration_s: p.planS ?? null,
    generated_status: p.estado ?? null,
    workouts: {
      structure: p.structure ?? null,
      workout_blocks: {
        structure: null,
        zone_id: p.zoneId ?? null,
        target_duration_seconds: p.durationS ?? null,
        target_volume_meters: p.volumeM ?? null,
        disciplines: { code: p.disciplina },
      },
    },
  };
}

describe("lo puesto en una semana", () => {
  it("suma sesiones y segundos por disciplina y cuenta cada sesión en su zona", () => {
    const m = planPuestoPorSemana(
      [
        entreno({ disciplina: "ciclismo", zoneId: 2, durationS: 3600 }),
        entreno({ disciplina: "ciclismo", zoneId: 4, durationS: 2700 }),
        entreno({ disciplina: "carrera", zoneId: 2, durationS: 2400 }),
      ],
      zonaDe,
    );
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
    const s = planPuestoPorSemana([entreno({ disciplina: "carrera", zoneId: 2, durationS: 3600, planS: 5400 })], zonaDe).get("s1")!;
    expect(s.por_disciplina.carrera!.planned_duration_s).toBe(5400);
  });

  it("las semanas van por separado", () => {
    const m = planPuestoPorSemana([entreno({ semana: "s1", disciplina: "carrera", durationS: 600 }), entreno({ semana: "s2", disciplina: "carrera", durationS: 900 })], zonaDe);
    expect(m.get("s1")!.por_disciplina.carrera!.planned_duration_s).toBe(600);
    expect(m.get("s2")!.por_disciplina.carrera!.planned_duration_s).toBe(900);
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
    const s = planPuestoPorSemana([entreno({ disciplina: "ciclismo", zoneId: 4, structure })], zonaDe).get("s1")!;
    // 3000 s en total, sacados de la estructura (el bloque no trae duración).
    expect(s.por_disciplina.ciclismo!.planned_duration_s).toBe(3000);
    expect(s.por_zona.Z1!.minutes_by_discipline).toEqual({ ciclismo: 20 });
    expect(s.por_zona.Z4!.minutes_by_discipline).toEqual({ ciclismo: 30 });
    expect(s.por_zona.Z4!.sessions_by_discipline).toEqual({ ciclismo: 1 });
    expect(s.por_zona.Z1!.sessions_by_discipline).toEqual({});
  });

  it("sin zona en el bloque, la sesión cuenta en la zona que más dosis tiene", () => {
    const structure = { version: 1, steps: [{ type: "interval", duration_s: 600, target: { zone: "Z1" } }, { type: "interval", duration_s: 1200, target: { zone: "Z2" } }] };
    const s = planPuestoPorSemana([entreno({ disciplina: "carrera", structure })], zonaDe).get("s1")!;
    expect(s.por_zona.Z2!.sessions_by_discipline).toEqual({ carrera: 1 });
  });
});

describe("no inventar medidas", () => {
  it("el nado por metros suma metros y sesiones, y ninguna hora", () => {
    const structure = { version: 1, steps: [{ type: "interval", distance_m: 400, target: { zone: "Z2" } }, { type: "interval", distance_m: 800, target: { zone: "Z4" } }] };
    const s = planPuestoPorSemana([entreno({ disciplina: "natacion", zoneId: 4, structure }), entreno({ disciplina: "natacion", zoneId: 2, volumeM: 2500 })], zonaDe).get("s1")!;
    expect(s.por_disciplina.natacion).toEqual({ planned_distance_m: 1200 + 2500, planned_duration_s: null, planned_sessions_count: 2 });
    // Sin tiempo no hay minutos por zona, pero las sesiones sí cuentan.
    expect(s.por_zona.Z4!.sessions_by_discipline).toEqual({ natacion: 1 });
    expect(s.por_zona.Z4?.minutes_by_discipline ?? {}).toEqual({});
  });

  it("la bici por tiempo no inventa kilómetros", () => {
    const s = planPuestoPorSemana([entreno({ disciplina: "ciclismo", zoneId: 2, durationS: 3600 })], zonaDe).get("s1")!;
    expect(s.por_disciplina.ciclismo!.planned_distance_m).toBeNull();
  });

  it("un entreno de una disciplina sin bloque ni sesión no cuenta", () => {
    const m = planPuestoPorSemana([{ microcycle_id: "s1", custom_description: "Descanso activo" }], zonaDe);
    expect(m.size).toBe(0);
  });
});

describe("lo que no está puesto", () => {
  it("las propuestas de IA sin aceptar o rechazadas no cuentan; las aceptadas sí", () => {
    const m = planPuestoPorSemana(
      [
        entreno({ disciplina: "carrera", durationS: 600, estado: "pending" }),
        entreno({ disciplina: "carrera", durationS: 600, estado: "rejected" }),
        entreno({ disciplina: "carrera", durationS: 900, estado: "accepted" }),
      ],
      zonaDe,
    );
    expect(m.get("s1")!.por_disciplina.carrera).toMatchObject({ planned_duration_s: 900, planned_sessions_count: 1 });
  });
});

describe("sesiones compuestas y fuerza", () => {
  it("una sesión compuesta reparte los segmentos por su disciplina y cuenta una sesión", () => {
    const brick: AsignacionPuesta = {
      microcycle_id: "s1",
      session_id: "x",
      workout_sessions: {
        disciplines: { code: "ciclismo" },
        session_segments: [
          { duration_seconds: 3600, volume_meters: null, disciplines: { code: "ciclismo" }, workouts: { workout_blocks: { zone_id: 2 } } },
          { duration_seconds: 1200, volume_meters: null, disciplines: { code: "carrera" }, workouts: { workout_blocks: { zone_id: 4 } } },
        ],
      },
    };
    const s = planPuestoPorSemana([brick], zonaDe).get("s1")!;
    expect(s.por_disciplina.ciclismo).toEqual({ planned_distance_m: null, planned_duration_s: 3600, planned_sessions_count: 1 });
    expect(s.por_disciplina.carrera).toEqual({ planned_distance_m: null, planned_duration_s: 1200, planned_sessions_count: 0 });
    // Una sola sesión, en la zona de su segmento más largo.
    expect(s.por_zona.Z2!.sessions_by_discipline).toEqual({ ciclismo: 1 });
    expect(s.por_zona.Z4!.sessions_by_discipline).toEqual({});
    expect(s.por_zona.Z4!.minutes_by_discipline).toEqual({ carrera: 20 });
  });

  it("la fuerza que siembra el motor cuenta como sesión de gimnasio, sin horas ni zona", () => {
    const fuerza: AsignacionPuesta = { microcycle_id: "s1", workout_id: null, session_id: null, custom_description: "4 x 6 (sentadilla) ~80% 1RM. R:2'" };
    const s = planPuestoPorSemana([fuerza, fuerza], zonaDe).get("s1")!;
    expect(s.por_disciplina.gimnasio).toEqual({ planned_distance_m: null, planned_duration_s: null, planned_sessions_count: 2 });
    expect(s.por_zona).toEqual({});
  });
});
