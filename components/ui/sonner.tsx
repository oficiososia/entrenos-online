"use client"

import * as React from "react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, toast, type ExternalToast, type ToasterProps } from "sonner"
import { CheckIcon, InfoIcon, TriangleAlertIcon, XIcon, Loader2Icon } from "lucide-react"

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

/** Lo que dura un aviso si no dice otra cosa: 5 s (dan para leer título y
 *  detalle; las guías piden 3–5 s). Los de «Deshacer» siguen con los suyos. */
const DURACION_DE_UN_AVISO = 5000

/**
 * La BARRA DE TIEMPO necesita saber cuánto dura cada aviso, y Sonner no lo
 * deja ver al CSS. Se envuelven UNA vez sus métodos (`toast.success`, …: el
 * mismo objeto que importa toda la app) para que cada aviso lleve su duración
 * en `--aviso-duracion`, y los que no se cierran solos (`Infinity`), la clase
 * `aviso-sin-fin` (sin barra). No cambia nada más de la llamada.
 */
function conDuracionVisible(data: ExternalToast | undefined): ExternalToast {
  const duracion = data?.duration ?? DURACION_DE_UN_AVISO
  const sinFin = !Number.isFinite(duracion)
  return {
    ...data,
    className: [data?.className, sinFin ? "aviso-sin-fin" : null].filter(Boolean).join(" ") || undefined,
    style: {
      ...data?.style,
      ...(sinFin ? null : { "--aviso-duracion": `${duracion}ms` }),
    } as React.CSSProperties,
  }
}

const ENVUELTO = Symbol.for("nexo.avisos.duracion")
type Metodo = (mensaje: React.ReactNode | (() => React.ReactNode), data?: ExternalToast) => string | number
const conMarca = toast as unknown as Record<string | symbol, unknown>
if (!conMarca[ENVUELTO]) {
  conMarca[ENVUELTO] = true
  for (const nombre of ["success", "error", "info", "warning", "message"] as const) {
    const original = toast[nombre] as Metodo
    ;(toast as unknown as Record<string, Metodo>)[nombre] = (mensaje, data) =>
      original(mensaje, conDuracionVisible(data))
  }
}

/**
 * LOS AVISOS (rediseño iPhone, 21-dic-2026): material con desenfoque y sombra
 * en capas, el icono en un círculo de su tono, título en negrita y una línea
 * de detalle (`description`), la acción como botón de verdad, cerrar arriba a
 * la derecha y la barra de tiempo. La pila va siempre abierta (`expand`): uno
 * debajo de otro, sin taparse. Entran y salen deslizando con fundido (Sonner;
 * con `prefers-reduced-motion`, sin transición). El aspecto vive en
 * globals.css («AVISOS»), con un tono por tipo y AA en claro y en oscuro.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()
  useIgnorarRatonSinteticoDelToque()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      expand
      visibleToasts={4}
      gap={10}
      duration={DURACION_DE_UN_AVISO}
      closeButton
      icons={{
        success: <CheckIcon strokeWidth={2.5} />,
        info: <InfoIcon strokeWidth={2.25} />,
        warning: <TriangleAlertIcon strokeWidth={2.25} />,
        error: <XIcon strokeWidth={2.5} />,
        loading: <Loader2Icon className="animate-spin" strokeWidth={2.25} />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "transparent",
          "--border-radius": "18px",
          "--width": "380px",
        } as React.CSSProperties
      }
      toastOptions={{
        closeButtonAriaLabel: "Cerrar aviso",
        classNames: {
          toast: "aviso",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
