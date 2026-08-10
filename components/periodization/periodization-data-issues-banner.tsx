"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { PeriodizationDataIssue } from "@/lib/periodization/queries";

/**
 * periodization-data-issues-banner.tsx — aviso cuando una o más de las
 * consultas SECUNDARIAS de `fetchPeriodizationById` fallaron
 * (`PeriodizationDetail.data_issues`, ver lib/periodization/queries.ts).
 *
 * MISMO PATRÓN que `FotoDataIssuesBanner` (components/periodization/
 * periodization-foto.tsx, bugfix hermano del mismo día para
 * `PeriodizationFoto.data_issues`) — deliberadamente NO reinventado, solo
 * adaptado a las 3 consultas que puede fallar aquí (asignaciones / workouts /
 * sesiones). Q1 (existe el plan) ya se propaga como excepción — si esta
 * página llegó a renderizar, el ESQUELETO del plan es de fiar; lo que puede
 * faltar es el DETALLE (qué entreno hay cada día).
 *
 * Vive a nivel de página (junto a `<PlanWarnings>`), no dentro de una pestaña:
 * un plan con 214 asignaciones que se pintó con `assignments: []` por un
 * timeout debe avisar en Resumen/Calendario/Cumplimiento, no solo donde el
 * coach mire primero.
 */

const DATA_ISSUE_LABELS: Record<PeriodizationDataIssue["query"], string> = {
  assignments: "las sesiones asignadas al calendario",
  workouts: "el detalle de los entrenos del catálogo",
  sessions: "el detalle de las sesiones (calentamiento, vuelta a la calma, segmentos)",
};

export function PeriodizationDataIssuesBanner({
  issues,
}: {
  issues: PeriodizationDataIssue[] | undefined;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  if (!issues || issues.length === 0) return null;

  const labels = [...new Set(issues.map((i) => DATA_ISSUE_LABELS[i.query] ?? i.query))];

  return (
    <div className="w-full rounded-xl border border-red-300/60 bg-red-50 p-3 dark:border-red-700/50 dark:bg-red-950/30">
      <div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-red-800 dark:text-red-300">
        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
        Datos incompletos: fallo al leer la base de datos
      </div>
      <p className="text-[13px] leading-snug text-red-800/90 dark:text-red-200/90">
        No se pudo leer: <strong>{labels.join(", ")}</strong>. Suele ser un
        timeout transitorio por carga alta. Si el calendario de abajo se ve
        vacío o incompleto, <strong>no es que el plan esté vacío</strong> —
        no se pudo confirmar. No lo interpretes como "sin asignar" hasta
        reintentar.
      </p>
      <div className="mt-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => startTransition(() => router.refresh())}
          disabled={isPending}
        >
          {isPending ? "Reintentando…" : "Reintentar"}
        </Button>
      </div>
    </div>
  );
}
