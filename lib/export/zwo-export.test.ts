import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PeriodizationDetail } from "@/lib/periodization/queries";

const fetchPeriodizationById = vi.fn();

vi.mock("@/lib/periodization/queries", () => ({
  fetchPeriodizationById: (id: string) => fetchPeriodizationById(id),
}));

const { getMicrocycleZwoZip, getPeriodizationZwoZip } = await import(
  "@/lib/export/zwo-export"
);

/* -------------------------------------------------------------------------- */
/* Fixture                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Sesión sin `structure` en sus segmentos → el `.zwo` se degrada a `.txt`. Nos
 * vale: lo que se verifica aquí es la DISPOSICIÓN del zip (carpetas, nombres,
 * índice), que es idéntica para `.zwo` y `.txt`; la generación del XML ya está
 * cubierta en `lib/workouts/zwo.test.ts`.
 */
function makeAssignment(input: {
  id: string;
  microcycleId: string;
  date: string;
  name: string;
  disciplineCode: string;
}) {
  return {
    id: input.id,
    microcycle_id: input.microcycleId,
    scheduled_date: input.date,
    scheduled_time: null,
    workout_id: null,
    session_id: `sess-${input.id}`,
    custom_description: null,
    status: "planned",
    athlete_feedback: null,
    athlete_rpe: null,
    athlete_feeling: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    planned_tss: 60,
    workout: null,
    session: {
      id: `sess-${input.id}`,
      name: input.name,
      notes: "Cuidar la técnica.",
      total_duration_estimate_s: 3600,
      discipline: { id: 1, code: input.disciplineCode, name: input.disciplineCode },
      segments: [
        {
          segment_kind: "main",
          position: 1,
          custom_description: "40' continuo",
          duration_seconds: 2400,
          volume_meters: null,
          workout: null,
        },
      ],
    },
  };
}

/** Plan de 2 semanas: S01 empieza el lunes 2026-08-10, S02 el 2026-08-17. */
function makePeriodization(): PeriodizationDetail {
  return {
    id: "per-1",
    name: "Plan Media Valencia",
    start_date: "2026-08-10",
    end_date: "2026-08-23",
    notes: null,
    created_at: "2026-08-01T00:00:00Z",
    methodology_id: null,
    athlete: { id: "ath-1", name: "Atleta" },
    mesocycles: [
      {
        id: "meso-1",
        phase_id: 2,
        start_date: "2026-08-10",
        end_date: "2026-08-23",
        order_index: 1,
        notes: null,
        weekly_hours_target: null,
        coach_block_mode: null,
        phase: { id: 2, code: "build", name: "Build", order_index: 2, color_hex: "#000" },
        microcycles: [
          // A propósito EN ORDEN INVERSO: la numeración de semana la fija
          // `week_start`, no el orden en que llegan de la consulta.
          {
            id: "mc-2",
            week_start: "2026-08-17",
            intensity_target: null,
            notes: null,
            target_tss: null,
            microcycle_type: "REC",
            assignments: [
              makeAssignment({
                id: "a3",
                microcycleId: "mc-2",
                date: "2026-08-19",
                name: "Rodaje suave",
                disciplineCode: "carrera",
              }),
              makeAssignment({
                id: "a5",
                microcycleId: "mc-2",
                date: "2026-08-18",
                name: "Repetido en dos semanas",
                disciplineCode: "carrera",
              }),
            ],
          },
          {
            id: "mc-1",
            week_start: "2026-08-10",
            intensity_target: null,
            notes: null,
            target_tss: null,
            microcycle_type: "CARGA",
            assignments: [
              makeAssignment({
                id: "a1",
                microcycleId: "mc-1",
                date: "2026-08-10",
                name: "Series umbral",
                disciplineCode: "carrera",
              }),
              makeAssignment({
                id: "a2",
                microcycleId: "mc-1",
                date: "2026-08-12",
                name: "Técnica y palas",
                disciplineCode: "natacion",
              }),
              makeAssignment({
                id: "a4",
                microcycleId: "mc-1",
                date: "2026-08-11",
                name: "Repetido en dos semanas",
                disciplineCode: "carrera",
              }),
            ],
          },
        ],
      },
    ],
  } as unknown as PeriodizationDetail;
}

/** El zip va sin comprimir (método store): los nombres se leen tal cual. */
function zipText(zip: Uint8Array): string {
  return new TextDecoder().decode(zip);
}

beforeEach(() => {
  fetchPeriodizationById.mockReset();
  fetchPeriodizationById.mockResolvedValue(makePeriodization());
});

/* -------------------------------------------------------------------------- */
/* Plan completo                                                              */
/* -------------------------------------------------------------------------- */

describe("getPeriodizationZwoZip", () => {
  it("mete cada entreno en biblioteca/, sin semana ni día en el nombre", async () => {
    const result = await getPeriodizationZwoZip("per-1");
    expect(result).not.toBeNull();
    const text = zipText(result!.zip);

    expect(text).toContain("biblioteca/series-umbral.txt");
    expect(text).toContain("biblioteca/tecnica-y-palas.txt");
    expect(text).toContain("biblioteca/rodaje-suave.txt");
    // El día NO va en el nombre: el mismo entreno se usa en varias fechas.
    expect(text).not.toContain("S01-D1-lun");
  });

  it("un entreno repetido en dos semanas es UN solo fichero", async () => {
    // TrainingPeaks importa de uno en uno: lo que cuenta es cuántos ficheros
    // distintos hay, no cuántas sesiones tiene el plan.
    const result = await getPeriodizationZwoZip("per-1");
    const text = zipText(result!.zip);
    const path = "biblioteca/repetido-en-dos-semanas.txt";
    const total = text.split(path).length - 1;
    // El índice lo lista una vez por día (ahí sí queremos las dos).
    const enIndice = text.split(`,${path},`).length - 1;
    expect(enIndice).toBe(2);
    // Y como entrada del zip aparece exactamente una vez: cabecera local +
    // directorio central = 2 apariciones, no 2 por cada sesión que lo usa.
    expect(total - enIndice).toBe(2);
  });

  it("numera las semanas por week_start, no por el orden de la consulta", async () => {
    const result = await getPeriodizationZwoZip("per-1");
    const text = zipText(result!.zip);
    // mc-2 (17 ago) llega primero de la BD pero es la semana 2.
    expect(text).toContain("S02,3,mie,2026-08-19");
    expect(text).not.toContain("S01,3,mie,2026-08-19");
  });

  it("incluye _LEEME.txt y un _INDICE.csv con una fila por sesión", async () => {
    const result = await getPeriodizationZwoZip("per-1");
    const text = zipText(result!.zip);

    expect(text).toContain("_LEEME.txt");
    expect(text).toContain("_INDICE.csv");
    expect(text).toContain(
      "semana,dia,dia_semana,fecha,tipo_semana,fase,disciplina,sesion,fichero,formato",
    );
    // Fila completa: la fecha real y el tipo de semana no se pierden.
    expect(text).toContain("S01,1,lun,2026-08-10,CARGA,Build,Carrera,Series umbral,");
    expect(text).toContain("S02,3,mie,2026-08-19,REC,Build,Carrera,Rodaje suave,");
  });

  it("el léeme cuenta sesiones y entrenos distintos por separado", async () => {
    const result = await getPeriodizationZwoZip("per-1");
    expect(zipText(result!.zip)).toContain(
      "5 sesiones en 2 semanas, con 4 entrenos distintos",
    );
  });

  it("nombra el zip con el plan", async () => {
    const result = await getPeriodizationZwoZip("per-1");
    expect(result!.filename).toBe("entrenos-plan-plan-media-valencia.zip");
  });

  it("cuenta FICHEROS distintos, no sesiones", async () => {
    const result = await getPeriodizationZwoZip("per-1");
    // 5 sesiones, pero una está repetida → 4 ficheros.
    expect(result!.counts).toEqual({ zwo: 0, text: 4 });
  });

  it("devuelve null si la periodización no existe (o RLS la oculta)", async () => {
    fetchPeriodizationById.mockResolvedValue(null);
    expect(await getPeriodizationZwoZip("per-x")).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Una semana                                                                 */
/* -------------------------------------------------------------------------- */

describe("getMicrocycleZwoZip", () => {
  it("misma disposición que el plan, y el zip lleva la semana del plan", async () => {
    const result = await getMicrocycleZwoZip("per-1", "mc-2");
    const text = zipText(result!.zip);

    expect(text).toContain("biblioteca/rodaje-suave.txt");
    expect(result!.filename).toBe("entrenos-S02-2026-08-17.zip");
    expect(result!.counts).toEqual({ zwo: 0, text: 2 });
    // El índice conserva el número de semana DEL PLAN, no "semana 1".
    expect(text).toContain("S02,3,mie,2026-08-19");
  });

  it("devuelve null si el microciclo no es de esta periodización", async () => {
    expect(await getMicrocycleZwoZip("per-1", "mc-otro")).toBeNull();
  });
});
