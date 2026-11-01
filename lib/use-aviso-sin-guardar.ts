"use client";

/**
 * use-aviso-sin-guardar.ts — avisa antes de perder lo escrito: mientras
 * `sucio` sea verdad, cerrar o recargar la pestaña (`beforeunload`) y pulsar
 * un enlace interno (que `beforeunload` no ve, es navegación de cliente)
 * piden confirmación. Lo usan las fichas con botón «Guardar» (ficha del
 * atleta, ficha del grupo, mapa de temporada). No cubre el «atrás» del
 * navegador: el navegador no deja interceptarlo sin romper el historial.
 */

import * as React from "react";

export const TEXTO_SIN_GUARDAR = "Tienes cambios sin guardar. Si sales ahora, se pierden.";

/** ¿Es un clic que lleva a otra página de la app? (los que abren fuera o con modificador no cuentan). */
export function esSalidaInterna(e: MouseEvent, actual: Pick<Location, "href" | "origin">): boolean {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  const objetivo = e.target instanceof Element ? e.target.closest("a[href]") : null;
  if (!(objetivo instanceof HTMLAnchorElement)) return false;
  if (objetivo.target && objetivo.target !== "_self") return false;
  if (objetivo.hasAttribute("download")) return false;
  let destino: URL;
  try {
    destino = new URL(objetivo.href, actual.href);
  } catch {
    return false;
  }
  if (destino.origin !== actual.origin) return false;
  const aqui = new URL(actual.href);
  // Mismo sitio con otro ancla o solo otra parte de la misma página: no se sale.
  return destino.pathname !== aqui.pathname || destino.search !== aqui.search;
}

export function useAvisoSinGuardar(sucio: boolean, texto: string = TEXTO_SIN_GUARDAR): void {
  React.useEffect(() => {
    if (!sucio) return;
    const antesDeIrse = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Los navegadores antiguos piden el valor; los nuevos enseñan su texto.
      e.returnValue = texto;
    };
    const alPulsar = (e: MouseEvent) => {
      if (!esSalidaInterna(e, window.location)) return;
      if (!window.confirm(texto)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", antesDeIrse);
    document.addEventListener("click", alPulsar, true);
    return () => {
      window.removeEventListener("beforeunload", antesDeIrse);
      document.removeEventListener("click", alPulsar, true);
    };
  }, [sucio, texto]);
}
