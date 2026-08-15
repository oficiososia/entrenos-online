/**
 * BlockLadderView — Escalera de progresión de una familia de bloques.
 *
 * Es la PROTAGONISTA de la ficha del bloque, así que se pinta como una TABLA
 * DENSA (una fila ≈28px por peldaño), con el mismo idioma que la matriz del
 * catálogo (`components/library/catalog-sheet.tsx`): `table-fixed`,
 * `border-separate border-spacing-0`, `text-xs` y cabecera sticky. Antes era una
 * pila de tarjetas (`<ol className="space-y-2">`) que gastaba ~90px por peldaño
 * y obligaba a hacer scroll para comparar el peldaño 1 con el 10 — justo lo
 * contrario de lo que necesita una escalera, que se lee COMPARANDO filas.
 *
 * Columnas (una fila por peldaño, ordenados por `variation_index` ASC):
 *   Nº · notación (truncada, con `title` completo) · volumen · duración ·
 *   ZONAS · continuidad · origen · acciones
 *
 * Todo lo que había en las tarjetas sigue estando:
 * - Índice circular ①②③… y ancla `#peldano-N` (los enlaces "derivado de #N" y
 *   el panel de Versiones siguen saltando a la fila correcta).
 * - Estructura legible (parsed → texto compacto / fallback a `description`).
 * - Volumen/duración derivados de `summarizeWorkload`.
 * - Continuidad (fragmentado ↔ continuo) por número de intervalos efectivos.
 * - `StructureStatusBadge` cuando la estructura no está completamente parseada.
 * - Badge de origen del linaje (Coach/IA/Voz) + enlace al peldaño padre.
 * - Marca "Pico" en el último peldaño.
 * - Copiar para TrainingPeaks por peldaño — en versión icono
 *   (`LadderCopyActions`), que conserva el nombre accesible de los botones.
 *
 * Y una columna NUEVA (2026-08-13): **Zonas**, el reparto de dosis por zona
 * dentro del peldaño (`ZoneSplitBar` → `sessionZoneSplit`). Hasta ahora el
 * reparto se calculaba y no lo veía nadie: un peldaño `2x20' Z4 + 6x15" Z7`
 * se mostraba con la sola coordenada de su celda. Con la zona titular
 * decidiéndose por dosis ponderada, la celda es un RESUMEN — y el resumen no
 * puede borrar su fuente.
 *
 * Modelo de continuidad (heurística barata, sin red):
 *   intervals_totales (reps expandidas) >= THRESHOLD_FRAGMENTED → "fragmentado"
 *   intervals_totales <= THRESHOLD_CONTINUOUS                    → "continuo"
 *   en medio                                                     → "mixto"
 */

import * as React from "react";

import { StructureStatusBadge } from "@/components/library/structure-status-badge";
import { LadderCopyActions } from "@/components/library/ladder-copy-actions";
import { Badge } from "@/components/ui/badge";
import type {
  DisciplineCode,
  TrainingPeaksDual,
} from "@/lib/workouts/trainingpeaks-format";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { ZoneSplitBar } from "@/components/domain/zone-split-bar";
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
  /**
   * Calentamiento/vuelta a la calma POR DEFECTO de este bloque (resueltos a
   * texto server-side desde `workout_blocks.default_warmup_session_id`/
   * `_cooldown_session_id`). Es UN valor para TODA la escalera: hoy no existe
   * un calentamiento por peldaño (variation_index) — ver nota en
   * `LadderCopyActions`. `null`/`undefined` = sin asociar, no se inventa uno.
   */
  warmupPiece?: TrainingPeaksDual | null;
  cooldownPiece?: TrainingPeaksDual | null;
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
/* Legacy "blocks" structure shape                                             */
/* -------------------------------------------------------------------------- */

interface LegacyBlock {
  reps: number;
  zone: string;
  duration_s: number | null;
  volume_m: number | null;
}

/**
 * La forma ANTIGUA (`{ blocks: [...] }`, la del editor de piezas modular) NO es
 * `WorkoutStructure`. La detectamos aparte para no caer siempre al fallback de
 * `description` en las piezas viejas.
 */
function asLegacyBlocks(structure: unknown): LegacyBlock[] | null {
  if (
    typeof structure === "object" &&
    structure !== null &&
    Array.isArray((structure as Record<string, unknown>).blocks)
  ) {
    const { blocks } = structure as { blocks: LegacyBlock[] };
    return blocks.length > 0 ? blocks : null;
  }
  return null;
}

function legacyMeasure(b: LegacyBlock): string {
  const dur = b.duration_s != null ? fmtDuration(b.duration_s) : null;
  const vol = b.volume_m != null ? `${b.volume_m}m` : null;
  return dur ?? vol ?? "?";
}

/* -------------------------------------------------------------------------- */
/* Structure → texto plano (para el `title` de la celda truncada)              */
/* -------------------------------------------------------------------------- */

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

/**
 * Texto plano de la notación — es lo que va al `title` de la celda, para que la
 * fila pueda truncar sin ocultar información al coach.
 */
export function structureToPlainText(
  structure: unknown,
  description: string | null,
): string {
  const legacy = asLegacyBlocks(structure);
  if (legacy) {
    return legacy
      .map((b) => `${b.reps}×${legacyMeasure(b)} ${b.zone}`.trim())
      .join(" + ");
  }
  if (isValidStructure(structure)) {
    const text = renderSteps((structure as WorkoutStructure).steps);
    if (text) return text;
  }
  return description ?? "Sin descripción";
}

/* -------------------------------------------------------------------------- */
/* Notación en una sola línea (la celda trunca; el `title` lleva el completo)   */
/* -------------------------------------------------------------------------- */

const KNOWN_ZONES = new Set<ZoneCode>([
  "Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8",
]);

function StructureInline({
  structure,
  description,
}: {
  structure: unknown;
  description: string | null;
}) {
  const legacy = asLegacyBlocks(structure);

  // Forma antigua: conservamos los ZoneBadge (color = idioma de la casa).
  if (legacy) {
    return (
      <>
        {legacy.map((b, i) => (
          <React.Fragment key={i}>
            {i > 0 ? (
              <span className="mx-1 select-none text-muted-foreground/50">+</span>
            ) : null}
            <span className="font-mono tabular-nums text-foreground">
              {b.reps}&times;{legacyMeasure(b)}
            </span>{" "}
            {KNOWN_ZONES.has(b.zone as ZoneCode) ? (
              <ZoneBadge code={b.zone as ZoneCode} size="sm" />
            ) : (
              <span className="font-mono text-[10px] text-muted-foreground">
                {b.zone}
              </span>
            )}
          </React.Fragment>
        ))}
      </>
    );
  }

  if (isValidStructure(structure)) {
    const text = renderSteps((structure as WorkoutStructure).steps);
    if (text) {
      return <span className="font-mono text-foreground/90">{text}</span>;
    }
  }

  // Fallback: prosa cruda (nunca dejamos la celda muda).
  return (
    <span className="font-mono text-foreground/70">
      {description ?? "Sin descripción"}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Continuity meter (3 puntos + etiqueta)                                      */
/* -------------------------------------------------------------------------- */

const CONTINUITY_CONFIG: Record<
  Continuity,
  { label: string; filled: number; text: string; dot: string }
> = {
  fragmentado: {
    label: "fragmentado",
    filled: 1,
    text: "text-blue-600 dark:text-blue-400",
    dot: "bg-blue-500 dark:bg-blue-400",
  },
  mixto: {
    label: "mixto",
    filled: 2,
    text: "text-violet-600 dark:text-violet-400",
    dot: "bg-violet-500 dark:bg-violet-400",
  },
  continuo: {
    label: "continuo",
    filled: 3,
    text: "text-emerald-600 dark:text-emerald-400",
    dot: "bg-emerald-500 dark:bg-emerald-400",
  },
};

function ContinuityDots({
  continuity,
  className,
}: {
  continuity: Continuity;
  className?: string;
}) {
  const { filled, dot } = CONTINUITY_CONFIG[continuity];
  return (
    <span className={cn("inline-flex gap-0.5", className)} aria-hidden="true">
      {[1, 2, 3].map((i) => (
        <span
          key={i}
          className={cn(
            "inline-block size-1.5 rounded-full",
            dot,
            i <= filled ? "opacity-100" : "opacity-20",
          )}
        />
      ))}
    </span>
  );
}

function ContinuityMeter({ continuity }: { continuity: Continuity | null }) {
  if (!continuity) {
    return <span className="text-muted-foreground/40">—</span>;
  }
  const { label, text } = CONTINUITY_CONFIG[continuity];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-[10px] font-medium",
        text,
      )}
    >
      <ContinuityDots continuity={continuity} />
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
        className="select-none text-[15px] leading-none text-muted-foreground"
        aria-label={`Peldaño ${n}`}
      >
        {ch}
      </span>
    );
  }
  return (
    <span
      className="inline-flex size-5 items-center justify-center rounded-full border text-[10px] font-semibold text-muted-foreground"
      aria-label={`Peldaño ${n}`}
    >
      {n}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Single rung (una fila densa)                                                */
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

/** Celda base: densidad de la matriz del catálogo (py-1, text-xs, borde inferior). */
const CELL = "border-b px-2 py-1 align-middle";

function LadderRungRow({
  rung,
  isPeak,
  disciplineCode,
  lineage,
  warmupPiece,
  cooldownPiece,
}: {
  rung: LadderRung;
  isPeak: boolean;
  disciplineCode?: string;
  lineage?: ResolvedLineage;
  warmupPiece?: TrainingPeaksDual | null;
  cooldownPiece?: TrainingPeaksDual | null;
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
  const plain = structureToPlainText(structure, rung.description);

  return (
    <tr
      id={`peldano-${rung.variation_index}`}
      className={cn(
        "scroll-mt-16 transition-colors hover:bg-accent/40",
        isPeak && "bg-amber-50/50 dark:bg-amber-900/10",
      )}
    >
      {/* Nº */}
      <td className={cn(CELL, "text-center")}>
        <RungIndex n={rung.variation_index} />
      </td>

      {/* Notación — trunca, con el texto completo en `title`. La notación va
          PRIMERA y pegada al borde: es la columna que el coach lee en vertical,
          comparando peldaño con peldaño. El aviso de parseo va detrás. */}
      <td className={cn(CELL, "overflow-hidden")} title={plain}>
        <span className="flex items-center gap-1.5">
          <span className="min-w-0 truncate whitespace-nowrap">
            <StructureInline
              structure={structure}
              description={rung.description}
            />
          </span>
          <StructureStatusBadge
            status={rung.structure_status}
            className="shrink-0"
          />
        </span>
      </td>

      {/* Volumen */}
      <td
        className={cn(
          CELL,
          "text-right font-mono tabular-nums",
          totalVol ? "text-foreground" : "text-muted-foreground/40",
        )}
      >
        {totalVol ?? "—"}
      </td>

      {/* Duración */}
      <td
        className={cn(
          CELL,
          "text-right font-mono tabular-nums",
          totalDur ? "text-foreground" : "text-muted-foreground/40",
        )}
      >
        {totalDur ?? "—"}
      </td>

      {/* Zonas — el reparto de dosis DENTRO del peldaño. La celda dice UNA
          zona; esto dice de qué está hecha. Ver `ZoneSplitBar`. */}
      <td className={cn(CELL, "overflow-hidden")}>
        <ZoneSplitBar structure={structure} className="max-w-full" />
      </td>

      {/* Continuidad */}
      <td className={cn(CELL, "whitespace-nowrap")}>
        <ContinuityMeter continuity={continuity} />
      </td>

      {/* Origen: Pico + linaje + "de #N" */}
      <td className={cn(CELL, "overflow-hidden")}>
        <span className="flex items-center gap-1 whitespace-nowrap">
          {isPeak ? (
            <span className="inline-flex items-center rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase leading-none tracking-wide text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
              Pico
            </span>
          ) : null}
          {lineageBadge ? (
            <Badge
              variant={lineageBadge.variant}
              className="h-4 shrink-0 px-1.5 py-0 text-[10px]"
              title={lineageBadge.title}
            >
              {lineageBadge.label}
            </Badge>
          ) : null}
          {parentVariationIndex != null ? (
            <a
              href={`#peldano-${parentVariationIndex}`}
              className="font-mono text-[10px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              title={`Deriva del peldaño ${parentVariationIndex}`}
            >
              de #{parentVariationIndex}
            </a>
          ) : null}
        </span>
      </td>

      {/* Acciones */}
      <td className={cn(CELL, "text-right")}>
        {copyDiscipline ? (
          <LadderCopyActions
            structure={structure}
            description={rung.description}
            disciplineCode={copyDiscipline}
            warmup={warmupPiece}
            cooldown={cooldownPiece}
            className="justify-end"
          />
        ) : null}
      </td>
    </tr>
  );
}

/* -------------------------------------------------------------------------- */
/* Public component                                                            */
/* -------------------------------------------------------------------------- */

const HEAD_CELL =
  "sticky top-0 z-10 border-b bg-background px-2 py-1.5 text-[10px] font-medium text-foreground/70";

export function BlockLadderView({
  rungs,
  disciplineCode,
  warmupPiece,
  cooldownPiece,
}: BlockLadderViewProps) {
  if (rungs.length === 0) {
    return (
      <p className="rounded-lg border border-dashed bg-muted/20 px-4 py-6 text-center text-sm italic text-muted-foreground">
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
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-md border">
        <table
          className="w-full min-w-[768px] table-fixed border-separate border-spacing-0 text-xs"
          aria-label="Escalera de progresión"
        >
          {/* `min-w` + `overflow-x-auto` en el envoltorio: por debajo de ~768px
              la tabla desplaza en horizontal en vez de aplastar la notación
              (en móvil se lee desplazando, no truncando). */}
          <colgroup>
            <col style={{ width: "36px" }} />
            <col />
            <col style={{ width: "70px" }} />
            <col style={{ width: "70px" }} />
            <col style={{ width: "88px" }} />
            <col style={{ width: "100px" }} />
            <col style={{ width: "112px" }} />
            <col style={{ width: "64px" }} />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className={cn(HEAD_CELL, "text-center")}>
                <span className="sr-only">Peldaño</span>
                <span aria-hidden="true">Nº</span>
              </th>
              <th scope="col" className={cn(HEAD_CELL, "text-left")}>
                Notación
              </th>
              <th scope="col" className={cn(HEAD_CELL, "text-right")}>
                Volumen
              </th>
              <th scope="col" className={cn(HEAD_CELL, "text-right")}>
                Duración
              </th>
              <th scope="col" className={cn(HEAD_CELL, "text-left")}>
                Zonas
              </th>
              <th scope="col" className={cn(HEAD_CELL, "text-left")}>
                Continuidad
              </th>
              <th scope="col" className={cn(HEAD_CELL, "text-left")}>
                Origen
              </th>
              <th scope="col" className={cn(HEAD_CELL, "text-right")}>
                <span className="sr-only">Acciones</span>
                <span aria-hidden="true">·</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((rung) => (
              <LadderRungRow
                key={rung.id}
                rung={rung}
                isPeak={rung.variation_index === peakIndex}
                disciplineCode={disciplineCode}
                lineage={lineages.get(rung.id)}
                warmupPiece={warmupPiece}
                cooldownPiece={cooldownPiece}
              />
            ))}
          </tbody>
        </table>
      </div>

      {/* Leyenda de continuidad + recuento, en una sola línea de pie. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
        {(["fragmentado", "mixto", "continuo"] as const).map((c) => (
          <span key={c} className="inline-flex items-center gap-1">
            <ContinuityDots continuity={c} />
            {c}
          </span>
        ))}
        <span className="ml-auto tabular-nums">
          {sorted.length} {sorted.length === 1 ? "peldaño" : "peldaños"}
        </span>
      </div>

      {/* Señal discreta de cobertura, ANTES de que el coach copie/exporte
          nada — no al descubrirlo después. Solo natación: es el caso
          "siempre aplica a todo el bloque" (el fichero .zwo que generamos es
          de Zwift, que no tiene modo de nado — NO es una limitación de
          TrainingPeaks, que sí modela piscina estructurada de forma nativa,
          ver docs/specs/trainingpeaks-export/formato.md §3.1; lo que no
          tenemos es una vía de auto-servicio hasta ahí, solo a mano en su
          Workout Builder). El caso "depende del contenido" (series de
          carrera/bici por distancia) ya se avisa POR PELDAÑO en el `title`
          de sus botones de copiar (`LadderCopyActions`), donde es preciso en
          vez de genérico. Tipografía + color, sin caja nueva (docs/ui-review). */}
      {disciplineCode === "natacion" ? (
        <p className="text-[11px] text-muted-foreground">
          Natación: el fichero .zwo (Zwift) no admite piscina estructurada,
          así que estos peldaños llegan siempre como texto (Copiar) — no es
          una limitación de TrainingPeaks, que sí la modela: se puede
          construir a mano en su Workout Builder.
        </p>
      ) : null}
    </div>
  );
}
