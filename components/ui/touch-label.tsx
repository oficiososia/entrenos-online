import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * Etiqueta de un botón de icono que SOLO se ve con puntero grueso (iPad).
 *
 * En escritorio un botón de icono se explica con su `title` al pasar el ratón;
 * en el iPad no hay hover y ese `title` no existe. Esta etiqueta le pone al
 * botón un nombre corto y visible solo allí, de modo que el escritorio queda
 * exactamente como estaba. El botón conserva su `aria-label` (la etiqueta se
 * oculta a los lectores para no duplicarlo).
 *
 * Se usa junto a {@link BOTON_ICONO_CON_ETIQUETA_TACTIL}, que le quita al botón
 * su ancho cuadrado fijo (`size-7`…) para que quepa el texto.
 *
 *   <Button size="icon-sm" aria-label="Volver a atletas" className={BOTON_ICONO_CON_ETIQUETA_TACTIL}>
 *     <ArrowLeft aria-hidden="true" />
 *     <TouchLabel>Atletas</TouchLabel>
 *   </Button>
 */
function TouchLabel({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="touch-label"
      aria-hidden="true"
      className={cn("hidden text-xs font-medium pointer-coarse:inline", className)}
      {...props}
    />
  )
}

/** Clases del botón de icono que lleva un {@link TouchLabel}: ancho libre y aire para el texto. */
const BOTON_ICONO_CON_ETIQUETA_TACTIL =
  "pointer-coarse:w-auto pointer-coarse:gap-1 pointer-coarse:px-2"

export { TouchLabel, BOTON_ICONO_CON_ETIQUETA_TACTIL }
