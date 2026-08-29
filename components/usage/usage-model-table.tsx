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
import { formatNumber } from "@/lib/format";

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

/**
 * La tarifa del modelo. Los números salen de `MODEL_PRICING` en crudo y se
 * imprimían con el punto inglés (`$1.25 · $10 / M`), que quedaba en la MISMA
 * FILA que los `564.773` tokens —punto de MILLAR español— y que el coste en
 * coma. Tres convenciones en una línea. `precio` da los decimales que el
 * número tiene, sin inventarse ceros: `10` sigue siendo `$10`.
 */
function precio(valor: number): string {
  // Los decimales se leen del propio número, no se calculan con aritmética
  // flotante: `0.02 * 100` da `2.0000000000000004` y habría inventado un
  // tercer decimal («$0,020») en una tarifa que solo tiene dos.
  const decimales = Math.min(3, (String(valor).split(".")[1] ?? "").length);
  return `$${formatNumber(valor, decimales)}`;
}

function priceLabel(model: string): string {
  const p = MODEL_PRICING[model as ModelKey];
  if (!p) return model === "whisper-1" ? `${precio(0.006)} / min` : "—";
  if (p.output_per_m === 0) return `${precio(p.input_per_m)} / M entrada`;
  return `${precio(p.input_per_m)} · ${precio(p.output_per_m)} / M`;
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
