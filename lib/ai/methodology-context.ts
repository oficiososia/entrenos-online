import "server-only";

import { createClient } from "@/lib/supabase/server";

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

function emptyPhase(): MethodologyPhaseContext {
  return {
    phase_focus: "",
    ai_guidance: "",
    weekly_pattern: "",
    warnings: [],
    tss_weekly_min: null,
    tss_weekly_max: null,
  };
}

export async function fetchMethodologyAiContextByPeriodizationId(
  periodizationId: string,
): Promise<MethodologyAiContext | null> {
  const supabase = await createClient();

  // 1. periodization → methodology_id + methodology data
  const { data: period } = await supabase
    .from("periodizations")
    .select(
      "methodology_id, training_methodologies ( code, name, ai_system_instructions )",
    )
    .eq("id", periodizationId)
    .maybeSingle();

  if (!period?.methodology_id || !period.training_methodologies) return null;

  // 2. phase guidances for this methodology
  const { data: guidances } = await supabase
    .from("methodology_phase_guidance")
    .select(
      "phase_code, phase_focus, ai_guidance, weekly_pattern, warnings, tss_weekly_min, tss_weekly_max",
    )
    .eq("methodology_id", period.methodology_id);

  const tm = period.training_methodologies as unknown as {
    code: string;
    name: string;
    ai_system_instructions: string;
  };

  const phases: MethodologyAiContext["phases"] = {
    base: emptyPhase(),
    build: emptyPhase(),
    peak: emptyPhase(),
    race: emptyPhase(),
  };

  for (const g of guidances ?? []) {
    const code = g.phase_code as "base" | "build" | "peak" | "race";
    if (code === "base" || code === "build" || code === "peak" || code === "race") {
      phases[code] = {
        phase_focus: g.phase_focus ?? "",
        ai_guidance: g.ai_guidance ?? "",
        weekly_pattern: g.weekly_pattern ?? "",
        warnings: (g.warnings as string[]) ?? [],
        tss_weekly_min: g.tss_weekly_min ?? null,
        tss_weekly_max: g.tss_weekly_max ?? null,
      };
    }
  }

  return {
    methodology_code: tm.code,
    methodology_name: tm.name,
    ai_system_instructions: tm.ai_system_instructions,
    phases,
  };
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
