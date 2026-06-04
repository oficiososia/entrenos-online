import "server-only";

import { createClient } from "@/lib/supabase/server";
import type {
  MethodologyPhaseContext,
  MethodologyAiContext,
} from "@/lib/ai/methodology-prompt";

export type { MethodologyPhaseContext, MethodologyAiContext } from "@/lib/ai/methodology-prompt";
export { buildMethodologyPromptSection } from "@/lib/ai/methodology-prompt";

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

