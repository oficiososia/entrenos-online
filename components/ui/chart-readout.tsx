"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * LA LECTURA DE UN GRÁFICO — con el ratón encima o con el dedo (iPad).
 *
 * Pasar el ratón, tocar o ARRASTRAR el dedo por el gráfico elige el punto más
 * cercano y pinta una guía vertical y una etiqueta flotante con su título (la
 * fecha, la duración…) y los valores EXACTOS de todas sus series, cada uno con
 * el color de su serie. Hasta el 20-oct solo respondía al dedo y escribía una
 * línea suelta debajo; el entrenador pidió el número exacto también «al
 * ponerse encima», y la etiqueta junto a la guía, no lejos de ella.
 *
 * Cómo se elige el punto:
 *  - Gráfico SVG o de ejes calculados: `xs` (la posición de cada punto como
 *    fracción 0..1 del ancho del marco) y gana el más cercano en horizontal.
 *  - Gráfico de elementos (las barras del consumo diario): cada elemento lleva
 *    `data-chart-stop="<índice>"` y gana el de centro más cercano.
 *
 * Qué se lee de cada punto: `lecturas` (título + valores con su color, y, si
 * se dan, la altura de cada serie como fracción 0..1 del marco para marcar su
 * punto), o `textos` (una línea por punto, el modo de siempre).
 *
 * El dedo captura el puntero (`setPointerCapture`) para que el arrastre siga
 * aunque salga del marco; `touch-action: pan-y` deja el desplazamiento
 * vertical de la página al dedo. La etiqueta se queda al soltar el dedo; con
 * el ratón se va al salir. Para lectores de pantalla, la misma lectura en un
 * `role="status"` oculto. Datos simples: los gráficos que lo usan pueden
 * seguir siendo componentes de servidor.
 */
export interface LecturaDePunto {
  titulo: string
  valores?: ReadonlyArray<{ nombre: string; valor: string; color?: string }>
  /** Altura de cada serie en ese punto, fracción 0..1 del alto del marco (0 = arriba). */
  ys?: ReadonlyArray<{ y: number; color: string }>
}

export function ChartReadout({
  textos,
  lecturas,
  xs,
  className,
  marcoClassName,
  children,
}: {
  textos?: string[]
  lecturas?: LecturaDePunto[]
  /** Posición horizontal de cada punto como fracción (0..1) del ancho del gráfico. */
  xs?: number[]
  /** Clases del contenedor de todo. */
  className?: string
  /** Clases del marco que envuelve el gráfico (p. ej. `[&>svg]:block`). */
  marcoClassName?: string
  children: React.ReactNode
}) {
  const puntos: LecturaDePunto[] = lecturas ?? (textos ?? []).map((t) => ({ titulo: t }))
  const marco = React.useRef<HTMLDivElement | null>(null)
  const [activo, setActivo] = React.useState<{ i: number; x: number } | null>(null)

  function elegir(e: React.PointerEvent<HTMLDivElement>) {
    if (puntos.length === 0) return
    const el = marco.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const ancho = r.width > 0 ? r.width : 1
    const paradas = el.querySelectorAll<HTMLElement>("[data-chart-stop]")
    let mejor = -1
    let mejorDist = Infinity
    let x = 0
    if (paradas.length > 0) {
      paradas.forEach((p) => {
        const c = p.getBoundingClientRect()
        const centro = c.left + c.width / 2
        const d = Math.abs(centro - e.clientX)
        if (d < mejorDist) {
          mejorDist = d
          mejor = Number(p.dataset.chartStop)
          x = (centro - r.left) / ancho
        }
      })
    } else if (xs && xs.length > 0 && r.width > 0) {
      const f = (e.clientX - r.left) / r.width
      xs.forEach((xi, i) => {
        const d = Math.abs(xi - f)
        if (d < mejorDist) {
          mejorDist = d
          mejor = i
          x = xi
        }
      })
    }
    if (mejor >= 0 && mejor < puntos.length) setActivo({ i: mejor, x: Math.min(1, Math.max(0, x)) })
  }

  function empezar(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse") {
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId)
      } catch {
        // Sin captura (jsdom, puntero ya suelto): el arrastre sigue dentro del marco.
      }
    }
    elegir(e)
  }

  const punto = activo ? puntos[activo.i] : null
  const aLaDerecha = activo ? activo.x > 0.55 : false
  const textoAccesible = punto
    ? [punto.titulo, ...(punto.valores ?? []).map((v) => `${v.nombre} ${v.valor}`)].join(" · ")
    : ""

  return (
    <div data-slot="chart-readout" className={className}>
      <div
        ref={marco}
        data-slot="chart-readout-frame"
        style={{ touchAction: "pan-y" }}
        className={cn("relative select-none", marcoClassName)}
        onPointerDown={empezar}
        onPointerMove={elegir}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setActivo(null)
        }}
      >
        {children}
        {activo && punto ? (
          <>
            <span
              aria-hidden="true"
              data-slot="chart-readout-guide"
              className="pointer-events-none absolute inset-y-0 w-px bg-foreground/50"
              style={{ left: `${activo.x * 100}%` }}
            />
            {punto.ys?.map((p, k) => (
              <span
                key={k}
                aria-hidden="true"
                className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background"
                style={{ left: `${activo.x * 100}%`, top: `${p.y * 100}%`, backgroundColor: p.color }}
              />
            ))}
            <div
              aria-hidden="true"
              data-slot="chart-readout-label"
              className={cn(
                "pointer-events-none absolute top-1 z-10 min-w-28 rounded-md border border-border bg-popover/95 px-2 py-1.5 text-xs text-popover-foreground shadow-md tabular-nums",
                aLaDerecha ? "-translate-x-full -ml-2" : "ml-2",
              )}
              style={{ left: `${activo.x * 100}%` }}
            >
              <div className="font-medium whitespace-nowrap">{punto.titulo}</div>
              {punto.valores?.map((v) => (
                <div key={v.nombre} className="flex items-center gap-1.5 whitespace-nowrap">
                  {v.color ? (
                    <span className="inline-block size-2 shrink-0 rounded-full" style={{ backgroundColor: v.color }} />
                  ) : null}
                  <span className="text-muted-foreground">{v.nombre}</span>
                  <span className="ml-auto pl-2 font-mono font-semibold">{v.valor}</span>
                </div>
              ))}
            </div>
          </>
        ) : null}
      </div>
      {puntos.length > 0 ? (
        <p role="status" aria-live="polite" data-slot="chart-readout-text" className="sr-only">
          {textoAccesible}
        </p>
      ) : null}
    </div>
  )
}
