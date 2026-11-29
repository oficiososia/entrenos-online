"use client";

/**
 * LA PESTAÑA «NEXO» de la revisión de un informe que llega por Nexo: lo que
 * verá el atleta, EXACTAMENTE (regla del dueño: ver el producto final como le
 * llega a la persona). El informe lo pinta, en el servidor, el pintor de
 * Nexo (`components/preparacion-carrera/informe-impreso.tsx`, ESPEJO idéntico
 * del de Nexo que vigila `npm run espejo:check` del atleta); aquí solo se
 * mete en un teléfono de 375 px.
 *
 * Va en un `<iframe>` (no en un `div` de 375 px) porque el pintor decide su
 * forma con `@media (min-width: …)`, que mira el ancho de la VENTANA: dentro
 * de un iframe de 375 px, la ventana es el teléfono. El informe entra con un
 * portal (sigue siendo React) y la hoja de estilos de la app se copia al
 * iframe (la del módulo CSS del pintor va en ella). La letra de Nexo
 * (`--font-nexo`) no está en esta app: sale la del sistema.
 */
import * as React from "react";
import { createPortal } from "react-dom";

export const ANCHO_DEL_TELEFONO = 375;

export function VistaEnNexo({ children }: { children: React.ReactNode }) {
  const marco = React.useRef<HTMLIFrameElement>(null);
  const [cuerpo, setCuerpo] = React.useState<HTMLElement | null>(null);
  const [alto, setAlto] = React.useState(800);

  React.useEffect(() => {
    const d = marco.current?.contentDocument;
    if (!d) return;
    d.open();
    d.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#fff"></body></html>');
    d.close();
    for (const n of document.querySelectorAll('link[rel="stylesheet"], style')) d.head.appendChild(n.cloneNode(true));
    setCuerpo(d.body);
    const medir = () => setAlto(Math.max(400, d.documentElement.scrollHeight));
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(medir);
    ro?.observe(d.body);
    medir();
    return () => ro?.disconnect();
  }, []);

  return (
    <div className="flex justify-center rounded-lg bg-muted/40 py-4">
      <iframe
        ref={marco}
        title="Así lo verá en Nexo"
        width={ANCHO_DEL_TELEFONO}
        style={{ height: alto }}
        className="max-w-full rounded-[28px] border border-border bg-white shadow-sm"
      />
      {cuerpo ? createPortal(children, cuerpo) : null}
    </div>
  );
}
