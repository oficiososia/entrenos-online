/**
 * prompts/macro.ts — System/user prompt builders + output schema for macro mode.
 *
 * The macro LLM call receives the deterministic plan (mesocycles + week slots +
 * TSS inverse) and produces ONLY a text rationale. It never modifies dates or TSS.
 */

import { z } from "zod";
import { escapeForPrompt } from "@/lib/orchestrator/prompt-sanitize";

// ---------------------------------------------------------------------------
// Output schema
// ---------------------------------------------------------------------------

export const MacroRationaleSchema = z.object({
  rationale: z
    .string()
    .min(20)
    .max(800)
    .describe(
      "Explicación en español del plan macro: por qué se eligieron estas fases, " +
        "cómo se distribuye la carga y qué riesgos existen.",
    ),
  phase_notes: z
    .array(
      z.object({
        mesocycle_index: z
          .number()
          .int()
          .describe("Índice 0-based del mesociclo en el array p_mesocycles."),
        note: z
          .string()
          .max(300)
          .describe("Observación específica sobre este mesociclo."),
      }),
    )
    .nullable()
    .describe("Notas opcionales por mesociclo (máx. una por mesociclo). Usa null si no hay notas."),
});

export type MacroRationale = z.infer<typeof MacroRationaleSchema>;

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------

/**
 * Returns the system prompt for the macro LLM call.
 * Does NOT accept PII — no athlete name, no personal details.
 */
export function buildSystemPrompt(): string {
  return `Eres un entrenador de triatlón experto en periodización a largo plazo (macrociclos).

Tu única tarea en esta llamada es producir un RATIONALE textual que explique \
por qué el plan de mesociclos generado algorítmicamente tiene sentido para \
este atleta. Responde SIEMPRE en español.

REGLAS ESTRICTAS:
- Nunca calculas TSS, fechas ni multiplificadores de intensidad — esos valores \
ya vienen calculados de forma determinista y son fijos.
- Nunca sugieres cambios estructurales al plan; sólo lo explicas.
- No incluyes nombres propios, emails ni ningún dato personal del atleta.
- El campo \`rationale\` debe tener entre 20 y 800 caracteres.
- Si añades \`phase_notes\`, cada nota debe ser concisa (máx. 300 caracteres).
- Tono profesional, orientado al coach. Sin emojis.
- FASE MANTENIMIENTO (Friel ATP): si el plan incluye mesociclos de fase \
"maintenance", recuerda al coach que la doctrina exige ≥1 sesión de alta \
intensidad por semana para conservar las adaptaciones neuromusculares, \
aunque el volumen total sea reducido.`;
}

// ---------------------------------------------------------------------------
// User prompt
// ---------------------------------------------------------------------------

export interface MacroUserPromptArgs {
  /** Athlete context (no PII — only training metrics). */
  athlete: {
    level_n: number;
    ctl_actual: number;
    ctl_objetivo: number;
  };
  /** Methodology name. */
  methodology: string;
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
  /**
   * Free-text note from the coach (periodizations.notes or dialog notes field).
   * Injected into the prompt so the AI considers individual athlete context.
   */
  coach_note?: string;
  /** Result from computeTssInverse. */
  tssInverse: {
    tss_semanal_promedio: number;
    ramp_rate_diario: number;
    is_safe: boolean;
    warning?: string;
  };
  /** Mesocycles determined by the planning algorithm. */
  mesocycles: Array<{
    order_index: number;
    phase_label: string;
    loading_pattern: string;
    start_date: string;
    end_date: string;
    duration_weeks: number;
  }>;
  /** Week slots per mesocycle (flat array with meso index). */
  weekSlots: Array<{
    mesocycle_index: number;
    week_number: number;
    type: "CARGA" | "IMPACTO" | "REC";
    intensity_multiplier: number;
    target_tss: number;
  }>;
  /** Primary goal events (no PII — only distance + date + priority). */
  goalEvents: Array<{
    event_date: string;
    priority: "A" | "B" | "C";
    distance: string;
  }>;
}

export function buildUserPrompt(args: MacroUserPromptArgs): string {
  const {
    athlete,
    methodology,
    methodology_description,
    methodology_overrides,
    coach_note,
    tssInverse,
    mesocycles,
    weekSlots,
    goalEvents,
  } = args;

  const mesocyclesSection = mesocycles
    .map(
      (m) =>
        `  - Mesociclo ${m.order_index + 1} (${m.phase_label}): ` +
        `${m.start_date} → ${m.end_date} (${m.duration_weeks} sem), ` +
        `patrón: ${m.loading_pattern}`,
    )
    .join("\n");

  const weekSlotsSection = weekSlots
    .map(
      (w) =>
        `  - Meso ${w.mesocycle_index + 1} / Sem ${w.week_number}: ` +
        `${w.type} x${w.intensity_multiplier} → ${w.target_tss} TSS`,
    )
    .join("\n");

  const eventsSection = goalEvents
    .map(
      (e, i) =>
        `  ${i + 1}. ${e.event_date} — ${e.distance} (prioridad ${e.priority})`,
    )
    .join("\n");

  const tssWarning = tssInverse.warning
    ? `\n  AVISO: ${tssInverse.warning}`
    : "";

  // Build optional coach instructions section (Mode B or C).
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

  const coachNoteSection = coach_note
    ? `\n## Nota del entrenador sobre esta periodización\n${escapeForPrompt(coach_note)}\n`
    : "";

  return `## Contexto del atleta
- Nivel: N${athlete.level_n}
- CTL actual: ${athlete.ctl_actual}  →  CTL objetivo: ${athlete.ctl_objetivo}
- Metodología: ${methodology}

## Eventos objetivo
${eventsSection}

## TSS calculado (determinista)
- TSS semanal promedio: ${tssInverse.tss_semanal_promedio}
- Ramp rate diario: ${tssInverse.ramp_rate_diario}
- Es seguro: ${tssInverse.is_safe ? "sí" : "NO — ramp rate excesivo"}${tssWarning}

## Mesociclos planificados
${mesocyclesSection}

## Distribución semanal de carga
${weekSlotsSection}

## Tarea
Produce el campo \`rationale\` explicando en 2-4 frases por qué este plan \
tiene sentido para este perfil de atleta y cómo encajan los mesociclos con \
los eventos objetivo. Opcionalmente, añade \`phase_notes\` con observaciones \
específicas si algún mesociclo merece atención especial (p.ej. ramp rate \
límite, transición corta, poca semana de recuperación).${coachNoteSection}${coachInstructionsSection}`;
}
