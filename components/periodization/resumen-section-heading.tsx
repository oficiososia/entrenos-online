import * as React from "react";

/**
 * Encabezado de sección del "Resumen" del plan.
 *
 * Es la pieza que sustituye a las cajas: el Resumen se ordenaba metiendo cada
 * dato en su propia tarjeta con borde, así que TODO pesaba lo mismo y el ojo no
 * podía agrupar nada. Ahora las secciones se separan con aire y con este
 * rótulo, y el borde queda reservado a lo que de verdad es una unidad separable
 * o accionable.
 *
 * El estilo NO es nuevo: es exactamente el `<h2>` que ya usan las pestañas
 * "Foto" y "Calendario por día" (`app/(app)/periodization/[id]/page.tsx`), para
 * que las cinco pestañas hablen el mismo idioma.
 */
export function ResumenSectionHeading({
  id,
  children,
}: {
  id: string;
  children: React.ReactNode;
}) {
  return (
    <h2
      id={id}
      className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
    >
      {children}
    </h2>
  );
}
