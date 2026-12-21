/**
 * EL SELECTOR NATIVO (rediseño iPhone, 21-dic-2026): un `<select>` de verdad
 * con el aspecto iOS de la app (relleno suave, 34 px, chevron, foco y estado
 * abierto). Lo usan todos los desplegables que eran `<select>` sueltos.
 *
 * Por qué nativo y no el `Select` de base-ui (`components/ui/select.tsx`):
 *   - el formulario, los `name`, los `value` y los `onChange` siguen igual;
 *   - en iPad y móvil abre la rueda del sistema, que es lo que espera el dedo;
 *   - los tests que usan `getByRole("combobox")` y `selectOptions` siguen
 *     valiendo.
 * El `Select` de base-ui comparte la misma caja (`CLASE_CAJA_DE_SELECTOR`) y
 * pone la hoja flotante con desenfoque y la marca en la opción elegida.
 *
 *   tamano  "normal" (34 px) · "pequeno" (28 px, filas densas).
 *   envoltorio  clases de la caja que lo envuelve (anchos: `w-40`, `flex-1`…).
 */
import * as React from "react";
import { ChevronDownIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/** La caja de un desplegable: la comparten el selector nativo y el de base-ui. */
export const CLASE_CAJA_DE_SELECTOR =
  "rounded-[10px] border border-transparent bg-[color-mix(in_oklab,var(--muted)_80%,transparent)] text-sm text-foreground shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_6%,transparent)] transition-[background-color,box-shadow,border-color] duration-150 hover:bg-muted focus-visible:border-ring foco-campo disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/40 dark:hover:bg-input/60";

export function Selector({
  className,
  envoltorio,
  tamano = "normal",
  children,
  ...props
}: React.ComponentProps<"select"> & {
  envoltorio?: string;
  tamano?: "normal" | "pequeno";
}) {
  return (
    <span
      data-slot="selector"
      className={cn("relative inline-flex min-w-0 align-middle", envoltorio)}
    >
      <select
        data-slot="selector-nativo"
        className={cn(
          CLASE_CAJA_DE_SELECTOR,
          "w-full min-w-0 cursor-pointer appearance-none truncate pr-8 pl-3 dark:[color-scheme:dark]",
          tamano === "pequeno" ? "h-7 rounded-[8px] pl-2.5 text-[13px]" : "h-[34px] pointer-coarse:h-11 pointer-coarse:text-base",
          "open:border-ring",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDownIcon
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground",
          tamano === "pequeno" ? "size-3.5" : "size-4",
        )}
      />
    </span>
  );
}
