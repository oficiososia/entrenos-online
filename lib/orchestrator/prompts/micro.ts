/**
 * prompts/micro.ts — System/user prompt builders + output schema for micro mode.
 *
 * The micro LLM call is the most important: it selects workouts from the
 * candidate list and assigns them to days in the week.
 *
 * MicroPlanSchema lives HERE (not in types.ts) per spec D4.3 Task G.
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// Output schema
// ---------------------------------------------------------------------------

export const MicroPlanSchema = z.object({
  assignments: z
    .array(
      z.object({
        scheduled_date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato YYYY-MM-DD requerido")
          .describe("Fecha programada (YYYY-MM-DD)."),
        workout_id: z
          .number()
          .int()
          .positive()
          .describe("ID del workout del catálogo — debe existir en candidate_workouts."),
        planned_tss: z
          .number()
          .min(1)
          .max(500)
          .describe("TSS planificado para esta sesión."),
      }),
    )
    .min(1)
    .max(7)
    .describe("Sesiones seleccionadas para la semana (mínimo 1, máximo 7)."),
  rationale: z
    .string()
    .min(10)
    .max(600)
    .describe(
      "Explicación en español de 2-3 frases de por qué se eligieron estos workouts " +
        "y cómo se distribuyen en la semana.",
    ),
});

export type MicroPlan = z.infer<typeof MicroPlanSchema>;

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------

/**
 * @param methodology - Methodology name (e.g. "polarizado", "umbral", "piramidal").
 * @param weekType    - Week type: "CARGA" | "IMPACTO" | "REC".
 */
export function buildSystemPrompt(
  methodology: string,
  weekType: "CARGA" | "IMPACTO" | "REC",
): string {
  const maxHighIntensity =
    weekType === "CARGA"
      ? "2"
      : weekType === "IMPACTO"
        ? "3"
        : "0";

  return `Eres un entrenador de triatlón experto en metodología ${methodology}.
Tu tarea: seleccionar de la lista de workouts candidatos los que mejor componen \
la semana de tipo ${weekType} para este atleta.

REGLAS (no negociables):
1. SOLO puedes escoger workouts de la lista \`candidate_workouts\`. No inventes IDs.
2. El TSS total de los workouts seleccionados debe quedar entre target_tss×0.85 y target_tss×1.10.
3. Máximo ${maxHighIntensity} sesiones de alta intensidad (Z4+) en una semana ${weekType}${weekType === "REC" ? " — en semanas REC NO hay sesiones de alta intensidad, solo recuperación activa" : ""}.
4. Distribuye las disciplinas según zone_distribution de la metodología.
5. No asignes dos sesiones el mismo día de la semana.
6. Responde en español en el campo rationale (2-3 frases).
7. Selecciona entre 3 y 6 sesiones (no más, no menos).`;
}

// ---------------------------------------------------------------------------
// User prompt
// ---------------------------------------------------------------------------

export interface CandidateWorkout {
  workout_id: number;
  name: string;
  discipline_code: string;
  zone_code: string;
  tss_estimate: number;
  level_n: number;
}

export interface MicroUserPromptArgs {
  athlete_level_n: number;
  ctl_actual: number;
  methodology_name: string;
  zone_distribution: Record<string, number>;
  week_start: string;
  week_end: string;
  week_type: "CARGA" | "IMPACTO" | "REC";
  intensity_multiplier: number;
  target_tss: number;
  candidate_workouts: CandidateWorkout[];
}

export function buildUserPrompt(args: MicroUserPromptArgs): string {
  const {
    athlete_level_n,
    ctl_actual,
    methodology_name,
    zone_distribution,
    week_start,
    week_end,
    week_type,
    intensity_multiplier,
    target_tss,
    candidate_workouts,
  } = args;

  // Format zone_distribution for readability
  const zoneDistStr = Object.entries(zone_distribution)
    .map(([zone, pct]) => `${zone}: ${(pct * 100).toFixed(0)}%`)
    .join(", ");

  // Include ALL workout_ids explicitly as an anti-hallucination anchor
  const validIds = candidate_workouts
    .map((w) => w.workout_id)
    .join(", ");

  const workoutsJson = JSON.stringify(
    candidate_workouts.map((w) => ({
      workout_id: w.workout_id,
      name: w.name,
      discipline: w.discipline_code,
      zone: w.zone_code,
      tss_estimate: w.tss_estimate,
      level_n: w.level_n,
    })),
    null,
    2,
  );

  return `## Atleta
- Nivel: N${athlete_level_n}, CTL actual: ${ctl_actual}
- Metodología: ${methodology_name} — distribución objetivo: ${zoneDistStr}

## Microciclo
- Semana del ${week_start} al ${week_end}
- Tipo: ${week_type} (multiplicador intensidad: ${intensity_multiplier})
- Target TSS: ${target_tss}

## Workouts candidatos (${candidate_workouts.length} opciones)
IDs válidos: [${validIds}]

\`\`\`json
${workoutsJson}
\`\`\`

## Tarea
Selecciona 3-6 sesiones de la lista anterior. Usa SOLO los workout_id de la lista \
[${validIds}] — cualquier otro ID es inválido.

Devuelve assignments[] con:
  - scheduled_date (YYYY-MM-DD, dentro del rango ${week_start}–${week_end})
  - workout_id (int, DEBE estar en [${validIds}])
  - planned_tss (number, 1–500)

El TSS total debe quedar entre ${Math.round(target_tss * 0.85)} y ${Math.round(target_tss * 1.1)}.`;
}
