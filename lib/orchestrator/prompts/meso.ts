/**
 * prompts/meso.ts — System/user prompt builders + output schema for meso mode.
 *
 * The meso LLM call receives the computed week slots for a mesocycle and
 * produces ONLY a rationale explaining why the pattern fits the methodology.
 */

import { z } from "zod";
import { escapeForPrompt } from "@/lib/orchestrator/prompt-sanitize";

// ---------------------------------------------------------------------------
// Output schema
// ---------------------------------------------------------------------------

export const MesoRationaleSchema = z.object({
  rationale: z
    .string()
    .min(20)
    .max(600)
    .describe(
      "Explicación en español de por qué el patrón de semanas de este mesociclo " +
        "encaja con la metodología y el nivel del atleta.",
    ),
});

export type MesoRationale = z.infer<typeof MesoRationaleSchema>;

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------

/**
 * @param weekType - The dominant week type in this mesocycle
 *   (e.g. "CARGA", "IMPACTO", "REC") for context.
 */
export function buildSystemPrompt(weekType: string): string {
  return `Eres un entrenador de triatlón experto en periodización por mesociclos.

Tu tarea: producir un rationale breve que explique por qué el patrón de semanas \
de este mesociclo encaja con la metodología de entrenamiento del atleta.

Contexto: la semana dominante de este mesociclo es de tipo ${weekType}.

REGLAS ESTRICTAS:
- Nunca modificas fechas, TSS ni multiplicadores — son fijos y deterministas.
- Solo produces texto explicativo (campo \`rationale\`).
- Responde siempre en español. Tono profesional, sin emojis.
- El rationale debe tener entre 20 y 600 caracteres.`;
}

// ---------------------------------------------------------------------------
// User prompt
// ---------------------------------------------------------------------------

export interface MesoUserPromptArgs {
  mesocycle: {
    phase_label: string;
    loading_pattern: string;
    start_date: string;
    end_date: string;
    duration_weeks: number;
  };
  periodization: {
    name: string;
    start_date: string;
    end_date: string;
  };
  weekSlots: Array<{
    week_number: number;
    type: "CARGA" | "IMPACTO" | "REC";
    intensity_multiplier: number;
    target_tss: number;
  }>;
  tssWeeklyAvg: number;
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

export function buildUserPrompt(args: MesoUserPromptArgs): string {
  const {
    mesocycle,
    periodization,
    weekSlots,
    tssWeeklyAvg,
    methodology_description,
    methodology_overrides,
  } = args;

  const slotsSection = weekSlots
    .map(
      (w) =>
        `  - Sem ${w.week_number}: ${w.type} (x${w.intensity_multiplier}) → ${w.target_tss} TSS`,
    )
    .join("\n");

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

  return `## Periodización
- Nombre: ${periodization.name}
- Rango total: ${periodization.start_date} → ${periodization.end_date}

## Mesociclo
- Fase: ${mesocycle.phase_label}
- Patrón de carga: ${mesocycle.loading_pattern}
- Rango: ${mesocycle.start_date} → ${mesocycle.end_date} (${mesocycle.duration_weeks} semanas)
- TSS semanal promedio: ${tssWeeklyAvg}

## Distribución de semanas
${slotsSection}

## Tarea
Explica en 2-3 frases por qué este patrón de semanas (${mesocycle.loading_pattern}) \
es adecuado para la fase ${mesocycle.phase_label} de este mesociclo y cómo \
encaja la distribución CARGA/IMPACTO/REC con el TSS objetivo.${coachInstructionsSection}`;
}
