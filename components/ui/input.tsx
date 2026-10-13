import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"

import { cn } from "@/lib/utils"

/**
 * Un campo de texto no admite el área táctil ampliada de `touch-target`
 * (los `<input>` no tienen pseudo-elementos), así que en iPad (`pointer:
 * coarse`) crece de verdad hasta 44 px de alto. SOLO si quien lo usa no le
 * fija una altura propia (`h-7`, `h-6`…): esos son campos de rejilla densa
 * (Foto, series, pasos) donde crecer rompería la fila y se resuelven pantalla
 * a pantalla, no aquí.
 */
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  const alturaPropia = /(^|\s)h-/.test(className ?? "")
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm pointer-coarse:text-base dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        !alturaPropia && "pointer-coarse:h-11",
        className
      )}
      {...props}
    />
  )
}

export { Input }
