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

export function PeriodizationDataIssuesBanner({
  issues,
}: {
  issues: PeriodizationDataIssue[] | undefined;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  if (!issues || issues.length === 0) return null;

  return (
    <div className="w-full rounded-xl border border-red-300/60 bg-red-50 p-3 dark:border-red-700/50 dark:bg-red-950/30">
      <div className="flex items-center gap-2 text-sm font-medium text-red-800 dark:text-red-300">
        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
        No se han podido cargar todos los datos. Vuelve a intentarlo.
      </div>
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
