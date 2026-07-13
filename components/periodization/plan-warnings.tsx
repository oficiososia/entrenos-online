import { AlertTriangle } from "lucide-react";

/**
 * Banda de avisos del motor de periodización (plan_warnings): honestidad
 * visible — ventana insuficiente, datos asumidos, sin evento… El motor los
 * persiste en cada generación de la foto (lib/periodization/plan-warnings.ts);
 * aquí solo se pintan. Sin avisos no se renderiza nada.
 */

export interface PlanWarningRow {
  code: string;
  message: string;
}

export function PlanWarnings({ warnings }: { warnings: PlanWarningRow[] }) {
  if (!warnings || warnings.length === 0) return null;
  return (
    <section
      aria-label="Avisos del plan"
      className="rounded-xl border border-amber-300/60 bg-amber-50 p-3 dark:border-amber-700/50 dark:bg-amber-950/30"
    >
      <div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-amber-800 dark:text-amber-300">
        <AlertTriangle className="h-4 w-4" aria-hidden />
        Avisos del motor de planificación
      </div>
      <ul className="list-disc space-y-1 pl-5 text-[13px] leading-snug text-amber-800/90 dark:text-amber-200/90">
        {warnings.map((w, i) => (
          // key estable pero defensivo ante duplicados de `code`: el motor ya
          // hace upsert por (periodization_id, code) (plan-warnings.ts), pero
          // el índice evita una key de React duplicada si algo se cuela.
          <li key={`${w.code}-${i}`}>{w.message}</li>
        ))}
      </ul>
    </section>
  );
}
