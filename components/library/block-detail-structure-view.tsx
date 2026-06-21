/**
 * Pretty-renders the `structure` jsonb of a workout_block.
 *
 * The shape used in the modular-piece editor is:
 * {
 *   blocks: Array<{ reps, zone, duration_s, volume_m }>,
 *   description?: string
 * }
 *
 * We render description (if any) above a tidy table of interval blocks.
 * Falls back to a `<pre>` for unknown shapes so we never throw on legacy data.
 *
 * Never-mute rule: when structure is null / unparsed → renders the raw
 * `description` text instead of an empty pane. When partial → renders the
 * parsed blocks AND appends the raw description below as context.
 */

import * as React from "react";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { StructureStatusBadge } from "@/components/library/structure-status-badge";
import type { StructureStatus } from "@/lib/workouts/structure";

interface KnownIntervalBlock {
  reps: number;
  zone: string;
  duration_s: number | null;
  volume_m: number | null;
}

interface KnownStructure {
  blocks: KnownIntervalBlock[];
  description?: string;
}

function isKnownStructure(v: unknown): v is KnownStructure {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  return Array.isArray(o.blocks);
}

const KNOWN_ZONES = new Set<ZoneCode>([
  "Z1",
  "Z2",
  "Z3",
  "Z4",
  "Z5",
  "Z6",
  "Z7",
  "Z8",
]);

function formatDurS(s: number | null): string | null {
  if (s == null) return null;
  if (s < 60) return `${s}"`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem === 0 ? `${m}'` : `${m}'${rem}"`;
}

interface BlockDetailStructureViewProps {
  structure: unknown;
  /** Texto libre del bloque (siempre presente en la DB). Usado como fallback
   * cuando la estructura es nula o parcial. */
  description?: string | null;
  /** Estado de parseo — determina si se muestra el fallback y el badge. */
  structure_status?: StructureStatus | null;
}

export function BlockDetailStructureView({
  structure,
  description,
  structure_status,
}: BlockDetailStructureViewProps) {
  if (!structure) {
    // Sin estructura: mostrar la descripción raw, nunca un pane vacío.
    return (
      <div className="flex flex-col gap-2">
        <StructureStatusBadge status={structure_status ?? "unparsed"} />
        {description ? (
          <pre className="whitespace-pre-wrap font-mono text-[13px] leading-relaxed text-foreground">
            {description}
          </pre>
        ) : (
          <p className="text-sm italic text-muted-foreground">
            Sin descripción disponible.
          </p>
        )}
      </div>
    );
  }

  if (!isKnownStructure(structure)) {
    // Forma desconocida del JSON: mostrar raw + descripción de texto si existe.
    return (
      <div className="flex flex-col gap-2">
        <StructureStatusBadge status={structure_status} />
        {description ? (
          <pre className="whitespace-pre-wrap font-mono text-[13px] leading-relaxed text-foreground">
            {description}
          </pre>
        ) : null}
        <details>
          <summary className="cursor-pointer text-[11px] text-muted-foreground hover:text-foreground">
            Ver JSON raw
          </summary>
          <pre className="mt-1 overflow-x-auto rounded-md border bg-muted/30 p-3 font-mono text-xs">
            {JSON.stringify(structure, null, 2)}
          </pre>
        </details>
      </div>
    );
  }

  const blocks = structure.blocks;

  return (
    <div className="space-y-3">
      {structure_status && structure_status !== "parsed" && structure_status !== "manual" ? (
        <StructureStatusBadge status={structure_status} />
      ) : null}
      {structure.description ? (
        <p className="whitespace-pre-wrap text-sm text-foreground">
          {structure.description}
        </p>
      ) : null}

      {blocks.length === 0 ? (
        <p className="text-sm italic text-muted-foreground">
          La estructura no tiene intervalos.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                <th className="px-3 py-1.5 text-left font-medium">#</th>
                <th className="px-3 py-1.5 text-left font-medium">Reps</th>
                <th className="px-3 py-1.5 text-left font-medium">Zona</th>
                <th className="px-3 py-1.5 text-left font-medium">Duración</th>
                <th className="px-3 py-1.5 text-left font-medium">Volumen</th>
              </tr>
            </thead>
            <tbody>
              {blocks.map((b, i) => {
                const isZone = KNOWN_ZONES.has(b.zone as ZoneCode);
                const dur = formatDurS(b.duration_s);
                return (
                  <tr key={i} className="border-b last:border-0">
                    <td className="px-3 py-1.5 font-mono text-xs text-muted-foreground">
                      {i + 1}
                    </td>
                    <td className="px-3 py-1.5 font-mono tabular-nums">
                      {b.reps}×
                    </td>
                    <td className="px-3 py-1.5">
                      {isZone ? (
                        <ZoneBadge code={b.zone as ZoneCode} size="sm" />
                      ) : (
                        <span className="font-mono text-xs">{b.zone}</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 font-mono tabular-nums text-foreground">
                      {dur ?? "—"}
                    </td>
                    <td className="px-3 py-1.5 font-mono tabular-nums text-foreground">
                      {b.volume_m != null ? `${b.volume_m}m` : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Partial: append raw description below the parsed blocks as extra context. */}
      {structure_status === "partial" && description ? (
        <div className="rounded-md border border-dashed border-amber-300/60 bg-amber-50/40 p-3 dark:border-amber-700/40 dark:bg-amber-900/10">
          <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-amber-700 dark:text-amber-400">
            Descripción original
          </p>
          <pre className="whitespace-pre-wrap font-mono text-[12px] leading-relaxed text-foreground/80">
            {description}
          </pre>
        </div>
      ) : null}
    </div>
  );
}
