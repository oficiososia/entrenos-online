"use client";

/**
 * use-alto-hasta-el-final.ts — El alto máximo de una caja con scroll propio
 * para que termine en el borde inferior de la ventana: la tabla desplaza
 * DENTRO de sí con la cabecera `sticky`, y la página no se mueve. Lo usan la
 * tabla «Mis atletas» de Inicio (`components/dashboard/athlete-roster-table.tsx`)
 * y la lista de Atletas (`components/athletes/athletes-table.tsx`).
 */

import * as React from "react";

/** Por debajo de esto la tabla no encoge: mejor que desplace la página. */
const ALTO_MINIMO = 300;

/**
 * @param reserva  píxeles que quedan debajo de la caja hasta el borde (notas,
 *   relleno de la tarjeta y de la página).
 */
export function useAltoHastaElFinal(
  ref: React.RefObject<HTMLElement | null>,
  reserva: number,
): number | undefined {
  const [alto, setAlto] = React.useState<number | undefined>(undefined);
  React.useLayoutEffect(() => {
    const medir = () => {
      const el = ref.current;
      if (!el || el.offsetParent === null) return; // oculta (móvil): nada que medir
      const arriba = el.getBoundingClientRect().top + window.scrollY;
      const siguiente = Math.max(ALTO_MINIMO, Math.round(window.innerHeight - arriba - reserva));
      setAlto((prev) => (prev === siguiente ? prev : siguiente));
    };
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [ref, reserva]);
  return alto;
}
