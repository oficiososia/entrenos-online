/**
 * Resumen compacto y fiel de los bloques de una sesión compuesta.
 *
 * Pensado para espacios MUY reducidos (la celda de la rejilla de
 * periodización): pinta TODOS los segmentos en su orden real (`position`),
 * no solo warmup/main/cooldown. Una sesión con calentamiento + técnica +
 * pre-serie + principal + vuelta a la calma muestra las 5 filas, en ese
 * orden — antes se aplanaba a 3 chips mudos (uno por warmup/main/cooldown,
 * ignorando cualquier segmento adicional).
 *
 * Reusa `SEGMENT_KIND_META` (icono/etiqueta/acento por tipo) para no
 * duplicar la fuente de verdad que ya usa `SessionSegmentRow` en el builder.
 *
 * Componente puro presentacional: sin `"use client"` (no usa hooks ni
 * handlers), igual que `ZoneBadge`/`DisciplineBadge`.
 */

import { cn } from "@/lib/utils"
import { formatDuration, formatVolume } from "@/lib/format"
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge"
import { SEGMENT_KIND_META } from "@/components/sessions/segment-kind-meta"
import type { SessionSegmentSummary } from "@/lib/periodization/queries"
import { isZoneCode } from "@/lib/workouts/codigos"

export interface SessionBlocksSummaryProps {
  /** Segmentos de la sesión. Se reordenan por `position` defensivamente. */
  segments: SessionSegmentSummary[]
  /** Nº máximo de filas visibles antes de colapsar en "+N más" (default 6). */
  maxVisible?: number
  className?: string
}

export function SessionBlocksSummary({
  segments,
  maxVisible = 6,
  className,
}: SessionBlocksSummaryProps) {
  const ordered = [...segments].sort((a, b) => a.position - b.position)

  if (ordered.length === 0) {
    return (
      <p className={cn("text-[11px] italic text-muted-foreground", className)}>
        Sin bloques.
      </p>
    )
  }

  const visible = ordered.slice(0, maxVisible)
  const hiddenCount = ordered.length - visible.length

  return (
    <ol
      aria-label="Bloques de la sesión, en orden"
      className={cn("flex flex-col gap-0.5", className)}
    >
      {visible.map((segment) => (
        <SegmentSummaryRow key={segment.id} segment={segment} />
      ))}
      {hiddenCount > 0 ? (
        <li
          className="pl-[19px] font-mono text-[11px] text-muted-foreground/70"
          aria-label={`${hiddenCount} bloques adicionales no mostrados`}
        >
          +{hiddenCount} más
        </li>
      ) : null}
    </ol>
  )
}

/** Distancia o duración corta para bloques que no son el principal. */
function segmentShortDetail(segment: SessionSegmentSummary): string | null {
  if (segment.volume_meters) return formatVolume(segment.volume_meters)
  if (segment.duration_seconds) return formatDuration(segment.duration_seconds)
  const block = segment.workout?.block
  if (block?.target_volume_meters) return formatVolume(block.target_volume_meters)
  if (block?.target_duration_seconds) return formatDuration(block.target_duration_seconds)
  return null
}

function SegmentSummaryRow({ segment }: { segment: SessionSegmentSummary }) {
  const meta = SEGMENT_KIND_META[segment.segment_kind]
  const Icon = meta.icon
  const isMain = segment.segment_kind === "main"
  const block = segment.workout?.block ?? null
  const text =
    segment.workout?.description ?? segment.custom_description ?? meta.label
  const showZone = isMain && isZoneCode(block?.zone_code)
  const detail = segmentShortDetail(segment)

  return (
    <li
      className={cn(
        // `items-start`: con el texto del bloque a dos líneas, centrar dejaba
        // el icono y la zona flotando a media altura.
        "flex items-start gap-1 rounded px-1 py-0.5",
        isMain && "bg-muted/60",
      )}
    >
      <Icon
        className={cn("size-3 shrink-0", meta.accent)}
        aria-hidden="true"
      />
      {showZone ? (
        <ZoneBadge
          code={block!.zone_code as ZoneCode}
          size="sm"
          className="shrink-0"
        />
      ) : null}
      <span
        className={cn(
          // Dos líneas, no una: en una columna de día "3550m continuo Z2" se
          // cortaba en "3550m contin…", que es justo el dato que el entrenador
          // necesita leer de un vistazo.
          // `wrap-anywhere`: un tramo sin espacios más ancho que el día no se
          // corta a media palabra; parte de línea y el tope pone el «…».
          "line-clamp-2 min-w-0 flex-1 font-mono leading-tight text-[11px] wrap-anywhere",
          isMain ? "font-semibold text-foreground" : "text-muted-foreground",
        )}
        title={text}
      >
        {text}
      </span>
      {detail && !showZone ? (
        <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground/80">
          {detail}
        </span>
      ) : null}
    </li>
  )
}
