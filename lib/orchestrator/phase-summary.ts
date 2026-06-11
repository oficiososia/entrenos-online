/**
 * phase-summary.ts — Compact context summaries for phase-by-phase generation.
 *
 * These pure functions convert a full phase payload into a compact text
 * (~300-500 tokens) for injection into the next phase's LLM prompt.
 * Goal: pass only the information the next phase actually needs, not
 * the full payload, to reduce token cost.
 */

// ---------------------------------------------------------------------------
// Macro → Meso summary
// ---------------------------------------------------------------------------

export interface MacroPayloadForSummary {
  periodization_name?: string;
  start_date?: string;
  end_date?: string;
  ctl_actual?: number;
  ctl_objetivo?: number;
  tss_semanal_promedio?: number;
  mesocycles?: Array<{
    phase_label?: string;
    start_date?: string;
    end_date?: string;
    duration_weeks?: number;
    loading_pattern?: string;
  }>;
  goal_events?: Array<{
    event_date?: string;
    priority?: string;
    distance?: string;
  }>;
  methodology?: string;
  rationale?: string;
}

/**
 * Converts a macro proposal payload into a compact summary (~300-500 tokens)
 * for injection into the meso phase prompt as context.
 */
export function summarizeMacroForMeso(payload: MacroPayloadForSummary): string {
  const lines: string[] = ["=== CONTEXTO DEL MACROCICLO APROBADO ==="];

  if (payload.periodization_name) {
    lines.push(`Plan: ${payload.periodization_name}`);
  }

  if (payload.start_date && payload.end_date) {
    lines.push(`Período: ${payload.start_date} → ${payload.end_date}`);
  }

  if (payload.ctl_actual != null && payload.ctl_objetivo != null) {
    lines.push(`CTL: actual=${payload.ctl_actual} → objetivo=${payload.ctl_objetivo}`);
  }

  if (payload.tss_semanal_promedio != null) {
    lines.push(`TSS semanal promedio: ${Math.round(payload.tss_semanal_promedio)}`);
  }

  if (payload.methodology) {
    lines.push(`Metodología: ${payload.methodology}`);
  }

  if (payload.goal_events && payload.goal_events.length > 0) {
    const eventLines = payload.goal_events
      .filter((ev) => ev.event_date && ev.priority)
      .map((ev) => `  - ${ev.event_date} [${ev.priority}] ${ev.distance ?? ""}`.trimEnd());
    if (eventLines.length > 0) {
      lines.push("Eventos clave:");
      lines.push(...eventLines);
    }
  }

  if (payload.mesocycles && payload.mesocycles.length > 0) {
    lines.push("Estructura de fases:");
    for (const m of payload.mesocycles) {
      const label = m.phase_label ?? "?";
      const dates = m.start_date && m.end_date ? ` (${m.start_date} → ${m.end_date})` : "";
      const weeks = m.duration_weeks ? ` ${m.duration_weeks}sem` : "";
      const pattern = m.loading_pattern ? ` patrón:${m.loading_pattern}` : "";
      lines.push(`  - ${label}${dates}${weeks}${pattern}`);
    }
  }

  if (payload.rationale) {
    const brief = payload.rationale.slice(0, 300);
    lines.push(`Razonamiento IA: ${brief}${payload.rationale.length > 300 ? "..." : ""}`);
  }

  lines.push("=== FIN CONTEXTO MACRO ===");

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Meso → Micro summary
// ---------------------------------------------------------------------------

export interface MesoPayloadForSummary {
  mesocycle_id?: string;
  loading_pattern?: string;
  duration_weeks?: number;
  tss_semanal_promedio?: number;
  week_slots?: Array<{
    week_number?: number;
    type?: string;
    target_tss?: number;
    intensity_multiplier?: number;
  }>;
  rationale?: string;
  methodology?: string;
}

/**
 * Converts a meso proposal payload into a compact summary (~300-500 tokens)
 * for injection into the micro phase prompt as context.
 */
export function summarizeMesoForMicro(payload: MesoPayloadForSummary): string {
  const lines: string[] = ["=== CONTEXTO DEL MESOCICLO APROBADO ==="];

  if (payload.loading_pattern) {
    lines.push(`Patrón de carga: ${payload.loading_pattern}`);
  }

  if (payload.duration_weeks != null) {
    lines.push(`Duración: ${payload.duration_weeks} semanas`);
  }

  if (payload.tss_semanal_promedio != null) {
    lines.push(`TSS semanal promedio: ${Math.round(payload.tss_semanal_promedio)}`);
  }

  if (payload.methodology) {
    lines.push(`Metodología: ${payload.methodology}`);
  }

  if (payload.week_slots && payload.week_slots.length > 0) {
    lines.push("Semanas del mesociclo:");
    for (const s of payload.week_slots) {
      const num = s.week_number != null ? `Sem ${s.week_number}` : "Sem ?";
      const type = s.type ? ` [${s.type}]` : "";
      const tss = s.target_tss != null ? ` TSS=${s.target_tss}` : "";
      const mult =
        s.intensity_multiplier != null
          ? ` mult=${s.intensity_multiplier.toFixed(2)}`
          : "";
      lines.push(`  - ${num}${type}${tss}${mult}`);
    }
  }

  if (payload.rationale) {
    const brief = payload.rationale.slice(0, 300);
    lines.push(`Razonamiento IA: ${brief}${payload.rationale.length > 300 ? "..." : ""}`);
  }

  lines.push("=== FIN CONTEXTO MESO ===");

  return lines.join("\n");
}
