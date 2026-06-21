/**
 * Pure string-builder for the methodology prompt section.
 *
 * No server-only import — fully testable in unit environments.
 * Re-exported from methodology-context.ts for backwards compatibility.
 *
 * Phase vocabulary:
 *  - REAL phases (training_phases.code): base, especifico, pico, descarga, transicion, mantenimiento
 *  - LEGACY phases (kept for backward compat with old consumers): build, peak, race
 * Both sets are accepted in MethodologyAiContext.phases — the prompt builder
 * renders whatever keys are present without hardcoding a specific set.
 */

export interface MethodologyPhaseContext {
  phase_focus: string;
  ai_guidance: string;
  weekly_pattern: string;
  warnings: string[];
  tss_weekly_min: number | null;
  tss_weekly_max: number | null;
}

/** Canonical 6-phase codes matching training_phases.code */
export type RealPhaseCode =
  | "base"
  | "especifico"
  | "pico"
  | "descarga"
  | "transicion"
  | "mantenimiento";

/** Legacy 4-phase codes (backward compat — kept until all consumers migrate) */
export type LegacyPhaseCode = "build" | "peak" | "race";

export type AnyPhaseCode = RealPhaseCode | LegacyPhaseCode;

/**
 * Full set of phases for a methodology.
 * Keys may be any combination of real + legacy codes. All are optional —
 * the prompt builder renders whatever phases are present.
 *
 * At minimum, callers should provide either:
 *   - The 6 real codes (base, especifico, pico, descarga, transicion, mantenimiento), OR
 *   - The 4 legacy codes (base, build, peak, race) for backward compat.
 */
export interface MethodologyAiContext {
  methodology_code: string;
  methodology_name: string;
  ai_system_instructions: string;
  phases: Partial<Record<AnyPhaseCode, MethodologyPhaseContext>>;
}

/** Ordered list of real phases (chronological) */
const REAL_PHASE_ORDER: RealPhaseCode[] = [
  "base",
  "especifico",
  "pico",
  "descarga",
  "transicion",
  "mantenimiento",
];

/** Legacy fallback order — used when only old rows are present (no real phases) */
const LEGACY_PHASE_ORDER: LegacyPhaseCode[] = ["build", "peak", "race"];

export function buildMethodologyPromptSection(
  ctx: MethodologyAiContext,
): string {
  const presentKeys = (Object.keys(ctx.phases) as AnyPhaseCode[]).filter(
    (k) => ctx.phases[k] !== undefined,
  );

  // If any real phase is present, render real phases first (in chronological
  // order), then any legacy phases not yet migrated. This preserves backward
  // compat: if only legacy keys exist (old data), we render the legacy order.
  const hasRealPhases = REAL_PHASE_ORDER.some((k) => presentKeys.includes(k));

  const orderedKeys: AnyPhaseCode[] = hasRealPhases
    ? [
        ...REAL_PHASE_ORDER.filter((k) => presentKeys.includes(k)),
        // Include legacy keys only if there are NO real-phase equivalents
        // (avoids rendering both build and especifico for the same methodology)
        ...(!REAL_PHASE_ORDER.some((k) => k !== "base" && presentKeys.includes(k))
          ? LEGACY_PHASE_ORDER.filter((k) => presentKeys.includes(k))
          : []),
      ]
    : [
        // Pure legacy data — render base + legacy order
        ...presentKeys.filter(
          (k): k is AnyPhaseCode =>
            k === "base" || LEGACY_PHASE_ORDER.includes(k as LegacyPhaseCode),
        ),
      ];

  const phaseLines = orderedKeys.flatMap((p) => {
    const phase = ctx.phases[p];
    if (!phase) return [];
    return [
      `\n#### ${p.toUpperCase()}`,
      `Foco: ${phase.phase_focus}`,
      `Patrón semanal: ${phase.weekly_pattern}`,
      `TSS objetivo: ${phase.tss_weekly_min ?? "?"}–${phase.tss_weekly_max ?? "?"}`,
      `Guidance IA: ${phase.ai_guidance}`,
      phase.warnings.length > 0
        ? `Warnings:\n${phase.warnings.map((w) => `- ${w}`).join("\n")}`
        : "",
    ];
  });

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
