import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button touch-target inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // `[a]:hover:` sólo casa con <a>, así que la variante primaria —la del
        // CTA de cada pantalla— era la ÚNICA sin estado :hover cuando se
        // renderiza como <button> (todas las demás usan `hover:` a secas).
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        outline:
          "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80 aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        icon: "size-8",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  // Base UI's <Button> defaults to `nativeButton: true`, which warns when
  // `render` is something other than a native <button> (e.g. <Link> / <a>).
  // When a render prop is provided and the consumer hasn't set the flag
  // explicitly, we opt out of native-button semantics for them.
  const hasRender = props.render !== undefined && props.render !== null
  const finalProps =
    hasRender && props.nativeButton === undefined
      ? { ...props, nativeButton: false as const }
      : props

  // OJO: este botón NO se inventa un `data-slot` propio. El `data-slot` lo pone
  // el primitivo que lo compone (`Dialog.Trigger`, `Sheet.Trigger`,
  // `AlertDialog.Action`…) y aquí sólo se deja pasar.
  //
  // Por qué, que costó dos viajes averiguarlo: este fichero es el ÚNICO de los
  // primitivos que componen sin `"use client"` (dialog, sheet, alert-dialog y
  // select sí lo llevan). Al ser un componente de servidor, cuando una página
  // RSC crea el elemento y lo pasa como prop a un componente de cliente
  // —`<DictatePieceDialog trigger={<Button/>}/>` en /library— React lo RENDERIZA
  // en la pasada RSC y congela su salida en el payload. En ese momento el botón
  // todavía no está compuesto, así que se congelaba `data-slot="button"`; el
  // cliente hidrata desde ese payload y, como Base UI resuelve
  // `mergeProps(props, render.props)` dejando ganar a `render.props`, el valor
  // congelado se imponía al del primitivo. El HTML del servidor, en cambio, se
  // pinta con el botón YA compuesto y ahí ganaba `dialog-trigger`. De ahí el
  // desajuste de hidratación: servidor `dialog-trigger` vs cliente `button`.
  //
  // Mover el atributo delante o detrás del spread NO lo arregla: se han probado
  // las dos posiciones (la de antes del 2026-08-09 y la de después) y el síntoma
  // fue idéntico en ambas. Lo que lo arregla es que no haya dos valores en
  // disputa. No se le pone `"use client"` porque `buttonVariants` se llama desde
  // componentes de servidor y pasaría a ser una referencia de cliente.
  return (
    <ButtonPrimitive
      className={cn(buttonVariants({ variant, size, className }))}
      {...finalProps}
    />
  )
}

export { Button, buttonVariants }
