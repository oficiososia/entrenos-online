"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * Casilla de selección con el área táctil de 44 px.
 *
 * Es el `<input type="checkbox">` nativo de siempre (mismo aspecto, mismo
 * teclado, mismo `onChange`) más una zona transparente de 44×44 px centrada en
 * él que SOLO existe con puntero grueso (`pointer: coarse`, el iPad): un
 * `<input>` no admite pseudo-elementos, así que la zona es un `<span>` hermano
 * que reenvía el toque a la casilla. Con ratón el `<span>` no se pinta
 * (`hidden`) y la casilla ocupa lo que ocupaba.
 *
 * Úsala para casillas SUELTAS (filas de una lista, cabeceras de tabla). Una
 * casilla dentro de un `<label>` con texto ya tiene como diana todo el texto:
 * no hace falta.
 *
 * El toque ampliado no se propaga al padre: una fila clicable (la tarjeta del
 * atleta, que navega al ficha) no debe abrirse por seleccionar a su atleta.
 */
function Checkbox({
  className,
  disabled,
  ref,
  ...props
}: Omit<React.ComponentProps<"input">, "type">) {
  const interno = React.useRef<HTMLInputElement | null>(null)

  const fijarRef = React.useCallback(
    (el: HTMLInputElement | null) => {
      interno.current = el
      if (typeof ref === "function") ref(el)
      else if (ref) ref.current = el
    },
    [ref]
  )

  return (
    <span className="relative inline-flex shrink-0 align-middle">
      <input
        ref={fijarRef}
        type="checkbox"
        data-slot="checkbox"
        disabled={disabled}
        className={cn("size-4", className)}
        {...props}
      />
      <span
        aria-hidden="true"
        data-slot="checkbox-touch"
        className="absolute top-1/2 left-1/2 hidden size-11 -translate-x-1/2 -translate-y-1/2 pointer-coarse:block"
        onClick={(e) => {
          e.stopPropagation()
          if (!disabled) interno.current?.click()
        }}
      />
    </span>
  )
}

export { Checkbox }
