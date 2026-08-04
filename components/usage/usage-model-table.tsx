import * as React from "react";
import { Cpu } from "lucide-react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { MODEL_PRICING, type ModelKey } from "@/lib/ai/pricing";
import { modelLabel } from "@/lib/ai/usage-labels";

/**
 * El otro corte de la misma factura: por MODELO. Responde a "¿cuánto me cuesta
 * cada motor?" y hace visible el precio unitario de cada uno, que es lo que
 * permite decidir si una tarea debería bajar de gpt-5 a mini (o subir).
 */
export interface UsageModelRow {
  model: string;
  calls: number;
  prompt_tokens: number;
  completion_tokens: number;
  cost_real: number;
}

interface UsageModelTableProps {
  rows: UsageModelRow[];
  formatUsd: (value: number) => string;
  formatInt: (value: number) => string;
}

function priceLabel(model: string): string {
  const p = MODEL_PRICING[model as ModelKey];
  if (!p) return model === "whisper-1" ? "$0.006 / min" : "—";
  if (p.output_per_m === 0) return `$${p.input_per_m} / M entrada`;
  return `$${p.input_per_m} · $${p.output_per_m} / M`;
}

export function UsageModelTable({
  rows,
  formatUsd,
  formatInt,
}: UsageModelTableProps) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">No hay datos en este rango.</p>
    );
  }

  const sorted = [...rows].sort((a, b) => b.cost_real - a.cost_real);

  return (
    <div className="rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-[220px]">Modelo</TableHead>
            <TableHead>Tarifa</TableHead>
            <TableHead className="text-right">Llamadas</TableHead>
            <TableHead className="text-right">Tokens</TableHead>
            <TableHead className="text-right">Coste real</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.map((row) => (
            <TableRow key={row.model}>
              <TableCell>
                <span className="inline-flex items-center gap-2 font-medium text-foreground">
                  <Cpu className="size-4 text-muted-foreground" />
                  {modelLabel(row.model)}
                </span>
              </TableCell>
              <TableCell className="font-mono text-xs tabular-nums text-muted-foreground">
                {priceLabel(row.model)}
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums text-foreground">
                {formatInt(row.calls)}
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                {row.model === "whisper-1"
                  ? "—"
                  : formatInt(row.prompt_tokens + row.completion_tokens)}
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums text-foreground">
                {formatUsd(row.cost_real)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
