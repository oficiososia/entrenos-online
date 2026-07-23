"use server";

import { createClient } from "@/lib/supabase/server";
import { requireUser, getCurrentProfile } from "@/lib/auth";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ZoneTemplate {
  zone_code: string;
  target_pct: number;
}

export interface PhaseGuidance {
  phase_code: string;
  phase_focus: string;
  ai_guidance: string;
  weekly_pattern: string;
  warnings: string[];
  tss_weekly_min: number | null;
  tss_weekly_max: number | null;
  quality_sessions_per_week: number | null;
  deload_volume_reduction_pct: number | null;
  taper_strategy: string;
  continuity_target_by_zone: Record<string, number> | null;
  /** Zone distribution for this phase, sorted by zone_code */
  zones: ZoneTemplate[];
}

/**
 * Referencia LIGERA a un documento del RAG vinculado a esta metodología.
 * Solo metadatos (título, categoría, deporte) — NUNCA el contenido, para no
 * duplicar lo que ya vive en /knowledge. El coach abre el doc desde allí.
 */
export interface KnowledgeRef {
  id: string;
  title: string;
  category: string;
  sport_code: string | null;
  chunkCount: number;
}

export interface MethodologyWithRules {
  id: string;
  code: string;
  name: string;
  description_short: string;
  description_long: string;
  when_to_use: string[];
  when_not_to_use: string[];
  coach_tips: string[];
  athlete_explanation: string;
  evidence_summary: string;
  ai_system_instructions: string;
  display_order: number;
  /** Phase guidance in REAL_PHASE_ORDER, then any remaining phases */
  phases: PhaseGuidance[];
  /** Documentos del RAG cuyo methodology_code === este code (sin contenido). */
  knowledgeRefs: KnowledgeRef[];
}

// ─── Phase ordering ───────────────────────────────────────────────────────────

const REAL_PHASE_ORDER = [
  "base",
  "especifico",
  "pico",
  "descarga",
  "transicion",
  "mantenimiento",
] as const;

function sortPhases(phases: PhaseGuidance[]): PhaseGuidance[] {
  const orderMap = new Map<string, number>(
    REAL_PHASE_ORDER.map((code, idx) => [code, idx]),
  );
  return [...phases].sort((a, b) => {
    const ai = orderMap.get(a.phase_code) ?? 999;
    const bi = orderMap.get(b.phase_code) ?? 999;
    return ai - bi;
  });
}

// ─── Server action ─────────────────────────────────────────────────────────────

export async function getMethodologyRulesAction(): Promise<MethodologyWithRules[]> {
  await requireUser();
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "coach" && profile.role !== "admin")) {
    throw new Error(
      "Unauthorized: Solo los entrenadores o administradores pueden ver las reglas de metodología.",
    );
  }

  // Cliente de sesión, nunca service_role (no existe en Vercel desde 56b327a).
  // Todo lo que lee esta action ya es legible por cualquier authenticated:
  // training_methodologies / methodology_phase_guidance /
  // methodology_zone_templates (20260603150000) y knowledge_documents +
  // knowledge_chunks (20250623120000). No hace falta ninguna policy nueva.
  const supabase = await createClient();

  // 1. Fetch all active methodologies
  const { data: methodologies, error: mError } = await supabase
    .from("training_methodologies")
    .select(
      "id, code, name, description_short, description_long, when_to_use, when_not_to_use, coach_tips, athlete_explanation, evidence_summary, ai_system_instructions, display_order",
    )
    .eq("is_active", true)
    .order("display_order", { ascending: true });

  if (mError) {
    console.error("[getMethodologyRulesAction] Error fetching methodologies:", mError);
    throw mError;
  }

  if (!methodologies || methodologies.length === 0) return [];

  const methodologyIds = methodologies.map((m) => m.id);

  // 2. Fetch all phase guidances for these methodologies
  const { data: guidances, error: gError } = await supabase
    .from("methodology_phase_guidance")
    .select(
      "methodology_id, phase_code, phase_focus, ai_guidance, weekly_pattern, warnings, tss_weekly_min, tss_weekly_max, quality_sessions_per_week, deload_volume_reduction_pct, taper_strategy, continuity_target_by_zone",
    )
    .in("methodology_id", methodologyIds);

  if (gError) {
    console.error("[getMethodologyRulesAction] Error fetching phase guidances:", gError);
    throw gError;
  }

  // 3. Fetch all zone templates for these methodologies
  const { data: zones, error: zError } = await supabase
    .from("methodology_zone_templates")
    .select("methodology_id, phase_code, zone_code, target_pct")
    .in("methodology_id", methodologyIds)
    .order("zone_code", { ascending: true });

  if (zError) {
    console.error("[getMethodologyRulesAction] Error fetching zone templates:", zError);
    throw zError;
  }

  // 4. Build a lookup: methodology_id + phase_code → zones[]
  const zonesByKey = new Map<string, ZoneTemplate[]>();
  for (const z of zones ?? []) {
    const key = `${z.methodology_id}::${z.phase_code}`;
    const list = zonesByKey.get(key) ?? [];
    list.push({ zone_code: z.zone_code, target_pct: z.target_pct });
    zonesByKey.set(key, list);
  }

  // 5. Build a lookup: methodology_id → PhaseGuidance[]
  const guidancesByMethodology = new Map<string, PhaseGuidance[]>();
  for (const g of guidances ?? []) {
    const list = guidancesByMethodology.get(g.methodology_id) ?? [];
    const key = `${g.methodology_id}::${g.phase_code}`;
    list.push({
      phase_code: g.phase_code,
      phase_focus: g.phase_focus ?? "",
      ai_guidance: g.ai_guidance ?? "",
      weekly_pattern: g.weekly_pattern ?? "",
      warnings: (g.warnings as string[]) ?? [],
      tss_weekly_min: g.tss_weekly_min ?? null,
      tss_weekly_max: g.tss_weekly_max ?? null,
      quality_sessions_per_week: g.quality_sessions_per_week ?? null,
      deload_volume_reduction_pct: g.deload_volume_reduction_pct ?? null,
      taper_strategy: g.taper_strategy ?? "",
      continuity_target_by_zone:
        (g.continuity_target_by_zone as Record<string, number> | null) ?? null,
      zones: zonesByKey.get(key) ?? [],
    });
    guidancesByMethodology.set(g.methodology_id, list);
  }

  // 5b. Fetch RAG docs scoped to these methodologies (metadata only, NO content).
  //     Agrupados por methodology_code — el coach los abre desde /knowledge.
  const codes = methodologies.map((m) => m.code);
  const { data: docs, error: dError } = await supabase
    .from("knowledge_documents")
    .select("id, title, category, methodology_code, sport_code, knowledge_chunks(id)")
    .in("methodology_code", codes)
    .order("title", { ascending: true });

  if (dError) {
    console.error("[getMethodologyRulesAction] Error fetching knowledge refs:", dError);
    // No es crítico — seguimos sin refs antes que romper la página.
  }

  const refsByCode = new Map<string, KnowledgeRef[]>();
  for (const d of (docs ?? []) as Array<{
    id: string;
    title: string;
    category: string;
    methodology_code: string | null;
    sport_code: string | null;
    knowledge_chunks: { id: string }[] | null;
  }>) {
    if (!d.methodology_code) continue;
    const list = refsByCode.get(d.methodology_code) ?? [];
    list.push({
      id: d.id,
      title: d.title,
      category: d.category,
      sport_code: d.sport_code ?? null,
      chunkCount: d.knowledge_chunks?.length ?? 0,
    });
    refsByCode.set(d.methodology_code, list);
  }

  // 6. Assemble final result
  return methodologies.map((m) => ({
    id: m.id,
    code: m.code,
    name: m.name,
    description_short: m.description_short,
    description_long: m.description_long,
    when_to_use: (m.when_to_use as string[]) ?? [],
    when_not_to_use: (m.when_not_to_use as string[]) ?? [],
    coach_tips: (m.coach_tips as string[]) ?? [],
    athlete_explanation: m.athlete_explanation,
    evidence_summary: m.evidence_summary,
    ai_system_instructions: m.ai_system_instructions,
    display_order: m.display_order,
    phases: sortPhases(guidancesByMethodology.get(m.id) ?? []),
    knowledgeRefs: refsByCode.get(m.code) ?? [],
  }));
}
