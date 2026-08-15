"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * dashboard-section-error-banner.tsx — aviso cuando UNA sección del
 * dashboard (saludo/KPIs, roster, resumen de biblioteca) no pudo leer sus
 * datos por un motivo REAL (57014, conexión…), distinto de "columna
 * ausente" (`isMissingColumnError`, que sigue degradando en silencio como
 * hasta ahora).
 *
 * MISMO PATRÓN que `PeriodizationDataIssuesBanner`
 * (components/periodization/periodization-data-issues-banner.tsx) —
 * deliberadamente no reinventado, solo trasplantado a las tres secciones del
 * dashboard. Cada sección va en su propio `<Suspense>` y ahora también en su
 * propio `try/catch` (ver `app/(app)/dashboard/page.tsx`): un fallo en el
 * roster no debe tirar el saludo ni la biblioteca, así que el aviso vive
 * DENTRO de la sección afectada, no a nivel de página.
 *
 * Ver audit/errores-tragados-como-vacio (engram, proyecto entrenos-online):
 * antes, un timeout en `countCoachAthletes`/`fetchAthletesRaw`/
 * `countCoachPeriodizations` degradaba a `0`/`[]` — indistinguible de un
 * coach sin atletas.
 */
export function DashboardSectionErrorBanner({
  label,
}: {
  /** Qué no se pudo leer, en un sustantivo corto ("tus atletas", "el resumen de la biblioteca"). */
  label: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  return (
    <div className="w-full rounded-xl border border-red-300/60 bg-red-50 p-3 dark:border-red-700/50 dark:bg-red-950/30">
      <div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-red-800 dark:text-red-300">
        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
        No se pudo leer {label}
      </div>
      <p className="text-[13px] leading-snug text-red-800/90 dark:text-red-200/90">
        Ha fallado la lectura (suele ser un timeout transitorio por carga
        alta). <strong>No significa que no tengas nada</strong> — no se pudo
        confirmar. No lo interpretes como vacío hasta reintentar.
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
