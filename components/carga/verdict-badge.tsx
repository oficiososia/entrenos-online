import { Badge } from "@/components/ui/badge";
import type { Verdict, VerdictKind } from "@/lib/actividades/match";

const TONE: Record<VerdictKind, string> = {
  ok: "border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
  partial:
    "border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  off: "border-red-300 bg-red-100 text-red-800 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300",
  mismatch:
    "border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  "no-data":
    "border-border bg-muted text-muted-foreground",
};

export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  return (
    <Badge
      variant="outline"
      className={"font-mono text-[10px] uppercase tracking-wide " + TONE[verdict.kind]}
      title={verdict.reasons.join(" ")}
    >
      {verdict.label}
    </Badge>
  );
}
