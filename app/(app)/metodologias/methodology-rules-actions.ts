"use server";

/**
 * Server action de lectura para la pantalla de metodologías (getMethodologyRulesAction):
 * devuelve cada metodología con sus plantillas de zona, guía por fase y referencias
 * de conocimiento. Define los tipos que consume la pantalla.
 *
 * La llaman app/(app)/metodologias/page.tsx y methodology-rules-client.tsx.
 */

import { createClient } from "@/lib/supabase/server";
import { requireCoach, getCurrentProfile } from "@/lib/auth";
import { isMissingColumnError } from "@/lib/athletes/test-visibility";
import { toMethodologyPhaseCode } from "@/lib/methodologies/phase-mapping";
import {
  selectAndSortCatalogPhases,
  annotateSharedZoneTemplates,
} from "@/lib/methodologies/catalog-phases";
import type { ContinuityTarget } from "@/lib/periodization/phase-directive";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ZoneTemplate {
  zone_code: string;
  target_pct: number;
}

/** Las TRES palabras, y ninguna más, que el motor sabe leer. */
const CONTINUIDADES: readonly ContinuityTarget[] = [
  "fragmentado",
  "mixto",
  "continuo",
];

/**
 * El JSONB, filtrado a lo que el motor entiende. Una zona con un valor que
 * `phase-directive.ts` descartaría (`continuityTargetForZone` devuelve `null`)
 * no se pinta: enseñarla sugeriría que el motor la obedece cuando la ignora.
 * `null` si no queda ninguna — así el bloque entero desaparece en vez de
 * dejar un rótulo sin nada debajo.
 */
function normalizaContinuidad(
  raw: unknown,
): Record<string, ContinuityTarget> | null {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, ContinuityTarget> = {};
  for (const [zona, valor] of Object.entries(raw as Record<string, unknown>)) {
    if (
      typeof valor === "string" &&
      (CONTINUIDADES as readonly string[]).includes(valor)
    ) {
      out[zona] = valor as ContinuityTarget;
    }
  }
  return Object.keys(out).length > 0 ? out : null;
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
  /**
   * Zona → CONTINUIDAD objetivo de esa zona en esta fase. **No es un
   * porcentaje**: es una de las tres palabras de `ContinuityTarget`
   * (`fragmentado` · `mixto` · `continuo`), o sea CÓMO se parte el trabajo de
   * esa zona, no CUÁNTO. El cuánto lo dice `zones` (`target_pct`), que es lo
   * que sí suma 100.
   *
   * Este tipo decía `Record<string, number>` y era mentira: la columna es
   * JSONB con texto (`docs/bd/DATABASE_SCHEMA.md`, y el loader del motor
   * `lib/periodization/phase-directive.ts` siempre lo tipó bien). La mentira
   * era justo lo que dejaba pasar por `tsc` que la pantalla pintase
   * `{valor}%` y midiese anchuras con `Math.max("mixto", 0)` → `NaN`, en
   * **360 chips** (60 fases × 6 zonas, 7 metodologías) — medido.
   */
  continuity_target_by_zone: Record<string, ContinuityTarget> | null;
  /** Zone distribution for this phase, sorted by zone_code */
  zones: ZoneTemplate[];
  /**
   * Fase de `methodology_zone_templates` de la que salen esas zonas
   * ('base' | 'build' | 'peak' | 'race'). NO coincide con `phase_code`: la
   * tabla de plantillas sigue en el vocabulario de 4 fases del motor y el
   * puente es `toMethodologyPhaseCode` (lib/methodologies/phase-mapping.ts),
   * la MISMA función que usa el sembrado real (seed-zone-targets.ts).
   */
  zone_template_phase: string;
  /**
   * Banda de distancia mostrada. La pantalla es el CATÁLOGO (no hay atleta ni
   * evento), así que enseña la genérica 'all' — que es también el fallback del
   * motor cuando la metodología no tiene seed para la banda del atleta.
   */
  zone_distance_band: "all";
  /**
   * Otras fases que leen ESTA MISMA plantilla de zona (p.ej. transición y
   * mantenimiento comparten la de base). Editar las zonas aquí las cambia
   * también allí: la pantalla tiene que decirlo.
   */
  zone_shared_with: string[];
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

// La selección/orden de fases y la anotación de plantillas compartidas son
// PURAS y viven en lib/methodologies/catalog-phases.ts (con su test al lado),
// como manda docs/ESTRUCTURA.md: esta action solo hace I/O y ensambla.

// ─── Server action ─────────────────────────────────────────────────────────────

export async function getMethodologyRulesAction(): Promise<MethodologyWithRules[]> {
  await requireCoach();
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

  // 3. Fetch all zone templates for these methodologies.
  //    `distance_band` es OBLIGATORIO en el select: desde la migración
  //    20260701120000 la PK incluye la banda, así que la misma
  //    (metodología, fase, zona) tiene hasta 3 filas (all/long/short). Sin
  //    filtrar, la pantalla sumaba las tres y pintaba una barra de ~300%
  //    con zonas repetidas — y ninguna de esas cifras era la que aplica el
  //    motor, que siempre elige UNA banda (filtro con fallback a `all` en
  //    lib/methodologies/seed-zone-targets.ts).
  interface ZoneTemplateRow {
    methodology_id: string;
    phase_code: string;
    zone_code: string;
    target_pct: number;
    distance_band?: string | null;
  }

  const zoneQuery = await supabase
    .from("methodology_zone_templates")
    .select("methodology_id, phase_code, zone_code, target_pct, distance_band")
    .in("methodology_id", methodologyIds)
    .order("zone_code", { ascending: true });

  let zones = zoneQuery.data as ZoneTemplateRow[] | null;
  let zError = zoneQuery.error;

  // Defensiva ante la columna sin migrar (mismo criterio que
  // `isMissingColumnError` en el roster): antes de 20260701120000 no había
  // bandas, así que TODA fila es la genérica — el filtro de abajo la trata
  // como 'all' y el resultado es exactamente el de antes de esa migración.
  if (zError && isMissingColumnError(zError)) {
    const fallback = await supabase
      .from("methodology_zone_templates")
      .select("methodology_id, phase_code, zone_code, target_pct")
      .in("methodology_id", methodologyIds)
      .order("zone_code", { ascending: true });
    zones = fallback.data as ZoneTemplateRow[] | null;
    zError = fallback.error;
  }

  if (zError) {
    console.error("[getMethodologyRulesAction] Error fetching zone templates:", zError);
    throw zError;
  }

  // 4. Build a lookup: methodology_id + zone-template phase → zones[]
  //    Solo la banda genérica 'all': esta pantalla es el CATÁLOGO (no hay
  //    atleta ni evento), y 'all' es además el fallback del motor cuando la
  //    metodología no tiene seed para la banda del atleta.
  const zonesByKey = new Map<string, ZoneTemplate[]>();
  for (const z of zones ?? []) {
    if ((z.distance_band ?? "all") !== "all") continue;
    const key = `${z.methodology_id}::${z.phase_code}`;
    const list = zonesByKey.get(key) ?? [];
    list.push({ zone_code: z.zone_code, target_pct: z.target_pct });
    zonesByKey.set(key, list);
  }

  // 5. Build a lookup: methodology_id → PhaseGuidance[]
  //    EL PUENTE: `methodology_phase_guidance.phase_code` habla en fases reales
  //    (base/especifico/pico/descarga/…) y `methodology_zone_templates.phase_code`
  //    sigue en las 4 del motor (base/build/peak/race). Traducir con
  //    `toMethodologyPhaseCode` es lo que hace el sembrado real
  //    (lib/methodologies/seed-zone-targets.ts). Cruzarlas a pelo — como hacía
  //    esta pantalla — solo acertaba en 'base' y dejaba Específico, Pico y
  //    Descarga SIN distribución de zonas, como si la metodología no dijese nada.
  const guidancesByMethodology = new Map<string, PhaseGuidance[]>();
  for (const g of guidances ?? []) {
    const list = guidancesByMethodology.get(g.methodology_id) ?? [];
    const templatePhase = toMethodologyPhaseCode(g.phase_code);
    const key = `${g.methodology_id}::${templatePhase}`;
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
      continuity_target_by_zone: normalizaContinuidad(
        g.continuity_target_by_zone,
      ),
      zones: zonesByKey.get(key) ?? [],
      zone_template_phase: templatePhase,
      zone_distance_band: "all",
      zone_shared_with: [],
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
    phases: annotateSharedZoneTemplates(
      selectAndSortCatalogPhases(guidancesByMethodology.get(m.id) ?? []),
    ),
    knowledgeRefs: refsByCode.get(m.code) ?? [],
  }));
}
