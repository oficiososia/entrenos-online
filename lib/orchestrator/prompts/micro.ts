/**
 * prompts/micro.ts — System/user prompt builders + output schema for micro mode.
 *
 * The micro LLM call is the most important: it selects workouts from the
 * candidate list and assigns them to days in the week.
 *
 * MicroPlanSchema lives HERE (not in types.ts) per spec D4.3 Task G.
 */

import { z } from "zod";
import { escapeForPrompt } from "@/lib/orchestrator/prompt-sanitize";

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
    .max(14)
    .describe("Sesiones seleccionadas para la semana (mínimo 1, máximo 14). En triatlón es normal 2 sesiones/día (ej. natación AM + bici PM)."),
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
  // REC conserva el MISMO tope de calidad que una semana de carga (2). Doctrina
  // MEDIDA sobre 2 años del entrenador (P8, docs/specs/importacion-historico-
  // coach/metodologia-destilada.md): en descarga el nº de sesiones de calidad se
  // mantiene (×0,94-1,04) y en 10 de 11 semanas sigue prescribiendo Z4+. Lo que
  // se recorta es el volumen AERÓBICO. Antes esto era "0" y contradecía al motor
  // determinista (foto-fill.ts), que ahora sí conserva la calidad en REC.
  const maxHighIntensity =
    weekType === "CARGA"
      ? "2"
      : weekType === "IMPACTO"
        ? "3"
        : "2";

  const sessionCountRule =
    weekType === "REC"
      ? "Máximo 4 sesiones. El recorte de una semana REC es de VOLUMEN AERÓBICO (menos rodaje, sesiones más cortas: las sesiones fáciles ≤ 60 TSS), NO de intensidad: CONSERVA 1-2 sesiones de calidad (Z4+). Una descarga no es una semana sin intensidad."
      : weekType === "IMPACTO"
        ? "6 a 11 sesiones (triatlón puede tener 2 sesiones/día). Incluye 2-3 sesiones de alta calidad (Z4+). Balance polarizado según metodología."
        : "5 a 9 sesiones (triatlón puede tener 2 sesiones/día). Balance polarizado según metodología.";

  return `Eres un entrenador de triatlón experto en metodología ${methodology}.
Tu tarea: seleccionar de la lista de workouts candidatos los que mejor componen \
la semana de tipo ${weekType} para este atleta.

REGLA DURA — TSS TOTAL DE LA SEMANA según week_type:
- CARGA:   target_tss × [0.85, 1.10]  (rango aceptable)
- IMPACTO: target_tss × [0.95, 1.20]
- REC:     target_tss × [0.40, 0.65]  (≤65% — NUNCA más, es una semana de RECUPERACIÓN)
- AJUSTE:  target_tss × [0.70, 0.95]

El campo target_tss del usuario ya refleja el tipo de semana. Respétalo siempre.

TSS típico por sesión (orientativo, ajustar a la duración exacta):
- 30-45 min Z1-Z2:  20-40 TSS
- 45-75 min Z1-Z2:  40-65 TSS
- 45-60 min Z3-Z4:  50-80 TSS
- 60-75 min Z4-Z5:  70-110 TSS
- 60-90 min Z6+:    80-140 TSS
NUNCA propongas sesiones de <30 TSS — no son sesiones reales.

REGLAS POR TIPO DE SEMANA:
${sessionCountRule}

REGLAS GENERALES (no negociables):
1. SOLO puedes escoger workouts de la lista \`candidate_workouts\`. No inventes IDs.
2. El TSS total debe quedar dentro del rango aceptable para ${weekType} (ver tabla arriba).
3. Máximo ${maxHighIntensity} sesiones de alta intensidad (Z4+) en una semana ${weekType}${weekType === "REC" ? " — en una semana REC se recorta el volumen aeróbico, NO la intensidad: mantén el estímulo de calidad" : ""}.
4. Distribuye las disciplinas según zone_distribution de la metodología.
5. Dos sesiones el mismo día (doble) están PERMITIDAS para triatlón (ej. natación AM + bici PM). \
Reglas de secuenciación para doblas:
   a. NUNCA dos sesiones de alta intensidad (Z4+) el mismo día.
   b. Combina: calidad + fácil (Z1-Z2) o fácil + fácil.
   c. Respeta ≥48h entre sesiones de alta intensidad a lo largo de la semana.
   d. No pongas una sesión larga/brick el día previo a una sesión clave de calidad.
6. Responde en español en el campo rationale (2-3 frases).
7. Selecciona el número de sesiones indicado para el tipo ${weekType} (ver reglas por tipo arriba).`;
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
  /** null means CTL not available — prompt will advise conservative volume calibration. */
  ctl_actual: number | null;
  methodology_name: string;
  zone_distribution: Record<string, number>;
  week_start: string;
  week_end: string;
  week_type: "CARGA" | "IMPACTO" | "REC";
  intensity_multiplier: number;
  target_tss: number;
  candidate_workouts: CandidateWorkout[];
  /**
   * Free-text methodology description supplied by the coach (Mode B/C).
   * When present, appended as priority coach instructions.
   */
  methodology_description?: string;
  /**
   * Free-text overrides on top of a structured methodology (Mode C).
   * When present, appended as priority coach instructions.
   */
  methodology_overrides?: string;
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
    methodology_description,
    methodology_overrides,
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

  // Compute acceptable TSS range based on week_type
  const tssRanges: Record<"CARGA" | "IMPACTO" | "REC", [number, number]> = {
    CARGA:   [0.85, 1.10],
    IMPACTO: [0.95, 1.20],
    REC:     [0.40, 0.65],
  };
  const [tssLo, tssHi] = tssRanges[week_type];
  const tssMin = Math.round(target_tss * tssLo);
  const tssMax = Math.round(target_tss * tssHi);

  const recWarning =
    week_type === "REC"
      ? `\n⚠️  ESTO ES UNA SEMANA DE RECUPERACIÓN. El TSS máximo aceptable es ${tssMax}. NUNCA superes este límite.`
      : "";

  // Mode C (both present): concatenate description + overrides.
  let coachInstructionsSection = "";
  if (methodology_description && methodology_overrides) {
    const desc = escapeForPrompt(methodology_description);
    const overrides = escapeForPrompt(methodology_overrides);
    coachInstructionsSection = `\n## INSTRUCCIONES DEL COACH (prioritarias)\n${desc}\n\nOVERRIDES DEL COACH:\n${overrides}\n\nEstas instrucciones sobreescriben los defaults de la metodología base. Síguelas estrictamente.\n`;
  } else if (methodology_description) {
    coachInstructionsSection = `\n## INSTRUCCIONES DEL COACH (prioritarias)\n${escapeForPrompt(methodology_description)}\n\nEstas instrucciones sobreescriben los defaults de la metodología base. Síguelas estrictamente.\n`;
  } else if (methodology_overrides) {
    coachInstructionsSection = `\n## INSTRUCCIONES DEL COACH (prioritarias)\n${escapeForPrompt(methodology_overrides)}\n\nEstas instrucciones sobreescriben los defaults de la metodología base. Síguelas estrictamente.\n`;
  }

  return `## OBJETIVO DURO PARA ESTA SEMANA
- week_type: **${week_type}**
- target_tss: **${target_tss}**
- **rango aceptable de TSS total: ${tssMin}–${tssMax}**${recWarning}

## Atleta
- Nivel: N${athlete_level_n}, CTL actual: ${ctl_actual !== null ? ctl_actual : "no disponible — calibrar volumen conservador"}
- Metodología: ${methodology_name} — distribución objetivo: ${zoneDistStr}

## Microciclo
- Semana del ${week_start} al ${week_end}
- Tipo: ${week_type} (multiplicador intensidad: ${intensity_multiplier})
- Target TSS base: ${target_tss} → rango aceptable para ${week_type}: ${tssMin}–${tssMax}

## Workouts candidatos (${candidate_workouts.length} opciones)
IDs válidos: [${validIds}]

\`\`\`json
${workoutsJson}
\`\`\`

## Tarea
Selecciona sesiones de la lista anterior según las reglas del tipo ${week_type}. \
Usa SOLO los workout_id de la lista [${validIds}] — cualquier otro ID es inválido.

Devuelve assignments[] con:
  - scheduled_date (YYYY-MM-DD, dentro del rango ${week_start}–${week_end})
  - workout_id (int, DEBE estar en [${validIds}])
  - planned_tss (number, 1–500)

El TSS total DEBE quedar entre ${tssMin} y ${tssMax} (rango para ${week_type}).${coachInstructionsSection}`;
}
