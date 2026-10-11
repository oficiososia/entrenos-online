/**
 * Carga el contexto de IA de la metodología de una periodización (fases y plantillas de zona) y reexporta
 * `buildMethodologyPromptSection` desde lib/ai/methodology-prompt.ts.
 * Lo llaman app/api/chat/route.ts, app/api/ai/generate-week-v2/route.ts, lib/ai/planning-agent-prompt.ts y lib/ai/tools.ts.
 */
import "server-only";

import { createClient } from "@/lib/supabase/server";
import type {
  MethodologyPhaseContext,
  MethodologyAiContext,
  AnyPhaseCode,
} from "@/lib/ai/methodology-prompt";

export type { MethodologyPhaseContext, MethodologyAiContext } from "@/lib/ai/methodology-prompt";
export { buildMethodologyPromptSection } from "@/lib/ai/methodology-prompt";

/**
 * All known phase codes — real 6-phase set + legacy 4-phase set.
 * Used to safely narrow the raw DB string to a known AnyPhaseCode.
 */
const KNOWN_PHASE_CODES = new Set<AnyPhaseCode>([
  // Real (canonical) codes — matching training_phases.code
  "base",
  "especifico",
  "pico",
  "descarga",
  "transicion",
  "mantenimiento",
  // Legacy codes (backward compat — kept until all consumers migrate)
  "build",
  "peak",
  "race",
]);

/**
 * Fetches AI context for a periodization's methodology.
 *
 * Returns phases keyed by both real codes (base, especifico, pico, descarga,
 * transicion, mantenimiento) and legacy codes (build, peak, race) — whatever
 * rows exist in the DB for this methodology.
 *
 * Missing phases are simply not included in the returned phases map. The
 * prompt builder (buildMethodologyPromptSection) renders whatever is present.
 *
 * Backward compat: callers that index ctx.phases["build"] etc. still work
 * because legacy rows are retained in the DB until a follow-up migration
 * removes them.
 */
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

  // 2. phase guidances for this methodology (all phase codes — real + legacy)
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

  // Build phases map — only include codes we recognise; skip unknown ones
  const phases: Partial<Record<AnyPhaseCode, MethodologyPhaseContext>> = {};

  for (const g of guidances ?? []) {
    const code = g.phase_code as AnyPhaseCode;
    if (KNOWN_PHASE_CODES.has(code)) {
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
