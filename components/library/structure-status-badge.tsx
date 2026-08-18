/**
 * Indicador sutil del estado de las CUENTAS de un entreno — volumen, duración
 * y zonas, que salen de haber sabido interpretar su notación.
 *
 * - `parsed`   → no muestra nada (se entendió entera, sin ruido).
 * - `manual`   → no muestra nada (estructura editada a mano, igualmente válida).
 * - `partial`  → "Cuentas incompletas".
 * - `unparsed` → "Sin cuentas".
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ CAMBIÓ EL TEXTO Y EL COLOR (2026-08-18)
 * ---------------------------------------------------------------------------
 * Decía «Leído a medias» sobre una pastilla ámbar. Dos problemas del
 * entrenador, los dos justos:
 *
 * 1. **El texto hablaba de nosotros, no de él.** «Leído a medias» describe
 *    nuestro parser. A él lo que le afecta es qué cifras de la pantalla se
 *    quedan cortas — y eso es lo que dice ahora el texto.
 * 2. **El ámbar es color de alarma y esto no es una alarma.** No hay nada roto
 *    ni nada que él deba arreglar: su notación está entera y a la vista; lo que
 *    falta son NUESTRAS cuentas. Va en gris, del tamaño de una nota al margen.
 *
 * OJO AL SITIO DONDE YA NO SE USA: la escalera de progresión
 * (`block-ladder-view.tsx`) pintaba uno de estos POR FILA. En una escalera de
 * diez peldaños con la misma notación eso eran diez pastillas idénticas — cero
 * información y un muro de color. Allí el aviso se da UNA vez, al pie de la
 * tabla. Este componente queda para los sitios donde se mira UN entreno suelto
 * (`block-detail-structure-view.tsx`), que es donde una marca por pieza sí dice
 * algo.
 */

import * as React from "react";
import { cn } from "@/lib/utils";
import type { StructureStatus } from "@/lib/workouts/structure";

interface StructureStatusBadgeProps {
  status: StructureStatus | null | undefined;
  className?: string;
}

/** Nota al margen: gris, sin relleno de color, sin forma de alarma. */
const NOTA =
  "inline-flex items-center text-xs font-medium leading-none text-muted-foreground";

export function StructureStatusBadge({
  status,
  className,
}: StructureStatusBadgeProps) {
  if (!status || status === "parsed" || status === "manual") {
    return null;
  }

  if (status === "partial") {
    return (
      <span
        className={cn(NOTA, className)}
        title="Su notación está entera; lo que puede quedarse corto es lo que calculamos a partir de ella (volumen, duración y zonas)"
      >
        Cuentas incompletas
      </span>
    );
  }

  // unparsed
  return (
    <span
      className={cn(NOTA, className)}
      title="No hemos sacado volumen, duración ni zonas de esta notación"
    >
      Sin cuentas
    </span>
  );
}
