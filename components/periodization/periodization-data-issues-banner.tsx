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
 *
 * DOS BANNERS ROJOS IGUALES — resuelto. "Mismo patrón" había degenerado en
 * mismo TEXTO: este banner y el de la foto decían palabra por palabra "No se
 * han podido cargar todos los datos. Vuelve a intentarlo." con el mismo botón
 * "Reintentar". En la pestaña "Foto", con las dos consultas caídas, salían los
 * dos apilados y parecían el mismo aviso duplicado por un fallo de render.
 * Cada uno dice ahora DE QUÉ habla —éste, el detalle del plan; el otro, la
 * rejilla de la foto— y QUÉ falta exactamente, así que se leen como lo que
 * son: dos lecturas distintas que fallaron. Siguen siendo dos avisos a
 * propósito: fallan por separado y se reintentan por separado.
 */

/**
 * Qué se quedó sin leer, dicho para el coach y no con el nombre de la
 * consulta. Nada de "Q2/Q3a/Q3b": lo que le importa es qué parte de la
 * pantalla puede estar mintiendo por omisión.
 */
const ETIQUETA_CONSULTA: Record<PeriodizationDataIssue["query"], string> = {
  assignments: "qué entreno hay puesto cada día",
  workouts: "los entrenos del catálogo que usa el plan",
  sessions: "las sesiones completas que usa el plan",
  strength_items: "los ejercicios de las sesiones de fuerza",
  piezas_del_bloque: "los calentamientos y vueltas a la calma con los que se cuenta la carga",
};

export function PeriodizationDataIssuesBanner({
  issues,
}: {
  issues: PeriodizationDataIssue[] | undefined;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  if (!issues || issues.length === 0) return null;

  // Una consulta puede fallar más de una vez; el coach no necesita saberlo.
  const faltan = [...new Set(issues.map((i) => ETIQUETA_CONSULTA[i.query]))];

  return (
    <div className="w-full rounded-xl border border-red-300/60 bg-red-50 p-3 dark:border-red-700/50 dark:bg-red-950/30">
      <div className="flex items-center gap-2 text-sm font-medium text-red-800 dark:text-red-300">
        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
        No hemos podido leer el detalle de este plan.
      </div>
      {/* Sin esto, "faltan datos" y "no hay datos" se leen igual: el plan
          aparece vacío y parece recién creado. Nombrar lo que falta es lo que
          convierte el aviso en información. */}
      <p className="mt-1 text-xs text-red-800/90 dark:text-red-300/90">
        Falta por cargar {faltan.join(" y ")}. Lo que ves de eso puede estar
        incompleto — no es que no haya nada.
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
