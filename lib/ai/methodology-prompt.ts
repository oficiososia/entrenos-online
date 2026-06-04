/**
 * Pure string-builder for the methodology prompt section.
 *
 * No server-only import — fully testable in unit environments.
 * Re-exported from methodology-context.ts for backwards compatibility.
 */

export interface MethodologyPhaseContext {
  phase_focus: string;
  ai_guidance: string;
  weekly_pattern: string;
  warnings: string[];
  tss_weekly_min: number | null;
  tss_weekly_max: number | null;
}

export interface MethodologyAiContext {
  methodology_code: string;
  methodology_name: string;
  ai_system_instructions: string;
  phases: Record<
    "base" | "build" | "peak" | "race",
    MethodologyPhaseContext
  >;
}

export function buildMethodologyPromptSection(
  ctx: MethodologyAiContext,
): string {
  const phaseLines = (["base", "build", "peak", "race"] as const).flatMap(
    (p) => [
      `\n#### ${p.toUpperCase()}`,
      `Foco: ${ctx.phases[p].phase_focus}`,
      `Patrón semanal: ${ctx.phases[p].weekly_pattern}`,
      `TSS objetivo: ${ctx.phases[p].tss_weekly_min ?? "?"}–${ctx.phases[p].tss_weekly_max ?? "?"}`,
      `Guidance IA: ${ctx.phases[p].ai_guidance}`,
      ctx.phases[p].warnings.length > 0
        ? `Warnings:\n${ctx.phases[p].warnings.map((w) => `- ${w}`).join("\n")}`
        : "",
    ],
  );

  return [
    `\n## METODOLOGÍA ACTIVA: ${ctx.methodology_name}`,
    ``,
    ctx.ai_system_instructions,
    ``,
    `### GUIDANCE POR FASE`,
    ...phaseLines,
  ]
    .filter((line) => line !== undefined)
    .join("\n");
}
