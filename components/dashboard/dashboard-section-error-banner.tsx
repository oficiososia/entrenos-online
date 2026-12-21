"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { Aviso } from "@/components/ui/aviso";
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
    <Aviso
      tono="error"
      rol="alert"
      titulo={`No se pudo leer ${label}`}
      acciones={
        <Button
          variant="outline"
          className="min-h-11"
          onClick={() => startTransition(() => router.refresh())}
          disabled={isPending}
        >
          {isPending ? "Reintentando…" : "Reintentar"}
        </Button>
      }
    >
      Vuelve a intentarlo: suele ser un corte pasajero.
    </Aviso>
  );
}
