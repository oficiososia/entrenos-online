"use client"

import * as React from "react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

/**
 * En una pantalla táctil, tocar un aviso lo dejaba FIJO para siempre.
 *
 * Sonner pausa el reloj de cierre mientras el ratón está encima
 * (`onMouseEnter`/`onMouseMove` del contenedor → `expanded`) y solo lo
 * reanuda con `onMouseLeave`. Un toque no tiene «salir»: tras el `pointerup`
 * el navegador dispara los eventos de ratón de compatibilidad
 * (`mouseover`, `mousemove`…), Sonner cree que el ratón se ha posado sobre el
 * aviso y no lo suelta hasta que se toca OTRA cosa. Con los avisos de
 * «Deshacer» (20 s) eso eran avisos pegados a la pantalla del iPad.
 *
 * Los eventos de ratón sintetizados por un toque se descartan, en fase de
 * captura sobre `window` (antes de que React los vea: Next hidrata sobre
 * `document`, y en `document` React se registra el primero), solo dentro del
 * contenedor de avisos. El último `pointerType` visto decide si el ratón es
 * real: un iPad con ratón conectado vuelve a pausar al pasar por encima.
 */
function useIgnorarRatonSinteticoDelToque() {
  React.useEffect(() => {
    let ultimoFueToque = false
    const marcar = (e: PointerEvent) => {
      ultimoFueToque = e.pointerType === "touch" || e.pointerType === "pen"
    }
    const enAvisos = (n: EventTarget | null) =>
      n instanceof Element && n.closest("[data-sonner-toaster]") !== null
    // React deduce `onMouseEnter` de `mouseover` Y de `mouseout` (por el
    // `relatedTarget`): el ratón «llega» al aviso cuando sale del botón que se
    // acaba de tocar. Hay que cortar los tres, mirando origen y destino.
    const descartar = (e: MouseEvent) => {
      if (!ultimoFueToque) return
      if (enAvisos(e.target) || enAvisos(e.relatedTarget)) e.stopImmediatePropagation()
    }
    const opciones = { capture: true } as const
    window.addEventListener("pointerdown", marcar, opciones)
    window.addEventListener("pointermove", marcar, opciones)
    window.addEventListener("mouseover", descartar, opciones)
    window.addEventListener("mousemove", descartar, opciones)
    window.addEventListener("mouseout", descartar, opciones)
    return () => {
      window.removeEventListener("pointerdown", marcar, opciones)
      window.removeEventListener("pointermove", marcar, opciones)
      window.removeEventListener("mouseover", descartar, opciones)
      window.removeEventListener("mousemove", descartar, opciones)
      window.removeEventListener("mouseout", descartar, opciones)
    }
  }, [])
}

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()
  useIgnorarRatonSinteticoDelToque()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" />
        ),
        error: (
          <OctagonXIcon className="size-4" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast",
          // Con puntero grueso (iPad) los botones del aviso miden 44 px. El `!`
          // es obligatorio: Sonner inyecta su CSS SIN capa y le gana a las
          // utilidades de Tailwind (que van dentro de `@layer utilities`).
          actionButton:
            "pointer-coarse:h-11! pointer-coarse:min-w-11! pointer-coarse:rounded-md! pointer-coarse:px-4! pointer-coarse:text-sm!",
          cancelButton:
            "pointer-coarse:h-11! pointer-coarse:min-w-11! pointer-coarse:rounded-md! pointer-coarse:px-4! pointer-coarse:text-sm!",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
