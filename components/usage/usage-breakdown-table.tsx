import * as React from "react";
import { MessagesSquare, CalendarRange, Mic } from "lucide-react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type UsageKind = "chat" | "plan" | "voice";

export interface UsageBreakdownRow {
  kind: UsageKind;
  calls: number;
  prompt_tokens: number;
  completion_tokens: number;
  cost_real: number;
  cost_sonnet: number | null;
}

interface UsageBreakdownTableProps {
  rows: UsageBreakdownRow[];
  formatUsd: (value: number) => string;
  formatInt: (value: number) => string;
}

const KIND_META: Record<
  UsageKind,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  chat: { label: "Chat", icon: MessagesSquare },
  plan: { label: "Plan semanal", icon: CalendarRange },
  voice: { label: "Voz (Whisper)", icon: Mic },
};

function deltaPct(real: number, sonnet: number | null): string {
  if (sonnet == null || sonnet === 0) return "—";
  const pct = ((sonnet - real) / sonnet) * 100;
  const sign = pct > 0 ? "−" : pct < 0 ? "+" : "";
  return `${sign}${Math.abs(pct).toFixed(1)}%`;
}

function deltaTone(real: number, sonnet: number | null): string {
  if (sonnet == null) return "text-muted-foreground";
  if (real < sonnet) return "text-emerald-600 dark:text-emerald-400";
  if (real > sonnet) return "text-rose-600 dark:text-rose-400";
  return "text-muted-foreground";
}

export function UsageBreakdownTable({
  rows,
  formatUsd,
  formatInt,
}: UsageBreakdownTableProps) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No hay datos en este rango.
      </p>
    );
  }

  // Ordenamos por coste real descendente para que lo más caro quede arriba.
  const sorted = [...rows].sort((a, b) => b.cost_real - a.cost_real);

  return (
    <div className="rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-[140px]">Tipo</TableHead>
            <TableHead className="text-right">Llamadas</TableHead>
            <TableHead className="text-right">Tokens</TableHead>
            <TableHead className="text-right">Coste real</TableHead>
            <TableHead className="text-right">Hipotético Sonnet</TableHead>
            <TableHead className="text-right">Δ</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.map((row) => {
            const Meta = KIND_META[row.kind];
            const Icon = Meta.icon;
            const tokens = row.prompt_tokens + row.completion_tokens;
            return (
              <TableRow key={row.kind}>
                <TableCell>
                  <span className="inline-flex items-center gap-2 font-medium text-foreground">
                    <Icon className="size-4 text-muted-foreground" />
                    {Meta.label}
                  </span>
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-foreground">
                  {formatInt(row.calls)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                  {row.kind === "voice" ? "—" : formatInt(tokens)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-foreground">
                  {formatUsd(row.cost_real)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                  {row.cost_sonnet == null ? "—" : formatUsd(row.cost_sonnet)}
                </TableCell>
                <TableCell
                  className={cn(
                    "text-right font-mono tabular-nums",
                    deltaTone(row.cost_real, row.cost_sonnet),
                  )}
                >
                  {deltaPct(row.cost_real, row.cost_sonnet)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
