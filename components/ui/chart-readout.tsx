"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * Lectura de un gráfico con el dedo.
 *
 * Los gráficos de la app (curva de carga, curvas de potencia y de ritmo,
 * consumo diario) explicaban cada punto con un `<title>` de SVG o un `title=`:
 * un tooltip nativo que SOLO sale al pasar el ratón. En el iPad no hay hover y
 * esos números no existían. Este envoltorio añade, solo con puntero grueso
 * (`pointer: coarse`), lo que falta: tocar o arrastrar el dedo por el gráfico
 * elige el punto más cercano y escribe su texto en una línea debajo
 * (`role="status"`, así también lo lee un lector de pantalla), con una guía
 * vertical sobre el gráfico.
 *
 * Con ratón NO cambia nada: ni la línea de lectura ni la guía se pintan, y los
 * `<title>` de siempre siguen donde estaban. Un puntero de ratón se ignora
 * adrede (`pointerType === "mouse"`) para que ni el arrastre ni el hover
 * dibujen nada en escritorio.
 *
 * Cómo se elige el punto, según el gráfico:
 *  - Gráfico SVG o de ejes calculados: se pasa `xs` (la posición de cada punto
 *    como fracción 0..1 del ancho del gráfico) y gana el punto más cercano en
 *    horizontal.
 *  - Gráfico de elementos (las barras del consumo diario): cada elemento lleva
 *    `data-chart-stop="<índice>"` y gana el de centro más cercano al dedo; así
 *    funciona aunque el gráfico tenga su propio scroll horizontal.
 *
 * `textos[i]` es lo que se escribe para el punto `i`. Todo son datos simples:
 * este componente cruza la frontera servidor→cliente con strings y números, y
 * los gráficos que lo usan siguen siendo componentes de servidor.
 */
export function ChartReadout({
  textos,
  xs,
  pista = "Toca o arrastra por el gráfico para ver el valor de cada punto.",
  className,
  marcoClassName,
  children,
}: {
  textos: string[]
  /** Posición horizontal de cada punto como fracción (0..1) del ancho del gráfico. */
  xs?: number[]
  pista?: string
  /** Clases del contenedor de todo (gráfico + línea de lectura). */
  className?: string
  /** Clases del marco que envuelve solo el gráfico (p. ej. `[&>svg]:block`). */
  marcoClassName?: string
  children: React.ReactNode
}) {
  const marco = React.useRef<HTMLDivElement | null>(null)
  const [activo, setActivo] = React.useState<number | null>(null)

  function elegir(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" || textos.length === 0) return
    const el = marco.current
    if (!el) return
    const paradas = el.querySelectorAll<HTMLElement>("[data-chart-stop]")
    let mejor = -1
    let mejorDist = Infinity
    if (paradas.length > 0) {
      paradas.forEach((p) => {
        const r = p.getBoundingClientRect()
        const d = Math.abs(r.left + r.width / 2 - e.clientX)
        if (d < mejorDist) {
          mejorDist = d
          mejor = Number(p.dataset.chartStop)
        }
      })
    } else if (xs && xs.length > 0) {
      const r = el.getBoundingClientRect()
      if (r.width <= 0) return
      const f = (e.clientX - r.left) / r.width
      xs.forEach((x, i) => {
        const d = Math.abs(x - f)
        if (d < mejorDist) {
          mejorDist = d
          mejor = i
        }
      })
    }
    if (mejor >= 0 && mejor < textos.length) setActivo(mejor)
  }

  const guia = activo != null && xs ? xs[activo] : null

  return (
    <div data-slot="chart-readout" className={className}>
      <div
        ref={marco}
        data-slot="chart-readout-frame"
        // `pan-y`: el dedo en vertical sigue desplazando la página; en horizontal
        // arrastra por el gráfico.
        style={{ touchAction: "pan-y" }}
        className={cn("relative", marcoClassName)}
        onPointerDown={elegir}
        onPointerMove={elegir}
      >
        {children}
        {guia != null ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 hidden w-px bg-foreground/40 pointer-coarse:block"
            style={{ left: `${guia * 100}%` }}
          />
        ) : null}
      </div>
      {textos.length > 0 ? (
        <p
          role="status"
          aria-live="polite"
          data-slot="chart-readout-text"
          className="mt-1 hidden min-h-5 text-xs tabular-nums text-muted-foreground pointer-coarse:block"
        >
          {activo != null ? (
            <span className="text-foreground">{textos[activo]}</span>
          ) : (
            pista
          )}
        </p>
      ) : null}
    </div>
  )
}
