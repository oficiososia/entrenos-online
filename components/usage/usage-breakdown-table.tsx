import * as React from "react";
import {
  MessagesSquare,
  CalendarRange,
  Mic,
  Waves,
  Library,
  Database,
  CircleHelp,
} from "lucide-react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import { TASK_META, isKnownTask, taskHint, taskLabel } from "@/lib/ai/usage-labels";

/**
 * Desglose del gasto POR TAREA — la pregunta que el coach hacía mirando esta
 * pantalla: "¿en qué se ha gastado?". Antes agrupaba por el `kind` viejo
 * (chat/plan/voice), que además descartaba en silencio cualquier fila con otro
 * valor; ahora agrupa por `ai_usage.task`, que es el `AiTask` real de
 * `lib/ai/model-config.ts`.
 */
export interface UsageBreakdownRow {
  /** `ai_usage.task`. `null` en las filas anteriores a la migración. */
  task: string | null;
  calls: number;
  prompt_tokens: number;
  completion_tokens: number;
  cost_real: number;
  /** `null` cuando la tarea no tiene equivalente comparable (voz, embeddings). */
  cost_sonnet: number | null;
}

interface UsageBreakdownTableProps {
  rows: UsageBreakdownRow[];
  formatUsd: (value: number) => string;
  formatInt: (value: number) => string;
}

type Group = (typeof TASK_META)[keyof typeof TASK_META]["group"];

const GROUP_ICON: Record<Group, React.ComponentType<{ className?: string }>> = {
  copiloto: MessagesSquare,
  natacion: Waves,
  planificacion: CalendarRange,
  biblioteca: Library,
  soporte: Database,
};

function iconFor(task: string | null): React.ComponentType<{ className?: string }> {
  if (!isKnownTask(task)) return CircleHelp;
  if (task === "voice_transcription") return Mic;
  return GROUP_ICON[TASK_META[task].group];
}

/**
 * Columna Δ — convención: positivo = ahorro = bueno (verde, prefijo "+").
 *   saving = (sonnet − real) / sonnet × 100
 *   +N% → pagamos N% MENOS que el hipotético Sonnet → ahorro.
 *   −N% → pagamos N% MÁS  que el hipotético Sonnet → sobre-coste.
 * Coherente con `formatPct(savingPct)` en page.tsx, donde positivo es verde.
 */
function deltaPct(real: number, sonnet: number | null): string {
  if (sonnet == null || sonnet === 0) return "—";
  const pct = ((sonnet - real) / sonnet) * 100;
  // pct > 0 → real < sonnet → ahorramos: "+"
  // pct < 0 → real > sonnet → sobre-coste: "−"
  const sign = pct > 0 ? "+" : pct < 0 ? "−" : "";
  return `${sign}${formatNumber(Math.abs(pct), 1)}%`;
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
      <p className="text-sm text-muted-foreground">No hay datos en este rango.</p>
    );
  }

  // Lo más caro arriba: es el orden en el que se mira una factura.
  const sorted = [...rows].sort((a, b) => b.cost_real - a.cost_real);
  const total = sorted.reduce((acc, r) => acc + r.cost_real, 0);

  return (
    <div className="rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-[280px]">Tarea</TableHead>
            <TableHead className="text-right">Llamadas</TableHead>
            <TableHead className="text-right">Tokens</TableHead>
            <TableHead className="text-right">Coste real</TableHead>
            <TableHead className="w-[110px] text-right">% del total</TableHead>
            <TableHead className="text-right">Hipotético Sonnet</TableHead>
            <TableHead className="text-right">Δ</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.map((row) => {
            const Icon = iconFor(row.task);
            const tokens = row.prompt_tokens + row.completion_tokens;
            const hint = taskHint(row.task);
            const share = total > 0 ? (row.cost_real / total) * 100 : 0;
            const isVoice = row.task === "voice_transcription";
            return (
              <TableRow key={row.task ?? "__sin_task__"}>
                <TableCell>
                  <span className="flex items-start gap-2">
                    <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <span className="flex flex-col">
                      <span className="font-medium text-foreground">
                        {taskLabel(row.task)}
                      </span>
                      {hint ? (
                        <span className="text-xs text-muted-foreground">{hint}</span>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Llamadas anteriores al desglose por tarea.
                        </span>
                      )}
                    </span>
                  </span>
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-foreground">
                  {formatInt(row.calls)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                  {isVoice ? "—" : formatInt(tokens)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-foreground">
                  {formatUsd(row.cost_real)}
                </TableCell>
                <TableCell className="text-right">
                  <span className="flex items-center justify-end gap-2">
                    <span
                      className="h-1.5 w-12 overflow-hidden rounded-full bg-muted"
                      aria-hidden
                    >
                      <span
                        className="block h-full rounded-full bg-foreground/70"
                        style={{ width: `${Math.min(100, Math.max(0, share))}%` }}
                      />
                    </span>
                    <span className="w-10 font-mono text-xs tabular-nums text-muted-foreground">
                      {formatNumber(share, 1)}%
                    </span>
                  </span>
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
