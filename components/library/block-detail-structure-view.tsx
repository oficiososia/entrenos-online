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
 */

import * as React from "react";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";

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
}

export function BlockDetailStructureView({
  structure,
}: BlockDetailStructureViewProps) {
  if (!structure) {
    return (
      <p className="text-sm italic text-muted-foreground">
        Sin estructura definida.
      </p>
    );
  }

  if (!isKnownStructure(structure)) {
    return (
      <pre className="overflow-x-auto rounded-md border bg-muted/30 p-3 font-mono text-xs">
        {JSON.stringify(structure, null, 2)}
      </pre>
    );
  }

  const blocks = structure.blocks;

  return (
    <div className="space-y-3">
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
    </div>
  );
}
