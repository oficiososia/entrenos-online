/**
 * BlockLadderView — Escalera de progresión de una familia de bloques.
 *
 * Renderiza los peldaños (variaciones) de un bloque ordenados por
 * `variation_index` ASC. Cada peldaño muestra:
 * - Índice circular ①②③…
 * - Estructura legible (parsed → stringified / fallback a description)
 * - Volumen/duración derivados de `summarizeWorkload`
 * - Indicador de continuidad (fragmentado ↔ continuo) basado en el número
 *   de intervalos efectivos expandidos.
 * - StructureStatusBadge cuando la estructura no está completamente parseada.
 *
 * El último peldaño se marca como "Pico".
 *
 * Modelo de continuidad (heurística barata, sin red):
 *   intervals_totales (reps expandidas) >= THRESHOLD_FRAGMENTED → "fragmentado"
 *   intervals_totales <= THRESHOLD_CONTINUOUS                    → "continuo"
 *   en medio                                                     → "mixto"
 */

import * as React from "react";
import { Clock, Ruler } from "lucide-react";

import { StructureStatusBadge } from "@/components/library/structure-status-badge";
import { CopyToTrainingPeaks } from "@/components/library/copy-to-trainingpeaks";
import { Badge } from "@/components/ui/badge";
import type { DisciplineCode } from "@/lib/workouts/trainingpeaks-format";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import {
  resolveLineages,
  type ResolvedLineage,
} from "@/lib/library/version-lineage";
import {
  isValidStructure,
  type WorkoutStructure,
  type Step,
} from "@/lib/workouts/structure";
import {
  summarizeWorkload,
  type WorkloadSummary,
} from "@/lib/workouts/progression";
import type { StructureStatus } from "@/lib/workouts/structure";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

export interface LadderRung {
  id: number;
  variation_index: number;
  description: string | null;
  structure: unknown;
  structure_status: StructureStatus | null;
  /** Workout base del que deriva esta variación (IA/voz). NULL = raíz/catálogo. */
  parent_workout_id?: number | null;
  /** Origen: 'coach' | 'llm_variation' | 'voice'. NULL = base/histórico. */
  source?: string | null;
}

interface BlockLadderViewProps {
  rungs: LadderRung[];
  /** Código de disciplina para contextualizar el volumen (p.ej. "natacion"). */
  disciplineCode?: string;
}

/* -------------------------------------------------------------------------- */
/* Continuity model                                                            */
/* -------------------------------------------------------------------------- */

/** Umbrales de continuidad basados en intervalos efectivos (expandidos). */
const THRESHOLD_FRAGMENTED = 5; // >= 5 intervals → fragmentado
const THRESHOLD_CONTINUOUS = 2; // <= 2 intervals → continuo

type Continuity = "fragmentado" | "mixto" | "continuo";

/**
 * Cuenta los intervalos efectivos (expandidos por repeticiones de sus padres
 * repeat). Solo cuenta pasos `interval`, no `rest` ni `ramp`.
 */
function countEffectiveIntervals(steps: Step[], multiplier = 1): number {
  let count = 0;
  for (const step of steps) {
    if (step.type === "repeat") {
      const reps = step.reps ?? 1;
      if (step.children) {
        count += countEffectiveIntervals(step.children, multiplier * reps);
      }
    } else if (step.type === "interval") {
      count += multiplier;
    }
  }
  return count;
}

function deriveContinuity(structure: unknown): Continuity | null {
  if (!isValidStructure(structure)) return null;
  const intervals = countEffectiveIntervals(structure.steps);
  if (intervals === 0) return null;
  if (intervals >= THRESHOLD_FRAGMENTED) return "fragmentado";
  if (intervals <= THRESHOLD_CONTINUOUS) return "continuo";
  return "mixto";
}

/* -------------------------------------------------------------------------- */
/* Formatting helpers                                                          */
/* -------------------------------------------------------------------------- */

function fmtDuration(s: number): string {
  if (s < 60) return `${s}"`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem === 0 ? `${m}'` : `${m}'${rem}"`;
}

function fmtTotalDuration(totalS: number): string | null {
  if (totalS <= 0) return null;
  if (totalS < 3600) {
    const m = Math.round(totalS / 60);
    return m > 0 ? `${m} min` : null;
  }
  const h = Math.floor(totalS / 3600);
  const m = Math.round((totalS % 3600) / 60);
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}

function fmtVolume(m: number): string | null {
  if (m <= 0) return null;
  if (m >= 1000) {
    const km = m / 1000;
    return Number.isInteger(km) ? `${km} km` : `${km.toFixed(1)} km`;
  }
  return `${m} m`;
}

/* -------------------------------------------------------------------------- */
/* Compact structure renderer (inline, no table)                               */
/* -------------------------------------------------------------------------- */

const KNOWN_ZONES = new Set<ZoneCode>([
  "Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8",
]);

function CompactStructureBlock({
  structure,
  description,
}: {
  structure: unknown;
  description: string | null;
}) {
  // The old-style "blocks" structure (from block-detail-structure-view) is
  // NOT WorkoutStructure — handle it separately so we always render something.
  if (
    typeof structure === "object" &&
    structure !== null &&
    Array.isArray((structure as Record<string, unknown>).blocks)
  ) {
    const { blocks } = structure as {
      blocks: Array<{
        reps: number;
        zone: string;
        duration_s: number | null;
        volume_m: number | null;
      }>;
      description?: string;
    };
    if (blocks.length === 0) {
      return (
        <p className="font-mono text-[13px] leading-relaxed text-foreground/80">
          {description ?? "—"}
        </p>
      );
    }
    const parts = blocks.map((b, i) => {
      const dur = b.duration_s != null ? fmtDuration(b.duration_s) : null;
      const vol = b.volume_m != null ? `${b.volume_m}m` : null;
      const measure = dur ?? vol ?? "?";
      const isZone = KNOWN_ZONES.has(b.zone as ZoneCode);
      return (
        <span key={i} className="inline-flex items-baseline gap-0.5">
          <span className="font-mono text-[13px] tabular-nums text-foreground">
            {b.reps}&times;{measure}
          </span>
          {isZone ? (
            <ZoneBadge code={b.zone as ZoneCode} size="sm" />
          ) : (
            <span className="font-mono text-[11px] text-muted-foreground">
              {b.zone}
            </span>
          )}
        </span>
      );
    });
    return (
      <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        {parts.map((p, i) => (
          <React.Fragment key={i}>
            {i > 0 && (
              <span className="text-muted-foreground/50 select-none">+</span>
            )}
            {p}
          </React.Fragment>
        ))}
      </span>
    );
  }

  if (isValidStructure(structure)) {
    // Render the new WorkoutStructure as a compact inline text.
    return (
      <CompactWorkoutStructure structure={structure as WorkoutStructure} />
    );
  }

  // Fallback: raw description
  return (
    <p className="font-mono text-[13px] leading-relaxed text-foreground/80">
      {description ?? "Sin descripción"}
    </p>
  );
}

function CompactWorkoutStructure({
  structure,
}: {
  structure: WorkoutStructure;
}) {
  const text = renderSteps(structure.steps);
  return (
    <p className="font-mono text-[13px] leading-relaxed text-foreground/80">
      {text || "Sin pasos"}
    </p>
  );
}

function renderSteps(steps: Step[]): string {
  return steps.map(renderStep).filter(Boolean).join(" + ");
}

function renderStep(step: Step): string {
  switch (step.type) {
    case "repeat": {
      const reps = step.reps ?? 1;
      const children = step.children ?? [];
      if (children.length === 1) {
        return `${reps}×${renderStep(children[0])}`;
      }
      return `${reps}×(${renderSteps(children)})`;
    }
    case "interval": {
      const measure =
        step.distance_m != null
          ? `${step.distance_m}m`
          : step.duration_s != null
            ? fmtDuration(step.duration_s)
            : "?";
      const zone = step.target?.zone ?? "";
      return `${measure}${zone}`;
    }
    case "rest": {
      const measure =
        step.distance_m != null
          ? `${step.distance_m}m`
          : step.duration_s != null
            ? fmtDuration(step.duration_s)
            : "?";
      return `r=${measure}`;
    }
    case "ramp": {
      const from = step.ramp_from?.zone ?? "";
      const to = step.ramp_to?.zone ?? "";
      return from && to ? `prog. ${from}→${to}` : "prog.";
    }
    default:
      return "";
  }
}

/* -------------------------------------------------------------------------- */
/* Continuity pill                                                             */
/* -------------------------------------------------------------------------- */

function ContinuityMeter({
  continuity,
}: {
  continuity: Continuity | null;
}) {
  if (!continuity) return null;

  const config: Record<
    Continuity,
    { label: string; filled: number; className: string }
  > = {
    fragmentado: {
      label: "fragmentado",
      filled: 1,
      className: "text-blue-600 dark:text-blue-400",
    },
    mixto: {
      label: "mixto",
      filled: 2,
      className: "text-violet-600 dark:text-violet-400",
    },
    continuo: {
      label: "continuo",
      filled: 3,
      className: "text-emerald-600 dark:text-emerald-400",
    },
  };

  const { label, filled, className } = config[continuity];

  return (
    <span className={cn("inline-flex items-center gap-1 text-[11px] font-medium", className)}>
      <span className="inline-flex gap-0.5" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            className={cn(
              "inline-block size-1.5 rounded-full",
              i <= filled ? "opacity-100" : "opacity-20",
              continuity === "fragmentado" && "bg-blue-500 dark:bg-blue-400",
              continuity === "mixto" && "bg-violet-500 dark:bg-violet-400",
              continuity === "continuo" && "bg-emerald-500 dark:bg-emerald-400",
            )}
          />
        ))}
      </span>
      {label}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Rung index circle ①②③…                                                    */
/* -------------------------------------------------------------------------- */

/** Circled number: ①-⑩ via Unicode, ⑪+ via plain text fallback. */
const CIRCLED: Record<number, string> = {
  1: "①", 2: "②", 3: "③", 4: "④", 5: "⑤",
  6: "⑥", 7: "⑦", 8: "⑧", 9: "⑨", 10: "⑩",
};

function RungIndex({ n }: { n: number }) {
  const ch = CIRCLED[n] ?? null;
  if (ch) {
    return (
      <span
        className="flex-shrink-0 text-[18px] leading-none text-muted-foreground select-none"
        aria-label={`Peldaño ${n}`}
      >
        {ch}
      </span>
    );
  }
  return (
    <span
      className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold text-muted-foreground"
      aria-label={`Peldaño ${n}`}
    >
      {n}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Single rung                                                                 */
/* -------------------------------------------------------------------------- */

const COPYABLE_DISCIPLINES = new Set<DisciplineCode>([
  "natacion",
  "ciclismo",
  "carrera",
]);

function asCopyableDiscipline(v: string | undefined): DisciplineCode | null {
  return v && COPYABLE_DISCIPLINES.has(v as DisciplineCode)
    ? (v as DisciplineCode)
    : null;
}

function LadderRungRow({
  rung,
  isPeak,
  disciplineCode,
  lineage,
}: {
  rung: LadderRung;
  isPeak: boolean;
  disciplineCode?: string;
  lineage?: ResolvedLineage;
}) {
  const structure = rung.structure as unknown;
  const continuity = deriveContinuity(structure);
  const copyDiscipline = asCopyableDiscipline(disciplineCode);

  let summary: WorkloadSummary | null = null;
  if (isValidStructure(structure)) {
    summary = summarizeWorkload(structure as WorkoutStructure);
  }

  const totalDur = summary ? fmtTotalDuration(summary.total_duration_s) : null;
  const totalVol = summary ? fmtVolume(summary.total_distance_m) : null;

  const lineageBadge = lineage?.badge ?? null;
  const parentVariationIndex = lineage?.parentVariationIndex ?? null;

  return (
    <li
      id={`peldano-${rung.variation_index}`}
      className={cn(
        "group relative flex scroll-mt-20 gap-3 rounded-lg border bg-card p-3 transition-shadow",
        isPeak &&
          "border-amber-300/60 bg-amber-50/30 dark:border-amber-700/40 dark:bg-amber-900/10",
      )}
    >
      {/* Left: index circle */}
      <div className="pt-0.5">
        <RungIndex n={rung.variation_index} />
      </div>

      {/* Main content */}
      <div className="min-w-0 flex-1 space-y-1.5">
        {/* Structure / description */}
        <CompactStructureBlock
          structure={structure}
          description={rung.description}
        />

        {/* Meta row: volume + duration + continuity + status + peak badge */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {totalVol && (
            <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-muted-foreground">
              <Ruler className="size-3" aria-hidden="true" />
              {totalVol}
            </span>
          )}
          {totalDur && (
            <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-muted-foreground">
              <Clock className="size-3" aria-hidden="true" />
              {totalDur}
            </span>
          )}

          <ContinuityMeter continuity={continuity} />

          <StructureStatusBadge status={rung.structure_status} />

          {/* Origen de la variación (Coach / IA / Voz). Base/catálogo: sin badge. */}
          {lineageBadge && (
            <Badge
              variant={lineageBadge.variant}
              className="h-4 px-1.5 py-0 text-[10px]"
              title={lineageBadge.title}
            >
              {lineageBadge.label}
            </Badge>
          )}

          {/* "Derivado de #N" → ancla a la variación padre. */}
          {parentVariationIndex != null && (
            <a
              href={`#peldano-${parentVariationIndex}`}
              className="font-mono text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              title={`Deriva del peldaño ${parentVariationIndex}`}
            >
              derivado de #{parentVariationIndex}
            </a>
          )}

          {isPeak && (
            <span className="ml-auto inline-flex items-center rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
              Pico
            </span>
          )}
        </div>

        {/* Copiar para TrainingPeaks: estructura (laps) + descripción (prosa). */}
        {copyDiscipline ? (
          <CopyToTrainingPeaks
            structure={structure}
            description={rung.description}
            disciplineCode={copyDiscipline}
            className="pt-0.5"
          />
        ) : null}
      </div>
    </li>
  );
}

/* -------------------------------------------------------------------------- */
/* Public component                                                            */
/* -------------------------------------------------------------------------- */

export function BlockLadderView({ rungs, disciplineCode }: BlockLadderViewProps) {
  if (rungs.length === 0) {
    return (
      <p className="text-sm italic text-muted-foreground">
        Este bloque no tiene peldaños aún.
      </p>
    );
  }

  const sorted = [...rungs].sort(
    (a, b) => a.variation_index - b.variation_index,
  );
  const peakIndex = sorted[sorted.length - 1].variation_index;

  // Linaje por peldaño: badge de origen + variation_index del padre.
  const lineages = resolveLineages(
    rungs.map((r) => ({
      id: r.id,
      variation_index: r.variation_index,
      parent_workout_id: r.parent_workout_id ?? null,
      source: r.source ?? null,
    })),
  );

  return (
    <div className="space-y-3">
      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <span className="inline-flex gap-0.5" aria-hidden="true">
            <span className="inline-block size-1.5 rounded-full bg-blue-500 opacity-100 dark:bg-blue-400" />
            <span className="inline-block size-1.5 rounded-full bg-blue-500 opacity-20 dark:bg-blue-400" />
            <span className="inline-block size-1.5 rounded-full bg-blue-500 opacity-20 dark:bg-blue-400" />
          </span>
          fragmentado
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-flex gap-0.5" aria-hidden="true">
            <span className="inline-block size-1.5 rounded-full bg-violet-500 opacity-100 dark:bg-violet-400" />
            <span className="inline-block size-1.5 rounded-full bg-violet-500 opacity-100 dark:bg-violet-400" />
            <span className="inline-block size-1.5 rounded-full bg-violet-500 opacity-20 dark:bg-violet-400" />
          </span>
          mixto
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-flex gap-0.5" aria-hidden="true">
            <span className="inline-block size-1.5 rounded-full bg-emerald-500 opacity-100 dark:bg-emerald-400" />
            <span className="inline-block size-1.5 rounded-full bg-emerald-500 opacity-100 dark:bg-emerald-400" />
            <span className="inline-block size-1.5 rounded-full bg-emerald-500 opacity-100 dark:bg-emerald-400" />
          </span>
          continuo
        </span>
      </div>

      <ol className="space-y-2" aria-label="Escalera de progresión">
        {sorted.map((rung) => (
          <LadderRungRow
            key={rung.id}
            rung={rung}
            isPeak={rung.variation_index === peakIndex}
            disciplineCode={disciplineCode}
            lineage={lineages.get(rung.id)}
          />
        ))}
      </ol>

      <p className="text-right text-[11px] text-muted-foreground">
        {sorted.length} {sorted.length === 1 ? "peldaño" : "peldaños"}
      </p>
    </div>
  );
}
