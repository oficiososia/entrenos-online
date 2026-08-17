import { describe, expect, it } from "vitest";

import {
  assignmentToIcuEvent,
  bulkEventsPath,
  externalIdOf,
  toIcuType,
  weekToIcuEvents,
} from "@/lib/publish/icu-payload";
import type { AssignmentRow } from "@/lib/periodization/queries";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

function makeAssignment(input: {
  id: string;
  date: string;
  disc?: string;
  zone?: string;
  obj?: string;
  description?: string;
  structure?: unknown;
  custom?: string | null;
  durationS?: number | null;
}): AssignmentRow {
  const base = {
    id: input.id,
    microcycle_id: "mc-1",
    scheduled_date: input.date,
    scheduled_time: null,
    workout_id: input.disc ? 1 : null,
    session_id: null,
    custom_description: input.custom ?? null,
    status: "planned",
    athlete_feedback: null,
    athlete_rpe: null,
    athlete_feeling: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    planned_tss: 50,
    session: null,
    workout: input.disc
      ? {
          id: 1,
          description: input.description ?? "",
          variation_index: 1,
          structure: input.structure ?? null,
          block: {
            id: 1,
            target_duration_seconds: input.durationS ?? null,
            target_volume_meters: null,
            progression_rules: null,
            default_warmup_session_id: null,
            default_cooldown_session_id: null,
            disc_code: input.disc,
            zone_code: input.zone ?? "Z2",
            obj_code: "",
            obj_name: input.obj ?? "Desarrollo",
            level_n: 8,
          },
        }
      : null,
  };
  return base as unknown as AssignmentRow;
}

const continuo = (zone: string, s: number) => ({
  version: 1,
  steps: [{ type: "interval", target: { zone }, duration_s: s }],
});

/* -------------------------------------------------------------------------- */

describe("toIcuType", () => {
  it("traduce nuestras disciplinas al vocabulario de intervals.icu", () => {
    expect(toIcuType("natacion")).toBe("Swim");
    expect(toIcuType("ciclismo")).toBe("Ride");
    expect(toIcuType("carrera")).toBe("Run");
  });

  it("un entreno sin disciplina va como Other, no como fuerza", () => {
    // No podemos AFIRMAR que un libre sea fuerza: en nuestro modelo no tiene
    // disciplina. Etiquetarlo de WeightTraining sería inventarse el dato.
    expect(toIcuType(null)).toBe("Other");
    expect(toIcuType("")).toBe("Other");
  });
});

describe("assignmentToIcuEvent", () => {
  it("adjunta el .zwo cuando hay estructura, y el texto siempre", () => {
    const event = assignmentToIcuEvent(
      makeAssignment({
        id: "a1",
        date: "2026-09-08",
        disc: "ciclismo",
        zone: "Z1",
        obj: "Activar y recuperar",
        description: "76' continuo Z1",
        structure: continuo("Z1", 4560),
        durationS: 4560,
      }),
    )!;

    expect(event.category).toBe("WORKOUT");
    expect(event.type).toBe("Ride");
    expect(event.start_date_local).toBe("2026-09-08T00:00:00");
    expect(event.name).toBe("Ciclismo · Activar y recuperar · 76' continuo Z1");
    expect(event.moving_time).toBe(4560);
    // La estructura, para el reloj.
    expect(event.filename).toMatch(/\.zwo$/);
    // Va en base64 porque es el campo que su API lee; en claro se traga la
    // peticion sin error y el entreno aterriza sin estructura.
    expect(event.file_contents_base64).toBeDefined();
    const decoded = Buffer.from(event.file_contents_base64!, "base64").toString("utf8");
    expect(decoded).toContain("<workout_file>");
    // Y el texto, para el atleta. Las dos mitades, no una u otra.
    expect(event.description).toContain("76' continuo Z1");
  });

  it("sin estructura va solo el texto (natación, fuerza, libres)", () => {
    const event = assignmentToIcuEvent(
      makeAssignment({
        id: "a2",
        date: "2026-09-10",
        custom: "3 x 8 (20) ~65% 1RM. R:1m30",
      }),
    )!;

    expect(event.type).toBe("Other");
    expect(event.file_contents_base64).toBeUndefined();
    expect(event.filename).toBeUndefined();
    expect(event.description).toContain("1RM");
    expect(event.name).toBe("3 x 8 (20) ~65% 1RM. R:1m30");
  });

  it("la natación cruza estructurada en su sintaxis, no como texto muerto", () => {
    // El .zwo no puede con natación. Su mini-lenguaje sí, y es lo único que
    // esta vía hace y TrainingPeaks no.
    const event = assignmentToIcuEvent(
      makeAssignment({
        id: "nado",
        date: "2026-09-08",
        disc: "natacion",
        zone: "Z4",
        obj: "Umbral",
        description: "4x100 c/1'30\"",
        structure: {
          version: 1,
          steps: [
            {
              type: "repeat",
              reps: 4,
              children: [
                { type: "interval", target: { zone: "Z4" }, distance_m: 100 },
                { type: "rest", duration_s: 20 },
              ],
            },
          ],
        },
      }),
    )!;

    expect(event.type).toBe("Swim");
    expect(event.file_contents_base64).toBeUndefined(); // no hay .zwo de natación
    expect(event.description).toContain("4x");
    expect(event.description).toContain("- 100 mtr 94-105% Pace");
    expect(event.description).toContain("- 20s");
  });

  it("la carrera por distancia también cruza (iba como texto en el .zwo)", () => {
    const event = assignmentToIcuEvent(
      makeAssignment({
        id: "series",
        date: "2026-09-12",
        disc: "carrera",
        zone: "Z3",
        obj: "Activar y recuperar",
        description: '24x800Z3 r=25"Z1',
        structure: {
          version: 1,
          steps: [
            {
              type: "repeat",
              reps: 24,
              children: [
                { type: "interval", target: { zone: "Z3" }, distance_m: 800 },
                { type: "rest", target: { zone: "Z1" }, duration_s: 25 },
              ],
            },
          ],
        },
      }),
    )!;

    expect(event.type).toBe("Run");
    expect(event.description).toContain("24x");
    expect(event.description).toContain("- 800 mtr 85-94% Pace");
  });

  it("el external_id es estable: republicar actualiza, no duplica", () => {
    const a = makeAssignment({ id: "abc-123", date: "2026-09-08", custom: "x" });
    expect(assignmentToIcuEvent(a)!.external_id).toBe("eo-abc-123");
    // Mismo assignment reeditado (otra fecha) → mismo id → upsert, no un
    // segundo evento en el calendario del atleta.
    const movido = makeAssignment({ id: "abc-123", date: "2026-09-11", custom: "x" });
    expect(assignmentToIcuEvent(movido)!.external_id).toBe("eo-abc-123");
    expect(externalIdOf("abc-123")).toBe("eo-abc-123");
  });

  it("no publica un evento vacío cuando no hay nada que decir", () => {
    const vacio = makeAssignment({ id: "a3", date: "2026-09-08" });
    expect(assignmentToIcuEvent(vacio)).toBeNull();
  });
});

describe("weekToIcuEvents", () => {
  it("ordena por fecha y descarta los huecos", () => {
    const events = weekToIcuEvents([
      makeAssignment({ id: "a3", date: "2026-09-12", custom: "tercero" }),
      makeAssignment({ id: "a1", date: "2026-09-08", custom: "primero" }),
      makeAssignment({ id: "vacio", date: "2026-09-09" }),
      makeAssignment({ id: "a2", date: "2026-09-10", custom: "segundo" }),
    ]);

    expect(events.map((e) => e.external_id)).toEqual(["eo-a1", "eo-a2", "eo-a3"]);
  });
});

describe("bulkEventsPath", () => {
  it("lleva los tres parámetros que exige su API", () => {
    const path = bulkEventsPath(0);
    expect(path).toBe(
      "/api/v1/athlete/0/events/bulk?upsert=true&upsertOnUid=false&updatePlanApplied=false",
    );
  });

  it("acepta el id de un atleta concreto (el coach publica para los suyos)", () => {
    expect(bulkEventsPath(2049151)).toContain("/athlete/2049151/events/bulk");
  });
});

/* -------------------------------------------------------------------------- */
/* El contexto de ejecución llega al reloj (2026-08-17)                        */
/* -------------------------------------------------------------------------- */

describe("assignmentToIcuEvent — el contexto del entrenador no se queda en BD", () => {
  it("natación por distancia: el contexto viaja dentro del texto del entreno", () => {
    // Natación va por el mini-lenguaje (el `.zwo` no puede con la piscina), y
    // ahí la `description` del evento ES el entreno: la prosa cede el sitio a
    // la estructura. Antes, con ella se iba el contexto — que es CÓMO se hace.
    const event = assignmentToIcuEvent(
      makeAssignment({
        id: "a-ctx",
        date: "2026-08-20",
        disc: "natacion",
        zone: "Z3",
        description: "8x100 Z3 c/1'40\" remadas/técnica/nado",
        structure: {
          version: 1,
          steps: [
            {
              type: "repeat",
              reps: 8,
              children: [
                { type: "interval", distance_m: 100, target: { zone: "Z3" }, send_off_s: 100 },
              ],
            },
          ],
        },
      }),
    );

    expect(event).not.toBeNull();
    expect(event!.description).toContain("remadas/técnica/nado");
    // Y la estructura sigue intacta: el contexto no ha desplazado ningún paso.
    expect(event!.description).toContain("8x");
    expect(event!.description).toContain("100 mtr");
  });

  it("un entreno sin contexto sale exactamente igual que antes", () => {
    const event = assignmentToIcuEvent(
      makeAssignment({
        id: "a-sin",
        date: "2026-08-21",
        disc: "natacion",
        zone: "Z3",
        description: "8x100 Z3",
        structure: {
          version: 1,
          steps: [
            {
              type: "repeat",
              reps: 8,
              children: [{ type: "interval", distance_m: 100, target: { zone: "Z3" } }],
            },
          ],
        },
      }),
    );
    expect(event!.description).toBe(["8x", "- 100 mtr 85-94% Pace"].join("\n"));
  });
});
