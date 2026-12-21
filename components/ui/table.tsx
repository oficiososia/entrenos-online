"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import {
  mascaraDeLados,
  useLadosDesplazables,
} from "@/components/ui/desplazamiento-horizontal"

function Table({
  className,
  claseContenedor,
  estiloContenedor,
  primeraColumnaFija = false,
  ...props
}: React.ComponentProps<"table"> & {
  /** Clases de la caja que desplaza (p. ej. `max-h-… overflow-y-auto` para
   *  una tabla con scroll propio y cabecera `sticky`). */
  claseContenedor?: string
  estiloContenedor?: React.CSSProperties
  /** La primera columna va `sticky` a la izquierda: no se desvanece ese lado. */
  primeraColumnaFija?: boolean
}) {
  // Una tabla más ancha que su caja desvanece el borde por el que sigue: sin
  // eso, en el iPad parecía terminada (QA 9-nov).
  const contenedor = React.useRef<HTMLDivElement>(null)
  const lados = useLadosDesplazables(contenedor)
  return (
    <div
      ref={contenedor}
      data-slot="table-container"
      className={cn("relative w-full overflow-x-auto", claseContenedor)}
      style={{
        ...mascaraDeLados(primeraColumnaFija ? { ...lados, izquierda: false } : lados),
        ...estiloContenedor,
      }}
    >
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-sm", className)}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("[&_tr]:border-b", className)}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b transition-colors hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted",
        className
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
